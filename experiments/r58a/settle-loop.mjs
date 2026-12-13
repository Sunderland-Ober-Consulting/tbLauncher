// r58a: does "every compiler thread is waiting" say a compile is over, on a busy machine? A loop of
// `tblaunch compile|build` over generic-body-error (the project whose late publish the settle window exists for),
// with LR_THREADPROBE=1 and a trace per run: the scratch build's ThreadProbe.twin logs the compiler's threads at done,
// at each publish after done, at +1/5/20/50/100 ms, at the window's end and a second after it. analyze.mjs reads the
// traces.
//
//   node experiments/r58a/settle-loop.mjs --exe <tblaunch.exe> --out <dir> [--cmd compile|build] [--arch win32]
//        [--lanes 4] [--runs 40] [--ide <twinBASIC.exe>] [--llvm] [--project <name under the docs repo's bugs/>]
//        [--no-probe] [--lr-project <name under this repo's projects/>] [--expect <exit code>] [--timeout <s>]
//        [--fail-traces] [--version-probe]
//
// --version-probe sets LR_VERSIONPROBE=1 (r60a, VersionProbe.twin): a run whose `threads` request has no reply at the
// settle's end reads on and asks again. Its trace is kept as VPROBE-<label>.txt when the run still gave the expected
// code, and such runs are marked VPROBE on stdout.
//
// --lr-project takes the project from this repo's projects/ (diag-load, diag-load-laa) in place of the docs repo's
// bugs/: the loop that looks for the compile that never counts as done (RESUME, 2026-12-09, open 1). --expect is the
// exit code every run must give (diag-load: 1); a run that gives another, a timeout (exit 3) among them, is counted
// as failed and its trace is kept as FAIL-<label>.txt. --fail-traces keeps the failed runs' traces and the first good
// one only. --timeout is tblaunch's compile limit (60 s unless given).
//
// --lr-src <name> takes the folder projects/<name>/src (llvmbuild, llvmbig), given to tblaunch as a folder: the LLVM
// build loops of liveness R7 (experiments/r7-llvm).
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
import { DOCS, LR, installExe, killPids, laneFolders, makeLanes, median, processesUnder, runLanes, runTblaunch, useTblaunch } from "../../phase2/lib.mjs";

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
    "lr-project": { type: "string" },
    "lr-src": { type: "string" },
    expect: { type: "string" },
    timeout: { type: "string", default: "60" },
    "fail-traces": { type: "boolean", default: false },
    "version-probe": { type: "boolean", default: false },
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
// --project may name a folder below bugs/ ("filed/interface-extends-itself"): the project has the last part's name
const PROJECT_DIR = values["lr-src"] ?? values["lr-project"] ?? values.project;
const PROJECT = path.basename(PROJECT_DIR);
const EXPECT = values.expect === undefined ? null : Number(values.expect);
let goodKept = false;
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
  // --lr-src: the project's folder (projects/<name>/src), copied whole to each lane and given to tblaunch as a folder
  const FOLDER = !!values["lr-src"];
  const src = FOLDER
    ? path.join(LR, "projects", PROJECT, "src")
    : values["lr-project"]
      ? path.join(LR, "projects", PROJECT, `${PROJECT}.twinproj`)
      : path.join(DOCS, "bugs", PROJECT_DIR, `${PROJECT}.twinproj`);
  for (const l of lanes) {
    l.proj = path.join(l.tmp, "proj");
    mkdirSync(l.proj, { recursive: true });
    if (FOLDER) cpSync(src, path.join(l.proj, "src"), { recursive: true });
    else cpSync(src, path.join(l.proj, `${PROJECT}.twinproj`));
  }
  const projArg = (lane) => (FOLDER ? path.join(lane.proj, "src") : path.join(lane.proj, `${PROJECT}.twinproj`));
  const items = Array.from({ length: runsN }, (_, i) => i + 1);
  await runLanes(lanes, items, async (n, lane) => {
    const traceTmp = path.join(lane.tmp, `trace-${n}.txt`);
    const args = [values.cmd, projArg(lane), "--arch", values.arch, "--json", "--ide", lane.exe, "--timeout", values.timeout, "--trace", traceTmp];
    if (values.cmd === "build") args.push("--out", path.join(lane.tmp, `out${n}`));
    // `compile` has no --llvm (CONTRACT.md): it takes the compiler options themselves
    if (values.llvm) args.push(...(values.cmd === "compile" ? ["--compiler-options", "+llvm"] : ["--llvm"]));
    const t0 = Date.now();
    const r = await runTblaunch(args, { tag: `l${lane.i}`, env: { ...lane.env, ...(values["no-probe"] ? {} : { LR_THREADPROBE: "1" }), ...(values["version-probe"] ? { LR_VERSIONPROBE: "1" } : {}) } });
    const ms = Date.now() - t0;
    times.push(ms);
    if (KNOWN_BAD && r.code === 0) bad++;
    const isFail = EXPECT === null ? r.code !== 0 && r.code !== 1 : r.code !== EXPECT;
    if (isFail) failed++;
    const label = `${GROUP}-L${lanesN}-run${String(n).padStart(2, "0")}`;
    // contract 25's trace line: "run settle end (N publishes, K check(s), idle|quiet|limit)"
    let how = "none";
    let vprobe = false;
    if (existsSync(traceTmp)) {
      const text = readFileSync(traceTmp, "utf8");
      vprobe = text.includes("vprobe end");
      const m = /run settle end \(\d+ publishes, (\d+) check\(s\), (\w+)\)/.exec(text);
      if (m) how = `${m[2]}/${m[1]}`;
      const k = how.split("/")[0];
      settles[k] = (settles[k] ?? 0) + 1;
    }
    console.log(`${isFail ? "FAIL " : vprobe ? "VPROBE " : ""}${label} code=${r.code} ${ms}ms settle=${how} ${r.stdout.replace(/\s+/g, " ").slice(0, isFail ? 400 : 100)}`);
    const keep = isFail || vprobe || !values["fail-traces"] || !goodKept;
    if (!isFail) goodKept = true;
    if (keep && existsSync(traceTmp)) cpSync(traceTmp, path.join(values.out, `${isFail ? "FAIL-" : vprobe ? "VPROBE-" : ""}${label}.txt`));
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
