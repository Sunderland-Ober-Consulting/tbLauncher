// Stage 6: a compiler that crashes while it compiles a project, simulated from outside (plan/PLAN-webview-ide.md
// section 23). Follows a run's tbide.log (experiments/webview-ide/out/<run>/tbide.log); between the script's log lines
// `inject: crash on` and `inject: crash off`, each compiler is ended (TerminateProcess, by pid) once the relay logs
// its fourth connection (root, fs, language, debugger: the page has asked it to load the project, and it compiles
// next), unless it is a Safe Mode one (CreateCompilerInstance's third argument True, started with --nocompile): a
// project that crashes the compiler does not crash it in Safe Mode, where nothing is compiled. (The relay's
// `compilationStarted` ev line came too late under load: the event model follows a new compiler only once the page
// has moved to it, and the project had settled.)
// The page sees its connections drop with no close of its own, as when a compiler crashes; there are no crash
// diagnostics. Ends when the run's log has its `exit` line, or after --secs.
//   node experiments/webview-ide/s6/crash-inject.mjs <run> [--secs 600]
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const run = process.argv[2];
if (!run) throw new Error("give the run's name");
const si = process.argv.indexOf("--secs");
const until = Date.now() + (si >= 0 ? Number(process.argv[si + 1]) : 600) * 1000;
// the runs' folder: run-tbide.mjs's, LR_WV_OUT when it is set
const log = path.join(process.env.LR_WV_OUT ? path.resolve(process.env.LR_WV_OUT) : path.join(here, "..", "out"), run, "tbide.log");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const say = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)} ${s}`);

let at = 0, rest = "", on = false, noCompile = false, ended = 0;
const safe = new Set(), done = new Set(), connections = new Map();
say(`following ${log}`);
while (Date.now() < until) {
  if (existsSync(log)) {
    const buf = readFileSync(log);
    if (buf.length > at) {
      const text = rest + buf.subarray(at).toString("utf8");
      at = buf.length;
      const lines = text.split(/\r?\n/);
      rest = lines.pop();
      for (const l of lines) {
        let m;
        if (/ script: inject: crash on\b/.test(l)) (on = true), say("on");
        else if (/ script: inject: crash off\b/.test(l)) (on = false), say("off");
        else if (/^\d+\.\d+ exit /.test(l)) {
          say(`the run ended; ${ended} compiler(s) ended`);
          process.exit(0);
        } else if ((m = /^\d+\.\d+ call CreateCompilerInstance\([^,]*, *"[^"]*", *(\w+)/.exec(l))) noCompile = m[1] === "True";
        else if ((m = /^\d+\.\d+ +compiler \S+ pid (\d+) port/.exec(l))) {
          if (noCompile) safe.add(m[1]);
        } else if ((m = /^(\d+\.\d+) +relay: \w+ connection \d+ \(compiler pid (\d+) /.exec(l))) {
          const n = (connections.get(m[2]) ?? 0) + 1;
          connections.set(m[2], n);
          if (n < 4 || !on || done.has(m[2])) continue;
          done.add(m[2]);
          if (safe.has(m[2])) {
            say(`compiler pid ${m[2]}: Safe Mode, left running`);
            continue;
          }
          try {
            process.kill(Number(m[2]));
            ended++;
            say(`compiler pid ${m[2]}: ended (its fourth connection at ${m[1]} ms)`);
          } catch (e) {
            say(`compiler pid ${m[2]}: not ended: ${e.message}`);
          }
        }
      }
    }
  }
  await sleep(20);
}
say("--secs passed");
process.exit(1);
