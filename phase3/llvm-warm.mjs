// Warms the LLVM cache server for the run check's LLVM loops (2026-12-18): builds one batch of each named package with
// LLVM, alone, on win32 and win64, before the loops' shards start. In the run of 2026-12-18 the first VBCCR18 batch each
// shard built, while the other shards built theirs, went silent for 30 s (its build limit); every later VBCCR18 batch
// built in 7 to 13 s, and the same samples passed when run again (NOTES.md, "Liveness R5 and R8, and R7's gap"). Built
// once alone, a cold batch of that package takes 7.6 s (win32) and 6.7 s (win64).
//
// Each package's largest batch, staged as 3-run-check stages it (--llvm, --stage-to), is built with `tblaunch build
// --llvm` and the docs repo's test/harness.json (from its staging branch) with --package <name>, so the package's own
// limits apply, as in the loops. A build that fails is reported, not fatal: the warm-up only makes the cache warm.
//
//   node phase3/llvm-warm.mjs [--packages VBCCR18[,Other]] [--tblaunch <tblaunch.exe>] [--ide <twinBASIC.exe>]
//
// Exit 0 when every build ran (whatever its exit), 2 when the staging failed.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, LR, installExe, killPids, laneFolders, makeLanes, processesUnder, runTblaunch, useTblaunch } from "../phase2/lib.mjs";

const { values } = parseArgs({
  options: { packages: { type: "string", default: "VBCCR18" }, tblaunch: { type: "string" }, ide: { type: "string" } },
});
const packages = values.packages.split(",").filter(Boolean);
const exeDir = values.tblaunch ? path.dirname(path.resolve(LR, values.tblaunch)) : path.join(LR, "out", "launcher");
const ide = installExe(values.ide);
const NAME = "lr-llvm-warm";
const [lane] = makeLanes(ide, NAME, process.pid, 1);
let staged = true;

try {
  const harness = path.join(lane.tmp, "harness.json");
  writeFileSync(harness, execFileSync("git", ["-C", DOCS, "show", "staging:test/harness.json"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }), "utf8");
  for (const arch of ["win32", "win64"]) {
    useTblaunch(path.join(exeDir, arch === "win64" ? "tblaunch64.exe" : "tblaunch.exe"));
    for (const pkg of packages) {
      const to = path.join(lane.tmp, `stage-${pkg}-${arch}`);
      const s = spawnSync(
        process.execPath,
        [path.join(LR, "phase3", "3-run-check.mjs"), "--llvm", "--arch", arch, "--only", `Reference/Contributed/${pkg}/`, "--stage-to", to],
        { cwd: LR, encoding: "utf8", env: { ...process.env, LR_PREFIX: `${NAME}-stage` }, stdio: ["ignore", "pipe", "pipe"] },
      );
      if (s.status !== 0) {
        console.error(`${pkg} ${arch}: staging failed (exit ${s.status}):\n${s.stdout}\n${s.stderr}`);
        staged = false;
        continue;
      }
      const index = JSON.parse(readFileSync(path.join(to, "index.json"), "utf8"));
      if (!index.length) {
        console.log(`${pkg} ${arch}: no batch staged (none of its samples runs on ${arch})`);
        continue;
      }
      const big = index.reduce((a, b) => (b.samples > a.samples ? b : a));
      const out = path.join(lane.tmp, `out-${pkg}-${arch}`);
      mkdirSync(out, { recursive: true });
      const t0 = performance.now();
      const r = await runTblaunch(["build", big.dir, "--arch", arch, "--llvm", "--json", "--ide", lane.exe, "--out", out, "--harness", harness, "--package", pkg], {
        tag: `${pkg}-${arch}`,
        env: lane.env,
      });
      let message = null;
      try {
        message = JSON.parse(r.stdout).runs[0].message ?? null;
      } catch {
        message = r.stderr.trim().slice(0, 300) || null;
      }
      console.log(`${pkg} ${arch}: ${big.samples} samples, exit ${r.code}, ${Math.round(performance.now() - t0)} ms${message ? `, "${message}"` : ""}`);
      rmSync(out, { recursive: true, force: true });
    }
  }
} finally {
  const left = await processesUnder(lane.root);
  if (left.length) await killPids(left.map((p) => p.pid));
  for (const d of laneFolders(NAME, process.pid, 1)) rmSync(d, { recursive: true, force: true });
}
process.exit(staged ? 0 : 2);
