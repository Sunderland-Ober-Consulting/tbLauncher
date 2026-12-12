// Native parity step 4: `tblaunch run --tests [--only]` (contract version 12), against `tbrun --tests`.
//
//   LR_PREFIX=lr-r46a node phase3/np4-tests-check.mjs [--tblaunch <exe>] [--ide <twinBASIC.exe>] [--arch win32|win64]
//                                                    [--section <regex>] [--only <regex>] [--jobs N] [--out <json>]
//
// Sections (--section picks by name; --only picks inside a section by the case's label):
//   fixture   phase3/np4-fixture (unit cases of every kind, compile cases that pass and fail, a case that never returns
//             followed by two), phase3/np4-fixture-errors (a compile error) and phase3/np4-fixture-package (package cases,
//             contract 19: rows of an embedded package that does not compile, cases that pass, fail and are pinned to one
//             architecture): whole runs on both architectures, --only subsets, and the text output, each against
//             tbrun --tests --json / text on the same folder; the text output's standard error is compared without
//             tblaunch's two version notes (a beta not in CHECKED_BETAS, a version not read), which tbrun never prints,
//             and a check of its own wants the note exactly when the install's beta is not in the list;
//   refusals  the command lines tbrun refuses and tblaunch must (exit 2, the same first line; nothing started);
//   packed    the same fixture as a packed .twinproj (tblaunch pack): the result is the folder's result, and a damaged file
//             is a refusal; tbrun takes no project file, so the folder run is the oracle;
//   packages  the docs repo's package test projects (test/package-tests/*), staged as scripts/package_tests.mjs stages them
//             with the package embedded (from the cache package_tests.mjs fills), a whole run on each architecture the
//             package is tested on, and each package's compile/ project; a package with a case that never returns is run
//             with --only of the others, as package_tests does; and --only on a few cases of each; a package that does
//             not compile (compile/ only, no project) has its compile project run; each with the package's limits on
//             both sides (tblaunch --harness <docs>/test/harness.json --package <pkg>; tbrun the entry as its options);
//             the packages in the docs repo's ALL_PACKAGES_SKIP (lib/package-tests.mjs: GdiPlus) are left out, as
//             package_tests --all-packages leaves them out;
//   bugs      the bugs/ entries of mode "test": the same, and the lines their repro.json expects;
//   drift     tools/tests-drift-check.mjs: the modifier list and the finder over every test tree;
//   llvm      phase3/np4-llvm-fixture with LLVM in it: compiled with LLVM on the machine's licence (tbrun's result), and the
//             Community licence's refusal (--community) by options, settings and attribute, before any case is evaluated.
// Every tblaunch run here has no dialog closer (the case drives its own dialogs) and a TEMP of the length tbrun's has.
// The cases of the packages and the bugs are compared as tbrun gives them: exit code, name, pass, detail and timedOut, in order,
// and the diagnostics against rows. tblaunch is started only through runTblaunch (a private desktop) on a private copy of the
// install; tbrun starts its own IDE on a private desktop. Exit 0 every check passed, 1 one failed, 2 the harness failed.

import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { CHECKED_BETAS, DOCS, LR, installExe, makeCopy, runTblaunch, useTblaunch } from "../phase2/lib.mjs";

const { values } = parseArgs({
  options: {
    tblaunch: { type: "string" },
    ide: { type: "string" },
    arch: { type: "string" },
    section: { type: "string" },
    only: { type: "string" },
    jobs: { type: "string", default: "4" },
    repeat: { type: "string", default: "1" },
    cases: { type: "string" },
    out: { type: "string" },
    help: { type: "boolean", short: "h", default: false },
  },
});
if (values.help) {
  console.log(
    "usage: node phase3/np4-tests-check.mjs [--tblaunch <exe>] [--ide <twinBASIC.exe>] [--arch win32|win64] [--section <regex>] [--only <regex>] [--jobs N] [--out <json>]\nExit codes: 0 every check passed, 1 one failed, 2 the harness failed",
  );
  process.exit(0);
}
if (values.arch && values.arch !== "win32" && values.arch !== "win64") {
  console.error("np4-tests-check: --arch is win32 or win64");
  process.exit(2);
}
if (values.tblaunch) useTblaunch(path.resolve(values.tblaunch));
const PFX = process.env.LR_PREFIX ?? "lr-np4";
const work = path.join(os.tmpdir(), `${PFX}-np4-check`);
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const TMPDIR = path.join(os.tmpdir(), "np4-tmp-00001");
mkdirSync(TMPDIR, { recursive: true });
const ide = makeCopy(installExe(values.ide), `${PFX}-np4-ide`);
const sectionRe = values.section ? new RegExp(values.section, "i") : null;
const onlyRe = values.only ? new RegExp(values.only, "i") : null;
const archs = values.arch ? [values.arch] : ["win32", "win64"];
const jobs = Math.max(1, Number(values.jobs) || 4);
const TBRUN = path.join(DOCS, "scripts", "tbrun.mjs");
const docsUrl = (rel) => pathToFileURL(path.join(DOCS, rel)).href;

// tblaunch's notes about the compiler's version (CompilerVersion.NoteFor), which tbrun never prints: the two forms,
// matched whole, naming the checked list lib.mjs has (CompilerVersion's own; ws-check matches the same text). The text
// checks drop them from tblaunch's standard error, so that a beta not yet in the list fails none of them; the check
// "fixture text output: the version note" says whether the note is there exactly when the install's beta is unlisted.
// A note is a line of its own, "tblaunch: note: <note>"; up to tblaunch 19.0 only the first note of a run had the
// prefix and a later one was a bare line, so the prefix is optional (a bare line that is exactly a version note is one).
const BETAS_TEXT = CHECKED_BETAS.join(", ");
const NOTE_UNCHECKED = new RegExp(`^(?:tblaunch: note: )?the compiler is twinBASIC v(\\S+), BETA (\\S+), which this tblaunch was not checked against \\(BETA ${BETAS_TEXT}\\): its protocol may differ, and the result needs checking$`);
const NOTE_NOT_READ = new RegExp(`^(?:tblaunch: note: )?the compiler's version was not read, so it is not known whether it is a build this tblaunch was checked against \\(BETA ${BETAS_TEXT}\\)$`);
const ideBeta = String((await import(docsUrl("scripts/lib/tb-install.mjs"))).buildNumber(ide) ?? "?");
/** tblaunch's standard error without its version notes, and the notes. */
function splitVersionNotes(stderr) {
  const kept = [];
  const notes = [];
  for (const line of stderr.split(/\r?\n/)) {
    const m = NOTE_UNCHECKED.exec(line);
    if ((m && m[2] === m[1].split(".").pop() && !CHECKED_BETAS.includes(m[2])) || NOTE_NOT_READ.test(line)) notes.push(line);
    else kept.push(line);
  }
  return { text: kept.join("\n"), notes };
}
/** What is wrong with a text run's version notes: one naming the install's beta when it is unlisted, else none. */
function versionNoteProblem(r) {
  const { notes } = splitVersionNotes(r.stderr);
  if (CHECKED_BETAS.includes(ideBeta)) return notes.length === 0 ? null : `a version note, and BETA ${ideBeta} is checked: ${notes[0]}`;
  if (notes.length !== 1) return `${notes.length} version notes, want 1`;
  const m = NOTE_UNCHECKED.exec(notes[0]);
  return m && m[2] === ideBeta ? null : `the note does not name BETA ${ideBeta}: ${notes[0]}`;
}

const results = [];
let failures = 0;
function check(name, ok, detail = "") {
  if (!ok) failures++;
  results.push({ name, ok, detail });
  console.log(`${ok ? "ok    " : "FAIL  "}${name}${detail ? `  -- ${detail}` : ""}`);
}
const wanted = (section, label) => (!sectionRe || sectionRe.test(section)) && (!onlyRe || onlyRe.test(label));

// ---- running the two tools

let seq = 0;
// A package's test project runs with that package's limits on both sides (`pkg`): tblaunch is given the docs repo's
// harness file and the package (--harness, --package: it resolves the entry itself), tbrun the entry as its options, as
// the docs repo's scripts/package_tests.mjs passes them (packageTimeoutArgs, all but compilerRun and exeRun, which the
// case's --timeout is). A variable wins on both sides. The fixture and the bugs have no package.
const HARNESS = path.join(DOCS, "test", "harness.json");
const { packageTimeoutArgs } = await import(docsUrl("scripts/lib/harness-settings.mjs"));

/** tblaunch run --tests --json on a folder or a project file. */
async function tl(tree, arch, { only, timeout = 10, extra = [], text = false, noTests = false, pkg } = {}) {
  const args = ["run", tree, ...(noTests ? [] : ["--tests"]), "--arch", arch, "--ide", ide, "--compiler-run-timeout", String(timeout), ...extra];
  if (pkg !== undefined) args.push("--harness", HARNESS, "--package", pkg);
  if (!text) args.push("--json");
  if (only !== undefined) args.push("--only", only);
  // dialogs: false. The launcher's dialog closer (every 250 ms) would race a case that operates a dialog itself
  // (VBComDlg, TBMANLIB_Dialog), and tbrun's IDE has no such closer for the compiler.
  // TEMP as long as the one tbrun's IDE gives its compiler (<temp>\tbbuild-tmp-<slot>, 13 characters after <temp>\):
  // a case such as tbFileSysTools' GetRelativePath_Base300 builds a path from it and its result depends on its length.
  const r = await runTblaunch(args, { tag: `np4-${seq++}`, dialogs: false, env: { TEMP: TMPDIR, TMP: TMPDIR } });
  let json = null;
  if (!text) {
    try {
      json = JSON.parse(r.stdout).runs[0];
    } catch {
      /* a refusal prints no JSON */
    }
  }
  return { code: r.code, stdout: r.stdout, stderr: r.stderr, json, cases: json?.run?.tests ?? null, rows: json?.rows ?? null };
}

/** tbrun --tests (--json) on a folder. */
function tr(tree, arch, { only, timeout = 10, extra = [], text = false, pkg } = {}) {
  const args = [TBRUN, tree, "--tests", "--arch", arch, "--ide", ide, "--timeout", String(timeout), ...extra];
  if (pkg !== undefined) args.push(...packageTimeoutArgs(pkg, { skip: ["compilerRun", "exeRun"] }));
  if (!text) args.push("--json");
  if (only !== undefined) args.push("--only", only);
  return new Promise((resolve) => {
    const p = spawn(process.execPath, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => {
      stdout += d;
    });
    p.stderr.on("data", (d) => {
      stderr += d;
    });
    p.on("close", (code) => {
      let json = null;
      if (!text) {
        try {
          json = JSON.parse(stdout);
        } catch {
          /* a refusal prints no JSON */
        }
      }
      resolve({ code, stdout, stderr, json, cases: json?.cases ?? null, rows: json?.diagnostics ?? null });
    });
  });
}

/** A bounded pool: runs fn over items, `jobs` at a time, results in order. */
async function pool(items, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(jobs, items.length) }, async () => {
      for (;;) {
        const i = next++;
        if (i >= items.length) return;
        try {
          out[i] = await fn(items[i], i);
        } catch (e) {
          out[i] = { error: String(e?.message ?? e) };
        }
      }
    }),
  );
  return out;
}

const norm = (c) => ({ name: c.name, pass: !!c.pass, detail: c.detail ?? "", ...(c.timedOut ? { timedOut: true } : {}) });
const lineOf = (c) => `${c.pass ? "PASS" : "FAIL"} ${c.name}${c.detail ? `: ${c.detail}` : ""}`;

/**
 * A TB5073 row lists its candidates (`Could be: [Procedure] A.x [Procedure] B.x`) in an order the compiler chooses, and
 * on win64 the order differs between hosts for the same project (tsPwGen's compile project: tblaunch and tbrun each give
 * the same order in 5 of 5 runs, and win32 gives one order for both; the project id is not the cause). The list is
 * compared as a set.
 */
function sortCandidates(row) {
  const at = typeof row === "string" ? row.indexOf("Could be: ") : -1;
  if (at < 0) return row;
  const head = row.slice(0, at + 10);
  return head + row.slice(at + 10).split(/(?=\[[A-Za-z ]+\] )/).map((s) => s.trim()).sort().join(" ");
}

/** The two results compared: exit code, the cases in order, the diagnostics. Returns "" when equal, else why. */
function diff(a, b) {
  if (a.error || b.error) return `could not run: ${a.error ?? ""} ${b.error ?? ""}`;
  if (a.code !== b.code) {
    const head = (r) => (r.stderr.trim() || r.stdout.trim()).split(/\r?\n/).slice(0, 2).join(" | ").slice(0, 300);
    return `exit ${a.code} against tbrun's ${b.code}\n      tblaunch: ${head(a)}\n      tbrun:    ${head(b)}`;
  }
  if (!a.cases || !b.cases) return a.cases || b.cases ? "one of them printed no cases" : "";
  const x = a.cases.map(norm);
  const y = b.cases.map(norm);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (JSON.stringify(x[i]) !== JSON.stringify(y[i])) {
      return `case ${i + 1} of ${x.length}/${y.length}:\n      tblaunch: ${x[i] ? lineOf(x[i]) : "(none)"}\n      tbrun:    ${y[i] ? lineOf(y[i]) : "(none)"}`;
    }
  }
  if (JSON.stringify(a.rows?.map(sortCandidates)) !== JSON.stringify(b.rows?.map(sortCandidates))) return `diagnostics differ:\n      tblaunch: ${JSON.stringify(a.rows).slice(0, 300)}\n      tbrun:    ${JSON.stringify(b.rows).slice(0, 300)}`;
  return "";
}

/** Runs both on a tree and checks them equal; returns {a, b}. */
async function both(label, tree, arch, opts = {}) {
  const repeat = Math.max(1, Number(values.repeat) || 1);
  if (repeat > 1) {
    // --repeat N: one tool at a time, tblaunch then tbrun, N times; the check passes when every pair is equal
    // (used to tell a difference of the tools from a case that is flaky in both)
    const stats = { tl: new Map(), tr: new Map() };
    let last;
    let bad = 0;
    for (let i = 0; i < repeat; i++) {
      const a = await tl(tree, arch, opts);
      const b = await tr(tree, arch, opts);
      last = { a, b };
      if (diff(a, b) !== "") bad++;
      for (const [k, r] of [["tl", a], ["tr", b]]) {
        for (const c of r.cases ?? []) {
          const s = stats[k].get(c.name) ?? { pass: 0, fail: 0, details: new Set() };
          if (c.pass) s.pass++;
          else {
            s.fail++;
            s.details.add((c.detail ?? "").slice(0, 160));
          }
          stats[k].set(c.name, s);
        }
        if (!r.cases) stats[k].set(`(exit ${r.code})`, { pass: 0, fail: 1, details: new Set([(r.stderr || r.stdout).trim().slice(0, 160)]) });
      }
    }
    const lines = [];
    for (const [n, s] of stats.tl) {
      const t = stats.tr.get(n) ?? { pass: 0, fail: 0 };
      if (s.fail || t.fail) lines.push(`${n}: tblaunch ${s.pass} pass/${s.fail} fail, tbrun ${t.pass} pass/${t.fail} fail${s.fail ? `  [tl: ${[...s.details][0]}]` : ""}${t.fail && t.details ? `  [tr: ${[...t.details][0]}]` : ""}`);
    }
    for (const [n, t] of stats.tr) if (!stats.tl.has(n)) lines.push(`${n}: only tbrun: ${t.pass} pass/${t.fail} fail`);
    check(label, bad === 0, `${repeat} run(s) of each, ${bad} differ${lines.length ? `\n      ${lines.join("\n      ")}` : ""}`);
    return last;
  }
  let [a, b] = await Promise.all([tl(tree, arch, opts), tr(tree, arch, opts)]);
  let d = diff(a, b);
  let flake = "";
  if (d !== "") {
    // an IDE that fails to start under load is the oracle's known flake: one more run of both, and the first difference is said
    flake = `; the first run differed (${d.split("\n")[0]})`;
    [a, b] = await Promise.all([tl(tree, arch, opts), tr(tree, arch, opts)]);
    d = diff(a, b);
  }
  check(label, d === "", d || `exit ${a.code}, ${a.cases?.length ?? 0} case(s)${flake}`);
  return { a, b };
}

// ---- 1. the fixture

const FIXTURE = path.join(LR, "phase3", "np4-fixture");
const FIXTURE_ERR = path.join(LR, "phase3", "np4-fixture-errors");
// It embeds Packages/Np4BadPackage, which reports TB5079 at Libs/Broken.twin line 6 on both architectures and at line 9
// on win64 alone.
const FIXTURE_PKG = path.join(LR, "phase3", "np4-fixture-package");

async function fixtureSection() {
  const items = [];
  for (const arch of archs) {
    // The whole fixture ends in the case that never returns: 3 s each (the limit) and two "not run"
    items.push([`fixture whole ${arch}`, FIXTURE, arch, { timeout: 3 }]);
    items.push([`fixture-errors whole ${arch}`, FIXTURE_ERR, arch, { timeout: 3 }]);
    items.push([`fixture-package whole ${arch}`, FIXTURE_PKG, arch, {}]);
    // the pinned cases, by name: a caller that runs a pinned case on its architecture alone passes --only
    items.push([`fixture-package --only pinned ${arch}`, FIXTURE_PKG, arch, { only: "PkgRow_PinnedWin64,PkgRow_PinnedWin32" }]);
  }
  const first = archs[0];
  items.push(
    [`fixture --only compile case`, FIXTURE, first, { only: "CleanLine_None" }],
    [`fixture --only failing compile case`, FIXTURE, first, { only: "CleanLine_ExpectsError,CleanLine_ExpectsTwoCodes" }],
    [`fixture --only unit cases (padded, repeated)`, FIXTURE, first, { only: " BasicCases.Passes , BasicCases.FailsAreEqual,BasicCases.Passes,SecondFixture.OnTheSameLine" }],
    [`fixture --only all pass`, FIXTURE, first, { only: "BasicCases.Passes,SecondFixture.OnTheSameLine,SecondFixture.TwoAttributes,CleanLine_None,lower_case_keyword,Spaced" }],
    [`fixture --only the hang`, FIXTURE, first, { only: "Hang.Spins,Hang.AfterOne", timeout: 2 }],
    [`fixture --only after the hang`, FIXTURE, first, { only: "Hang.AfterOne,Hang.AfterTwo" }],
    [`fixture-errors --only unit case`, FIXTURE_ERR, first, { only: "ErrorCases.One" }],
    [`fixture-errors --only compile cases`, FIXTURE_ERR, first, { only: "Undefined_ExpectsError,Undefined_ExpectsNone,CleanLine_None,Undefined_ExpectsWrongCode" }],
    [`fixture-package --only package and own cases`, FIXTURE_PKG, first, { only: "Own_Error,PkgRow_WrongCode,PkgRow_Passes,PackageUnitCases.NotRun" }],
  );
  const todo = items.filter(([label]) => wanted("fixture", label));
  await pool(todo, ([label, tree, arch, opts]) => both(label, tree, arch, opts));

  // the exact outcomes the plan lists, on tblaunch's own result (not only "equal to tbrun's")
  if (wanted("fixture", "expectations")) {
    const r = await tl(FIXTURE, first, { timeout: 3 });
    const by = new Map((r.cases ?? []).map((c) => [c.name, c]));
    const has = (name, pass, re) => {
      const c = by.get(name);
      return !!c && c.pass === pass && (re ? re.test(c.detail) : true);
    };
    check("expect: pass", has("BasicCases.Passes", true));
    check("expect: failed AreEqual", has("BasicCases.FailsAreEqual", false, /ASSERTION FAILED: the two values are not equal\./));
    check("expect: Inconclusive", has("BasicCases.IsInconclusive", false, /\[INCONCLUSIVE\] not decided/));
    check("expect: Err.Raise 5", has("BasicCases.RaisesError5", false, /runtime error 5: Invalid procedure call/));
    check("expect: access violation", has("BasicCases.AccessViolation", false, /NATIVE EXCEPTION: ACCESS_VIOLATION/) && !/\(line /.test(by.get("BasicCases.AccessViolation")?.detail ?? ""));
    check("expect: assertion under On Error Resume Next", has("BasicCases.AssertUnderResumeNext", false, /ASSERTION FAILED/));
    check("expect: a case after the access violation runs", has("BasicCases.PassesAfterTheOthers", true));
    check("expect: the hang is 'no answer' with timedOut", by.get("Hang.Spins")?.timedOut === true && /^no answer from the compiler after 3 s$/.test(by.get("Hang.Spins")?.detail ?? ""));
    check("expect: two 'not run' after the hang", has("Hang.AfterOne", false, /^not run: Hang\.Spins did not return$/) && has("Hang.AfterTwo", false, /^not run: Hang\.Spins did not return$/));
    check("expect: [TestCase(False)] and an unmarked Sub are no case", !by.has("BasicCases.SwitchedOff") && !by.has("BasicCases.NotACase") && !by.has("NotAFixture.Helper"));
    check("expect: compile cases first", (r.cases ?? []).slice(0, 6).every((c) => !c.name.includes(".")) && (r.cases ?? [])[6]?.name === "BasicCases.Passes");
    // --json: the failure is the object's message and standard error is empty (contract section 3); the text mode has the line
    // failed is true for exit 7 (contract 3.2: exactly when exit is 2 or more, from the contract after 12)
    check("expect: exit 7, message, failed", r.code === 7 && r.stderr.trim() === "" && r.json?.failed === true && r.json?.message === "11 of 18 cases failed.", `exit ${r.code} ${r.json?.message}`);
    check("expect: json shape", r.json?.run && Object.keys(r.json.run).join() === "tests" && r.json.buildLog === undefined && r.json.phases?.compilerRun !== undefined);
    const ok = await tl(FIXTURE, first, { only: "BasicCases.Passes,CleanLine_None" });
    check("expect: all passing is exit 0, no failure line", ok.code === 0 && ok.cases?.length === 2 && ok.json?.message === null && !/failed/.test(ok.stderr), `exit ${ok.code} ${ok.stderr.trim()}`);
    const one = await tl(FIXTURE, first, { only: "BasicCases.FailsAreEqual", text: true });
    check("expect: text mode '1 of 1 case failed.' on standard error", one.code === 7 && /^tblaunch: 1 of 1 case failed\.$/m.test(one.stderr) && /^FAIL BasicCases\.FailsAreEqual: ASSERTION FAILED/.test(one.stdout), one.stderr.trim());
    const two = await tl(FIXTURE, first, { only: "BasicCases.FailsAreEqual,BasicCases.Passes", text: true });
    check("expect: text mode '1 of 2 cases failed.'", two.code === 7 && /^tblaunch: 1 of 2 cases failed\.$/m.test(two.stderr), two.stderr.trim());
    const err = await tl(FIXTURE_ERR, first, {});
    check("expect: compile errors judge the compile cases and run no Sub", err.code === 7 && err.cases?.[0]?.pass === true && err.cases?.[1]?.pass === false && err.cases?.slice(4).every((c) => /^not run: the project has compile errors$/.test(c.detail)), `${err.cases?.length} case(s)`);
  }

  // package cases (contract 19): tblaunch's own lines on each architecture, word for word
  for (const arch of archs) {
    if (!wanted("fixture", `package expectations ${arch}`)) continue;
    const r = await tl(FIXTURE_PKG, arch, {});
    const got = (r.cases ?? []).map(lineOf);
    const want = [
      "PASS PkgRow_Passes",
      "PASS PkgRow_AnyCaseAndZeros",
      "FAIL PkgRow_WrongCode: expected TB4999 on Libs/Broken.twin line 6, got TB5079",
      "FAIL PkgRow_CleanLine: expected TB5079 on Libs/Broken.twin line 7, got none",
      "FAIL PkgRow_NoSuchFile: expected TB5079 on Libs/Missing.twin line 6, got none",
      "FAIL PkgRow_WithoutItsFolder: expected TB5079 on Broken.twin line 6, got none",
      // pinned to win64, judged on win32 too: its row is not there
      arch === "win64" ? "PASS PkgRow_PinnedWin64" : "FAIL PkgRow_PinnedWin64: expected TB5079 on Libs/Broken.twin line 9, got none",
      "PASS PkgRow_PinnedWin32",
      // the project's own row is not a package's
      "FAIL PkgRow_TheProjectsOwnRow: expected TB5079 on Cases/PackageCases.twin line 20, got none",
      "PASS Own_Error",
      "PASS Own_PackageFormOnACodeLine",
      "FAIL PackageUnitCases.NotRun: not run: the project has compile errors",
    ];
    const same = JSON.stringify(got) === JSON.stringify(want);
    const firstDiff = want.findIndex((w, i) => got[i] !== w);
    check(`expect: package cases on ${arch} (two malformed lines are no case)`, same && r.code === 7, same ? `exit ${r.code}, ${got.length} case(s)` : `line ${firstDiff + 1}: got ${JSON.stringify(got[firstDiff] ?? null)}, want ${JSON.stringify(want[firstDiff] ?? null)}`);
  }

  // text mode: the lines and the failure line, tbrun's words
  if (wanted("fixture", "text")) {
    // standard output as it is; standard error without tblaunch's version notes (splitVersionNotes), each tool's prefix off
    const textCheck = (name, x, y) => {
      const linesX = x.stdout.replace(/\r\n/g, "\n").split("\n");
      const linesY = y.stdout.replace(/\r\n/g, "\n").split("\n");
      const out = linesX.join("\n") === linesY.join("\n");
      const at = linesX.findIndex((l, i) => l !== linesY[i]);
      const k = at < 0 ? linesX.length : at;
      const errX = splitVersionNotes(x.stderr).text.trim().replace(/^tblaunch: /, "");
      const errY = y.stderr.trim().replace(/^tbrun: /, "");
      const detail = !out ? `stdout differs at line ${k + 1}: ${JSON.stringify((linesX[k] ?? null)?.slice(0, 200) ?? null)}, tbrun ${JSON.stringify((linesY[k] ?? null)?.slice(0, 200) ?? null)}` : x.code !== y.code ? `exit ${x.code}, tbrun ${y.code}` : errX !== errY ? `stderr ${JSON.stringify(errX.slice(0, 200))}, tbrun ${JSON.stringify(errY.slice(0, 200))}` : `exit ${x.code}`;
      check(name, x.code === y.code && out && errX === errY, detail);
    };
    const [a, b] = await Promise.all([tl(FIXTURE, first, { timeout: 3, text: true }), tr(FIXTURE, first, { timeout: 3, text: true })]);
    textCheck("fixture text output", a, b);
    const [c, d] = await Promise.all([tl(FIXTURE_ERR, first, { text: true }), tr(FIXTURE_ERR, first, { text: true })]);
    textCheck("fixture-errors text output (diagnostics)", c, d);
    const [e, f] = await Promise.all([tl(FIXTURE_PKG, first, { text: true }), tr(FIXTURE_PKG, first, { text: true })]);
    textCheck("fixture-package text output (package cases, the package's rows)", e, f);
    const notes = [a, c, e].map(versionNoteProblem);
    const listed = CHECKED_BETAS.includes(ideBeta);
    check(`fixture text output: the version note (BETA ${ideBeta} ${listed ? "is checked: none" : `is not in ${BETAS_TEXT}: one, naming it`})`, notes.every((p) => p === null), notes.map((p, i) => (p ? `run ${i + 1}: ${p}` : "")).filter(Boolean).join("; "));
  }
}

// ---- 2. refusals

/** A tree with the fixture-errors Settings and the given sources. */
function tree(name, files) {
  const dir = path.join(work, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(path.join(dir, "Sources"), { recursive: true });
  cpSync(path.join(FIXTURE_ERR, "Settings"), path.join(dir, "Settings"));
  for (const [rel, text] of Object.entries(files)) {
    const out = path.join(dir, "Sources", ...rel.split("/"));
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, text.replace(/\n/g, "\r\n"));
  }
  return dir;
}

/** The first line of a refusal, without the tool's name: "tblaunch: x" and "tbrun --tests: y" and "tbrun: z". */
const firstLine = (s) =>
  s
    .trim()
    .split(/\r?\n/)[0]
    .replace(/^tblaunch: /, "")
    .replace(/^tbrun --tests/, "--tests")
    .replace(/^tbrun: /, "");
/** The lines of a refusal after the first, as far as the case list goes (tbrun prints a usage text after an option's). */
const problemLines = (s) => (/^(tblaunch: |tbrun )--tests:$/m.test(s) ? s.trim().split(/\r?\n/).filter((l) => /^ {2}\S/.test(l)) : []);

async function refusalsSection() {
  const startup = "Module Startup\n  Public Sub Main()\n  End Sub\nEnd Module\n";
  const T = (name, files) => tree(name, { "Startup.twin": startup, ...files });
  const fx = (body) => `[TestFixture]\nModule M\n${body}\nEnd Module\n`;
  const cases = [
    ["--exe with --tests", FIXTURE, { extra: ["--exe"], tbrunExtra: ["--exe"] }],
    ["--only without --tests", FIXTURE, { noTests: true, only: "BasicCases.Passes" }],
    ["a Function marked [TestCase]", T("ref-function", { "A.twin": fx("[TestCase]\nFunction F() As Long\nEnd Function") })],
    ["a [TestCase] Sub with parameters", T("ref-params", { "A.twin": fx("[TestCase]\nSub S(ByVal x As Long)\nEnd Sub") })],
    ["a [TestCase] outside a [TestFixture] Module", T("ref-nofixture", { "A.twin": "Module M\n[TestCase]\nSub S()\nEnd Sub\nEnd Module\n" })],
    ["a [TestCase] on a variable", T("ref-notsub", { "A.twin": fx("[TestCase]\nDim x As Long") })],
    ["four problems at once", T("ref-four", { "A.twin": fx("[TestCase]\nFunction F() As Long\nEnd Function\n[TestCase]\nSub S(a)\nEnd Sub\n[TestCase]\nDim x As Long"), "B.twin": "[TestCase]\nSub Out()\nEnd Sub\n" })],
    ["no case at all", T("ref-none", {})],
    ["no case, only a plain comment", T("ref-comment", { "A.twin": "' CASE nothing\n' CASE A1 none\nRem [TestCase]\n" })],
    ["--only names nothing", FIXTURE, { only: "Nope.Missing" }],
    ["--only names two unknown and one known (repeated)", FIXTURE, { only: "Nope.A,BasicCases.Passes,Nope.B,Nope.A" }],
    ["--only with an empty name", FIXTURE, { only: "BasicCases.Passes,,CleanLine_None" }],
    ["--only is case sensitive", FIXTURE, { only: "basiccases.passes" }],
    ["--only matches a compile case's name only exactly", FIXTURE, { only: "CleanLine_" }],
    ["--only names a malformed package case (two codes), which is no case", FIXTURE_PKG, { only: "PkgRow_Passes,PkgRow_TwoCodes,PkgRow_NoLine" }],
  ];
  const todo = cases.filter(([label]) => wanted("refusals", label));
  await pool(todo, async ([label, dir, o = {}]) => {
    const a = await tl(dir, archs[0], { only: o.only, extra: o.extra ?? [], noTests: o.noTests });
    // tbrun with the same options
    const targs = [TBRUN, dir, "--arch", archs[0], "--ide", ide, "--json"];
    if (!o.noTests) targs.push("--tests");
    for (const e of o.tbrunExtra ?? []) targs.push(e);
    if (o.only !== undefined) targs.push("--only", o.only);
    const b = await new Promise((resolve) => {
      const p = spawn(process.execPath, targs, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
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
    const same = a.code === 2 && b.code === 2 && firstLine(a.stderr) === firstLine(b.stderr) && JSON.stringify(problemLines(a.stderr)) === JSON.stringify(problemLines(b.stderr)) && a.stdout === "" && b.stdout === "";
    check(`refusal: ${label}`, same, same ? firstLine(a.stderr) : `\n      tblaunch: exit ${a.code} ${JSON.stringify(a.stderr.trim().slice(0, 300))}\n      tbrun:    exit ${b.code} ${JSON.stringify(b.stderr.trim().slice(0, 300))}`);
  });
}

// ---- 3. a packed project

async function packedSection() {
  const first = archs[0];
  const pack = async (folder, name) => {
    const file = path.join(work, `${name}.twinproj`);
    rmSync(file, { force: true });
    const r = await runTblaunch(["pack", folder, file], { tag: `np4-pack-${seq++}` });
    if (r.code !== 0) throw new Error(`tblaunch pack ${folder}: exit ${r.code} ${r.stderr}`);
    return file;
  };
  const clean = await pack(FIXTURE, "fixture-packed");
  const errs = await pack(FIXTURE_ERR, "fixture-errors-packed");
  const subsets = [
    ["packed fixture whole (the hang last)", clean, FIXTURE, { timeout: 3 }],
    ["packed fixture --only", clean, FIXTURE, { only: "BasicCases.Passes,BasicCases.FailsAreEqual,CleanLine_None,CleanLine_ExpectsCode,SecondFixture.OnTheSameLine" }],
    ["packed fixture-errors whole", errs, FIXTURE_ERR, {}],
  ];
  await pool(subsets.filter(([label]) => wanted("packed", label)), async ([label, proj, folder, opts]) => {
    const [a, b] = await Promise.all([tl(proj, first, opts), tl(folder, first, opts)]);
    const d = diff(a, b);
    check(`${label} = the folder's result`, d === "" && a.cases !== null, d || `exit ${a.code}, ${a.cases?.length} case(s)`);
  });
  // refusals on a packed project
  const bad = path.join(work, "damaged.twinproj");
  const bytes = readFileSync(clean);
  writeFileSync(bad, bytes.subarray(0, Math.floor(bytes.length / 3)));
  const junk = path.join(work, "junk.twinproj");
  writeFileSync(junk, "this is not a project file\n");
  const nocase = path.join(work, "nocase.twinproj");
  const noCaseDir = tree("packed-nocase", { "Startup.twin": "Module Startup\n  Public Sub Main()\n  End Sub\nEnd Module\n" });
  const nocaseFile = await pack(noCaseDir, "nocase");
  void nocase;
  const refuse = async (label, proj, only, re) => {
    if (!wanted("packed", label)) return;
    const r = await tl(proj, first, { only });
    check(`packed refusal: ${label}`, r.code === 2 && re.test(r.stderr) && r.stdout === "", `exit ${r.code} ${r.stderr.trim().slice(0, 200)}`);
  };
  await refuse("a damaged file", bad, undefined, /is damaged or is not a project file/);
  await refuse("a file that is not a project", junk, undefined, /is damaged or is not a project file: Bad magic/);
  await refuse("a project with no case", nocaseFile, undefined, /^tblaunch: --tests: Sources\/ holds no \[TestCase\] Sub in a \[TestFixture\] Module/);
  await refuse("--only names nothing", clean, "Nope.Missing", /^tblaunch: --tests --only: no such case: Nope\.Missing/);
  await refuse("a project that is not there", path.join(work, "no-such.twinproj"), undefined, /^tblaunch: no such project: /);
}

// ---- 4. the package test projects

async function packagesSection() {
  const { ALL_PACKAGES_SKIP, packageTestNames, compileOnlyNames, packageVersion, readExpect, templateSettings, testSettings, testSources, compileSources, COMPILE_DIR, RESOURCES_DIR, resourceFiles } = await import(docsUrl("lib/package-tests.mjs"));
  const { embeddedPackages } = await import(docsUrl("scripts/lib/example-batches.mjs"));
  const { archesOf, expectationFor, projectCases } = await import(docsUrl("scripts/lib/package-test-cases.mjs"));
  const ROOT = path.join(DOCS, "test", "package-tests");
  const TEMPLATES = path.join(DOCS, "test", "example-projects");
  const CACHE = path.join(os.tmpdir(), "tb-twinserv");
  const stageTree = (label, pkg, arch, template, files, resources = []) => {
    const settings = testSettings(template, pkg);
    const dir = path.join(work, `${label}-${arch}`);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(path.join(dir, "Sources"), { recursive: true });
    writeFileSync(path.join(dir, "Settings"), `${JSON.stringify(settings, null, "\t")}\n`, "utf8");
    for (const p of embeddedPackages(settings)) {
      const from = path.join(CACHE, p.key);
      if (!existsSync(path.join(from, "Settings"))) return null;
      cpSync(from, path.join(dir, "Packages", p.folder), { recursive: true });
    }
    for (const f of files) {
      const out = path.join(dir, "Sources", ...f.name.split("/"));
      mkdirSync(path.dirname(out), { recursive: true });
      writeFileSync(out, f.text.replace(/\n/g, "\r\n"), "utf8");
    }
    for (const r of resources) {
      const out = path.join(dir, RESOURCES_DIR, ...r.name.split("/"));
      mkdirSync(path.dirname(out), { recursive: true });
      writeFileSync(out, r.bytes);
    }
    return dir;
  };

  const jobsList = [];
  // The packages package_tests --all-packages leaves out (GdiPlus: cases that never return) are left out here too.
  if (!(ALL_PACKAGES_SKIP instanceof Set)) throw new Error("the docs repo's lib/package-tests.mjs has no ALL_PACKAGES_SKIP: update its checkout");
  for (const p of ALL_PACKAGES_SKIP) console.log(`skip  ${p}: left out, as package_tests --all-packages leaves it out`);
  for (const pkg of packageTestNames(ROOT).filter((p) => !ALL_PACKAGES_SKIP.has(p))) {
    const template = templateSettings(TEMPLATES, pkg);
    const expect = readExpect(ROOT, pkg);
    const files = testSources(ROOT, pkg);
    const own = projectCases(files);
    const names = [...own.compiles.map((c) => c.name), ...own.tests.map((t) => `${t.fixture}.${t.name}`)];
    const hangs = (arch) => names.filter((n) => expectationFor(expect, n, arch).kind === "hang");
    for (const arch of archesOf(expect).filter((a) => archs.includes(a))) {
      const label = `${pkg} ${arch}`;
      if (!wanted("packages", label)) continue;
      jobsList.push({ label, pkg, arch, template, expect, files, names, hangs: hangs(arch), compile: compileSources(ROOT, pkg), resources: resourceFiles(ROOT, pkg), stageTree, COMPILE_DIR });
    }
  }
  // A package that does not compile has no project, only compile/, whose cases name the rows of its own sources
  // (Generics, ArrayListLib, WinReg): its compile project is run, as package_tests runs it.
  for (const pkg of compileOnlyNames(ROOT).filter((p) => !ALL_PACKAGES_SKIP.has(p))) {
    const template = templateSettings(TEMPLATES, pkg);
    const expect = readExpect(ROOT, pkg);
    for (const arch of archesOf(expect).filter((a) => archs.includes(a))) {
      const label = `${pkg} ${arch}`;
      if (!wanted("packages", label)) continue;
      jobsList.push({ label, pkg, arch, template, expect, compileOnly: true, compile: compileSources(ROOT, pkg), stageTree, COMPILE_DIR });
    }
  }
  console.log(`packages: ${jobsList.length} project(s) to run`);
  await pool(jobsList, async (j) => {
    if (j.compileOnly) {
      const cdir = j.stageTree(`${j.pkg}-${j.COMPILE_DIR}`, j.pkg, j.arch, j.template, j.compile);
      if (!cdir) console.log(`skip  ${j.label}: a package it embeds is not in ${CACHE} (package_tests.mjs downloads it)`);
      else await both(`package ${j.label} compile project`, cdir, j.arch, { timeout: 60, pkg: j.pkg });
      return;
    }
    const dir = j.stageTree(j.pkg, j.pkg, j.arch, j.template, j.files, j.resources);
    if (!dir) {
      console.log(`skip  ${j.label}: a package it embeds is not in ${CACHE} (package_tests.mjs downloads it)`);
      return;
    }
    if (values.cases) {
      // --cases a,b: just those cases (for triage, with --repeat); no whole run, no --only picks, no compile project
      await both(`package ${j.label} cases ${values.cases}`, dir, j.arch, { timeout: 60, only: values.cases, pkg: j.pkg });
      return;
    }
    // a package with a case that never returns: the others, by name, as package_tests runs them
    const only = j.hangs.length ? j.names.filter((n) => !j.hangs.includes(n)).join(",") : undefined;
    const opts = { timeout: 60, only, pkg: j.pkg };
    const { a, b } = await both(`package ${j.label}${only ? ` (without ${j.hangs.length} that never return)` : ""}`, dir, j.arch, opts);
    // --only on a few cases: the first, the last, and one in the middle, when the whole run has more than three
    const pick = [...new Set([0, Math.floor(j.names.length / 2), j.names.length - 1].map((i) => j.names[i]).filter((n) => n && !j.hangs.includes(n)))];
    if (pick.length && pick.length < j.names.length) {
      const o = { timeout: 60, only: pick.join(","), pkg: j.pkg };
      const { a: c } = await both(`package ${j.label} --only ${pick.length} case(s)`, dir, j.arch, o);
      // the same cases as in the whole run
      const whole = new Map((a.cases ?? []).map((x) => [x.name, JSON.stringify(norm(x))]));
      const subset = (c.cases ?? []).every((x) => whole.get(x.name) === JSON.stringify(norm(x)));
      check(`package ${j.label} --only is the whole run's lines for those cases`, subset);
    }
    void b;
    if (j.compile.length) {
      const cdir = j.stageTree(`${j.pkg}-${j.COMPILE_DIR}`, j.pkg, j.arch, j.template, j.compile);
      if (cdir) await both(`package ${j.label} compile project`, cdir, j.arch, { timeout: 60, pkg: j.pkg });
    }
  });
}

// ---- 5. the bugs

async function bugsSection() {
  const entries = [];
  for (const root of [path.join(DOCS, "bugs"), path.join(DOCS, "bugs", "filed")]) {
    if (!existsSync(root)) continue;
    for (const e of readdirSync(root, { withFileTypes: true }).filter((x) => x.isDirectory() && x.name !== "filed")) {
      const dir = path.join(root, e.name);
      const file = path.join(dir, "repro.json");
      if (!existsSync(file) || !existsSync(path.join(dir, "src", "Settings"))) continue;
      let repro;
      try {
        repro = JSON.parse(readFileSync(file, "utf8"));
      } catch {
        continue;
      }
      if (repro.mode !== "test") continue;
      const label = path.relative(path.join(DOCS, "bugs"), dir).split(path.sep).join("/");
      if (wanted("bugs", label)) entries.push({ label, tree: path.join(dir, "src"), repro });
    }
  }
  console.log(`bugs: ${entries.length} entry(ies) of mode test`);
  await pool(entries, async (en) => {
    // the entry says which architecture shows its bug; --arch narrows only an entry that does not
    const arch = en.repro.arch === "win32" || en.repro.arch === "win64" ? en.repro.arch : archs[0];
    const { a } = await both(`bug ${en.label}`, en.tree, arch, { timeout: 60 });
    // the lines the entry's repro.json expects of tbrun's output
    const lines = (a.cases ?? []).map(lineOf);
    const exp = en.repro.expect ?? {};
    const missing = (exp.output ?? []).filter((p) => !lines.some((l) => new RegExp(p).test(l)));
    const exitOk = exp.exit === undefined || exp.exit === a.code;
    check(`bug ${en.label}: repro.json's expectations`, exitOk && missing.length === 0, exitOk ? (missing.length ? `no line matches ${missing[0]}` : `exit ${a.code}`) : `exit ${a.code}, expected ${exp.exit}`);
  });
}

// ---- 6. the finder

async function driftSection() {
  if (!wanted("drift", "finder and modifiers")) return;
  const r = await new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(LR, "tools", "tests-drift-check.mjs"), "--tblaunch", process.env.LR_TBLAUNCH ?? (values.tblaunch ? path.resolve(values.tblaunch) : path.join(LR, "out", "launcher", "tblaunch.exe")), "--jobs", String(jobs)], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env: process.env });
    let out = "";
    p.stdout.on("data", (d) => {
      out += d;
    });
    p.stderr.on("data", (d) => {
      out += d;
    });
    p.on("close", (code) => resolve({ code, out }));
  });
  const tail = r.out.trim().split(/\r?\n/).slice(-3).join(" | ");
  check("finder and modifier list against the docs repo's", r.code === 0, tail);
}

// ---- 7. LLVM

/**
 * run --tests with LLVM in it. On the machine's own licence (when it allows LLVM) the cases are compiled with LLVM and the
 * result is tbrun's; on a Community licence (--community, with --no-cache-server so that no server is started) a run that
 * asks for LLVM is refused before any case is evaluated, by the options, the project's settings or a procedure's
 * attribute, as `run` refuses it (tbrun's usesLlvm), and nothing else is.
 */
async function llvmSection() {
  const arch = archs[0];
  const fixture = path.join(LR, "phase3", "np4-llvm-fixture");
  const variant = (name, edit, attr) => {
    const dir = path.join(work, `llvm-${name}`);
    cpSync(fixture, dir, { recursive: true });
    const sp = path.join(dir, "Settings");
    const doc = JSON.parse(readFileSync(sp, "utf8"));
    edit?.(doc);
    writeFileSync(sp, JSON.stringify(doc, null, "\t"), "utf8");
    if (attr) writeFileSync(path.join(dir, "Sources", "Attr.twin"), `Module AttrModule\n    [CompilerOptions("${attr}")]\n    Public Sub Plain()\n    End Sub\nEnd Module\n`, "utf8");
    return dir;
  };
  if (wanted("llvm", "real licence")) {
    const plain = await tl(fixture, arch, { timeout: 20 });
    check("llvm: without LLVM the overflow case fails (error 6)", plain.code === 7 && plain.cases?.[0]?.pass === false && /Overflow/.test(plain.cases?.[0]?.detail ?? ""), `exit ${plain.code} ${plain.cases?.[0]?.detail ?? ""}`);
    const a = await tl(fixture, arch, { timeout: 20, extra: ["--llvm"] });
    // win64: the first case gets no answer from the compiler under LLVM (BETA 1010), in tbrun as well; only the next check, the two tools compared, is made there
    if (arch === "win32") check("llvm: --llvm compiles the cases with LLVM (the overflow case passes), exit 0", a.code === 0 && a.cases?.[0]?.pass === true && a.cases.every((c) => c.pass), `exit ${a.code} ${a.stderr.trim().slice(0, 160)}`);
    await both("llvm: --llvm is tbrun's result", fixture, arch, { timeout: 20, extra: ["--llvm"] });
    await both("llvm: --compiler-options +llvm is tbrun's result", fixture, arch, { timeout: 20, extra: ["--compiler-options", "+llvm"] });
    const o = await tl(fixture, arch, { timeout: 20, extra: ["--compiler-options", "+optimize"] });
    check("llvm: --compiler-options +optimize is not LLVM (the overflow case fails)", o.code === 7 && o.cases?.[0]?.pass === false, `exit ${o.code}`);
  }
  if (wanted("llvm", "community")) {
    const noCache = ["--community", "--no-cache-server"];
    // a refusal prints no JSON: its message is on stderr
    const said = (r) => r.json?.message ?? r.stderr;
    const refused = (r) => r.code === 2 && /does not compile user code with LLVM/.test(said(r)) && !r.cases?.length && !/\b(PASS|FAIL) /.test(r.stdout);
    const ran = (r) => r.code === 7 && r.cases?.length === 2 && !/does not compile user code with LLVM/.test(r.json?.message ?? "");
    for (const [label, extra] of [
      ["--llvm", ["--llvm"]],
      ["--compiler-options +llvm", ["--compiler-options", "+llvm"]],
      ["--compiler-options '+optimize +llvm'", ["--compiler-options", "+optimize +llvm"]],
    ]) {
      const r = await tl(fixture, arch, { timeout: 20, extra: [...noCache, ...extra] });
      check(`llvm: ${label} on a Community licence: exit 2 before any case, nothing evaluated`, refused(r), `exit ${r.code} ${(r.json?.message ?? r.stderr).slice(0, 200)}`);
    }
    // contract 33: the compiler reads +llvm in lower case only, so +LLVM is not LLVM and the cases run
    const upper = await tl(fixture, arch, { timeout: 20, extra: [...noCache, "--compiler-options", "+optimize +LLVM"] });
    check("llvm: --compiler-options '+optimize +LLVM' is not LLVM (contract 33), the cases run", ran(upper), `exit ${upper.code} ${(upper.json?.message ?? "").slice(0, 160)}`);
    const word = await tl(fixture, arch, { timeout: 20, extra: [...noCache, "--compiler-options", "+llvm_x"] });
    check("llvm: --compiler-options +llvm_x (+llvm only inside a word) is not LLVM, the cases run", ran(word), `exit ${word.code} ${(word.json?.message ?? "").slice(0, 160)}`);
    const none = await tl(fixture, arch, { timeout: 20, extra: noCache });
    check("llvm: --community with no LLVM in it: the cases run", ran(none), `exit ${none.code} ${(none.json?.message ?? "").slice(0, 160)}`);
    const rs = await tl(variant("settings", (d) => { d["compiler.debugOptions"] = "+llvm"; }), arch, { timeout: 20, extra: noCache });
    check("llvm: a project whose settings have +llvm, on a Community licence: refused (tbrun's rule)", refused(rs) && /a project that asks for LLVM/.test(said(rs)), `exit ${rs.code} ${(rs.json?.message ?? "").slice(0, 160)}`);
    const ra = await tl(variant("attr", null, "+optimize +llvm"), arch, { timeout: 20, extra: noCache });
    check('llvm: a project with [CompilerOptions("+optimize +llvm")], on a Community licence: refused', refused(ra) && /a project that asks for LLVM/.test(said(ra)), `exit ${ra.code} ${(ra.json?.message ?? "").slice(0, 160)}`);
    const rn = await tl(variant("attr-minus", null, "-llvm"), arch, { timeout: 20, extra: noCache });
    check('llvm: a project with [CompilerOptions("-llvm")]: the cases run', ran(rn), `exit ${rn.code} ${(rn.json?.message ?? "").slice(0, 160)}`);
    const rw = await tl(variant("description", (d) => { d["project.description"] = "mentions llvm, and is not an LLVM project"; }), arch, { timeout: 20, extra: noCache });
    check('llvm: a settings text that only mentions "llvm": the cases run', ran(rw), `exit ${rw.code} ${(rw.json?.message ?? "").slice(0, 160)}`);
  }
}

const sections = { fixture: fixtureSection, refusals: refusalsSection, packed: packedSection, packages: packagesSection, bugs: bugsSection, drift: driftSection, llvm: llvmSection };
const t0 = Date.now();
for (const [name, fn] of Object.entries(sections)) {
  if (sectionRe && !sectionRe.test(name)) continue;
  console.log(`== ${name}`);
  try {
    await fn();
  } catch (e) {
    console.error(`np4-tests-check: ${name}: ${e.stack ?? e}`);
    rmSync(work, { recursive: true, force: true });
    process.exit(2);
  }
}
if (values.out) writeFileSync(path.resolve(values.out), JSON.stringify({ failures, results }, null, 1));
console.log(`np4-tests-check: ${results.length} check(s), ${failures} failed, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
if (!process.env.NP4_KEEP) rmSync(work, { recursive: true, force: true });
process.exit(failures ? 1 : 0);
