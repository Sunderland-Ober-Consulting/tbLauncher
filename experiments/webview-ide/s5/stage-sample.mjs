// Stages a docs repo project for stage 5's pictures (plan/PLAN-webview-ide.md section 22), as scripts/shoot_docs.mjs
// stages it (its setup's start, then Lane.open's stageProject), packed by tblaunch's own `pack` (impexp's packer) into
// <work>/project.twinproj:
// - `sample` (the glyphs setup's stageSample): test/shots/sample, with the install's Standard EXE template icon as
//   Resources/ICON/twinBASIC.ico (the template unpacked by tblaunch's `export`); `code` (startCode): the same with
//   test/shots/code copied onto it;
// - `sample<n>` (Lane.exportSample): the install's Sample <n>, exported by tblaunch's `export`;
// - `helpdemo` (startProject, the project, community and splash setups): test/addin/helpdemo;
// - `projects`, `projects-refs` (stageProjects): test/shots/projects with the template's icon as Resources/ICON/AppIcon.ico
//   and project.exportPath a folder of the tool's own; `projects-refs` also has Microsoft Scripting Runtime's symbol
//   overridden as SR and a type library that is not on the machine (the IDE then opens Project Settings by itself);
// - `codelens` (startCodeLens): test/shots/codelens as it is;
// - `settings-<variant>` (startSettings): the sample with test/shots/settings/<variant>.json as its Settings, the
//   form taken out (but for webview2, whose designer folder is not staged here);
// - `code-chapter` (startCodeChapter): test/shots/featuremap with test/shots/codechapter copied onto it, and the
//   chapter's project.warnings; `debugging`: the same with test/shots/debugging as well.
// Then, as Lane.open does, Settings gets project.buildPath, an explicit file under the work folder (the default makes
// the IDE ask where on a build), and project.id, a harness id.
//   node experiments/webview-ide/s5/stage-sample.mjs <work folder> [--setup sample|code|sample<n>|helpdemo|projects|projects-refs|codelens|settings-<variant>|code-chapter|debugging]
//        [--tblaunch <exe>] [--ide <twinBASIC.exe>]
// The work folder is made afresh. Prints the project's path.
import { findIde } from "../../../../../scripts/lib/tb-install.mjs";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (n) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : null);
if (!argv[0] || argv[0].startsWith("--")) throw new Error("usage: stage-sample.mjs <work folder> [--setup sample|code|sample<n>|helpdemo|projects|projects-refs|codelens|settings-<variant>|code-chapter|debugging] [--tblaunch <exe>] [--ide <twinBASIC.exe>]");
const work = path.resolve(argv[0]);
const setup = opt("--setup") ?? "sample";
const tblaunch = path.resolve(opt("--tblaunch") ?? path.join(here, "../../../../launcher-re/out/launcher/tblaunch.exe"));
const ide = findIde(opt("--ide"));
const SHOTS = fileURLToPath(new URL("../../../../../test/shots", import.meta.url));
// shoot_docs's laneProjectId(2, 0): the harness's id for a lane's project
const PROJECT_ID = "{7B247200-0000-4000-9000-7B2472000000}";
// shoot_docs's MISSING_LIBRARY: a type library that is not on the machine
const MISSING_LIBRARY = {
  id: "{0BADC0DE-1234-4321-ABCD-0123456789AB}",
  lcid: 0,
  name: "Charts Library",
  path32: "C:\Libraries\Charts.tlb",
  path64: "C:\Libraries\Charts.tlb",
  versionMajor: 1,
  versionMinor: 0,
};
const CODE_CHAPTER_WARNINGS = { errors: [], hints: ["TB0016"], ignored: [], info: ["TB0012"], warnings: [] };

rmSync(work, { recursive: true, force: true });
const src = path.join(work, "project-src");
const extra = {};
const settingsVariant = /^settings-(\w+)$/.exec(setup)?.[1];
if (setup === "sample" || setup === "code" || settingsVariant) {
  cpSync(path.join(SHOTS, "sample"), src, { recursive: true });
  const template = path.join(work, "template");
  execFileSync(tblaunch, ["export", path.join(path.dirname(ide), "projects", "_Standard EXE", "projectName.twinproj"), template], { stdio: "pipe" });
  mkdirSync(path.join(src, "Resources", "ICON"), { recursive: true });
  cpSync(path.join(template, "Resources", "ICON", "twinBASIC.ico"), path.join(src, "Resources", "ICON", "twinBASIC.ico"));
  if (setup === "code") cpSync(path.join(SHOTS, "code"), src, { recursive: true });
  if (settingsVariant) {
    // startSettings: test/shots/settings/<variant>.json as the Settings; without the VB package the form cannot
    // compile, so the form and the line that shows it go (webview2 keeps them: keepForm)
    cpSync(path.join(SHOTS, "settings", `${settingsVariant}.json`), path.join(src, "Settings"));
    if (settingsVariant !== "webview2") {
      rmSync(path.join(src, "Sources", "frmMain.twin"));
      rmSync(path.join(src, "Sources", "frmMain.tbform"));
      const main = path.join(src, "Sources", "MainModule.twin");
      writeFileSync(main, readFileSync(main, "utf8").replace("frmMain.Show", 'Debug.Print "Hello"'));
    }
  }
} else if (setup === "projects" || setup === "projects-refs") {
  // stageProjects: the fixture, the template's icon under another name, the Export Path a folder of the tool's own
  cpSync(path.join(SHOTS, "projects"), src, { recursive: true });
  const template = path.join(work, "template");
  execFileSync(tblaunch, ["export", path.join(path.dirname(ide), "projects", "_Standard EXE", "projectName.twinproj"), template], { stdio: "pipe" });
  mkdirSync(path.join(src, "Resources", "ICON"), { recursive: true });
  cpSync(path.join(template, "Resources", "ICON", "twinBASIC.ico"), path.join(src, "Resources", "ICON", "AppIcon.ico"));
  const fixture = path.join(src, "Settings");
  const fs = JSON.parse(readFileSync(fixture, "utf8"));
  fs["project.exportPath"] = path.join(path.parse(tmpdir()).root, "tbshots", "Export");
  if (setup === "projects-refs") {
    fs["project.references"].find((r) => r.name === "Microsoft Scripting Runtime").overrideSymbol = "SR";
    fs["project.references"].push(MISSING_LIBRARY);
  }
  writeFileSync(fixture, `${JSON.stringify(fs, null, "	")}
`);
} else if (setup === "codelens") {
  cpSync(path.join(SHOTS, "codelens"), src, { recursive: true });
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
