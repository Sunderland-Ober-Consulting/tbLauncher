// plan/PLAN-commands-boxes.md, "Facts to measure": the page's commands, its boxes and its notifications, as a model for
// the automation channel's command.*, dialog.* and notification.* would read them.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/box-facts/facts.mjs <case>-<32|64> <tblaunch.exe>
//
// Cases: boxes (each box a command opens, read, and closed as Escape or its close box does), prompts (the save prompt, a
// progress box, boxes over one another, a failed load), commands (which are enabled in which state, their keys, what it
// costs, how often it changes), notes (the notifications) and pickers (the host calls behind each picker). One IDE each
// (experiments/webview-ide/run-tbide.mjs: a private desktop, nothing saved), facts.js taking the steps. A field's value is never
// printed, only its kind and length, and the licence key's box is not opened. Exit 0 when every step was taken.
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
const m = /^(boxes|prompts|commands|notes|pickers)-(32|64)$/.exec(run || "");
if (!m || !exeArg) die("usage: facts.mjs <boxes|prompts|commands|notes|pickers>-<32|64> <tblaunch.exe>");
const exe = path.resolve(exeArg);
if (!process.env.LR_WV_OUT) die("LR_WV_OUT is not set");
const work = path.join(path.resolve(process.env.LR_WV_OUT), `${run}-work`);
if (existsSync(work)) die(`${work} exists: the job's prepare empties LR_WV_OUT first`);
const scriptOut = path.join(work, "script-out");
mkdirSync(scriptOut, { recursive: true });

const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);

const tree = path.join(work, "FirstDemo", "tree");
cpSync(path.join(root, "modules/tbIDEAutomation/test/conformance/fixture/DesignerDemo"), tree, { recursive: true });
const s = path.join(tree, "Settings");
writeFileSync(s, JSON.stringify({ ...JSON.parse(readFileSync(s, "utf8")), "project.name": "FirstDemo", "project.id": `{${randomUUID().toUpperCase()}}` }, null, "\t"));
const project = path.join(work, "FirstDemo", "FirstDemo.twinproj");
const packed = spawnSync(exe, ["import", project, tree], { encoding: "utf8", windowsHide: true });
if (packed.status !== 0) die(`tblaunch import exited ${packed.status}: ${(packed.stdout || "") + (packed.stderr || "")}`);
const junk = path.join(work, "Junk.twinproj");
writeFileSync(junk, "this is no project\r\n".repeat(50));
writeFileSync(path.join(work, "params.json"), JSON.stringify({ case: m[1], project, junk }));

const ran = await new Promise((done) => {
  const c = spawn(process.execPath, [path.join(root, "experiments", "webview-ide", "run-tbide.mjs"), run, "--tblaunch", exe, "--secs", "80", "--",
    project, "--ide", install.exe, "--script", path.join(here, "facts.js"), "--out", scriptOut, "--read", work], { windowsHide: true });
  let text = "";
  c.stdout.on("data", (d) => (text += d));
  c.stderr.on("data", (d) => (text += d));
  c.on("close", (code) => done({ code, text }));
});
const tidy = (v) => String(v).replaceAll("\\\\", "\\").split(work + "\\").join("<work>\\").split(process.env.USERPROFILE || "\0").join("%USERPROFILE%").split(root).join(".");
console.log(`facts: run-tbide exited ${ran.code}`);
for (const l of ran.text.split(/\r?\n/)) if (/page dialog|no dialog, nobody|script exit|script failed|call (Open|Choose|SaveProjectAs)/i.test(l)) console.log(`  ${tidy(l.trim()).slice(0, 240)}`);
const file = path.join(scriptOut, "results.json");
if (!existsSync(file)) {
  console.log(tidy(ran.text.slice(-3000)));
  die("the script wrote no results.json");
}
const r = JSON.parse(readFileSync(file, "utf8"));
for (const f of r.facts) console.log(tidy(`fact: ${f.name}: ${JSON.stringify(f.got ?? null)}`));
if (r.failed) die(`the script failed: ${r.failed}`);
