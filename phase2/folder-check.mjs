// `tblaunch` with an exported project folder in place of a packed .twinproj (src/launcher/Sources/Pack.twin,
// Container.Resolve, Session's root request 2). One section per claim; --only takes a comma list of them:
//
//   pack      `tblaunch pack` equals impexp's importProject, byte for byte: the install's 32 samples and 16
//             packages (exported with exportProject), diag-load and diag-load-laa, the docs repo's
//             bugs/*/src and bugs/filed/*/src (read in place), and the edge trees built here
//   refuse    a folder with no Settings, a path that does not exist, a drive root, pack onto a file: exit 2
//   settings  `settings` and `spawn` of a folder against those of its packed file
//   import    compile --import / --overwrite on three trees (one of them a bugs tree)
//   compile   compile of a folder against compile of its packed file at the virtual path: 32 samples and the
//             bugs trees on win32, 8 trees on win64; everything but timing must agree
//   decoy     the compiler neither reads nor writes the virtual path or the folder; the build path
//   timing    pack time of the VB package; launch to diagnostics of a folder against a file, 32 samples, win32
//   build        (Phase 3 step 1c, part B) `tblaunch build <tree> --out D1` against `tblaunch build <its packed file> --out D2`: the install's 32 samples
//                on win32, Samples 1, 1a and 15 on win64, and Sample 1 without its empty standard folders (as a git checkout has it). Same exit
//                code, same --json (paths under --out masked), same built files as phase3/corpus-build-mode.mjs compares a pair (a package's Settings
//                too, project.buildPath masked); a pair EXPLAINED_BUILD explains is explained here. The projects an ActiveX or DLL build type
//                makes registrable (phase3/corpus-build-mode.mjs's rule) build one at a time, last, with --no-register, and the registry (HKCU
//                Software\Classes, Microsoft\VBA, Microsoft\Office) is exported before and after each: a difference under what a registration
//                touches fails the check and stops the run; Windows's own app-state keys are reported as noise
//   build-out    without --out the built file lands where a build of the packed file <parent>\<folder>.twinproj puts it, and nothing is written
//                elsewhere: three projects, in temp copies
//   build-import build --import [--overwrite] behaves as compile's does (the import section): three trees, one from the docs repo's bugs/
//
//   node phase2/folder-check.mjs [--ide <twinBASIC.exe>] [--only a,b] [--jobs 4] [--timeout s: tblaunch's own limits unless given] [--tblaunch <exe>] [--work-name <name>] [--match <regex>]
//
//   --tblaunch   another build of tblaunch.exe than out\launcher\ (lib.mjs useTblaunch), for every run
//   --work-name  the prefix of the work folder and the install copies (default lr-fc); lanes are <name>-copy-<pid>-<i> and <name>-tmp-<pid>-<i>
//   --match      the build section only: the pairs whose "<label> <arch>" matches the regex (to narrow a failure to one project)
//
// tblaunch runs only through launchOnDesktop (lib.mjs runTblaunch) on a private copy of the install; the work
// folder is %TEMP%\lr-fc-<pid>, removed at the end. The docs repo is only read. Exit 0 every check passed,
// 1 one failed, 2 the harness failed.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { docsImport } from "../tools/docs-root.mjs";
import { CHECKED_BETAS, DOCS, LR, TBLAUNCH, cpuTimes, installExe, killPids, laneFolders, loadBetween, makeCopy, makeLanes, median, processesUnder, runLanes, runTblaunch, useTblaunch } from "./lib.mjs";
import { EXPLAINED_BUILD } from "../phase3/corpus-build-mode.mjs";
import { REG_KEYS, builtFacts, compareFacts, diffSets, dropSet, exportSet, makeClassifier, maskedLog, progIdsOf, unpackProject } from "../phase3/build-lib.mjs";

const { exportProject, importProject } = await docsImport("scripts/impexp.mjs");
const { values } = parseArgs({
  options: {
    ide: { type: "string" },
    only: { type: "string" },
    jobs: { type: "string", default: "4" },
    // 2026-10-18 (the owner: tblaunch's limits are seconds): no default. Unless given, tblaunch's own compile and build limits apply;
    // this script used to pass 30 s to a compile and at least 60 s to the compile and the build of a build.
    timeout: { type: "string" }, // s: tblaunch --timeout (and, for a build, --build-timeout)
    tblaunch: { type: "string" },
    "work-name": { type: "string", default: "lr-fc" },
    match: { type: "string" },
  },
});
if (values.tblaunch) useTblaunch(values.tblaunch);
const ide = installExe(values.ide);
const beta = /twinBASIC_IDE_BETA_(\w+)/i.exec(ide)?.[1] ?? "?";
console.log(`twinBASIC IDE: BETA ${beta} (${ide})`);
console.log(`tblaunch: ${TBLAUNCH} (sha256 ${existsSync(TBLAUNCH) ? createHash("sha256").update(readFileSync(TBLAUNCH)).digest("hex").slice(0, 16) : "the file does not exist"})`);
if (!CHECKED_BETAS.includes(beta) && !values.ide && !process.env.TB_BETA) {
  console.error(`refusing: TB_IDE does not name a checked BETA (${CHECKED_BETAS.join(", ")})`);
  process.exit(2);
}
const jobs = Number(values.jobs);
const only = values.only ? new Set(values.only.split(",")) : null;
const want = (s) => !only || only.has(s);

const copyName = `${values["work-name"]}-copy-${process.pid}`;
const work = path.join(os.tmpdir(), `${values["work-name"]}-${process.pid}`);
process.on("exit", () => {
  for (const d of [work, path.join(os.tmpdir(), copyName), ...laneFolders(values["work-name"], process.pid, jobs)]) {
    try {
      rmSync(d, { recursive: true, force: true });
    } catch (e) {
      console.error(`could not remove ${d}: ${e.message}`);
    }
  }
});
mkdirSync(work, { recursive: true });
const copyExe = makeCopy(ide, copyName);
const copyRoot = path.dirname(copyExe);

let checks = 0;
let failures = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    failures++;
    console.log(`FAIL ${msg}`);
  }
  return ok;
};
async function section(name, fn) {
  if (!want(name)) return;
  console.log(`\n== ${name}`);
  const t0 = Date.now();
  try {
    await fn();
  } catch (e) {
    check(false, `${name} threw: ${e.stack}`);
  }
  console.log(`   (${name}: ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

const safe = (s) => s.replace(/[^A-Za-z0-9]+/g, "_");
const mk = (...p) => {
  mkdirSync(path.join(...p), { recursive: true });
  return path.join(...p);
};
const T = (args, tag) => runTblaunch(args, { tag });
const lastLine = (s) => s.split(/\r?\n/).filter(Boolean).pop() ?? "";
const jsonRun = (r) => {
  try {
    return JSON.parse(lastLine(r.stdout)).runs[0];
  } catch {
    return null;
  }
};
const cargs = (target, arch = "win32", extra = []) => ["compile", target, "--json", "--arch", arch, ...(values.timeout === undefined ? [] : ["--timeout", values.timeout]), "--ide", copyExe, ...extra];
// `phases` (contract 7) is timing, as `marks` is
const IGNORE = new Set(["stageMarks", "marks", "phases", "compilerPid", "rootPort", "ports", "compilationStarts", "sourcesPublished", "pkg", "launcherPid", "licenceResult"]);
// A crash's message quotes the compiler's console line, whose time of day differs on every run
// ("0001 17:24:11.177 NATIVE EXCEPTION ..."), so times are masked before values are compared.
// Contract 7's `compiler` object is compared without its pid, which differs on every run.
// Contract 6's `liveness` is compared without its `ms`, which is timing (R1: 250 ms of quiet checked every 50 ms, so
// 250 to about 315; bugs/generic-array-type-argument-crash win32, the one compile pair that crashes, differed in it alone).
const maskTimes = (v, k) => {
  if (k === "compiler" && v && typeof v === "object") return { ...v, pid: undefined };
  if (k === "liveness" && v && typeof v === "object") return { ...v, ms: undefined };
  return typeof v === "string" ? v.replace(/\b\d{1,2}:\d{2}:\d{2}(?:\.\d+)?\b/g, "<time>") : v;
};
const diffRuns = (a, b) => {
  if (!a && !b) return [];
  if (!a || !b) return [a ? "the second run has no JSON" : "the first run has no JSON"];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !IGNORE.has(k) && JSON.stringify(maskTimes(a[k], k)) !== JSON.stringify(maskTimes(b[k], k)));
};
const stage = (run, label) => run?.stageMarks?.find((s) => s.stage.startsWith(label))?.ms ?? null;
const sha1 = (f) => createHash("sha1").update(readFileSync(f)).digest("hex");
/** Names, sizes, mtimes and sha1s of everything under dir. */
function listing(dir) {
  const out = [];
  (function walk(d, rel) {
    for (const n of readdirSync(d).sort()) {
      const full = path.join(d, n);
      const st = statSync(full);
      const r = rel ? `${rel}/${n}` : n;
      if (st.isDirectory()) {
        out.push(`${r}/ ${st.mtimeMs}`);
        walk(full, r);
      } else out.push(`${r} ${st.size} ${st.mtimeMs} ${sha1(full)}`);
    }
  })(dir, "");
  return out;
}

// ---- the trees ------------------------------------------------------------------------------------

let treesMemo;
/** The real trees: { group, label, name, dir, inPlace? }. */
function getTrees() {
  if (treesMemo) return treesMemo;
  const t = [];
  const base = mk(work, "trees");
  const projDir = existsSync(path.join(copyRoot, "projects")) ? path.join(copyRoot, "projects") : path.join(path.dirname(ide), "projects");
  const findProj = (d) => {
    const f = readdirSync(d).filter((n) => /\.twinproj$/i.test(n));
    return f.length === 1 ? path.join(d, f[0]) : null;
  };
  for (const d of readdirSync(projDir).sort()) {
    const f = findProj(path.join(projDir, d));
    if (!f) continue;
    const dir = path.join(base, `s_${safe(d)}`);
    exportProject(f, dir, { overwrite: true });
    t.push({ group: "samples", label: `sample ${d}`, dir, name: `s_${safe(d)}` });
  }
  for (const d of readdirSync(path.join(copyRoot, "packages")).sort()) {
    const f = path.join(copyRoot, "packages", d, "package.twinproj");
    if (!existsSync(f)) continue;
    const dir = path.join(base, `p_${safe(d)}`);
    exportProject(f, dir, { overwrite: true });
    t.push({ group: "packages", label: `package ${d}`, dir, name: `p_${safe(d)}` });
  }
  for (const n of ["diag-load", "diag-load-laa"]) {
    const dir = path.join(base, `d_${safe(n)}`);
    exportProject(path.join(LR, "projects", n, `${n}.twinproj`), dir, { overwrite: true });
    t.push({ group: "diag", label: n, dir, name: `d_${safe(n)}` });
  }
  for (const [grp, b] of [["bugs", path.join(DOCS, "bugs")], ["bugs/filed", path.join(DOCS, "bugs", "filed")]]) {
    for (const d of readdirSync(b).sort()) {
      const src = path.join(b, d, "src");
      if (existsSync(src) && statSync(src).isDirectory()) t.push({ group: "bugs", label: `${grp}/${d}`, dir: src, name: `${grp === "bugs" ? "b" : "bf"}_${safe(d)}`, inPlace: true });
    }
  }
  treesMemo = t;
  return t;
}

/** The edge trees, built here: each case is a fault the packer could have in its own way. */
function makeEdge() {
  const base = mk(work, "edge");
  const out = [];
  const put = (root, rel, data = "") => {
    const p = path.join(root, ...rel.split("/"));
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, data);
  };
  const tree = (name, build) => {
    const root = mk(base, name);
    build(root);
    out.push({ group: "edge", label: `edge/${name}`, dir: root, name: `e_${name}` });
  };
  const S = (n) => `{"project.name":${JSON.stringify(n)}}`;
  tree("nostd", (r) => {
    put(r, "Settings", S("NoStd"));
    put(r, "readme.txt", "hi\n");
  });
  tree("pkgs1", (r) => {
    put(r, "Settings", S("Pkgs1"));
    put(r, "Packages/PkgA/Settings", S("PkgA")); // a package with Settings and no folders
    put(r, "Packages/PkgB/x.twin", "Sub X\nEnd Sub\n"); // no Settings: nothing is added
    put(r, "Packages/PkgD/settings", S("PkgD")); // lower case: not a package for impexp
    put(r, "Packages/PkgE/Settings", S("PkgE"));
    put(r, "Packages/PkgE/Packages/Inner/Settings", S("Inner")); // two levels down: nothing is added
    put(r, "Packages/PkgF/Settings", S("PkgF"));
    put(r, "Packages/PkgF/Resources", "a file called Resources"); // counts as having it
    put(r, "Packages/pkgg/Settings", S("pkgg"));
    put(r, "Packages/PkgH.txt", "a file under Packages");
  });
  tree("pkgs2", (r) => {
    put(r, "Settings", S("Pkgs2"));
    put(r, "packages/PkgC/Settings", S("PkgC")); // the top folder in lower case
    put(r, "packages/PkgC/Sources/m.bas", 'Attribute VB_Name = "m"\n');
  });
  tree("kelvin", (r) => {
    put(r, "Settings", S("Kelvin"));
    put(r, "Pac\u{212A}ages/Settings", S("K")); // JavaScript's toLowerCase makes this "packages": none is added
  });
  tree("git", (r) => {
    put(r, "Settings", S("Git"));
    put(r, ".git/config", "[core]\n");
    put(r, ".git/HEAD", "ref: x\n");
    put(r, "sub/.GIT", "gitdir: ../x\n");
    put(r, "Sources/.gIt/x", "x");
    put(r, "sub/b.twin", "a\n");
  });
  tree("bom", (r) => put(r, "Settings", Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(S("WithBom"))])));
  tree("noname", (r) => put(r, "Settings", '{"a":1}'));
  tree("badjson", (r) => put(r, "Settings", "not json"));
  tree("numname", (r) => put(r, "Settings", '{"project.name":5}'));
  tree("emptyname", (r) => put(r, "Settings", '{"project.name":""}'));
  tree("dupname", (r) => put(r, "Settings", '{"project.name":"A","project.name":"B"}'));
  tree("uniname", (r) => put(r, "Settings", S("Pr\u{f6}j \u{1F600} \u{2603}")));
  tree("escname", (r) => put(r, "Settings", '{"project.name":"\\u00e4\\ud83d\\ude00x"}'));
  tree("rootlower", (r) => put(r, "settings", S("RootLower")));
  tree("eol", (r) => {
    put(r, "Settings", S("Eol"));
    put(r, "Sources/a.twin", "one\ntwo\nthree\n");
    put(r, "Sources/b.bas", "one\r\ntwo\r\n");
    put(r, "Sources/c.cls", "a\nb\r\nc\n\n\r\nd\r\r\ne");
    put(r, "Sources/d.twin", "a\rb\rc");
    put(r, "Sources/e.TWIN", "\nx\ny\n");
    put(r, "Sources/f.bin", Buffer.from([0, 10, 13, 10, 255, 10, 13, 13, 10, 10]));
    put(r, "Sources/g.txt", "one\ntwo\n");
    put(r, "Sources/.twin", "one\ntwo\n");
    put(r, "Sources/h.twin.txt", "one\ntwo\n");
    put(r, "Sources/i.CLS", "x\r");
    put(r, "Sources/j.Bas", "\n");
    put(r, "Sources/k.twin", Buffer.from([0x80, 10, 0xfe, 10, 13]));
  });
  tree("empty", (r) => {
    put(r, "Settings", S("Empty"));
    put(r, "Sources/empty.twin");
    put(r, "Sources/empty.txt");
    mkdirSync(path.join(r, "Sources", "a", "b", "c"), { recursive: true });
    mkdirSync(path.join(r, "Resources", "x"), { recursive: true });
  });
  tree("sort", (r) => {
    put(r, "Settings", S("Sort"));
    for (const n of ["B", "a", "_", "\u{e4}", "Z", "\u{FF21}", "\u{1F600}", "~", "0", "-"]) {
      put(r, `files/${n}`, `f ${n}`);
      put(r, `dirs/${n}/k.twin`, "k\n");
    }
  });
  tree("stdcase", (r) => {
    put(r, "Settings", S("StdCase"));
    put(r, "resources/x.txt", "x");
    put(r, "Sources", "a file named Sources");
    put(r, "miscellaneous/a.txt", "a");
  });
  tree("meta", (r) => {
    put(r, "Settings", S("Meta"));
    put(r, ".meta", "{}");
    put(r, "desktop.ini", "[x]\r\n");
    put(r, "Sources/.meta", "m");
  });
  tree("binary", (r) => {
    put(r, "Settings", S("Binary"));
    put(r, "Resources/all.bin", Buffer.from(Array.from({ length: 1024 }, (_, i) => i % 256)));
    put(r, "Sources/bin.cls", Buffer.from(Array.from({ length: 600 }, (_, i) => (i * 7) % 256)));
  });
  return out;
}

// ---- pack -------------------------------------------------------------------------------------------

await section("pack", async () => {
  const list = [...getTrees(), ...makeEdge()];
  mk(work, "exp");
  mk(work, "act");
  const res = await pool(list, jobs, async (t, i) => {
    const exp = path.join(work, "exp", `${i}.twinproj`);
    const act = path.join(work, "act", `${i}.twinproj`);
    try {
      importProject(exp, t.dir, { overwrite: true });
    } catch (e) {
      const r = await T(["pack", t.dir, act], `pk${i}`);
      return { t, ok: r.code === 2, why: `impexp refused (${e.message}); pack exit ${r.code}` };
    }
    const r = await T(["pack", t.dir, act], `pk${i}`);
    if (r.code !== 0) return { t, ok: false, why: `pack exit ${r.code}: ${r.stderr.trim()}` };
    const a = readFileSync(exp);
    const b = readFileSync(act);
    rmSync(exp);
    rmSync(act);
    return { t, ok: a.equals(b), why: `bytes differ (importProject ${a.length}, tblaunch ${b.length})` };
  });
  const byGroup = {};
  for (const x of res) {
    const g = (byGroup[x.t.group] ??= { ok: 0, n: 0 });
    g.n++;
    if (check(x.ok, `pack ${x.t.label}: ${x.why}`)) g.ok++;
  }
  for (const [g, c] of Object.entries(byGroup)) console.log(`   ${g}: ${c.ok} of ${c.n} equal to importProject's file`);
});

// ---- refusals -----------------------------------------------------------------------------------------

await section("refuse", async () => {
  const dir = mk(work, "refuse");
  const bad = mk(dir, "nosettings");
  writeFileSync(path.join(bad, "a.txt"), "x");
  const oneLine = (s) => s.trim().length > 0 && s.trim().split(/\r?\n/).length === 1;
  const cases = [
    ["a folder with no Settings (compile)", ["compile", bad, "--ide", copyExe]],
    ["a path that does not exist (compile)", ["compile", path.join(dir, "nothing-here"), "--ide", copyExe]],
    ["a drive root (compile)", ["compile", path.parse(work).root, "--ide", copyExe]],
    ["a folder with no Settings (pack)", ["pack", bad, path.join(dir, "o1.twinproj")]],
    ["a path that does not exist (pack)", ["pack", path.join(dir, "nothing-here"), path.join(dir, "o2.twinproj")]],
    ["a drive root (pack)", ["pack", path.parse(work).root, path.join(dir, "o3.twinproj")]],
  ];
  for (const [label, args] of cases) {
    const r = await T(args, "rf");
    check(r.code === 2, `${label}: exit ${r.code}, wanted 2`);
    check(oneLine(r.stderr), `${label}: stderr is not one line: ${JSON.stringify(r.stderr)}`);
    console.log(`   ${label}: exit ${r.code}: ${r.stderr.trim()}`);
  }
  const ex = path.join(dir, "exists.twinproj");
  writeFileSync(ex, "keep");
  const good = getTrees().find((t) => t.group === "diag").dir;
  const r = await T(["pack", good, ex], "rf");
  check(r.code === 2 && oneLine(r.stderr) && readFileSync(ex, "utf8") === "keep", `pack onto an existing file: exit ${r.code}, file ${JSON.stringify(readFileSync(ex, "utf8"))}, stderr ${JSON.stringify(r.stderr)}`);
  console.log(`   pack onto an existing file: exit ${r.code}: ${r.stderr.trim()}`);
});

// ---- settings and spawn -------------------------------------------------------------------------------

await section("settings", async () => {
  const list = getTrees().filter((t) => t.group === "samples" || t.group === "diag");
  mk(work, "sp");
  const files = list.map((t, i) => {
    const f = path.join(work, "sp", `${i}.twinproj`);
    importProject(f, t.dir, { overwrite: true });
    return f;
  });
  const [a, b] = await Promise.all([T(["read-settings", ...list.map((t) => t.dir)], "st1"), T(["read-settings", ...files], "st2")]);
  check(a.code === 0 && b.code === 0, `settings exit ${a.code} (folders) / ${b.code} (files)`);
  const parse = (r) =>
    r.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .map((l) => {
        const o = JSON.parse(l);
        delete o.file;
        return JSON.stringify(o);
      });
  const pa = parse(a);
  const pb = parse(b);
  check(pa.length === list.length && pb.length === list.length, `settings printed ${pa.length} / ${pb.length} lines for ${list.length} projects`);
  let same = 0;
  list.forEach((t, i) => {
    if (check(pa[i] === pb[i], `settings ${t.label}: the folder and its packed file differ`)) same++;
  });
  console.log(`   settings: ${same} of ${list.length} lines equal (the file key apart)`);
  for (const t of list.filter((x) => x.group === "diag")) {
    for (const arch of ["win32", "win64"]) {
      const f = files[list.indexOf(t)];
      const [x, y] = await Promise.all([T(["spawn", t.dir, "--arch", arch, "--ide", copyExe], "sp"), T(["spawn", f, "--arch", arch, "--ide", copyExe], "sp")]);
      let sx;
      let sy;
      try {
        sx = JSON.parse(lastLine(x.stdout)).stub;
        sy = JSON.parse(lastLine(y.stdout)).stub;
      } catch {}
      check(x.code === 0 && y.code === 0 && !!sx && sx === sy, `spawn ${t.label} ${arch}: stub ${sx} (folder) vs ${sy} (file), exit ${x.code}/${y.code}`);
      console.log(`   spawn ${t.label} ${arch}: ${sx} = ${sy}`);
    }
  }
});

// ---- compile --import ---------------------------------------------------------------------------------

await section("import", async () => {
  const trees = getTrees();
  const picks = [trees.find((t) => t.name.startsWith("s_Sample_1_")), trees.find((t) => t.name.startsWith("s_Sample_2_")), trees.find((t) => t.label === "bugs/static-ctor-args") ?? trees.find((t) => t.group === "bugs")];
  const base = mk(work, "imp");
  for (const t of picks) {
    const dir = path.join(base, t.name);
    cpSync(t.dir, dir, { recursive: true });
    const virt = `${dir}.twinproj`;
    const exp = path.join(base, `${t.name}-expected.twinproj`);
    importProject(exp, dir, { overwrite: true });
    const expBytes = readFileSync(exp);
    const L = (s) => `import ${t.label}: ${s}`;
    const rb = await T(cargs(dir), "im0");
    const baseRun = jsonRun(rb);
    check(!!baseRun, L(`the plain compile gave no JSON (exit ${rb.code})`));
    check(!existsSync(virt), L("the plain compile wrote the virtual path"));
    // 1: --import writes the file, and the result is the plain compile's
    const r1 = await T(cargs(dir, "win32", ["--import"]), "im1");
    check(existsSync(virt) && readFileSync(virt).equals(expBytes), L("the file at the virtual path is not importProject's output"));
    check(r1.code === rb.code && diffRuns(baseRun, jsonRun(r1)).length === 0, L(`--json differs from the plain compile's: exit ${r1.code} vs ${rb.code}, keys ${diffRuns(baseRun, jsonRun(r1))}`));
    // 2: the same bytes there: not written again
    const m1 = statSync(virt).mtimeMs;
    const r2 = await T(cargs(dir, "win32", ["--import"]), "im2");
    check(statSync(virt).mtimeMs === m1 && readFileSync(virt).equals(expBytes) && r2.code === rb.code, L(`a second run changed the file or the result (mtime ${m1} -> ${statSync(virt).mtimeMs}, exit ${r2.code})`));
    // 3: a different file: refused with no compiler, unchanged; --overwrite replaces it
    writeFileSync(virt, "not the project");
    const old = new Date(Date.now() - 3 * 86400000);
    utimesSync(virt, old, old);
    const m3 = statSync(virt).mtimeMs;
    const r3 = await T(cargs(dir, "win32", ["--import"]), "im3");
    const run3 = jsonRun(r3);
    check(r3.code === 2, L(`a differing file without --overwrite: exit ${r3.code}, wanted 2`));
    check(readFileSync(virt, "utf8") === "not the project" && statSync(virt).mtimeMs === m3, L("a differing file was changed although --overwrite was not given"));
    check(!run3 || (!run3.stub && !run3.compilerPid), L(`a compiler was started (stub ${run3?.stub}, pid ${run3?.compilerPid})`));
    console.log(`   ${t.label}: refused: ${r3.stderr.trim() || (run3?.message ?? "")}`);
    const r4 = await T(cargs(dir, "win32", ["--import", "--overwrite"]), "im4");
    check(readFileSync(virt).equals(expBytes) && r4.code === rb.code, L(`--overwrite did not replace the file (exit ${r4.code})`));
    // 4: a .twinproj argument: nothing is written
    const argFile = path.join(base, `${t.name}-arg.twinproj`);
    importProject(argFile, dir, { overwrite: true });
    rmSync(virt);
    const r5b = await T(cargs(argFile), "im5");
    const before = listing(base);
    const r5 = await T(cargs(argFile, "win32", ["--import"]), "im5");
    check(JSON.stringify(listing(base)) === JSON.stringify(before), L("compile <file> --import wrote something"));
    check(r5.code === r5b.code && diffRuns(jsonRun(r5b), jsonRun(r5)).length === 0, L("compile <file> --import changed the result"));
    const r5o = await T(cargs(argFile, "win32", ["--import", "--overwrite"]), "im5");
    check(JSON.stringify(listing(base)) === JSON.stringify(before) && r5o.code === r5b.code, L("compile <file> --import --overwrite wrote something or changed the result"));
    // 5: --overwrite alone
    for (const target of [dir, argFile]) {
      const r6 = await T(cargs(target, "win32", ["--overwrite"]), "im6");
      check(r6.code === 2 && !existsSync(virt), L(`--overwrite alone on ${path.basename(target)}: exit ${r6.code}, wanted 2`));
    }
    console.log(`   ${t.label}: --import checked (exit of the compile ${rb.code})`);
  }
});

// ---- compile ----------------------------------------------------------------------------------------------

const folderRuns = new Map();
await section("compile", async () => {
  const trees = getTrees().filter((t) => ["samples", "bugs", "diag"].includes(t.group));
  const w64 = (t) => t.group === "diag" || /^sample Sample (1|2|6)\./.test(t.label) || ["bugs/static-ctor-args", "bugs/generic-body-error", "bugs/module-named-like-project"].includes(t.label);
  const items = [];
  for (const t of trees) {
    if (t.group !== "diag") items.push({ t, arch: "win32" });
    if (w64(t)) items.push({ t, arch: "win64" });
  }
  mk(work, "cc");
  const res = await pool(items, jobs, async ({ t, arch }, i) => {
    const dir = path.join(work, "cc", `${t.name}-${arch}`);
    cpSync(t.dir, dir, { recursive: true });
    const virt = `${dir}.twinproj`;
    const rf = await T(cargs(dir, arch), `cf${i}`); // the virtual path is absent
    folderRuns.set(`${t.name}|${arch}`, rf);
    try {
      importProject(virt, dir, { overwrite: true });
    } catch (e) {
      return { t, arch, rf, refused: e.message };
    }
    const rp = await T(cargs(virt, arch), `cp${i}`);
    rmSync(virt, { force: true });
    rmSync(dir, { recursive: true, force: true });
    return { t, arch, rf, rp };
  });
  let same = 0;
  const codes = {};
  const byArch = {};
  for (const x of res) {
    const label = `${x.t.label} ${x.arch}`;
    const a = (byArch[x.arch] ??= { ok: 0, n: 0 });
    a.n++;
    if (x.refused) {
      if (check(x.rf.code === 2, `compile ${label}: impexp refuses (${x.refused}) but tblaunch exits ${x.rf.code}`)) a.ok++;
      continue;
    }
    const d = diffRuns(jsonRun(x.rf), jsonRun(x.rp));
    const ok = x.rf.code === x.rp.code && d.length === 0;
    if (check(ok, `compile ${label}: folder exit ${x.rf.code}, file exit ${x.rp.code}; differing: ${d.join(", ")}`)) {
      same++;
      a.ok++;
    }
    codes[x.rf.code] = (codes[x.rf.code] ?? 0) + 1;
  }
  for (const [arch, c] of Object.entries(byArch)) console.log(`   ${arch}: ${c.ok} of ${c.n} pairs agree`);
  console.log(`   ${same} pairs agree in everything but timing; exit codes of the folder side: ${JSON.stringify(codes)}`);
});

// ---- decoys -------------------------------------------------------------------------------------------------

await section("decoy", async () => {
  const trees = getTrees();
  const clean = trees.find((t) => t.name.startsWith("s_Sample_1_"));
  let bad = trees.filter((t) => t.group === "bugs").find((t) => folderRuns.get(`${t.name}|win32`)?.code === 1);
  if (!bad) {
    const cands = trees.filter((t) => t.group === "bugs");
    mk(work, "dc0");
    const rs = await pool(cands, jobs, async (t, i) => {
      const dir = path.join(work, "dc0", t.name);
      cpSync(t.dir, dir, { recursive: true });
      return (await T(cargs(dir), `d0${i}`)).code;
    });
    bad = cands[rs.indexOf(1)];
  }
  check(!!bad, "no bugs tree compiles with exit 1, so there is no erroring decoy");
  if (!bad) return;
  console.log(`   erroring tree: ${bad.label}; clean tree: ${clean.label}`);
  const dc = mk(work, "dc");
  const A = path.join(dc, "clean");
  const B = path.join(dc, "bad");
  cpSync(clean.dir, A, { recursive: true });
  cpSync(bad.dir, B, { recursive: true });
  const baseA = await T(cargs(A), "dcA");
  const baseB = await T(cargs(B), "dcB");
  const runA = jsonRun(baseA);
  const runB = jsonRun(baseB);
  console.log(`   build path reported by AllProjectsLoaded for the folder ${A}: ${runA?.buildPath}`);
  console.log(`   (the same for ${B}: ${runB?.buildPath})`);
  check(baseA.code === 0 && baseB.code === 1, `the baselines are exit ${baseA.code} (clean) and ${baseB.code} (bad), wanted 0 and 1`);
  for (const [name, folder, other, baseRun, baseCode] of [["clean folder, erroring decoy", A, B, runA, baseA.code], ["erroring folder, clean decoy", B, A, runB, baseB.code]]) {
    const decoy = `${folder}.twinproj`;
    importProject(decoy, other, { overwrite: true });
    const old = new Date(Date.now() - 5 * 86400000);
    utimesSync(decoy, old, old);
    const decoyBefore = { size: statSync(decoy).size, mtime: statSync(decoy).mtimeMs, sha1: sha1(decoy) };
    const folderBefore = listing(folder);
    const r = await T(cargs(folder), "dcR");
    const d = diffRuns(baseRun, jsonRun(r));
    check(r.code === baseCode && d.length === 0, `${name}: exit ${r.code} (folder alone ${baseCode}); differing: ${d.join(", ")}`);
    const decoyAfter = { size: statSync(decoy).size, mtime: statSync(decoy).mtimeMs, sha1: sha1(decoy) };
    check(JSON.stringify(decoyBefore) === JSON.stringify(decoyAfter), `${name}: the decoy changed: ${JSON.stringify(decoyBefore)} -> ${JSON.stringify(decoyAfter)}`);
    check(JSON.stringify(folderBefore) === JSON.stringify(listing(folder)), `${name}: the folder's listing changed`);
    rmSync(decoy);
    console.log(`   ${name}: the result follows the folder (exit ${r.code}); decoy and folder unchanged`);
  }
  check(JSON.stringify(readdirSync(dc).sort()) === JSON.stringify(["bad", "clean"]), `something appeared beside the folders: ${readdirSync(dc)}`);
});

// ---- timing -------------------------------------------------------------------------------------------------

await section("timing", async () => {
  const vb = getTrees().find((t) => t.group === "packages" && /VB$/.test(t.label) && !/VBA|VBRUN/.test(t.label));
  check(!!vb, "no VB package tree");
  if (vb) {
    const ms = [];
    let bytes = 0;
    for (let i = 0; i < 5; i++) {
      const out = path.join(work, `vbpack-${i}.twinproj`);
      const r = await T(["pack", vb.dir, out], "tm");
      const j = JSON.parse(lastLine(r.stdout));
      ms.push(Number(j.ms));
      bytes = j.bytes;
      rmSync(out);
    }
    console.log(`   pack of ${vb.label} (${bytes} bytes): median ${median(ms)} ms (runs ${ms.join(", ")})`);
  }
  const samples = getTrees().filter((t) => t.group === "samples");
  mk(work, "tf");
  mk(work, "td");
  const fold = [];
  const file = [];
  const c0 = cpuTimes();
  for (let i = 0; i < samples.length; i++) {
    const t = samples[i];
    const dir = path.join(work, "td", t.name);
    cpSync(t.dir, dir, { recursive: true });
    const f = path.join(work, "tf", `${t.name}.twinproj`);
    importProject(f, t.dir, { overwrite: true });
    for (const target of i % 2 === 0 ? [dir, f] : [f, dir]) {
      const v = stage(jsonRun(await T(cargs(target), "tm")), "total");
      if (v != null) (target === dir ? fold : file).push(v);
    }
  }
  const load = loadBetween(c0, cpuTimes());
  console.log(`   launch to diagnostics, win32, ${samples.length} samples: folder median ${median(fold).toFixed(0)} ms (n ${fold.length}), file median ${median(file).toFixed(0)} ms (n ${file.length}); machine load ${load.toFixed(0)}%`);
});

// ---- builds: what the three build sections share ------------------------------------------------------------------
// They run `tblaunch build` on lanes (lib.mjs makeLanes): an install copy and a TEMP of its own each, so that two builds share neither a
// compiler nor a type-library temp file. A lane runs one tblaunch at a time.

let lanesList = null;
const getLanes = () => {
  lanesList ??= makeLanes(ide, values["work-name"], process.pid, jobs);
  return lanesList;
};
const TL = (args, lane, tag) => runTblaunch(args, { tag: `${tag}${lane.i}`, env: lane.env });
/** The limits of a build, passed only when --timeout is given (the compile wait and the build); otherwise tblaunch's own. */
const BUILD_TIMEOUT_ARGS = values.timeout === undefined ? [] : ["--timeout", values.timeout, "--build-timeout", values.timeout];
const readSettingsOf = (dir) => JSON.parse(readFileSync(path.join(dir, "Settings"), "utf8").replace(/^\u{FEFF}/u, ""));
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A value with the out folder's path (any case) rewritten to <out> in every string of it. */
function underOut(v, out) {
  if (!out) return v;
  const re = new RegExp(escapeRe(out), "gi");
  const walk = (x) => (typeof x === "string" ? x.replace(re, "<out>") : Array.isArray(x) ? x.map(walk) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y)])) : x);
  return walk(v);
}
const BUILD_IGNORE = new Set([...IGNORE, "buildMs"]);
/** A run's --json object as two builds are compared: no times or ports, paths under --out as <out>, the build log masked as phase3/build-lib.mjs masks it. */
function normRun(run, out) {
  if (!run) return null;
  const o = {};
  for (const [k, v] of Object.entries(run)) if (!BUILD_IGNORE.has(k)) o[k] = underOut(v, out);
  if (o.buildLog) o.buildLog = maskedLog(o.buildLog);
  if (o.compiler && typeof o.compiler === "object") o.compiler = { ...o.compiler, pid: undefined };
  // the doBuild reply's `seq` is the compiler's count of the messages it has sent so far, which on BETA 1063 differs
  // between two builds of one project (5 and 6, 14 and 8; the 1063 re-check's B2): compared without it, as json-same
  // has it among its volatile keys
  if (o.buildReply && typeof o.buildReply === "object") o.buildReply = { ...o.buildReply, seq: undefined };
  return o;
}
const diffKeys = (a, b) => (!a && !b ? [] : !a || !b ? ["(one side printed no JSON)"] : [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])));
/** The files under a folder: [{ rel, size }], sorted. */
function outFiles(dir) {
  if (!dir || !existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => {
      const p = path.join(e.parentPath ?? e.path, e.name);
      return { rel: path.relative(dir, p).split(path.sep).join("/"), size: statSync(p).size };
    })
    .sort((x, y) => (x.rel < y.rel ? -1 : x.rel > y.rel ? 1 : 0));
}
/** A package's Settings, read from the unpacked package, as one JSON text with project.buildPath masked (the --out folder is in it). */
function maskedSettings(file, scratch) {
  rmSync(scratch, { recursive: true, force: true });
  try {
    unpackProject(file, scratch);
    const s = readSettingsOf(scratch);
    if ("project.buildPath" in s) s["project.buildPath"] = "<masked>";
    return JSON.stringify(s);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
/** One tblaunch build's outcome: the exit, the --json run, the built file's facts (a package's masked Settings too), the files in --out. */
function sideRecord(r, out, lane) {
  const run = jsonRun(r);
  const built = run?.built ?? null;
  const rec = { exit: r.code, run, built, message: run?.message ?? null, counts: run?.counts ?? null, rows: run?.rows ?? null, buildAttempted: run?.buildAttempted ?? null, stderr: r.stderr.trim(), dialogs: r.dialogs ?? [], out, files: outFiles(out), facts: null, pkgSettings: null };
  if (built && existsSync(built)) {
    const scratch = path.join(work, "pkg", String(lane.i));
    rec.facts = builtFacts(built, scratch);
    if (/\.twinpack$/i.test(built)) {
      try {
        rec.pkgSettings = maskedSettings(built, scratch);
      } catch (e) {
        rec.pkgSettings = `(not read: ${String(e.message).split("\n")[0].slice(0, 160)})`;
      }
    }
  }
  return rec;
}
/** A folder's files and folders as Map(relative path -> "dir" or "size sha1"). */
function snap(dir) {
  const m = new Map();
  (function walk(d, rel) {
    for (const n of readdirSync(d).sort()) {
      const full = path.join(d, n);
      const st = statSync(full);
      const r = rel ? `${rel}/${n}` : n;
      if (st.isDirectory()) {
        m.set(`${r}/`, "dir");
        walk(full, r);
      } else m.set(r, `${st.size} ${sha1(full)}`);
    }
  })(dir, "");
  return m;
}
const snapDiff = (before, after) => ({ added: [...after.keys()].filter((k) => !before.has(k)), changed: [...before.keys()].filter((k) => after.get(k) !== before.get(k)) });
/** compareFacts speaks of tblaunch and tbbuild; here the two are the two sides of a pair. */
const renamed = (problems, tblaunchName, tbbuildName) => problems.map((p) => p.replace(/tbbuild/g, tbbuildName).replace(/tblaunch/g, tblaunchName));
async function leftovers(label) {
  for (const lane of lanesList ?? []) {
    const left = await processesUnder(lane.root);
    check(left.length === 0, `processes left under lane ${lane.i}'s install copy ${label}: ${JSON.stringify(left)}`);
    if (left.length) await killPids(left.map((p) => p.pid));
  }
}
/** The problems between the build of a folder (F) and the build of its packed file (P): empty for a pair that agrees. */
function comparePair(F, P, outF, outP) {
  const problems = [];
  if (F.exit !== P.exit) problems.push(`exit ${F.exit} (folder) vs ${P.exit} (file)`);
  const a = normRun(F.run, outF);
  const b = normRun(P.run, outP);
  const dk = diffKeys(a, b);
  if (dk.length) problems.push(`--json differs in ${dk.join(", ")}: ${dk.slice(0, 3).map((k) => `${k} ${JSON.stringify(a?.[k])?.slice(0, 160)} (folder) vs ${JSON.stringify(b?.[k])?.slice(0, 160)} (file)`).join(" | ")}`);
  if (JSON.stringify(underOut(F.stderr, outF)) !== JSON.stringify(underOut(P.stderr, outP))) problems.push(`stderr differs: ${JSON.stringify(F.stderr.slice(0, 160))} (folder) vs ${JSON.stringify(P.stderr.slice(0, 160))} (file)`);
  if (F.dialogs.length || P.dialogs.length) problems.push(`dialogs: ${JSON.stringify(F.dialogs)} (folder), ${JSON.stringify(P.dialogs)} (file)`);
  if (F.run?.leftover?.length || P.run?.leftover?.length) problems.push(`leftover processes: ${JSON.stringify(F.run?.leftover)} (folder), ${JSON.stringify(P.run?.leftover)} (file)`);
  if (!F.run || !P.run) problems.push(`no --json from ${F.run ? "" : "the folder side"}${!F.run && !P.run ? " and " : ""}${P.run ? "" : "the file side"} (stderr: ${F.stderr.slice(0, 100)} | ${P.stderr.slice(0, 100)})`);
  if (F.exit === 1 && (F.buildAttempted || F.built || F.files.length || P.buildAttempted || P.built || P.files.length)) problems.push("a build was attempted for a project with compile errors");
  if (F.exit === 0 && P.exit === 0) {
    if (!F.facts || !P.facts) problems.push(`a built file does not exist: folder ${F.built}, file ${P.built}`);
    else problems.push(...renamed(compareFacts(P.facts, F.facts), "folder", "file"));
    if (F.pkgSettings !== P.pkgSettings) problems.push(`the package's Settings differ with project.buildPath masked: folder ${F.pkgSettings?.slice(0, 200)} vs file ${P.pkgSettings?.slice(0, 200)}`);
    for (const [side, rec, out] of [["folder", F, outF], ["file", P, outP]]) {
      if (rec.built && !path.resolve(rec.built).toLowerCase().startsWith(`${path.resolve(out).toLowerCase()}${path.sep}`)) problems.push(`the ${side} side built outside --out: ${rec.built}`);
    }
    const builtRel = F.built ? path.relative(outF, F.built).split(path.sep).join("/") : null;
    const na = F.files.map((f) => f.rel).join("|");
    const nb = P.files.map((f) => f.rel).join("|");
    if (na !== nb) problems.push(`the files in --out differ: ${na} (folder) vs ${nb} (file)`);
    else {
      F.files.forEach((f, i) => {
        if (f.rel !== builtRel && f.size !== P.files[i].size) problems.push(`out file ${f.rel}: ${f.size} (folder) vs ${P.files[i].size} (file) bytes`);
      });
    }
    if (F.run?.buildPush !== true || P.run?.buildPush !== true) problems.push(`no root push 236 (build complete): folder ${F.run?.buildPush}, file ${P.run?.buildPush}`);
  }
  return problems;
}
/** comparePair's problems, and whether phase3/corpus-build-mode.mjs's EXPLAINED_BUILD explains the pair (the file side is its tbbuild side, the folder side its tblaunch side). */
function verdict(it, F, P, outF, outP) {
  const problems = comparePair(F, P, outF, outP);
  const o = { exit: P.exit, facts: P.facts, built: P.built, message: P.message, counts: P.counts, rows: P.rows, buildAttempted: P.buildAttempted };
  const t = { exit: F.exit, facts: F.facts, built: F.built, message: F.message, counts: F.counts, rows: F.rows, buildAttempted: F.buildAttempted };
  const why = EXPLAINED_BUILD.find((e) => e.re.test(it.key) && (!e.when || e.when(o, t, problems)))?.why ?? null;
  return { problems, why, status: !problems.length ? "same" : why ? "explained" : "DIFFER" };
}
/** The problems between two builds of the same project (a: the first run, b: the second) in the build-import section. */
function sameResult(a, b) {
  const problems = [];
  if (a.exit !== b.exit) problems.push(`exit ${a.exit} vs ${b.exit}`);
  const dk = diffKeys(normRun(a.run, a.out), normRun(b.run, b.out));
  if (dk.length) problems.push(`--json differs in ${dk.join(", ")}`);
  if (a.exit === 0 && b.exit === 0) {
    if (!a.facts || !b.facts) problems.push("a built file is missing");
    else problems.push(...renamed(compareFacts(b.facts, a.facts), "first", "second"));
  }
  return problems;
}

// ---- build: a folder against its packed file ---------------------------------------------------------------------

await section("build", async () => {
  const lanes = getLanes();
  const samples = getTrees().filter((t) => t.group === "samples");
  // the sample projects each install ships (BETA 1052 added four, Sample 27 among them); an install not listed is
  // taken as it is
  const SAMPLES_BY_BETA = { 1042: 32, 1052: 36 };
  const want = SAMPLES_BY_BETA[beta] ?? samples.length;
  check(samples.length === want, `the install holds ${samples.length} sample projects, the task counts ${want} for BETA ${beta}`);
  const mkItem = (t, tree, arch, label) => {
    const settings = readSettingsOf(tree);
    const buildType = String(settings["project.buildType"] ?? "");
    return { t, tree, arch, label, key: `samples/${label.replace(/^sample /, "")}/projectName.twinproj|${arch}`, settings, buildType, needsReg: /activex|\bdll\b|ocx|control/i.test(buildType) };
  };
  let items = [];
  for (const t of samples) {
    items.push(mkItem(t, t.dir, "win32", t.label));
    if (/^sample Sample (1|1a|15)\./.test(t.label)) items.push(mkItem(t, t.dir, "win64", t.label));
  }
  // Sample 1 as a git checkout has it: the standard folders that are empty are not there
  const s1 = samples.find((t) => /^sample Sample 1\./.test(t.label));
  const nostdDir = path.join(mk(work, "nostd"), "tree");
  cpSync(s1.dir, nostdDir, { recursive: true });
  const STD = ["ImportedTypeLibraries", "Miscellaneous", "Packages", "Resources", "Sources"];
  const removed = STD.filter((n) => {
    const d = path.join(nostdDir, n);
    if (!existsSync(d) || !statSync(d).isDirectory() || readdirSync(d).length) return false;
    rmSync(d, { recursive: true });
    return true;
  });
  console.log(`   Sample 1 as a git checkout has it: ${removed.join(", ")} removed (empty); kept ${STD.filter((n) => existsSync(path.join(nostdDir, n))).join(", ")}`);
  check(removed.length > 0 && existsSync(path.join(nostdDir, "Settings")), `the tree without its empty standard folders: ${removed.length} folders removed`);
  items.push(mkItem(s1, nostdDir, "win32", "sample Sample 1 (no empty standard folders)"));
  if (values.match) {
    const re = new RegExp(values.match, "i");
    items = items.filter((it) => re.test(`${it.label} ${it.arch}`));
  }
  const par = items.filter((it) => !it.needsReg);
  const guarded = items.filter((it) => it.needsReg);
  console.log(`   ${items.length} pairs: ${par.length} in parallel on ${lanes.length} lanes; ${guarded.length} registrable (an ActiveX or DLL build type), one at a time and last, with --no-register and the registry guard`);
  console.log(`   guarded: ${guarded.map((it) => `${it.label.replace(/^sample /, "")} ${it.arch} [${it.buildType}]`).join("; ") || "none"}`);
  if (!values.match) {
    const nActiveX = guarded.filter((it) => /activex/i.test(it.buildType)).length;
    check(nActiveX === 6, `${nActiveX} ActiveX projects among the guarded, the task names 6`);
  }
  const treeBefore = new Map();
  for (const it of items) if (!treeBefore.has(it.tree)) treeBefore.set(it.tree, JSON.stringify(listing(it.tree)));
  const parentsBefore = new Map([...new Set(items.map((it) => path.dirname(it.tree)))].map((p) => [p, JSON.stringify(readdirSync(p).sort())]));
  // the user's own twinBASIC folder (read only): an add-in project whose build path were not redirected would write under addins\, where the user's IDE loads it
  const roam = path.join(process.env.APPDATA ?? "", "twinBASIC");
  const roamList = () => {
    const m = new Map();
    if (!process.env.APPDATA || !existsSync(roam)) return m;
    for (const e of readdirSync(roam, { recursive: true, withFileTypes: true })) {
      if (!e.isFile()) continue;
      const p = path.join(e.parentPath ?? e.path, e.name);
      try {
        const st = statSync(p);
        m.set(path.relative(roam, p), `${st.size} ${st.mtimeMs}`);
      } catch {}
    }
    return m;
  };
  const roamBefore = roamList();

  const records = [];
  let pairNo = 0;
  /** Builds the folder and its packed file with --out (the order alternates), compares them, prints and counts the verdict. */
  const doPair = async (it, lane) => {
    const no = pairNo++;
    const dir = mk(work, "bout", String(no));
    const outF = path.join(dir, "F");
    const outP = path.join(dir, "P");
    let row;
    try {
      const packed = path.join(dir, "packed.twinproj");
      importProject(packed, it.tree, { overwrite: true });
      const flags = it.needsReg ? ["--no-register"] : [];
      const rec = {};
      for (const side of no % 2 ? ["P", "F"] : ["F", "P"]) {
        const out = side === "F" ? outF : outP;
        const r = await TL(["build", side === "F" ? it.tree : packed, "--json", "--arch", it.arch, "--out", out, ...BUILD_TIMEOUT_ARGS, "--ide", lane.exe, ...flags], lane, "b");
        rec[side] = sideRecord(r, out, lane);
      }
      row = {
        it,
        ...verdict(it, rec.F, rec.P, outF, outP),
        exitF: rec.F.exit,
        exitP: rec.P.exit,
        sizes: [rec.F.facts?.size ?? null, rec.P.facts?.size ?? null],
        bytesEqual: rec.F.facts && rec.P.facts ? rec.F.facts.sha1 === rec.P.facts.sha1 : null,
        ext: path.extname(rec.F.built ?? "").toLowerCase(),
      };
    } catch (e) {
      row = { it, status: "DIFFER", problems: [`the pair threw: ${e.stack}`], why: null, exitF: null, exitP: null, sizes: [] };
    }
    rmSync(dir, { recursive: true, force: true });
    records.push(row);
    console.log(`   ${row.status.padEnd(9)} exit ${row.exitF}/${row.exitP}  ${it.label.replace(/^sample /, "")} ${it.arch}${it.needsReg ? "  [guarded]" : ""}`);
    for (const p of row.problems) console.log(`      ${row.status === "DIFFER" ? p : p.split("\n")[0]}`);
    if (row.why) console.log(`      explained: ${row.why.slice(0, 200)} ...`);
    check(row.status !== "DIFFER", `build ${it.label} ${it.arch}: ${row.problems.join(" ;; ").slice(0, 1500)}`);
    return row;
  };

  const t0 = Date.now();
  const c0 = cpuTimes();
  await runLanes(lanes, par, (it, lane) => doPair(it, lane));
  console.log(`   the parallel pairs: ${((Date.now() - t0) / 1000).toFixed(0)} s on ${lanes.length} lanes, machine load ${loadBetween(c0, cpuTimes()).toFixed(0)}%`);
  await leftovers("after the parallel builds");

  // the registrable projects: one at a time, never beside another build, the registry exported before and after each
  if (guarded.length) {
    const names = { projNames: new Set(), progIds: new Set() };
    for (const it of guarded) {
      const pn = String(it.settings["project.name"] ?? "");
      names.projNames.add(pn.toLowerCase());
      for (const p of progIdsOf(it.tree, pn)) names.progIds.add(p.toLowerCase());
    }
    const classify = makeClassifier(names);
    const regDir = mk(work, "reg");
    let seq = 0;
    const keyText = (kc) => REG_KEYS.map((k) => `${k.id} ${kc[k.id]?.[0]} -> ${kc[k.id]?.[1]}`).join(", ");
    const regFirst = exportSet(regDir, seq++, "before the guarded builds");
    let regLast = regFirst;
    console.log(`   registry exported before the guarded builds (${(regFirst.ms / 1000).toFixed(1)} s); ${names.progIds.size} ProgID candidates, ${names.projNames.size} project names`);
    let stopped = null;
    for (const it of guarded) {
      const L = `build ${it.label} ${it.arch}`;
      if (stopped) {
        check(false, `${L}: not run, the registry guard stopped the run ${stopped}`);
        continue;
      }
      if (it.settings["project.dllRegisterLocalMachine"] === true) {
        check(false, `${L}: project.dllRegisterLocalMachine is true, so it is not built (the guard exports HKCU only)`);
        continue;
      }
      await doPair(it, lanes[0]);
      const next = exportSet(regDir, seq++, `after ${it.label}`);
      const { keyCounts, diffs } = await diffSets(regLast, next, classify);
      const prot = diffs.filter((d) => d.category !== "noise");
      console.log(`   registry after ${it.label.replace(/^sample /, "")}: ${keyText(keyCounts)}; ${diffs.length} key(s) differ: ${prot.length} under what a registration touches, ${diffs.length - prot.length} noise (export ${(next.ms / 1000).toFixed(1)} s)`);
      for (const d of diffs.filter((x) => x.category === "noise").slice(0, 3)) console.log(`      noise ${d.kind} ${d.key}`);
      for (const d of prot) console.log(`      PROTECTED ${d.kind} ${d.key} [${d.category}]\n         before ${JSON.stringify(d.before)}\n         after  ${JSON.stringify(d.after)}`);
      check(prot.length === 0, `${L}: the registry differs after the build in ${prot.length} key(s) under what a registration touches`);
      if (regLast !== regFirst) dropSet(regLast);
      regLast = next;
      if (prot.length) {
        stopped = `after ${it.label}`;
        console.log("   REGISTRY STOP: nothing was deleted, imported or repaired in the registry; the guarded builds still to run are not run");
      }
    }
    if (regLast !== regFirst) {
      const { keyCounts, diffs } = await diffSets(regFirst, regLast, classify);
      const prot = diffs.filter((d) => d.category !== "noise");
      console.log(`   registry, the whole guarded run: ${keyText(keyCounts)}; ${diffs.length} key(s) differ: ${prot.length} under what a registration touches, ${diffs.length - prot.length} noise`);
      check(prot.length === 0, `the registry differs over the guarded builds in ${prot.length} key(s) under what a registration touches`);
      dropSet(regLast);
    }
    dropSet(regFirst);
    await leftovers("after the guarded builds");
  }

  const n = (s) => records.filter((r) => r.status === s).length;
  const exits = {};
  for (const r of records) exits[`${r.exitF}/${r.exitP}`] = (exits[`${r.exitF}/${r.exitP}`] ?? 0) + 1;
  console.log(`   ${records.length} pairs: ${n("same")} same, ${n("explained")} different and explained, ${n("DIFFER")} different and unexplained; exit codes (folder/file): ${JSON.stringify(exits)}`);
  for (const arch of ["win32", "win64"]) {
    const sel = records.filter((r) => r.it.arch === arch);
    if (sel.length) console.log(`   ${arch}: ${sel.length} pairs, ${sel.filter((r) => r.status !== "DIFFER").length} agree (${sel.filter((r) => r.status === "explained").length} of them explained)`);
  }
  const withBytes = records.filter((r) => typeof r.bytesEqual === "boolean");
  const byExt = {};
  for (const r of withBytes) {
    const e = (byExt[r.ext || "(none)"] ??= { same: 0, n: 0 });
    e.n++;
    if (r.bytesEqual) e.same++;
  }
  console.log(`   built files byte-identical between the two sides: ${withBytes.filter((r) => r.bytesEqual).length} of ${withBytes.length} (${Object.entries(byExt).map(([e, c]) => `${e} ${c.same} of ${c.n}`).join(", ")}); the others agree as compared above (name, size, pe-flags or entries)`);
  for (const [tree, before] of treeBefore) check(JSON.stringify(listing(tree)) === before, `build: the tree ${tree} was changed`);
  for (const [p, before] of parentsBefore) check(JSON.stringify(readdirSync(p).sort()) === before, `build: something appeared beside the trees in ${p}: ${readdirSync(p).sort()}`);
  const roamDiff = snapDiff(roamBefore, roamList());
  const roamChanged = [...roamDiff.added, ...roamDiff.changed];
  console.log(`   %APPDATA%\\twinBASIC: ${roamBefore.size} files before; ${roamDiff.added.length} added, ${roamDiff.changed.length} changed or removed${roamChanged.length ? `: ${roamChanged.slice(0, 5).join(", ")}` : ""}`);
  check(!roamChanged.some((x) => /^addins[\\/]/i.test(x)), `build: something under %APPDATA%\\twinBASIC\\addins changed: ${roamChanged.filter((x) => /^addins[\\/]/i.test(x))}`);
});

// ---- build-out: where a build without --out puts its file ----------------------------------------------------------

await section("build-out", async () => {
  const lane = getLanes()[0];
  const samples = getTrees().filter((t) => t.group === "samples");
  const find = (re) => samples.find((t) => re.test(t.label));
  const picks = [[find(/^sample Sample 1\./), "win32"], [find(/^sample Sample 7\./), "win32"], [find(/^sample Sample 2\./), "win64"]];
  const base = mk(work, "bo");
  const sameFile = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  for (const [i, [t, arch]] of picks.entries()) {
    const L = (s) => `build-out ${t.label} ${arch}: ${s}`;
    const root = mk(base, String(i));
    const name = `proj${i}`;
    const folder = path.join(mk(root, "F"), name);
    cpSync(t.dir, folder, { recursive: true });
    const file = path.join(mk(root, "P"), `${name}.twinproj`);
    importProject(file, t.dir, { overwrite: true });
    const projName = String(readSettingsOf(t.dir)["project.name"]);
    const before = snap(root);
    const args = (target) => ["build", target, "--json", "--arch", arch, ...BUILD_TIMEOUT_ARGS, "--ide", lane.exe];
    const rf = sideRecord(await TL(args(folder), lane, "bo"), null, lane);
    const rp = sideRecord(await TL(args(file), lane, "bo"), null, lane);
    const { added, changed } = snapDiff(before, snap(root));
    check(rf.exit === 0 && rp.exit === 0 && !!rf.built && !!rp.built, L(`exit ${rf.exit} (folder) / ${rp.exit} (file), built ${rf.built} / ${rp.built}; ${rf.stderr} ${rp.stderr}`));
    if (!rf.built || !rp.built) continue;
    const baseName = path.basename(rp.built);
    check(new RegExp(`^${escapeRe(projName)}_${arch}\\.(exe|dll|ocx|twinpack)$`).test(baseName), L(`the built file is named ${baseName}, wanted ${projName}_${arch}.<extension>`));
    check(sameFile(rf.built, path.join(root, "F", "Build", baseName)), L(`the folder side built ${rf.built}, wanted ${path.join(root, "F", "Build", baseName)} (Build beside the folder)`));
    check(sameFile(rp.built, path.join(root, "P", "Build", baseName)), L(`the file side built ${rp.built}, wanted ${path.join(root, "P", "Build", baseName)}`));
    check(!!rf.run?.buildPath && sameFile(rf.run.buildPath, rf.built), L(`buildPath ${rf.run?.buildPath} is not the built file ${rf.built}`));
    const under = (side) => added.filter((x) => x.startsWith(`${side}/Build/`)).map((x) => x.slice(side.length + 1));
    const aF = under("F");
    const aP = under("P");
    check(added.length === aF.length + aP.length, L(`something was written outside Build: ${added.filter((x) => !x.startsWith("F/Build/") && !x.startsWith("P/Build/"))}`));
    check(aF.join("|") === aP.join("|") && aF.includes(`Build/${baseName}`), L(`what each side wrote differs: folder ${aF} / file ${aP}`));
    check(changed.length === 0, L(`existing files changed or were removed: ${changed}`));
    check(!existsSync(path.join(root, "F", `${name}.twinproj`)), L("the virtual path <parent>\\<folder>.twinproj was written"));
    const fp = renamed(compareFacts(rp.facts, rf.facts), "folder", "file");
    check(fp.length === 0 && rf.pkgSettings === rp.pkgSettings, L(`the built files differ: ${fp.join("; ")}${rf.pkgSettings === rp.pkgSettings ? "" : " (package Settings differ)"}`));
    // the packed file at the virtual path <parent>\<folder>.twinproj itself: its build puts the file exactly where the folder's build did
    const virt = `${folder}.twinproj`;
    importProject(virt, t.dir, { overwrite: true });
    const before2 = snap(root);
    const rv = sideRecord(await TL(args(virt), lane, "bo"), null, lane);
    const d2 = snapDiff(before2, snap(root));
    check(rv.exit === 0 && !!rv.built && sameFile(rv.built, rf.built), L(`the packed file at the virtual path: exit ${rv.exit}, built ${rv.built}; the folder's build was ${rf.built}`));
    check(d2.added.length === 0 && d2.changed.every((x) => x === `F/Build/${baseName}`), L(`the build at the virtual path wrote something else: added ${d2.added}, changed ${d2.changed}`));
    const vp = renamed(compareFacts(rf.facts, rv.facts ?? { name: null, size: null }), "virtual-path file", "folder");
    check(vp.length === 0 && rf.pkgSettings === rv.pkgSettings, L(`the build at the virtual path differs from the folder's: ${vp.join("; ")}${rf.pkgSettings === rv.pkgSettings ? "" : " (package Settings differ)"}`));
    console.log(`   ${t.label} ${arch}: Build\\${baseName} on both sides and at the virtual path; written: ${aF.join(", ")}`);
  }
  await leftovers("after build-out");
});

// ---- build --import ------------------------------------------------------------------------------------------------

await section("build-import", async () => {
  const lanes = getLanes();
  const trees = getTrees();
  const t1 = trees.find((t) => t.name.startsWith("s_Sample_1_"));
  const t2 = trees.find((t) => t.name.startsWith("s_Sample_2_"));
  // the bugs tree: the first of the docs repo's bugs trees (the unfiled ones first) that is not registrable and builds with exit 0; else static-ctor-args
  const bugTrees = [...trees.filter((t) => t.label.startsWith("bugs/") && !t.label.startsWith("bugs/filed/")), ...trees.filter((t) => t.label.startsWith("bugs/filed/"))];
  const registrable = (t) => {
    try {
      return /activex|\bdll\b|ocx|control/i.test(String(readSettingsOf(t.dir)["project.buildType"] ?? ""));
    } catch {
      return true;
    }
  };
  let bug = null;
  const pb = mk(work, "bimp-probe");
  let tried = 0;
  for (const c of bugTrees) {
    if (tried >= 8) break;
    if (registrable(c)) continue;
    tried++;
    const dir = path.join(pb, c.name);
    cpSync(c.dir, dir, { recursive: true });
    const out = path.join(pb, `out-${c.name}`);
    const r = sideRecord(await TL(["build", dir, "--json", "--out", out, ...BUILD_TIMEOUT_ARGS, "--ide", lanes[0].exe], lanes[0], "bi"), out, lanes[0]);
    console.log(`   bugs tree candidate ${c.label}: exit ${r.exit}`);
    if (r.exit === 0 && r.built) {
      bug = c;
      break;
    }
  }
  bug ??= trees.find((t) => t.label === "bugs/static-ctor-args") ?? bugTrees[0];
  check(!!t1 && !!t2 && !!bug, "build-import: a tree is missing (Sample 1, Sample 2 or a bugs tree)");
  const base = mk(work, "bimp");
  const outBase = mk(work, "bimp-out");
  const expBase = mk(work, "bimp-exp");
  await runLanes(lanes.slice(0, 3), [t1, t2, bug], async (t, lane) => {
    const L = (s) => `build-import ${t.label}: ${s}`;
    const root = mk(base, t.name);
    const dir = path.join(root, "src");
    cpSync(t.dir, dir, { recursive: true });
    const virt = `${dir}.twinproj`;
    const argFile = path.join(root, "arg.twinproj");
    const exp = path.join(expBase, `${t.name}.twinproj`);
    importProject(exp, dir, { overwrite: true });
    const expBytes = readFileSync(exp);
    let n = 0;
    const go = async (target, extra = []) => {
      const out = path.join(outBase, `${t.name}-${n++}`);
      const r = await TL(["build", target, "--json", "--arch", "win32", "--out", out, ...BUILD_TIMEOUT_ARGS, "--ide", lane.exe, ...extra], lane, "bi");
      return sideRecord(r, out, lane);
    };
    const builtNothing = (r) => !r.built && r.files.length === 0 && !r.run?.stub && !r.run?.compilerPid;
    const same = (a, b, what) => {
      const pr = sameResult(a, b);
      check(pr.length === 0, L(`${what}: ${pr.join("; ").slice(0, 600)}`));
    };
    // 0: the plain build of the folder: what the others are compared with
    const rb = await go(dir);
    check(!!rb.run, L(`the plain build gave no JSON (exit ${rb.exit}): ${rb.stderr}`));
    check(!existsSync(virt), L("the plain build wrote the virtual path"));
    // 1: --import writes the file, and the build is the plain build's
    const r1 = await go(dir, ["--import"]);
    check(existsSync(virt) && readFileSync(virt).equals(expBytes), L("the file at the virtual path is not importProject's output"));
    same(rb, r1, "--import's build differs from the plain build's");
    // 2: the same bytes there: not written again
    const m1 = statSync(virt).mtimeMs;
    const r2 = await go(dir, ["--import"]);
    check(statSync(virt).mtimeMs === m1 && readFileSync(virt).equals(expBytes), L(`a second run changed the file (mtime ${m1} -> ${statSync(virt).mtimeMs})`));
    same(rb, r2, "the second --import's build differs from the plain build's");
    // 3: a different file: refused with no compiler and nothing built, the file unchanged; --overwrite replaces it and builds
    writeFileSync(virt, "not the project");
    const old = new Date(Date.now() - 3 * 86400000);
    utimesSync(virt, old, old);
    const m3 = statSync(virt).mtimeMs;
    const r3 = await go(dir, ["--import"]);
    check(r3.exit === 2, L(`a differing file without --overwrite: exit ${r3.exit}, wanted 2`));
    check(readFileSync(virt, "utf8") === "not the project" && statSync(virt).mtimeMs === m3, L("a differing file was changed although --overwrite was not given"));
    check(builtNothing(r3), L(`a differing file without --overwrite still built or started something: built ${r3.built}, out files ${r3.files.map((f) => f.rel)}, stub ${r3.run?.stub}, pid ${r3.run?.compilerPid}`));
    console.log(`   ${t.label}: refused: ${r3.stderr || r3.run?.message || "(no message)"}`);
    const r4 = await go(dir, ["--import", "--overwrite"]);
    check(readFileSync(virt).equals(expBytes), L(`--overwrite did not replace the file (exit ${r4.exit})`));
    same(rb, r4, "--import --overwrite's build differs from the plain build's");
    // 4: a .twinproj argument: nothing is written, and the build is the plain build's
    importProject(argFile, dir, { overwrite: true });
    rmSync(virt);
    const r5b = await go(argFile);
    const before = snap(root);
    const r5 = await go(argFile, ["--import"]);
    const d5 = snapDiff(before, snap(root));
    check(d5.added.length === 0 && d5.changed.length === 0, L(`build <file> --import wrote something: ${[...d5.added, ...d5.changed]}`));
    same(r5b, r5, "build <file> --import differs from the plain build of the file");
    const r5o = await go(argFile, ["--import", "--overwrite"]);
    const d5o = snapDiff(before, snap(root));
    check(d5o.added.length === 0 && d5o.changed.length === 0, L(`build <file> --import --overwrite wrote something: ${[...d5o.added, ...d5o.changed]}`));
    same(r5b, r5o, "build <file> --import --overwrite differs from the plain build of the file");
    // 5: --overwrite alone
    for (const target of [dir, argFile]) {
      const r6 = await go(target, ["--overwrite"]);
      check(r6.exit === 2 && !existsSync(virt) && builtNothing(r6), L(`--overwrite alone on ${path.basename(target)}: exit ${r6.exit}, wanted 2 with nothing written or built`));
    }
    console.log(`   ${t.label}: build --import checked (exit of the plain build ${rb.exit}, built ${rb.built ? path.basename(rb.built) : "nothing"})`);
  });
  await leftovers("after build-import");
});

// ---- the end --------------------------------------------------------------------------------------------------

const left = await processesUnder(copyRoot);
check(left.length === 0, `processes left under the install copy: ${JSON.stringify(left)}`);
await leftovers("at the end");
console.log(`\n${checks - failures} of ${checks} checks passed`);
process.exit(failures ? 1 : 0);
