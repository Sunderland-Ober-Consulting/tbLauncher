// Old build against new build: the same command lines of compile, build and run through two tblaunch exes, which must
// give the same exit code, standard output and standard error, in --json and in text, once what differs from run to run
// is masked: a run's buildPush (maskRun), times (every "ms", "at", "from", "to" of the JSON and every "<number> ms" of a text), pids, ports, and the
// numbers of the temp folders the runs make. A refactoring that changes no behaviour (plan/PLAN-refactor.md) passes it.
//
//   node phase2/json-same.mjs --old <tblaunch.exe> --new <tblaunch.exe> [--ide <twinBASIC.exe>] [--only <regex>] [--list] [--llvm]
//
// The cases: an install sample (a packed file) compiled, built and run (no [RunAfterBuild] procedure: exit 3); a
// project folder made from the docs repo's test/example-projects/console with a [RunAfterBuild] probe added, compiled,
// built and run, with --exe; the same folder with a compile error; compile with --stub's default command line; a build
// that fails (Sample 23, no Sub Main: the lines before a bare "[BUILD] failed" are the message); and the refusals a run
// of the verb's command line gives before a compiler starts (24 cases). --llvm adds 12 LLVM builds and a run, among them
// the docs repo's reproducers whose LLVM build is refused (they need a licence that allows LLVM, and no other LLVM build
// on the machine meanwhile, since the cache server is shared). Each case runs the old exe, then the new,
// one at a time, each on a private desktop (lib.mjs runTblaunch) against one private copy of the install, and into
// the same --out folder, emptied before each run. A case that differs is run once more on both before it counts (the
// compiler's timing can move a liveness verdict; the second run says whether the difference is the build's).
//
// Exit codes: 0 every case the same, 1 a case differs twice, 2 the check could not run.
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, installExe, makeCopy, runTblaunch, useTblaunch } from "./lib.mjs";

const { values } = parseArgs({
  options: {
    old: { type: "string" },
    new: { type: "string" },
    ide: { type: "string" },
    only: { type: "string" },
    list: { type: "boolean", default: false },
    llvm: { type: "boolean", default: false },
  },
});
if (!values.old || !values.new) {
  console.error("usage: node phase2/json-same.mjs --old <tblaunch.exe> --new <tblaunch.exe> [--ide <twinBASIC.exe>] [--only <regex>] [--list] [--llvm]\nExit codes: 0 the same, 1 a case differs, 2 could not run");
  process.exit(2);
}
const OLD = path.resolve(values.old);
const NEW = path.resolve(values.new);

const work = path.join(os.tmpdir(), `lr-js-${process.pid}`);
const copyName = `lr-js-copy-${process.pid}`;
process.on("exit", () => {
  for (const d of [work, path.join(os.tmpdir(), copyName)]) rmSync(d, { recursive: true, force: true });
});

const realIde = values.list ? "" : installExe(values.ide);
const ide = values.list ? "" : makeCopy(realIde, copyName);
// the samples come from the install itself (only read; the copy does not hold them)
const installRoot = path.dirname(realIde);
const sample = path.join(work, "samples", "HelloWorld.twinproj");
// Sample 23 has no Sub Main: its build fails with a bare "[BUILD] failed" after the line that says why
const noMain = path.join(work, "samples", "Animals.twinproj");
const probe = path.join(work, "probe");
const broken = path.join(work, "broken");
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

function prepare() {
  mkdirSync(path.join(work, "samples"), { recursive: true });
  cpSync(path.join(installRoot, "projects", "Sample 1.    HelloWorld", "projectName.twinproj"), sample);
  cpSync(path.join(installRoot, "projects", "Sample 23.    OOP Inheritance Example (Animals)", "projectName.twinproj"), noMain);
  cpSync(path.join(DOCS, "test", "example-projects", "console"), probe, { recursive: true });
  writeFileSync(path.join(probe, "Sources", "Probe.twin"), PROBE_TWIN);
  cpSync(probe, broken, { recursive: true });
  writeFileSync(path.join(broken, "Sources", "Broken.twin"), "Module Broken\r\n    Sub Bad()\r\n        Dim x As Long = Undefined1\r\n    End Sub\r\nEnd Module\r\n");
  if (values.llvm) {
    for (const t of LLVM_TREES) cpSync(path.join(DOCS, t, "src"), path.join(work, "llvm", path.basename(t)), { recursive: true });
  }
}

const I = () => ["--ide", ide];
const O = () => ["--out", out];
const CASES = [
  ["compile sample json", () => ["compile", sample, "--json", ...I()]],
  ["compile sample text", () => ["compile", sample, ...I()]],
  ["compile sample win64 json", () => ["compile", sample, "--arch", "win64", "--json", ...I()]],
  ["compile sample stub json", () => ["compile", sample, "--stub", "{stub} --compiler=0", "--json", ...I()]],
  ["compile broken json", () => ["compile", broken, "--json", ...I()]],
  ["compile broken text", () => ["compile", broken, ...I()]],
  ["build sample json", () => ["build", sample, ...O(), "--json", ...I()]],
  ["build sample text", () => ["build", sample, ...O(), ...I()]],
  ["build broken json", () => ["build", broken, ...O(), "--json", ...I()]],
  ["build probe json", () => ["build", probe, ...O(), "--json", ...I()]],
  ["build no-main json", () => ["build", noMain, ...O(), "--json", ...I()]],
  ["build no-main text", () => ["build", noMain, ...O(), ...I()]],
  ["run sample json", () => ["run", sample, ...O(), "--json", ...I()]],
  ["run sample text", () => ["run", sample, ...O(), ...I()]],
  ["run probe json", () => ["run", probe, ...O(), "--json", ...I()]],
  ["run probe text", () => ["run", probe, ...O(), ...I()]],
  ["run probe exe json", () => ["run", probe, ...O(), "--exe", "--json", ...I()]],
  ["run probe exe text", () => ["run", probe, ...O(), "--exe", ...I()]],
  ["run broken text", () => ["run", broken, ...O(), ...I()]],
  ["run probe no-wrap json", () => ["run", probe, ...O(), "--no-wrap", "--json", ...I()]],
  ["refused max-output", () => ["run", probe, "--max-output", "0", ...I()]],
  ["refused cache-threads", () => ["build", probe, "--cache-threads", "x", ...I()]],
  ["refused out parent", () => ["build", probe, "--out", path.join(work, "no", "such"), ...I()]],
  ["refused no install", () => ["compile", sample, "--ide", path.join(work, "nothing.exe")]],
];
// --llvm adds LLVM builds (a licence that allows LLVM; one cache server for the machine, so nothing else may build with
// LLVM meanwhile): a build that links, a run, and the docs repo's reproducers whose LLVM build writes a refusal or a
// codegen failure line (the build-log rule's refusal and failure paths).
const LLVM_TREES = [
  "bugs/filed/llvm-byval-to-byref-sub-codegen",
  "bugs/filed/lset-long-codegen-error",
  "bugs/udt-method-assign-me-codegen",
  "bugs/udt-object-member-let-assignment-codegen",
  "bugs/console-print-udt-linker-error",
];
if (values.llvm) {
  CASES.push(["llvm build sample json", () => ["build", sample, ...O(), "--llvm", "--json", ...I()]]);
  CASES.push(["llvm run probe json", () => ["run", probe, ...O(), "--llvm", "--json", ...I()]]);
  for (const t of LLVM_TREES) {
    const name = path.basename(t);
    CASES.push([`llvm build ${name} json`, () => ["build", path.join(work, "llvm", name), ...O(), "--llvm", "--json", ...I()]]);
    CASES.push([`llvm build ${name} text`, () => ["build", path.join(work, "llvm", name), ...O(), "--llvm", ...I()]]);
  }
}
const selected = CASES.filter(([n]) => !values.only || new RegExp(values.only).test(n));
if (values.list) {
  for (const [n] of selected) console.log(n);
  process.exit(0);
}

const VOLATILE = new Set(["ms", "at", "from", "to", "compilerPid", "rootPort", "pid", "firstPushToLastReplyMs", "doBuildToDone", "launchToDone", "startToDone", "contractVersion", "seq"]); // contractVersion: r45a, old and new differ by the bump (--version is np0's); seq: the compiler numbers every response on the debugger channel, and from contract 39 the heartbeat's (liveness R5) are among them, so buildReply's seq depends on how many came before it

// The JSON with every volatile number replaced, and the temp folders' numbers masked in every string.
function maskJson(v, key) {
  if (Array.isArray(v)) return v.map((x) => maskJson(x, key));
  if (v && typeof v === "object") {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = k === "ports" || k === "timeouts" ? `<${k}>` : maskJson(x, k); // the limits are harness-defaults-check's
    return o;
  }
  if (typeof v === "number" && VOLATILE.has(key)) return "<n>";
  if (typeof v === "string") return maskText(v);
  return v;
}

function maskText(s) {
  return s
    .replace(/\d+(\.\d+)? ms\b/g, "<n> ms")
    .replace(/\b\d\d:\d\d:\d\d\.\d{3}\b/g, "<time>") // the console's clock, as a crash line has it
    .replace(/tblaunch-\d+-\d+/g, "tblaunch-<n>")
    .replace(/(pid|port) \d+/g, "$1 <n>")
    .replace(/"(stub|pid|port|ms)":\d+(\.\d+)?/g, '"$1":<n>');
}

// A run ends at its sentinel, and push 236, which the compiler sends after the procedure has ended, is read before that
// or not: either build gives either value on a busy machine. A build waits for it, so there it is compared.
function maskRun(doc) {
  for (const r of doc.runs ?? []) if ("buildPush" in r) r.buildPush = "<either>";
  return doc;
}

function normalise(stream, verb) {
  const t = stream.trim();
  if (t.startsWith("{")) {
    try {
      const doc = JSON.parse(t);
      return JSON.stringify(maskJson(verb === "run" ? maskRun(doc) : doc), null, 1);
    } catch {
      // not one JSON object: compared as text
    }
  }
  return maskText(stream);
}

async function runOne(exe, args, tag) {
  useTblaunch(exe);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const r = await runTblaunch(args, { tag });
  return { code: r.code, stdout: normalise(r.stdout, args[0]), stderr: normalise(r.stderr, args[0]), dialogs: r.dialogs.length };
}

function differences(a, b) {
  const d = [];
  if (a.code !== b.code) d.push(`exit ${a.code} and ${b.code}`);
  if (a.dialogs !== b.dialogs) d.push(`boxes ${a.dialogs} and ${b.dialogs}`);
  for (const s of ["stdout", "stderr"]) {
    if (a[s] === b[s]) continue;
    const la = a[s].split("\n");
    const lb = b[s].split("\n");
    let i = 0;
    while (i < la.length && i < lb.length && la[i] === lb[i]) i++;
    d.push(`${s} line ${i + 1}: ${JSON.stringify(la[i] ?? "(ends)")} and ${JSON.stringify(lb[i] ?? "(ends)")}`);
  }
  return d;
}

prepare();
console.log(`old ${OLD}\nnew ${NEW}\ninstall copy ${ide}\n${selected.length} case(s)`);
let failed = 0;
for (const [name, argsOf] of selected) {
  const args = argsOf();
  let a = await runOne(OLD, args, "old");
  let b = await runOne(NEW, args, "new");
  let d = differences(a, b);
  let note = "";
  if (d.length) {
    a = await runOne(OLD, args, "old2");
    b = await runOne(NEW, args, "new2");
    const d2 = differences(a, b);
    note = d2.length ? "" : ` (differed once: ${d.join("; ")}; the same on the second run)`;
    d = d2;
  }
  if (d.length) {
    failed++;
    console.log(`DIFF  ${name}: ${d.join("; ")}`);
  } else {
    console.log(`same  ${name}: exit ${a.code}${note}`);
  }
}
console.log(`\n${selected.length - failed} of ${selected.length} cases the same`);
process.exit(failed ? 1 : 0);
