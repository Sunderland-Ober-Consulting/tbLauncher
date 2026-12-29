// plan/PLAN-project-open.md, "Facts to measure first": opening, closing and saving a project as the IDE's page does it.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/project-open-facts/facts.mjs <case>-<32|64> <tblaunch.exe>
//   ... facts.mjs pack <tblaunch.exe>     how long tblaunch takes to pack a large project folder (its own)
//
// Cases: open, openquiet (open, with --no-update-recent-files, where the page does not say which project it loads next),
// fail, save, close, early and later (a close while the compiler restarts). One IDE each (experiments/webview-ide/run-tbide.mjs: a private desktop, nothing saved), with
// experiments/project-facts/hook.js in the page from its start, facts.js taking the steps and holder.ps1 holding files. Each
// fact is a `fact:` line with the step's log and the state after it. Exit 0 when every step was taken, whatever it showed.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsImport } from "../../tools/docs-root.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
function die(text) {
  console.log(`facts: FAILED: ${text}`);
  process.exit(1);
}
const [run, exeArg] = process.argv.slice(2);
const m = /^(open|openquiet|fail|save|close|early|later)-(32|64)$/.exec(run || "");
if ((!m && run !== "pack") || !exeArg) die("usage: facts.mjs <open|openquiet|fail|save|close|early|later>-<32|64> | pack <tblaunch.exe>");
const exe = path.resolve(exeArg);
if (!process.env.LR_WV_OUT) die("LR_WV_OUT is not set");
const work = path.join(path.resolve(process.env.LR_WV_OUT), `${run}-work`);
if (existsSync(work)) die(`${work} exists: the job's prepare empties LR_WV_OUT first`);
mkdirSync(work, { recursive: true });

function pack(tree, file) {
  const from = Date.now();
  const r = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (r.status !== 0) die(`tblaunch import exited ${r.status}: ${(r.stdout || "") + (r.stderr || "")}`);
  return Date.now() - from;
}
if (run === "pack") {
  const file = (n) => path.join(work, `large${n}.twinproj`);
  const ms = [1, 2, 3, 4, 5].map((n) => pack(path.join(root, "src", "launcher"), file(n)));
  console.log(`fact: src/launcher packed by tblaunch import, its start included: ${JSON.stringify(ms)} ms, ${statSync(file(1)).size} bytes`);
  process.exit(0);
}

const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);

const DESIGNER = "modules/tbIDEAutomation/test/conformance/fixture/DesignerDemo";
function project(name, from = DESIGNER, settings = {}, then = () => {}) {
  const tree = path.join(work, name, "tree");
  cpSync(path.join(root, from), tree, { recursive: true });
  const s = path.join(tree, "Settings");
  writeFileSync(s, JSON.stringify({ ...JSON.parse(readFileSync(s, "utf8")), "project.name": name, "project.id": `{${randomUUID().toUpperCase()}}`, ...settings }, null, "\t"));
  then(tree);
  const file = path.join(work, name, `${name}.twinproj`);
  pack(tree, file);
  return file;
}
const kind = m[1] === "openquiet" ? "open" : m[1];
const params = { arch: `win${m[2]}`, case: kind };
const AWARE = { "project.depAware": true, "project.largeAddressAware": true };
if (kind === "close") {
  params.project = project("EndlessDemo", "projects/build-facts/src", {}, (tree) => {
    writeFileSync(path.join(tree, "Sources", "Startup.twin"), 'Module Startup\r\n    Public Sub Main()\r\n        Debug.Print "running"\r\n        Do\r\n        Loop\r\n    End Sub\r\nEnd Module\r\n');
  });
} else {
  params.project = project("FirstDemo", DESIGNER, AWARE);
}
if (kind === "open") {
  params.other = project("SecondDemo", DESIGNER, AWARE);
  params.plain = project("PlainDemo", DESIGNER, { "project.depAware": false, "project.largeAddressAware": false });
}
if (kind === "fail") {
  const file = (n, text) => { const f = path.join(work, n); writeFileSync(f, text); return f; };
  params.junk = file("Junk.twinproj", "this is no project\r\n".repeat(200));
  params.empty = file("Empty.twinproj", "");
  params.missing = path.join(work, "Missing.twinproj");
  params.locked = project("LockedDemo");
}
writeFileSync(path.join(work, "params.json"), JSON.stringify(params));
const scriptOut = path.join(work, "script-out");
mkdirSync(scriptOut, { recursive: true });

const holder = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "holder.ps1"), "-Dir", scriptOut], { windowsHide: true, stdio: ["ignore", "inherit", "inherit"] });
const ran = await new Promise((done) => {
  const c = spawn(process.execPath, [path.join(root, "experiments", "webview-ide", "run-tbide.mjs"), run, "--tblaunch", exe, "--secs", "100", "--",
    params.project, "--ide", install.exe, ...(m[1] === "openquiet" ? ["--no-update-recent-files"] : []), "--script", path.join(here, "facts.js"), "--out", scriptOut, "--read", work],
  { windowsHide: true, env: { ...process.env, TBLAUNCH_TEST_PAGE_SCRIPT: path.join(root, "experiments", "project-facts", "hook.js") } });
  let text = "";
  c.stdout.on("data", (d) => (text += d));
  c.stderr.on("data", (d) => (text += d));
  c.on("close", (code) => done({ code, text }));
});
holder.kill();
const tidy = (s) => String(s).replaceAll("\\\\", "\\").split(work + "\\").join("<work>\\").split(process.env.USERPROFILE || "\0").join("%USERPROFILE%").split(root).join(".");
console.log(`facts: run-tbide exited ${ran.code}`);
for (const l of ran.text.split(/\r?\n/)) if (/SaveProject|page dialog|script exit|script failed|variant|main compiler|console: \[BUILD\]/i.test(l)) console.log(`  ${tidy(l.trim()).slice(0, 240)}`);
const file = path.join(scriptOut, "results.json");
if (!existsSync(file)) {
  console.log(tidy(ran.text.slice(-3000)));
  die("the script wrote no results.json");
}
const r = JSON.parse(readFileSync(file, "utf8"));
const show = ({ t, k, ...o }) => tidy(`${k} ${Object.entries(o).filter(([, v]) => v !== undefined).map(([n, v]) => `${n}=${JSON.stringify(v)}`).join(" ")}`);
for (const s of r.steps) {
  console.log(tidy(`fact: ${s.name}: ${JSON.stringify(s.got ?? null)}`));
  for (const e of s.log) console.log(`  ${String(e.t - s.at).padStart(6)} ${show(e)}`);
  console.log(tidy(`  state ${JSON.stringify(s.state)}`));
}
if (r.logAtFailure) for (const e of r.logAtFailure) console.log(`  at failure: ${show(e)}`);
if (r.failed) die(`the script failed: ${r.failed}; state ${tidy(JSON.stringify(r.stateAtFailure))}`);
