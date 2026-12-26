// `tblaunch spawn` over the install's 32 projects, diag-load and diag-load-laa, each on win32 and on
// win64, on a private copy of the install. Per run it checks:
//
//   * exit 0, nothing on stderr, one JSON line with exactly stub, pid, port and ms (and nothing that
//     looks like the compiler's key: a braced GUID);
//   * the stub is the one spike/headless.mjs's chooseStub gives for the project's settings, which
//     here are read by impexp (not by tblaunch's own Container), and the target;
//   * the port is 1..65535, ms is positive, and the compiler's pid is gone by the time tblaunch has
//     exited;
//   and, every `--look` runs and at the end, that nothing is running under the copy's path.
//
// Then the median ms (CreateProcessW to the 42 bytes), overall and by target, with the machine load
// over the whole run: the runs are one after another, so nothing of this check competes with itself,
// though other work on the machine does.
//
//   node phase2/spawn-matrix.mjs [--ide <twinBASIC.exe>] [--rounds 1] [--look 8] [--only <regex>] [--no-variants]
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { chooseStub } from "../spike/headless.mjs";
import { docsImport } from "../tools/docs-root.mjs";
import { LR, cpuTimes, installExe, killPids, loadBetween, makeCopy, median, processesUnder, runTblaunch } from "./lib.mjs";

const { exportProject } = await docsImport("scripts/impexp.mjs");
const { removeIdeCopy } = await docsImport("scripts/lib/tb-ide-copy.mjs");
const { stageProject } = await docsImport("scripts/lib/tb-project.mjs");

const { values } = parseArgs({
  options: {
    ide: { type: "string" },
    rounds: { type: "string", default: "1" },
    look: { type: "string", default: "8" },
    only: { type: "string" },
    json: { type: "string" },
    "no-variants": { type: "boolean" },
  },
});
const ide = installExe(values.ide);
const copyExe = makeCopy(ide, "lr-p2-matrix");
const root = path.dirname(copyExe);
const work = mkdtempSync(path.join(os.tmpdir(), "lr-p2-matrix-"));
const rounds = Number(values.rounds);
const look = Number(values.look);
const only = values.only ? new RegExp(values.only, "i") : null;

// ---- the projects, copied, and their settings read by impexp ---------------------------------------
const projects = [];
const installProjects = path.join(path.dirname(ide), "projects");
mkdirSync(path.join(work, "proj"));
for (const d of readdirSync(installProjects).sort()) {
  const inner = readdirSync(path.join(installProjects, d)).filter((f) => /\.twinproj$/i.test(f));
  const file = path.join(work, "proj", `${d.replace(/[^A-Za-z0-9]+/g, "_")}.twinproj`);
  copyFileSync(path.join(installProjects, d, inner[0]), file);
  projects.push({ label: d, file });
}
for (const n of ["diag-load", "diag-load-laa"]) projects.push({ label: n, file: path.join(LR, "projects", n, `${n}.twinproj`) });
// None of the install's projects has depAware, so the stubs with DEP (twinBASIC_win32, _LAA and
// twinBASIC_win64) would never be asked for. diag-load with each of the four DEP x LAA settings
// covers them; "dep0-laa0" is diag-load again, and is left out.
if (!values["no-variants"]) {
  for (const [dep, laa] of [[false, true], [true, false], [true, true]]) {
    const label = `variant dep${+dep}-laa${+laa}`;
    const file = path.join(work, "proj", `variant-dep${+dep}-laa${+laa}.twinproj`);
    stageProject({
      src: path.join(LR, "projects", "diag-load", "src"),
      stage: path.join(work, "stage", label.replace(/\W+/g, "_")),
      project: file,
      settings: { "project.depAware": dep, "project.largeAddressAware": laa },
    });
    projects.push({ label, file });
  }
}
const stripBom = (t) => (t.charCodeAt(0) === 0xfeff ? t.slice(1) : t);
projects.forEach((p, i) => {
  const dir = path.join(work, "export", String(i));
  exportProject(p.file, dir, { overwrite: true });
  p.settings = JSON.parse(stripBom(readFileSync(path.join(dir, "Settings"), "utf8")));
});

const runs = [];
let failures = 0;
const fail = (msg) => {
  failures++;
  console.log(`FAIL ${msg}`);
};
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

let n = 0;
const cpu0 = cpuTimes();
const t0 = Date.now();
try {
  for (let round = 1; round <= rounds; round++) {
    for (const p of projects) {
      if (only && !only.test(p.label)) continue;
      for (const arch of ["win32", "win64"]) {
        const c0 = cpuTimes();
        const r = await runTblaunch(["spawn", p.file, "--arch", arch, "--ide", copyExe], { tag: "m" });
        const load = loadBetween(c0, cpuTimes());
        const tag = `${p.label} ${arch}`;
        n++;
        let o = null;
        try {
          o = JSON.parse(r.stdout.trim());
        } catch {
          /* reported below */
        }
        const key = /\{[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-/;
        if (r.code !== 0) fail(`${tag}: exit ${r.code}: ${r.stderr.trim() || r.stdout.trim()}`);
        else if (r.stderr.trim()) fail(`${tag}: stderr: ${r.stderr.trim()}`);
        else if (!o) fail(`${tag}: stdout is not one JSON object: ${JSON.stringify(r.stdout)}`);
        else if (key.test(r.stdout) || key.test(r.stderr)) fail(`${tag}: a key-like GUID in the output`);
        else if (Object.keys(o).join() !== "stub,pid,port,ms") fail(`${tag}: keys ${Object.keys(o).join()}`);
        else {
          const want = chooseStub(p.settings, arch);
          if (o.stub !== want) fail(`${tag}: stub ${o.stub}, headless.mjs's chooseStub says ${want}`);
          else if (!Number.isInteger(o.port) || o.port < 1 || o.port > 65535) fail(`${tag}: port ${o.port}`);
          else if (!Number.isInteger(o.pid) || o.pid < 1) fail(`${tag}: pid ${o.pid}`);
          else if (!(o.ms > 0)) fail(`${tag}: ms ${o.ms}`);
          else if (alive(o.pid)) fail(`${tag}: compiler pid ${o.pid} still alive after tblaunch exited`);
          else runs.push({ tag, arch, stub: o.stub, ms: o.ms, port: o.port, load, round });
        }
        if (r.dialogs.length) fail(`${tag}: a dialog opened: ${JSON.stringify(r.dialogs)}`);
        if (look && n % look === 0) {
          const left = await processesUnder(root);
          if (left.length) {
            fail(`${tag}: left running under the copy after ${n} runs: ${JSON.stringify(left)}`);
            await killPids(left.map((x) => x.pid));
          }
        }
      }
    }
  }
} finally {
  const left = await processesUnder(root);
  if (left.length) {
    fail(`left running under the copy at the end: ${JSON.stringify(left)}`);
    await killPids(left.map((x) => x.pid));
  } else console.log("nothing left running under the copy");
  const secs = ((Date.now() - t0) / 1000).toFixed(0);
  if (!left.length) removeIdeCopy(copyExe);
  rmSync(work, { recursive: true, force: true });
  const load = loadBetween(cpu0, cpuTimes());
  const ms = runs.map((x) => x.ms);
  const q = (xs, f) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(f * xs.length))];
  console.log(`${n} runs in ${secs} s, ${runs.length} clean; machine CPU load over the whole check ${load.toFixed(0)}%`);
  if (ms.length) {
    console.log(`ms to the 42 bytes: median ${median(ms).toFixed(1)}  min ${Math.min(...ms).toFixed(1)}  p10 ${q(ms, 0.1).toFixed(1)}  p90 ${q(ms, 0.9).toFixed(1)}  max ${Math.max(...ms).toFixed(1)}`);
    for (const arch of ["win32", "win64"]) {
      const a = runs.filter((x) => x.arch === arch).map((x) => x.ms);
      if (a.length) console.log(`  ${arch}: n ${a.length}  median ${median(a).toFixed(1)}  min ${Math.min(...a).toFixed(1)}  max ${Math.max(...a).toFixed(1)}`);
    }
    const stubs = new Map();
    for (const x of runs) stubs.set(x.stub, (stubs.get(x.stub) ?? 0) + 1);
    console.log(`stubs chosen: ${[...stubs].map(([k, v]) => `${k} x${v}`).join(", ")}`);
    const first = runs.slice(0, 4).map((x) => x.ms.toFixed(0));
    console.log(`first four runs (cold copy): ${first.join(", ")} ms; median of the rest ${median(runs.slice(4).map((x) => x.ms)).toFixed(1)}`);
  }
  if (values.json) (await import("node:fs")).writeFileSync(values.json, JSON.stringify(runs, null, 1));
  console.log(failures ? `${failures} FAILED` : "all passed");
}
process.exit(failures ? 1 : 0);
