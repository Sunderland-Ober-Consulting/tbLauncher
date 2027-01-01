// What the plan of the automation channel's layout is to rest on (plan/PLAN-layout.md): the page's panels, how they are shown, floated
// and docked, its saved layouts, and an add-in's tool window.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/layout-facts/facts.mjs <panels|tools>-<32|64>[-<name>] <tblaunch.exe>
//
// One IDE each (experiments/webview-ide/run-tbide.mjs: a private desktop, nothing saved); facts.js takes the steps, over
// projects/debugger-facts. tools uses Global Search, an add-in the install has. Exit 0 when every step was taken, whatever the facts are.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
const m = /^(panels|tools)-(32|64)(-[0-9]+)?$/.exec(run || "");
if (!m || !exeArg) die("usage: facts.mjs <panels|tools>-<32|64> <tblaunch.exe>");
const exe = path.resolve(exeArg);
if (!process.env.LR_WV_OUT) die("LR_WV_OUT is not set");
const work = path.join(path.resolve(process.env.LR_WV_OUT), `${run}-work`);
if (existsSync(work)) die(`${work} exists: the job's prepare empties LR_WV_OUT first`);
const scriptOut = path.join(work, "script-out");
mkdirSync(scriptOut, { recursive: true });

const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);

const tree = path.join(work, "tree");
cpSync(path.join(root, "projects", "debugger-facts", "src"), tree, { recursive: true });
const project = path.join(work, "Facts.twinproj");
const packed = spawnSync(exe, ["import", project, tree], { encoding: "utf8", windowsHide: true });
if (packed.status !== 0) die(`tblaunch import exited ${packed.status}: ${(packed.stdout || "") + (packed.stderr || "")}`);
writeFileSync(path.join(work, "params.json"), JSON.stringify({ case: m[1] }));

const ran = await new Promise((done) => {
  const c = spawn(process.execPath, [path.join(root, "experiments", "webview-ide", "run-tbide.mjs"), run, "--tblaunch", exe, "--secs", "100", "--",
    project, "--ide", install.exe, "--script", path.join(here, "facts.js"), "--out", scriptOut, "--read", work], { windowsHide: true });
  let text = "";
  c.stdout.on("data", (d) => (text += d));
  c.stderr.on("data", (d) => (text += d));
  c.on("close", (code) => done({ code, text }));
});
const tidy = (v) => String(v).replaceAll("\\\\", "\\").split(work + "\\").join("<work>\\").split(process.env.USERPROFILE || "\0").join("%USERPROFILE%").split(root).join(".");
console.log(`facts: run-tbide exited ${ran.code}`);
const file = path.join(scriptOut, "results.json");
if (!existsSync(file)) {
  console.log(tidy(ran.text.slice(-3000)));
  die("the script wrote no results.json");
}
const r = JSON.parse(readFileSync(file, "utf8"));
for (const f of r.facts) {
  console.log(tidy(`fact: ${f.name}: ${JSON.stringify(f.got)}`));
  for (const l of f.log || []) console.log(tidy(`    ${l}`));
}
if (r.failed) die(`the script failed: ${r.failed}`);
