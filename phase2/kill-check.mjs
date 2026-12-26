// Ending tblaunch with TerminateProcess while its compiler runs must leave no compiler behind.
//
// tblaunch spawn --hold 60000 starts a compiler, prints its line and then waits on the compiler's process
// handle; this check lets it get there, lists what runs under the private copy of the install (the
// compiler and its native debugger), ends tblaunch with TerminateProcess (Node's process.kill is that on
// Windows), and then waits on the listed processes' own handles (Wait-Process: no polling) for them to
// end. The job tblaunch made is what ends them: nothing else in the process tree does.
//
// To make that so, the isolating variants start tblaunch with no job of the launcher's own (job: false
// in launchOnDesktop): with one, the launcher's job would end the compiler too, when the launcher exits,
// and the check could not tell the two jobs apart. The variant with the launcher's job is run as well,
// as the harness runs everything else.
//
// One awaited timer gives tblaunch time to start its compiler (a few hundred ms in practice); the check
// then looks at what runs, and fails, rather than passes, when the compiler is not there.
//
//   node phase2/kill-check.mjs [--ide <twinBASIC.exe>] [--wait 3000]
import path from "node:path";
import { parseArgs } from "node:util";
import { docsImport } from "../tools/docs-root.mjs";
import { LR, installExe, killPids, makeCopy, processesUnder, startTblaunch, waitEnded } from "./lib.mjs";

const { removeIdeCopy } = await docsImport("scripts/lib/tb-ide-copy.mjs");

const { values } = parseArgs({ options: { ide: { type: "string" }, wait: { type: "string", default: "3000" } } });
const copyExe = makeCopy(installExe(values.ide), "lr-p2-kill");
const root = path.dirname(copyExe);
const project = path.join(LR, "projects", "diag-load", "diag-load.twinproj");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const fail = (msg) => {
  failures++;
  console.log(`FAIL ${msg}`);
};

const variants = [
  { name: "win32, no launcher job", arch: "win32", job: false },
  { name: "win64, no launcher job", arch: "win64", job: false },
  { name: "win32, with the launcher's job", arch: "win32", job: true },
];

try {
  for (const v of variants) {
    const t = await startTblaunch(["spawn", project, "--arch", v.arch, "--ide", copyExe, "--hold", "60000"], { job: v.job, tag: "k" });
    let before = [];
    try {
      await sleep(Number(values.wait));
      const { stdout, stderr } = t.read();
      let o = null;
      try {
        o = JSON.parse(stdout.trim());
      } catch {
        /* reported below */
      }
      before = await processesUnder(root);
      if (!o) {
        fail(`${v.name}: tblaunch printed no line after ${values.wait} ms: ${JSON.stringify(stdout)} ${stderr.trim()}`);
        continue;
      }
      if (!before.some((p) => p.pid === o.pid)) {
        fail(`${v.name}: the compiler (pid ${o.pid}) is not running before the kill; running: ${JSON.stringify(before)}`);
        continue;
      }
      process.kill(t.pid); // TerminateProcess on tblaunch.exe
      const tKill = Date.now();
      const f = await t.finished;
      const survivors = await waitEnded(
        before.map((p) => p.pid),
        10,
      );
      const left = await processesUnder(root);
      const names = before.map((p) => p.name).join(", ");
      console.log(`${v.name}: killed tblaunch (pid ${t.pid}, exit ${f.code}); before: ${names}; ${Date.now() - tKill} ms later, ${survivors.length} of them still running, ${left.length} under the copy`);
      if (survivors.length || left.length) {
        fail(`${v.name}: left behind: ${JSON.stringify(left)}`);
        await killPids([...new Set([...survivors, ...left.map((p) => p.pid)])]);
      }
    } finally {
      const left = await processesUnder(root);
      if (left.length) {
        fail(`${v.name}: cleaning up what was left: ${JSON.stringify(left)}`);
        await killPids(left.map((p) => p.pid));
      }
      t.cleanup();
    }
  }
} finally {
  const left = await processesUnder(root);
  console.log(left.length ? `LEFT RUNNING under the copy: ${JSON.stringify(left)}` : "nothing left running under the copy");
  if (!left.length) removeIdeCopy(copyExe);
}
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
