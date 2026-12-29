// plan/PLAN-project-model.md, "Facts to measure first": a project's life as the IDE's page sees it, on the job's build.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/project-facts/facts.mjs facts-<32|64> <tblaunch.exe>
//
// The project is a copy of the conformance suite's DesignerDemo (a form), with a .bas that has an error, a .cls and a
// resource added, packed by `tblaunch import`; and a second one to open after it. One IDE (experiments/webview-ide/
// run-tbide.mjs: a private desktop, --settings tbide-test --no-save --default-settings), with hook.js in the page from its
// start and facts.js taking the steps. Each fact is a `fact:` line with the step's log and the state after it; everything
// is in <work>/facts.json. Exit 0 when every step was taken, whatever it showed; 1 when one could not be.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsImport } from "../../tools/docs-root.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
function die(text) {
  console.log(`facts: FAILED: ${text}`);
  process.exit(1);
}
const [run, exeArg] = process.argv.slice(2);
const m = /^facts-(32|64)$/.exec(run || "");
if (!m || !exeArg) die("usage: facts.mjs facts-<32|64> <tblaunch.exe>");
const exe = path.resolve(exeArg);
if (!process.env.LR_WV_OUT) die("LR_WV_OUT is not set");
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);
const work = path.join(path.resolve(process.env.LR_WV_OUT), `${run}-work`);
if (existsSync(work)) die(`${work} exists: the job's prepare empties LR_WV_OUT first`);

function project(name) {
  const tree = path.join(work, name, "DesignerDemo");
  cpSync(path.join(root, "modules/tbIDEAutomation/test/conformance/fixture/DesignerDemo"), tree, { recursive: true });
  const s = path.join(tree, "Settings");
  writeFileSync(s, JSON.stringify({ ...JSON.parse(readFileSync(s, "utf8")), "project.name": name, "project.id": `{${randomUUID().toUpperCase()}}` }, null, "\t"));
  writeFileSync(path.join(tree, "Sources", "Plain.bas"), 'Attribute VB_Name = "Plain"\r\nPublic Sub Wrong()\r\n    Call NoSuchProcedure\r\nEnd Sub\r\n');
  writeFileSync(path.join(tree, "Sources", "Thing.cls"), 'VERSION 1.0 CLASS\r\nBEGIN\r\n  MultiUse = -1\r\nEND\r\nAttribute VB_Name = "Thing"\r\nPublic Value As Long\r\n');
  mkdirSync(path.join(tree, "Resources", "NOTES"), { recursive: true });
  writeFileSync(path.join(tree, "Resources", "NOTES", "note.txt"), "a note\r\n");
  const file = path.join(work, name, `${name}.twinproj`);
  const r = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (r.status !== 0) die(`tblaunch import exited ${r.status}: ${(r.stdout || "") + (r.stderr || "")}`);
  return file;
}
const first = project("FirstDemo");
const other = project("SecondDemo");
writeFileSync(path.join(work, "params.json"), JSON.stringify({ arch: `win${m[1]}`, project: first, other }));
const scriptOut = path.join(work, "script-out");
mkdirSync(scriptOut, { recursive: true });
const ran = await new Promise((done) => {
  const c = spawn(process.execPath, [path.join(root, "experiments", "webview-ide", "run-tbide.mjs"), run, "--tblaunch", exe, "--secs", "120", "--",
    first, "--ide", install.exe, "--no-update-recent-files", "--script", path.join(here, "facts.js"), "--out", scriptOut, "--read", work],
  { windowsHide: true, env: { ...process.env, TBLAUNCH_TEST_PAGE_SCRIPT: path.join(here, "hook.js") } });
  let text = "";
  c.stdout.on("data", (d) => (text += d));
  c.stderr.on("data", (d) => (text += d));
  c.on("close", (code) => done({ code, text }));
});
const tidy = (s) => String(s).split(process.env.USERPROFILE || "\0").join("%USERPROFILE%").split(root).join(".").replace(/\.\\out\\project-facts\\facts-\d+-work\\/g, "<work>\\");
console.log(`facts: run-tbide exited ${ran.code}`);
for (const l of ran.text.split(/\r?\n/)) if (/fs tree|root push .*\((25[0-9]|24[0-9])\)|SaveProject|script exit|script failed|no dialog/i.test(l)) console.log(`  ${tidy(l.trim()).slice(0, 220)}`);
const file = path.join(scriptOut, "results.json");
if (!existsSync(file)) die("the script wrote no results.json");
const r = JSON.parse(readFileSync(file, "utf8"));
writeFileSync(path.join(work, "facts.json"), JSON.stringify(r, null, 2));
const show = ({ t, k, ...o }) => tidy(`${k} ${Object.entries(o).filter(([, v]) => v !== undefined).map(([n, v]) => `${n}=${JSON.stringify(v)}`).join(" ")}`).replaceAll("\\\\", "\\");
let last = "";
for (const s of r.steps) {
  console.log(tidy(`fact: ${s.name}: ${JSON.stringify(s.got ?? null)}`).replaceAll("\\\\", "\\"));
  for (const e of s.log) console.log(`  ${String(e.t - s.at).padStart(6)} ${show(e)}`);
  const { tree, ...state } = s.state;
  console.log(tidy(`  state ${JSON.stringify(state)}`).replaceAll("\\\\", "\\"));
  if (JSON.stringify(tree) !== last) console.log(`  tree ${tree.join("  ")}`);
  last = JSON.stringify(tree);
}
if (r.logAtFailure) for (const e of r.logAtFailure) console.log(`  at failure: ${show(e)}`);
if (r.failed) die(`the script failed: ${r.failed}`);
console.log(`facts: written to ${tidy(path.join(work, "facts.json"))}`);
