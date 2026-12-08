// r27a: tblaunch's built-in timeout defaults equal the docs repo's test/harness.json (contract 2.6, harness.md).
//
//   node phase2/harness-defaults-check.mjs [--file <harness.json>] [--tblaunch <exe>]
//
// Reads the file from `git -C <docs repo> show staging:test/harness.json`, or from --file, runs
// `tblaunch --version --json` (no --harness, no TB_*_TIMEOUT variable: the built-in defaults) and compares each key
// of the file's "timeouts" (projectOpen is the documentation tools' and is not tblaunch's) with the exe's, in seconds.
// Also checks that the file's version is one tblaunch reads (1 or 2, from contract 18), that the exe reports a
// contractVersion, and that the exe takes the file itself: `tblaunch --version --json --harness <file>` exits 0 (so
// its packageTimeouts, version 2, are of a shape tblaunch accepts). Exit 0 equal, 1 a difference, 2 the check could
// not run.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, runTblaunch, useTblaunch } from "./lib.mjs";

const { values } = parseArgs({ options: { file: { type: "string" }, tblaunch: { type: "string" }, help: { type: "boolean", short: "h", default: false } } });
if (values.help) {
  console.log("usage: node phase2/harness-defaults-check.mjs [--file <harness.json>] [--tblaunch <exe>]\nExit codes: 0 equal, 1 a difference, 2 could not run");
  process.exit(0);
}
if (values.tblaunch) useTblaunch(path.resolve(values.tblaunch));

let text;
try {
  text = values.file ? readFileSync(path.resolve(values.file), "utf8") : execFileSync("git", ["-C", DOCS, "show", "staging:test/harness.json"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
} catch (e) {
  console.error(`harness-defaults-check: cannot read the file: ${String(e.stderr || e.message).trim()}`);
  process.exit(2);
}
const file = JSON.parse(text.replace(/^\u{FEFF}/u, ""));
// runTblaunch merges env over process.env, so a variable is emptied (tblaunch reads an empty one as unset), not deleted
const env = {};
for (const k of Object.keys(process.env)) if (/^TB_(COMPILE|BUILD|COMPILER_RUN|EXE_RUN)_/.test(k)) env[k] = "";
const r = await runTblaunch(["--version", "--json"], { tag: "hd", env });
if (r.code !== 0) {
  console.error(`harness-defaults-check: tblaunch --version --json exited ${r.code}: ${r.stderr.trim()}`);
  process.exit(2);
}
const exe = JSON.parse(r.stdout);
const diffs = [];
// the file versions each contract reads: 1 up to contract 17, 1 and 2 from contract 18
const reads = Number.isInteger(exe.contractVersion) && exe.contractVersion >= 18 ? [1, 2] : [1];
if (!reads.includes(file.version)) diffs.push(`the file's version is ${file.version}, tblaunch reads ${reads.join(" and ")}`);
if (!Number.isInteger(exe.contractVersion)) diffs.push(`tblaunch reports no contractVersion`);
if (reads.includes(file.version)) {
  // the exe reads the file itself: a refusal (exit 2) is a difference, with its message
  const dir = mkdtempSync(path.join(os.tmpdir(), "lr-hd-"));
  try {
    const f = path.join(dir, "harness.json");
    writeFileSync(f, text, "utf8");
    const h = await runTblaunch(["--version", "--json", "--harness", f], { tag: "hd-file", env });
    if (h.code !== 0) diffs.push(`tblaunch --harness <the file> exited ${h.code}: ${h.stderr.trim()}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const keys = new Set([...Object.keys(file.timeouts ?? {}).filter((k) => k !== "projectOpen"), ...Object.keys(exe.timeouts ?? {})]);
for (const k of [...keys].sort()) {
  const a = file.timeouts?.[k];
  const b = exe.timeouts?.[k];
  if (a !== b) diffs.push(`${k}: file ${a ?? "(none)"}, tblaunch ${b ?? "(none)"}`);
}
console.log(`harness-defaults-check: contract version ${exe.contractVersion}; ${keys.size} timeouts compared; ${diffs.length ? `${diffs.length} difference(s)` : "equal"}`);
for (const d of diffs) console.log(`  ${d}`);
process.exit(diffs.length ? 1 : 0);
