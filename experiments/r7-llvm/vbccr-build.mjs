// How long a VBCCR18 LLVM build takes, and how its progress events are spaced (2026-12-14). In the run-expect job of that
// day every VBCCR18 batch under LLVM failed: "the build started and reported nothing for 10 s" (the build limit), and on
// win64 R7 ("2.06 s after its last LLVM progress event"); contract 38's R7 and its 10 s were measured on small projects
// only. This builds one VBCCR18 batch at a time, staged as 3-run-check stages it (--llvm, --stage-to), with
// --liveness off and a build limit of 60 s (the owner's word, for this measurement only), and a trace each, so that
// neither R7 nor the usual limit ends a build that is slow but alive.
//
// Cases: the 120-sample batch and a 2-sample one (the package's size against the batch's), win32 and win64, --runs each,
// one build at a time. Each line: exit, wall, the build phase, the message. Then experiments/r7-llvm/progress.mjs over the
// traces: first event, largest gap, tail, build time, per group (vbccr-<batch>-<arch>).
//
//   node experiments/r7-llvm/vbccr-build.mjs --out <folder> [--runs 3] [--dir <folder with tblaunch.exe and tblaunch64.exe>]
//
// The traces and a summary.json go to <folder>/traces and <folder>. Exit 0 when every build ran (whatever its exit), 2
// when the staging failed. Rules: processes end by pid; the lane folders and the staging are removed at the end by path.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { LR, installExe, killPids, laneFolders, makeLanes, processesUnder, runTblaunch, useTblaunch } from "../../phase2/lib.mjs";

const { values } = parseArgs({
  options: { out: { type: "string" }, runs: { type: "string", default: "3" }, dir: { type: "string" }, ide: { type: "string" } },
});
if (!values.out) {
  console.error("usage: vbccr-build.mjs --out <folder> [--runs 3] [--dir <folder>]");
  process.exit(2);
}
const out = path.resolve(LR, values.out);
const traces = path.join(out, "traces");
rmSync(out, { recursive: true, force: true });
mkdirSync(traces, { recursive: true });
const exeDir = values.dir ? path.resolve(LR, values.dir) : path.join(LR, "out", "launcher");
const ide = installExe(values.ide);
const NAME = "lr-vbccr-build";
const [lane] = makeLanes(ide, NAME, process.pid, 1);
const LIMIT = "60";

function stage(arch) {
  const to = path.join(lane.tmp, `stage-${arch}`);
  const r = spawnSync(
    process.execPath,
    // staged as the plain run stages (not --exe: its Debug.Print calls a TbRun class that only `run --print-sink` adds)
    [path.join(LR, "phase3", "3-run-check.mjs"), "--llvm", "--arch", arch, "--only", "Reference/Contributed/VBCCR18/", "--stage-to", to],
    { cwd: LR, encoding: "utf8", env: { ...process.env, LR_PREFIX: `${NAME}-stage-${arch}` }, stdio: ["ignore", "pipe", "pipe"] },
  );
  if (r.status !== 0) {
    console.error(`staging ${arch} failed (exit ${r.status}):\n${r.stdout}\n${r.stderr}`);
    process.exit(2);
  }
  const index = JSON.parse(readFileSync(path.join(to, "index.json"), "utf8"));
  const big = index.reduce((a, b) => (b.samples > a.samples ? b : a));
  const small = index.filter((b) => b.samples <= 2)[0] ?? index.reduce((a, b) => (b.samples < a.samples ? b : a));
  return [
    { label: `vbccr-${big.samples}-${arch}`, dir: big.dir, samples: big.samples },
    { label: `vbccr-${small.samples}-${arch}`, dir: small.dir, samples: small.samples },
  ];
}

const rows = [];
try {
  for (const arch of ["win32", "win64"]) {
    useTblaunch(path.join(exeDir, arch === "win64" ? "tblaunch64.exe" : "tblaunch.exe"));
    for (const c of stage(arch)) {
      for (let k = 1; k <= Number(values.runs); k++) {
        const o = path.join(lane.tmp, `out-${c.label}-${k}`);
        mkdirSync(o, { recursive: true });
        const trace = path.join(traces, `${c.label}-L1-run${String(k).padStart(2, "0")}.txt`);
        const args = ["build", c.dir, "--arch", arch, "--llvm", "--json", "--ide", lane.exe, "--out", o, "--liveness", "off", "--build-timeout", LIMIT, "--trace", trace];
        const t0 = performance.now();
        const r = await runTblaunch(args, { tag: c.label, env: lane.env });
        const wall = Math.round(performance.now() - t0);
        let j = null;
        try {
          j = JSON.parse(r.stdout).runs[0];
        } catch {
          // reported below
        }
        const ph = j?.phases?.build;
        const build = ph ? Math.round(ph.to - ph.from) : null;
        const message = j?.message ?? (r.code === 1 && j?.rows?.length ? `${j.rows.length} diagnostic row(s), the first: ${j.rows[0]}` : j ? null : r.stderr.trim().slice(0, 300));
        const row = { case: c.label, samples: c.samples, arch, run: k, exit: r.code, wall, build, message };
        rows.push(row);
        console.log(`${c.label} run ${k}: exit ${r.code}, ${wall} ms, build phase ${build} ms${row.message ? `, "${row.message}"` : ""}`);
        rmSync(o, { recursive: true, force: true });
      }
    }
  }
} finally {
  const left = await processesUnder(lane.root);
  if (left.length) await killPids(left.map((p) => p.pid));
  for (const d of laneFolders(NAME, process.pid, 1)) rmSync(d, { recursive: true, force: true });
}
const p = spawnSync(process.execPath, [path.join(LR, "experiments", "r7-llvm", "progress.mjs"), traces, "--json", path.join(out, "progress.json")], {
  cwd: LR,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
});
console.log(p.stdout + (p.stderr ? `\n${p.stderr}` : ""));
writeFileSync(path.join(out, "summary.json"), `${JSON.stringify({ limit: Number(LIMIT), rows }, null, 1)}\n`, "utf8");
process.exit(0);
