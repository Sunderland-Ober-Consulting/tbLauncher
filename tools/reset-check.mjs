// Checks the rule Session.twin states above ResetBuildRun, for Session.twin and for the modules that hold the state of
// its compile-done rule, its build-log rule and its console (CompileDone.twin, BuildLogRule.twin, ConsoleStore.twin):
// every module-level variable is assigned in the module's reset procedures (Session's ResetState and ResetBuildRun;
// CompileDone's ClearRule, which ResetState calls; BuildLogRule's ClearLog, which FinishBuild calls before each use;
// ConsoleStore's ResetConsole, which ResetBuildRun calls), so that a second
// Session.Compile in one process starts from what the first did not leave, or is one of the kinds that need no reset,
// named here: an option (o*, set by the Set* subs before Compile), an array whose count is reset, an input Compile
// assigns before any use, or a constant buffer.
//
//   node tools/reset-check.mjs [<Sources folder>]
//
// Exit codes: 0 the rule holds, 1 a variable is neither reset nor listed (or a listed name is no longer declared, or
// ResetState does not call ClearRule), 2 a file could not be read or has no reset procedure.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2] ?? path.join(here, "..", "src", "launcher", "Sources");

const MODULES = [
  {
    file: "Session.twin",
    resets: ["ResetState", "ResetBuildRun"],
    // a call each reset text must hold
    calls: ["CompileDone.ClearRule", "ConsoleStore.ResetConsole"],
    // Reset by a Sub of the module's own that a reset procedure calls: the Sub, then what it must set.
    through: { LvHbStop: ["lvHbTimer"] },
    // Arrays whose count is reset (the count, then the array).
    counted: {
      rBuildLogCount: "rBuildLog",
      rRunOutCount: ["rRunOut", "rRunStamp"],
      rRowCount: "rRows",
      mkCount: ["mkNames", "mkTicks"],
      phCount: ["phNames", "phFrom", "phTo"],
      noteCount: "noteList",
      tResCount: ["tResName", "tResPass", "tResDetail", "tResTimedOut"],
      crashFileCount: "crashFiles",
      svFileCount: ["svUri", "svText", "svLoaded"],
    },
    // Assigned by Compile (or its first steps) before anything reads them, or filled only by a reply whose arrival a
    // reset rHave* flag records.
    inputs: [
      "oTimeoutMs", "tStart", "tLaunch", "rStub", "rDep", "rLaa", "projectPath", "inFolder", "inPacked", "installRoot",
      "licence", "workDir", "commonDir", "langBytes", "folderBytes", "compilerPid", "rPid", "rRootPort",
      "rPorts", "rProjName", "rProjVersion", "rProjVisibility", "rBuildPath", "rExitCode",
      "rLangKeys", "rLangChars", "rLangBytes", "rLangFnv", "chDec", "projBytes",
    ],
    // Never changed after they are made.
    constant: ["noBytes"],
  },
  {
    file: "CompileDone.twin",
    resets: ["ClearRule"],
    calls: [],
    counted: {
      cdSrcCount: "cdSrcUri",
      cdFileCount: "cdFileUri",
      cdFormCount: "cdFormUri",
      cdPubCount: ["cdPubUri", "cdPubDoc", "cdPubFresh"],
      cdStartCount: "cdStartIds",
    },
    inputs: [],
    constant: [],
  },
  {
    // emptied by Session.ResetBuildRun before each build
    file: "ConsoleStore.twin",
    resets: ["ResetConsole"],
    calls: [],
    counted: { csLineCount: "csLines", csRawCount: "csRaw", csStampCount: "csStamp", csErasedCount: "csErased" },
    inputs: [],
    constant: [],
  },
  {
    // cleared by FinishBuild before each use
    file: "BuildLogRule.twin",
    resets: ["ClearLog"],
    calls: [],
    counted: { blLeadCount: "blLead" },
    inputs: [],
    constant: [],
  },
];

const problems = [];
let total = 0;
for (const mod of MODULES) {
  const file = path.join(dir, mod.file);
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
  total += declared.length;
  const body = (name) => {
    const a = lines.findIndex((l) => new RegExp(`^\\s*(Public |Private )?Sub ${name}\\(`).test(l));
    if (a < 0) return null;
    let b = a + 1;
    while (b < lines.length && !/^\s*End Sub\s*$/.test(lines[b])) b++;
    return lines.slice(a + 1, b).join("\n");
  };
  const bodies = [];
  for (const r of mod.resets) {
    const t = body(r);
    if (t === null && r === mod.resets[0]) {
      console.error(`reset-check: ${file} has no Sub ${r}`);
      process.exit(2);
    }
    bodies.push(t ?? "");
  }
  // a Sub named in `through` counts as part of the reset text only where a reset procedure calls it
  for (const [sub, names] of Object.entries(mod.through ?? {})) {
    const t = body(sub);
    if (t === null || !new RegExp(`(^|\\n)\\s*${sub}\\s*(\\n|$)`).test(bodies.join("\n"))) problems.push(`${mod.file}: ${sub}, which resets ${names.join(", ")}, is not called by ${mod.resets.join(" or ")}`);
    else bodies.push(t);
  }
  const resetText = bodies.join("\n");
  const where = mod.resets.join(" or ");
  for (const c of mod.calls) {
    if (!new RegExp(`(^|\\n)\\s*${c.replace(".", "\\.")}(\\s[^\\n]*)?(\\n|$)`).test(resetText)) {
      problems.push(`${mod.file}: ${where} does not call ${c}`);
    }
  }
  const assigned = (n) => new RegExp(`(^|\\n)\\s*(${n}\\s*(\\(.*\\))?\\s*=|ReDim\\s+(Preserve\\s+)?${n}\\b)`).test(resetText);
  const allowed = new Set([...mod.inputs, ...mod.constant]);
  for (const [count, arrays] of Object.entries(mod.counted)) {
    for (const a of [arrays].flat()) {
      if (assigned(count)) allowed.add(a);
      else problems.push(`${mod.file}: ${a}: its count ${count} is not reset`);
    }
  }
  for (const n of declared) {
    if (/^o[A-Z]/.test(n)) continue;
    if (allowed.has(n) || assigned(n)) continue;
    problems.push(`${mod.file}: ${n}: neither reset in ${where} nor listed in tools/reset-check.mjs`);
  }
  for (const n of [...mod.inputs, ...mod.constant, ...Object.values(mod.counted).flat()]) {
    if (!declared.includes(n)) problems.push(`${mod.file}: ${n}: listed, but not declared`);
  }
}
if (problems.length) {
  for (const p of problems) console.error(`reset-check: ${p}`);
  process.exit(1);
}
console.log(
  `reset-check: ${total} module variables in ${MODULES.map((m) => m.file).join(" and ")}; every one is reset, an option, counted, an input or a constant`,
);
