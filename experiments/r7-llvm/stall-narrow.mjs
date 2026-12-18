// Narrows the LLVM stall of a package's first builds at once (2026-12-18). In the run-expect job of 2026-12-18 the first
// VBCCR18 batch each LLVM shard built, while the other shards built theirs, went silent for 30 s (VBCCR18's build limit);
// every later VBCCR18 batch built in 7 to 13 s (NOTES.md, "Liveness R5 and R8, and R7's gap"). The cache server keeps
// what it compiled in memory, and is shared by every compiler on the machine, so a package is "cold" only until some
// build has compiled it in that server.
//
// So each case here makes its own cold VBCCR18: a copy of the package's largest batch (staged as 3-run-check stages it,
// --llvm --stage-to) with a salt, a public function returning a fresh GUID, added to the end of the package's
// Common.bas. A salt is cold the first time it is built and warm after. Cases, in order, each round:
//
//   cold-1           one build of a new salt, alone
//   warm-1           the same salt again, alone (the control: is the salt what makes the first one cold?)
//   cold-same-2      two builds of one new salt at once
//   cold-same-4      four builds of one new salt at once
//   cold-distinct-4  four builds of four new salts at once
//   warm-4           four builds of cold-same-4's salt at once
//
// Every build: `tblaunch build --llvm`, win32, with the docs repo's harness.json and --package VBCCR18 (its 30 s build
// limit), liveness as usual, a trace each. Each row: exit, wall, build phase, message; before each case, the cache
// server's pid, install, start time and CPU seconds. Then progress.mjs over the traces, grouped by case.
//
//   node experiments/r7-llvm/stall-narrow.mjs --out <folder> [--rounds 2] [--first N] [--project <name>] [--arch win32]
//                                              [--dir <folder with tblaunch.exe>]
//
// --project <name> builds projects/<name>/src (llvmbuild: two modules, no package) in place of VBCCR18, with no salt
// and no --package (the usual limits): whether a fresh server's first work at once is a package's or what every build
// has in common. Its "cold" cases are then repeats, as warm as the warm ones.
//
// Exit 0 when every build ran (whatever its exit), 2 when the staging failed. Processes end by pid; the lanes, copies and
// staging are removed at the end by path.
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, LR, installExe, killPids, laneFolders, makeLanes, processesUnder, runTblaunch, useTblaunch } from "../../phase2/lib.mjs";

const { values } = parseArgs({
  options: {
    out: { type: "string" },
    rounds: { type: "string", default: "2" },
    first: { type: "string", default: "0" },
    project: { type: "string" },
    arch: { type: "string", default: "win32" },
    dir: { type: "string" },
    ide: { type: "string" },
  },
});
if (!values.out) {
  console.error("usage: stall-narrow.mjs --out <folder> [--rounds 2] [--arch win32] [--dir <folder>]");
  process.exit(2);
}
const out = path.resolve(LR, values.out);
const traces = path.join(out, "traces");
rmSync(out, { recursive: true, force: true });
mkdirSync(traces, { recursive: true });
const arch = values.arch;
const exeDir = values.dir ? path.resolve(LR, values.dir) : path.join(LR, "out", "launcher");
useTblaunch(path.join(exeDir, arch === "win64" ? "tblaunch64.exe" : "tblaunch.exe"));
const ide = installExe(values.ide);
const NAME = "lr-stall";
const WIDTH = 4;
const lanes = makeLanes(ide, NAME, process.pid, WIDTH);
const work = lanes[0].tmp;
const harness = path.join(work, "harness.json");
writeFileSync(harness, execFileSync("git", ["-C", DOCS, "show", "staging:test/harness.json"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }), "utf8");

function stageBig() {
  if (values.project) return { dir: path.join(LR, "projects", values.project, "src"), samples: 0 };
  const to = path.join(work, "stage");
  const r = spawnSync(process.execPath, [path.join(LR, "phase3", "3-run-check.mjs"), "--llvm", "--arch", arch, "--only", "Reference/Contributed/VBCCR18/", "--stage-to", to], {
    cwd: LR,
    encoding: "utf8",
    env: { ...process.env, LR_PREFIX: `${NAME}-stage` },
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (r.status !== 0) {
    console.error(`staging failed (exit ${r.status}):\n${r.stdout}\n${r.stderr}`);
    process.exit(2);
  }
  const index = JSON.parse(readFileSync(path.join(to, "index.json"), "utf8"));
  return index.reduce((a, b) => (b.samples > a.samples ? b : a));
}

// a copy of the batch whose package carries this salt
let copies = 0;
function copyWith(base, salt) {
  const dir = path.join(work, `c${copies++}`);
  cpSync(base.dir, dir, { recursive: true });
  if (values.project) return dir;
  const fn = `LrSalt_${salt.replace(/-/g, "")}`;
  appendFileSync(path.join(dir, "Packages", "VBCCR18", "Sources", "Common", "Common.bas"), `\r\nPublic Function ${fn}() As String\r\n    ${fn} = "${salt}"\r\nEnd Function\r\n`, "utf8");
  return dir;
}

// the cache server(s) on the machine: pid, install folder, start, CPU seconds
function servers() {
  const r = spawnSync(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      "Get-CimInstance Win32_Process -Filter \"Name='twinBASIC_win64.exe'\" | Where-Object { $_.CommandLine -match '--cache=1' } | ForEach-Object { [pscustomobject]@{ pid = $_.ProcessId; install = (Split-Path (Split-Path $_.ExecutablePath)) | Split-Path -Leaf; start = $_.CreationDate.ToString('o'); cpu = [math]::Round(($_.KernelModeTime + $_.UserModeTime) / 1e7, 1) } } | ConvertTo-Json -Compress",
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const t = r.stdout.trim();
  if (!t) return [];
  const j = JSON.parse(t);
  return Array.isArray(j) ? j : [j];
}

async function build(label, dir, lane, k) {
  const o = path.join(lane.tmp, `out-${label}-${k}`);
  mkdirSync(o, { recursive: true });
  const trace = path.join(traces, `${label}-L${lane.i + 1}-run${String(k).padStart(2, "0")}.txt`);
  const args = ["build", dir, "--arch", arch, "--llvm", "--json", "--ide", lane.exe, "--out", o, "--harness", harness, ...(values.project ? [] : ["--package", "VBCCR18"]), "--trace", trace];
  const t0 = performance.now();
  const r = await runTblaunch(args, { tag: `${label}-${lane.i}`, env: lane.env });
  const wall = Math.round(performance.now() - t0);
  let j = null;
  try {
    j = JSON.parse(r.stdout).runs[0];
  } catch {
    // reported below
  }
  const ph = j?.phases?.build;
  rmSync(o, { recursive: true, force: true });
  return {
    lane: lane.i,
    exit: r.code,
    wall,
    build: ph ? Math.round(ph.to - ph.from) : null,
    message: j?.message ?? (j ? null : r.stderr.trim().slice(0, 300)),
  };
}

const rows = [];
async function runCase(label, round, dirs) {
  const before = servers();
  const t0 = performance.now();
  const got = await Promise.all(dirs.map((d, i) => build(label, d, lanes[i], round)));
  const span = Math.round(performance.now() - t0);
  const after = servers();
  for (const g of got) {
    rows.push({ case: label, round, ...g, span, serverBefore: before, serverAfter: after });
    console.log(`${label} round ${round} lane ${g.lane + 1}: exit ${g.exit}, ${g.wall} ms, build phase ${g.build} ms${g.message ? `, "${g.message}"` : ""}`);
  }
  const s = (a) => a.map((x) => `${x.install} pid ${x.pid} cpu ${x.cpu} s`).join("; ") || "none";
  console.log(`  ${label} round ${round}: ${span} ms for the case; server before: ${s(before)}; after: ${s(after)}`);
}

try {
  const base = stageBig();
  console.log(`${values.project ? `projects/${values.project}` : `VBCCR18, the ${base.samples}-sample batch`} ${arch}; compilers of ${path.basename(path.dirname(ide))}`);
  // --first N: before the rounds, N builds at once of one salt, as the first builds the server sees when it is fresh
  // (its CPU time under a second, logged as "server before"); the first run of this job (2026-12-18) showed the salt
  // does not make a build cold, a fresh server does
  if (Number(values.first) > 0) {
    const fresh = servers().every((x) => x.cpu < 1);
    const s0 = randomUUID();
    await runCase(`first-${values.first}${fresh ? "" : "-notfresh"}`, 1, Array.from({ length: Math.min(WIDTH, Number(values.first)) }, () => copyWith(base, s0)));
  }
  for (let round = 1; round <= Number(values.rounds); round++) {
    const s1 = randomUUID();
    const d1 = copyWith(base, s1);
    await runCase("cold-1", round, [d1]);
    await runCase("warm-1", round, [d1]);
    const s2 = randomUUID();
    await runCase("cold-same-2", round, [copyWith(base, s2), copyWith(base, s2)]);
    const s4 = randomUUID();
    const same4 = [0, 1, 2, 3].map(() => copyWith(base, s4));
    await runCase("cold-same-4", round, same4);
    await runCase("cold-distinct-4", round, [0, 1, 2, 3].map(() => copyWith(base, randomUUID())));
    await runCase("warm-4", round, same4);
  }
} finally {
  for (const lane of lanes) {
    const left = await processesUnder(lane.root);
    if (left.length) await killPids(left.map((p) => p.pid));
  }
  for (const d of laneFolders(NAME, process.pid, WIDTH)) rmSync(d, { recursive: true, force: true });
}
const p = spawnSync(process.execPath, [path.join(LR, "experiments", "r7-llvm", "progress.mjs"), traces, "--json", path.join(out, "progress.json")], {
  cwd: LR,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
});
console.log(p.stdout + (p.stderr ? `\n${p.stderr}` : ""));
writeFileSync(path.join(out, "summary.json"), `${JSON.stringify({ arch, rows }, null, 1)}\n`, "utf8");
process.exit(0);
