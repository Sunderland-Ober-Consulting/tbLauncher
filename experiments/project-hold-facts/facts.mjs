// plan/PLAN-project-hold.md, "Facts to measure": a project's open held in the IDE's page, then let go or dropped.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/project-hold-facts/facts.mjs <case>-<32|64> <tblaunch.exe>
//
// Cases: none (no project, to compare with), go (the command line's open held, then let go), drop (held, then dropped, by
// startNow() as the page starts with no project), later (opens held after the start, from the menu's path and the start
// page's) and poke (what else the page does while an open is held). One IDE each (experiments/webview-ide/run-tbide.mjs: a
// private desktop, nothing saved), with hook.js in the page from its start and facts.js taking the steps. Exit 0 when every
// step was taken, whatever it showed.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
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
const m = /^(none|go|drop|later|poke)-(32|64)$/.exec(run || "");
if (!m || !exeArg) die("usage: facts.mjs <none|go|drop|later|poke>-<32|64> <tblaunch.exe>");
const exe = path.resolve(exeArg);
if (!process.env.LR_WV_OUT) die("LR_WV_OUT is not set");
const work = path.join(path.resolve(process.env.LR_WV_OUT), `${run}-work`);
if (existsSync(work)) die(`${work} exists: the job's prepare empties LR_WV_OUT first`);
const scriptOut = path.join(work, "script-out");
mkdirSync(scriptOut, { recursive: true });

const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);

const DESIGNER = "modules/tbIDEAutomation/test/conformance/fixture/DesignerDemo";
function project(name) {
  const tree = path.join(work, name, "tree");
  cpSync(path.join(root, DESIGNER), tree, { recursive: true });
  const s = path.join(tree, "Settings");
  writeFileSync(s, JSON.stringify({ ...JSON.parse(readFileSync(s, "utf8")), "project.name": name, "project.id": `{${randomUUID().toUpperCase()}}` }, null, "\t"));
  const file = path.join(work, name, `${name}.twinproj`);
  const r = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (r.status !== 0) die(`tblaunch import exited ${r.status}: ${(r.stdout || "") + (r.stderr || "")}`);
  return file;
}
const kind = m[1];
const params = { arch: `win${m[2]}`, case: kind, project: kind === "none" ? null : project("FirstDemo"), other: project("SecondDemo") };
writeFileSync(path.join(work, "params.json"), JSON.stringify(params));
const hook = path.join(work, "hook.js");
writeFileSync(hook, (kind === "go" || kind === "drop" ? "window.__holdAtStart = true;\n" : "") + readFileSync(path.join(here, "hook.js"), "utf8"));

const ran = await new Promise((done) => {
  const c = spawn(process.execPath, [path.join(root, "experiments", "webview-ide", "run-tbide.mjs"), run, "--tblaunch", exe, "--secs", "80", "--",
    ...(params.project ? [params.project] : []), "--ide", install.exe, "--script", path.join(here, "facts.js"), "--out", scriptOut, "--read", work],
  { windowsHide: true, env: { ...process.env, TBLAUNCH_TEST_PAGE_SCRIPT: hook } });
  let text = "";
  c.stdout.on("data", (d) => (text += d));
  c.stderr.on("data", (d) => (text += d));
  c.on("close", (code) => done({ code, text }));
});
const tidy = (s) => String(s).replaceAll("\\\\", "\\").split(work + "\\").join("<work>\\").split(process.env.USERPROFILE || "\0").join("%USERPROFILE%").split(root).join(".");
console.log(`facts: run-tbide exited ${ran.code}`);
for (const l of ran.text.split(/\r?\n/)) if (/page dialog|script exit|script failed|variant|main compiler/i.test(l)) console.log(`  ${tidy(l.trim()).slice(0, 240)}`);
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
