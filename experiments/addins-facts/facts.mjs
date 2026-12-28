// plan/PLAN-addins.md: how the compiler of BETA <n> finds its add-ins, the facts `ide --addins <dir>` rests on.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/addins-facts/facts.mjs <unit> <tblaunch.exe>
//
// Units (facts.js says what the page side does in each):
//   install    the real install, and one add-in in the private APPDATA's twinBASIC\addins\win32: which load, from where
//   junction   a "linked install": <work>\links\twinBASIC_IDE_BETA_<n> holding a copy of twinBASIC.exe, a junction
//              to each of the install's folders but addins\ and projects\, and an addins\ of its own, empty; one
//              add-in in the private APPDATA. Then root request 31 (LoadAddins) sent by the script with other roots,
//              each a folder this script lays out (below); then a restart; then win64.
//   no31       the linked install with one add-in in its own addins\win32, one in the private APPDATA, and the page's
//              own 31 never sent (it goes out as request 32, facts.js): whether StartCompiler (40) alone loads either,
//              and what a 31 the script sends then loads. The IDE starts on the start page, which starts no compiler.
//   hook       the linked install, one add-in in the private APPDATA, and the page hook of plan/PLAN-addins.md decision
//              3 (a) in the page (HOOK, below) with two roots, each holding only a junction addins to an --addins
//              folder: the library's ConformanceAddin, built here for win32 and win64, and the Global Search add-in.
//              Whether the hook's 31s are the only ones, for each compiler, and whether the add-in acts (its console
//              lines). The IDE starts on the start page with the hook in it from the start, which needs a tblaunch
//              built from this tree (TBLAUNCH_TEST_PAGE_SCRIPT, from 66.0's tree on).
// The add-ins are copies of the install's own DLLs, each under its own name, made in <work> for the run and never
// anywhere else; each root is a folder of <work>:
//   A  A\addins\win32\tbHexEditorAddin.dll, A\addins\win64\tbHexEditorAddin.dll
//   B  B\addins\win32\tbIcoDesignerAddIn.dll
//   D  D\win32\tbDataExplorerAddin.dll                 (the --addins layout, given as a root)
//   E  E\addins, a junction to F; F\win32\tbGlobalSearchAddIn1.dll  (the --addins layout, reached through a junction)
//   the private APPDATA: twinBASIC\addins\win32\tbDiffCompareAddin.dll (every unit; run-tbide.mjs --addins)
//   the linked install's own addins\win32: tbHexEditorAddin.dll (no31)
// Which DLLs a compiler has loaded: the script writes mods-<n>.txt ({pid, arch}) under --out, this script lists the
// process's modules (32-bit PowerShell for a win32 compiler, which sees its modules with their paths) and writes
// answers\mods-<n>.json under <work>, which the script reads. The run's --wire capture is decoded for the root
// requests 40 (StartCompiler) and 31 (LoadAddins) the page sent, with their folder; no other line of it is printed.
// Each fact is a `fact:` line; the results go to <work>\facts.json. Exit 0 when everything was measured, whatever
// the facts are; 1 when a step of the measurement failed.
//
// Junctions: every junction this script makes is listed in <work>\junctions.json and removed by unlinking the link
// (rmdirSync on the link itself), never by a recursive remove, at the run's end; a <work> left by an earlier run is
// walked before it is removed, every link in it unlinked and none entered.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, symlinkSync, watch, writeFileSync } from "node:fs";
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
const positionals = process.argv.slice(2);
if (positionals.length !== 2) die("usage: facts.mjs <unit> <tblaunch.exe>");
const [unit, exeArg] = positionals;
if (!["install", "junction", "no31", "hook"].includes(unit)) die(`no such unit: ${unit}`);
const exe = path.resolve(exeArg);
if (!existsSync(exe)) die(`no launcher at ${exe}`);
if (!process.env.LR_WV_OUT) die("LR_WV_OUT is not set");
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);
const installDir = path.dirname(install.exe);
const shipped = (arch, name) => path.join(installDir, "addins", arch, name);

const work = path.join(path.resolve(process.env.LR_WV_OUT), `addins-${unit}-work`);
const junctionList = path.join(work, "junctions.json");

// a junction's own entry is removed; its target is never entered
function unlinkJunctions() {
  if (!existsSync(junctionList)) return;
  for (const j of JSON.parse(readFileSync(junctionList, "utf8"))) {
    let st = null;
    try {
      st = lstatSync(j);
    } catch {
      continue;
    }
    if (!st.isSymbolicLink()) die(`${j} is listed as a junction and is not one: left alone, and the run stops`);
    rmdirSync(j);
  }
  rmSync(junctionList);
}
const junctions = [];
function junction(link, target) {
  symlinkSync(target, link, "junction");
  junctions.push(link);
  writeFileSync(junctionList, JSON.stringify(junctions));
}

// every link under a folder unlinked, none entered: what an earlier run left, listed or not
function unlinkAllUnder(dir) {
  let st = null;
  try {
    st = lstatSync(dir);
  } catch {
    return;
  }
  if (st.isSymbolicLink()) return rmdirSync(dir);
  if (!st.isDirectory()) return;
  for (const e of readdirSync(dir)) unlinkAllUnder(path.join(dir, e));
}

unlinkJunctions();
unlinkAllUnder(work);
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });

function place(dir, arch, name) {
  mkdirSync(dir, { recursive: true });
  copyFileSync(shipped(arch, name), path.join(dir, name));
}

// the private APPDATA's add-ins: run-tbide.mjs --addins copies <work>\appdata-addins\<arch> into it
const run = `addins-${unit}`;
rmSync(path.join(path.resolve(process.env.LR_WV_OUT), run), { recursive: true, force: true });
const appdataAddins = path.join(work, "appdata-addins");
const roots = {};
let ideExe = install.exe;
try {
  mkdirSync(appdataAddins, { recursive: true });
  place(path.join(appdataAddins, "win32"), "win32", "tbDiffCompareAddin.dll");
  if (unit === "junction" || unit === "no31" || unit === "hook") {
    const linked = path.join(work, "links", path.basename(installDir));
    mkdirSync(linked, { recursive: true });
    copyFileSync(install.exe, path.join(linked, "twinBASIC.exe"));
    for (const e of readdirSync(installDir, { withFileTypes: true })) {
      if (!e.isDirectory() || ["addins", "projects"].includes(e.name.toLowerCase())) continue;
      junction(path.join(linked, e.name), path.join(installDir, e.name));
    }
    mkdirSync(path.join(linked, "addins", "win32"), { recursive: true });
    mkdirSync(path.join(linked, "addins", "win64"), { recursive: true });
    if (unit === "no31") place(path.join(linked, "addins", "win32"), "win32", "tbHexEditorAddin.dll");
    ideExe = path.join(linked, "twinBASIC.exe");
  }
  if (unit === "junction") {
    const r = (n) => path.join(work, "roots", n);
    place(path.join(r("A"), "addins", "win32"), "win32", "tbHexEditorAddin.dll");
    place(path.join(r("A"), "addins", "win64"), "win64", "tbHexEditorAddin.dll");
    place(path.join(r("B"), "addins", "win32"), "win32", "tbIcoDesignerAddIn.dll");
    place(path.join(r("D"), "win32"), "win32", "tbDataExplorerAddin.dll");
    place(path.join(r("F"), "win32"), "win32", "tbGlobalSearchAddIn1.dll");
    mkdirSync(r("E"), { recursive: true });
    junction(path.join(r("E"), "addins"), r("F"));
    for (const n of ["A", "B", "D", "E"]) roots[n] = r(n) + "\\";
  }
  if (unit === "hook") {
    // the --addins folders: <work>\conf, the library's ConformanceAddin built for both arches by this tblaunch, and
    // <work>\F with the install's Global Search add-in; a root for each, its addins a junction to the folder
    const conf = path.join(work, "conf");
    for (const arch of ["win32", "win64"]) {
      mkdirSync(path.join(conf, arch), { recursive: true });
      const b = spawnSync(exe, ["build", path.join(root, "modules", "tbIDEAutomation", "test", "conformance", "addin", "ConformanceAddin"),
        "--arch", arch, "--out", path.join(conf, arch)], { encoding: "utf8", windowsHide: true });
      if (b.status !== 0) throw new Error(`tblaunch build of ConformanceAddin (${arch}) exited ${b.status}: ${((b.stdout || "") + (b.stderr || "")).slice(0, 600)}`);
    }
    const F = path.join(work, "F");
    place(path.join(F, "win32"), "win32", "tbGlobalSearchAddIn1.dll");
    place(path.join(F, "win64"), "win64", "tbGlobalSearchAddIn1.dll");
    roots.hook = [];
    for (const [i, dir] of [conf, F].entries()) {
      const r = path.join(work, "roots", String(i + 1));
      mkdirSync(r, { recursive: true });
      junction(path.join(r, "addins"), dir);
      roots.hook.push(r + "\\");
    }
  }
} catch (e) {
  unlinkJunctions();
  die(`laying out the folders: ${e.message}`);
}

// the project, as automation-facts packs it
const tree = path.join(work, "ProblemsFacts");
const project = path.join(work, "problems-facts.twinproj");
cpSync(path.join(root, "projects", "problems-facts", "src"), tree, { recursive: true });
const imported = spawnSync(exe, ["import", project, tree], { encoding: "utf8", windowsHide: true });
if (imported.status !== 0) {
  unlinkJunctions();
  die(`tblaunch import exited ${imported.status}: ${(imported.stdout || "") + (imported.stderr || "")}`);
}
writeFileSync(path.join(work, "params.json"), JSON.stringify({ unit, roots, hookRoots: roots.hook || [], project }));
const scriptOut = path.join(work, "script-out");
const answers = path.join(work, "answers");
mkdirSync(scriptOut, { recursive: true });
mkdirSync(answers, { recursive: true });

// mods-<n>.txt: {pid, arch}; the answer lists the modules outside the Windows folder
const PS = { win32: path.join(process.env.SystemRoot, "SysWOW64", "WindowsPowerShell", "v1.0", "powershell.exe"), win64: "powershell.exe" };
const seen = new Set();
const listed = [];
const watcher = watch(scriptOut, (_, name) => {
  const m = /^mods-(\d+)\.txt$/.exec(name || "");
  if (!m || seen.has(name)) return;
  let ask = null;
  try {
    ask = JSON.parse(readFileSync(path.join(scriptOut, name), "utf8"));
  } catch {
    return; // not all written yet: the next event has it
  }
  seen.add(name);
  const answer = { n: Number(m[1]), pid: ask.pid, arch: ask.arch };
  const image = (/^"([^"]+)"/m.exec(spawnSync("tasklist", ["/FI", `PID eq ${ask.pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true }).stdout || "") || [])[1] || "";
  answer.image = image;
  if (!/^twinBASIC_win(32|64)/i.test(image)) answer.error = "not a twinBASIC compiler";
  else {
    const ps = spawnSync(PS[ask.arch === "win64" ? "win64" : "win32"], ["-NoProfile", "-NonInteractive", "-Command",
      `(Get-Process -Id ${Number(ask.pid)}).Modules | ForEach-Object { $_.FileName }`], { encoding: "utf8", windowsHide: true });
    const sys = (process.env.SystemRoot || "C:\\Windows").toLowerCase();
    answer.modules = (ps.stdout || "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.toLowerCase().startsWith(sys));
    if (ps.status !== 0) answer.error = `PowerShell exited ${ps.status}: ${(ps.stderr || "").trim().slice(0, 300)}`;
  }
  listed.push(answer);
  writeFileSync(path.join(answers, `mods-${m[1]}.json`), JSON.stringify(answer));
});

// hook: the page hook plan/PLAN-addins.md decision 3 (a) describes, as a document script tblaunch adds after its own
// (TBLAUNCH_TEST_PAGE_SCRIPT, a test build's; HostForm). RequestLoadAddins becomes an accessor on window before main.js
// runs (its `var` keeps it, and its `= 31` is the setter). Its getter, read where the page sends 31, wraps the socket
// class's request1 once (on the prototype, so every compiler's socket has it); the wrapped request1 sends a 31 for each
// root in turn, each once the last is answered, and the page's callback after the last; with no root, the page's
// request goes as 32. A getter that could not wrap answers 32: nothing loads.
const HOOK = (hookRoots) => `(() => {
  window.__addinsHookRan = location.pathname.replace(/^\\/[^/]{16,}\\//, '/{key}/');
  if (!/main\\.htm$/i.test(location.pathname)) return;
  const roots = ${JSON.stringify(hookRoots)};
  const log = (window.__addinsHook = { reads: 0, wrapped: false, calls: [] });
  const wrap = () => {
    if (log.wrapped || typeof root === 'undefined' || !root || !root.webSocket) return;
    const proto = Object.getPrototypeOf(root.webSocket);
    const orig = proto.request1;
    proto.request1 = function (op, text, done) {
      if (op !== 31) return orig.apply(this, arguments);
      const ws = this;
      log.calls.push({ at: Math.round(performance.now()), pageText: String(text) });
      if (!roots.length) return orig.call(ws, 32, text, done);
      let i = 0;
      const next = (e, t) => {
        if (i >= roots.length) return done(e, t);
        orig.call(ws, 31, roots[i++], next);
      };
      next();
    };
    log.wrapped = true;
  };
  // In this.webSocket.request1(RequestLoadAddins, ...) the method is looked up before the getter runs, so a wrap made
  // there comes one call late (the first run: the first compiler got the page's own 31). StartCompiler (40) goes on
  // the same socket just before 31, so its getter wraps first; RequestLoadAddins' still answers 32 if nothing could.
  let start = 40;
  Object.defineProperty(window, 'RequestStartCompiler', {
    configurable: true,
    get() { log.startReads = (log.startReads || 0) + 1; wrap(); return start; },
    set(v) { start = v; },
  });
  let value = 31;
  Object.defineProperty(window, 'RequestLoadAddins', {
    configurable: true,
    get() { log.reads++; wrap(); return log.wrapped ? value : 32; },
    set(v) { value = v; },
  });
})();
`;
const childEnv = { ...process.env };
if (unit === "hook") {
  const hookFile = path.join(work, "hook.js");
  writeFileSync(hookFile, HOOK(roots.hook));
  childEnv.TBLAUNCH_TEST_PAGE_SCRIPT = hookFile;
}

const wire = path.join(work, "wire.txt");
const pass = [
  ...(unit === "no31" || unit === "hook" ? [] : [project]), "--ide", ideExe, "--no-update-recent-files",
  "--script", path.join(here, "facts.js"), "--out", scriptOut, "--read", work, "--wire", wire,
];
const result = await new Promise((done) => {
  const c = spawn(process.execPath, [path.join(root, "experiments", "webview-ide", "run-tbide.mjs"), run, "--tblaunch", exe, "--secs", "180", "--addins", appdataAddins, "--", ...pass], { windowsHide: true, env: childEnv });
  let text = "";
  c.stdout.on("data", (d) => (text += d));
  c.stderr.on("data", (d) => (text += d));
  c.on("close", (code) => done({ code, text }));
});
watcher.close();

const home = process.env.USERPROFILE || "";
const tidy = (s) => (home ? String(s).split(home).join("%USERPROFILE%") : String(s));
const exitLine = /^exit (-?\d+) after/m.exec(result.text);
console.log(`facts: run-tbide exited ${result.code}; the IDE ${exitLine ? `exited ${exitLine[1]}` : "gave no exit line"}`);
for (const l of result.text.split(/\r?\n/)) {
  if (/compiler twinBASIC_win\S+ pid|Safe Mode|script: facts:|script exit|script failed|error/i.test(l)) console.log(`  ${tidy(l.trim())}`);
}

// the root requests 40, 31 and 32, from the page, in order
const requests = [];
if (existsSync(wire)) {
  const d = spawnSync(exe, ["decode", wire, "--channel", "root", "--full"], { encoding: "utf8", windowsHide: true, maxBuffer: 1 << 28 });
  for (const l of (d.stdout || "").split(/\r?\n/)) {
    if (!/C->S/.test(l) || !/StartCompiler|LoadAddins|AddinsStateList/.test(l)) continue;
    const m = /^(\S+)\s+#(\d+)\s+C->S\s+root\s+(.*)$/.exec(l.trim());
    requests.push(m ? { ms: Number(m[1]), conn: Number(m[2]), text: m[3] } : { text: l.trim() });
  }
}
unlinkJunctions();

const resultsFile = path.join(scriptOut, "results.json");
if (!existsSync(resultsFile)) die("the script wrote no results.json");
const results = JSON.parse(readFileSync(resultsFile, "utf8"));
results.requests = requests;
results.modules = listed;
writeFileSync(path.join(work, "facts.json"), JSON.stringify(results, null, 2));

for (const r of requests) console.log(`fact: request: ${r.ms ?? "?"} ms #${r.conn ?? "?"} ${tidy(r.text)}`);
// the add-in DLLs a look's compiler had loaded: anything named like one, or under an addins folder or a root
const addinModules = (mods) => (mods || []).filter((f) => /addin/i.test(path.basename(f)) || /\\addins\\|\\roots\\/i.test(f));
for (const l of results.looks || []) {
  const a = listed.find((x) => x.n === l.n) || {};
  console.log(`fact: look ${l.n} ${l.label}: target ${l.target}, pid ${l.pid}; listed ${JSON.stringify((l.list || []).map((x) => x.name))};` +
    ` loaded ${JSON.stringify(addinModules(a.modules).map(tidy))}${a.error ? `; modules: ${a.error}` : ""}${l.reply !== undefined ? `; 31's reply ${JSON.stringify(l.reply)}` : ""}` +
    `${l.registered !== undefined ? `; console ${JSON.stringify(l.registered)}` : ""}` +
    `${l.hook ? `; hook reads ${l.hook.reads}, wrapped ${l.hook.wrapped}, the page's 31s caught ${l.hook.calls.length}${l.hook.calls.length ? ` (with ${JSON.stringify(tidy(l.hook.calls[0].pageText))})` : ""}` : ""}`);
}
if (unit === "hook") {
  console.log(`fact: Shift+F1 after the restart: console ${JSON.stringify(results.fired ?? null)}`);
  console.log(`fact: File > Open Project opened at try ${results.openTries ?? "?"}; StartCompiler read ${results.looks?.at(-1)?.hook?.startReads ?? "?"} times`);
}
console.log(`fact: commonFolderRootPath ${JSON.stringify(tidy(results.commonFolderRootPath || ""))}`);
if (results.failed) die(`the script failed: ${results.failed}`);
console.log(`facts: written to ${path.join(work, "facts.json")}`);
