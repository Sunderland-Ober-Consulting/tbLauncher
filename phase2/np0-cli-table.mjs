// The command-line table of compile, build and run (native parity step 0, plan/PLAN-native-parity.md "Regression set" item 6).
//
//   LR_PREFIX=lr-r29a node phase2/np0-cli-table.mjs [--oracle <exe>] [--tblaunch <exe>] [--cache <json>] [--out <json>]
//                                                   [--jobs N] [--strict-help] [--only <regex>] [--list]
//
// Every verb (compile, build, run) x every option any of them accepts x each spelling (`--o v`, `--o=v`, no value, an
// empty value, `--o=`, a value starting with a dash, repeated, a value that is refused), plus the structural cases
// (no project, a second project, --help in every position, the order of the checks, the shared timeout options and
// their variables, --version). Each case is run through the oracle (the tblaunch build before the change) and the
// build under test, and the exit code, standard output and standard error must be equal. Every case ends on a
// refusal path or at "no such file" for the --ide the table gives (a path that does not exist), so no compiler is
// ever started and no project is read.
//
// The usage text is compared whole with --strict-help (the step that changes no behaviour). Without it a case whose
// output is the usage compares exit code and its first line only, so that a step that documents a new option does
// not fail the table. A case that names an option that is new since the oracle (NEW below) is run and recorded but
// not compared: the oracle answers "unknown option" for it.
//
// tblaunch is started only through runTblaunch (a private desktop leased from the broker, phase2/lib.mjs).
// The oracle's results are cached in --cache (default phase2/np0-cli-oracle.json) with the oracle exe's sha1; a
// cache for another exe is ignored and rewritten.
//
// Exit codes: 0 every compared case is equal, 1 a difference, 2 the check could not run.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { LR, runTblaunch, useTblaunch } from "./lib.mjs";

const { values } = parseArgs({
  options: {
    oracle: { type: "string" },
    tblaunch: { type: "string" },
    cache: { type: "string" },
    out: { type: "string" },
    jobs: { type: "string", default: "4" },
    "strict-help": { type: "boolean", default: false },
    only: { type: "string" },
    list: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});
if (values.help) {
  console.log(
    "usage: node phase2/np0-cli-table.mjs [--oracle <exe>] [--tblaunch <exe>] [--cache <json>] [--out <json>] [--jobs N] [--strict-help] [--only <regex>] [--list]\nExit codes: 0 every compared case is equal, 1 a difference, 2 could not run",
  );
  process.exit(0);
}

const oracleExe = path.resolve(values.oracle ?? path.join(os.tmpdir(), "lr-r29a-oracle", "tblaunch.exe"));
const newExe = path.resolve(values.tblaunch ?? path.join(LR, "out", "launcher", "tblaunch.exe"));
const cacheFile = path.resolve(values.cache ?? path.join(LR, "phase2", "np0-cli-oracle.json"));
const jobs = Math.max(1, Number(values.jobs) || 4);
const strictHelp = values["strict-help"];

// Options that are new since the oracle (contract 3): cases naming one are not compared.
const NEW = ["--compiler-options", "--project-id", "--raw", "--package"]; // --package: contract 18
// New in contract 12 (--tests, --only): new on `run`; compile and build still answer "unknown option", as the oracle does,
// so their cases are compared.
const NEW_ON_RUN = ["--tests", "--only"];

const NOIDE = "C:\\lr-r29a-nonexistent\\twinBASIC.exe"; // never exists: every case that parses ends at "no such file"
const PROJ = "np0-nosuch.twinproj";
const VERBS = ["compile", "build", "run"];
const FLAGS = ["--json", "--community", "--import", "--overwrite", "--no-register", "--llvm", "--no-cache-server", "--exe", "--print-sink", "--expect-sentinel", "--no-wrap", "--raw", "--tests"];
// option -> [a valid value, a refused value]
const VALUED = {
  "--arch": ["win64", "win16"],
  "--ide": [NOIDE, null],
  "--trace": ["np0-trace.txt", null],
  "--out": ["np0-out", null],
  "--cache-threads": ["2", "65"],
  "--max-output": ["100", "2000001"],
  "--sentinel": ["np0 done", null],
  "--harness": ["np0-nosuch-harness.json", null],
  "--package": ["Generics", null], // contract 18: refused without --harness (the valid spelling with it: phase2/harness-file-check.mjs)
  "--compile-timeout": ["5", "abc"],
  "--build-timeout": ["5", "0"],
  "--compiler-run-timeout": ["5", "1.2.3"],
  "--compiler-run-quiet": ["0", "x"],
  "--exe-run-timeout": ["5", "1000000"],
  "--timeout": ["5", "-"],
  "--run-timeout": ["5", "0.0001"],
  "--compiler-options": ["+optimize", null],
  "--project-id": ["auto", "not-a-guid"],
  "--only": ["np0-case,np0-other", null],
};

const cases = [];
const names = (args, list) => list.some((n) => args.some((a) => a === n || a.startsWith(`${n}=`)));
const add = (name, args, env = {}) => cases.push({ name, args, env, isNew: names(args, NEW) || (args[0] === "run" && names(args, NEW_ON_RUN)) });
const base = (v) => [v, PROJ, "--ide", NOIDE];

for (const v of VERBS) {
  for (const f of FLAGS) {
    add(`${v} ${f}`, [...base(v), f]);
    add(`${v} ${f}=1`, [...base(v), `${f}=1`]);
    add(`${v} ${f} extra`, [...base(v), f, "extra"]);
    add(`${v} ${f} (no project)`, [v, f]);
  }
  for (const [o, [good, bad]] of Object.entries(VALUED)) {
    add(`${v} ${o} v`, [...base(v), o, good]);
    add(`${v} ${o}=v`, [...base(v), `${o}=${good}`]);
    add(`${v} ${o} (last, no value)`, [...base(v), o]);
    add(`${v} ${o} ""`, [...base(v), o, ""]);
    add(`${v} ${o}=`, [...base(v), `${o}=`]);
    add(`${v} ${o} -x`, [...base(v), o, "-x"]);
    add(`${v} ${o}=-x`, [...base(v), `${o}=-x`]);
    add(`${v} ${o} twice`, [...base(v), o, good, o, good === "5" ? "6" : good]);
    add(`${v} ${o}=v then ${o} (no value)`, [...base(v), `${o}=${good}`, o]);
    if (bad !== null) {
      add(`${v} ${o} bad`, [...base(v), o, bad]);
      add(`${v} ${o}=bad`, [...base(v), `${o}=${bad}`]);
    }
    add(`${v} ${o} v (no project)`, [v, o, good]);
  }
  // structure
  add(`${v}`, [v]);
  add(`${v} --help`, [v, "--help"]);
  add(`${v} -h`, [v, "-h"]);
  add(`${v} p --help`, [v, PROJ, "--help"]);
  add(`${v} --help p`, [v, "--help", PROJ]);
  add(`${v} --bogus --help`, [v, "--bogus", "--help"]);
  add(`${v} --help --bogus`, [v, "--help", "--bogus"]);
  add(`${v} --arch win64 --help`, [v, "--arch", "win64", "--help"]);
  add(`${v} --ide --help`, [v, "--ide", "--help"]);
  add(`${v} --ide=--help`, [v, `--ide=--help`, PROJ]);
  add(`${v} --arch=--help`, [v, "--arch=--help", PROJ]);
  add(`${v} p q`, [v, PROJ, "q", "--ide", NOIDE]);
  add(`${v} p q r`, [v, PROJ, "q", "r"]);
  add(`${v} -`, [v, "-", "--ide", NOIDE]);
  add(`${v} p -`, [v, PROJ, "-"]);
  add(`${v} --`, [v, "--"]);
  add(`${v} --bogus`, [v, "--bogus"]);
  add(`${v} --bogus=1 p`, [v, "--bogus=1", PROJ]);
  add(`${v} -x`, [v, "-x", PROJ]);
  add(`${v} p --bogus --arch win16`, [v, PROJ, "--bogus", "--arch", "win16"]);
  add(`${v} p --arch win16 --bogus`, [v, PROJ, "--arch", "win16", "--bogus"]);
  add(`${v} order: arch win16, overwrite`, [v, PROJ, "--arch", "win16", "--overwrite"]);
  add(`${v} order: overwrite, print-sink`, [v, PROJ, "--overwrite", "--print-sink"]);
  add(`${v} order: print-sink, overwrite`, [v, PROJ, "--print-sink", "--overwrite"]);
  add(`${v} import overwrite`, [...base(v), "--import", "--overwrite"]);
  add(`${v} exe print-sink`, [...base(v), "--exe", "--print-sink"]);
  add(`${v} exe tests`, [...base(v), "--exe", "--tests"]);
  add(`${v} tests exe`, [...base(v), "--tests", "--exe"]);
  add(`${v} tests only`, [...base(v), "--tests", "--only", "np0-case"]);
  add(`${v} only (no tests)`, [...base(v), "--only", "np0-case"]);
  add(`${v} only= (no tests)`, [...base(v), "--only="]);
  add(`${v} order: llvm and compiler-options, exe tests`, [...base(v), "--llvm", "--compiler-options", "+llvm", "--exe", "--tests"]);
  add(`${v} order: exe tests, bad stub`, [...base(v), "--exe", "--tests", "--stub", " "]);
  add(`${v} order: only (no tests), bad arch`, [...base(v), "--only", "x", "--arch", "win16"]);
  add(`${v} order: tests, bad timeout`, [v, PROJ, "--tests", "--compile-timeout", "x"]);
  add(`${v} tests import overwrite`, [...base(v), "--tests", "--import", "--overwrite"]);
  add(`${v} order: bad timeout, bad ide`, [v, PROJ, "--compile-timeout", "x"]);
  add(`${v} order: bad timeout, bad max-output`, [v, PROJ, "--ide", NOIDE, "--compile-timeout", "x", "--max-output", "0"]);
  add(`${v} order: bad max-output, bad cache-threads`, [v, PROJ, "--ide", NOIDE, "--max-output", "0", "--cache-threads", "0"]);
  add(`${v} order: bad cache-threads, bad timeout`, [v, PROJ, "--ide", NOIDE, "--cache-threads", "0", "--compile-timeout", "x"]);
  add(`${v} order: harness missing, bad timeout`, [v, PROJ, "--ide", NOIDE, "--harness", "np0-nosuch-harness.json", "--compile-timeout", "x"]);
  add(`${v} env TB_COMPILE_TIMEOUT=abc`, base(v), { TB_COMPILE_TIMEOUT: "abc" });
  add(`${v} env TB_BUILD_TIMEOUT=0`, base(v), { TB_BUILD_TIMEOUT: "0" });
  add(`${v} env TB_COMPILER_RUN_QUIET=0 (ok)`, base(v), { TB_COMPILER_RUN_QUIET: "0" });
  add(`${v} env TB_EXE_RUN_TIMEOUT=x and --exe-run-timeout 5`, [...base(v), "--exe-run-timeout", "5"], { TB_EXE_RUN_TIMEOUT: "x" });
  add(`${v} all-verbs options`, [...base(v), "--arch", "win64", "--json", "--community", "--trace", "t.txt", "--harness", "np0-nosuch-harness.json"]);
  add(`${v} every flag`, [...base(v), ...FLAGS]);
  add(`${v} every flag, import last`, [...base(v), ...FLAGS.filter((f) => f !== "--print-sink" && f !== "--overwrite")]);
}
for (const [name, args] of [
  ["(no verb)", []],
  ["--help", ["--help"]],
  ["-h", ["-h"]],
  ["help", ["help"]],
  ["bogus verb", ["bogus"]],
  ["--version", ["--version"]],
  ["--version --json", ["--version", "--json"]],
  ["--version --bogus", ["--version", "--bogus"]],
  ["--version --help", ["--version", "--help"]],
  ["--version --compile-timeout 5 --json", ["--version", "--compile-timeout", "5", "--json"]],
  ["--version --compile-timeout x", ["--version", "--compile-timeout", "x"]],
  ["--version --harness missing", ["--version", "--harness", "np0-nosuch-harness.json"]],
  ["--version --run-timeout 7 --json", ["--version", "--run-timeout", "7", "--json"]],
  ["--version p", ["--version", PROJ]],
]) {
  add(name, args);
}

let selected = cases;
if (values.only) selected = cases.filter((c) => new RegExp(values.only, "i").test(c.name));
if (values.list) {
  for (const c of selected) console.log(`${c.isNew ? "new " : "    "}${c.name}   ${JSON.stringify(c.args)}`);
  console.log(`${selected.length} case(s), ${selected.filter((c) => c.isNew).length} naming a new option`);
  process.exit(0);
}

// runTblaunch merges env over process.env: the variables the table does not set are emptied (an empty one is unset)
const cleared = {};
for (const k of Object.keys(process.env)) if (/^TB_(COMPILE|BUILD|COMPILER_RUN|EXE_RUN)_/.test(k) || k === "TB_IDE") cleared[k] = "";

const sha1 = (file) => createHash("sha1").update(readFileSync(file)).digest("hex");

async function runAll(exe, list) {
  useTblaunch(exe);
  const dir = path.dirname(exe);
  const results = new Array(list.length);
  let next = 0;
  async function lane(id) {
    for (;;) {
      const i = next++;
      if (i >= list.length) return;
      const c = list[i];
      try {
        const r = await runTblaunch(c.args, { tag: `np0-${id}`, env: { ...cleared, ...c.env } });
        // a relative path in a message is relative to the folder of the exe under test (the program's current folder)
        const norm = (t) => t.split(dir).join("<cwd>").split(dir.toLowerCase()).join("<cwd>");
        results[i] = { code: r.code, stdout: norm(r.stdout), stderr: norm(r.stderr), dialogs: r.dialogs.length };
      } catch (e) {
        results[i] = { error: String(e.message ?? e) };
      }
    }
  }
  await Promise.all(Array.from({ length: jobs }, (_, id) => lane(id)));
  return results;
}

if (!existsSync(oracleExe) || !existsSync(newExe)) {
  console.error(`np0-cli-table: missing exe: oracle ${oracleExe} (${existsSync(oracleExe)}), under test ${newExe} (${existsSync(newExe)})`);
  process.exit(2);
}
const oracleSha = sha1(oracleExe);
const newSha = sha1(newExe);
const caseKey = (c) => JSON.stringify([c.args, c.env]);

let oracleResults = null;
if (existsSync(cacheFile)) {
  try {
    const cached = JSON.parse(readFileSync(cacheFile, "utf8"));
    if (cached.sha1 === oracleSha) oracleResults = cached.results;
  } catch {
    /* rewritten below */
  }
}
const started = Date.now();
const need = selected.filter((c) => !oracleResults || !(caseKey(c) in oracleResults));
if (need.length) {
  console.log(`oracle ${oracleSha.slice(0, 8)}: running ${need.length} case(s) (${jobs} at a time)`);
  const r = await runAll(oracleExe, need);
  oracleResults ??= {};
  need.forEach((c, i) => {
    oracleResults[caseKey(c)] = r[i];
  });
  writeFileSync(cacheFile, JSON.stringify({ sha1: oracleSha, results: oracleResults }, null, 1));
} else {
  console.log(`oracle ${oracleSha.slice(0, 8)}: ${selected.length} case(s) from ${path.relative(LR, cacheFile)}`);
}
console.log(`under test ${newSha.slice(0, 8)}: running ${selected.length} case(s)`);
const mine = await runAll(newExe, selected);

const firstLine = (s) => s.split(/\r?\n/)[0];
// From tblaunch 9.0 the usage text opens with a version line, `tblaunch 9.0 (contract 9): ...`; it is left out here.
const noVer = (t) => t.replace(/(^|\n)tblaunch \d+\.\d+ \(contract \d+\)[^\n]*\r?\n(?=usage: )/, "$1");
const isUsage = (r) => r && (/^usage: /.test(noVer(r.stdout)) || /^usage: /.test(noVer(r.stderr)) || /\nusage: /.test(noVer(r.stderr)));
function same(a, b) {
  if (a.error || b.error) return false;
  if (a.code !== b.code || a.dialogs !== b.dialogs) return false;
  if (!strictHelp && (isUsage(a) || isUsage(b))) {
    // the usage text is compared by its first words only: a step that documents an option changes the rest
    const usageStd = (r) => (noVer(r.stdout).startsWith("usage: ") ? "usage: tblaunch" : r.stdout);
    const usageErr = (r) => noVer(r.stderr).replace(/usage: [\s\S]*$/, "usage: tblaunch");
    return usageStd(a) === usageStd(b) && usageErr(a) === usageErr(b);
  }
  return a.stdout === b.stdout && a.stderr === b.stderr;
}
let equal = 0;
let differ = 0;
let skipped = 0;
let failed = 0;
const diffs = [];
selected.forEach((c, i) => {
  const a = oracleResults[caseKey(c)];
  const b = mine[i];
  if (a.error || b.error) {
    failed++;
    console.log(`ERROR  ${c.name}: ${a.error ?? ""} ${b.error ?? ""}`);
    return;
  }
  if (c.isNew) {
    skipped++;
    return;
  }
  if (same(a, b)) {
    equal++;
    return;
  }
  differ++;
  diffs.push({ name: c.name, args: c.args, oracle: a, mine: b });
  console.log(`DIFF   ${c.name}  ${JSON.stringify(c.args)}\n   oracle: exit ${a.code} out ${JSON.stringify(firstLine(a.stdout))} err ${JSON.stringify(firstLine(a.stderr))}\n   mine:   exit ${b.code} out ${JSON.stringify(firstLine(b.stdout))} err ${JSON.stringify(firstLine(b.stderr))}`);
});
const kinds = {};
selected.forEach((c, i) => {
  const k = `exit ${mine[i].code}`;
  kinds[k] = (kinds[k] ?? 0) + 1;
});
if (values.out) {
  writeFileSync(
    path.resolve(values.out),
    JSON.stringify({ oracleSha1: oracleSha, sha1: newSha, strictHelp, equal, differ, skipped, failed, diffs, cases: selected.map((c, i) => ({ name: c.name, args: c.args, env: c.env, isNew: c.isNew, oracle: oracleResults[caseKey(c)], mine: mine[i] })) }, null, 1),
  );
}
console.log(`np0-cli-table: ${selected.length} case(s): ${equal} equal, ${differ} differ, ${skipped} naming a new option (not compared), ${failed} could not run; exits of the build under test ${JSON.stringify(kinds)}; ${((Date.now() - started) / 1000).toFixed(0)} s`);
process.exit(failed ? 2 : differ ? 1 : 0);
