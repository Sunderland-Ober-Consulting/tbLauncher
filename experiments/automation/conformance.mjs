// Runs tbIDEAutomation's conformance suite (the submodule's test/conformance, at the library's pin) against a tblaunch's
// `ide --automation` (CONTRACT.md 2.8, "The automation channel"). The suite starts each IDE on a private tbbroker desktop
// through the documentation repository's scripts/lib/tb-ide.mjs, which it finds by TB_DOCS: set here from
// tools/docs-root.mjs, as every script of this checkout finds that repository.
//
//   node experiments/automation/conformance.mjs <tblaunch.exe>
//
// The exit code is the suite's (node --test's): 0 every case passed.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { CHECKOUT, requireDocs } from "../../tools/docs-root.mjs";

const [exe] = process.argv.slice(2);
if (!exe) {
  console.error("usage: node experiments/automation/conformance.mjs <tblaunch.exe>");
  process.exit(2);
}
const docs = requireDocs();
const suite = path.join(CHECKOUT, "modules", "tbIDEAutomation", "test", "conformance", "run.mjs");
// {project} (the library's 0.25.0): a case's project goes after the verb, as `ide [<project>]` takes it; dropped when the case
// gives none.
const args = JSON.stringify(["ide", "{project}", "--automation", "{pipe}", "--profile", "{profile}"]);
const r = spawnSync(process.execPath, [suite, path.resolve(exe), args], {
  stdio: "inherit",
  cwd: path.join(CHECKOUT, "modules", "tbIDEAutomation"),
  env: { ...process.env, TB_DOCS: docs },
});
process.exit(r.status ?? 1);
