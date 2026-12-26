// The request-before-edit lead (RESUME.md, the pipe's per-call cost): shoot_docs's SignatureHelp step, repeated in one
// `tblaunch ide --control` run, with the relay's capture (--wire) and the page's own record of what it sent and got.
//
//   LR_WV_OUT=<folder> TB_BETA=<n> node experiments/control-pipe/order-probe.mjs <name> <exe> [--tries N] [--events docs|none]
//
// The project is the docs repo's code-chapter one (test/shots/featuremap with test/shots/codechapter over it), packed.
// Each try: a new line "i = InStr" after Inventory's second "Dim i As Long", the caret after it, "(" pressed as
// shoot_docs presses it (tb-input.mjs's pressKey), and signature help with 2 signatures waited for (10 s, as shoot_docs);
// then Escape twice and the model undone to where it was, and the page's edits answered (waitForEditAnswer).
// --events docs subscribes to what the docs repo's client does (tb-control.mjs's EVENTS) and enables Network as its
// attachIde does; none subscribes to the page's dialogs only.
//
// Writes into LR_WV_OUT/<name>/: wire.log (the relay's capture), log.txt (tblaunch's), page.json (each try: ok, ms, and
// the page's record of the language requests and answers by performance.now()). Prints one line a try and a count.
// Exit 0 when it ran (whatever the tries gave), 1 when it could not.
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { DOCS, docsImport } from "../../tools/docs-root.mjs";
import { controlTb, startControl } from "../../tools/tb-control.mjs";

const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const { packTree } = await docsImport("scripts/lib/tb-project.mjs");
const { openFile, setCursor, waitForEditAnswer } = await docsImport("scripts/lib/tb-editor.mjs");
const { pressKey, waitFor } = await docsImport("scripts/lib/tb-input.mjs");
const { codePlace } = await docsImport("scripts/lib/shot-code.mjs");
const { frames } = await docsImport("scripts/lib/shot-page.mjs");
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { tries: { type: "string", default: "20" }, events: { type: "string", default: "docs" } },
});
const [name, given] = positionals;
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!name || !given || !install || !process.env.LR_WV_OUT || !["docs", "none"].includes(values.events)) {
  console.error("usage: LR_WV_OUT=<folder> TB_BETA=<n> node order-probe.mjs <name> <exe> [--tries N] [--events docs|none]");
  process.exit(2);
}
const tries = Number(values.tries);
const exe = path.resolve(given);
const OUT = path.join(path.resolve(process.env.LR_WV_OUT), name);
rmSync(OUT, { recursive: true, force: true });
for (const d of ["appdata", "temp", "src"]) mkdirSync(path.join(OUT, d), { recursive: true });

// the project, as shoot_docs's startCodeChapter stages it (but for its warnings, which no try reaches)
const src = path.join(OUT, "src");
cpSync(path.join(DOCS, "test/shots/featuremap"), src, { recursive: true });
cpSync(path.join(DOCS, "test/shots/codechapter"), src, { recursive: true });
const project = path.join(OUT, "FeatureTour.twinproj");
packTree(project, src);

// In the page once the project is open: each language request the try is about (completion, didChangeV2, foldingRange) as it is
// sent, and each answer to one, by performance.now(); __lrOrderMark() starts a new try's record.
const RECORDER = `(() => {
  const RX = /"method":"textDocument\\/(completion|didChangeV2|foldingRange)"/;
  const ids = new Map();
  window.__lrOrder = [];
  window.__lrOrderMark = () => { window.__lrOrder = []; };
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (data) {
    if (typeof data === "string") {
      const m = RX.exec(data.slice(0, 400));
      if (m) {
        const id = /"id":(\\d+)/.exec(data.slice(0, 400))?.[1] ?? null;
        const v = /"version":(\\d+)/.exec(data.slice(0, 400))?.[1] ?? null;
        if (id) ids.set(id, m[1]);
        window.__lrOrder.push({ t: performance.now(), dir: "sent", m: m[1], id, v, bytes: data.length });
        if (!this.__lrHeard) {
          this.__lrHeard = true;
          this.addEventListener("message", async (e) => {
            const t = performance.now();
            const d = e.data;
            const bytes = typeof d === "string" ? d.length : d instanceof Blob ? d.size : d.byteLength;
            const head = typeof d === "string" ? d.slice(0, 300)
              : d instanceof Blob ? await d.slice(0, 300).text()
              : new TextDecoder().decode(new Uint8Array(d, 0, Math.min(300, d.byteLength)));
            const id2 = /"id":"?(\\d+)/.exec(head)?.[1];
            if (id2 && ids.has(id2)) {
              const empty = /"items":\\[\\]/.test(head) || /"result":(null|\\[\\])/.test(head);
              window.__lrOrder.push({ t, dir: "answer", m: ids.get(id2), id: id2, empty, bytes });
            } else if (window.__lrOrder.length < 80) {
              window.__lrOrder.push({ t, dir: "heard", m: head.slice(0, 120), bytes });
            }
          });
        }
      }
    }
    return send.call(this, data);
  };
})()`;

const SIGNATURE = `(() => {
  const b = debugConsoleEntryIntellisenseBoxSignature;
  const r = b.getBoundingClientRect();
  return { on: !!context.activeSignatureHelp.value, shown: r.width > 0 && r.height > 0, sigs: b.querySelectorAll(".sigHelpHeaderText").length };
})()`;
const OPEN = "typeof context !== 'undefined' && !!context.projectLoaded.value && !isRestarting && licenceIsSet && modalDialogs.length === 0";

const env = { ...process.env, APPDATA: path.join(OUT, "appdata"), TEMP: path.join(OUT, "temp"), TMP: path.join(OUT, "temp") };
delete env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS;
delete env.WEBVIEW2_USER_DATA_FOLDER;
const args = [project, "--ide", install.exe, "--settings", "tbide-test", "--no-save", "--default-settings", "--size", "1920x1080"];
args.push("--udf", path.join(OUT, "udf"), "--log", path.join(OUT, "log.txt"), "--wire", path.join(OUT, "wire.log"), "--exit-after", "900");
const verb = path.basename(exe).toLowerCase() === "twinbasic.exe" ? [] : ["ide"];
const connect = values.events === "docs" ? {} : { events: ["Page.javascriptDialogOpening"] };

const { run, c } = await startControl({ exe, args, verb, env, connect, stdout: path.join(OUT, "out.txt"), stderr: path.join(OUT, "err.txt"), dialogs: "close" });
const results = [];
let code = 0;
try {
  if (values.events === "docs") {
    await c.send("Page.enable");
    await c.send("Network.enable");
  }
  await c.request("load");
  const tb = await controlTb(c);
  await tb.waitFor("settled", { since: 0, timeout: 60000 });
  if (!(await waitFor(c, () => c.evaluate(OPEN), { timeout: 30000, interval: 50 }))) throw new Error("the page did not open the project in 30 s");
  // the prototype's send, so the sockets the page has opened already are recorded too
  await c.evaluate(RECORDER);
  await openFile(c, "/FeatureTour/Sources/Inventory.twin");
  for (let n = 1; n <= tries; n++) {
    const version = await c.evaluate("editor.getModel().getAlternativeVersionId()");
    const { line: after } = await codePlace(c, "Dim i As Long", { nth: 2 });
    const line = after + 1;
    await c.evaluate(`editor.executeEdits("lr", [{ range: new monaco.Range(${line}, 1, ${line}, 1), text: "        i = InStr\\n" }])`);
    await setCursor(c, line, 9 + "i = InStr".length);
    await frames(c);
    await waitForEditAnswer(c);
    await c.evaluate("__lrOrderMark()");
    const t0 = Date.now();
    await pressKey(c, "(");
    const ok = !!(await waitFor(c, async () => {
      const s = await c.evaluate(SIGNATURE);
      return s.on && s.shown && s.sigs === 2;
    }, { timeout: 10000, interval: 100 }));
    const ms = Date.now() - t0;
    const order = await c.evaluate("__lrOrder");
    results.push({ n, ok, ms, order });
    const t = (e) => `${e.dir === "sent" ? ">" : "<"}${e.m}${e.v ? `@${e.v}` : ""}${e.empty ? "(empty)" : ""}+${(e.t - order[0].t).toFixed(1)}`;
    const shown = order.filter((e) => e.dir !== "heard");
    console.log(`try ${n}: ${ok ? "ok" : "NO SIGNATURE HELP"} ${ms} ms  ${shown.length ? shown.map(t).join(" ") : "(nothing recorded)"}`);
    if (n === 1) for (const e of order.filter((x) => x.dir === "heard").slice(0, 8)) console.log(`  heard +${(e.t - order[0].t).toFixed(1)} ${e.m}`);
    await pressKey(c, "Escape");
    await pressKey(c, "Escape");
    const back = await c.evaluate(`(() => {
  const m = editor.getModel();
  for (let i = 0; i < 100 && m.getAlternativeVersionId() !== ${version} && m.canUndo(); i++) editor.trigger("lr", "undo");
  return m.getAlternativeVersionId() === ${version};
})()`);
    if (!back) throw new Error(`try ${n}: the edits could not be undone`);
    await waitForEditAnswer(c);
  }
} catch (e) {
  console.error(`order-probe: ${e.message}`);
  code = 1;
} finally {
  writeFileSync(path.join(OUT, "page.json"), JSON.stringify(results, null, 1));
  console.log(`${name}: ${results.filter((r) => !r.ok).length} of ${results.length} tries showed no signature help (--events ${values.events})`);
  await c.request("quit").catch(() => {});
  const cap = setTimeout(() => run.launcher.kill(), 30000);
  await run.finished;
  clearTimeout(cap);
}
process.exit(code);
