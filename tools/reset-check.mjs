// Checks the rule Session.twin states above ResetBuildRun: every module-level variable is assigned in ResetState or
// ResetBuildRun (so that a second Session.Compile in one process starts from what the first did not leave), or is one of
// the kinds that need no reset, named here: an option (o*, set by the Set* subs before Compile), an array whose count
// is reset, an input Compile assigns before any use, or a constant buffer.
//
//   node tools/reset-check.mjs [<Session.twin>]
//
// Exit codes: 0 the rule holds, 1 a variable is neither reset nor listed (or a listed name is no longer declared), 2 the
// file could not be read or has no ResetState.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] ?? path.join(here, "..", "src", "launcher", "Sources", "Session.twin");

// Arrays whose count is reset in ResetState or ResetBuildRun (the count, then the array).
const COUNTED = {
  bLineCount: "bLines",
  rBuildLogCount: "rBuildLog",
  bRawCount: "bRaw",
  rErasedCount: "rErased",
  rRunOutCount: ["rRunOut", "rRunStamp"],
  bStampCount: "bStamp",
  rRowCount: "rRows",
  mkCount: ["mkNames", "mkTicks"],
  phCount: ["phNames", "phFrom", "phTo"],
  noteCount: "noteList",
  srcCount: "srcUri",
  fileCount: "fileUri",
  pubCount: ["pubUri", "pubDoc"],
  startCount: "startIds",
};
// Assigned by Compile (or its first steps) before anything reads them, or filled only by a reply whose arrival a
// reset rHave* flag records.
const INPUTS = [
  "oTimeoutMs", "tStart", "tLaunch", "rStub", "rDep", "rLaa", "projectPath", "inFolder", "inPacked", "installRoot",
  "licence", "workDir", "commonDir", "langBytes", "folderBytes", "compilerPid", "rPid", "rRootPort",
  "rPorts", "rProjName", "rProjVersion", "rProjVisibility", "rBuildPath", "rExitCode",
  "rLangKeys", "rLangChars", "rLangBytes", "rLangFnv", "chDec",
];
// Never changed after they are made.
const CONSTANT = ["noBytes"];

let text;
try {
  text = readFileSync(file, "utf8");
} catch (e) {
  console.error(`reset-check: ${e.message}`);
  process.exit(2);
}
const lines = text.split(/\r?\n/);
const declared = [];
let inProc = false;
for (const l of lines) {
  if (/^\s*(Public |Private |Friend )?(Function|Sub|Property (Get|Let|Set))\s/.test(l)) inProc = true;
  if (/^\s*End (Function|Sub|Property)\s*$/.test(l)) {
    inProc = false;
    continue;
  }
  if (inProc) continue;
  const m = /^\s*Private\s+(?!Const\b|Declare\b|Type\b|Enum\b)(\w+)(\([^)]*\))?\s+As\s/.exec(l);
  if (m) declared.push(m[1]);
}
function body(name) {
  const a = lines.findIndex((l) => new RegExp(`Private Sub ${name}\\(`).test(l));
  if (a < 0) return null;
  let b = a + 1;
  while (b < lines.length && !/^\s*End Sub\s*$/.test(lines[b])) b++;
  return lines.slice(a + 1, b).join("\n");
}
const reset = body("ResetState");
if (reset === null) {
  console.error(`reset-check: ${file} has no Private Sub ResetState`);
  process.exit(2);
}
const resetText = `${reset}\n${body("ResetBuildRun") ?? ""}`;
const assigned = (n) => new RegExp(`(^|\\n)\\s*(${n}\\s*(\\(.*\\))?\\s*=|ReDim\\s+(Preserve\\s+)?${n}\\b)`).test(resetText);
const allowed = new Set([...INPUTS, ...CONSTANT]);
const problems = [];
for (const [count, arrays] of Object.entries(COUNTED)) {
  for (const a of [arrays].flat()) {
    if (assigned(count)) allowed.add(a);
    else problems.push(`${a}: its count ${count} is not reset`);
  }
}
for (const n of declared) {
  if (/^o[A-Z]/.test(n)) continue;
  if (allowed.has(n) || assigned(n)) continue;
  problems.push(`${n}: neither reset in ResetState or ResetBuildRun nor listed in tools/reset-check.mjs`);
}
for (const n of [...INPUTS, ...CONSTANT, ...Object.values(COUNTED).flat()]) {
  if (!declared.includes(n)) problems.push(`${n}: listed, but not declared in ${path.basename(file)}`);
}
if (problems.length) {
  for (const p of problems) console.error(`reset-check: ${p}`);
  process.exit(1);
}
console.log(`reset-check: ${declared.length} module variables; every one is reset, an option, counted, an input or a constant`);
