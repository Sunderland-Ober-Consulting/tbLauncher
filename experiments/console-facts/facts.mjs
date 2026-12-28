// plan/PLAN-console-model.md: the facts the console model rests on, measured on the job's build.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/console-facts/facts.mjs <unit> <tblaunch.exe> [--flood <n>]
//
// The project is projects/console-facts/src, copied into LR_WV_OUT/<unit>-work/ConsoleFacts and packed beside it by
// `tblaunch import`. The IDE opens it (experiments/webview-ide/run-tbide.mjs: a private desktop, --settings tbide-test
// --no-save --default-settings) and facts.js measures. Each fact is a `fact:` line; the run's results go to
// LR_WV_OUT/<unit>-work/facts.json. Exit 0 when everything was measured, whatever the facts are; 1 when a step of the
// measurement failed.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { docsImport } from "../../tools/docs-root.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");

const { values, positionals } = parseArgs({ allowPositionals: true, options: { flood: { type: "string", default: "200000" } } });
function die(text) {
  console.log(`facts: FAILED: ${text}`);
  process.exit(1);
}
if (positionals.length !== 2) die("usage: facts.mjs <unit> <tblaunch.exe> [--flood <n>]");
const [unit, exeArg] = positionals;
const exe = path.resolve(exeArg);
if (!existsSync(exe)) die(`no launcher at ${exe}`);
if (!process.env.LR_WV_OUT) die("LR_WV_OUT is not set");
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);

const work = path.join(path.resolve(process.env.LR_WV_OUT), `${unit}-work`);
rmSync(work, { recursive: true, force: true });
const tree = path.join(work, "ConsoleFacts");
const project = path.join(work, "console-facts.twinproj");
cpSync(path.join(root, "projects", "console-facts", "src"), tree, { recursive: true });
const imported = spawnSync(exe, ["import", project, tree], { encoding: "utf8", windowsHide: true });
if (imported.status !== 0) die(`tblaunch import exited ${imported.status}: ${(imported.stdout || "") + (imported.stderr || "")}`);
writeFileSync(path.join(work, "params.json"), JSON.stringify({ unit, flood: Number(values.flood) }));
const scriptOut = path.join(work, "script-out");
mkdirSync(scriptOut, { recursive: true });

const args = [
  path.join(root, "experiments", "webview-ide", "run-tbide.mjs"), unit, "--tblaunch", exe, "--secs", "300", "--",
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
const e = (x) => `[${x.cls}${x.ts ? " @" + x.ts : ""}] ${q(x.text)}`;
const logLine = (l) =>
  l.op === "call" ? `${l.fn}(${l.cls ?? ""}${l.html ? ", html" : ""}${l.time ? ", time " + l.time : ""}) ${q(l.text ?? "")}${l.held !== undefined ? ` held ${l.held}` : ""}${l.closing !== undefined ? ` closing ${l.closing}` : ""}${l.via ? ` <${l.via}` : ""}`
    : `${l.op}${l.index !== undefined ? " #" + l.index : ""} ${l.cls ? "[" + l.cls + "] " : ""}${l.text !== undefined ? q(l.text) : ""}${l.held !== undefined ? ` held ${l.held}` : ""}${l.via ? ` <${l.via}` : ""}`;
const stackNames = (s) => [...new Set((s || "").split("\n").slice(1).map((x) => (/at (\S+)/.exec(x) || [])[1]).filter(Boolean))].slice(0, 8).join(" < ");

if (r.start) {
  console.log(`fact: hook: ${r.start.hook}; methods ${q(r.start.methods)}`);
  console.log(`fact: start: ${r.start.entries.length} entries at the settle (${r.start.atMs} ms); useCachedItemHeights ${r.start.useCachedItemHeights}; options ${q(r.start.options)}`);
  for (const x of r.start.entries.slice(0, 30)) console.log(`  ${e(x)}`);
  console.log(`fact: setting debugger.consoleLogTimeTaken: ${q(r.start.timeTakenSetting)}; globals ${q(r.start.settingGlobals)}`);
}
for (const x of r.execute || []) {
  console.log(`fact: execute ${q(x.text)} by ${x.how}: ${x.end} after ${x.ms} ms, echoed at ${x.echoedMs} ms, ` +
    `${x.stopped ? `${x.stopped.ev.replace(/^.*debugger event /, "")} at ${x.stopped.ms} ms` : "no stop"}; input after ${q(x.inputAfter)}; relay kinds ${q(x.kinds)}`);
  for (const l of x.log || []) console.log(`  ${logLine(l)}`);
  console.log(`  entries now:`);
  for (const y of (x.entries || []).slice(x.entriesBefore ? Math.max(0, x.entriesBefore - 1) : 0)) console.log(`    ${e(y)}`);
  for (const v of x.ev || []) console.log(`  ev ${v.slice(0, 200)}`);
}
if (r.dialogsAfterFails) console.log(`fact: dialogs after Fails: ${q(r.dialogsAfterFails.map((d) => d.title + ": " + d.text.slice(0, 120)))}`);
if (r.afterStop) {
  console.log(`fact: tbDebug_Stop after Fails:`);
  for (const l of r.afterStop.log) console.log(`  ${logLine(l)}`);
  for (const v of r.afterStop.ev) console.log(`  ev ${v.slice(0, 200)}`);
}
if (r.clear) {
  console.log(`fact: clear command: ${r.clear.held} entries, then ${r.clear.after}`);
  for (const l of r.clear.log) console.log(`  ${logLine(l)}${l.stack ? " stack " + stackNames(l.stack) : ""}`);
}
if (r.stamps) console.log(`fact: stamps: ${q(r.stamps)}`);
if (r.input) {
  console.log(`fact: input: completion shown ${r.input.shown}; value ${q(r.input.state.value)}; box ${q(r.input.el)}`);
  if (r.input.ctrlSpace) console.log(`fact: input after Ctrl+Space: shown ${r.input.ctrlSpace.shown}; box ${q(r.input.ctrlSpace.el)}`);
  console.log(`fact: input after Escape: value ${q(r.input.afterEscape.value)}, shown ${r.input.afterEscape.shown}`);
}
if (r.flood) console.log(`fact: flood: ${r.flood.end} after ${r.flood.ms} ms; ${r.flood.entryCount} entries; calls ${q(r.flood.logCalls)}; last ${q(r.flood.lastEntries)}`);
if (r.close) {
  console.log(`fact: close: ${r.close.after} entries after`);
  for (const l of r.close.log) console.log(`  ${logLine(l)}${l.stack ? " stack " + stackNames(l.stack) : ""}`);
}
for (const x of r.execute || []) for (const l of x.log || []) if (l.stack) console.log(`fact: ${l.op}${l.fn ? " " + l.fn : ""} in ${q(x.text)} by ${x.how}: stack ${stackNames(l.stack)}`);
if (r.dropped) console.log(`fact: ${r.dropped} log entries dropped past 400000`);
if (r.failed) die(`the script failed: ${r.failed}`);
console.log(`facts: written to ${path.join(work, "facts.json")}`);
