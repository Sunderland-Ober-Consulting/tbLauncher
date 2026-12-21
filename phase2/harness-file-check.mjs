// The reading of the shared harness file (contract 2.6): versions 1 and 2, packageTimeouts and --package (contract 18).
//
//   node phase2/harness-file-check.mjs [--tblaunch <exe>] [--only <regex>] [--list]
//
// Each case writes a harness file into a temp folder and runs `tblaunch --version --json --harness <file> ...`, which
// starts no compiler, and checks the exit code, that a refusal prints nothing on standard output and one `tblaunch: `
// line on standard error (with the words the case names), and the effective timeouts of an accepted file. The
// rules are those of the docs repo's test/harness.md ("Per-package timeouts", "Versions"), whose reader,
// scripts/lib/harness-settings.mjs (packageTimeoutProblems, timeoutMs with pkg), is the reference: what it refuses,
// tblaunch refuses. A few cases run `compile`, `build` and `run` with an --ide that does not exist, so that an
// accepted file ends at "no such file" and a refused one before it. The docs repo's staging copy of the file is
// read too (`git show staging:test/harness.json`), with and without --package Generics.
//
// tblaunch is started only through runTblaunch (a private desktop leased from the broker, phase2/lib.mjs).
// Exit codes: 0 every case passed, 1 a case failed, 2 the check could not run.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, runTblaunch, useTblaunch } from "./lib.mjs";

const { values } = parseArgs({
  options: {
    tblaunch: { type: "string" },
    only: { type: "string" },
    list: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});
if (values.help) {
  console.log("usage: node phase2/harness-file-check.mjs [--tblaunch <exe>] [--only <regex>] [--list]\nExit codes: 0 every case passed, 1 a case failed, 2 could not run");
  process.exit(0);
}
if (values.tblaunch) useTblaunch(path.resolve(values.tblaunch));
const only = values.only ? new RegExp(values.only) : null;

// The built-in defaults (contract 2.6), which equal the docs repo's file.
const DEFAULTS = { handshake: 20, load: 20, setup: 10, compile: 20, licence: 10, build: 10, compilerRun: 10, compilerRunQuiet: 8, exeRun: 10 };
const TIMEOUTS = { projectOpen: 10, ...DEFAULTS };
const v1 = (extra = {}) => ({ version: 1, exclusions: {}, timeouts: { ...TIMEOUTS }, ...extra });
const v2 = (pkgs, extra = {}) => ({ version: 2, exclusions: {}, timeouts: { ...TIMEOUTS }, ...(pkgs === undefined ? {} : { packageTimeouts: pkgs }), ...extra });
const NOIDE = "C:\\lr-hv2-nonexistent\\twinBASIC.exe"; // never exists: a verb that parses ends at "no such file"

// Every variable that could set a phase is emptied (tblaunch reads an empty one as unset); a case sets its own.
const CLEAN = {};
for (const k of Object.keys(process.env)) if (/^TB_(COMPILE|BUILD|COMPILER_RUN|EXE_RUN)_|^TB_LIVENESS$|^TB_IDE$/.test(k)) CLEAN[k] = "";

const cases = [];
/**
 * @param {string} name
 * @param {object | string | null} file  the file's JSON (an object, or raw text); null for no --harness
 * @param {object} o
 * @param {string[]} [o.args]  more arguments after --harness <file>
 * @param {string[]} [o.verb]  the command line before the file; default --version --json
 * @param {Record<string, string>} [o.env]
 * @param {Record<string, number>} [o.want]  timeouts that differ from the defaults (an accepted --version case)
 * @param {RegExp} [o.refused]  the message of a refusal (exit 2)
 * @param {RegExp} [o.noFile]  an accepted verb case: exit 2 at the --ide
 */
const add = (name, file, o) => cases.push({ name, file, ...o });

// ---- version 1, as before
add("v1 accepted, defaults", v1(), { want: {} });
add("v1 timeouts apply", v1({ timeouts: { ...TIMEOUTS, compile: 12, compilerRunQuiet: 0 } }), { want: { compile: 12, compilerRunQuiet: 0 } });
add("v1 with --package: no entries, accepted", v1(), { args: ["--package", "Generics"], want: {} });
add("v1 with packageTimeouts refused", v1({ packageTimeouts: { Generics: { compile: 30 } } }), { refused: /"packageTimeouts" .* is not in version 1 \(it came in version 2\)/ });
add("v1 with an empty packageTimeouts refused", v1({ packageTimeouts: {} }), { refused: /is not in version 1/ });

// ---- versions
add("v3 refused", { ...v2({}), version: 3 }, { refused: /is version 3, and this tblaunch reads up to version 2/ });
add("no version refused", { exclusions: {}, timeouts: TIMEOUTS }, { refused: /has no version/ });
add("version 2.5 refused", { ...v2({}), version: 2.5 }, { refused: /not a whole number/ });
add("unknown top-level key refused", v2({}, { packageTimeout: {} }), { refused: /unknown key "packageTimeout"/ });

// ---- version 2 accepted
add("v2 without packageTimeouts", v2(undefined), { want: {} });
add("v2 with an empty packageTimeouts", v2({}), { want: {} });
add("v2 entry without --package not applied", v2({ Generics: { compile: 30 } }), { want: {} });
add("v2 entry applied with --package", v2({ Generics: { compile: 30 } }), { args: ["--package", "Generics"], want: { compile: 30 } });
add("v2 --package=<name> form", v2({ Generics: { compile: 30 } }), { args: ["--package=Generics"], want: { compile: 30 } });
add("v2 another package's entry not applied", v2({ Generics: { compile: 30 } }), { args: ["--package", "tbRegExp"], want: {} });
add("v2 the package name is case-sensitive", v2({ Generics: { compile: 30 } }), { args: ["--package", "generics"], want: {} });
add("v2 a package with no entry among others", v2({ Generics: { compile: 30 }, Fmt: { build: 20 } }), { args: ["--package", "Fmt"], want: { build: 20 } });
add(
  "v2 every overridable phase, decimals",
  v2({ P: { compile: 30, build: 12.5, compilerRun: 0.25, compilerRunQuiet: 2.5, exeRun: 999999 } }),
  { args: ["--package", "P"], want: { compile: 30, build: 12.5, compilerRun: 0.25, compilerRunQuiet: 2.5, exeRun: 999999 } },
);
add("v2 entry beats the file's timeouts", v2({ P: { compile: 30 } }, { timeouts: { ...TIMEOUTS, compile: 12, build: 13 } }), { args: ["--package", "P"], want: { compile: 30, build: 13 } });
add("v2 entry may be shorter than the file's timeouts", v2({ P: { compile: 2 } }), { args: ["--package", "P"], want: { compile: 2 } });
add("v2 a variable beats the entry", v2({ P: { compile: 30 } }), { args: ["--package", "P"], env: { TB_COMPILE_TIMEOUT: "15" }, want: { compile: 15 } });
add("v2 an option beats the variable and the entry", v2({ P: { compile: 30 } }), { args: ["--package", "P", "--compile-timeout", "20"], env: { TB_COMPILE_TIMEOUT: "15" }, want: { compile: 20 } });
add("v2 the --timeout alias beats the entry", v2({ P: { compile: 30 } }), { args: ["--package", "P", "--timeout", "21"], want: { compile: 21 } });
add("v2 --run-timeout beats both run entries", v2({ P: { compilerRun: 30, exeRun: 31 } }), { args: ["--package", "P", "--run-timeout", "22"], want: { compilerRun: 22, exeRun: 22 } });
add("v2 a variable of another phase leaves the entry", v2({ P: { compile: 30 } }), { args: ["--package", "P"], env: { TB_BUILD_TIMEOUT: "7" }, want: { compile: 30, build: 7 } });
add("v2 the options before --harness", v2({ P: { exeRun: 40 } }), { verb: ["--version", "--package", "P", "--json"], want: { exeRun: 40 } });
add("v2 a repeated --package: the last one", v2({ P: { compile: 30 }, Q: { compile: 40 } }), { args: ["--package", "P", "--package", "Q"], want: { compile: 40 } });

// ---- version 2 refused (every entry is checked, the one --package names or not)
add("packageTimeouts an array", v2([]), { refused: /"packageTimeouts" .* is not an object keyed by package/ });
add("packageTimeouts a number", v2(30), { refused: /"packageTimeouts" .* is not an object keyed by package/ });
add("an entry a number", v2({ Generics: 30 }), { refused: /"packageTimeouts\.Generics" .* is not an object keyed by phase/ });
add("an entry an array", v2({ Generics: [30] }), { refused: /"packageTimeouts\.Generics" .* is not an object keyed by phase/ });
add("an empty entry", v2({ Generics: {} }), { refused: /"packageTimeouts\.Generics" .* is empty/ });
for (const key of ["handshake", "load", "setup", "licence", "projectOpen", "Compile", "timeout"]) {
  add(`an entry's key ${key} refused`, v2({ Generics: { [key]: 30 } }), { refused: new RegExp(`unknown key "packageTimeouts\\.Generics\\.${key}"`) });
}
for (const [label, value] of [["a string", "30"], ["null", null], ["true", true], ["an object", { s: 30 }]]) {
  add(`an entry's value ${label} refused`, v2({ Generics: { compile: value } }), { refused: /"packageTimeouts\.Generics\.compile" .* is not a number/ });
}
add("an entry's value 0 refused", v2({ Generics: { compile: 0 } }), { refused: /packageTimeouts\.Generics\.compile of .* is greater than 0 seconds, not 0/ });
add("an entry's compilerRunQuiet 0 refused", v2({ Generics: { compilerRunQuiet: 0 } }), { refused: /packageTimeouts\.Generics\.compilerRunQuiet of .* is greater than 0 seconds/ });
add("an entry's value -1 refused", v2({ Generics: { build: -1 } }), { refused: /greater than 0 seconds, not -1/ });
add("an entry's value 1000000 refused", v2({ Generics: { exeRun: 1000000 } }), { refused: /packageTimeouts\.Generics\.exeRun of .* is from 0.001 to 999999 seconds/ });
add("an entry's value 0.0001 refused", v2({ Generics: { compilerRunQuiet: 0.0001 } }), { refused: /is at least 0.001 seconds/ });
add("another package's bad entry refused with --package", v2({ Generics: { compile: 30 }, Bad: { load: 5 } }), { args: ["--package", "Generics"], refused: /unknown key "packageTimeouts\.Bad\.load"/ });
add("a bad entry refused without --package", v2({ Bad: {} }), { refused: /"packageTimeouts\.Bad" .* is empty/ });
add("a bad timeouts key still refused in v2", v2({}, { timeouts: { ...TIMEOUTS, compiled: 3 } }), { refused: /unknown key "timeouts\.compiled"/ });

// ---- --package needs --harness; an empty value is refused
add("--package without --harness refused", null, { args: ["--package", "Generics"], refused: /--package needs --harness/ });
add("--package with an empty value refused", v2({}), { args: ["--package="], refused: /--package/ });
add("--package with no value refused", v2({}), { args: ["--package"], refused: /--package/ });

// ---- compile, build and run take it: an accepted file ends at the --ide, a refused one before it
for (const verb of ["compile", "build", "run"]) {
  const pre = [verb, "hv2-nosuch.twinproj", "--ide", NOIDE];
  add(`${verb} --package accepted`, v2({ Generics: { compile: 30 } }), { verb: pre, args: ["--package", "Generics"], noFile: /no such file/ });
  add(`${verb} a refused entry`, v2({ Generics: { compile: 0 } }), { verb: pre, args: ["--package", "Generics"], refused: /greater than 0 seconds/ });
  add(`${verb} --package without --harness`, null, { verb: pre, args: ["--package", "Generics"], refused: /--package needs --harness/ });
}

// ---- the docs repo's own file, from staging
let staging = null;
try {
  staging = execFileSync("git", ["-C", DOCS, "show", "staging:test/harness.json"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
} catch (e) {
  console.error(`harness-file-check: cannot read the docs repo's staging:test/harness.json: ${String(e.stderr || e.message).trim()}`);
  process.exit(2);
}
{
  const parsed = JSON.parse(staging.replace(/^\u{FEFF}/u, ""));
  const fileWant = {};
  for (const [k, v] of Object.entries(parsed.timeouts ?? {})) if (k in DEFAULTS && v !== DEFAULTS[k]) fileWant[k] = v;
  add(`staging's file (version ${parsed.version})`, staging, { want: fileWant });
  for (const [pkg, entry] of Object.entries(parsed.packageTimeouts ?? {})) {
    add(`staging's file, --package ${pkg}`, staging, { args: ["--package", pkg], want: { ...fileWant, ...entry } });
  }
}

const selected = cases.filter((c) => !only || only.test(c.name));
if (values.list) {
  for (const c of selected) console.log(c.name);
  console.log(`${selected.length} case(s)`);
  process.exit(0);
}

const dir = mkdtempSync(path.join(os.tmpdir(), "lr-hv2-"));
let failed = 0;
try {
  for (const [i, c] of selected.entries()) {
    const args = [...(c.verb ?? ["--version", "--json"])];
    if (c.file !== null) {
      const f = path.join(dir, `h${i}.json`);
      writeFileSync(f, typeof c.file === "string" ? c.file : `${JSON.stringify(c.file, null, 2)}\n`, "utf8");
      args.push("--harness", f);
    }
    args.push(...(c.args ?? []));
    const r = await runTblaunch(args, { tag: `hv2-${i}`, env: { ...CLEAN, ...(c.env ?? {}) } });
    const problems = [];
    const errLines = r.stderr.split(/\r?\n/).filter(Boolean);
    if (c.refused || c.noFile) {
      const re = c.refused ?? c.noFile;
      if (r.code !== 2) problems.push(`exit ${r.code}, not 2`);
      if (r.stdout.trim()) problems.push(`standard output not empty: ${JSON.stringify(r.stdout.trim().slice(0, 200))}`);
      if (!errLines.length || !errLines[0].startsWith("tblaunch: ")) problems.push(`standard error does not start "tblaunch: ": ${JSON.stringify(r.stderr.slice(0, 200))}`);
      else if (!re.test(errLines[0])) problems.push(`message ${JSON.stringify(errLines[0])} does not match ${re}`);
      if (c.noFile && /harness|package/i.test(errLines[0] ?? "")) problems.push("refused for the file, not at the --ide");
    } else {
      if (r.code !== 0) problems.push(`exit ${r.code}, not 0: ${r.stderr.trim()}`);
      else {
        let o = null;
        try {
          o = JSON.parse(r.stdout);
        } catch {
          problems.push(`standard output is not one JSON object: ${JSON.stringify(r.stdout.slice(0, 200))}`);
        }
        if (o) {
          // version 18 brought packageTimeouts and --package; a later one keeps them
          if (!(o.contractVersion >= 18)) problems.push(`contractVersion ${o.contractVersion}, not 18 or later`);
          const want = { ...DEFAULTS, ...c.want };
          for (const k of Object.keys(DEFAULTS)) if (o.timeouts?.[k] !== want[k]) problems.push(`${k}: ${o.timeouts?.[k]}, want ${want[k]}`);
          for (const k of Object.keys(o.timeouts ?? {})) if (!(k in DEFAULTS)) problems.push(`an unexpected timeout ${k}`);
        }
      }
      if (r.stderr.trim()) problems.push(`standard error not empty: ${r.stderr.trim()}`);
    }
    if (problems.length) {
      failed++;
      console.log(`FAIL ${c.name}`);
      for (const p of problems) console.log(`     ${p}`);
    } else console.log(`PASS ${c.name}`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`harness-file-check: ${selected.length - failed} passed, ${failed} failed, of ${selected.length}`);
process.exit(failed ? 1 : 0);
