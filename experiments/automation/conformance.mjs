// Runs tbIDEAutomation's conformance suite (the submodule's test/conformance, at the library's pin) against a tblaunch's
// `ide --automation` (CONTRACT.md 2.8, "The automation channel"). The suite starts each IDE on a private tbbroker desktop
// through the documentation repository's scripts/lib/tb-ide.mjs, which it finds by TB_DOCS: set here from
// tools/docs-root.mjs, as every script of this checkout finds that repository.
//
//   node experiments/automation/conformance.mjs <tblaunch.exe> [--addins <dir>]
//
// With --addins (contract 69, plan/PLAN-pin-0.34.md decision 2) the suite's add-in, test/conformance/addin/ConformanceAddin,
// is built with the same tblaunch into <dir>\win32 and <dir>\win64 (as the library's own conformance job does), and the
// suite is given --addins <dir>, so its add-in cases run; without it they skip.
//
// The exit code is the suite's (node --test's): 0 every case passed; 1 when the add-in did not build.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { CHECKOUT, requireDocs } from "../../tools/docs-root.mjs";

const argv = process.argv.slice(2);
const exe = argv[0];
const at = argv.indexOf("--addins");
const addins = at > 0 ? argv[at + 1] : undefined;
if (!exe || exe.startsWith("--") || (at > 0 && (!addins || addins.startsWith("--")))) {
  console.error("usage: node experiments/automation/conformance.mjs <tblaunch.exe> [--addins <dir>]");
  process.exit(2);
}
const docs = requireDocs();
const lib = path.join(CHECKOUT, "modules", "tbIDEAutomation");
const suite = path.join(lib, "test", "conformance", "run.mjs");
const extra = [];
if (addins) {
  const project = path.join(lib, "test", "conformance", "addin", "ConformanceAddin");
  for (const arch of ["win32", "win64"]) {
    // build makes every missing folder of --out (contract 66)
    const b = spawnSync(path.resolve(exe), ["build", project, "--arch", arch, "--out", path.resolve(addins, arch)], { stdio: "inherit" });
    if (b.status !== 0) {
      console.error(`conformance: ConformanceAddin did not build for ${arch}: exit ${b.status ?? b.error?.message}`);
      process.exit(1);
    }
  }
  extra.push("--addins", path.resolve(addins));
}
// {project} (the library's 0.25.0): a case's project goes after the verb, as `ide [<project>]` takes it; dropped when the case
// gives none.
const args = JSON.stringify(["ide", "{project}", "--automation", "{pipe}", "--profile", "{profile}"]);
const r = spawnSync(process.execPath, [suite, path.resolve(exe), args, ...extra], {
  stdio: "inherit",
  cwd: lib,
  env: { ...process.env, TB_DOCS: docs },
});
process.exit(r.status ?? 1);
