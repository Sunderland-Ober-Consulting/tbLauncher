// Liveness R7 (contract 38; its gap 10 s from contract 39, 2 s before): an LLVM build that stops sending progress events
// ends 10 s after its last one, and only then. `tblaunch build --llvm` of projects/llvmbuild/src, on one lane:
//   stall       TBLAUNCH_TEST_END_COMPILER=llvm-stall suspends the compiler at its first progress event, with a build
//               limit of 30 s (under the default 10 s, which runs from doBuild, the limit comes first): exit 5,
//               liveness {rule R7, baseline "build progress event", ms 10000 to 10999}, the message "the build started
//               and reported nothing for <s> s after its last LLVM progress event (liveness rule R7)"; its build
//               phase ends within 11.5 s, and the stopped compiler is ended without a Shutdown wait (stall-end: the
//               run takes less than 15 s more than plain)
//   stall-limit the same with the default limit: exit 5 at the limit, no liveness member, the limit's message
//   stall-off   the same with --liveness off: exit 5 at the build limit, no liveness member, contract 37's message
//   plain       no hook: exit 0, no liveness member
// A stalled case whose compiler was suspended only after its build was over has tested nothing, and is run again, at most
// three times in all: on a busy machine tblaunch can read the first progress event that late (NOTES.md, "r7-check: a
// build stopped too late"). Such a run wrote its file and its compiler did not end at Shutdown; one stopped in time
// writes no file, so a rule that fails to end it is never taken for this.
// Exit 0 when every case is as above, 1 otherwise.
//
//   node experiments/r7-llvm/r7-check.mjs --exe <tblaunch.exe> [--arch win32|win64] [--ide <twinBASIC.exe>]
//
// Rules: processes end by pid; the lane folders are removed at the end by path; nothing polls.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { LR, installExe, killPids, laneFolders, makeLanes, processesUnder, runTblaunch, useTblaunch } from "../../phase2/lib.mjs";

const { values } = parseArgs({
  options: { exe: { type: "string" }, arch: { type: "string", default: "win32" }, ide: { type: "string" } },
});
if (!values.exe) {
  console.error("usage: r7-check.mjs --exe <tblaunch.exe> [--arch win32|win64] [--ide <twinBASIC.exe>]");
  process.exit(2);
}
useTblaunch(values.exe);
const ide = installExe(values.ide);
const NAME = `lr-r7-check-${values.arch}`;
const [lane] = makeLanes(ide, NAME, process.pid, 1);
const PREFIX = "the build started and reported nothing for ";
let bad = 0;
let stallWall = 0;

function judge(name, problems, line) {
  if (problems.length) bad++;
  console.log(`${problems.length ? "FAIL" : "ok  "} ${name}: ${line}${problems.length ? ` -- ${problems.join("; ")}` : ""}`);
}

try {
  const src = path.join(lane.tmp, "src");
  cpSync(path.join(LR, "projects", "llvmbuild", "src"), src, { recursive: true });
  const run = async (name, extra, hook) => {
    for (let i = 1; ; i++) {
      const r = await runOnce(name, extra, hook);
      const late = hook && r.code === 0 && r.j?.built && !r.j.exited && (r.j.notes ?? []).some((n) => n.startsWith("the compiler did not end within"));
      if (!late || i === 3) return r;
      console.log(`     ${name}: the compiler was stopped after its build was over (${r.wall} ms): run again`);
    }
  };
  const runOnce = async (name, extra, hook) => {
    const out = path.join(lane.tmp, `out-${name}`);
    mkdirSync(out, { recursive: true });
    const args = ["build", src, "--arch", values.arch, "--llvm", "--json", "--ide", lane.exe, "--out", out, ...extra];
    const t0 = performance.now();
    const r = await runTblaunch(args, { tag: name, env: { ...lane.env, ...(hook ? { TBLAUNCH_TEST_END_COMPILER: hook } : {}) } });
    const wall = Math.round(performance.now() - t0);
    let j = null;
    try {
      j = JSON.parse(r.stdout).runs[0];
    } catch {
      // judged below: no run object
    }
    return { code: r.code, j, wall, text: r.stdout.replace(/\s+/g, " ").slice(0, 300) };
  };

  {
    const r = await run("stall", ["--build-timeout", "30"], "llvm-stall");
    const p = [];
    const lv = r.j?.liveness;
    if (r.code !== 5) p.push(`exit ${r.code}, not 5`);
    if (lv?.rule !== "R7") p.push(`liveness ${JSON.stringify(lv ?? null)}, not R7`);
    else {
      if (lv.baseline !== "build progress event") p.push(`baseline ${lv.baseline}`);
      if (!(lv.ms >= 10000 && lv.ms < 11000)) p.push(`ms ${lv.ms}, not 10000 to 10999`);
    }
    const m = r.j?.message ?? "";
    if (!m.startsWith(PREFIX) || !m.endsWith("after its last LLVM progress event (liveness rule R7)")) p.push(`message "${m}"`);
    // the rule's 10 s, where the limit's 30 s would have run from doBuild: the build phase ends at about 10 s; and the
    // stopped compiler is ended with its job, not sent Shutdown and waited for 5 s, so the run is the plain run's
    // time and the gap, not 5 s more
    const ph = r.j?.phases?.build;
    const buildMs = ph ? Math.round(ph.to - ph.from) : null;
    if (buildMs === null) p.push("no build phase in the JSON");
    else if (buildMs >= 11000 + 500) p.push(`the build phase took ${buildMs} ms`);
    stallWall = r.wall;
    judge("stall", p, `exit ${r.code}, ${r.wall} ms (build phase ${buildMs} ms), liveness ${JSON.stringify(lv ?? null)}, message "${m}"${r.j ? "" : ` (stdout: ${r.text})`}`);
  }
  for (const [name, extra] of [
    ["stall-limit", []],
    ["stall-off", ["--liveness", "off"]],
  ]) {
    const r = await run(name, extra, "llvm-stall");
    const p = [];
    const m = r.j?.message ?? "";
    if (r.code !== 5) p.push(`exit ${r.code}, not 5`);
    if (r.j?.liveness) p.push(`liveness ${JSON.stringify(r.j.liveness)}${name === "stall-off" ? " with --liveness off" : ": the limit should come first"}`);
    if (m !== `${PREFIX}10 s`) p.push(`message "${m}"`);
    judge(name, p, `exit ${r.code}, ${r.wall} ms, message "${m}"${r.j ? "" : ` (stdout: ${r.text})`}`);
  }
  {
    const r = await run("plain", [], null);
    const p = [];
    if (r.code !== 0) p.push(`exit ${r.code}, not 0: ${r.j?.message ?? r.text}`);
    if (r.j?.liveness) p.push(`liveness ${JSON.stringify(r.j.liveness)} on a healthy build`);
    judge("plain", p, `exit ${r.code}, ${r.wall} ms`);
    // the stalled run: the plain run, the 10 s gap, and less than the 5 s a Shutdown wait would add
    const q = stallWall - r.wall;
    judge("stall-end", q >= 10000 + 5000 ? [`the stalled run took ${q} ms more than the plain one: was the stopped compiler sent Shutdown?`] : [], `the stalled run took ${q} ms more than the plain one`);
  }
} finally {
  const left = await processesUnder(lane.root);
  if (left.length) await killPids(left.map((p) => p.pid));
  for (const d of laneFolders(NAME, process.pid, 1)) rmSync(d, { recursive: true, force: true });
}
console.log(`SUMMARY r7-check ${values.arch}: ${bad ? `${bad} case(s) failed` : "all 5 cases as expected"}`);
process.exit(bad ? 1 : 0);
