// Builds tblaunch and tbprobe from src/, with tblaunch.
//
//   node build.mjs [launcher] [probe] [--tblaunch <exe>] [--jobs N] [--ide <twinBASIC.exe> | --beta <n>] [--out <dir>]
//   node build.mjs ... --tbbuild [--port N]     with the docs repo's tbbuild instead
//
// Each target is an exported tree, src/<target> (--src <dir> names another folder holding <target>/ and
// the files its tBLaunch.json names, for a build of a changed copy). For each variant of it the
// tree is copied, the files its tBLaunch.json includes (src/shared/Sources/Win32.twin) are copied into
// the copy at the paths it names and the JSON is left out of the copy (the bootstrap tblaunch does not
// know it), the variant's settings are set, every text file's line endings are made CR LF (tools/stage-eol.mjs: so a
// clean tree packs the same bytes as its commit, whatever each file was last written with), and the copy is packed (the docs repo's
// stageProject) and built with `tblaunch build <packed project> --arch <arch>
// --out <staging folder> --no-register --json`. The built file goes to
// out/<target>/, or <dir>/<target>/ with --out.
//
// Which tblaunch builds, in this order: --tblaunch <exe>; out/launcher/tblaunch.exe
// if present; bootstrap/tblaunch.exe, the committed pair (the 32-bit one runs
// every variant: --arch picks the compiler). With none, the command is refused.
// build.mjs never writes into bootstrap/: that pair is refreshed deliberately,
// by copying a built and checked pair there (bootstrap/MANIFEST.md). tblaunch is started only
// through the phase 2 helpers (a private desktop and a job), each lane on a
// private copy of the install and its own TEMP. Every build is staged under the
// run's temp folder, and the built files are put in their folders only once
// every build has ended, so that the tblaunch.exe doing the building is never
// overwritten while it runs. LR_PREFIX renames the temp folders and desktops
// (default lr-build).
//
// Settings that tbbuild set implicitly are explicit here: the build goes to the
// staging folder (--out), and --no-register keeps a build from registering.
//
// The packed project is kept beside the built file as <name>.twinproj, for
// opening in the IDE. Its build path is the tree's own, so an IDE build of it
// writes under out/<target>/Build and leaves the built file alone. Every build
// replaces it, a failed one too: a change made to it in the IDE is lost unless
// it is exported back into src/. The staging itself is done in a temp folder
// of the run's own, removed at the end, so two runs at once never share one.
//
// tbprobe is built seven times: the IDE shell, and the six compiler stubs,
// which differ in subsystem, architecture and their LAA and DEP flags. The
// file names are the C probe's (probe/out), so a session can take either
// folder. Each one's PE flags are then compared with the shipped file it
// stands in for, and a difference fails the build.
//
// --tbbuild builds with the docs repo's scripts/tbbuild.mjs instead (as this
// script did before tblaunch could build). It is never the default. tbbuild takes
// its desktop and slot from the broker and its DevTools port from Windows; --port
// N (N and up, one per lane) only overrides that.
//
// An install is a build of the launcher target into out/launcher/, which is what a build with no --out is.
// It is checked first (tools/install-check.mjs, the owner's rule of 2026-10-18 in src/launcher/CONTRACT.md
// section 9): src/launcher/ committed, the version bumped when the sources changed since the last install
// (out/launcher/installed.json), CHANGELOG.md's newest section and Settings' version naming it. A refusal is
// exit 3 before anything starts or is written. An install builds from this checkout's src/ only (--src
// needs --out), writes out/launcher/ only when both variants built, and only when the sources are still the
// ones it checked; it writes tblaunch's project a second time as tblaunch-<version>.twinproj (tblaunch-9.1.twinproj;
// the owner, 2026-10-18; an older version's file stays), the project as it was built, comments and notes included
// (the owner, 2026-12-26: the repository is public, so the release is no longer a comment-stripped pack), and then
// writes installed.json: the version, the commits, the IDE, the sha1 of each installed file
// and of each source. A build with --out is private and is not checked. --check-install runs the check
// alone, prints what it would decide, and writes nothing (exit 0 would install, 3 refused).
//
// Exit codes: 0 every variant built and matched, 1 a build failed or a
// variant's flags differ from the shipped file's (or, for an install, a file
// could not be written or the sources changed during the build), 2 a refused
// command line or no install or no tblaunch (--tblaunch, out/launcher/,
// bootstrap/), or a tBLaunch.json that is refused (an include that is wrong,
// or whose destination is in the target's tree already), or the IDE automation
// library missing or at another version than tblaunch wants (tools/ia-library.mjs),
// found before any build starts, 3 the install check refused the install.

import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { peFields, setDllCharacteristics } from "./pe-flags.mjs";
import { checkInstall, readState, sameSources, writeInstalled } from "./tools/install-check.mjs";
import { DOCS as docs, docsImport } from "./tools/docs-root.mjs";
import { applyIncludes, readIncludes } from "./tools/tblaunch-json.mjs";
import { crlfTree } from "./tools/stage-eol.mjs";
import { checkIaLibrary } from "./tools/ia-library.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

// Every shipped executable is DYNAMIC_BASE and TERMINAL_SERVER_AWARE. A tB
// build is neither by default: an EXE's relocations are stripped, and ASLR
// needs them.
// tools/repack.py's SETTINGS copy these and tblaunch.exe's own, for the release it packs from blobs:
// jobs/release-check.job.json fails when the two drift apart.
const COMMON = {
  "project.relocationSymbolsStripped": "NO",
  "project.addressSpaceLayoutRandomization": true,
  "project.terminalServerAware": true,
};

// The shipped win64 stubs are HIGH_ENTROPY_VA too, which no setting gives a tB
// build; build() sets the bit in the header (and the checksum again).
const HIGH_ENTROPY_VA = 0x0020;
const stub = (name, arch, dep, laa) => ({
  out: `${name}.exe`,
  arch,
  settings: { ...COMMON, "project.isConsoleApplication": true, "project.depAware": dep, "project.largeAddressAware": laa },
  shipped: `bin/${name}.exe`,
  ...(arch === "win64" ? { patch: HIGH_ENTROPY_VA } : {}),
});

const TARGETS = {
  launcher: [
    { out: "tblaunch.exe", arch: "win32", settings: { ...COMMON, "project.depAware": true } },
    {
      out: "tblaunch64.exe",
      arch: "win64",
      settings: { ...COMMON, "project.depAware": true },
      patch: HIGH_ENTROPY_VA,
    },
    // the windowed build (contract 44), `tblaunch ide` in place of the install's twinBASIC.exe: the same sources, so an
    // install keeps no project of it
    {
      out: "twinBASIC.exe",
      arch: "win32",
      settings: { ...COMMON, "project.isConsoleApplication": false, "project.depAware": true },
      noProject: true,
    },
  ],
  probe: [
    {
      out: "probe_shell.exe",
      arch: "win32",
      settings: {
        ...COMMON,
        "project.isConsoleApplication": false,
        "project.depAware": true,
        "project.largeAddressAware": false,
      },
      shipped: "twinBASIC.exe",
    },
    stub("twinBASIC_win32", "win32", true, false),
    stub("twinBASIC_win32_LAA", "win32", true, true),
    stub("twinBASIC_win32_noDEP", "win32", false, false),
    stub("twinBASIC_win32_noDEP_LAA", "win32", false, true),
    stub("twinBASIC_win64", "win64", true, false),
    stub("twinBASIC_win64_noDEP", "win64", false, false),
  ],
};
const DEFAULT_TARGETS = ["launcher", "probe"];

// What a variant must share with the file it stands in for. The shell's
// stand-in, twinBASIC.exe, is an MSVC build, so the linker's own fields (the
// subsystem version among them) are not compared.
const BITS = ["LARGE_ADDRESS_AWARE", "NX_COMPAT", "DYNAMIC_BASE", "HIGH_ENTROPY_VA", "TERMINAL_SERVER_AWARE"];
function flagsOf(file) {
  const v = peFields(file);
  const words = `${v.characteristics} ${v.dllCharacteristics}`.split(" ");
  return { machine: v.machine, subsystem: v.subsystem, ...Object.fromEntries(BITS.map((b) => [b, words.includes(b)])) };
}

const USAGE =
  "usage (building tblaunch: --tblaunch, else out/launcher/tblaunch.exe, else bootstrap/tblaunch.exe): node build.mjs [launcher] [probe] [--tblaunch <exe>] [--jobs N] [--ide <twinBASIC.exe> | --beta <n>] [--out <dir>] [--src <dir>] [--tbbuild [--port N]]\n       node build.mjs --check-install   (what an install, a build of launcher with no --out, would decide; writes nothing)";
let opts;
try {
  opts = parseArgs({
    allowPositionals: true,
    options: {
      jobs: { type: "string", default: "4" },
      out: { type: "string" },
      src: { type: "string" },
      "check-install": { type: "boolean", default: false },
      port: { type: "string" },
      ide: { type: "string" },
      beta: { type: "string" },
      tblaunch: { type: "string" },
      tbbuild: { type: "boolean", default: false },
      help: { type: "boolean", short: "h" },
    },
  });
} catch (e) {
  console.error(e.message);
  process.exit(2);
}
if (opts.values.help) {
  console.log(USAGE);
  process.exit(0);
}
// --jobs not a whole number made no lane, built nothing and still said every target built, exit 0 (a job file's
// --jobs "@n", 2026-12-08)
if (!/^[1-9]\d*$/.test(opts.values.jobs)) {
  console.error(`--jobs needs a whole number of 1 or more, not ${JSON.stringify(opts.values.jobs)}\n${USAGE}`);
  process.exit(2);
}
const outRoot = path.resolve(opts.values.out ?? path.join(here, "out"));
const srcRoot = path.resolve(opts.values.src ?? path.join(here, "src"));
const names = opts.positionals.length ? opts.positionals : DEFAULT_TARGETS;
// The files each target includes (its tBLaunch.json), read before anything starts: a bad file is exit 2.
const includes = {};
for (const n of names) {
  if (!TARGETS[n]) {
    console.error(`unknown target: ${n} (targets: ${Object.keys(TARGETS).join(", ")})`);
    process.exit(2);
  }
  try {
    includes[n] = readIncludes(path.join(srcRoot, n));
    // the IDE automation library a target includes is the version it is written against (tools/ia-library.mjs)
    checkIaLibrary(includes[n], path.join(srcRoot, n));
  } catch (e) {
    console.error(`build.mjs: ${e.message}`);
    process.exit(2);
  }
}
// The docs repository's modules are loaded only after the install check, which needs none of them.
const installDir = path.join(here, "out", "launcher");
// An install: the launcher target into out/launcher/ (no --out). It is checked before anything else is done.
const isInstall = names.includes("launcher") && opts.values.out === undefined;
let installState = null;
if (opts.values["check-install"] || isInstall) {
  if (isInstall && opts.values.src !== undefined) {
    console.error("build.mjs: an install builds from this checkout's src/ only: give --out with --src");
    process.exit(2);
  }
  let r;
  try {
    r = checkInstall(here, installDir);
  } catch (e) {
    console.error(`build.mjs: the install check cannot run: ${e.message}`);
    process.exit(3);
  }
  for (const line of r.lines) console.log(line);
  if (opts.values["check-install"]) process.exit(r.ok ? 0 : 3);
  if (!r.ok) {
    console.error(`build.mjs: install refused: ${r.refusals.join(" ")}`);
    process.exit(3);
  }
  installState = r.state;
}
const { findIde, listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const { stageProject } = await docsImport("scripts/lib/tb-project.mjs");
// --beta <n>: the Desktop's install of that BETA, not the newest (which may be one tblaunch is not checked against yet)
if (opts.values.beta !== undefined && opts.values.ide !== undefined) {
  console.error("build.mjs: --ide and --beta name the install twice: give one");
  process.exit(2);
}
const ide = opts.values.beta === undefined ? findIde(opts.values.ide) : listIdes().find((i) => String(i.build) === opts.values.beta)?.exe;
if (!ide && opts.values.beta !== undefined) {
  console.error(`build.mjs: no install of BETA ${opts.values.beta} on the Desktop`);
  process.exit(2);
}
if (!ide || !existsSync(ide)) {
  console.error("no twinBASIC install: give --ide or set TB_IDE");
  process.exit(2);
}
const install = path.dirname(ide);
const useTbbuild = opts.values.tbbuild;

// phase2/lib.mjs reads LR_PREFIX when it is loaded.
process.env.LR_PREFIX ??= "lr-build";
const PFX = process.env.LR_PREFIX;
let lib = null;
if (!useTbbuild) {
  const own = path.join(here, "out", "launcher", "tblaunch.exe");
  const boot = path.join(here, "bootstrap", "tblaunch.exe");
  const exe = path.resolve(opts.values.tblaunch ?? (existsSync(own) ? own : boot));
  if (!existsSync(exe)) {
    console.error(`no tblaunch to build with: ${exe} does not exist. Give --tblaunch <exe>, or put a built tblaunch.exe in out/launcher/ or bootstrap/.`);
    process.exit(2);
  }
  lib = await import("./phase2/lib.mjs");
  lib.useTblaunch(exe);
  console.log(`tblaunch: ${exe}`);
}

const jobs = names.flatMap((target) => TARGETS[target].map((v) => ({ target, ...v })));
const lanesN = Math.max(1, Math.min(Number(opts.values.jobs), jobs.length));
// A tbbuild lane is its --port, or null for tbbuild's own lease from the broker (tb-ports.mjs is retired).
const ports = useTbbuild ? Array.from({ length: lanesN }, (_, i) => (opts.values.port ? Number(opts.values.port) + i : null)) : null;
const work = mkdtempSync(path.join(tmpdir(), "tblaunch-build-"));
// An install's packed projects, { name, project }, put into out/launcher/ by writeInstall().
const installing = [];

// Writes an install into out/launcher/ from the builds of the launcher target: only when every variant built,
// and only when the sources are still the ones the check read; the exes and the projects are copied (tblaunch's
// twice, the second under its version's name), then installed.json is written. Returns the number of failures to
// add (0 or 1); a build that failed is counted already.
async function writeInstall(built) {
  if (failed || built.length !== TARGETS.launcher.length) {
    console.log("install: not written, a build failed: out/launcher/ is as it was");
    return failed ? 0 : 1;
  }
  const now = readState(here);
  if (!sameSources(installState, now)) {
    console.log("install: not written: the sources or the commit changed during the build (run it again): out/launcher/ is as it was");
    return 1;
  }
  const files = {};
  const copies = [];
  for (const { name, project } of installing) {
    copies.push([project, `${name}.twinproj`]);
    // the project again under its version's name (tblaunch-9.1.twinproj), to hand on as it is
    if (name === "tblaunch") copies.push([project, `tblaunch-${now.version}.twinproj`]);
  }
  for (const r of built) copies.push([r.staged, path.basename(r.dest)]);
  mkdirSync(installDir, { recursive: true });
  for (const [from, to] of copies) {
    const dest = path.join(installDir, to);
    try {
      copyFileSync(from, dest);
    } catch (e) {
      console.log(`install: ${to}: not written (${e.code ?? e.message}); installed.json not written, out/launcher/ is incomplete`);
      return 1;
    }
    files[to] = dest;
  }
  const record = writeInstalled(installDir, now, files, path.basename(install));
  const hashes = Object.entries(record.files)
    .map(([n, h]) => `${n} ${h.slice(0, 8)}`)
    .join(", ");
  console.log(`install: tblaunch ${record.version} (contract ${record.contract}) from tbLauncher ${record.commit.slice(0, 8)} in out/launcher/: ${hashes}; installed.json written`);
  return 0;
}
const laneId = process.pid;

// A kept copy that cannot be replaced (the IDE holding it, say) stays as it
// was, and the build goes on.
function keep(project, kept) {
  try {
    copyFileSync(project, kept);
  } catch (e) {
    console.log(`${path.basename(kept)}: not replaced (${e.code ?? e.message})`);
  }
}

function run(cmd, args, cwd) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, windowsHide: true });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => {
      stdout += d;
    });
    p.stderr.on("data", (d) => {
      stderr += d;
    });
    p.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

// The staged project, packed; the built file is put in `staged`, and a failure is { ok: false, line }.
async function build(job, lane) {
  const name = path.basename(job.out, ".exe");
  const stage = path.join(work, name);
  const project = path.join(work, `${name}.twinproj`);
  stageProject({
    src: path.join(srcRoot, job.target),
    stage,
    project,
    settings: job.settings,
    prepare: (dir) => {
      applyIncludes(dir, includes[job.target]);
      // the packed bytes a function of the commit, whatever line endings the working tree has (tools/stage-eol.mjs)
      crlfTree(dir);
    },
  });
  const dir = path.join(outRoot, job.target);
  mkdirSync(dir, { recursive: true });
  // An install's projects go into out/launcher/ with its exes, at the end, and only when the install is written.
  if (job.noProject) {
    // nothing to keep
  } else if (isInstall && job.target === "launcher") installing.push({ name, project });
  else keep(project, path.join(dir, `${name}.twinproj`));
  const outDir = path.join(work, "built", name);
  mkdirSync(outDir, { recursive: true });
  const t0 = Date.now();
  let built = null;
  let secs;
  if (useTbbuild) {
    const args = [path.join(docs, "scripts", "tbbuild.mjs"), project, "--build", "--json"];
    if (lane != null) args.push("--port", String(lane));
    args.push("--arch", job.arch, "--ide", ide);
    const r = await run(process.execPath, args, docs);
    secs = ((Date.now() - t0) / 1000).toFixed(1);
    let report = null;
    try {
      report = JSON.parse(r.stdout);
    } catch {
      /* not JSON: a refusal or a crash, reported below */
    }
    if (r.code !== 0 || !report?.built) {
      const rows = report?.diagnostics?.join("\n") ?? r.stdout.trim();
      return { ok: false, line: `${job.out}: tbbuild exit ${r.code} after ${secs} s\n${rows}\n${r.stderr.trim()}`.trim() };
    }
    built = report.built;
  } else {
    // --no-cache-server: no target uses LLVM, but tblaunch's own sources mention CompilerOptions and llvm on one
    // line, so its scan would start a cache server from the lane's copy, which then holds the folder for ~15 s.
    const args = ["build", project, "--arch", job.arch, "--out", outDir, "--no-register", "--no-cache-server", "--json", "--ide", lane.exe];
    const r = await lib.runTblaunch(args, { tag: name, env: lane.env });
    secs = ((Date.now() - t0) / 1000).toFixed(1);
    let report = null;
    try {
      report = JSON.parse(r.stdout);
    } catch {
      /* not JSON: a refusal or a crash, reported below */
    }
    built = report?.built ?? report?.runs?.[0]?.built ?? null;
    if (r.code !== 0 || !built) {
      // A compile that failed has its diagnostics in runs[].rows; a report without any, or no report at all (a crash,
      // a refusal), is shown as it came.
      let rows = (report?.runs ?? []).flatMap((x) => x.rows ?? []);
      if (rows.some((x) => x.startsWith("{ERROR}"))) rows = rows.filter((x) => x.startsWith("{ERROR}"));
      let why;
      if (rows.length) {
        why = rows.slice(0, 20).join("\n") + (rows.length > 20 ? `\n... ${rows.length - 20} more` : "");
      } else if (report) {
        why = JSON.stringify(report).slice(0, 1500);
      } else {
        why = `no JSON report: ${r.stdout.trim().slice(0, 1500)}`;
      }
      const dialogs = r.dialogs?.length ? `\n${r.dialogs.length} dialog(s) closed: ${JSON.stringify(r.dialogs).slice(0, 500)}` : "";
      return { ok: false, line: `${job.out}: tblaunch exit ${r.code} after ${secs} s\n${why}${dialogs}\n${r.stderr.trim().slice(0, 1500)}`.trim() };
    }
  }
  const staged = path.join(outDir, job.out);
  if (path.resolve(built) !== staged) copyFileSync(built, staged);
  if (job.patch) setDllCharacteristics(staged, job.patch);
  if (!job.shipped) return { ok: true, staged, dest: path.join(dir, job.out), line: `${job.out}: built in ${secs} s` };
  const ours = flagsOf(staged);
  const theirs = flagsOf(path.join(install, job.shipped));
  const diff = Object.keys(ours).filter((k) => ours[k] !== theirs[k]);
  if (!diff.length) return { ok: true, staged, dest: path.join(dir, job.out), line: `${job.out}: built in ${secs} s, flags match ${job.shipped}` };
  const said = diff.map((k) => `${k} ${ours[k]} (shipped ${theirs[k]})`).join(", ");
  return { ok: false, line: `${job.out}: built in ${secs} s, flags differ from ${job.shipped}: ${said}` };
}

console.log(`install: ${install}`);
const t00 = Date.now();
let lanes = [];
let next = 0;
let failed = 0;
const done = [];
// Whatever goes wrong below (a lane that cannot be made, a build that throws), the folders are removed and the
// outcome is exit 1 with a line saying what happened; nothing is left to an unhandled exception.
try {
  if (useTbbuild) {
    lanes = ports;
  } else {
    lanes = lib.makeLanes(ide, `${PFX}-build`, laneId, lanesN);
    console.log(`${lanes.length} lane(s) ready after ${((Date.now() - t00) / 1000).toFixed(1)} s`);
  }
  await Promise.all(
    lanes.map(async (lane) => {
      while (next < jobs.length) {
        const job = jobs[next++];
        let r;
        try {
          r = await build(job, lane);
        } catch (e) {
          // The harness's message may carry PowerShell's CLIXML after the first line; only that line is shown.
          const msg = String(e?.message ?? e).replace(/#< CLIXML\s*/, "").split(/<Objs /)[0].trim();
          r = { ok: false, line: `${job.out}: ${msg}` };
        }
        if (!r.ok) failed++;
        else done.push({ ...r, target: job.target });
        console.log(r.line);
      }
    }),
  );
  // Only now are the built files put where they go: the tblaunch.exe that did the building may be one of them.
  // An install's are written whole or not at all, by writeInstall().
  const installed = (r) => isInstall && r.target === "launcher";
  for (const r of done.filter((x) => !installed(x))) {
    try {
      copyFileSync(r.staged, r.dest);
    } catch (e) {
      failed++;
      console.log(`${path.basename(r.dest)}: not written (${e.code ?? e.message})`);
    }
  }
  if (isInstall) failed += await writeInstall(done.filter(installed));
} catch (e) {
  failed = Math.max(failed, 1);
  console.log(`build.mjs: stopped: ${e.message}`);
}
// A folder a lingering process still holds is retried for about 20 s (Node backs off linearly), then left with
// a note: the build's outcome is already decided.
function removeFolder(f) {
  try {
    rmSync(f, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  } catch (e) {
    console.log(`${f}: not removed (${e.code ?? e.message})`);
  }
}
if (!useTbbuild) {
  for (const f of lib.laneFolders(`${PFX}-build`, laneId, lanesN)) removeFolder(f);
}
removeFolder(work);
console.log(`${failed ? `${failed} of ${jobs.length} failed` : `${jobs.length} built`}, ${((Date.now() - t00) / 1000).toFixed(1)} s`);
process.exit(failed ? 1 : 0);
