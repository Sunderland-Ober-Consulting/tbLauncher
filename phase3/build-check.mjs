// `tblaunch build` against the docs repo's `tbbuild --build --json` (the oracle), pair by pair:
//   Sample 1 (HelloWorld) on win32 and win64, Sample 7 (a package), Sample 23 (no Sub Main: the build fails,
//   exit 5), and projects/diag-load (compile errors: exit 1, nothing built). Samples come from a copy of
//   <install>\projects; every project is used from a copy of its own on each side.
//
//   node phase3/build-check.mjs [--ide <twinBASIC.exe>] [--only <regex>] [--runs 5] [--no-timing] [--tblaunch <exe>] [--out <json>]
//
// Compared per pair: the exit code (process and JSON); counts and rows; the built file's base name and that it
// exists; pe-flags.mjs of an exe or DLL (equal on both sides); for exit 5 the message with paths masked; the
// build log's lines with paths and times masked (every line that differs is printed); the project file's sha1
// before and after, on both sides; for exit 1 that neither side attempted a build. Also checked on tblaunch's
// side: the build went where --out says, the compiler's build-complete push came, nothing was left running.
// Then a pair with no --out (the build goes where the project's settings say), and the timing: tblaunch build,
// launch to built, median of --runs (5) runs of Sample 1 on win32.
//
// Rules kept (the task's): TB_IDE pins a checked BETA; tblaunch.exe starts only through lib.mjs's runTblaunch
// (private desktop, a job), on a private copy of the install; tbbuild starts the IDE itself, on its own
// private copy per lane, on ports 9980-9981 (two lanes at most); processes are ended by pid; nothing polls; the
// licence key is never read here. tbbuild stages its project and its output in %TEMP%\tbbuild\<port>\ and
// empties that folder at its next start, so what it built is copied out as each run ends; the two folders this
// script makes there (and %TEMP%\tbbuild-tmp-<port>) are removed at the end if they were not there before.
//
// Exit 0 every pair agrees, 1 one differs, 2 the harness failed.

import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { CHECKED_BETAS, DOCS, LR, TBLAUNCH, cpuTimes, installExe, killPids, loadBetween, makeCopy, median, processesUnder, runTblaunch, useTblaunch } from "../phase2/lib.mjs";

const { values } = parseArgs({
  options: {
    ide: { type: "string" },
    tblaunch: { type: "string" },
    only: { type: "string" },
    runs: { type: "string", default: "5" },
    "no-timing": { type: "boolean", default: false },
    out: { type: "string" },
    "keep-copy": { type: "boolean", default: false },
  },
});
const ide = installExe(values.ide);
const beta = /twinBASIC_IDE_BETA_(\w+)/i.exec(ide)?.[1] ?? "?";
console.log(`twinBASIC IDE: BETA ${beta} (${ide})`);
if (!CHECKED_BETAS.includes(beta) && !values.ide && !process.env.TB_BETA) {
  console.error(`refusing: TB_IDE does not name a checked BETA (${CHECKED_BETAS.join(", ")})`);
  process.exit(2);
}
if (values.tblaunch) useTblaunch(values.tblaunch);
const installRoot = path.dirname(ide);
const tbbuildJs = path.join(DOCS, "scripts", "tbbuild.mjs");
const peFlags = path.join(LR, "pe-flags.mjs");
const PORTS = [9980, 9981];

// -- what this run makes, and its removal whatever happens
const tag = `lr-p3b-${process.pid}`;
const work = path.join(os.tmpdir(), tag);
const copyNames = [`${tag}-tl`, `${tag}-bb0`, `${tag}-bb1`];
const tbbuildDirs = PORTS.flatMap((p) => [path.join(os.tmpdir(), "tbbuild", String(p)), path.join(os.tmpdir(), `tbbuild-tmp-${p}`)]);
const preExisting = new Set(tbbuildDirs.filter((d) => existsSync(d)));
const dropAll = () => {
  if (values["keep-copy"]) return;
  for (const d of [work, ...copyNames.map((n) => path.join(os.tmpdir(), n)), ...tbbuildDirs.filter((d) => !preExisting.has(d))]) {
    try {
      rmSync(d, { recursive: true, force: true });
    } catch (e) {
      console.error(`could not remove ${d}: ${e.message}`);
    }
  }
};
process.on("exit", dropAll);

const sha1 = (f) => createHash("sha1").update(readFileSync(f)).digest("hex");
const projectIn = (dir) => {
  const f = readdirSync(dir).find((n) => /\.twinproj$/i.test(n));
  if (!f) throw new Error(`no .twinproj in ${dir}`);
  return path.join(dir, f);
};
const sampleDir = (re) => {
  const n = readdirSync(path.join(installRoot, "projects")).find((x) => re.test(x));
  if (!n) throw new Error(`the install has no sample matching ${re}`);
  return path.join(installRoot, "projects", n);
};
/** A copy of a project folder for one side; returns the project file inside it. */
const copyProject = (src, side, id) => {
  const dest = path.join(work, side, id);
  cpSync(src, dest, { recursive: true });
  return projectIn(dest);
};

const PAIRS = [
  { id: "s1-win32", label: "Sample 1 HelloWorld win32", src: sampleDir(/^Sample 1\.\s/), arch: "win32" },
  { id: "s1-win64", label: "Sample 1 HelloWorld win64", src: sampleDir(/^Sample 1\.\s/), arch: "win64" },
  { id: "s7-win32", label: "Sample 7 Package win32", src: sampleDir(/^Sample 7\.\s/), arch: "win32" },
  { id: "s23-win32", label: "Sample 23 (no Sub Main) win32", src: sampleDir(/^Sample 23\.\s/), arch: "win32" },
  { id: "diag-load-win32", label: "diag-load (errors) win32", src: path.join(LR, "projects", "diag-load"), arch: "win32" },
].filter((p) => !values.only || new RegExp(values.only, "i").test(p.id));
for (const p of PAIRS) {
  p.tlFile = copyProject(p.src, "tl", p.id);
  p.bbFile = copyProject(p.src, "bb", p.id);
  p.sha = { tl: sha1(p.tlFile), bb: sha1(p.bbFile) };
}

// -- one private install copy for tblaunch, one per tbbuild lane
const tlExe = makeCopy(ide, copyNames[0]);
const lanes = PORTS.map((port, i) => ({ port, exe: makeCopy(ide, copyNames[1 + i]) }));
const roots = [tlExe, ...lanes.map((l) => l.exe)].map((e) => path.dirname(e));

function runTbbuild(file, arch, lane) {
  return new Promise((resolve) => {
    const args = [tbbuildJs, file, "--build", "--json", "--port", String(lane.port), "--arch", arch, "--timeout", "60", "--ide", lane.exe];
    const p = spawn(process.execPath, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env } });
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
      let json = null;
      try {
        json = JSON.parse(out);
      } catch {}
      resolve({ code, json, stderr: err.trim(), ms: performance.now() - t0 });
    });
  });
}

// -- the oracle: tbbuild --build --json, two lanes
console.log(`tbbuild --build on ${PAIRS.length} pairs, ${lanes.length} lanes (ports ${PORTS.join(", ")})`);
const bb = new Map();
const queue = [...PAIRS];
await Promise.all(
  lanes.map(async (lane) => {
    for (let pair = queue.shift(); pair; pair = queue.shift()) {
      const r = await runTbbuild(pair.bbFile, pair.arch, lane);
      const built = r.json?.built;
      if (built && existsSync(built)) {
        r.kept = path.join(work, "bb-built", pair.id, path.basename(built));
        mkdirSync(path.dirname(r.kept), { recursive: true });
        copyFileSync(built, r.kept);
      }
      bb.set(pair.id, r);
      console.log(`  tbbuild ${pair.id}: exit ${r.code}, ${(r.ms / 1000).toFixed(1)} s${r.stderr ? `, stderr: ${r.stderr.slice(0, 160)}` : ""}`);
    }
  }),
);

// -- masks: paths and times differ between the sides by construction
const maskPaths = (s) => s.replace(/'[A-Za-z]:\\[^']*'/g, "'<path>'").replace(/[A-Za-z]:\\[^\s'"<>|]*/g, "<path>");
const maskLine = (l) => maskPaths(l).replace(/\b\d+(\.\d+)?\s*(ms|s)\b/gi, "<t>").replace(/\b\d{1,2}:\d{2}:\d{2}(\.\d+)?\b/g, "<time>");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const peText = (f) => execFileSync(process.execPath, [peFlags, f], { encoding: "utf8" }).split(f).join("<file>");
const isPe = (f) => /\.(exe|dll|ocx)$/i.test(f);
const parseRun = (stdout) => {
  try {
    return JSON.parse(stdout).runs[0];
  } catch {
    return null;
  }
};

// -- tblaunch, one at a time (--out makes its own folder, but not the parent of it)
mkdirSync(path.join(work, "tl-out"), { recursive: true });
const results = [];
let bad = 0;
for (const pair of PAIRS) {
  const o = bb.get(pair.id);
  const outDir = path.join(work, "tl-out", pair.id);
  const t0 = performance.now();
  const tb = await runTblaunch(["build", pair.tlFile, "--arch", pair.arch, "--out", outDir, "--json", "--ide", tlExe], { tag: "b" }); // no --timeout (2026-10-18): tblaunch's own limits apply
  const wall = performance.now() - t0;
  const tj = parseRun(tb.stdout);
  const problems = [];
  const info = [];
  const r = { id: pair.id, label: pair.label, wall, tbbuildExit: o?.code, tblaunchExit: tb.code };
  if (!o?.json && o?.code !== undefined && ![0, 1, 5].includes(o.code)) problems.push(`tbbuild gave no JSON (exit ${o.code}; stderr ${o.stderr.slice(0, 200)})`);
  if (!tj) problems.push(`tblaunch gave no JSON (exit ${tb.code}; stderr ${tb.stderr.slice(0, 300)})`);
  if (o && tj) {
    if (tb.code !== o.code) problems.push(`process exit ${tb.code} vs tbbuild ${o.code}`);
    if (tj.exit !== o.code) problems.push(`json exit ${tj.exit} vs tbbuild ${o.code}`);
    const oj = o.json;
    if (oj) {
      if (!same(tj.counts, [oj.errors, oj.warnings, oj.hints, oj.infos])) problems.push(`counts ${JSON.stringify(tj.counts)} vs tbbuild ${JSON.stringify([oj.errors, oj.warnings, oj.hints, oj.infos])}`);
      if (!same(tj.rows, oj.diagnostics)) problems.push(`rows differ: ${JSON.stringify(tj.rows)} vs tbbuild ${JSON.stringify(oj.diagnostics)}`);
      // built: base name, existence, PE header fields
      const tlBuilt = tj.built;
      const bbBuilt = oj.built;
      if (!!tlBuilt !== !!bbBuilt) problems.push(`built ${JSON.stringify(tlBuilt)} vs tbbuild ${JSON.stringify(bbBuilt)}`);
      if (tlBuilt && bbBuilt) {
        if (path.basename(tlBuilt) !== path.basename(bbBuilt)) problems.push(`built base name ${path.basename(tlBuilt)} vs tbbuild ${path.basename(bbBuilt)}`);
        if (!existsSync(tlBuilt)) problems.push(`tblaunch's built file does not exist: ${tlBuilt}`);
        if (!o.kept) problems.push(`tbbuild's built file did not exist when its run ended: ${bbBuilt}`);
        if (!path.resolve(tlBuilt).toLowerCase().startsWith(`${path.resolve(outDir).toLowerCase()}${path.sep}`)) problems.push(`tblaunch built outside --out: ${tlBuilt}`);
        if (!String(tj.buildPath ?? "").toLowerCase().startsWith(outDir.toLowerCase())) problems.push(`the compiler's build path after request 24 is ${tj.buildPath}, not under --out`);
        if (existsSync(tlBuilt) && o.kept) {
          const sa = statSync(tlBuilt).size;
          const sb = statSync(o.kept).size;
          info.push(`size ${sa} vs ${sb}${sa === sb ? "" : " (differs)"}, sha1 ${sha1(tlBuilt) === sha1(o.kept) ? "equal" : "differs"}`);
          if (/\.twinpack$/i.test(tlBuilt)) {
            // a package is a container: unpack both and list what differs (information, not a verdict)
            try {
              const { unpackProject } = await import(`file:///${path.join(DOCS, "scripts", "lib", "tb-project.mjs").replace(/\\/g, "/")}`);
              const tree = (file, side) => {
                const dir = path.join(work, "unpacked", `${pair.id}-${side}`);
                unpackProject(file, dir);
                const m = new Map();
                for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
                  if (!e.isFile()) continue;
                  const p = path.join(e.parentPath ?? e.path, e.name);
                  m.set(path.relative(dir, p), { size: statSync(p).size, sha1: sha1(p) });
                }
                return m;
              };
              const ta = tree(tlBuilt, "tl");
              const tbb = tree(o.kept, "bb");
              const lines = [];
              for (const k of new Set([...ta.keys(), ...tbb.keys()])) {
                const x = ta.get(k);
                const y = tbb.get(k);
                if (!x) lines.push(`only in tbbuild's: ${k} (${y.size} bytes)`);
                else if (!y) lines.push(`only in tblaunch's: ${k} (${x.size} bytes)`);
                else if (x.sha1 !== y.sha1) lines.push(`differs: ${k} (${x.size} vs ${y.size} bytes)`);
              }
              info.push(`twinpack contents: ${ta.size} vs ${tbb.size} files, ${lines.length} difference(s)`, ...lines.slice(0, 15).map((l) => `  ${l}`));
            } catch (e) {
              info.push(`twinpack contents not compared: ${e.message}`);
            }
          }
          if (isPe(tlBuilt)) {
            const pa = peText(tlBuilt);
            const pb = peText(o.kept);
            if (pa !== pb) problems.push(`pe-flags differ:\n--- tblaunch\n${pa}\n--- tbbuild\n${pb}`);
            else info.push("pe-flags equal");
          }
        }
      }
      // the log
      const drop = (ls) => ls.filter((l) => l.length > 0);
      const a = drop(tj.buildLog ?? []).map(maskLine);
      const b = drop(oj.buildLog ?? []).map(maskLine);
      const diffs = [];
      for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) diffs.push(`    [${i}] tblaunch ${JSON.stringify(a[i])}\n         tbbuild  ${JSON.stringify(b[i])}`);
      r.logLines = { tblaunch: (tj.buildLog ?? []).length, tbbuild: (oj.buildLog ?? []).length, withoutEmpty: [a.length, b.length], differing: diffs.length };
      if (diffs.length) problems.push(`build log: ${diffs.length} line(s) differ after masking paths and times (${a.length} vs ${b.length} lines without empties; raw ${(tj.buildLog ?? []).length} vs ${(oj.buildLog ?? []).length}):\n${diffs.join("\n")}`);
      else info.push(`build log: ${a.length} lines equal after masking (raw ${(tj.buildLog ?? []).length} vs ${(oj.buildLog ?? []).length})`);
      if (o.code === 1 && (tj.buildAttempted || tj.built || (tj.buildLog ?? []).length || oj.built || (oj.buildLog ?? []).length)) problems.push("a build was attempted for a project with errors");
      if (o.code === 1) info.push(`no build attempted on either side (tblaunch buildAttempted=${tj.buildAttempted})`);
    }
    if (o.code === 5) {
      const ma = maskLine(tj.message ?? "");
      // tbbuild may print `note:` lines first (tb-registry.mjs on a shared association); they are not the message
      const mb = maskLine(o.stderr.split(/\r?\n/).find((l) => !l.startsWith("note:")) ?? "");
      // tblaunch's message is the compiler's lines before `[BUILD] failed`, joined with " | "; tbbuild's is one line
      if (!(ma === mb || mb === "[BUILD] failed" || ma.split(" | ").includes(mb))) problems.push(`exit 5 message ${JSON.stringify(ma)} vs tbbuild ${JSON.stringify(mb)}`);
      else info.push(`exit 5 message equal: ${JSON.stringify(ma)}`);
    }
    if (o.code === 0 && !tj.buildPush) problems.push("no root push 236 (build complete) was seen");
    r.reply = tj.buildReply;
    r.buildMs = tj.buildMs;
    r.notes = tj.notes;
  }
  // the project file must not have changed on either side
  const after = { tl: sha1(pair.tlFile), bb: sha1(pair.bbFile) };
  if (after.tl !== pair.sha.tl) problems.push("tblaunch changed the project file");
  if (after.bb !== pair.sha.bb) problems.push("tbbuild changed the project file");
  else info.push("project file sha1 unchanged on both sides");
  if (tj?.leftover?.length) problems.push(`leftover ${JSON.stringify(tj.leftover)}`);
  if (tb.dialogs?.length) problems.push(`dialogs ${JSON.stringify(tb.dialogs)}`);
  if (tj?.notes?.length) info.push(`tblaunch notes ${JSON.stringify(tj.notes)}`);
  r.ok = !problems.length;
  if (!r.ok) bad++;
  results.push(r);
  console.log(`${r.ok ? "same  " : "DIFFER"} ${pair.label.padEnd(34)} exit ${tb.code} vs ${o?.code}, wall ${wall.toFixed(0)} ms, tblaunch launch->built ${tj?.buildMs?.launchToDone ?? "-"} ms; reply ${JSON.stringify(tj?.buildReply)}; push236 ${tj?.buildPush}; doBuild to done ${tj?.buildMs?.doBuildToDone} ms; log ${JSON.stringify((tj?.buildLog ?? []).map(maskLine))}`);
  for (const i of info) console.log(`         ${i}`);
  for (const p of problems) console.log(`         PROBLEM ${p}`);
}

// -- a build with no --out: where the project's settings say (Sample 1, win32, a copy of its own)
if (!values.only || /s1-win32/.test(values.only)) {
  const file = copyProject(PAIRS.find((p) => p.id === "s1-win32")?.src ?? sampleDir(/^Sample 1\.\s/), "tl-default", "s1-win32");
  const before = sha1(file);
  const tb = await runTblaunch(["build", file, "--json", "--ide", tlExe], { tag: "b" }); // no --timeout (2026-10-18): tblaunch's own limits apply
  const tj = parseRun(tb.stdout);
  const problems = [];
  if (tb.code !== 0 || !tj) problems.push(`exit ${tb.code}, stderr ${tb.stderr.slice(0, 200)}`);
  else {
    if (!tj.built || !existsSync(tj.built)) problems.push(`built ${tj.built} does not exist`);
    if (tj.built !== tj.buildPath) problems.push(`built ${tj.built} is not the build path the compiler reported (${tj.buildPath})`);
    if (!tj.built?.toLowerCase().startsWith(path.dirname(file).toLowerCase())) problems.push(`built outside the project's folder: ${tj.built}`);
  }
  if (sha1(file) !== before) problems.push("the project file changed");
  console.log(`${problems.length ? "DIFFER" : "ok    "} default placement (no --out): built ${tj?.built}, buildPath ${tj?.buildPath}`);
  for (const p of problems) console.log(`         PROBLEM ${p}`);
  if (problems.length) bad++;
  results.push({ id: "default-placement", ok: !problems.length, built: tj?.built, buildPath: tj?.buildPath });
}

// -- the timing: tblaunch build, launch to built, Sample 1 on win32, one at a time
let timing = null;
if (!values["no-timing"]) {
  const n = Number(values.runs);
  const file = copyProject(sampleDir(/^Sample 1\.\s/), "tl-timing", "s1");
  const launchToBuilt = [];
  const walls = [];
  const doBuild = [];
  const c0 = cpuTimes();
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    const tb = await runTblaunch(["build", file, "--out", path.join(work, "tl-out", `timing-${i}`), "--json", "--ide", tlExe], { tag: "b" }); // no --timeout (2026-10-18): tblaunch's own limits apply
    walls.push(performance.now() - t0);
    const tj = parseRun(tb.stdout);
    if (tb.code !== 0 || !tj?.buildMs?.launchToDone) {
      console.log(`timing run ${i}: exit ${tb.code}, no timing (stderr ${tb.stderr.slice(0, 160)})`);
      bad++;
      continue;
    }
    launchToBuilt.push(tj.buildMs.launchToDone);
    doBuild.push(tj.buildMs.doBuildToDone);
    const at = (name) => tj.marks?.find((m) => m.name === name)?.ms;
    const launchAt = at("launch");
    console.log(`  run ${i}: launch to the licence result ${(at("licence result") - launchAt).toFixed(0)} ms, to compile done ${(at("compile done") - launchAt).toFixed(0)} ms, to built ${tj.buildMs.launchToDone} ms; doBuild to built ${tj.buildMs.doBuildToDone} ms`);
  }
  const load = loadBetween(c0, cpuTimes());
  timing = { runs: n, launchToBuilt, doBuildToDone: doBuild, walls: walls.map(Math.round), medianLaunchToBuilt: launchToBuilt.length ? median(launchToBuilt) : null, medianDoBuild: doBuild.length ? median(doBuild) : null, medianWall: median(walls), loadPercent: Math.round(load) };
  console.log(`timing, Sample 1 win32, ${n} runs: launch to built ${JSON.stringify(launchToBuilt)} ms, median ${timing.medianLaunchToBuilt} ms; doBuild to built median ${timing.medianDoBuild} ms; whole process median ${timing.medianWall.toFixed(0)} ms; machine load ${timing.loadPercent}%`);
}

// -- nothing may be left running from any copy
const left = (await Promise.all(roots.map((r) => processesUnder(r)))).flat();
if (left.length) {
  console.log(`LEFT RUNNING under the copies, ended by pid: ${left.map((p) => `${p.pid} ${p.name}`).join(", ")}`);
  await killPids(left.map((p) => p.pid));
  bad++;
} else console.log("nothing left running under the copies");

const ok = results.filter((r) => r.ok);
console.log(`\n${ok.length} of ${results.length} pairs agree; tblaunch: ${path.relative(LR, TBLAUNCH)}`);
if (values.out) writeFileSync(values.out, JSON.stringify({ beta, results, timing }, null, 1));
dropAll();
process.exit(bad ? 1 : 0);
