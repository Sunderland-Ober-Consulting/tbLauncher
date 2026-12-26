// Can a WebView2 process outlive `tblaunch ide`? (plan/CONTRACT-46-draft.md (removed; in git)'s open annoyance.) tblaunch is started with no
// project on a private desktop and, unlike every other run here, in no job of the starter's: what it leaves behind is left.
// Once its log names the browser process, every process whose command line names the run's own profile is listed, tblaunch
// is ended one way, and each listed process is watched until it has gone, 20 s at most.
//
//   node experiments/webview-ide/wv-outlive.mjs <exit|close|kill> <tblaunch.exe> <folder for the run>
//
//   exit   --exit-after: tblaunch ends itself with ExitProcess
//   close  WM_CLOSE to its window, as the close button sends
//   kill   TerminateProcess on tblaunch alone
//
// Exit 0 when the question was answered, whatever the answer (the last line), 2 when it could not be asked. A process still
// there at the end is one this script started: it is ended by pid.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { docsImport } from "../../tools/docs-root.mjs";

const { desktopWindows, launchOnDesktop, leaseSlot, postWindowMessage } = await docsImport("scripts/lib/tb-ide.mjs");

const [how, exe, dir] = process.argv.slice(2);
if (!["exit", "close", "kill"].includes(how) || !exe || !dir) {
  console.error("usage: wv-outlive.mjs <exit|close|kill> <tblaunch.exe> <folder>");
  process.exit(2);
}
const out = path.resolve(dir);
const udf = path.join(out, "udf");
for (const d of ["appdata", "temp", "udf"]) mkdirSync(path.join(out, d), { recursive: true });
const log = path.join(out, "ide.log");
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
async function until(what, get, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    const v = await get();
    if (v) return v;
  }
  throw new Error(`no ${what} within ${ms / 1000} s`);
}
// name and pid of each process whose command line holds the run's profile folder (tblaunch's own does too)
function ofProfile() {
  const ps = "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($env:WV_UDF) -and $_.ProcessId -ne $PID } | ForEach-Object { '{0} {1}' -f $_.ProcessId, $_.Name }";
  return execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8", env: { ...process.env, WV_UDF: udf }, windowsHide: true })
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => ({ pid: Number(l.split(" ")[0]), name: l.slice(l.indexOf(" ") + 1) }));
}

const slot = await leaseSlot({ tag: `wv-outlive-${how}` });
let pid = 0;
let left = [];
try {
  const env = { ...process.env, TEMP: path.join(out, "temp"), TMP: path.join(out, "temp"), APPDATA: path.join(out, "appdata") };
  for (const k of ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "WEBVIEW2_USER_DATA_FOLDER"]) delete env[k];
  const args = ["ide", "--settings", "tbide-test", "--no-save", "--default-settings", "--answer-dialogs", "--udf", udf, "--log", log, ...(how === "exit" ? ["--exit-after", "12"] : [])];
  ({ pid } = await launchOnDesktop({ exe: path.resolve(exe), args, desktop: slot.desktop, job: false, env }));
  const browser = Number(await until("browser pid in the log", () => existsSync(log) && /WebView2 ready, browser pid (\d+)/.exec(readFileSync(log, "utf8"))?.[1], 20000));
  await sleep(2000); // the browser's own children: its renderer, GPU and utility processes start after it
  const all = ofProfile().filter((p) => p.pid !== pid);
  console.log(`tblaunch ${pid}, browser ${browser}; ${all.length} process(es) with its profile: ${all.map((p) => `${p.name} ${p.pid}`).join(", ")}`);
  if (!all.some((p) => p.pid === browser)) throw new Error("the browser process is not among them");
  if (how === "kill") process.kill(pid);
  if (how === "close") {
    const area = (w) => (w.rect[2] - w.rect[0]) * (w.rect[3] - w.rect[1]);
    const w = (await desktopWindows(slot.desktop)).filter((x) => x.pid === pid && x.visible).sort((a, b) => area(b) - area(a))[0];
    if (!w) throw new Error("no window of tblaunch's");
    await postWindowMessage(slot.desktop, w.hwnd, 0x10);
  }
  await until("end of tblaunch", () => !alive(pid), 20000);
  const t0 = Date.now();
  const gone = new Map();
  while (gone.size < all.length && Date.now() - t0 < 20000) {
    for (const p of all) if (!gone.has(p.pid) && !alive(p.pid)) gone.set(p.pid, Date.now() - t0);
    await sleep(50);
  }
  left = all.filter((p) => !gone.has(p.pid));
  // one that started after the list was made
  const late = ofProfile().filter((p) => !all.some((q) => q.pid === p.pid));
  for (const p of all) console.log(`  ${p.name} ${p.pid}${p.pid === browser ? " (browser)" : ""}: ${gone.has(p.pid) ? `gone ${gone.get(p.pid)} ms after tblaunch` : "STILL RUNNING 20 s after tblaunch"}`);
  left.push(...late);
  console.log(`${how}: ${left.length ? `${left.length} process(es) outlived tblaunch by 20 s: ${left.map((p) => `${p.name} ${p.pid}`).join(", ")}` : `none outlived tblaunch by more than ${Math.max(0, ...gone.values())} ms`}`);
} catch (e) {
  console.error(`wv-outlive: ${e.message}`);
  process.exitCode = 2;
} finally {
  if (pid && alive(pid)) process.kill(pid);
  for (const p of left) if (alive(p.pid)) process.kill(p.pid);
  await slot.release();
}
