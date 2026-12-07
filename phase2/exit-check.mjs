// --json's `exit` against the process's own exit code (CONTRACT.md 3.2): one tblaunch exe, every --json case of
// json-same.mjs and four inputs where the two once disagreed (the design review of 2026-10-19, finding A), each run
// once. A case passes when `runs[0].exit` is the process's code and `failed` is true exactly when that code is 2 or
// more (absent otherwise). The four inputs must also reach the path they are there for, so each names the code it
// is expected to end with:
//   - run --exe with an exe that ends with a code other than 0: 6 (`exit` was the run's 0);
//   - the same with no [RunAfterBuild] procedure: 6 (`exit` was the run's 3);
//   - run of Sample 23, whose build fails: 2 (tbrun's code for a failed build; `failed` was missing);
//   - a run whose build crashes the compiler, which the crash timer ends: 4 (`failed` could be missing). The project
//     is the docs repo's bugs/filed/constantfoldable-declare-crash. A procedure that reads address 0 is not a crash
//     for this: the compiler reports it as the procedure's end (stopped_execution, exit 5).
// And run --tests (contract 12) on a project with a case that fails: 7, with `failed` true; with --only naming the case
// that passes: 0.
//
//   node phase2/exit-check.mjs --tblaunch <tblaunch.exe> [--ide <twinBASIC.exe>] [--only <regex>] [--list]
//
// Each case runs on a private desktop (lib.mjs runTblaunch) against a private copy of the install. LR_PREFIX renames
// the temp folders.
//
// Exit codes: 0 every case agrees, 1 a case disagrees or an input ended with another code, 2 the check could not run.
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, installExe, makeCopy, runTblaunch, useTblaunch } from "./lib.mjs";

const { values } = parseArgs({
  options: {
    tblaunch: { type: "string" },
    ide: { type: "string" },
    only: { type: "string" },
    list: { type: "boolean", default: false },
  },
});
if (!values.tblaunch) {
  console.error("usage: node phase2/exit-check.mjs --tblaunch <tblaunch.exe> [--ide <twinBASIC.exe>] [--only <regex>] [--list]\nExit codes: 0 every case agrees, 1 a case disagrees, 2 could not run");
  process.exit(2);
}
useTblaunch(values.tblaunch);

const prefix = process.env.LR_PREFIX ?? "lr-p2";
const work = path.join(os.tmpdir(), `${prefix}-xc-${process.pid}`);
const copyName = `lr-p2-xc-copy-${process.pid}`;
process.on("exit", () => {
  for (const d of [work, path.join(os.tmpdir(), copyName.replace(/^lr-p2/, prefix))]) rmSync(d, { recursive: true, force: true });
});

const realIde = values.list ? "" : installExe(values.ide);
const ide = values.list ? "" : makeCopy(realIde, copyName);
const installRoot = path.dirname(realIde);
const sample = path.join(work, "samples", "HelloWorld.twinproj");
const noMain = path.join(work, "samples", "Animals.twinproj");
const probe = path.join(work, "probe");
const broken = path.join(work, "broken");
const exeFails = path.join(work, "exe-fails");
const exeFailsNoProbe = path.join(work, "exe-fails-no-probe");
const crash = path.join(work, "samples", "constantfoldable-declare-crash.twinproj");
const tests = path.join(work, "tests");
const out = path.join(work, "out");

const PROBE_TWIN = [
  "Module Probe",
  "    [RunAfterBuild]",
  "    Public Sub RunProbe()",
  '        Debug.Print "first line"',
  '        Debug.Print "  kept blanks  "',
  "        Debug.Print 6 * 7",
  "    End Sub",
  "End Module",
  "",
].join("\r\n");
// run --tests (contract 12): one case that passes and one that raises an error nothing handles, which fails it
const TESTS_TWIN = [
  "[TestFixture]",
  "Module ExitTests",
  "    [TestCase]",
  "    Public Sub Passes()",
  "    End Sub",
  "    [TestCase]",
  "    Public Sub Fails()",
  "        Err.Raise 5",
  "    End Sub",
  "End Module",
  "",
].join("\r\n");
// the exe's Sub Main ends the process with 3, so that --exe's verdict is 6; the IDE run calls only RunProbe
const EXIT_MAIN_TWIN = [
  "Module tbxMain",
  '    Private Declare PtrSafe Sub ExitProcess Lib "kernel32" (ByVal uExitCode As Long)',
  "    Public Sub Main()",
  "        ExitProcess 3",
  "    End Sub",
  "End Module",
  "",
].join("\r\n");

function prepare() {
  mkdirSync(path.join(work, "samples"), { recursive: true });
  cpSync(path.join(installRoot, "projects", "Sample 1.    HelloWorld", "projectName.twinproj"), sample);
  cpSync(path.join(installRoot, "projects", "Sample 23.    OOP Inheritance Example (Animals)", "projectName.twinproj"), noMain);
  const consoleProject = path.join(DOCS, "test", "example-projects", "console");
  cpSync(consoleProject, probe, { recursive: true });
  writeFileSync(path.join(probe, "Sources", "Probe.twin"), PROBE_TWIN);
  cpSync(probe, broken, { recursive: true });
  writeFileSync(path.join(broken, "Sources", "Broken.twin"), "Module Broken\r\n    Sub Bad()\r\n        Dim x As Long = Undefined1\r\n    End Sub\r\nEnd Module\r\n");
  cpSync(probe, exeFails, { recursive: true });
  writeFileSync(path.join(exeFails, "Sources", "tbxMain.twin"), EXIT_MAIN_TWIN);
  cpSync(consoleProject, exeFailsNoProbe, { recursive: true });
  writeFileSync(path.join(exeFailsNoProbe, "Sources", "tbxMain.twin"), EXIT_MAIN_TWIN);
  cpSync(path.join(DOCS, "bugs", "filed", "constantfoldable-declare-crash", "constantfoldable-declare-crash.twinproj"), crash);
  cpSync(consoleProject, tests, { recursive: true });
  writeFileSync(path.join(tests, "Sources", "ExitTests.twin"), TESTS_TWIN);
}

const I = () => ["--ide", ide];
const O = () => ["--out", out];
// [name, arguments, the code an input is there for (undefined: any)]
const CASES = [
  // json-same.mjs's --json cases
  ["compile sample json", () => ["compile", sample, "--json", ...I()]],
  ["compile sample win64 json", () => ["compile", sample, "--arch", "win64", "--json", ...I()]],
  ["compile sample stub json", () => ["compile", sample, "--stub", "{stub} --compiler=0", "--json", ...I()]],
  ["compile broken json", () => ["compile", broken, "--json", ...I()]],
  ["build sample json", () => ["build", sample, ...O(), "--json", ...I()]],
  ["build broken json", () => ["build", broken, ...O(), "--json", ...I()]],
  ["build probe json", () => ["build", probe, ...O(), "--json", ...I()]],
  ["build no-main json", () => ["build", noMain, ...O(), "--json", ...I()]],
  ["run sample json", () => ["run", sample, ...O(), "--json", ...I()]],
  ["run probe json", () => ["run", probe, ...O(), "--json", ...I()]],
  ["run probe exe json", () => ["run", probe, ...O(), "--exe", "--json", ...I()]],
  ["run probe no-wrap json", () => ["run", probe, ...O(), "--no-wrap", "--json", ...I()]],
  // the review's four inputs
  ["run exe-fails exe json", () => ["run", exeFails, ...O(), "--exe", "--json", ...I()], 6],
  ["run exe-fails-no-probe exe json", () => ["run", exeFailsNoProbe, ...O(), "--exe", "--json", ...I()], 6],
  ["run no-main json", () => ["run", noMain, ...O(), "--json", ...I()], 2],
  ["run crash json", () => ["run", crash, ...O(), "--json", ...I()], 4],
  // run --tests (contract 12): a case fails, 7, and `failed` is true for it; the passing case alone, 0
  ["run tests json", () => ["run", tests, "--tests", "--json", ...I()], 7],
  ["run tests only-passing json", () => ["run", tests, "--tests", "--only", "ExitTests.Passes", "--json", ...I()], 0],
];
const selected = CASES.filter(([n]) => !values.only || new RegExp(values.only).test(n));
if (values.list) {
  for (const [n] of selected) console.log(n);
  process.exit(0);
}

function verdict(r, expected) {
  const d = [];
  let j;
  try {
    j = JSON.parse(r.stdout.trim());
  } catch {
    return [`standard output is not one JSON object (exit ${r.code})`];
  }
  const run = j?.runs?.[0];
  if (!run) return [`no runs[0] (exit ${r.code})`];
  if (run.exit !== r.code) d.push(`exit ${run.exit}, the process ${r.code}`);
  const failed = run.failed === true;
  if (failed !== r.code >= 2) d.push(`failed ${JSON.stringify(run.failed)} with the process's ${r.code}`);
  if ("failed" in run && run.failed !== true) d.push(`failed is ${JSON.stringify(run.failed)}, not true or absent`);
  if (expected !== undefined && r.code !== expected) d.push(`the input ended with ${r.code}, not the ${expected} it is there for (message ${JSON.stringify(run.message)}${run.liveness ? `, liveness ${JSON.stringify(run.liveness)}` : ""})`);
  return d;
}

prepare();
console.log(`tblaunch ${path.resolve(values.tblaunch)}\ninstall copy ${ide}\n${selected.length} case(s)`);
let bad = 0;
for (const [name, argsOf, expected] of selected) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const r = await runTblaunch(argsOf(), { tag: "xc" });
  const d = verdict(r, expected);
  if (d.length) {
    bad++;
    console.log(`DIFF  ${name}: ${d.join("; ")}`);
  } else {
    console.log(`same  ${name}: exit ${r.code}`);
  }
}
console.log(`\n${selected.length - bad} of ${selected.length} cases agree`);
process.exit(bad ? 1 : 0);
