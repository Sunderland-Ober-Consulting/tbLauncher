// The LLVM exe exclusion loop (step 15a): run `3-run-check.mjs --exe --llvm --no-bisect` with a growing baseline of
// expected failures, leaving the dying samples of the baseline out of each run (--skip-expected), until a run exposes no
// new dying sample (or a group of batches that does not build); then one final `--expect` run that must show 0 new.
//
//   node phase3/15a-llvm-loop.mjs [--baseline phase3/llvm-exe-win32.expect.json] [--max 12] [--run-timeout s: tblaunch's own limit unless given] [--arch win32]
//
// Each iteration: `--expect <baseline> --skip-expected --write-expect <baseline>`, so what the run exposes (dying
// samples, groups that do not build, mismatches) is written into the baseline for the next one. A sample that matched
// in an earlier iteration and fails now, with no entry in the baseline, is a suspect (it may depend on a sample that was
// left out, or be flaky): it is written to the baseline all the same, but named in `phase3/15a-llvm-loop.suspects.json`
// and in the log, to be looked at. Logs and JSON: phase3/15a-llvm-run<i>.{log,json}, phase3/15a-llvm-final.{log,json}.
// The docs repo's exclusion list (test/example-exclusions.json) is read by 3-run-check (r26a): its samples are not "left out as
// expected" but excluded, counted apart (GdiPlus under LLVM exe is excluded there, so no --only is needed for it). The
// iterations pass --no-canaries; the final run takes the canaries (their lines are printed, a re-probe finding exits 1).
// The temp prefix is lr-15a; the private copy of the install is removed after each run.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { takeCacheLease } from "./r20a-lease.mjs";

const { values } = parseArgs({
  options: {
    baseline: { type: "string", default: "phase3/llvm-exe-win32.expect.json" },
    max: { type: "string", default: "12" },
    // 2026-10-18 (the owner: tblaunch's limits are seconds): no default (it was 40). Passed to 3-run-check only when given;
    // otherwise tblaunch's own run limits apply.
    "run-timeout": { type: "string" },
    arch: { type: "string", default: "win32" },
    prefix: { type: "string", default: "lr-15a" },
    only: { type: "string" }, // passed to 3-run-check (r20a: for a short loop)
    tblaunch: { type: "string" }, // passed to 3-run-check (the tblaunch to run; its default otherwise)
    shard: { type: "string" }, // passed to 3-run-check: this loop's share of the units ("i/n"); merge-expect.mjs joins the shards' baselines
    // passed to 3-run-check: the samples in a batch. A run finds only the first death in a batch (--no-bisect), so a batch
    // with many dying samples costs an iteration for each; smaller batches find more of them in one (2026-12-14)
    batch: { type: "string" },
    fresh: { type: "boolean", default: false }, // start from an empty baseline, whatever the file holds (it is written so)
    ide: { type: "string" }, // passed to 3-run-check, and names the install the cache lease is taken for
    "no-cache-lease": { type: "boolean", default: false }, // r20a: no lease on the LLVM cache server, here or in the children
    "out-prefix": { type: "string", default: "15a-llvm" }, // phase3/<out-prefix>-run<i>.{log,json}, -final, -loop.suspects.json
  },
});
const LR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const check = path.join(LR, "phase3", "3-run-check.mjs");
const base = path.resolve(LR, values.baseline);
const common = ["--exe", "--llvm", "--no-bisect", "--arch", values.arch];
if (values["run-timeout"] !== undefined) common.push("--run-timeout", values["run-timeout"]);
if (values.only) common.push("--only", values.only);
if (values.ide) common.push("--ide", values.ide);
if (values.tblaunch) common.push("--tblaunch", values.tblaunch);
if (values.shard) common.push("--shard", values.shard);
if (values.batch) common.push("--batch", values.batch);
if (values.fresh || !existsSync(base)) {
  mkdirSync(path.dirname(base), { recursive: true });
  writeFileSync(base, `${JSON.stringify({ format: 1, modes: {} })}\n`, "utf8");
}
// --out-prefix may name a folder (../out/...): the logs and JSON go there
mkdirSync(path.dirname(path.join(LR, "phase3", values["out-prefix"])), { recursive: true });
if (values["no-cache-lease"]) common.push("--no-cache-lease");
// One lease on the LLVM cache server across every run (r20a), so that the server lives between the 3-run-check children and no child
// starts, or finds, a server that belongs to another run's job.
const cacheLease = await takeCacheLease({ ide: values.ide, enabled: !values["no-cache-lease"], tag: "15a-llvm-loop" });
const env = { ...process.env, LR_PREFIX: values.prefix };

function run(label, extra) {
  const log = path.join(LR, "phase3", `${values["out-prefix"]}-${label}.log`);
  const json = path.join(LR, "phase3", `${values["out-prefix"]}-${label}.json`);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [check, ...common, ...extra, "--out", json], { cwd: LR, env, encoding: "utf8", maxBuffer: 1 << 28 });
  writeFileSync(log, `${r.stdout}${r.stderr ? `\n--- stderr\n${r.stderr}` : ""}`, "utf8");
  rmSync(path.join(tmpdir(), `${values.prefix}-run-ide`), { recursive: true, force: true });
  console.log(`[${label}] exit ${r.status}, ${Math.round((Date.now() - t0) / 1000)} s`);
  if (!existsSync(json)) {
    console.log(`[${label}] no result JSON: see ${log}`);
    process.exit(2);
  }
  return JSON.parse(readFileSync(json, "utf8"));
}

const everMatched = new Set();
const suspects = [];
const summary = [];
let converged = false;
for (let i = 1; i <= Number(values.max); i++) {
  const j = run(`run${i}`, ["--expect", base, "--skip-expected", "--write-expect", base, "--no-canaries"]);
  const e = j.expect;
  const diers = e.new.filter((n) => n.entry.kind === "dies" || n.entry.kind === "buildFails");
  const others = e.new.filter((n) => n.entry.kind === "mismatch");
  const changed = e.new.filter((n) => n.was);
  const sus = e.new.filter((n) => !n.was && everMatched.has(n.id));
  for (const s of sus) suspects.push({ iteration: i, id: s.id, entry: s.entry });
  for (const id of e.matched) everMatched.add(id);
  const line = {
    iteration: i,
    ran: j.stats.ran,
    matched: j.stats.matched,
    notRun: e.notRun.length,
    skipped: e.skipped.length,
    excluded: e.excluded?.length ?? 0,
    expected: e.expected.length,
    gone: e.gone.length,
    newDying: diers.map((n) => n.id),
    newMismatch: others.length,
    changedFromBaseline: changed.map((n) => n.id),
    suspects: sus.map((n) => n.id),
  };
  summary.push(line);
  console.log(JSON.stringify(line));
  writeFileSync(path.join(LR, "phase3", `${values["out-prefix"]}-loop.suspects.json`), `${JSON.stringify({ suspects, summary }, null, 1)}\n`, "utf8");
  if (diers.length === 0) {
    converged = true;
    break;
  }
}
if (!converged) console.log("not converged: --max reached");
const f = run("final", ["--expect", base, "--skip-expected"]);
const fe = f.expect;
console.log(
  `[final] ${fe.expected.length} expected, ${fe.gone.length} gone, ${fe.new.length} new, ${fe.skipped.length} left out as expected, ${fe.excluded?.length ?? 0} excluded by the docs list, ${fe.notRun.length} not run; ` +
    `ran ${f.stats.ran}, matched ${f.stats.matched}, batches ${f.stats.batches}`,
);
const cx = f.exclusions ?? { canaryLines: [], canaryFindings: [] };
for (const l of cx.canaryLines) console.log(`[final] canary: ${l}`);
for (const l of cx.canaryFindings) console.log(`[final] FINDING  ${l}`);
writeFileSync(path.join(LR, "phase3", `${values["out-prefix"]}-loop.suspects.json`), `${JSON.stringify({ suspects, summary, canaries: cx.canaryLines, canaryFindings: cx.canaryFindings, final: { expected: fe.expected.length, gone: fe.gone.length, new: fe.new, skipped: fe.skipped.length, excluded: fe.excluded?.length ?? 0, notRun: fe.notRun.length } }, null, 1)}\n`, "utf8");
await cacheLease.release();
process.exit(fe.new.length || fe.notRun.length || cx.canaryFindings.length ? 1 : 0);
