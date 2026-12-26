// The oracle for stage 5's scripts: runs a runner script (one written for `tblaunch ide --script`) against the
// SHIPPED IDE, twinBASIC.exe with no project or with --project's, opened by the docs repo's launchIde on a private
// desktop as scripts/shoot_docs.mjs opens it (its flags, a private APPDATA, TEMP and profile, the browser arguments
// --force-device-scale-factor=1 --disable-lcd-text), with `tb` given over the remote-debugging port. What the two
// hosts give for one script is then compared (s5/png-diff.mjs). LR_BROWSER_ARGS in the environment is added to the
// browser arguments (jobs/gpu-probe.job.json), as run-tbide.mjs does for tblaunch.
//   node experiments/webview-ide/s5/node-tb.mjs <script.js> --out <dir> [--read <dir>]... [--project <file>]
//        [--ide <twinBASIC.exe>]
// tb here: cdp, evaluate, subscribe (no relay events: the shipped IDE has no relay), readFile, writeFile, log, sleep,
// poll, exit; waitFor("settled") (and "done") is the docs repo's own wait for the project's compile (waitForCompile,
// as shoot_docs's Lane.open waits), with problems the counts of every kind; window is logged and does nothing (the
// shipped IDE's window is as it opens). Exit: the script's code.
// When that wait meets its limit, waitForCompile's record (the wait's end and up to 10 s more, so that a compile that was
// slow can be told from one that was stuck) goes to _unsettled-open.json in --out with the page's boxes, sockets and
// console after it, and a picture to _unsettled-open.png; wv-job.mjs keeps both. The wait has failed all the same.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { docsImport } from "../../../tools/docs-root.mjs";
import { TB_STD, tbStdSource } from "../../../tools/tb-std-source.mjs";

const { launchIde, attachIde, shutdownIde, waitForCompile, compileOutcome } = await docsImport("scripts/lib/tb-ide.mjs");
const { findIde } = await docsImport("scripts/lib/tb-install.mjs");

const argv = process.argv.slice(2);
const script = path.resolve(argv[0]);
const opt = (n) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : null);
const out = path.resolve(opt("--out"));
const reads = argv.flatMap((a, i) => (a === "--read" ? [path.resolve(argv[i + 1])] : []));
const ide = findIde(opt("--ide"));
const project = opt("--project") ? path.resolve(opt("--project")) : undefined;
mkdirSync(path.join(out, "appdata"), { recursive: true });
const t0 = Date.now();
const log = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)} ${s}`);

// The shipped IDE saves a project's state (its open folders and tabs) in the user's registry under the project's path, and
// opens the next one there with it: a check's second run began with the Project Explorer's folders open. So the state of
// this run's project is removed before the run and after it: that one value, and only for a project under this
// repository's out folder, which is never a person's.
const OURS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../out") + path.sep;
function forgetProject() {
  if (!project?.toLowerCase().startsWith(OURS.toLowerCase())) return;
  // exit 1: there is none
  spawnSync("reg", ["delete", "HKCU\\Software\\VB and VBA Program Settings\\twinBASIC_IDE\\ProjectState", "/v", project, "/f"], { windowsHide: true, stdio: "ignore" });
}
forgetProject();
const run = await launchIde({ exe: ide, project, env: { APPDATA: path.join(out, "appdata") }, browserArgs: ["--force-device-scale-factor=1 --disable-lcd-text", process.env.LR_BROWSER_ARGS].filter(Boolean).join(" ") });
log(`IDE pid ${run.pid} port ${run.port}`);
let code = 1;
try {
  const c = await attachIde(run.port);
  if (!c) throw new Error("no CDP page");
  const history = [];
  const listeners = new Set();
  c.on((m) => {
    if (!m.method) return;
    const ev = { event: "cdp", name: m.method, params: m.params };
    history.push(ev);
    for (const f of [...listeners]) f(ev);
  });
  const under = (p, d) => p.toLowerCase().startsWith(d.toLowerCase() + path.sep);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  class Exit {
    constructor(code) {
      this.code = code;
    }
  }
  // a failed wait for the compile (above): waitForCompile's record of it, and what that lacks
  async function keepOpen(began, waited, outcome) {
    const STATE = `JSON.stringify({
      status: document.getElementById("rootStatusBar")?.innerText.replace(/\\s+/g, " ").trim() ?? null,
      target: buildConfigSelector.value, loaded: !!context.projectLoaded.value, isRestarting, licenceIsSet,
      boxes: modalDialogs.map((m) => m.innerText.replace(/\\s+/g, " ").trim().slice(0, 200)),
      sockets: Object.fromEntries([["root", root?.webSocket], ["fs", fs?.webSocket], ["debugger", debugSocket?.webSocket], ["language", lspSocket?.webSocket]]
        .map(([n, s]) => [n, s?.socket ? s.socket.url.replace(/^ws:..localhost:(\\d+).*$/, "$1") + " state " + s.socket.readyState : null])),
      console: debugConsoleContent.dataNodes.map((h) => h.replace(/<[^>]*>/g, "").slice(0, 200)).slice(-20),
    })`;
    const state = JSON.parse(await c.evaluate(STATE).catch((e) => JSON.stringify({ error: e.message })));
    const kept = { message: outcome.message, timedOut: waited.timedOut, record: waited.record, stateAt: Date.now() - began, state };
    mkdirSync(out, { recursive: true });
    writeFileSync(path.join(out, "_unsettled-open.json"), JSON.stringify(kept, null, 1));
    const shot = await c.send("Page.captureScreenshot", { format: "png" }).catch(() => null);
    if (shot) writeFileSync(path.join(out, "_unsettled-open.png"), Buffer.from(shot.data, "base64"));
    log("the state at the failure is in _unsettled-open.json");
  }
  const tb = {
    script,
    out,
    readDirs: reads,
    cdp: (method, params = {}) => c.send(method, params),
    subscribe: async () => null,
    evaluate: (expression, o = {}) => c.evaluate(expression, { awaitPromise: !!o.awaitPromise }),
    readFile: async (p, enc = "utf8") => {
      const f = path.resolve(path.dirname(script), p);
      if (![path.dirname(script), out, ...reads].some((d) => under(f, d))) throw new Error(`readFile: not allowed: ${f}`);
      const b = readFileSync(f);
      return enc === "base64" ? b.toString("base64") : b.toString("utf8");
    },
    writeFile: async (p, data, enc = "utf8") => {
      const f = path.resolve(out, p);
      if (!under(f, out)) throw new Error(`writeFile: not under --out: ${f}`);
      mkdirSync(path.dirname(f), { recursive: true });
      writeFileSync(f, Buffer.from(data, enc === "base64" ? "base64" : "utf8"));
      return f;
    },
    log: async (...parts) => log("script: " + parts.map((p) => (typeof p === "string" ? p : JSON.stringify(p))).join(" ")),
    sleep,
    async require(p) {
      return new Function("tb", (await tb.readFile(p)) + `\n//# sourceURL=${encodeURI(p.replace(/\\/g, "/"))}`)(tb);
    },
    window: async (state) => log(`script: window ${state} (not done: the shipped IDE's window is as it opens)`),
    exit: async (n) => {
      throw new Exit(n | 0);
    },
    seq: () => history.length,
    events: (since) => history.slice(since || 0),
    on(f) {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    async waitFor(kind) {
      if (kind !== "settled" && kind !== "done") throw new Error(`waitFor("${kind}"): the shipped IDE has no relay events`);
      if (!project) throw new Error(`waitFor("${kind}"): no --project`);
      const began = Date.now();
      const waited = await waitForCompile(c, { project });
      const outcome = compileOutcome(waited, { name: project });
      if (!outcome.ok) {
        await keepOpen(began, waited, outcome).catch((e) => log(`the state at the failure was not kept: ${e.message}`));
        throw new Error(outcome.message);
      }
      return { event: kind, round: 0, problems: outcome.counts.reduce((a, b) => a + b, 0), counts: outcome.counts };
    },
    async poll(check, { timeout = 10000, interval = 200 } = {}) {
      const s = Date.now();
      for (;;) {
        const v = await check();
        if (v) return v;
        if (Date.now() - s >= timeout) return null;
        await sleep(interval);
      }
    },
  };
  // tb.page and tb.ide, as the runner's bootstrap has them: tb-std.js with the docs repo's modules in its SHARED
  new Function("tb", `${tbStdSource()}\n//# sourceURL=${pathToFileURL(TB_STD)}`)(tb);
  const AsyncFunction = (async () => {}).constructor;
  const f = new AsyncFunction("tb", readFileSync(script, "utf8") + `\n//# sourceURL=${pathToFileURL(script)}`);
  try {
    await f(tb);
    code = 0;
  } catch (e) {
    if (e instanceof Exit) code = e.code;
    else log(`script failed: ${e.stack ?? e}`);
  }
  c.close();
} finally {
  shutdownIde(run);
  forgetProject();
  log(`exit ${code}`);
}
process.exit(code);
