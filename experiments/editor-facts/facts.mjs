// What the plan of the automation channel's editor is to rest on (plan/BRIEF-editor.md): how the page opens, edits and draws a file.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/editor-facts/facts.mjs <case>-<32|64>[-<name>] <tblaunch.exe>
//
// Cases: open (when the cursor of an open is final, and what moves it after), edit (the text's versions, undo, and the compiler's answer
// to an edit), drawn (decorations, places, the hover, the completion list, the editor's own commands), tabs (the tabs and their closing)
// and designer (a form's file). One IDE each (experiments/webview-ide/run-tbide.mjs: a private desktop, nothing saved); facts.js takes the
// steps, over projects/debugger-facts with files added, or projects/form-ocx for the designer. Exit 0 when every step was taken, whatever
// the facts are.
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
const m = /^(open|edit|drawn|tabs|designer)-(32|64)(-[0-9]+)?$/.exec(run || "");
if (!m || !exeArg) die("usage: facts.mjs <open|edit|drawn|tabs|designer>-<32|64> <tblaunch.exe>");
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
cpSync(path.join(root, "projects", m[1] === "designer" ? "form-ocx" : "debugger-facts", "src"), tree, { recursive: true });
if (m[1] !== "designer") {
  const sources = path.join(tree, "Sources");
  const procedures = Array.from({ length: 119 }, (_, i) => `    Public Function Number${i}() As Long\r\n        Dim value As Long\r\n        value = ${i}\r\n        Number${i} = value\r\n    End Function\r\n`);
  writeFileSync(path.join(sources, "Long.twin"), `Module LongModule\r\n${procedures.join("")}End Module\r\n`);
  // code that #If leaves out, an error, a warning, and procedures to fold
  writeFileSync(path.join(sources, "Marked.twin"), ["Module Marked", "    #If False Then", "    Public Sub LeftOut()", "    End Sub", "    #End If", "    Public Sub One()", "        Dim unused As Long", "        NoSuchThing 1", "    End Sub", "", "    Public Sub Two()", "        Dim a As Long", "        a = 1", "    End Sub", "", "    Public Sub Three()", "    End Sub", "End Module", ""].join("\r\n"));
  const resources = path.join(tree, "Resources");
  mkdirSync(resources, { recursive: true });
  // one white point
  writeFileSync(path.join(resources, "picture.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC", "base64"));
  writeFileSync(path.join(resources, "words.txt"), "some words\r\n");
  writeFileSync(path.join(resources, "readme.md"), "# A title\r\n");
}
const project = path.join(work, "Facts.twinproj");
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
  console.log(tidy(`fact: ${f.name}: ${JSON.stringify(f.got)}`));
  for (const l of f.log || []) console.log(tidy(`    ${l}`));
}
if (r.failed) die(`the script failed: ${r.failed}`);
