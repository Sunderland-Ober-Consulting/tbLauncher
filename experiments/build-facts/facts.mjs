// plan/PLAN-build-model.md, "Facts to measure first": a build, a clean and a run as the IDE's page sees them, on the
// job's build.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/build-facts/facts.mjs <unit>-<32|64> <tblaunch.exe>
//
// Each variant is a copy of projects/build-facts/src with its lines "' @NAME text" made code (UNITS below), under
// LR_WV_OUT/<unit>-<arch>-work/<variant>/BuildFacts, packed beside it by `tblaunch import`. One IDE opens the unit's
// variants one after another (experiments/webview-ide/run-tbide.mjs: a private desktop, --settings tbide-test --no-save
// --default-settings), with hook.js in the page from its start and facts.js taking the steps. Units:
//   plain     builds by the command and the button, a clean, F5, F6, a console line, a menu, a dialog, a restart
//   errors    an error with a diagnostic and one of code generation, each in code that is called and in code that is
//             not; and an exe that cannot be written, since another process holds it open
//   rab       [RunAfterBuild]: a procedure that prints, one that calls Debug.Cls, one that raises an error, and one that
//             prints nothing and never ends (built again meanwhile, then stopped)
//   refused   [RunAfterBuild] with code generation's error in what only the procedure reaches, at once and a second on
//   llvm      an LLVM build; a refusal in the exe; one that only the [RunAfterBuild] procedure reaches, at once and late;
//             and a run that is not refused, one that prints and one that never ends
//   llvm2     LLVM's other refusal ("codegen error occurred when compiling") in the exe, and in what only the procedure
//             reaches, at once and late; and LLVM asked for by an attribute alone, refused and not
//   paths     the default project.buildPath, and none at all
//   folder    the default project.buildPath, the IDE on the exported folder itself (`ide <folder>`)
// Each fact is a `fact:` line with the step's log below it; everything is in <work>/facts.json. Exit 0 when every step
// was taken, whatever it showed; 1 when one could not be.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsImport } from "../../tools/docs-root.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");

const LLVM_EXE = { "compiler.buildOptions": "+llvm" };
const LLVM_RUN = { "compiler.debugOptions": "+llvm" };
const UNITS = {
  plain: [{ name: "plain", steps: ["build", "button", "clean", "f5", "f6", "console", "menu", "dialog", "restart", "build"] }],
  errors: [
    { name: "diag-called", on: ["DIAG", "MAINDIAG"], steps: ["build"] },
    { name: "diag-uncalled", on: ["DIAG"], steps: ["build"] },
    { name: "gen-called", on: ["GEN", "MAINGEN"], steps: ["build"] },
    { name: "gen-uncalled", on: ["GEN"], steps: ["build"] },
    { name: "held", held: true, steps: ["build"] },
  ],
  rab: [
    { name: "rab-print", on: ["RABPRINT"], steps: ["rab", "rab", "clean"] },
    { name: "rab-cls", on: ["RABCLS"], steps: ["rab"] },
    { name: "rab-error", on: ["RABERROR"], steps: ["rab", "stop"] },
    { name: "rab-endless", on: ["RABENDLESS"], steps: ["rab3", "again", "stop"] },
  ],
  refused: [
    { name: "rab-gen", on: ["GEN", "RABGEN"], steps: ["rab"] },
    { name: "rab-gen-late", on: ["GEN", "RABGENLATE"], steps: ["rab"] },
  ],
  llvm: [
    { name: "llvm", settings: LLVM_EXE, steps: ["build", "build"] },
    { name: "llvm-refused", settings: LLVM_EXE, on: ["MID", "MAINMID"], steps: ["build"] },
    { name: "llvm-rab", settings: LLVM_RUN, on: ["MID", "RABMID"], steps: ["rab"] },
    { name: "llvm-rab-late", settings: LLVM_RUN, on: ["MID", "RABMIDLATE"], steps: ["rab"] },
    { name: "llvm-rab-print", settings: LLVM_RUN, on: ["RABPRINT"], steps: ["rab", "rab"] },
    { name: "llvm-rab-endless", settings: LLVM_RUN, on: ["RABENDLESS"], steps: ["rab3", "stop"] },
  ],
  llvm2: [
    { name: "byte-exe", settings: LLVM_EXE, on: ["BYTE", "MAINBYTE"], steps: ["build"] },
    { name: "byte-rab", settings: LLVM_RUN, on: ["BYTE", "RABBYTE"], steps: ["rab"] },
    { name: "byte-rab-late", settings: LLVM_RUN, on: ["BYTE", "RABBYTELATE"], steps: ["rab"] },
    { name: "attr-rab-late", on: ["ATTR", "MID", "RABMIDLATE"], steps: ["rab"] },
    { name: "attr-rab-clean", on: ["ATTR", "RABMIDLATE"], steps: ["rab"] },
  ],
  paths: [
    { name: "template", path: "keep", steps: ["build"] },
    { name: "no-path", path: "none", steps: ["build"] },
  ],
  folder: [{ name: "folder", path: "keep", folder: true, steps: ["build", "clean"] }],
};

function die(text) {
  console.log(`facts: FAILED: ${text}`);
  process.exit(1);
}
const [run, exeArg] = process.argv.slice(2);
const m = /^(\w+)-(32|64)$/.exec(run || "");
if (!m || !UNITS[m[1]] || !exeArg) die(`usage: facts.mjs <${Object.keys(UNITS).join("|")}>-<32|64> <tblaunch.exe>`);
const unit = m[1];
const arch = `win${m[2]}`;
const exe = path.resolve(exeArg);
if (!existsSync(exe)) die(`no launcher at ${exe}`);
if (!process.env.LR_WV_OUT) die("LR_WV_OUT is not set");
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);

const outRoot = path.resolve(process.env.LR_WV_OUT);
const work = path.join(outRoot, `${run}-work`);
if (existsSync(work)) die(`${work} exists: the job's prepare empties LR_WV_OUT first`);
const src = path.join(root, "projects", "build-facts", "src");

let holder = null;
const variants = [];
for (const v of UNITS[unit]) {
  const dir = path.join(work, v.name);
  const tree = path.join(dir, "BuildFacts");
  cpSync(src, tree, { recursive: true });
  const code = path.join(tree, "Sources", "Startup.twin");
  let text = readFileSync(code, "utf8");
  for (const name of v.on || []) {
    const line = new RegExp(`^([ \\t]*)' @${name} (.*)$`, "m");
    if (!line.test(text)) die(`projects/build-facts has no line for @${name}`);
    text = text.replace(line, "$1$2");
  }
  writeFileSync(code, text);
  const settingsFile = path.join(tree, "Settings");
  const settings = JSON.parse(readFileSync(settingsFile, "utf8"));
  Object.assign(settings, v.settings || {}, { "project.id": `{${randomUUID().toUpperCase()}}` });
  const built = path.join(dir, "built", "BuildFacts.exe");
  if (v.path === "none") delete settings["project.buildPath"];
  else if (v.path !== "keep") {
    settings["project.buildPath"] = built;
    mkdirSync(path.dirname(built), { recursive: true });
  }
  writeFileSync(settingsFile, JSON.stringify(settings, null, "\t"));
  if (v.held) {
    // held with no sharing until this script closes the holder's standard input, or ends
    writeFileSync(built, "held");
    holder = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "$f = [IO.File]::Open($env:BF_HELD, 'Open', 'ReadWrite', 'None'); [Console]::Out.WriteLine('held'); [void][Console]::In.ReadToEnd(); $f.Close()"],
    { env: { ...process.env, BF_HELD: built }, windowsHide: true, stdio: ["pipe", "pipe", "inherit"] });
    await new Promise((done) => {
      holder.stdout.once("data", done);
      holder.once("exit", (c) => die(`the process that holds the exe open exited ${c}`));
    });
    holder.removeAllListeners("exit");
  }
  let project = tree;
  if (!v.folder) {
    project = path.join(dir, "BuildFacts.twinproj");
    const r = spawnSync(exe, ["import", project, tree], { encoding: "utf8", windowsHide: true });
    if (r.status !== 0) die(`${v.name}: tblaunch import exited ${r.status}: ${(r.stdout || "") + (r.stderr || "")}`);
  }
  const line = text.split(/\r?\n/).findIndex((l) => l.includes('Debug.Print "Hello"')) + 1;
  variants.push({ name: v.name, project, line, steps: v.steps });
}
writeFileSync(path.join(work, "params.json"), JSON.stringify({ unit, arch, variants }));
const scriptOut = path.join(work, "script-out");
mkdirSync(scriptOut, { recursive: true });

const args = [
  path.join(root, "experiments", "webview-ide", "run-tbide.mjs"), run, "--tblaunch", exe, "--secs", "150", "--",
  variants[0].project, "--ide", install.exe, "--no-update-recent-files",
  "--script", path.join(here, "facts.js"), "--out", scriptOut, "--read", work,
];
const ran = await new Promise((done) => {
  const c = spawn(process.execPath, args, { windowsHide: true, env: { ...process.env, TBLAUNCH_TEST_PAGE_SCRIPT: path.join(here, "hook.js") } });
  let text = "";
  c.stdout.on("data", (d) => (text += d));
  c.stderr.on("data", (d) => (text += d));
  c.on("close", (code) => done({ code, text }));
});
if (holder) holder.stdin.end();

const home = process.env.USERPROFILE || "";
const tidy = (s) => (home ? String(s).split(home).join("%USERPROFILE%") : String(s)).split(root).join(".");
console.log(`facts: run-tbide exited ${ran.code}`);
for (const l of ran.text.split(/\r?\n/)) if (/^exit |no dialog, |answer|test page script|script exit|script failed|error/i.test(l)) console.log(`  ${tidy(l.trim()).slice(0, 300)}`);

// every exe, by its path, that is there now: under the unit's work folder, and the run's own TEMP and APPDATA
const exes = [];
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f);
    else if (/\.exe$/i.test(e.name)) exes.push(`${tidy(f)} (${statSync(f).size} bytes)`);
  }
};
for (const d of [work, path.join(outRoot, run, "temp"), path.join(outRoot, run, "appdata")]) if (existsSync(d)) walk(d);
console.log(`fact: exes there after the run: ${exes.length ? "" : "none"}`);
for (const x of exes) console.log(`  ${x}`);

const resultsFile = path.join(scriptOut, "results.json");
if (!existsSync(resultsFile)) die("the script wrote no results.json");
const r = JSON.parse(readFileSync(resultsFile, "utf8"));
writeFileSync(path.join(work, "facts.json"), JSON.stringify({ ...r, exes }, null, 2));

const show = (e) => {
  const { t, k, ...o } = e;
  if (k === "lock") return `lock ${o.v} <${o.from}`;
  if (k === "licence") return `licence ${o.v}`;
  if (k === "req") return `-> ${o.command}${o.cleanOnly ? " (clean)" : ""}${o.expression ? " " + JSON.stringify(o.expression) : ""}`;
  if (k === "rep") return `<- ${o.command} success ${o.success}${o.message ? " " + JSON.stringify(o.message) : ""}`;
  if (k === "ev") return `ev ${o.name}${o.body ? ` {${o.keys}}` : " (no body)"}${o.percent !== undefined ? " " + o.percent + "%" : ""}${o.output !== undefined ? " " + JSON.stringify(o.output) : ""}`;
  if (k === "add" || k === "upd") return `${k} [${o.cls}] ${JSON.stringify(o.text)}`;
  return `${k} ${o.text || (Object.keys(o).length ? JSON.stringify(o) : "")}`;
};
const print = (v, s) => {
  console.log(`fact: ${v.name} ${s.name}: ${s.end}${s.ms ? ` after ${s.ms} ms` : ""}; then ${JSON.stringify(s.after)}${s.dialogs.length ? `; dialogs ${JSON.stringify(s.dialogs)}` : ""}`);
  // an open's log is long: what the conditions of the plan need of it
  const log = s.name === "open" ? s.log.filter((e) => ["lock", "licence", "socket", "clr", "hookError"].includes(e.k)) : s.log;
  for (const e of log) console.log(tidy(`  ${String(e.t - s.at).padStart(6)} ${show(e)}`));
};
for (const v of r.variants) {
  console.log(`fact: ${v.name}: target ${v.target}${v.targetChanged ? " (changed)" : ""}; licence at the settle ${v.licenceAtSettle}, then ${v.licence}; projectBuildPath ${tidy(v.buildPath)}; projectFilePath ${tidy(v.filePath)}`);
  if (v.open) print(v, v.open);
  for (const s of v.steps) print(v, s);
}
if (r.dropped) console.log(`fact: ${r.dropped} log entries dropped past 50000`);
if (r.failed) die(`the script failed: ${r.failed}`);
console.log(`facts: written to ${tidy(path.join(work, "facts.json"))}`);
