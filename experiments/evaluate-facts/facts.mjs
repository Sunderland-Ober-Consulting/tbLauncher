// plan/PLAN-evaluate.md: what the compiler and the IDE's page do for a [TestCase] run by request, measured on the job's build.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/evaluate-facts/facts.mjs <unit> <tblaunch.exe>
//
// The project is projects/evaluate-facts/src, copied into LR_WV_OUT/<unit>-work/ and packed beside it by `tblaunch import`.
// The IDE opens it (experiments/webview-ide/run-tbide.mjs: a private desktop, --settings tbide-test --no-save
// --default-settings) and facts.js measures. Each fact is a `fact:` line; the run's results go to
// LR_WV_OUT/<unit>-work/facts.json. Exit 0 when everything was measured, whatever the facts are; 1 when a step failed.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
const [unit, exeArg, ...rest] = process.argv.slice(2);
if (!unit || !exeArg || rest.length) die("usage: facts.mjs <unit> <tblaunch.exe>");
const exe = path.resolve(exeArg);
if (!existsSync(exe)) die(`no launcher at ${exe}`);
if (!process.env.LR_WV_OUT) die("LR_WV_OUT is not set");
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);

const work = path.join(path.resolve(process.env.LR_WV_OUT), `${unit}-work`);
rmSync(work, { recursive: true, force: true });
const tree = path.join(work, "EvaluateFacts");
const project = path.join(work, "evaluate-facts.twinproj");
cpSync(path.join(root, "projects", "evaluate-facts", "src"), tree, { recursive: true });
const imported = spawnSync(exe, ["import", project, tree], { encoding: "utf8", windowsHide: true });
if (imported.status !== 0) die(`tblaunch import exited ${imported.status}: ${(imported.stdout || "") + (imported.stderr || "")}`);
const scriptOut = path.join(work, "script-out");
mkdirSync(scriptOut, { recursive: true });

const args = [
  path.join(root, "experiments", "webview-ide", "run-tbide.mjs"), unit, "--tblaunch", exe, "--secs", "240", "--",
  project, "--ide", install.exe, "--no-update-recent-files",
  "--script", path.join(here, "facts.js"), "--out", scriptOut, "--read", work,
];
const run = await new Promise((done) => {
  const c = spawn(process.execPath, args, { windowsHide: true });
  let text = "";
  c.stdout.on("data", (d) => (text += d));
  c.stderr.on("data", (d) => (text += d));
  c.on("close", (code) => done({ code, text }));
});
const exitLine = /^exit (-?\d+) after/m.exec(run.text);
console.log(`facts: run-tbide exited ${run.code}; the IDE ${exitLine ? `exited ${exitLine[1]}` : "gave no exit line"}`);
for (const l of run.text.split(/\r?\n/)) if (/script: facts:|script exit|error/i.test(l)) console.log(`  ${l.trim().slice(0, 300)}`);
const resultsFile = path.join(scriptOut, "results.json");
if (!existsSync(resultsFile)) die("the script wrote no results.json");
const r = JSON.parse(readFileSync(resultsFile, "utf8"));
writeFileSync(path.join(work, "facts.json"), JSON.stringify(r, null, 2));

const q = JSON.stringify;
const answer = (x) => (x?.answers ? `${q(x.answer)} after ${x.ms} ms${x.answers > 1 ? `, ${x.answers} answers` : ""}` : "no answer");
const show = (x) => {
  console.log(`fact: ${x.name}: ${answer(x.request)}`);
  console.log(`  events ${q(x.events.map((e) => e.name + (e.body === "null" ? "" : " " + e.body)))}`);
  console.log(`  lines ${q(x.lines)}`);
  console.log(`  state ${q(x.before)}, while ${q(x.while)}, after ${q(x.after)}`);
};
const taken = (label, x) => console.log(`fact: ${label}: refused ${x.refused.length} time(s) ${q([...new Set(x.refused)])} over ${x.ms} ms, then ${answer(x.last.request)}`);
console.log(`fact: handlers ${q(r.names)}`);
for (const [arch, a] of Object.entries(r.arch)) {
  console.log(`== ${arch}, compiler ${a.pid}`);
  if (a.first) taken("the first case after the settle", a.first);
  for (const x of a.cases ?? []) show(x);
  if (a.beside) {
    show(a.beside);
    console.log("  and beside it:");
    show(a.beside.during);
  }
  if (a.besideNext) taken("the next after it", a.besideNext);
  for (const x of a.restart ?? []) {
    console.log(`fact: restart while ${x.name}: compiler ${x.old} -> ${x.pid} settled after ${x.ms} ms; dialogs ${q(x.dialogs)}; its request then ${answer(x.request)}, later ${answer(x.requestLater)}`);
    taken("Passes in the new compiler", x.next);
  }
  if (a.violates) show(a.violates);
  if (a.violatesNext) taken("Passes after the violation", a.violatesNext);
  if (a.dialogs) console.log(`fact: dialogs at the end ${q(a.dialogs)}`);
}
if (r.failed) die(`the script failed: ${r.failed}`);
console.log(`facts: written to ${path.join(work, "facts.json")}`);
