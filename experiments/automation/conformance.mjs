// Runs tbIDEAutomation's conformance suite (the submodule's test/conformance, at the library's pin) against a tblaunch's
// `ide --automation` (CONTRACT.md 2.8, "The automation channel"). The suite starts each IDE on a private tbbroker desktop
// through the documentation repository's scripts/lib/tb-ide.mjs, which it finds by TB_DOCS: set here from
// tools/docs-root.mjs, as every script of this checkout finds that repository.
//
//   node experiments/automation/conformance.mjs <tblaunch.exe> [--addins <dir>] [--part <k>/<n>] [--library <dir>]
//
// With --library, the suite of that checkout of tbIDEAutomation in place of the submodule's, to try a release before the pin
// moves to it (jobs/suite-next.job.json). Every file is then given its project as the suite does, project.test.mjs too.
//
// With --part, only every n-th of the suite's files from the k-th (1 to n), in the suite's own order: the n parts together
// are the whole suite, a file added to it included. The suite runs its files one at a time (about 350 s whole), and each
// case starts an IDE of its own, on its own desktop, pipe and profile, so the job runs the parts beside each other.
//
// With --addins (contract 69, plan/PLAN-pin-0.34.md decision 2) the suite's add-in, test/conformance/addin/ConformanceAddin,
// is built with the same tblaunch into <dir>\win32 and <dir>\win64 (as the library's own conformance job does), and the
// suite is given --addins <dir>, so its add-in cases run; without it they skip.
//
// project.test.mjs is given its project packed into a file (--project-file), in a run of its own: its cases of the hold
// (contract 77) start a second IDE on the project the file's first IDE has open, and tblaunch refuses a project folder
// that another run has open (contract 68). A project file has no such lock. projecttree and holdstart have the folders.
// tbIDEAutomation 0.42.3 gives each second IDE a folder of its own: with the pin there, PACKED goes.
//
// TB_BETA=<n>: the IDE, and the add-in's compiler, are the Desktop's install of that BETA; without it, the newest.
//
// The exit code is the suite's (node --test's): 0 every case passed; 1 when the add-in did not build.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { CHECKOUT, docsImport, requireDocs } from "../../tools/docs-root.mjs";

const argv = process.argv.slice(2);
const exe = argv[0];
const at = argv.indexOf("--addins");
const addins = at > 0 ? argv[at + 1] : undefined;
const partAt = argv.indexOf("--part");
const part = partAt > 0 ? /^(\d+)\/(\d+)$/.exec(argv[partAt + 1] ?? "") : undefined;
const [k, n] = part ? [Number(part[1]), Number(part[2])] : [1, 1];
const libraryAt = argv.indexOf("--library");
const library = libraryAt > 0 ? argv[libraryAt + 1] : undefined;
if (!exe || exe.startsWith("--") || (at > 0 && (!addins || addins.startsWith("--"))) || (libraryAt > 0 && (!library || library.startsWith("--"))) || part === null || k < 1 || k > n) {
  console.error("usage: node experiments/automation/conformance.mjs <tblaunch.exe> [--addins <dir>] [--part <k>/<n>] [--library <dir>]");
  process.exit(2);
}
const docs = requireDocs();
const beta = process.env.TB_BETA;
const install = beta ? (await docsImport("scripts/lib/tb-install.mjs")).listIdes().find((i) => String(i.build) === beta) : null;
if (beta && !install) {
  console.error(`conformance: no install of BETA ${beta} on the Desktop`);
  process.exit(2);
}
const ide = install ? ["--ide", install.exe] : [];
const lib = library ? path.resolve(library) : path.join(CHECKOUT, "modules", "tbIDEAutomation");
const suite = path.join(lib, "test", "conformance", "run.mjs");
const files = readdirSync(path.dirname(suite)).filter((f) => f.endsWith(".test.mjs")).sort()
  .map((f) => f.replace(".test.mjs", "")).filter((_, i) => i % n === k - 1);
if (!files.length) {
  console.error(`conformance: part ${k}/${n} has no file`);
  process.exit(2);
}
const PACKED = library ? null : "project";
const extra = [];
// only addin.test.mjs starts its IDE with the add-in
if (addins && files.includes("addin")) {
  const project = path.join(lib, "test", "conformance", "addin", "ConformanceAddin");
  for (const arch of ["win32", "win64"]) {
    // build makes every missing folder of --out (contract 66)
    const b = spawnSync(path.resolve(exe), ["build", project, "--arch", arch, "--out", path.resolve(addins, arch), ...ide], { stdio: "inherit" });
    if (b.status !== 0) {
      console.error(`conformance: ConformanceAddin did not build for ${arch}: exit ${b.status ?? b.error?.message}`);
      process.exit(1);
    }
  }
  extra.push("--addins", path.resolve(addins));
}
// {project} (the library's 0.25.0): a case's project goes after the verb, as `ide [<project>]` takes it; dropped when the case
// gives none.
const args = JSON.stringify(["ide", "{project}", "--automation", "{pipe}", "--profile", "{profile}", ...ide]);
const run = (names, more) => names.length ? spawnSync(process.execPath, [suite, path.resolve(exe), args, "--files", names.join(","), ...extra, ...more], {
  stdio: "inherit",
  cwd: lib,
  env: { ...process.env, TB_DOCS: docs },
}).status ?? 1 : 0;
let code = run(files.filter((f) => f !== PACKED), []);
if (files.includes(PACKED)) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "tblaunch-conformance-"));
  const file = path.join(dir, "ConformanceDemo.twinproj");
  const p = spawnSync(path.resolve(exe), ["import", file, path.join(lib, "test", "conformance", "fixture", "ConformanceDemo")], { stdio: "inherit" });
  if (p.status !== 0) {
    console.error(`conformance: ConformanceDemo was not packed: exit ${p.status ?? p.error?.message}`);
    code = 1;
  } else code = run([PACKED], ["--project-file", file]) || code;
  rmSync(dir, { recursive: true, force: true });
}
process.exit(code);
