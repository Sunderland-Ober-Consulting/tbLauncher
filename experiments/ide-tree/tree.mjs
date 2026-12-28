// plan/PLAN-ide-tree.md, step 5: `tblaunch ide <folder>` written back, end to end, on the job's build.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/ide-tree/tree.mjs <unit> <tblaunch.exe> <case>
//
// The tree is projects/serve1/src, copied into LR_WV_OUT/<unit>-work/serve1. The IDE runs as experiments/webview-ide/
// run-tbide.mjs runs it (a private desktop, --settings tbide-test --no-save), with --export, and tree.js drives it.
// The cases, each judged here from the tree, the run's exit code, its standard error and its log:
//   unchanged  a save with nothing changed: exit 0, the tree byte for byte as it was, the work folder gone
//   edit       an edit to Sources/Helper.twin: exit 0, that file alone changed, with the edit, CRLF as it was
//   lf         the same on a tree whose code files are LF: Helper.twin changed and still LF, the rest as they were
//   linked     Helper.twin a link (.links, a path from the tree's parent): exit 0, the target has the edit, the tree's
//              copy is the target, .links as it was
//   include    a tBLaunch.json that includes Sources/Extra.twin, and the edit made to that file: exit 9, its input and
//              the tree as they were, standard error naming the include
//   outside    Sources/Gen.twin written from outside the IDE before the save: exit 9, nothing written by tblaunch
//              (Gen.twin as the outside write left it, Helper.twin as it was), the export kept in <work>\conflict; then
//              a second ide on the tree is refused (exit 2) for the conflict kept
//   locked     a second ide on the tree while the first runs: exit 2, "another tblaunch ide"
//   leftover   a work folder whose state.json says the last save was not exported: exit 2, naming the folder
//   adddel     Sources/Added.twin made and Sources/Gen.twin deleted in the IDE: exit 0, those two changed alone, Added.twin
//              as the IDE made it (CRLF), Gen.twin gone, the work folder gone
//   saveas     an edit saved, then a second edit saved after a Save As to <work>\saved-as.twinproj: exit 0, Helper.twin
//              alone changed, with the first edit and not the second, the Save As's file written, the work folder gone
// The build cases (contract 71, plan/PLAN-tree-build.md): a `beside` build is <work>\Build\ServeProbe_<arch>.exe, beside
// the tree. Each but the last three also has: exit 0, the work folder gone.
//   build      a build, and a save with nothing changed: the exe beside the tree, the tree byte for byte as it was
//   nopath     the same with no project.buildPath in the tree's Settings
//   fixed      the same with a project.buildPath that has no ${SourcePath}: the exe there, none beside the tree
//   clean      a build, then a clean: no exe beside the tree
//   setting    another setting changed as Project Settings does it, a save, a build: Settings alone changed, and in it
//              that setting alone; the exe beside the tree
//   nopathset  `setting` on a tree with no project.buildPath: the same, and no build path in Settings
//   pathset    project.buildPath itself changed so: Settings has the new text, the exe is there
//   package    a TWINPACK: the tree as it was, the package in the work folder, which is kept and named
//   typed      project.buildPath changed to one with ${SourcePath}: Settings has it as typed, the exe in the work folder,
//              which is kept and named
//   noexport   no --export: the tree as it was, nothing beside it, the exe in the work folder
// Exit 0 when the case held, 1 when it did not or could not be run.
import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsImport } from "../../tools/docs-root.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");

const [unit, exeArg, kase] = process.argv.slice(2);
const fails = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok" : "FAILED"}: ${what}`);
  if (!ok) fails.push(what);
};
function die(text) {
  console.log(`tree: FAILED: ${text}`);
  process.exit(1);
}
if (!unit || !exeArg || !kase) die("usage: tree.mjs <unit> <tblaunch.exe> <case>");
const exe = path.resolve(exeArg);
if (!existsSync(exe)) die(`no launcher at ${exe}`);
if (!process.env.LR_WV_OUT) die("LR_WV_OUT is not set");
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);

const out = path.resolve(process.env.LR_WV_OUT);
const work = path.join(out, `${unit}-work`);
rmSync(work, { recursive: true, force: true });
const tree = path.join(work, "serve1");
cpSync(path.join(root, "projects", "serve1", "src"), tree, { recursive: true });
// tblaunch's work folder for the tree (IdeTree.TreeBegin): the first 16 digits of the SHA-1 of its path in lower case
const treeWork = path.join(process.env.LOCALAPPDATA, "tblaunch", "trees", createHash("sha1").update(tree.toLowerCase(), "utf8").digest("hex").slice(0, 16));
rmSync(treeWork, { recursive: true, force: true });

const HELPER = "Sources/Helper.twin";
const params = { file: HELPER, marker: "Module Helper", line: 3, flag: "go.flag" };
const at = (rel) => path.join(tree, ...rel.split("/"));

if (kase === "lf") {
  for (const f of readdirSync(path.join(tree, "Sources"))) {
    const p = path.join(tree, "Sources", f);
    writeFileSync(p, readFileSync(p, "latin1").replace(/\r\n/g, "\n"), "latin1");
  }
}
let target = null;
if (kase === "linked") {
  target = path.join(work, "shared", "Helper.twin");
  mkdirSync(path.dirname(target), { recursive: true });
  cpSync(at(HELPER), target);
  writeFileSync(path.join(tree, ".links"), `${HELPER}\t\\shared\\Helper.twin\r\n`);
}
let extra = null;
if (kase === "include") {
  extra = path.join(work, "extra", "Extra.twin");
  mkdirSync(path.dirname(extra), { recursive: true });
  writeFileSync(extra, "Module Extra\r\n    Public Function Two() As Long\r\n        Two = 2\r\n    End Function\r\nEnd Module\r\n");
  writeFileSync(path.join(tree, "tBLaunch.json"), JSON.stringify({ include: [["../extra/Extra.twin", "Sources/Extra.twin"]] }));
  Object.assign(params, { file: "Sources/Extra.twin", marker: "Module Extra", line: 3 });
}
const OUTSIDE_TEXT = "Module Gen\r\n    ' written from outside the IDE\r\nEnd Module\r\n";
if (kase === "outside") Object.assign(params, { outside: path.relative(work, at("Sources/Gen.twin")), outsideText: OUTSIDE_TEXT });
const ADDED = "Sources/Added.twin";
const ADDED_TEXT = "Module Added\r\n    Public Const Three As Long = 3\r\nEnd Module\r\n";
if (kase === "adddel") Object.assign(params, { add: ADDED, addText: ADDED_TEXT, del: "Sources/Gen.twin" });
const arch = /-64$/.test(unit) ? "win64" : "win32";
const besideExe = path.join(work, "Build", `ServeProbe_${arch}.exe`);
const workExe = path.join(treeWork, "Build", `ServeProbe_${arch}.exe`);
const ownPath = path.join(work, "own", "mine.exe");
const NEW_DESC = "changed in the IDE";
const TYPED = "${SourcePath}\\Build\\typed.exe";
const BUILDS = {
  build: { steps: [["build"], ["save"]] },
  nopath: { settings: (t) => t.replace(/^\t"project\.buildPath": .*\r?\n/m, ""), steps: [["build"], ["save"]] },
  fixed: { settings: (t) => t.replace(/^(\t"project\.buildPath": ).*,(\r?)$/m, (m, a, z) => `${a}${JSON.stringify(ownPath)},${z}`), steps: [["build"], ["save"]] },
  clean: { steps: [["build"], ["clean"]] },
  setting: { steps: [["set", "project.description", NEW_DESC], ["save"], ["build"]] },
  nopathset: { settings: (t) => t.replace(/^\t"project\.buildPath": .*\r?\n/m, ""), steps: [["set", "project.description", NEW_DESC], ["save"], ["build"]] },
  pathset: { steps: [["set", "project.buildPath", ownPath], ["save"], ["build"]] },
  package: { settings: (t) => t.replace('"Standard EXE"', '"Package TWINPACK"'), steps: [["build"], ["save"]] },
  typed: { steps: [["set", "project.buildPath", TYPED], ["save"], ["build"]] },
  noexport: { steps: [["build"], ["save"]] },
};
if (BUILDS[kase]) {
  const { settings, steps } = BUILDS[kase];
  if (settings) {
    const was = readFileSync(at("Settings"), "utf8");
    const now = settings(was);
    if (now === was) die(`the case ${kase} did not change Settings`);
    writeFileSync(at("Settings"), now);
  }
  Object.assign(params, { steps, arch });
}
const savedAs = path.join(work, "saved-as.twinproj");
if (kase === "saveas") Object.assign(params, { saveAs: savedAs });
if (kase === "leftover") {
  mkdirSync(treeWork, { recursive: true });
  writeFileSync(path.join(treeWork, "state.json"), JSON.stringify({ tree, exported: false }));
}

// every file under a folder, by its path with "/"
function files(dir, rel = "", into = new Map()) {
  for (const n of readdirSync(path.join(dir, rel))) {
    const r = rel ? `${rel}/${n}` : n;
    if (statSync(path.join(dir, r)).isDirectory()) files(dir, r, into);
    else into.set(r, readFileSync(path.join(dir, r)));
  }
  return into;
}
const before = files(tree);
const targetBefore = target ? readFileSync(target) : null;
const extraBefore = extra ? readFileSync(extra) : null;
const changedFiles = () => {
  const now = files(tree);
  const names = new Set([...before.keys(), ...now.keys()]);
  return [...names].filter((n) => !before.has(n) || !now.has(n) || !before.get(n).equals(now.get(n))).sort();
};

// one ide run through run-tbide.mjs: {exit, stderr, log}
function ideArgs(run, scenario) {
  const readDir = path.join(work, `read-${run}`);
  mkdirSync(readDir, { recursive: true });
  writeFileSync(path.join(readDir, "params.json"), JSON.stringify({ ...params, scenario }));
  return {
    readDir,
    args: [
      path.join(root, "experiments", "webview-ide", "run-tbide.mjs"), `${unit}-${run}`, "--tblaunch", exe, "--secs", "90", "--",
      tree, "--ide", install.exe, ...(kase === "noexport" ? [] : ["--export"]), "--script", path.join(here, "tree.js"), "--out", work, "--read", readDir,
    ],
  };
}
function result(run, text) {
  const dir = path.join(out, `${unit}-${run}`);
  const exitLine = /^exit (-?\d+) after/m.exec(text);
  const read = (f) => (existsSync(path.join(dir, f)) ? readFileSync(path.join(dir, f), "utf8") : "");
  const r = { exit: exitLine ? Number(exitLine[1]) : null, stderr: read("stderr.txt"), log: read("tbide.log") };
  console.log(`tree: run ${run}: exit ${r.exit}`);
  for (const l of r.log.split(/\r?\n/)) if (/ tree[ :]|script: tree:|script failed/.test(l)) console.log(`  ${l.trim()}`);
  if (r.stderr.trim()) console.log(`  stderr: ${r.stderr.trim().replace(/\r?\n/g, " | ")}`);
  return r;
}
function ide(run, scenario) {
  const { args } = ideArgs(run, scenario);
  const p = spawnSync(process.execPath, args, { encoding: "utf8", windowsHide: true, maxBuffer: 64 << 20 });
  return result(run, (p.stdout || "") + (p.stderr || ""));
}

const scenario = BUILDS[kase] ? "build" : { unchanged: "save", edit: "edit", lf: "edit", linked: "edit", include: "edit", outside: "outside", locked: "wait", leftover: "save", adddel: "adddel", saveas: "saveas" }[kase];
if (!scenario) die(`no case ${kase}`);

if (kase === "locked") {
  const first = ideArgs("first", "wait");
  const child = spawn(process.execPath, first.args, { windowsHide: true });
  let text = "";
  child.stdout.on("data", (d) => (text += d));
  child.stderr.on("data", (d) => (text += d));
  const done = new Promise((r) => child.on("exit", r));
  // the first run holds the tree once its log says it packed it: then the second
  const log = path.join(out, `${unit}-first`, "tbide.log");
  const t0 = Date.now();
  await new Promise((resolve) => {
    const tick = () => {
      if (existsSync(log) && / tree .*packed into /.test(readFileSync(log, "utf8"))) return resolve();
      if (Date.now() - t0 > 60000) return resolve();
      setTimeout(tick, 250);
    };
    tick();
  });
  const second = ide("second", "save");
  writeFileSync(path.join(first.readDir, params.flag), "go");
  await done;
  const r1 = result("first", text);
  check(second.exit === 2, `the second ide on the tree exited 2 (it gave ${second.exit})`);
  check(/another tblaunch ide/.test(second.stderr), "it said another tblaunch ide has the tree open");
  check(r1.exit === 0, `the first exited 0 (it gave ${r1.exit})`);
} else {
  const r = ide("run", scenario);
  const changed = changedFiles();
  const text = (rel) => readFileSync(at(rel), "latin1");
  if (kase === "unchanged") {
    check(r.exit === 0, `exit 0 (it gave ${r.exit})`);
    check(changed.length === 0, `the tree is as it was (changed: ${changed.join(", ") || "none"})`);
    check(!existsSync(treeWork), "the work folder is gone");
  } else if (kase === "edit" || kase === "lf") {
    check(r.exit === 0, `exit 0 (it gave ${r.exit})`);
    check(changed.length === 1 && changed[0] === HELPER, `only ${HELPER} changed (changed: ${changed.join(", ") || "none"})`);
    check(text(HELPER).includes("' r1"), `${HELPER} has the edit`);
    if (kase === "lf") check(!text(HELPER).includes("\r"), `${HELPER} is still LF`);
    else check((text(HELPER).match(/\r\n/g) || []).length === (text(HELPER).match(/\n/g) || []).length, `${HELPER} is still CRLF`);
    check(!existsSync(treeWork), "the work folder is gone");
  } else if (kase === "linked") {
    check(r.exit === 0, `exit 0 (it gave ${r.exit})`);
    check(readFileSync(target, "latin1").includes("' r1"), "the link's target has the edit");
    check(readFileSync(target).equals(readFileSync(at(HELPER))), "the tree's copy is the target");
    check(!changed.includes(".links"), ".links is as it was");
    check(changed.every((c) => c === HELPER), `nothing but ${HELPER} changed (changed: ${changed.join(", ") || "none"})`);
  } else if (kase === "include") {
    check(r.exit === 9, `exit 9 (it gave ${r.exit})`);
    check(readFileSync(extra).equals(extraBefore), "the include's input is as it was");
    check(changed.length === 0, `the tree is as it was (changed: ${changed.join(", ") || "none"})`);
    check(/tBLaunch\.json includes/.test(r.stderr), "standard error names the include");
  } else if (kase === "outside") {
    check(r.exit === 9, `exit 9 (it gave ${r.exit})`);
    check(text("Sources/Gen.twin") === OUTSIDE_TEXT, "Gen.twin is as the outside write left it");
    check(changed.length === 1 && changed[0] === "Sources/Gen.twin", `nothing else changed (changed: ${changed.join(", ") || "none"})`);
    check(/changed by something else/.test(r.stderr), "standard error says something else changed it");
    check(existsSync(path.join(treeWork, "conflict")), "the export is kept in the work folder's conflict");
    const again = ide("again", "save");
    check(again.exit === 2 && /conflict/.test(again.stderr), `a second ide on the tree is refused for the conflict (exit ${again.exit})`);
  } else if (kase === "leftover") {
    check(r.exit === 2, `exit 2 (it gave ${r.exit})`);
    check(r.stderr.includes(treeWork), "standard error names the work folder");
  } else if (kase === "adddel") {
    check(r.exit === 0, `exit 0 (it gave ${r.exit})`);
    check(changed.join(",") === `${ADDED},Sources/Gen.twin`, `${ADDED} and Sources/Gen.twin alone changed (changed: ${changed.join(", ") || "none"})`);
    check(existsSync(at(ADDED)) && text(ADDED) === ADDED_TEXT, `${ADDED} is as the IDE made it`);
    check(!existsSync(at("Sources/Gen.twin")), "Sources/Gen.twin is deleted");
    check(/ tree: written back: 1 written, 1 deleted/.test(r.log), "the log says 1 written, 1 deleted");
    check(!existsSync(treeWork), "the work folder is gone");
  } else if (kase === "saveas") {
    check(r.exit === 0, `exit 0 (it gave ${r.exit})`);
    check(changed.length === 1 && changed[0] === HELPER, `only ${HELPER} changed (changed: ${changed.join(", ") || "none"})`);
    check(text(HELPER).includes("' r1"), `${HELPER} has the edit saved before the Save As`);
    check(!text(HELPER).includes("' r2"), `${HELPER} does not have the edit saved after it`);
    check(existsSync(savedAs), "the Save As's file was written");
    check(/ tree: the page asked for Save As/.test(r.log), "the log says the page asked for Save As");
    check(!existsSync(treeWork), "the work folder is gone");
  }
  if (BUILDS[kase]) {
    const setNow = JSON.parse(text("Settings"));
    const setWas = JSON.parse(before.get("Settings").toString("utf8"));
    check(r.exit === 0, `exit 0 (it gave ${r.exit})`);
    if (["build", "nopath", "fixed", "clean", "package", "noexport"].includes(kase)) check(changed.length === 0, `the tree is as it was (changed: ${changed.join(", ") || "none"})`);
    if (["setting", "nopathset", "pathset", "typed"].includes(kase)) {
      const [, key, value] = BUILDS[kase].steps[0];
      const diff = [...new Set([...Object.keys(setNow), ...Object.keys(setWas)])].filter((k) => JSON.stringify(setNow[k]) !== JSON.stringify(setWas[k]));
      check(changed.join() === "Settings", `Settings alone changed (changed: ${changed.join(", ") || "none"})`);
      check(diff.join() === key && setNow[key] === value, `in it ${key} alone, as set (changed: ${diff.join(", ") || "none"}; it is ${JSON.stringify(setNow[key])})`);
    }
    const beside = existsSync(path.join(work, "Build")) ? readdirSync(path.join(work, "Build")).join(", ") : "";
    const kept = existsSync(path.join(treeWork, "Build")) ? readdirSync(path.join(treeWork, "Build")).join(", ") : "";
    if (["build", "nopath", "setting", "nopathset"].includes(kase)) check(existsSync(besideExe), `the exe is beside the tree (there: ${beside || "nothing"}; in the work folder: ${kept || "nothing"})`);
    else check(!beside, `nothing is beside the tree (there: ${beside || "nothing"})`);
    if (["fixed", "pathset"].includes(kase)) check(existsSync(ownPath), "the exe is where the path says");
    if (["package", "typed"].includes(kase)) {
      check(!!kept, `the build is in the work folder (there: ${kept || "nothing"})`);
      check(r.stderr.includes(treeWork) && /is kept for it/.test(r.stderr), "standard error names the folder kept");
    } else if (kase === "noexport") {
      check(existsSync(workExe), `the exe is in the work folder (there: ${kept || "nothing"})`);
      check(!r.stderr.trim(), "standard error is empty");
    } else check(!existsSync(treeWork), "the work folder is gone");
  }
  if (target) check(!readFileSync(target).equals(targetBefore) || kase !== "linked", "the target was written");
}
rmSync(treeWork, { recursive: true, force: true });
console.log(fails.length ? `tree: FAILED: ${fails.length} check(s)` : "tree: PASS");
process.exit(fails.length ? 1 : 0);
