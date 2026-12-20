// Why r7-check's stalled builds now and then end with exit 0 (NOTES.md, "r7-check: a build stopped too late"):
// TBLAUNCH_TEST_END_COMPILER=llvm-stall suspends the compiler at a progress event that is not the last one, so a build
// that sends none but the last is never suspended. Is that a build whose code the LLVM cache server has already (no), or
// one whose first event tblaunch reads only when the build is over (yes)? jobs/stall-cause.job.json runs it.
//
//   node experiments/r7-llvm/stall-cause.mjs warm|cold --exe <tblaunch.exe> [--arch win32|win64] [--rounds 12]
//                                                 [--project llvmbuild|llvmbig] [--late]
//
// warm builds the same text each round, built once before without the hook; cold builds a text with new numbers in its
// procedures each round (freshNumbers). --late is for the build of late-source.mjs. One line a round: the exit code, the build phase, the
// progress events and whether the hook suspended the compiler, from the trace. Exit 0 when every round ran.
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { LR, installExe, killPids, laneFolders, makeLanes, processesUnder, runTblaunch, useTblaunch } from "../../phase2/lib.mjs";
import { freshNumbers } from "./fresh-numbers.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { exe: { type: "string" }, arch: { type: "string", default: "win32" }, rounds: { type: "string", default: "12" }, project: { type: "string", default: "llvmbuild" }, late: { type: "boolean" } },
});
const [kind] = positionals;
if (!values.exe || !["warm", "cold"].includes(kind)) {
  console.error("usage: stall-cause.mjs warm|cold --exe <tblaunch.exe> [--arch win32|win64] [--rounds 12]");
  process.exit(2);
}
useTblaunch(values.exe);
const NAME = `lr-stall-cause-${values.late ? "late" : kind}-${values.project}-${values.arch}`;
const [lane] = makeLanes(installExe(), NAME, process.pid, 1);
const tally = {};
try {
  const src = path.join(lane.tmp, "src");
  cpSync(path.join(LR, "projects", values.project, "src"), src, { recursive: true });
  const build = async (tag, hook) => {
    const out = path.join(lane.tmp, "out");
    const trace = path.join(lane.tmp, `${tag}.txt`);
    mkdirSync(out, { recursive: true });
    const args = ["build", src, "--arch", values.arch, "--llvm", "--json", "--build-timeout", "3", "--trace", trace, "--ide", lane.exe, "--out", out];
    const t0 = performance.now();
    const r = await runTblaunch(args, { tag, env: { ...lane.env, ...(values.late ? { LR_LATE: "1" } : {}), ...(hook ? { TBLAUNCH_TEST_END_COMPILER: "llvm-stall" } : {}) } });
    const t = readFileSync(trace, "utf8");
    const run = JSON.parse(r.stdout).runs[0];
    const ph = run.phases?.build;
    return {
      exit: r.code,
      wallMs: Math.round(performance.now() - t0),
      buildMs: ph ? Math.round(ph.to - ph.from) : null,
      progress: [...t.matchAll(/build progress percent10=(\S+)/g)].map((m) => m[1]).join(" "),
      suspended: t.includes("test hook: the compiler suspended"),
      // the compiler had written its file before it was stopped, and could not end at Shutdown
      built: !!run.built,
      exited: run.exited?.code ?? null,
      notes: run.notes,
    };
  };
  if (kind === "warm") console.log(`first ${JSON.stringify(await build("first", false))}`);
  for (let i = 0; i < Number(values.rounds); i++) {
    if (kind === "cold") freshNumbers(src);
    const r = await build(`r${i}`, true);
    const key = `${r.suspended ? "suspended" : "never suspended"}, exit ${r.exit}`;
    tally[key] = (tally[key] ?? 0) + 1;
    console.log(`${kind} ${i} ${JSON.stringify(r)}`);
  }
} finally {
  const left = await processesUnder(lane.root);
  if (left.length) await killPids(left.map((p) => p.pid));
  for (const d of laneFolders(NAME, process.pid, 1)) rmSync(d, { recursive: true, force: true });
}
console.log(`SUMMARY ${kind} ${values.arch}: ${JSON.stringify(tally)}`);
