// Liveness R5 (contract 39): a compiler that sends nothing on the debugger channel for 1 s and gains no CPU time is
// frozen, and the wait it is in ends as its limit would. tblaunch on one lane, a project of one module written here,
// whose [RunAfterBuild] procedure prints "before", sleeps 1.5 s and prints "after". The test hook
// TBLAUNCH_TEST_END_COMPILER suspends the compiler at three points:
//   freeze-compile      `compile`, suspended at StartCompiler's reply: exit 3, liveness {rule R5, baseline "debugger
//                       frame", ms 1000 to 1999}, the message "no finished compile within ... (liveness rule R5)"; the
//                       compile phase ends within 2.5 s
//   freeze-compile-off  the same with --liveness off: exit 3 at the compile limit (20 s from contract 51), no liveness member
//   freeze-build        `build`, suspended right after doBuild: exit 5, R5, "the compiler stopped answering during the
//                       build; ... (liveness rule R5)"; the build phase ends within 2.5 s
//   freeze-run          `run`, suspended at the Executing line: exit 5, R5, run.timedOut, "the procedure did not return:
//                       the compiler stopped answering while it ran; ..."; the compilerRun phase ends within 2.5 s
//   plain-build         `build`, no hook: exit 0, no liveness member
//   plain-run           `run`, no hook: exit 0, no liveness member, "before" and "after" printed: the 1.5 s the procedure
//                       sleeps, printing nothing, is not taken for a frozen compiler (it answers the heartbeat)
// Exit 0 when every case is as above, 1 otherwise.
//
//   node experiments/r5-frozen/r5-check.mjs --exe <tblaunch.exe> [--arch win32|win64] [--ide <twinBASIC.exe>]
//
// Rules: processes end by pid; the lane folders are removed at the end by path; nothing polls.
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, installExe, killPids, laneFolders, makeLanes, processesUnder, runTblaunch, useTblaunch } from "../../phase2/lib.mjs";

const { values } = parseArgs({
  options: { exe: { type: "string" }, arch: { type: "string", default: "win32" }, ide: { type: "string" } },
});
if (!values.exe) {
  console.error("usage: r5-check.mjs --exe <tblaunch.exe> [--arch win32|win64] [--ide <twinBASIC.exe>]");
  process.exit(2);
}
useTblaunch(values.exe);
const ide = installExe(values.ide);
const NAME = `lr-r5-check-${values.arch}`;
const [lane] = makeLanes(ide, NAME, process.pid, 1);
const SUFFIX = "(liveness rule R5)";
const STARTUP = `Module Startup
    Private Declare PtrSafe Sub Sleep Lib "kernel32" (ByVal ms As Long)

    Public Sub Main()
    End Sub

    [RunAfterBuild]
    Private Sub Built()
        Debug.Print "before"
        Sleep 1500
        Debug.Print "after"
    End Sub

End Module
`;
let bad = 0;
let cases = 0;

function judge(name, problems, line) {
  cases++;
  if (problems.length) bad++;
  console.log(`${problems.length ? "FAIL" : "ok  "} ${name}: ${line}${problems.length ? ` -- ${problems.join("; ")}` : ""}`);
}

const phaseMs = (j, name) => {
  const ph = j?.phases?.[name];
  return ph ? Math.round(ph.to - ph.from) : null;
};

try {
  const src = path.join(lane.tmp, "src");
  mkdirSync(path.join(src, "Sources"), { recursive: true });
  copyFileSync(path.join(DOCS, "bugs", "filed", "llvm-unhandled-error-crash", "src", "Settings"), path.join(src, "Settings"));
  writeFileSync(path.join(src, "Sources", "Startup.twin"), STARTUP.replace(/\n/g, "\r\n"));
  // a module of 2,000 small functions, so that the compile takes a few hundred ms: with the one module above it was
  // done, and its diagnostics on their way, before freeze-compile suspended the compiler at StartCompiler's reply
  // (the landing run of 2026-12-14: exit 0 with --liveness off)
  const bulk = ["Module Bulk"];
  for (let k = 1; k <= 2000; k++) bulk.push(`    Public Function F${k}(ByVal n As Long) As Long`, `        F${k} = n * ${k} + Len(CStr(n Xor ${k}))`, "    End Function");
  bulk.push("End Module", "");
  writeFileSync(path.join(src, "Sources", "Bulk.twin"), bulk.join("\r\n"));
  const run = async (name, verb, extra, hook) => {
    const out = path.join(lane.tmp, `out-${name}`);
    mkdirSync(out, { recursive: true });
    const args = [verb, src, "--arch", values.arch, "--json", "--ide", lane.exe, ...(verb === "compile" ? [] : ["--out", out]), ...extra];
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
  // a frozen case: its exit, R5, the message's start, and the phase that ended within 2.5 s of its start
  const frozen = async (name, verb, hook, exit, start, phase, more) => {
    const r = await run(name, verb, [], hook);
    const p = [];
    const lv = r.j?.liveness;
    if (r.code !== exit) p.push(`exit ${r.code}, not ${exit}`);
    if (lv?.rule !== "R5") p.push(`liveness ${JSON.stringify(lv ?? null)}, not R5`);
    else {
      if (lv.baseline !== "debugger frame") p.push(`baseline ${lv.baseline}`);
      if (!(lv.ms >= 1000 && lv.ms < 2000)) p.push(`ms ${lv.ms}, not 1000 to 1999`);
    }
    const m = r.j?.message ?? "";
    if (!m.startsWith(start) || !m.includes(SUFFIX)) p.push(`message "${m}"`);
    const ms = phaseMs(r.j, phase);
    if (ms === null) p.push(`no ${phase} phase in the JSON`);
    else if (ms >= 2500) p.push(`the ${phase} phase took ${ms} ms`);
    if (more) more(r, p);
    judge(name, p, `exit ${r.code}, ${r.wall} ms (${phase} phase ${ms} ms), liveness ${JSON.stringify(lv ?? null)}, message "${m}"${r.j ? "" : ` (stdout: ${r.text})`}`);
  };

  await frozen("freeze-compile", "compile", "freeze-compile", 3, "no finished compile within ", "compile");
  {
    const r = await run("freeze-compile-off", "compile", ["--liveness", "off"], "freeze-compile");
    const p = [];
    const m = r.j?.message ?? "";
    if (r.code !== 3) p.push(`exit ${r.code}, not 3`);
    if (r.j?.liveness) p.push(`liveness ${JSON.stringify(r.j.liveness)} with --liveness off`);
    if (!m.startsWith("no finished compile within 20000 ms") || m.includes("liveness rule")) p.push(`message "${m}"`);
    judge("freeze-compile-off", p, `exit ${r.code}, ${r.wall} ms, message "${m}"${r.j ? "" : ` (stdout: ${r.text})`}`);
  }
  await frozen("freeze-build", "build", "freeze-build", 5, "the compiler stopped answering during the build; ", "build");
  await frozen("freeze-run", "run", "freeze-run", 5, "the procedure did not return: the compiler stopped answering while it ran; ", "compilerRun", (r, p) => {
    if (r.j?.run?.timedOut !== true) p.push(`run.timedOut ${JSON.stringify(r.j?.run?.timedOut)}`);
  });
  for (const verb of ["build", "run"]) {
    const r = await run(`plain-${verb}`, verb, [], null);
    const p = [];
    if (r.code !== 0) p.push(`exit ${r.code}, not 0: ${r.j?.message ?? r.text}`);
    if (r.j?.liveness) p.push(`liveness ${JSON.stringify(r.j.liveness)} on a healthy ${verb}`);
    // run.output holds the build's console lines before the procedure's
    if (verb === "run" && JSON.stringify((r.j?.run?.output ?? []).slice(-2)) !== JSON.stringify(["before", "after"])) p.push(`output ${JSON.stringify(r.j?.run?.output ?? null)}`);
    judge(`plain-${verb}`, p, `exit ${r.code}, ${r.wall} ms`);
  }
} finally {
  const left = await processesUnder(lane.root);
  if (left.length) await killPids(left.map((p) => p.pid));
  for (const d of laneFolders(NAME, process.pid, 1)) rmSync(d, { recursive: true, force: true });
}
console.log(`SUMMARY r5-check ${values.arch}: ${bad ? `${bad} of ${cases} case(s) failed` : `all ${cases} cases as expected`}`);
process.exit(bad ? 1 : 0);
