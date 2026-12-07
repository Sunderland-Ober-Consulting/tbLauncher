// `tblaunch compile` against `node spike/headless.mjs --json` (the reference), project by project and
// architecture by architecture: the same exit code, counts and rows; the same stub, sources, file count and
// project info; the language JSON's fingerprint (bytes, keys, FNV-1a of the UTF-8) against Node's own
// languageJson() of the same install; and the time from the start to the diagnostics, for both.
//
//   node phase2/compile-check.mjs [--ide <twinBASIC.exe>] [--only <regex>] [--archs win32,win64] [--timeout s: tblaunch's own limit unless given]
//
// Rules kept (the task's): TB_IDE pins a checked BETA, 995 or 997 (lib.mjs CHECKED_BETAS; this script refuses another beta unless --ide says so;
// --tblaunch <exe> runs another build of tblaunch, such as the 995 build against 997's compiler);
// tblaunch.exe is started only through launchOnDesktop (lib.mjs runTblaunch: private desktop, a job), on a
// private copy of the install made with makeIdeCopy; headless.mjs works in a copy of its own; processes are
// ended by pid; nothing polls (a wait is a child's close or a promise); the licence key is never read here.
// The install's samples are taken from a copy of <install>\projects.
//
// Exit 0 every pair agrees, 1 one differs, 2 the harness failed.

import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { languageJson } from "../spike/headless.mjs";
import { CHECKED_BETAS, LR, TBLAUNCH, installExe, killPids, makeCopy, median, processesUnder, runTblaunch, useTblaunch } from "./lib.mjs";

const { values } = parseArgs({
  options: {
    ide: { type: "string" },
    tblaunch: { type: "string" },
    only: { type: "string" },
    archs: { type: "string", default: "win32,win64" },
    // 2026-10-18 (the owner: tblaunch's limits are seconds): no default. Unless given, tblaunch's own compile limit applies (and
    // headless.mjs's own, a different program); this script used to pass 60 s to both.
    timeout: { type: "string" }, // s: --timeout of tblaunch and of headless.mjs
    "keep-copy": { type: "boolean", default: false },
  },
});
const here = path.dirname(fileURLToPath(import.meta.url));
/** The compile limit passed on: only when --timeout is given. */
const timeoutArgs = values.timeout === undefined ? [] : ["--timeout", values.timeout];
const headless = path.resolve(here, "../spike/headless.mjs");
const ide = installExe(values.ide);
const beta = /twinBASIC_IDE_BETA_(\w+)/i.exec(ide)?.[1] ?? "?";
console.log(`twinBASIC IDE: BETA ${beta} (${ide})`);
if (!CHECKED_BETAS.includes(beta) && !values.ide && !process.env.TB_BETA) {
  console.error(`refusing: TB_IDE does not name a checked BETA (${CHECKED_BETAS.join(", ")})`);
  process.exit(2);
}
if (values.tblaunch) useTblaunch(values.tblaunch);
const installRoot = path.dirname(ide);
const SAMPLES = ["Sample 1.    HelloWorld", "Sample 6.    CustomControls", "Sample 19.    MDI Forms"];

/** The project file inside a folder. */
const projectIn = (dir) => {
  const f = readdirSync(dir).find((n) => /\.twinproj$/i.test(n));
  if (!f) throw new Error(`no .twinproj in ${dir}`);
  return path.join(dir, f);
};

// -- the projects: ours, and the install's samples from a copy of <install>\projects
const work = path.join(os.tmpdir(), `lr-p2c-${process.pid}`);
mkdirSync(path.join(work, "projects"), { recursive: true });

// The folders this run makes, and their removal whatever happens (a throw, process.exit): the samples'
// copy; the folder that holds tblaunch's install copy (makeIdeCopy puts the copy one level down, in
// <dest>\<install folder name>, so removing the exe's own folder left <dest> behind: the folders
// %TEMP%\lr-p2c-copy-<pid>); and headless's copy.
const copyName = `lr-p2c-copy-${process.pid}`;
const hlCopy = path.join(os.tmpdir(), `lr-p2c-hl-${process.pid}`);
const dropCopies = () => {
  if (values["keep-copy"]) return;
  for (const d of [work, path.join(os.tmpdir(), copyName), hlCopy]) {
    try {
      rmSync(d, { recursive: true, force: true });
    } catch (e) {
      console.error(`could not remove ${d}: ${e.message}`);
    }
  }
};
process.on("exit", dropCopies);
const projects = [];
for (const n of ["diag-load", "diag-load-laa"]) projects.push({ name: n, file: projectIn(path.join(LR, "projects", n)) });
for (const n of SAMPLES) {
  const src = path.join(installRoot, "projects", n);
  if (!existsSync(src)) throw new Error(`the install has no ${src}`);
  cpSync(src, path.join(work, "projects", n), { recursive: true });
  projects.push({ name: n.replace(/\s+/g, " "), file: projectIn(path.join(work, "projects", n)) });
}
const only = values.only ? new RegExp(values.only, "i") : null;
const archs = values.archs.split(",");

// -- one private copy of the install for tblaunch, one for headless
const copyExe = makeCopy(ide, copyName);
const copyRoot = path.dirname(copyExe);

/** What the page's language JSON comes to, as tblaunch reports it: bytes, keys, FNV-1a 32 of the UTF-8. */
function languageFingerprint() {
  const text = languageJson(copyRoot);
  const bytes = Buffer.from(text, "utf8");
  let h = 0x811c9dc5;
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return { keys: Object.keys(JSON.parse(text)).length, chars: text.length, bytes: bytes.length, fnv1a: h.toString(16).padStart(8, "0") };
}
const expectLang = languageFingerprint();

/** headless.mjs --json, run without blocking the event loop; resolves with its parsed first run. */
function runHeadless(file, arch, first) {
  return new Promise((resolve) => {
    const args = [headless, file, "--json", "--arch", arch, ...timeoutArgs, "--ide", ide, "--copy-dir", hlCopy, ...(first ? [] : ["--reuse-copy"])];
    const p = spawn(process.execPath, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => {
      out += d;
    });
    p.stderr.on("data", (d) => {
      err += d;
    });
    const t0 = performance.now();
    p.on("close", (code) => {
      try {
        const j = JSON.parse(out);
        resolve({ code, run: j.runs[0], wall: performance.now() - t0 });
      } catch (e) {
        resolve({ code, run: null, wall: performance.now() - t0, error: `${e.message}: ${err.slice(0, 300)}` });
      }
    });
  });
}

const stage = (run, label) => run?.stageMarks?.find((s) => s.stage.startsWith(label))?.ms ?? null;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const f1 = (x) => (x == null ? "-" : x.toFixed(0));

const results = [];
let first = true;
let bad = 0;
for (const arch of archs) {
  for (const pr of projects) {
    if (only && !only.test(pr.name)) continue;
    const label = `${pr.name} ${arch}`;
    const hl = await runHeadless(pr.file, arch, first);
    first = false;
    const t0 = performance.now();
    const tb = await runTblaunch(["compile", pr.file, "--arch", arch, "--json", "--ide", copyExe, ...timeoutArgs], { tag: "c" });
    const tbWall = performance.now() - t0;
    let tj = null;
    try {
      tj = JSON.parse(tb.stdout).runs[0];
    } catch {}
    const hr = hl.run;
    const problems = [];
    if (!hr) problems.push(`headless gave no result (${hl.error})`);
    if (!tj) problems.push(`tblaunch gave no JSON (exit ${tb.code}; stderr: ${tb.stderr.slice(0, 300)})`);
    if (hr && tj) {
      if (tb.code !== hr.exit) problems.push(`process exit ${tb.code} vs headless ${hr.exit}`);
      if (tj.exit !== hr.exit) problems.push(`exit ${tj.exit} vs ${hr.exit}`);
      if (!same(tj.counts, hr.counts)) problems.push(`counts ${JSON.stringify(tj.counts)} vs ${JSON.stringify(hr.counts)}`);
      if (!same(tj.rows, hr.rows)) {
        const a = tj.rows ?? [];
        const b = hr.rows ?? [];
        let i = 0;
        while (i < a.length && i < b.length && a[i] === b[i]) i++;
        problems.push(`rows differ at ${i} (${a.length} vs ${b.length}): ${JSON.stringify(a[i])} vs ${JSON.stringify(b[i])}`);
      }
      if (tj.stub !== hr.stub) problems.push(`stub ${tj.stub} vs ${hr.stub}`);
      if (!same(tj.sources, hr.sources)) problems.push(`sources differ: ${tj.sources?.length} vs ${hr.sources?.length}`);
      if (tj.fileCount !== hr.fileCount) problems.push(`fileCount ${tj.fileCount} vs ${hr.fileCount}`);
      if (!same(tj.projectInfo, hr.projectInfo)) problems.push(`projectInfo ${JSON.stringify(tj.projectInfo)} vs ${JSON.stringify(hr.projectInfo)}`);
      if (!same(tj.language, expectLang)) problems.push(`language ${JSON.stringify(tj.language)} vs ${JSON.stringify(expectLang)}`);
      if (tj.leftover?.length) problems.push(`leftover ${JSON.stringify(tj.leftover)}`);
      if (tb.dialogs?.length) problems.push(`dialogs ${JSON.stringify(tb.dialogs)}`);
      // contract 6: a liveness rule that ends a healthy compile is a bug (the field is absent unless one did)
      if (tj.liveness) problems.push(`liveness rule fired: ${JSON.stringify(tj.liveness)}`);
    }
    if (problems.length) bad++;
    const r = {
      label,
      ok: !problems.length,
      exit: tj?.exit,
      counts: tj?.counts,
      tbLaunchToDone: stage(tj, "total, launch to compile done"),
      tbStartToDone: stage(tj, "total, start to compile done"),
      tbHandshakeToDone: stage(tj, "total, handshake to compile done"),
      tbWall,
      hlPidToDone: stage(hr, "total, pid to compile done"),
      hlLaunchToDone: stage(hr, "total, launch to compile done"),
    };
    results.push(r);
    console.log(
      `${r.ok ? "same  " : "DIFFER"} ${label.padEnd(34)} exit ${r.exit} counts ${JSON.stringify(r.counts)} | tblaunch: start->done ${f1(r.tbStartToDone)} launch->done ${f1(r.tbLaunchToDone)} handshake->done ${f1(r.tbHandshakeToDone)} wall ${f1(tbWall)} | headless: pid->done ${f1(r.hlPidToDone)} launch->done ${f1(r.hlLaunchToDone)} ms`,
    );
    for (const p of problems) console.log(`         ${p}`);
    if (tj?.message) console.log(`         tblaunch message: ${tj.message}`);
    if (tj?.notes?.length) console.log(`         tblaunch notes: ${JSON.stringify(tj.notes)}`);
  }
}

// -- nothing may be left running from either copy; then the copies and the samples go
const left = [...(await processesUnder(copyRoot)), ...(await processesUnder(path.join(hlCopy)))];
if (left.length) {
  console.log(`LEFT RUNNING under the copies, ended by pid: ${left.map((p) => `${p.pid} ${p.name}`).join(", ")}`);
  await killPids(left.map((p) => p.pid));
  bad++;
}
dropCopies(); // (and again at exit, for a run that ends before this line)

const ok = results.filter((r) => r.ok);
console.log(`\n${ok.length} of ${results.length} pairs agree (exit code, counts, rows, stub, sources, project info, language JSON); tblaunch: ${path.relative(LR, TBLAUNCH)}`);
for (const k of ["tbStartToDone", "tbLaunchToDone", "tbHandshakeToDone", "tbWall", "hlPidToDone", "hlLaunchToDone"]) {
  const xs = results.map((r) => r[k]).filter((x) => x != null);
  if (xs.length) console.log(`  median ${k.padEnd(18)} ${median(xs).toFixed(0)} ms over ${xs.length} (min ${Math.min(...xs).toFixed(0)}, max ${Math.max(...xs).toFixed(0)})`);
}
process.exit(bad ? 1 : 0);
