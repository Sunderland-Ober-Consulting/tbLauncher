// What WebView2 says when the IDE page's process crashes (Page.crash through the control channel), at two points of the
// page's life. jobs/control-crash.job.json runs it.
//
//   LR_WV_OUT=<folder> TB_BETA=<n> node experiments/webview-ide/control-crash.mjs <name> <exe> loading|open <times>
//
// loading: as soon as the document is complete, while the page still calls the host; open: once those calls are answered
// and the page is done with no project. For each run, a line: whether tblaunch ended and how long after the crash, whether
// the page's renderer process was gone, what the crash call and a later evaluate gave, and the log's last line. Exit 0 when
// every run has its answers: they are in the log.
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { docsImport } from "../../tools/docs-root.mjs";
import { renderers, startControl } from "../../tools/tb-control.mjs";

const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const [name, exe, when, times] = process.argv.slice(2);
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install || !["loading", "open"].includes(when) || !(Number(times) > 0)) {
  console.error("usage: LR_WV_OUT=<folder> TB_BETA=<n> node control-crash.mjs <name> <exe> loading|open <times>");
  process.exit(2);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const READY = {
  loading: "location.href.includes('main.htm') && document.readyState === 'complete'",
  open: "typeof context !== 'undefined' && typeof licenceIsSet !== 'undefined' && typeof buildConfigSelector !== 'undefined' && performance.now() > 5000",
}[when];

for (let i = 1; i <= Number(times); i++) {
  const dir = path.join(path.resolve(process.env.LR_WV_OUT), name, `run${i}`);
  for (const d of ["appdata", "temp"]) mkdirSync(path.join(dir, d), { recursive: true });
  const udf = path.join(dir, "udf");
  const log = path.join(dir, "log.txt");
  const env = { ...process.env, APPDATA: path.join(dir, "appdata"), TEMP: path.join(dir, "temp"), TMP: path.join(dir, "temp") };
  const args = ["--ide", install.exe, "--settings", "tbide-test", "--no-save", "--default-settings", "--udf", udf, "--log", log, "--exit-after", "60"];
  const { run, c } = await startControl({ exe: path.resolve(exe), args, env, stdout: path.join(dir, "out.txt"), stderr: path.join(dir, "err.txt"), dialogs: "close" });
  await c.request("load");
  while (!(await c.evaluate(READY).catch(() => false))) await sleep(20);
  const before = renderers(udf).join();
  await c.request("log", { text: "crash now" });
  const t0 = Date.now();
  const said = {};
  c.send("Page.crash", {}, { timeout: 12000 }).then((v) => (said.crash = JSON.stringify(v)), (e) => (said.crash = e.message.slice(0, 80)));
  const ended = await Promise.race([run.finished.then((f) => `exit ${f.code} after ${Date.now() - t0} ms`), sleep(8000).then(() => null)]);
  let evaluate = null;
  let after = null;
  if (!ended) {
    after = renderers(udf).join();
    evaluate = await c.evaluate("1 + 1", { timeout: 3000 }).catch((e) => e.message.slice(0, 80));
    c.close();
    await run.finished;
  }
  const lines = readFileSync(log, "utf8").split(/\r?\n/);
  const at = lines.findIndex((l) => l.includes("crash now"));
  console.log(JSON.stringify({ i, when, ended, before, after, crash: said.crash ?? null, evaluate, exiting: c.exiting, logged: lines.slice(at, at + 4) }));
}
