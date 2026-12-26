// Stages a docs repo project for the runner checks (s6/), as scripts/shoot_docs.mjs stages it (its setup's start,
// then Lane.open's stageProject), packed by tblaunch's own `pack` (impexp's packer) into <work>/project.twinproj. The
// docs pictures themselves are shoot_docs's own run now (plan/PLAN-retire-s5-setups.md); only the setups a runner
// check or a probe stages are left:
// - `sample` (the glyphs setup's stageSample): test/shots/sample, with the install's Standard EXE template icon as
//   Resources/ICON/twinBASIC.ico (the template unpacked by tblaunch's `export`);
// - `sample<n>` (Lane.exportSample): the install's Sample <n>, exported by tblaunch's `export`;
// - `helpdemo` (startProject): test/addin/helpdemo;
// - `code-chapter` (startCodeChapter): test/shots/featuremap with test/shots/codechapter copied onto it, and the
//   chapter's project.warnings; `debugging`: the same with test/shots/debugging as well.
// Then, as Lane.open does, Settings gets project.buildPath, an explicit file under the work folder (the default makes
// the IDE ask where on a build), and project.id, a harness id.
//   node experiments/webview-ide/s5/stage-sample.mjs <work folder> [--setup sample|sample<n>|helpdemo|code-chapter|debugging]
//        [--tblaunch <exe>] [--ide <twinBASIC.exe>]
// The work folder is made afresh. Prints the project's path.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CHECKOUT, docsImport, docsPath } from "../../../tools/docs-root.mjs";

const { findIde } = await docsImport("scripts/lib/tb-install.mjs");
const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (n) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : null);
if (!argv[0] || argv[0].startsWith("--")) throw new Error("usage: stage-sample.mjs <work folder> [--setup sample|sample<n>|helpdemo|code-chapter|debugging] [--tblaunch <exe>] [--ide <twinBASIC.exe>]");
const work = path.resolve(argv[0]);
const setup = opt("--setup") ?? "sample";
const tblaunch = path.resolve(opt("--tblaunch") ?? path.join(CHECKOUT, "out", "launcher", "tblaunch.exe"));
const ide = findIde(opt("--ide"));
const SHOTS = docsPath("test", "shots");
// shoot_docs's laneProjectId(2, 0): the harness's id for a lane's project
const PROJECT_ID = "{7B247200-0000-4000-9000-7B2472000000}";
const CODE_CHAPTER_WARNINGS = { errors: [], hints: ["TB0016"], ignored: [], info: ["TB0012"], warnings: [] };

rmSync(work, { recursive: true, force: true });
const src = path.join(work, "project-src");
const extra = {};
if (setup === "sample") {
  cpSync(path.join(SHOTS, "sample"), src, { recursive: true });
  const template = path.join(work, "template");
  execFileSync(tblaunch, ["export", path.join(path.dirname(ide), "projects", "_Standard EXE", "projectName.twinproj"), template], { stdio: "pipe" });
  mkdirSync(path.join(src, "Resources", "ICON"), { recursive: true });
  cpSync(path.join(template, "Resources", "ICON", "twinBASIC.ico"), path.join(src, "Resources", "ICON", "twinBASIC.ico"));
} else if (setup === "helpdemo") {
  cpSync(path.join(SHOTS, "../addin/helpdemo"), src, { recursive: true });
} else if (/^sample\d+$/.test(setup)) {
  // Lane.exportSample: the install's "Sample <n>." folder's one .twinproj, exported
  const projects = path.join(path.dirname(ide), "projects");
  const dirs = readdirSync(projects).filter((d) => d.startsWith(`Sample ${setup.slice(6)}.`));
  if (dirs.length !== 1) throw new Error(`${projects} has ${dirs.length} folders named "Sample ${setup.slice(6)}."`);
  const files = readdirSync(path.join(projects, dirs[0])).filter((f) => /\.twinproj$/i.test(f));
  if (files.length !== 1) throw new Error(`${dirs[0]} holds ${files.length} .twinproj files, not one`);
  execFileSync(tblaunch, ["export", path.join(projects, dirs[0], files[0]), src], { stdio: "pipe" });
} else if (setup === "code-chapter" || setup === "debugging") {
  cpSync(path.join(SHOTS, "featuremap"), src, { recursive: true });
  cpSync(path.join(SHOTS, "codechapter"), src, { recursive: true });
  if (setup === "debugging") cpSync(path.join(SHOTS, "debugging"), src, { recursive: true });
  extra["project.warnings"] = CODE_CHAPTER_WARNINGS;
} else throw new Error(`no setup ${setup}`);
const file = path.join(src, "Settings");
const settings = { ...JSON.parse(readFileSync(file, "utf8")), ...extra };
settings["project.buildPath"] = path.join(work, "out", `${settings["project.name"]}.exe`);
settings["project.id"] = PROJECT_ID;
writeFileSync(file, JSON.stringify(settings, null, "\t"), "utf8");
const project = path.join(work, "project.twinproj");
execFileSync(tblaunch, ["pack", src, project], { stdio: "pipe" });
console.log(project);
