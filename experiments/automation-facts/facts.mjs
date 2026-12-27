// plan/PLAN-pin-0.25.md, step 2: the facts the compiler model rests on, measured on the job's build.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/automation-facts/facts.mjs <unit> <tblaunch.exe> [--rounds <n>]
//
// <unit> starts with problems, status, restart, target or crash (facts.js says what each measures). The project is
// projects/problems-facts/src, copied into LR_WV_OUT/<unit>-work/ProblemsFacts and packed beside it by `tblaunch
// import`. The IDE opens it (experiments/webview-ide/run-tbide.mjs: a private desktop, --settings tbide-test --no-save
// --default-settings) and facts.js measures. For `crash` this script ends the compiler each kill-<n>.txt names, by its
// pid (fs.watch on the script's --out; the pid is checked to be a twinBASIC compiler's first), and nothing else.
// Each fact is a `fact:` line; the run's results go to LR_WV_OUT/<unit>-work/facts.json. Exit 0 when everything was
// measured, whatever the facts are; 1 when a step of the measurement failed.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, watch, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { docsImport } from "../../tools/docs-root.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");

const { values, positionals } = parseArgs({ allowPositionals: true, options: { rounds: { type: "string", default: "5" } } });
function die(text) {
  console.log(`facts: FAILED: ${text}`);
  process.exit(1);
}
if (positionals.length !== 2) die("usage: facts.mjs <unit> <tblaunch.exe> [--rounds <n>]");
const [unit, exeArg] = positionals;
const kind = ["problems", "status", "restart", "target", "crash"].find((k) => unit.startsWith(k));
if (!kind) die(`no such unit: ${unit}`);
const exe = path.resolve(exeArg);
if (!existsSync(exe)) die(`no launcher at ${exe}`);
if (!process.env.LR_WV_OUT) die("LR_WV_OUT is not set");
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);

const work = path.join(path.resolve(process.env.LR_WV_OUT), `${unit}-work`);
rmSync(work, { recursive: true, force: true });
const tree = path.join(work, "ProblemsFacts");
const project = path.join(work, "problems-facts.twinproj");
cpSync(path.join(root, "projects", "problems-facts", "src"), tree, { recursive: true });
const imported = spawnSync(exe, ["import", project, tree], { encoding: "utf8", windowsHide: true });
if (imported.status !== 0) die(`tblaunch import exited ${imported.status}: ${(imported.stdout || "") + (imported.stderr || "")}`);
writeFileSync(path.join(work, "params.json"), JSON.stringify({ unit, rounds: Number(values.rounds) }));
const scriptOut = path.join(work, "script-out");
mkdirSync(scriptOut, { recursive: true });

// crash: each kill-<n>.txt the script writes names the compiler to end
const kills = [];
let watcher = null;
if (kind === "crash") {
  const seen = new Set();
  watcher = watch(scriptOut, (_, name) => {
    const m = /^kill-(\d+)\.txt$/.exec(name || "");
    if (!m || seen.has(name)) return;
    let text = "";
    try {
      text = readFileSync(path.join(scriptOut, name), "utf8").trim();
    } catch {
      return;
    }
    if (!/^\d+$/.test(text)) return; // not all written yet: the next event has it
    seen.add(name);
    const pid = Number(text);
    const list = spawnSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true }).stdout || "";
    const image = (/^"([^"]+)"/m.exec(list) || [])[1] || "";
    const k = { n: Number(m[1]), pid, image, at: Date.now() };
    if (!/^twinBASIC_win(32|64)/i.test(image)) k.refused = "not a twinBASIC compiler";
    else {
      try {
        process.kill(pid);
        k.ended = true;
      } catch (e) {
        k.error = e.message;
      }
    }
    kills.push(k);
    console.log(`facts: kill ${JSON.stringify(k)}`);
  });
}

const args = [
  path.join(root, "experiments", "webview-ide", "run-tbide.mjs"), unit, "--tblaunch", exe, "--secs", kind === "problems" || kind === "status" ? "120" : "240", "--",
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
if (watcher) watcher.close();
const exitLine = /^exit (-?\d+) after/m.exec(run.text);
console.log(`facts: run-tbide exited ${run.code}; the IDE ${exitLine ? `exited ${exitLine[1]}` : "gave no exit line"}`);
// the host's lines that say which compiler is which: its stub (so its arch), Safe Mode, the ends the page asked for
const stubs = new Map();
for (const l of run.text.split(/\r?\n/)) {
  const m = /compiler (twinBASIC_win\S+) pid (\d+)/.exec(l);
  if (m) stubs.set(Number(m[2]), m[1]);
  if (/compiler twinBASIC_win\S+ pid|Safe Mode|ended compiler|not ours|script: facts: settled|script exit|error/i.test(l)) console.log(`  ${l.trim()}`);
}
const resultsFile = path.join(scriptOut, "results.json");
if (!existsSync(resultsFile)) die("the script wrote no results.json");
const results = JSON.parse(readFileSync(resultsFile, "utf8"));
results.stubs = Object.fromEntries(stubs);
results.kills = kills;
writeFileSync(path.join(work, "facts.json"), JSON.stringify(results, null, 2));
if (results.failed) die(`the script failed: ${results.failed}`);

const ev = (es) => es.map((e) => e.event + (e.why ? `(${e.why})` : "") + (e.crashed !== undefined ? `(crashed ${e.crashed})` : "") + (e.additional ? "(additional)" : "")).join(" ");
const stub = (pid) => stubs.get(pid) || "?";
const b = (x) => `target ${x.target}, pid ${x.pid} (${stub(x.pid)}), restartHistory ${x.restartHistory}, services "${x.services.text}"`;
const fileOf = (r) => r.file;
const base = (f) => f.slice(f.lastIndexOf("/") + 1);

if (kind === "problems") {
  for (const l of results.looks) {
    const files = l.rows.filter(fileOf).map((r) => base(r.file));
    const sev = [...new Set(l.rows.filter((r) => !r.file).map((r) => r.severity))].sort();
    const c = l.counters;
    console.log(`fact: problems: ${l.label}: filters ${JSON.stringify(l.filters)}; hideGroup1-4 ${JSON.stringify(l.hidden)}; severities shown ${JSON.stringify(sev)};` +
      ` counters E ${c.errors.text} W ${c.warnings.text} H ${c.hints.text}${c.hints.unselected ? " (off)" : ""} I ${c.infos.text}${c.infos.unselected ? " (off)" : ""};` +
      ` files ${files.join(", ")}`);
  }
  const all = results.looks[results.looks.length - 1];
  const files = all.rows.filter(fileOf).map((r) => base(r.file));
  const lower = [...files].sort((x, y) => (x.toLowerCase() < y.toLowerCase() ? -1 : x.toLowerCase() > y.toLowerCase() ? 1 : 0));
  const units = [...files].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
  console.log(`fact: order: files ${files.join(", ")}; by lower-cased base name ${files.join() === lower.join() ? "yes" : "no"}; by code units ${files.join() === units.join() ? "yes" : "no"}`);
  let cur = null;
  const byFile = new Map();
  for (const r of all.rows) {
    if (r.file) byFile.set((cur = base(r.file)), []);
    else if (cur) byFile.get(cur).push(r);
  }
  for (const [f, rs] of byFile) console.log(`  ${f}: ${rs.map((r) => `[${r.line},${r.column}] sev ${r.severity} ${r.code}`).join("; ")}`);
  const counted = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const r of all.rows) if (!r.file) counted[r.severity] = (counted[r.severity] || 0) + 1;
  console.log(`fact: counts: rows by panel severity ${JSON.stringify(counted)}; counters ${JSON.stringify(Object.fromEntries(Object.entries(all.counters).map(([k, v]) => [k, v.text])))}`);
  console.log(`fact: saved: the meta state ${results.meta.saved ? "holds" : "was not made:"} ${JSON.stringify(results.meta)}`);
  const a = results.afterRestart;
  console.log(`fact: restart: ${a.end.how}, events ${ev(a.events)}; filters then ${JSON.stringify(a.filters)}; ${a.rows.filter((r) => !r.file).length} rows; meta ${JSON.stringify(a.meta)}`);
} else if (kind === "status") {
  const s = results.atSettle;
  console.log(`fact: licence: "${s.licence.text}", tooltip "${s.licence.tooltip}", classes ${JSON.stringify(s.licence.cls)}, licenceIsSet ${s.licence.isSet}`);
  console.log(`fact: services: "${s.services.text}", classes ${JSON.stringify(s.services.cls)}, tooltip ${JSON.stringify(s.services.tooltip)}`);
  console.log(`fact: addins: ${JSON.stringify(results.addins.list)} from ${JSON.stringify(results.addins.commonFolderRootPath)}`);
  const l = results.licence;
  console.log(`fact: licence push: ${l.came ? `result ${l.result} after ${l.waitedMs} ms more` : `no KeyValidationResult in ${l.waitedMs} ms more`}; badge "${l.text}"; the page holds a key of a licence's length: ${l.keyHeld}`);
} else if (kind === "restart" || kind === "crash") {
  for (const r of results.rounds) {
    console.log(`fact: ${kind} ${r.n}: ${r.end.how}${r.why ? `, ended (${r.why}) after ${r.endedMs} ms` : ""}, ${r.ms} ms; events ${ev(r.events)}; before ${b(r.before)}; after ${b(r.after)}` +
      `${r.dialogs.length ? `; dialogs ${JSON.stringify(r.dialogs.map((d) => d.title + ": " + d.text.slice(0, 80)))}` : ""}`);
  }
  const safe = results.rounds.find((r) => r.end.how === "safeMode");
  console.log(`fact: ${kind}: ${safe ? `Safe Mode at round ${safe.n} of ${results.rounds.length} (crashed ${safe.end.safeMode.crashed})` : `no Safe Mode in ${results.rounds.length} rounds`}`);
} else if (kind === "target") {
  for (const s of results.steps) {
    console.log(`fact: target ${s.how} ${s.what}: ${s.end.how}, ${s.ms} ms; events ${ev(s.events)}; before ${b(s.before)}; after ${b(s.after)}` +
      `${s.dialogs.length ? `; dialogs ${JSON.stringify(s.dialogs.map((d) => d.title + ": " + d.text.slice(0, 80)))}` : ""}`);
  }
}
if (results.badgeLog) {
  console.log(`fact: badges: ${results.badgeLog.length} states`);
  for (const e of results.badgeLog) console.log(`  ${e.at} ms: services "${e.services}" (${e.tooltip.replace(/\n/g, " | ")}); licence "${e.licence}"`);
}
console.log(`facts: written to ${path.join(work, "facts.json")}`);
