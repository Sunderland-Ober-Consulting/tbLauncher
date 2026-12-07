// `tblaunch compile` in a loop of separate runs, to catch (and later to count) the intermittent exit 3: the
// debugger channel's compilationStarted arrives and no source publishes its diagnostics (NOTES.md,
// "Session and compile").
//
//   node phase2/flake-loop.mjs [--runs 40] [--only <regex>] [--archs win32,win64] [--timeout s: tblaunch's own limit unless given]
//        [--trace-dir <dir>] [--stop-after <n>] [--ide <twinBASIC.exe>]
//
// The pairs are compile-check's ten (diag-load, diag-load-laa, Samples 1, 6 and 19; win32 and win64), taken
// round-robin until --runs runs are done (--only and --archs narrow the list). Each run is one
// `tblaunch compile --json` through launchOnDesktop (a private desktop, a job), on a private copy of the
// install. With --trace-dir every run is given `--trace <dir>\<n>-<pair>.txt`; a run that times out
// (exit 3) keeps its trace as FAIL-..., the first run that passes keeps its trace as PASS-..., and the
// other traces are deleted. --stop-after N ends the loop after N timeouts.
//
// Rules kept (the task's): TB_IDE pins a checked BETA, 995 or 997 (lib.mjs CHECKED_BETAS; refused otherwise unless --ide says so); tblaunch.exe is
// started only through lib.mjs's runTblaunch; processes are ended by pid; nothing polls (a run is awaited);
// the folders this makes are removed at exit, whatever happens; the licence key is never read here.
//
// Exit 0: every run gave its project's exit code (diag-load: 1, a sample: 0). 1: a timeout or another exit
// code. 2: the harness failed.

import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, unlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { CHECKED_BETAS, LR, installExe, killPids, makeCopy, processesUnder, runTblaunch } from "./lib.mjs";

const { values } = parseArgs({
  options: {
    ide: { type: "string" },
    only: { type: "string" },
    archs: { type: "string", default: "win32,win64" },
    runs: { type: "string", default: "40" },
    // 2026-10-18 (the owner: tblaunch's limits are seconds): no default; unless given, tblaunch's own compile limit applies.
    timeout: { type: "string" }, // s: tblaunch --timeout
    "trace-dir": { type: "string" },
    "stop-after": { type: "string", default: "0" },
    "keep-all": { type: "boolean", default: false },
  },
});
const ide = installExe(values.ide);
const beta = /twinBASIC_IDE_BETA_(\w+)/i.exec(ide)?.[1] ?? "?";
console.log(`twinBASIC IDE: BETA ${beta} (${ide})`);
if (!CHECKED_BETAS.includes(beta) && !values.ide && !process.env.TB_BETA) {
  console.error(`refusing: TB_IDE does not name a checked BETA (${CHECKED_BETAS.join(", ")})`);
  process.exit(2);
}
const installRoot = path.dirname(ide);
const SAMPLES = ["Sample 1.    HelloWorld", "Sample 6.    CustomControls", "Sample 19.    MDI Forms"];
const projectIn = (dir) => {
  const f = readdirSync(dir).find((n) => /\.twinproj$/i.test(n));
  if (!f) throw new Error(`no .twinproj in ${dir}`);
  return path.join(dir, f);
};

const work = path.join(os.tmpdir(), `lr-flake-${process.pid}`);
const copyName = `lr-flake-copy-${process.pid}`;
const dropCopies = () => {
  for (const d of [work, path.join(os.tmpdir(), copyName)]) {
    try {
      rmSync(d, { recursive: true, force: true });
    } catch (e) {
      console.error(`could not remove ${d}: ${e.message}`);
    }
  }
};
process.on("exit", dropCopies);
mkdirSync(path.join(work, "projects"), { recursive: true });

const projects = [];
for (const n of ["diag-load", "diag-load-laa"]) projects.push({ name: n, file: projectIn(path.join(LR, "projects", n)), expect: 1 });
for (const n of SAMPLES) {
  const src = path.join(installRoot, "projects", n);
  if (!existsSync(src)) throw new Error(`the install has no ${src}`);
  cpSync(src, path.join(work, "projects", n), { recursive: true });
  projects.push({ name: n.replace(/\s+/g, " ").replace(/^(Sample \d+)\..*$/, "$1"), file: projectIn(path.join(work, "projects", n)), expect: 0 });
}
const only = values.only ? new RegExp(values.only, "i") : null;
const pairs = [];
for (const arch of values.archs.split(",")) for (const pr of projects) if (!only || only.test(pr.name)) pairs.push({ ...pr, arch, label: `${pr.name} ${arch}`, runs: 0, timeouts: 0, other: 0 });
if (!pairs.length) throw new Error("no pair matches --only/--archs");

const copyExe = makeCopy(ide, copyName);
const copyRoot = path.dirname(copyExe);
const traceDir = values["trace-dir"] ? path.resolve(values["trace-dir"]) : null;
if (traceDir) mkdirSync(traceDir, { recursive: true });
const total = Number(values.runs);
const stopAfter = Number(values["stop-after"]);
let timeouts = 0;
let passKept = false;
const t00 = performance.now();

for (let n = 0; n < total; n++) {
  const pr = pairs[n % pairs.length];
  const slug = pr.label.replace(/\s+/g, "-");
  const tfile = traceDir ? path.join(traceDir, `${String(n).padStart(3, "0")}-${slug}.txt`) : null;
  const t0 = performance.now();
  const tb = await runTblaunch(["compile", pr.file, "--arch", pr.arch, "--json", "--ide", copyExe, ...(values.timeout === undefined ? [] : ["--timeout", values.timeout]), ...(tfile ? ["--trace", tfile] : [])], { tag: "f" });
  const ms = performance.now() - t0;
  let j = null;
  try {
    j = JSON.parse(tb.stdout).runs[0];
  } catch {}
  pr.runs++;
  const timedOut = tb.code === 3;
  const good = tb.code === pr.expect && j?.exit === pr.expect;
  if (timedOut) {
    pr.timeouts++;
    timeouts++;
  } else if (!good) pr.other++;
  if (tfile && existsSync(tfile)) {
    if (timedOut) renameSync(tfile, path.join(traceDir, `FAIL-${path.basename(tfile)}`));
    else if (good && (!passKept || values["keep-all"])) {
      passKept = true;
      renameSync(tfile, path.join(traceDir, `PASS-${path.basename(tfile)}`));
    } else unlinkSync(tfile);
  }
  console.log(`${String(n).padStart(3)} ${pr.label.padEnd(24)} exit ${tb.code} ${ms.toFixed(0).padStart(6)} ms${good ? "" : `  *** ${timedOut ? "TIMEOUT" : "UNEXPECTED"}: ${(j?.message ?? tb.stderr).slice(0, 220)}`}${j?.notes?.length ? `  notes ${JSON.stringify(j.notes).slice(0, 160)}` : ""}`);
  if (stopAfter > 0 && timeouts >= stopAfter) {
    console.log(`stopping: ${timeouts} timeout(s)`);
    break;
  }
}

const left = await processesUnder(copyRoot);
if (left.length) {
  console.log(`LEFT RUNNING under the copy, ended by pid: ${left.map((p) => `${p.pid} ${p.name}`).join(", ")}`);
  await killPids(left.map((p) => p.pid));
}
const sum = (k) => pairs.reduce((a, p) => a + p[k], 0);
console.log(`\n${sum("runs")} runs, ${sum("timeouts")} timeouts (exit 3), ${sum("other")} other unexpected, in ${((performance.now() - t00) / 1000).toFixed(0)} s`);
for (const p of pairs) console.log(`  ${p.label.padEnd(24)} runs ${String(p.runs).padStart(3)}  timeouts ${p.timeouts}  other ${p.other}`);
process.exit(sum("timeouts") || sum("other") || left.length ? 1 : 0);
