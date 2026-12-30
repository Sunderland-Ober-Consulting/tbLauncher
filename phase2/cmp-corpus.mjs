// `tblaunch compile --json` against the docs repo's `tbbuild --json` (the oracle) over the whole corpus:
//
//   samples  the 32 projects of <install>\projects, from a copy, on win32 and win64
//   bugs     every .twinproj under <docs>\bugs (bugs\filed included), from a copy, on win32
//   crash    the reproducers that BETA 997 fixed and the docs repo removed, read back out of its git history
//            (git show, read only): on BETA 995 they still crash the compiler, and tblaunch's crash path
//            needs something to run on
//
// Per project and architecture: the exit code, the four counts and the rows (text and order). When the
// oracle has no JSON (tbbuild prints it for exit 0 and 1 only) the exit code alone is compared.
//
//   node phase2/cmp-corpus.mjs [--corpus samples,bugs,crash] [--only <regex on the key>] [--tb-jobs 4] [--tl-jobs 4]
//        [--sample-archs win32,win64] [--bug-archs win32] [--timeout s: tblaunch's own limit unless given] [--out <file.json>]
//        [--cache <oracle.json>] [--refresh-oracle] [--skip-oracle] [--skip-tblaunch] [--trace-dir <dir>]
//        [--timing-only <regex on the key>] [--skip-timing] [--build [--llvm [--llvm-one-lane] [--cache-threads 4]]]
//        [--tb-port 9960] [--ide <twinBASIC.exe>] [--tblaunch <tblaunch.exe>] [--work-name <prefix>] [--keep-work]
//
// --build (Phase 3, step 1b) runs the same pairs in build mode: `tbbuild --build --json` against `tblaunch build --json
// --no-register --out <lane folder>`. The pair list is built here; the run itself is phase3/corpus-build-mode.mjs (its header
// says what a pair compares, how a project that can register itself is handled, and the exit codes: 0, 1, 2 and 3 for a
// registry difference). The build-mode oracle answers are cached beside the compile ones, under `build` in the IDE's entry.
// --baseline <saved build-mode results JSON> (Phase 3, step 3; only with --build, same mode as the saved run, --llvm or not): runs tblaunch only
// and compares each pair's record with that pair's tblaunch record in the saved run (exit, counts, rows, message, masked build log, the built
// file's facts); a size step of one 512-byte unit is allowed only where EXPLAINED_BUILD / EXPLAINED_BUILD_LLVM calls the pair's size not
// repeatable, and a longer build log where the saved one is a prefix of it. Use the saved run's own corpus options (timeouts, archs, jobs).
// Without --build nothing below changes.
//
// --llvm (Phase 3, step 2b; only with --build) builds both sides with LLVM: `tbbuild --build --llvm` against `tblaunch build --llvm`
// (still --no-register). The LLVM cache server (twinBASIC_win64.exe --cache=1) registers on a machine-wide pipe, is shared by every
// compiler that is running, and ends with the process tree that started it, so a lane that starts it and ends kills a second lane's
// build in progress (exit 5, root connection closed).
//
//   Step 2d, the default: the harness starts ONE cache server itself (`--threads=<--cache-threads, default 4> --keepalive=1 --cache=1`)
//   from an install copy of its own (<work-name>-srv-<pid>), in a job of its own, before any compiler builds, and then runs --tb-jobs
//   tbbuild jobs and --tl-jobs tblaunch lanes (default 4 each) against it (phase3/2c-cache-lanes, route b). The tbbuild phase and the
//   tblaunch phase still run one after the other, and the guarded (registering) pairs one at a time and last. Before every build the cache
//   servers are listed: exactly one must run, and it must be the harness's own (its pid); a foreign server, a second one or the harness's
//   gone stops the run (exit 2, named). A compiler that finds no server starts its own inside its lane's job, which is the old fault, so
//   no build starts without the harness's server. At the end, and on any exit, the server is ended by pid and it is checked that no cache
//   server and nothing under the run's copies is left. If the pipe is not there 3 s after the start: exit 2.
//   --llvm-one-lane (2b, unchanged): ONE tbbuild job and ONE tblaunch lane, whatever --tb-jobs and --tl-jobs say, the first build starting
//   the server in its lane; before every build the cache servers are listed, one that is not from this run's own install copies stops the
//   run (exit 2), is named, is not used and is not ended; one of the run's own left running after a build is reported and ended by pid.
//   A plain --build starts the shared server and lists the servers before every build too: a project can turn LLVM on in its own
//   source ([CompilerOptions]), and its builds then meet the same fault (4a, llvm-error-not-passed-to-caller).
// Its oracle answers are cached under `buildLlvm` in the IDE's entry (never mixed with `build` or the compile ones), its built files
// are kept under %TEMP%\lr-p3c-built-llvm, and no timing pass is made. The EXPLAINED list is
// EXPLAINED_BUILD_LLVM in phase3/corpus-build-mode.mjs, whose entries each carry evidence from LLVM builds.
//
// The oracle cache and the results file are written to a temp file beside them and renamed over (phase3/2d-lib.mjs writeJsonAtomic); a
// transient EBUSY, EPERM or UNKNOWN error is retried after a timer, so a scanner holding the cache for a moment no longer ends a run.
//
// The oracle's results are cached (phase2/cmp-corpus-oracle.json), one set per IDE (the install's twinBASIC.exe
// path), so a run on one build keeps the entries of the others: the file's sha1 is part of an entry, so a
// changed project runs again, and a rerun after a change to tblaunch only runs tblaunch. An entry says which
// docs-repo commit its tbbuild was (`docsHead`; none for the first format's entries). --refresh-oracle runs
// tbbuild again for this IDE; --skip-oracle never runs it and refuses a project with no cached entry.
// --tblaunch runs another build of tblaunch than out\launcher\ (the 995 build against 997's compiler).
//
// Lanes (Phase 3, step 1a). tblaunch's side runs on --tl-jobs lanes (default 4), as tbbuild's runs on --tb-jobs. A lane
// has a private copy of the install and a TEMP folder of its own (TEMP and TMP are set for its tblaunch runs), so lanes
// share neither an install nor a compiler temp file; they take pairs from one queue, in order. The verdicts (exit code,
// counts, rows) come from that pass. Its times say nothing about speed (the lanes load the machine and each other), so
// the medians the tool prints come from a timing pass alone: after the verdict pass, one pair at a time on a lane, over
// the pairs whose key matches --timing-only (default: the samples on win32, /^samples\/.*\|win32$/; no --trace there).
// --skip-timing skips it. With --tl-jobs 1 the verdict pass already runs one at a time and serves as the timing pass.
// The results file marks which pass each time came from (timesFrom, timing.pass).
//
// Rules kept (the task's): TB_IDE pins a checked BETA, 995 or 997 (lib.mjs CHECKED_BETAS; refused otherwise
// unless --ide says so); tbbuild jobs use the
// ports from --tb-port (9960-9967); tblaunch.exe is started only through lib.mjs's runTblaunch
// (launchOnDesktop: a private desktop, a job) on a private copy of the install; the docs repo is only read;
// every project is run from a copy, and a project file that either side changed is reported; processes end by
// pid; nothing polls; the licence key is never read here. Everything made goes under %TEMP%\<work-name>-<pid>, and,
// for each lane <i> from 0, the install copy %TEMP%\<work-name>-copy-<pid>-<i> and the lane's TEMP
// %TEMP%\<work-name>-tmp-<pid>-<i> (work-name lr-p2cc unless --work-name says), all removed at exit.
//
// Exit 0 every project is the same or its difference is explained below, 1 one is not, 2 the harness failed.

import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { writeJsonAtomic } from "../phase3/2d-lib.mjs";
import { CHECKED_BETAS, DOCS, LR, TBLAUNCH, cpuTimes, installExe, killPids, laneFolders, loadBetween, makeLanes, median, processesUnder, runLanes, runTblaunch, useTblaunch } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({
  options: {
    ide: { type: "string" },
    tblaunch: { type: "string" },
    "work-name": { type: "string", default: "lr-p2cc" },
    corpus: { type: "string", default: "samples,bugs,crash" },
    only: { type: "string" },
    "tb-jobs": { type: "string", default: "4" },
    "tl-jobs": { type: "string", default: "4" },
    "timing-only": { type: "string" },
    "skip-timing": { type: "boolean", default: false },
    baseline: { type: "string" },
    build: { type: "boolean", default: false },
    part: { type: "string" }, // --build only: "<k>/<n>" or "guarded" (phase3/corpus-build-mode.mjs, "Parts")
    llvm: { type: "boolean", default: false },
    "llvm-one-lane": { type: "boolean", default: false },
    "cache-threads": { type: "string", default: "4" },
    "tb-port": { type: "string", default: "9960" },
    "sample-archs": { type: "string", default: "win32,win64" },
    "bug-archs": { type: "string", default: "win32" },
    // 2026-10-18 (the owner: tblaunch's limits are seconds): no default. Unless given, tblaunch's own compile limit applies (and, for
    // the other side of the comparison, tbbuild's own); this script used to pass 60 s to both.
    timeout: { type: "string" }, // s: tblaunch --timeout and tbbuild --timeout
    out: { type: "string" },
    cache: { type: "string" }, // default: cmp-corpus-oracle-<beta>.json, named once the install is known (below)
    "refresh-oracle": { type: "boolean", default: false },
    "skip-oracle": { type: "boolean", default: false },
    "skip-tblaunch": { type: "boolean", default: false },
    "trace-dir": { type: "string" },
    "keep-work": { type: "boolean", default: false },
  },
});

// ---------------------------------------------------------------------------------------------------
// Differences that are understood. Each entry is matched against the key `<corpus>/<rel>|<arch>`; the
// reason is printed under the row and is the text NOTES.md ("Corpus comparison") repeats.
const NOT_A_PROJECT =
  "not a project the IDE can open. tblaunch reads the container first and refuses at once (exit 2, the reason in its message). " +
  "tbbuild's IDE shows a modal box that cannot be seen on its private desktop, waits the whole --timeout and then reports 0 errors, exit 0: " +
  "when the deadline passes with the project path set, waitForCompile's last sample goes to compileOutcome, which finds 0 rows against 0 counts. " +
  "Its own header says exit 3 for a compile that never settled, so tbbuild is the side that is off.";
// An entry explains a difference only when the key matches AND `when(oracle, tblaunch)` holds, that is, when the
// pair came out the way the explanation says (a pair that differs in another way is not explained by it). The
// explanations of tbbuild's exit 0 and exit 3 for a damaged file describe tbbuild before the docs repo's
// 4c809d73 (it refuses such a file with exit 2 at once now), so they apply to a 995 oracle entry made before it.
const EXPLAINED = [
  { re: /^bugs\/damaged-project-modal-box\/(cut|empty|firstbyte)\.twinproj\|/, when: (o, t) => o.exit === 0 && t.exit === 2, why: NOT_A_PROJECT },
  { re: /^bugs\/export-refused-partial-write\/src\/.*\.twinproj\|/, when: (o, t) => o.exit === 0 && t.exit === 2, why: `a text placeholder ("This file stands for one that is already in the folder..."), ${NOT_A_PROJECT}` },
  {
    re: /^bugs\/damaged-project-modal-box\/garbage\.twinproj\|/,
    when: (o, t) => o.exit === 3 && t.exit === 2,
    why: "not a project. tblaunch: exit 2 at once (bad magic). tbbuild: the IDE never sets the project path, exit 3 at the timeout. Both refuse it; the exit classes differ (2 an unusable input, 3 never settled).",
  },
  {
    re: /^bugs\/filed\/interface-extends-itself\//,
    when: (o, t) => o.exit === 0 && t.exit === 3,
    why:
      "the compiler publishes nothing after compilationStarted 00000001 (traced on 995 with --timeout 20 and on 997 with --timeout 60: after it the only frame is the licence push 250, then nothing until the timeout) and the filed report (#2434) says Build never starts: the compile does not finish. " +
      "tbbuild's rule, a status bar that stands still for 5 s, reads that as a clean compile (exit 0). tblaunch's rule, every source has published since the latest start, never holds: exit 3 at --timeout.",
  },
  {
    re: /^bugs\/(?:filed\/)?static-ctor-args\/static-ctor-args\.twinproj\|win64$/,
    when: (o, t) => o.exit === 0 && t.exit === 1 && t.counts?.[0] === 1 && /TB5074/.test(t.rows?.[0] ?? ""),
    why:
      "tbbuild reports this project clean on win64 and with the one TB5074 error on win32, on BETA 995 and 997 alike (2 of 2 runs on 995, 4 of 4 on 997, one of them under load, three alone, never a row on win64): its IDE-driven win64 compile does not show the error. " +
      "The reproducer's own repro.json expects TB5074, and spike/headless.mjs (997, one run each) and tblaunch, which play the page's part against the compiler directly, give the same one row on win32 and on win64. So the answer that differs is tbbuild's win64 one, on both builds; why its IDE does not show the row on win64 is not known.",
  },
];

// The reproducers recovered from git: [slug, revision that still has the file, path in that revision]
const RECOVERED = [
  ["crash-placeholder-interface", "5227956c^", "bugs/filed/crash-placeholder-interface/crash-placeholder-interface.twinproj"],
  ["populatefrom-no-args", "5227956c^", "bugs/filed/populatefrom-no-args/populatefrom-no-args.twinproj"],
  ["embed-package-without-packages-folder", "f7f11c08^", "bugs/filed/embed-package-without-packages-folder/embed-package-without-packages-folder.twinproj"],
];

const ide = installExe(values.ide);
const beta = /twinBASIC_IDE_BETA_(\w+)/i.exec(ide)?.[1] ?? "?";
console.log(`twinBASIC IDE: BETA ${beta} (${ide})`);
if (!CHECKED_BETAS.includes(beta) && !values.ide && !process.env.TB_BETA) {
  console.error(`refusing: TB_IDE does not name a checked BETA (${CHECKED_BETAS.join(", ")})`);
  process.exit(2);
}
values.cache ??= path.join(here, `cmp-corpus-oracle-${beta}.json`);
if (values.tblaunch) {
  if (!existsSync(values.tblaunch)) {
    console.error(`no such tblaunch: ${values.tblaunch}`);
    process.exit(2);
  }
  useTblaunch(values.tblaunch);
}
const sha1File = (f) => createHash("sha1").update(readFileSync(f)).digest("hex");
const tblaunchSha = sha1File(TBLAUNCH);
console.log(`tblaunch: ${TBLAUNCH} (sha1 ${tblaunchSha})`);
const docsHead = execFileSync("git", ["-C", DOCS, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
const installRoot = path.dirname(ide);
const only = values.only ? new RegExp(values.only, "i") : null;
if (values.llvm && !values.build) {
  console.error("--llvm is a build-mode option: use it with --build");
  process.exit(2);
}
if (values["llvm-one-lane"] && !values.llvm) {
  console.error("--llvm-one-lane goes with --llvm");
  process.exit(2);
}
if (values.part !== undefined) {
  const m = /^([1-9]\d*)\/([1-9]\d*)$/.exec(values.part);
  if (values.part !== "guarded" && !(m && Number(m[1]) <= Number(m[2]))) {
    console.error("--part takes <k>/<n>, with k from 1 to n, or guarded");
    process.exit(2);
  }
  if (!values.build || values.llvm || values.baseline) {
    console.error("--part goes with a plain --build run against tbbuild: not with --llvm (its cache server is one run's) or --baseline");
    process.exit(2);
  }
}
const cacheThreads = Number(values["cache-threads"]);
if (!Number.isInteger(cacheThreads) || cacheThreads < 1 || cacheThreads > 32) {
  console.error("--cache-threads takes a whole number from 1 to 32");
  process.exit(2);
}
const corpora = values.corpus.split(",").map((s) => s.trim());
const tbJobs = Math.max(1, Math.min(8, Number(values["tb-jobs"])));
const tlJobs = Number(values["tl-jobs"]);
if (!Number.isInteger(tlJobs) || tlJobs < 1 || tlJobs > 8) {
  console.error("--tl-jobs takes a whole number from 1 to 8");
  process.exit(2);
}
// the pairs the timing pass runs: the samples on win32 unless --timing-only says
const timingRe = new RegExp(values["timing-only"] ?? "^samples\\/.*\\|win32$", "i");
const tbPort = Number(values["tb-port"]);
const runStart = performance.now();

// ---------------------------------------------------------------------------------------------------
// the work folders, and their removal whatever happens (the lanes' install copies and TEMP folders are lib.mjs's laneFolders)
const work = path.join(os.tmpdir(), `${values["work-name"]}-${process.pid}`);
console.log(`pid ${process.pid}, work folder ${work}`);
const dropAll = () => {
  if (values["keep-work"]) return;
  // build mode shares its lanes' install copies between tbbuild and tblaunch: as many as the larger of the two job counts
  // --build, unless --llvm-one-lane (shared server): the cache server's own install copy, <work-name>-srv-<pid> (it is ended before this runs)
  const srvCopy = values.build && !values["llvm-one-lane"] ? [path.join(os.tmpdir(), `${values["work-name"]}-srv-${process.pid}`)] : [];
  for (const d of [work, ...srvCopy, ...laneFolders(values["work-name"], process.pid, values.build ? Math.max(tlJobs, tbJobs) : tlJobs)]) {
    try {
      rmSync(d, { recursive: true, force: true });
    } catch (e) {
      console.error(`could not remove ${d}: ${e.message}`);
    }
  }
};
process.on("exit", dropAll);
mkdirSync(work, { recursive: true });

const sha1 = (f) => createHash("sha1").update(readFileSync(f)).digest("hex");

/** Every .twinproj under dir, without following links. */
function findProjects(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) out.push(...findProjects(p));
    else if (/\.twinproj$/i.test(e.name)) out.push(p);
  }
  return out.sort((a, b) => a.localeCompare(b));
}
const noLinks = (src) => !lstatSync(src).isSymbolicLink();

// ---------------------------------------------------------------------------------------------------
// the projects, from copies
const items = [];
const addItems = (corpus, root, archs) => {
  for (const file of findProjects(root)) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    for (const arch of archs) {
      const key = `${corpus}/${rel}|${arch}`;
      if (only && !only.test(key)) continue;
      items.push({ key, corpus, rel, arch, file, sha: sha1(file) });
    }
  }
};
const sampleArchs = values["sample-archs"].split(",");
const bugArchs = values["bug-archs"].split(",");
if (corpora.includes("samples")) {
  const src = path.join(installRoot, "projects");
  if (!existsSync(src)) throw new Error(`the install has no ${src}`);
  cpSync(src, path.join(work, "projects"), { recursive: true, filter: noLinks });
  addItems("samples", path.join(work, "projects"), sampleArchs);
}
if (corpora.includes("bugs")) {
  const src = path.join(DOCS, "bugs");
  cpSync(src, path.join(work, "bugs"), { recursive: true, filter: noLinks });
  addItems("bugs", path.join(work, "bugs"), bugArchs);
}
if (corpora.includes("crash")) {
  for (const [slug, rev, p] of RECOVERED) {
    const dest = path.join(work, "recovered", slug);
    mkdirSync(dest, { recursive: true });
    try {
      writeFileSync(path.join(dest, path.basename(p)), execFileSync("git", ["-C", DOCS, "show", `${rev}:${p}`], { maxBuffer: 64 << 20 }));
    } catch (e) {
      console.error(`could not read ${rev}:${p} from the docs repo's git history: ${e.message.split("\n")[0]}`);
      process.exit(2);
    }
  }
  addItems("crash", path.join(work, "recovered"), bugArchs);
}
// all of one architecture before the next, so that two lanes never hold one project at once
items.sort((a, b) => (a.arch === b.arch ? 0 : a.arch < b.arch ? -1 : 1));
/** The compile limit passed to either side: only when --timeout is given; otherwise each program's own. */
const timeoutArgs = values.timeout === undefined ? [] : ["--timeout", values.timeout];
const timeoutNote = values.timeout === undefined ? "timeout: each program's own" : `timeout ${values.timeout} s`;
if (values.llvm && values["llvm-one-lane"]) {
  // --llvm-one-lane: one lane on each side, whatever --tb-jobs and --tl-jobs say (the LLVM cache server is shared and ends with the lane that started it)
  console.log(`${items.length} project/arch pairs (${corpora.join(", ")}); --llvm --llvm-one-lane: ONE tbbuild job (port ${tbPort}) and ONE tblaunch lane, whatever --tb-jobs (${tbJobs}) and --tl-jobs (${tlJobs}) say, and the two sides never run at the same time; ${timeoutNote}`);
} else if (values.llvm) {
  console.log(`${items.length} project/arch pairs (${corpora.join(", ")}); --llvm: ONE cache server started by this run (--threads=${cacheThreads}), tbbuild jobs ${tbJobs}, ports ${tbPort}-${tbPort + tbJobs - 1}, tblaunch lanes ${tlJobs}, the two sides one after the other; ${timeoutNote}`);
} else console.log(`${items.length} project/arch pairs (${corpora.join(", ")}); tbbuild jobs ${tbJobs}, ports ${tbPort}-${tbPort + tbJobs - 1}; tblaunch lanes ${tlJobs}; ${timeoutNote}`);
if (!items.length) process.exit(2);

// build mode: the rest of the run is phase3/corpus-build-mode.mjs (the work folder and the lanes are removed by dropAll at exit)
if (values.build) {
  const { runBuildMode } = await import("../phase3/corpus-build-mode.mjs");
  const code = await runBuildMode({ values, items, ide, beta, tblaunchSha, docsHead, work, tbJobs, tlJobs, tbPort, runStart, collect, sha1, cacheThreads });
  process.exit(code);
}

// ---------------------------------------------------------------------------------------------------
// a program run to its end, its output as text
function collect(cmd, args, opts) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], ...opts });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => {
      out += d;
    });
    p.stderr.on("data", (d) => {
      err += d;
    });
    p.on("error", (e) => resolve({ code: null, out, err: `${err}${e.message}` }));
    p.on("close", (code) => resolve({ code, out, err }));
  });
}

// ---------------------------------------------------------------------------------------------------
// the oracle: tbbuild --json, on tbJobs lanes, cached
// One set of results per IDE, so that a run on one build keeps the entries of the others:
// { ides: { "<twinBASIC.exe>": { results: { "<key>": entry } } } }. The first format, { ide, results }, is read
// as the one entry it holds (its entries have no docsHead: they predate the docs repo's 4c809d73).
let cacheFile = existsSync(values.cache) ? JSON.parse(readFileSync(values.cache, "utf8")) : { ides: {} };
if (!cacheFile.ides) cacheFile = { ides: { [cacheFile.ide]: { results: cacheFile.results } } };
// The key is the full path with backslashes, so that a TB_IDE written with forward slashes finds its entries.
const cache = (cacheFile.ides[path.resolve(ide)] ??= { results: {} });
const saveCache = () => writeJsonAtomic(values.cache, cacheFile);
const env = { ...process.env, TB_IDE: ide };
delete env.TBBUILD_SHOW;

async function oracleRun(item, port) {
  const args = [path.join(DOCS, "scripts", "tbbuild.mjs"), item.file, "--json", "--port", String(port), "--arch", item.arch, ...timeoutArgs, "--ide", ide];
  const t0 = performance.now();
  const r = await collect(process.execPath, args, { cwd: DOCS, env });
  const ms = performance.now() - t0;
  let j = null;
  try {
    j = JSON.parse(r.out);
  } catch {}
  return {
    sha: item.sha,
    docsHead,
    exit: r.code,
    ms,
    jobs: tbJobs,
    counts: j ? [j.errors, j.warnings, j.hints, j.infos] : null,
    rows: j?.diagnostics ?? null,
    openedIn: j?.openedIn ?? null,
    dialogs: j?.dialogs ?? [],
    stderr: r.err.trim().split("\n").slice(-3).join(" | ").slice(0, 500),
    sha1After: sha1(item.file),
  };
}

const oracle = {};
const toRun = [];
if (!Object.keys(cache.results).length && !values["refresh-oracle"]) {
  // No answers at all for this IDE: running tbbuild for the whole corpus is a decision, never a default.
  console.error(`${values.cache} ${existsSync(values.cache) ? "has no oracle results for" : "does not exist; it has none for"} ${ide}. Making them needs tbbuild runs over the whole corpus (about 11 minutes, an IDE for each project), which the user must approve: then run again with --refresh-oracle (or name a cache that has them with --cache).`);
  process.exit(2);
}
for (const it of items) {
  const c = cache.results[it.key];
  if (c && c.sha === it.sha && !values["refresh-oracle"]) oracle[it.key] = c;
  else if (values["skip-oracle"]) {
    console.error(`no cached oracle result for ${it.key}`);
    process.exit(2);
  } else toRun.push(it);
}
let loadOracle = null;
if (toRun.length) {
  console.log(`tbbuild: ${toRun.length} to run, ${items.length - toRun.length} cached`);
  const l0 = cpuTimes();
  const t0 = performance.now();
  let next = 0;
  let done = 0;
  const lane = async (i) => {
    while (next < toRun.length) {
      const it = toRun[next++];
      const r = await oracleRun(it, tbPort + i);
      oracle[it.key] = r;
      cache.results[it.key] = r;
      await saveCache(); // a run that dies half way keeps the answers it has: a fresh oracle is about 11 minutes
      done++;
      console.log(`  tbbuild ${String(done).padStart(3)}/${toRun.length} exit ${r.exit} ${(r.ms / 1000).toFixed(1).padStart(5)} s  ${it.key}`);
    }
  };
  await Promise.all(Array.from({ length: tbJobs }, (_, i) => lane(i)));
  loadOracle = loadBetween(l0, cpuTimes());
  console.log(`tbbuild phase: ${((performance.now() - t0) / 1000).toFixed(0)} s, machine load ${loadOracle.toFixed(0)}%`);
  await saveCache();
}

// ---------------------------------------------------------------------------------------------------
// tblaunch, on tlJobs lanes: each lane has a private copy of the install and a TEMP folder of its own (lib.mjs makeLanes).
// This pass gives the verdicts; its times are not timing (the lanes load the machine and each other: see the timing pass).
const launch = {};
let loadLaunch = null;
let verdictMs = null;
let lanes = [];
let harnessError = null;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const stage = (run, label) => run?.stageMarks?.find((s) => s.stage.startsWith(label))?.ms ?? null;

/** One `tblaunch compile` of a pair on a lane, as the record the comparison and the timing read. */
async function tblaunchRun(it, lane, trace) {
  const w0 = performance.now();
  const r = await runTblaunch(["compile", it.file, "--arch", it.arch, "--json", "--ide", lane.exe, ...timeoutArgs, ...(trace ? ["--trace", trace] : [])], { tag: `c${lane.i}`, env: lane.env });
  const wall = performance.now() - w0;
  let run = null;
  try {
    run = JSON.parse(r.stdout).runs[0];
  } catch {}
  return {
    exit: r.code,
    lane: lane.i,
    wall,
    jsonExit: run?.exit ?? null,
    counts: run?.counts ?? null,
    rows: run?.rows ?? null,
    message: run?.message ?? null,
    notes: run?.notes ?? [],
    leftover: run?.leftover ?? [],
    stub: run?.stub ?? null,
    fileCount: run?.fileCount ?? null,
    startToDone: stage(run, "total, start to compile done"),
    launchToDone: stage(run, "total, launch to compile done"),
    handshakeToDone: stage(run, "total, handshake to compile done"),
    stderr: r.stderr.slice(0, 500),
    stdoutHead: run ? "" : r.stdout.slice(0, 300),
    dialogs: r.dialogs ?? [],
    sha1After: sha1(it.file),
  };
}

/** Nothing may be left running from a lane's install copy: ends what is, by pid, and returns how many lanes had something. */
async function checkLeftovers() {
  let n = 0;
  for (const lane of lanes) {
    const left = await processesUnder(lane.root);
    if (left.length) {
      console.log(`LEFT RUNNING under lane ${lane.i}'s install copy, ended by pid: ${left.map((p) => `${p.pid} ${p.name}`).join(", ")}`);
      await killPids(left.map((p) => p.pid));
      n++;
    }
  }
  return n;
}

if (!values["skip-tblaunch"]) {
  lanes = makeLanes(ide, values["work-name"], process.pid, tlJobs);
  if (values["trace-dir"]) mkdirSync(values["trace-dir"], { recursive: true });
  const l0 = cpuTimes();
  const t0 = performance.now();
  let n = 0;
  try {
    await runLanes(lanes, items, async (it, lane) => {
      const trace = values["trace-dir"] ? path.join(values["trace-dir"], `${it.key.replace(/[^A-Za-z0-9._-]+/g, "_")}.txt`) : null;
      const r = await tblaunchRun(it, lane, trace);
      launch[it.key] = r;
      n++;
      console.log(`  tblaunch ${String(n).padStart(3)}/${items.length} L${lane.i} exit ${r.exit} ${(r.wall / 1000).toFixed(1).padStart(5)} s  ${it.key}`);
    });
  } catch (e) {
    harnessError = e;
  }
  verdictMs = performance.now() - t0;
  loadLaunch = loadBetween(l0, cpuTimes());
  console.log(`tblaunch verdict pass: ${(verdictMs / 1000).toFixed(0)} s on ${tlJobs} lane(s), machine load ${loadLaunch.toFixed(0)}%`);
}

// ---------------------------------------------------------------------------------------------------
// the timing pass: one pair at a time on lane 0, after the verdict pass, over the pairs whose key matches --timing-only.
// No --trace here: a trace would be part of what it measures.
const timing = {};
let timingHow = "skipped";
let timingSummary = null;
let timingMs = null;
let loadTiming = null;
const timingItems = values["skip-tblaunch"] || values["skip-timing"] || harnessError ? [] : items.filter((it) => timingRe.test(it.key));
if (timingItems.length && tlJobs === 1) {
  // one lane: the verdict pass already ran one pair at a time
  timingHow = "the verdict pass (one lane, one pair at a time)";
  for (const it of timingItems) {
    const v = launch[it.key];
    timing[it.key] = { pass: "verdict", exit: v.exit, wall: v.wall, startToDone: v.startToDone, launchToDone: v.launchToDone, handshakeToDone: v.handshakeToDone, agrees: true };
  }
} else if (timingItems.length) {
  timingHow = "a separate pass, one pair at a time on lane 0";
  const l0 = cpuTimes();
  const t0 = performance.now();
  let n = 0;
  try {
    for (const it of timingItems) {
      const r = await tblaunchRun(it, lanes[0], null);
      const v = launch[it.key];
      timing[it.key] = { pass: "timing", exit: r.exit, wall: r.wall, startToDone: r.startToDone, launchToDone: r.launchToDone, handshakeToDone: r.handshakeToDone, agrees: r.exit === v.exit && same(r.counts, v.counts) && same(r.rows, v.rows) };
      n++;
      console.log(`  timing ${String(n).padStart(3)}/${timingItems.length} exit ${r.exit} ${(r.wall / 1000).toFixed(1).padStart(5)} s  ${it.key}`);
    }
  } catch (e) {
    harnessError = e;
  }
  timingMs = performance.now() - t0;
  loadTiming = loadBetween(l0, cpuTimes());
  console.log(`tblaunch timing pass: ${(timingMs / 1000).toFixed(0)} s, machine load ${loadTiming.toFixed(0)}%`);
}
if (harnessError) {
  console.error(`harness failure: ${harnessError.stack ?? harnessError}`);
  await checkLeftovers();
  process.exit(2);
}

// ---------------------------------------------------------------------------------------------------
// the comparison
let nSame = 0;
let nExplained = 0;
let nDiff = 0;
const report = [];
if (!values["skip-tblaunch"]) {
  for (const it of items) {
    const o = oracle[it.key];
    const t = launch[it.key];
    const problems = [];
    if (t.exit !== o.exit) problems.push(`exit ${t.exit} vs tbbuild ${o.exit}`);
    else if (t.jsonExit != null && t.jsonExit !== t.exit) problems.push(`tblaunch's JSON exit ${t.jsonExit} vs its process exit ${t.exit}`);
    if (o.exit <= 1 && t.exit <= 1 && o.counts && t.counts) {
      if (!same(t.counts, o.counts)) problems.push(`counts ${JSON.stringify(t.counts)} vs tbbuild ${JSON.stringify(o.counts)}`);
      if (!same(t.rows, o.rows)) {
        const a = t.rows ?? [];
        const b = o.rows ?? [];
        let i = 0;
        while (i < a.length && i < b.length && a[i] === b[i]) i++;
        problems.push(`rows differ at ${i} (${a.length} vs tbbuild ${b.length}): ${JSON.stringify(a[i])} vs ${JSON.stringify(b[i])}`);
      }
    }
    if (t.leftover?.length) problems.push(`leftover ${JSON.stringify(t.leftover)}`);
    if (t.dialogs?.length) problems.push(`dialogs ${JSON.stringify(t.dialogs)}`);
    if (o.sha1After !== it.sha) problems.push("tbbuild changed the project file");
    if (t.sha1After !== it.sha) problems.push("tblaunch changed the project file");
    const why = EXPLAINED.find((e) => e.re.test(it.key) && (!e.when || e.when(o, t)))?.why;
    const status = !problems.length ? "same" : why ? "explained" : "DIFFER";
    if (status === "same") nSame++;
    else if (status === "explained") nExplained++;
    else nDiff++;
    // rows is the count, rowList the rows themselves (text and order). The three times of the tblaunch record are the verdict
    // pass's (timesFrom says so; they are not timing when tlJobs > 1); the timing pass's are in timing, whose pass says which.
    report.push({ key: it.key, status, problems, why: why ?? null, oracle: { exit: o.exit, counts: o.counts, rows: o.rows?.length ?? null, rowList: o.rows ?? null, ms: o.ms, message: o.stderr }, tblaunch: { exit: t.exit, counts: t.counts, rows: t.rows?.length ?? null, rowList: t.rows ?? null, lane: t.lane, timesFrom: "verdict", wall: t.wall, startToDone: t.startToDone, launchToDone: t.launchToDone, timing: timing[it.key] ?? null, message: t.message, notes: t.notes, stderr: t.stderr } });
    if (status !== "same") {
      console.log(`${status.padEnd(9)} ${it.key}`);
      for (const p of problems) console.log(`          ${p}`);
      if (why) console.log(`          explained: ${why}`);
      if (o.stderr) console.log(`          tbbuild stderr: ${o.stderr.slice(0, 200)}`);
      if (t.message) console.log(`          tblaunch message: ${String(t.message).slice(0, 200)}`);
      if (t.notes?.length) console.log(`          tblaunch notes: ${JSON.stringify(t.notes).slice(0, 200)}`);
    }
  }
}

// nothing may be left running from a lane's install copy
nDiff += await checkLeftovers();

// ---------------------------------------------------------------------------------------------------
// the totals and the timing
const f0 = (x) => (x == null ? "-" : x.toFixed(0));
const stat = (xs) => {
  xs = xs.filter((x) => x != null).sort((a, b) => a - b);
  return xs.length ? `median ${median(xs).toFixed(0)} ms, min ${xs[0].toFixed(0)}, p90 ${xs[Math.floor(xs.length * 0.9)].toFixed(0)}, max ${xs.at(-1).toFixed(0)}, n ${xs.length}` : "n/a";
};
if (!values["skip-tblaunch"]) {
  console.log(`\n${items.length} pairs: ${nSame} same, ${nExplained} different and explained, ${nDiff} different and unexplained`);
  for (const c of corpora) {
    const sel = report.filter((r) => r.key.startsWith(`${c}/`));
    if (sel.length) console.log(`  ${c.padEnd(8)} ${sel.length} pairs: ${sel.filter((r) => r.status === "same").length} same, ${sel.filter((r) => r.status === "explained").length} explained, ${sel.filter((r) => r.status === "DIFFER").length} unexplained`);
  }
  console.log(`verdict pass: ${tlJobs} lane(s), ${(verdictMs / 1000).toFixed(0)} s, machine load ${loadLaunch.toFixed(0)}%${tlJobs > 1 ? "; its times are not used for the medians" : ""}`);
  // The medians: from the timing pass alone, over the pairs of its subset that compiled (exit 0 or 1) on both sides.
  // tbbuild's figure is the oracle's own (cached: made when the oracle was, at its own load), for the same pairs.
  const ok = timingItems.filter((it) => timing[it.key].exit <= 1 && oracle[it.key].exit <= 1);
  const col = (get) => ok.map(get);
  const med = (xs) => {
    xs = xs.filter((x) => x != null);
    return xs.length ? median(xs) : null;
  };
  if (!timingItems.length) {
    console.log(`timing: not run (${values["skip-timing"] ? "--skip-timing" : `no pair matches ${timingRe}`}), so no medians`);
  } else {
    timingSummary = {
      how: timingHow,
      subset: timingRe.source,
      pairs: timingItems.length,
      compiledOnBothSides: ok.length,
      notAgreeingWithVerdictPass: timingItems.filter((it) => !timing[it.key].agrees).map((it) => it.key),
      medianMs: {
        tbbuildWallOracle: med(col((it) => oracle[it.key].ms)),
        tblaunchWall: med(col((it) => timing[it.key].wall)),
        tblaunchLaunchToDone: med(col((it) => timing[it.key].launchToDone)),
        tblaunchStartToDone: med(col((it) => timing[it.key].startToDone)),
        tblaunchHandshakeToDone: med(col((it) => timing[it.key].handshakeToDone)),
      },
    };
    console.log(`timing: tblaunch's medians below come from the timing pass alone: ${timingHow}, machine load ${(loadTiming ?? loadLaunch).toFixed(0)}%, over the ${ok.length} of the ${timingItems.length} pairs matching ${timingRe} that compiled on both sides`);
    if (timingSummary.notAgreeingWithVerdictPass.length) console.log(`  the timing pass differed from the verdict pass (exit, counts or rows) for: ${timingSummary.notAgreeingWithVerdictPass.join(", ")}`);
    console.log(`  tbbuild wall (process; the oracle's own, made at ${tbJobs} job(s) or as cached) ${stat(col((it) => oracle[it.key].ms))}`);
    console.log(`  tblaunch wall (launchOnDesktop)  ${stat(col((it) => timing[it.key].wall))}`);
    console.log(`  tblaunch launch -> diagnostics   ${stat(col((it) => timing[it.key].launchToDone))}`);
    console.log(`  tblaunch start -> diagnostics    ${stat(col((it) => timing[it.key].startToDone))}`);
    console.log(`  tblaunch handshake -> diagnostics ${stat(col((it) => timing[it.key].handshakeToDone))}`);
  }
}
const totalMs = performance.now() - runStart;
console.log(`total wall time of this run: ${(totalMs / 1000).toFixed(0)} s`);
if (values.out) {
  await writeJsonAtomic(values.out, { ide, when: new Date().toISOString(), tblaunchSha, tbJobs, tlJobs, loadOracle, loadLaunch, loadTiming, verdictMs, timingMs, totalMs, timing: timingSummary, nSame, nExplained, nDiff, report });
  console.log(`results: ${path.relative(LR, path.resolve(values.out))}`);
}
console.log(`tblaunch: ${path.relative(LR, TBLAUNCH)}`);
process.exit(nDiff ? 1 : 0);
