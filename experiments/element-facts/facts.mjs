// What the plan of the automation channel's elements and input is to rest on (plan/BRIEF-ui.md, "What it asks of a facts
// step"): the page's elements as a backend's IaElementTree would give them, and what input sent to the page does.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/element-facts/facts.mjs <case>-<32|64> <tblaunch.exe>
//
// Cases: tree (how many elements, what one reading costs, which carry a command, a hit test against a copy of the
// rectangles), churn (what changes in the page, and whether an element stays the same object), input (mouse and keys
// through the DevTools protocol on a private desktop: focus, shortcuts, drags, a minimized window), focus (who has the
// keyboard focus after an open), drag (whether a tab, a file and a panel dropped land, the drag intercepted) and
// dragplain (the same with the mouse alone), menus (the bar, the menus and submenus, what opens and closes them, the names they have
// for commands) and find (Quick Find's widget). One IDE each (experiments/webview-ide/run-tbide.mjs: a private desktop, nothing saved);
// facts.js takes the steps over projects/debugger-facts with a long file and 90 small ones added. Exit 0 when every step
// was taken, whatever the facts are.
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
const m = /^(tree|churn|input|focus|drag|dragplain|menus|find)-(32|64)$/.exec(run || "");
if (!m || !exeArg) die("usage: facts.mjs <tree|churn|input|focus|drag|dragplain|menus|find>-<32|64> <tblaunch.exe>");
const exe = path.resolve(exeArg);
if (!process.env.LR_WV_OUT) die("LR_WV_OUT is not set");
const work = path.join(path.resolve(process.env.LR_WV_OUT), `${run}-work`);
if (existsSync(work)) die(`${work} exists: the job's prepare empties LR_WV_OUT first`);
const scriptOut = path.join(work, "script-out");
mkdirSync(scriptOut, { recursive: true });

const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);

const tree = path.join(work, "DebuggerFacts", "tree");
cpSync(path.join(root, "projects", "debugger-facts", "src"), tree, { recursive: true });
// Long.twin, 600 lines, for the scrolling and the opens at a line; the small ones make the project tree scroll
const sources = path.join(tree, "Sources");
const procedures = Array.from({ length: 119 }, (_, i) => `    Public Function Number${i}() As Long\r\n        Dim value As Long\r\n        value = ${i}\r\n        Number${i} = value\r\n    End Function\r\n`);
writeFileSync(path.join(sources, "Long.twin"), `Module LongModule\r\n${procedures.join("")}End Module\r\n`);
// a file to be dropped on a folder, with no small ones that push it out of view
const drags = m[1].startsWith("drag");
if (drags) {
  mkdirSync(path.join(sources, "Inner"));
  writeFileSync(path.join(sources, "Inner", "Within.twin"), "Module Within\r\nEnd Module\r\n");
  writeFileSync(path.join(sources, "MoveMe.twin"), "Module MoveMe\r\nEnd Module\r\n");
}
for (let i = 1; i <= 90 && !drags; i++) writeFileSync(path.join(sources, `Extra${i}.twin`), `Module Extra${i}\r\nEnd Module\r\n`);
const project = path.join(work, "DebuggerFacts", "DebuggerFacts.twinproj");
const packed = spawnSync(exe, ["import", project, tree], { encoding: "utf8", windowsHide: true });
if (packed.status !== 0) die(`tblaunch import exited ${packed.status}: ${(packed.stdout || "") + (packed.stderr || "")}`);
writeFileSync(path.join(work, "params.json"), JSON.stringify({ case: m[1] }));

const ran = await new Promise((done) => {
  const c = spawn(process.execPath, [path.join(root, "experiments", "webview-ide", "run-tbide.mjs"), run, "--tblaunch", exe, "--secs", "150", "--",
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
  const { log, ...got } = f.got && typeof f.got === "object" && !Array.isArray(f.got) ? f.got : { got: f.got };
  console.log(tidy(`fact: ${f.name}: ${JSON.stringify(got)}`));
  for (const l of log || []) console.log(tidy(`    ${l}`));
}
if (r.failed) die(`the script failed: ${r.failed}`);
