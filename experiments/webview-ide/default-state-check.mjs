// default-state-check.mjs --- tblaunch ide --default-settings (contract 37) reads no window, project state or recent
// project from any store, and writes none. Three runs of `tblaunch ide --script default-state.js` on a private desktop,
// each against a GetSetting app of this check's own (`--settings tblaunch-dscheck-<pid>`), seeded before the run with a
// window of 1000x700, a project state and two recent projects, and deleted at the end. The shipped IDE's own store,
// twinBASIC_IDE, is never written: every write of tblaunch ide goes to the --settings app.
//
//   reads    no --default-settings, --no-save: the page sees the seeded state (so the check can see it)
//   default  --default-settings, writes allowed: the page sees none of it, and the app is as seeded after the run; the
//            recent lists the page gives itself (window.__tbRecents, window.__tbVb6Recents) are what it reads
//   writes   neither: the page's writes reach the app (so "as seeded" above means they were dropped)
//
//   node experiments/webview-ide/default-state-check.mjs <tblaunch.exe>
//
// Runs only from a job file (jobs/landing.job.json, units default-state-32 and -64). Writes under
// out/default-state/<date-time>-<pid>/. Exit codes: 0 every check passed, 1 a check failed, 2 a mistake in the command
// line or a run that did not finish.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsImport } from "../../tools/docs-root.mjs";

const { launchOnDesktop } = await docsImport("scripts/lib/tb-ide.mjs");
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const exe = process.argv[2];
if (!exe || process.argv.length > 3 || exe.startsWith("-") || !existsSync(exe)) {
  console.error("usage: node experiments/webview-ide/default-state-check.mjs <tblaunch.exe>");
  process.exit(2);
}

const APP = `tblaunch-dscheck-${process.pid}`;
const KEY = `HKCU\\Software\\VB and VBA Program Settings\\${APP}`;
const SEEDED = "C:\\dscheck\\seeded.twinproj";
const SECOND = "C:\\dscheck\\second.twinproj";
const WRITTEN = "C:\\dscheck\\written.twinproj";
// default-state.js's own lists
const OWN = ["C:\\dscheck\\own-a.twinproj", "C:\\dscheck\\own-b.twinproj"];
const OWN_VB6 = "C:\\dscheck\\own.vbp";
const SEED = {
  Window: { Left: "40", Top: "30", Width: "1000", Height: "700", State: "0", RealTitlebar: "1" },
  ProjectState: { [SEEDED]: '{"seeded":1}' },
  RecentlyOpened: { 0: SEEDED, 1: SECOND },
};
// Read before twinBASIC_IDE in every run, so that the runs without --default-settings do not take the user's answers:
// no error report to the developers (the docs repo's rule for every tool's IDE), and BETA 1052's box seen.
const SEED_SETTINGS = { ALLOWERRORREPORTINGV3: "DISAGREED_TOOLS", BF_2026_1: "1" };
// the sections the check compares
const STATE_SECTIONS = Object.keys(SEED);
// a run that has not ended by then is a hang; its own --exit-after is shorter
const RUN_LIMIT_MS = 150 * 1000;

const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
const outRoot = path.join(root, "out", "default-state", `${stamp}-${process.pid}`);
mkdirSync(outRoot, { recursive: true });

function reg(args) {
  const r = spawnSync("reg.exe", args, { encoding: "utf8", windowsHide: true });
  return { code: r.status, out: r.stdout ?? "", err: r.stderr ?? "" };
}

function deleteApp() {
  reg(["delete", KEY, "/f"]);
}

function seed() {
  deleteApp();
  for (const [section, values] of Object.entries({ ...SEED, IDESettings: SEED_SETTINGS })) {
    for (const [name, data] of Object.entries(values)) {
      const r = reg(["add", `${KEY}\\${section}`, "/v", String(name), "/t", "REG_SZ", "/d", data, "/f"]);
      if (r.code !== 0) throw new Error(`reg add ${section}\\${name}: ${r.err.trim()}`);
    }
  }
}

// The app's sections as { section: { name: data } }; an absent app is {}.
function readApp() {
  const r = reg(["query", KEY, "/s"]);
  const got = {};
  let section = null;
  for (const line of r.out.split(/\r?\n/)) {
    if (line.startsWith("HKEY_")) {
      section = line.slice(line.lastIndexOf("\\") + 1);
      continue;
    }
    const m = /^ {4}(.*?) {4}REG_SZ {4}(.*)$/.exec(line) ?? /^ {4}(.*?) {4}REG_SZ$/.exec(line);
    if (m && section) (got[section] ??= {})[m[1]] = m[2] ?? "";
  }
  return got;
}

async function run(name, extra) {
  const out = path.join(outRoot, name);
  for (const d of ["appdata", "temp", "udf", "script-out"]) mkdirSync(path.join(out, d), { recursive: true });
  const env = { ...process.env, APPDATA: path.join(out, "appdata"), TEMP: path.join(out, "temp"), TMP: path.join(out, "temp") };
  delete env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS;
  delete env.WEBVIEW2_USER_DATA_FOLDER;
  const args = [
    "ide",
    "--settings", APP,
    ...extra,
    "--answer-dialogs",
    "--udf", path.join(out, "udf"),
    "--log", path.join(out, "tbide.log"),
    "--exit-after", "120",
    "--script", path.join(here, "default-state.js"),
    "--out", path.join(out, "script-out"),
  ];
  const r = await launchOnDesktop({ exe: path.resolve(exe), args, tag: `dscheck-${name}`, env, dialogs: "close", stdout: path.join(out, "stdout.txt"), stderr: path.join(out, "stderr.txt") });
  let timer;
  const finished = await Promise.race([r.finished, new Promise((res) => (timer = setTimeout(() => res(null), RUN_LIMIT_MS)))]);
  clearTimeout(timer);
  if (!finished) {
    spawnSync("taskkill", ["/PID", String(r.pid), "/T", "/F"], { windowsHide: true });
    throw new Error(`${name}: the run had not ended after ${RUN_LIMIT_MS / 1000} s (pid ${r.pid} ended)`);
  }
  if (finished.code !== 0) throw new Error(`${name}: exit ${finished.code} (log ${path.join(out, "tbide.log")})`);
  const result = JSON.parse(readFileSync(path.join(out, "script-out", "result.json"), "utf8"));
  const app = readApp();
  const after = Object.fromEntries(STATE_SECTIONS.filter((s) => app[s]).map((s) => [s, app[s]]));
  return { result, after, dialogs: finished.dialogs };
}

let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, v && typeof v === "object" ? sorted(v) : v]));
const seededApp = sorted(Object.fromEntries(Object.entries(SEED).map(([s, v]) => [s, Object.fromEntries(Object.entries(v).map(([k, d]) => [String(k), d]))])));

try {
  seed();
  const reads = await run("reads", ["--no-save"]);
  check(String(reads.result.recents1042).split("?").includes(SEEDED), "reads: the recents (ReadFileDataBase64) have the seeded project");
  check(String(reads.result.recentsShell).split("?").includes(SEEDED), "reads: the recents (GetRecentsList) have the seeded project");
  check(reads.result.state === SEED.ProjectState[SEEDED], "reads: the seeded project's state");
  check(same(sorted(reads.after), seededApp), "reads: --no-save wrote nothing");
  check(reads.result.written === '{"written":1}', `reads: the state --no-save did not write is read back, got ${JSON.stringify(reads.result.written)}`);
  check(
    String(reads.result.own.recents1042).split("?").includes(SEEDED) && String(reads.result.own.recentsShell).split("?").includes(SEEDED),
    "reads: with no page hook the page's own recent list is not read (the host's is)",
  );

  seed();
  const def = await run("default", ["--default-settings"]);
  check(def.result.recents1042 === "", `default: no recents (ReadFileDataBase64), got ${String(def.result.recents1042).length} chars`);
  check(def.result.recentsShell === "", `default: no recents (GetRecentsList), got ${String(def.result.recentsShell).length} chars`);
  check(def.result.own.recents1042 === OWN.join("?"), `default: the page's own recents (ReadFileDataBase64), got ${JSON.stringify(def.result.own.recents1042)}`);
  check(def.result.own.recentsShell === OWN.join("?"), `default: the page's own recents (GetRecentsList), got ${JSON.stringify(def.result.own.recentsShell)}`);
  check(def.result.own.vb6 === OWN_VB6, `default: the page's own VB6 recents (GetVB6RecentProjects), got ${JSON.stringify(def.result.own.vb6)}`);
  check(def.result.state === "",`default: no project state, got ${String(def.result.state).length} chars`);
  check(
    def.result.width > reads.result.width + 200 && def.result.height > reads.result.height + 100,
    `default: the window is not the seeded one (${def.result.width}x${def.result.height}, seeded ${reads.result.width}x${reads.result.height})`,
  );
  check(def.result.written === "", `default: a state the page saved is not read back, got ${JSON.stringify(def.result.written)}`);
  check(same(sorted(def.after), seededApp), "default: the app is as seeded after the run (window, project state and recents not written)");

  seed();
  const writes = await run("writes", []);
  check(writes.after.ProjectState?.[WRITTEN] === '{"written":1}', "writes: the project state was written");
  check(Object.values(writes.after.RecentlyOpened ?? {}).includes(WRITTEN), "writes: the recents were written");
  check(!Object.values(writes.after.RecentlyOpened ?? {}).includes(SEEDED), "writes: the seeded project was removed from the recents");

  for (const [n, r] of Object.entries({ reads, default: def, writes })) {
    if (r.dialogs.length) console.log(`note: ${n} closed ${r.dialogs.length} dialog(s): ${r.dialogs.map((d) => d.title).join(", ")}`);
  }
} catch (e) {
  console.log(`default-state-check: ${e.message}`);
  deleteApp();
  process.exit(2);
}
deleteApp();
console.log(`default-state-check: ${failed ? `${failed} check(s) failed` : "every check passed"} (${outRoot})`);
process.exit(failed ? 1 : 0);
