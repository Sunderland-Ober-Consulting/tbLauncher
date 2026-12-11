// How long a healthy compiler takes to reach each of tblaunch's limits before a compile: the handshake, the load and
// the setup (CONTRACT.md section 5), and the compile after them. A loop of `tblaunch compile --json` whose harness file
// sets those limits to --limit seconds, so that a slow run shows its time and is not cut off at the default. It is a
// measurement: nothing that checks tblaunch uses those limits.
//
//   node experiments/limits/limits-loop.mjs --exe <tblaunch.exe> --out <dir> --project <name | sample:N>
//        [--arch win32] [--lanes 4] [--runs 100] [--limit 60]
//        [--ide <twinBASIC.exe>]
//   node experiments/limits/limits-loop.mjs --sum <dir>
//
// --project is a project of this repo's projects/ (diag-load) or the install's "Sample N.". Each lane has a copy of the
// install and of the project, as settle-loop.mjs's. A run is a line of <out>/<project>-<arch>.jsonl: when it started,
// its exit code, its message and, in ms, the whole run as seen from here (wall), tblaunch's own time before it starts
// the compiler (beforeLaunch) and each phase. --sum prints a table of every .jsonl in <dir>: the runs, and for each
// phase the median, the 90th and 99th percentile, the longest, and how many took over 10 and over 20 s.
// Each run is traced for one line, "compiler start": how long CreateProcessW took (created) and the CPU time the compiler
// had used by its handshake (cpu), to tell a compiler that was busy from one that was blocked or got no processor.
// Exit 0 when every run compiled (exit 0 or 1), 1 when one did not, 2 for the command line.
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { LR, installExe, killPids, laneFolders, makeLanes, processesUnder, runLanes, runTblaunch, useTblaunch } from "../../phase2/lib.mjs";

const PHASES = ["handshake", "load", "setup", "compile"];
const { values } = parseArgs({
  options: {
    exe: { type: "string" },
    out: { type: "string" },
    project: { type: "string" },
    arch: { type: "string", default: "win32" },
    lanes: { type: "string", default: "4" },
    runs: { type: "string", default: "100" },
    limit: { type: "string", default: "60" },
    ide: { type: "string" },
    sum: { type: "string" },
  },
});

function table(dir) {
  const all = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".jsonl")).sort()) {
    const runs = readFileSync(path.join(dir, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    all.push(...runs);
    show(f.replace(/\.jsonl$/, ""), runs);
  }
  if (all.length) show("all", all);
}
function show(name, runs) {
  const bad = runs.filter((r) => r.code !== 0 && r.code !== 1);
  console.log(`${name}: ${runs.length} run(s), ${bad.length} did not compile`);
  for (const p of PHASES) {
    const ms = runs.map((r) => r.phases?.[p]).filter((x) => typeof x === "number").sort((a, b) => a - b);
    if (!ms.length) continue;
    const at = (q) => Math.round(ms[Math.min(ms.length - 1, Math.ceil(q * ms.length) - 1)]);
    console.log(`  ${p.padEnd(9)} n ${ms.length}  median ${at(0.5)}  p90 ${at(0.9)}  p99 ${at(0.99)}  max ${at(1)} ms  over 10 s: ${ms.filter((x) => x > 10000).length}  over 20 s: ${ms.filter((x) => x > 20000).length}`);
  }
}

if (values.sum) {
  table(values.sum);
  process.exit(0);
}
if (!values.exe || !values.out || !values.project) {
  console.error("usage: limits-loop.mjs --exe <tblaunch.exe> --out <dir> --project <name | sample:N> [--arch win32] [--lanes 4] [--runs 100] [--limit 60]\n       limits-loop.mjs --sum <dir>");
  process.exit(2);
}
useTblaunch(path.resolve(values.exe));
const ide = installExe(values.ide);
const lanesN = Number(values.lanes);
const runsN = Number(values.runs);
let src = path.join(LR, "projects", values.project, `${values.project}.twinproj`);
const sample = /^sample:(\d+)$/.exec(values.project);
if (sample) {
  const samples = path.join(path.dirname(ide), "projects");
  const dir = readdirSync(samples).find((n) => n.startsWith(`Sample ${sample[1]}.`));
  const file = dir && readdirSync(path.join(samples, dir)).find((n) => n.endsWith(".twinproj"));
  if (!file) {
    console.error(`no "Sample ${sample[1]}." in ${samples}`);
    process.exit(2);
  }
  src = path.join(samples, dir, file);
}
if (!existsSync(src)) {
  console.error(`no such project: ${src}`);
  process.exit(2);
}
const label = `${values.project.replace(":", "")}-${values.arch}`;
mkdirSync(values.out, { recursive: true });
const log = path.join(values.out, `${label}.jsonl`);
rmSync(log, { force: true });
const NAME = `lr-limits-${label}`;
const lanes = makeLanes(ide, NAME, process.pid, lanesN);
let bad = 0;
try {
  const limit = Number(values.limit);
  for (const l of lanes) {
    l.proj = path.join(l.tmp, "proj", "project.twinproj");
    mkdirSync(path.dirname(l.proj), { recursive: true });
    cpSync(src, l.proj);
    l.harness = path.join(l.tmp, "limits.json");
    writeFileSync(l.harness, JSON.stringify({ version: 1, exclusions: {}, timeouts: { handshake: limit, load: limit, setup: limit, compile: limit } }));
  }
  await runLanes(lanes, Array.from({ length: runsN }, (_, i) => i + 1), async (n, lane) => {
    const t0 = Date.now();
    const start = new Date(t0).toISOString();
    const trace = path.join(lane.tmp, `trace-${n}.txt`);
    const r = await runTblaunch(["compile", lane.proj, "--arch", values.arch, "--json", "--ide", lane.exe, "--harness", lane.harness, "--trace", trace], { tag: `l${lane.i}`, env: lane.env });
    const m = existsSync(trace) ? /compiler start: CreateProcessW (\d+) ms, handshake \d+ ms, cpu (\d+) ms/.exec(readFileSync(trace, "utf8")) : null;
    rmSync(trace, { force: true });
    let run = null;
    try {
      run = JSON.parse(r.stdout).runs[0];
    } catch {
      /* no JSON: the code and stderr say why */
    }
    const phases = Object.fromEntries(Object.entries(run?.phases ?? {}).map(([k, v]) => [k, v.to - v.from]));
    if (r.code !== 0 && r.code !== 1) {
      bad++;
      console.log(`run ${n}: exit ${r.code}: ${run?.message ?? r.stderr.trim().slice(0, 300)}`);
    }
    appendFileSync(log, `${JSON.stringify({ n, lane: lane.i, start, code: r.code, message: run?.message ?? null, wall: Date.now() - t0, beforeLaunch: run?.phases?.handshake?.from ?? null, created: m ? Number(m[1]) : null, cpu: m ? Number(m[2]) : null, phases })}\n`);
  });
} finally {
  for (const l of lanes) {
    const left = await processesUnder(l.root);
    if (left.length) await killPids(left.map((p) => p.pid));
  }
  for (const d of laneFolders(NAME, process.pid, lanesN)) rmSync(d, { recursive: true, force: true });
}
show(label, readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
process.exit(bad ? 1 : 0);
