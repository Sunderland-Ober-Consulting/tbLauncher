// The rule modules' test cases (tests/rules/Sources/*Tests.twin): BuildLogRule and CompileDone, with the modules
// they need, which tests/rules/tBLaunch.json includes from src/launcher/Sources/ (Clock, Json, ConsoleText).
//
//   node tests/rules/run.mjs [--arch win32|win64] [--only <names>]
//
// The project folder is copied to a temp folder (lr-rules-<pid>, removed at the end), the includes are put into the
// copy (tools/tblaunch-json.mjs), and the docs repo's scripts/tbrun.mjs --tests runs each [TestCase] in the compiler's
// test mode, printing PASS or FAIL for each. From contract 12, `tblaunch run --tests tests/rules` runs the same
// cases from the folder itself, the includes applied by tblaunch's own packing.
//
// Exit codes: tbrun's (0 every case passed, 1 the project has errors, 7 a case failed, 2 the harness failed),
// and 2 for a mistake in the command line.

import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { requireDocs } from "../../tools/docs-root.mjs";
import { applyIncludes, readIncludes } from "../../tools/tblaunch-json.mjs";

let values;
try {
  ({ values } = parseArgs({ options: { arch: { type: "string", default: "win32" }, only: { type: "string" } } }));
} catch (e) {
  console.error(`${e.message}\nusage: node tests/rules/run.mjs [--arch win32|win64] [--only <names>]`);
  process.exit(2);
}
const here = path.dirname(fileURLToPath(import.meta.url));
const docs = requireDocs();
const stage = mkdtempSync(path.join(os.tmpdir(), `lr-rules-${process.pid}-`));
let code = 2;
try {
  const includes = readIncludes(here);
  cpSync(here, stage, { recursive: true, filter: (src) => !/\.mjs$/i.test(src) });
  applyIncludes(stage, includes);
  const args = [path.join(docs, "scripts", "tbrun.mjs"), stage, "--tests", "--arch", values.arch];
  if (values.only) args.push("--only", values.only);
  const r = spawnSync(process.execPath, args, { stdio: "inherit" });
  code = r.status ?? 2;
} finally {
  rmSync(stage, { recursive: true, force: true });
}
process.exitCode = code;
