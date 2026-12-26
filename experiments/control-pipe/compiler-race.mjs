// The compiler's side of the request-before-edit lead (RESUME.md, the pipe's per-call cost): whether a completion
// that reaches the compiler in the same read as the edit that makes its version is answered against the old text,
// while one whose edit comes in a later read waits for it. No relay, no page timing: a client of our own on the
// compiler's language channel sends the page's two messages either in one write (`together`) or 20 ms apart (`apart`).
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/control-pipe/compiler-race.mjs <name> <exe> [--tries N] [--first together|apart]
//
// <exe> is a tblaunch (ide verb), run with --no-relay so the page and this client talk to the compiler itself. The
// project is the docs repo's code-chapter one, packed. The client takes the language socket's address from the page
// (its key is used, never written). Each try, in turn together and apart: a version far above the page's, Inventory's
// text with "        i = InStr(" after its second "Dim i As Long", the completion the page sends on "(" (as captured,
// order-probe run of 2026-12-21) and then the edit; then the text put back by a second edit, answered before the next
// try. A completion with more than 20 items is the whole symbol list (the old text); the right one has a handful.
//
// Prints a line a try and the counts; writes LR_WV_OUT/<name>/race.json. Exit 0 when it ran, 1 when it could not.
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, docsImport } from "../../tools/docs-root.mjs";
import { startControl } from "../../tools/tb-control.mjs";

const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const { packTree } = await docsImport("scripts/lib/tb-project.mjs");
const { openFile } = await docsImport("scripts/lib/tb-editor.mjs");
const { waitFor } = await docsImport("scripts/lib/tb-input.mjs");
const FILE = "/FeatureTour/Sources/Inventory.twin";
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { tries: { type: "string", default: "20" }, first: { type: "string", default: "together" } },
});
const [name, given] = positionals;
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!name || !given || !install || !process.env.LR_WV_OUT || !["together", "apart"].includes(values.first)) {
  console.error("usage: TB_BETA=<n> LR_WV_OUT=<folder> node compiler-race.mjs <name> <exe> [--tries N] [--first together|apart]");
  process.exit(2);
}
const tries = Number(values.tries);
const OUT = path.join(path.resolve(process.env.LR_WV_OUT), name);
rmSync(OUT, { recursive: true, force: true });
for (const d of ["appdata", "temp", "src"]) mkdirSync(path.join(OUT, d), { recursive: true });
const src = path.join(OUT, "src");
cpSync(path.join(DOCS, "test/shots/featuremap"), src, { recursive: true });
cpSync(path.join(DOCS, "test/shots/codechapter"), src, { recursive: true });
const project = path.join(OUT, "FeatureTour.twinproj");
packTree(project, src);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- a WebSocket client on a raw socket, so that what one write holds is ours to say
function frame(text) {
  const payload = Buffer.from(text, "utf8");
  const n = payload.length;
  const head = n < 126 ? Buffer.from([0x81, 0x80 | n]) : n < 65536 ? Buffer.from([0x81, 0x80 | 126, n >> 8, n & 255]) : null;
  if (!head) throw new Error("a message over 64 KB");
  const mask = randomBytes(4);
  const body = Buffer.alloc(n);
  for (let i = 0; i < n; i++) body[i] = payload[i] ^ mask[i & 3];
  return Buffer.concat([head, mask, body]);
}
async function connect(url) {
  const u = new URL(url);
  const sock = net.connect(Number(u.port), "127.0.0.1");
  await new Promise((ok, no) => {
    sock.once("connect", ok);
    sock.once("error", no);
  });
  sock.setNoDelay(true);
  sock.write(
    `GET ${u.pathname} HTTP/1.1\r\nHost: localhost:${u.port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
      `Sec-WebSocket-Key: ${randomBytes(16).toString("base64")}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
  );
  let buf = Buffer.alloc(0);
  let upgraded = false;
  const waiting = new Map(); // id -> resolve
  const order = []; // ids in the order answered
  let fragments = [];
  sock.on("data", (d) => {
    buf = Buffer.concat([buf, d]);
    if (!upgraded) {
      const end = buf.indexOf("\r\n\r\n");
      if (end < 0) return;
      if (!/^HTTP\/1\.1 101/.test(buf.subarray(0, end).toString())) throw new Error("the compiler refused the upgrade");
      upgraded = true;
      buf = buf.subarray(end + 4);
    }
    for (;;) {
      if (buf.length < 2) return;
      let n = buf[1] & 127;
      let at = 2;
      if (n === 126) {
        if (buf.length < 4) return;
        n = buf.readUInt16BE(2);
        at = 4;
      } else if (n === 127) {
        if (buf.length < 10) return;
        n = Number(buf.readBigUInt64BE(2));
        at = 10;
      }
      if (buf.length < at + n) return;
      const fin = (buf[0] & 128) !== 0;
      const op = buf[0] & 15;
      fragments.push(buf.subarray(at, at + n));
      buf = buf.subarray(at + n);
      if (op >= 8 || !fin) {
        if (op >= 8) fragments = [];
        continue;
      }
      const text = Buffer.concat(fragments).toString("utf8");
      fragments = [];
      const id = /"id":"?(\d+)/.exec(text.slice(0, 120))?.[1];
      if (id && waiting.has(id)) {
        order.push(id);
        waiting.get(id)(text);
        waiting.delete(id);
      }
    }
  });
  return {
    sock,
    order,
    answer: (id) => new Promise((ok) => waiting.set(String(id), ok)),
  };
}

const args = [project, "--ide", install.exe, "--settings", "tbide-test", "--no-save", "--default-settings", "--size", "1920x1080"];
args.push("--udf", path.join(OUT, "udf"), "--log", path.join(OUT, "log.txt"), "--no-relay", "--exit-after", "900");
const env = { ...process.env, APPDATA: path.join(OUT, "appdata"), TEMP: path.join(OUT, "temp"), TMP: path.join(OUT, "temp") };
delete env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS;
delete env.WEBVIEW2_USER_DATA_FOLDER;
const READY = `(() => { try {
  return Object.keys(fs.tree.rootFolder.entries).length > 0 && context.projectLoaded.value && licenceIsSet === true
    && !(lockUICount > 0) && /OPERATIONAL/.test(compilerStatusOuter.innerText) && modalDialogs.length === 0;
} catch { return false; } })()`;

const { run, c } = await startControl({
  exe: path.resolve(given),
  args,
  env,
  connect: { events: ["Page.javascriptDialogOpening"] },
  stdout: path.join(OUT, "out.txt"),
  stderr: path.join(OUT, "err.txt"),
  dialogs: "close",
});
const results = [];
let code = 0;
let ws = null;
try {
  await c.request("load");
  if (!(await waitFor(c, () => c.evaluate(READY), { timeout: 90000, interval: 100 }))) throw new Error("no project became ready in 90 s");
  await openFile(c, FILE);
  // ws://localhost:<port>/<compilerPassKey>/language (main.js _LSPSocket.connect)
  const url = await c.evaluate("lspSocket.webSocket?.url");
  if (!/^ws:\/\/localhost:\d+\//.test(url ?? "")) throw new Error("the page's language socket has no address this client can use");
  const original = await c.evaluate("editor.getModel().getValue()");
  const lines = original.split("\r\n");
  const dims = lines.flatMap((l, i) => (l.trim() === "Dim i As Long" ? [i] : []));
  if (dims.length < 2) throw new Error("Inventory has no second Dim i As Long");
  const L = dims[1] + 1; // 0-based line of the new text
  const changed = [...lines.slice(0, L), "        i = InStr(", ...lines.slice(L)].join("\r\n");
  ws = await connect(url);
  let id = 100000;
  const edit = (version, text) => {
    const json = JSON.stringify({
      id: ++id,
      method: "textDocument/didChangeV2",
      params: { textDocument: { uri: `twinbasic:${FILE}`, version }, contentChanges: "", isActiveEditor: true, caretColumn: 19, caretLine: L + 1, activeDebugLines: [] },
    });
    return { id, bytes: frame(`:${Buffer.byteLength(json)},${json}${text}`) };
  };
  const completion = (version) => {
    const json = JSON.stringify({
      id: ++id,
      method: "textDocument/completion",
      params: { textDocument: { uri: FILE, version }, position: { line: L, character: 18 }, context: { triggerCharacter: "(" }, origCaretLine: L + 1, origCaretColumn: 19 },
    });
    return { id, bytes: frame(json) };
  };
  let version = 50000;
  for (let n = 1; n <= tries * 2; n++) {
    // the tries alternate, starting with --first
    const mode = n % 2 === (values.first === "together" ? 1 : 0) ? "together" : "apart";
    version += 2;
    const comp = completion(version);
    const ed = edit(version, changed);
    const gotComp = ws.answer(comp.id);
    const gotEdit = ws.answer(ed.id);
    const before = ws.order.length;
    if (mode === "together") ws.sock.write(Buffer.concat([comp.bytes, ed.bytes]));
    else {
      ws.sock.write(comp.bytes);
      await sleep(20);
      ws.sock.write(ed.bytes);
    }
    const [ctext] = await Promise.all([gotComp, gotEdit]);
    const first = ws.order.slice(before)[0] === String(comp.id) ? "completion" : "edit";
    const items = (ctext.match(/"l":/g) || []).length;
    const bad = items > 20;
    results.push({ n, mode, first, items, bad });
    console.log(`try ${n} ${mode}: ${first} answered first, ${items} completion items${bad ? " (THE OLD TEXT'S)" : ""}`);
    // the text put back, and answered, before the next try
    const back = edit(version + 1, original);
    const gotBack = ws.answer(back.id);
    ws.sock.write(back.bytes);
    await gotBack;
  }
} catch (e) {
  console.error(`compiler-race: ${e.message}`);
  code = 1;
} finally {
  writeFileSync(path.join(OUT, "race.json"), JSON.stringify(results, null, 1));
  for (const mode of ["together", "apart"]) {
    const r = results.filter((x) => x.mode === mode);
    console.log(`${name} ${mode}: ${r.filter((x) => x.bad).length} of ${r.length} answered against the old text, ${r.filter((x) => x.first === "completion").length} with the completion first`);
  }
  ws?.sock.destroy();
  await c.request("quit").catch(() => {});
  const cap = setTimeout(() => run.launcher.kill(), 30000);
  await run.finished;
  clearTimeout(cap);
}
process.exit(code);
