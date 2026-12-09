// r58a: does "every compiler thread is waiting" say a compile is over, on a busy machine? A loop of
// `tblaunch compile|build` over generic-body-error (the project whose late publish the settle window exists for),
// with LR_THREADPROBE=1 and a trace per run: the scratch build's ThreadProbe.twin logs the compiler's threads at done,
// at each publish after done, at +1/5/20/50/100 ms, at the window's end and a second after it. analyze.mjs reads the
// traces.
//
//   node experiments/r58a/settle-loop.mjs --exe <tblaunch.exe> --out <dir> [--cmd compile|build] [--arch win32]
//        [--lanes 4] [--runs 40] [--ide <twinBASIC.exe>] [--llvm] [--project <name under the docs repo's bugs/>]
//        [--no-probe]
//
// --no-probe runs without LR_THREADPROBE: the trace then has only the settle rule's own lines (contract 25: "run
// settle check" and "run settle end (..., idle|quiet|limit)"), and the run is timed as a user's would be.
//
// Traces go to <out>/<cmd>[-llvm]-<arch>[-<project>]-L<lanes>-run<NN>.txt, one line per run to stdout. Exit 0 when
// every run answered (0 or 1; for generic-body-error, which has a TB5092 error, a run that exits 0 is a false clean),
// 1 otherwise.
//
// Rules: processes end by pid; the lane folders are removed at the end by path; nothing polls.

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, installExe, killPids, laneFolders, makeLanes, median, processesUnder, runLanes, runTblaunch, useTblaunch } from "../../phase2/lib.mjs";

const { values } = parseArgs({
  options: {
    exe: { type: "string" },
    out: { type: "string" },
    cmd: { type: "string", default: "compile" },
    arch: { type: "string", default: "win32" },
    lanes: { type: "string", default: "4" },
    runs: { type: "string", default: "40" },
    ide: { type: "string" },
    llvm: { type: "boolean", default: false },
    "no-probe": { type: "boolean", default: false },
    project: { type: "string", default: "generic-body-error" },
  },
});
if (!values.exe || !values.out) {
  console.error("usage: settle-loop.mjs --exe <tblaunch.exe> --out <dir> [--cmd compile|build] [--arch win32] [--lanes 4] [--runs 40]");
  process.exit(2);
}
useTblaunch(values.exe);
const ide = installExe(values.ide);
const lanesN = Number(values.lanes);
const runsN = Number(values.runs);
mkdirSync(values.out, { recursive: true });
const PROJECT = values.project;
// generic-body-error has a TB5092 error, so exit 0 is a false clean; another project's exit is only reported
const KNOWN_BAD = PROJECT === "generic-body-error";
const GROUP = `${values.cmd}${values.llvm ? "-llvm" : ""}-${values.arch}${KNOWN_BAD ? "" : `-${PROJECT}`}`;
const NAME = `lr-r58a-${GROUP}`;
const lanes = makeLanes(ide, NAME, process.pid, lanesN);
const times = [];
let bad = 0;
let failed = 0;
const settles = {};

try {
  const src = path.join(DOCS, "bugs", PROJECT, `${PROJECT}.twinproj`);
  for (const l of lanes) {
    l.proj = path.join(l.tmp, "proj");
    mkdirSync(l.proj, { recursive: true });
    cpSync(src, path.join(l.proj, `${PROJECT}.twinproj`));
  }
  const items = Array.from({ length: runsN }, (_, i) => i + 1);
  await runLanes(lanes, items, async (n, lane) => {
    const traceTmp = path.join(lane.tmp, `trace-${n}.txt`);
    const args = [values.cmd, path.join(lane.proj, `${PROJECT}.twinproj`), "--arch", values.arch, "--json", "--ide", lane.exe, "--timeout", "60", "--trace", traceTmp];
    if (values.cmd === "build") args.push("--out", path.join(lane.tmp, `out${n}`));
    // `compile` has no --llvm (CONTRACT.md): it takes the compiler options themselves
    if (values.llvm) args.push(...(values.cmd === "compile" ? ["--compiler-options", "+llvm"] : ["--llvm"]));
    const t0 = Date.now();
    const r = await runTblaunch(args, { tag: `l${lane.i}`, env: { ...lane.env, ...(values["no-probe"] ? {} : { LR_THREADPROBE: "1" }) } });
    const ms = Date.now() - t0;
    times.push(ms);
    if (KNOWN_BAD && r.code === 0) bad++;
    if (r.code !== 0 && r.code !== 1) failed++;
    const label = `${GROUP}-L${lanesN}-run${String(n).padStart(2, "0")}`;
    // contract 25's trace line: "run settle end (N publishes, K check(s), idle|quiet|limit)"
    let how = "none";
    if (existsSync(traceTmp)) {
      const m = /run settle end \(\d+ publishes, (\d+) check\(s\), (\w+)\)/.exec(readFileSync(traceTmp, "utf8"));
      if (m) how = `${m[2]}/${m[1]}`;
      const k = how.split("/")[0];
      settles[k] = (settles[k] ?? 0) + 1;
    }
    console.log(`${label} code=${r.code} ${ms}ms settle=${how} ${r.stdout.replace(/\s+/g, " ").slice(0, 100)}`);
    if (existsSync(traceTmp)) cpSync(traceTmp, path.join(values.out, `${label}.txt`));
    rmSync(traceTmp, { force: true });
  });
} finally {
  for (const l of lanes) {
    const left = await processesUnder(l.root);
    if (left.length) await killPids(left.map((p) => p.pid));
  }
  for (const d of laneFolders(NAME, process.pid, lanesN)) rmSync(d, { recursive: true, force: true });
}
console.log(`SUMMARY ${GROUP} L${lanesN}: ${bad} false clean, ${failed} failed, of ${runsN}; median ${median(times)} ms; settled ${JSON.stringify(settles)}`);
process.exit(bad || failed ? 1 : 0);
