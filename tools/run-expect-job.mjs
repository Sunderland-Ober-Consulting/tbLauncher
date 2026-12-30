// Writes jobs/run-expect.job.json: the expectations files of the run check's exe modes for one beta, made in shards
// (3-run-check.mjs --shard i/n), so that Warden runs them side by side. Change the shard counts here and run it again:
//
//   node tools/run-expect-job.mjs
//
// For each plain exe mode: the shards write their files under out/run-expect/<beta>/ (--write-expect), merge-expect.mjs
// joins them into phase3/<mode>-<beta>.expect.json, and the shards run again against it (--expect). For each LLVM mode:
// each shard runs the exclusion loop (15a-llvm-loop.mjs --shard, its own baseline from empty, its own final --expect run),
// and merge-expect.mjs joins the shards' baselines. The LLVM units use Warden's llvm-cache service, which takes as many at
// once as its lanes; before them `llvm-warm` builds the packages of param `warm` once, alone (phase3/llvm-warm.mjs), since
// several shards' first LLVM builds of one package at once stalled. `prepare` empties out/run-expect/<beta>/ first, so
// that no file of an earlier run is joined.
// The tblaunch is the installed one (param tblaunch), so that the files are made by the tblaunch the regression runs use.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODES = [
  { name: "exe32", arch: "win32", llvm: false, shards: 8, file: "exe-win32" },
  { name: "exe64", arch: "win64", llvm: false, shards: 4, file: "exe-win64" },
  { name: "llvm32", arch: "win32", llvm: true, shards: 4, file: "llvm-exe-win32" },
  { name: "llvm64", arch: "win64", llvm: true, shards: 2, file: "llvm-exe-win64" },
];
const DIR = "out\\run-expect\\{beta}";

const processes = [
  {
    name: "prepare",
    plain: true,
    cwd: "..",
    // Drover reads {name} as a placeholder: the literal braces are doubled
    run: ["node", "-e", "require('fs').rmSync(process.argv[1], {{ recursive: true, force: true }})", DIR],
  },
  // the LLVM cache server warmed for the packages whose first LLVM builds, made by several shards at once, stalled
  // (phase3/llvm-warm.mjs); the LLVM shards wait for it to end, whatever its exit
  {
    name: "llvm-warm",
    plain: true,
    after: ["prepare"],
    cwd: "..",
    uses: ["llvm-cache"],
    run: ["node", "phase3/llvm-warm.mjs", "--packages", "{warm}", "--tblaunch", "{tblaunch}"],
  },
];
const sets = {};
for (const m of MODES) {
  const units = [];
  const shardFiles = [];
  for (let i = 1; i <= m.shards; i++) {
    const shard = `${i}/${m.shards}`;
    if (m.llvm) {
      const base = `${DIR}\\${m.name}-s${i}.expect.json`;
      shardFiles.push(base);
      units.push({
        name: `${m.name}-s${i}`,
        plain: true,
        after: ["prepare", { name: "llvm-warm", ended: true }],
        cwd: "..",
        uses: ["llvm-cache"],
        run: ["node", "phase3/15a-llvm-loop.mjs", "--arch", m.arch, "--shard", shard, "--fresh", "--baseline", base, "--batch", "{llvmBatch}",
          "--prefix", `lr-rx-${m.name}-s${i}`, "--out-prefix", `..\\${DIR}\\${m.name}-s${i}`, "--max", "{max}", "--tblaunch", "{tblaunch}"],
      });
    } else {
      const file = `${DIR}\\${m.name}-s${i}.expect.json`;
      shardFiles.push(file);
      units.push({
        name: `${m.name}-write-s${i}`,
        plain: true,
        after: ["prepare"],
        cwd: "..",
        env: { LR_PREFIX: `lr-rx-${m.name}-w${i}` },
        run: ["node", "phase3/3-run-check.mjs", "--tblaunch", "{tblaunch}", "--exe", "--arch", m.arch, "--shard", shard,
          "--write-expect", file, "--out", `${DIR}\\${m.name}-write-s${i}.json`],
      });
    }
  }
  const shardUnits = units.map((u) => u.name);
  // a writing shard exits 1 when it has findings, which is its normal end: the merge follows each shard's end
  units.push({
    name: `${m.name}-merge`,
    plain: true,
    after: shardUnits.map((n) => ({ name: n, ended: true })),
    cwd: "..",
    run: ["node", "phase3/merge-expect.mjs", "--out", `phase3\\${m.file}-{beta}.expect.json`, ...shardFiles],
  });
  if (!m.llvm) {
    for (let i = 1; i <= m.shards; i++) {
      units.push({
        name: `${m.name}-verify-s${i}`,
        plain: true,
        after: [`${m.name}-merge`],
        cwd: "..",
        env: { LR_PREFIX: `lr-rx-${m.name}-v${i}` },
        run: ["node", "phase3/3-run-check.mjs", "--tblaunch", "{tblaunch}", "--exe", "--arch", m.arch, "--shard", `${i}/${m.shards}`,
          "--expect", `phase3\\${m.file}-{beta}.expect.json`, "--out", `${DIR}\\${m.name}-verify-s${i}.json`],
      });
    }
  }
  processes.push(...units);
  sets[m.name] = [...units.map((u) => u.name), ...(m.llvm ? ["llvm-warm"] : [])];
}
const all = processes.map((p) => p.name);
const job = {
  project: "tbLauncher",
  job: "run-expect",
  version: "0.10",
  // llvmBatch: the LLVM loops' batch size. Each iteration of a loop finds the first death of each batch, so a batch with
  // many dying samples cost an iteration (about 60 s) each: on 2026-12-14, with 120, one shard took 19 iterations for
  // VBCCR18's 18 and tbFileSysTools' 16. The plain exe modes keep 3-run-check's 120: their batch costs 3 to 5 s whatever
  // its size.
  // warm: the packages llvm-warm builds once, alone, before the LLVM shards (comma-separated)
  params: { beta: "1064", max: "25", tblaunch: "out\\launcher\\tblaunch.exe", llvmBatch: "20", warm: "VBCCR18" },
  env: { TB_BETA: "{beta}", NODE_NO_WARNINGS: "1" },
  logs: "../out/drover/run-expect",
  needs: [{ tree: ".." }],
  services: [
    { name: "tbbroker", cwd: "/", run: ["python", "{root}/../modules/PicoLanes/services/tbbroker/hold.py"], scope: "machine", version: "broker-hold-4",
      ready: { line: "\"broker\":\"ready\"" }, hold: 60 },
    { name: "llvm-cache", cwd: "/", run: ["python", "{root}/../modules/PicoLanes/services/llvm-cache/hold.py", "2"], scope: "machine",
      version: "lease-v6-t2-2", ready: { line: "\"serverPid\"" }, hold: 15, lanes: 2, busy: "start" },
  ],
  processes,
  // each set runs prepare and one mode's units
  sets: Object.fromEntries(Object.entries(sets).map(([k, v]) => [k, { exclude: all.filter((n) => n !== "prepare" && !v.includes(n)) }])),
};
const out = path.join(LR, "jobs", "run-expect.job.json");
writeFileSync(out, `${JSON.stringify(job, null, 2)}\n`, "utf8");
console.log(`wrote ${out}: ${processes.length} processes`);
