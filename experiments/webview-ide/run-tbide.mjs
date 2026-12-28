// Runs `tblaunch ide` (out/launcher/tblaunch.exe, or --tblaunch <exe>) on a private tbbroker desktop, in a kill-on-close job, with a private APPDATA,
// TEMP and WebView2 profile under experiments/webview-ide/out/<run>/ (or $LR_WV_OUT/<run>/), IDE state read from the shared store
// but never written (--settings tbide-test --no-save), and the page's dialogs answered into the log.
//
//   node experiments/webview-ide/run-tbide.mjs <run> [--secs N] [--keep-appdata] [--window-shot <s>] [--close-at <s>] [--real-dialogs] [--packages <dir>] [--addins <dir>] [--eval <s> <js>] [--tblaunch <exe>] [-- <tblaunch ide arguments>]
//
// --secs is tbide's --exit-after (default 15); the runner's hard cap is that plus 10 s. The page is written to
// out/<run>/shot.png at the end (not with --script, which captures what it needs). --keep-appdata uses the real %APPDATA% (the user packages there) instead.
// --packages <dir> copies the folder's .twinpack files into the private APPDATA, as the user packages the IDE finds.
// Never on the user's desktop.
import { copyFileSync, mkdirSync, existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsImport } from "../../tools/docs-root.mjs";

const { launchOnDesktop, desktopWindows, captureWindow, postWindowMessage, attachIde } = await docsImport("scripts/lib/tb-ide.mjs");
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const argv = process.argv.slice(2);
const dd = argv.indexOf("--");
const own = dd < 0 ? argv : argv.slice(0, dd);
const pass = dd < 0 ? [] : argv.slice(dd + 1);
const run = own[0];
if (!run || run.startsWith("--")) throw new Error("usage: run-tbide.mjs <run> [--secs N] [--keep-appdata] [-- <tbide arguments>]");
const si = own.indexOf("--secs");
const secs = si >= 0 ? Number(own[si + 1]) : 15;
// LR_WV_OUT names another folder for the runs (jobs/webview-ide.job.json gives every run of the job one of its own)
const out = path.join(process.env.LR_WV_OUT ? path.resolve(process.env.LR_WV_OUT) : path.join(here, "out"), run);
if (existsSync(out)) throw new Error(`${out} exists`);
for (const d of ["appdata", "temp", "udf"]) mkdirSync(path.join(out, d), { recursive: true });

const pi = own.indexOf("--packages");
if (pi >= 0) {
  const to = path.join(out, "appdata", "twinBASIC", "packages");
  mkdirSync(to, { recursive: true });
  for (const n of readdirSync(own[pi + 1])) if (/\.twinpack$/i.test(n)) copyFileSync(path.join(own[pi + 1], n), path.join(to, n));
}

// --addins <dir> copies the DLLs of the folder's win32\ and win64\ into the private APPDATA's twinBASIC\addins\<arch>,
// as the user's add-ins the page names to the compiler (jobs/addins-facts.job.json)
const ai = own.indexOf("--addins");
if (ai >= 0) {
  for (const arch of ["win32", "win64"]) {
    const from = path.join(own[ai + 1], arch);
    if (!existsSync(from)) continue;
    const to = path.join(out, "appdata", "twinBASIC", "addins", arch);
    mkdirSync(to, { recursive: true });
    for (const n of readdirSync(from)) if (/\.dll$/i.test(n)) copyFileSync(path.join(from, n), path.join(to, n));
  }
}

const ti = own.indexOf("--tblaunch");
const exe = ti >= 0 ? path.resolve(own[ti + 1]) : path.join(root, "out", "launcher", "tblaunch.exe");
const env = { ...process.env, TEMP: path.join(out, "temp"), TMP: path.join(out, "temp") };
if (!own.includes("--keep-appdata")) env.APPDATA = path.join(out, "appdata");
delete env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS;
const evalAt = own.indexOf("--eval") >= 0 ? own.indexOf("--eval") : -1;
if (evalAt >= 0) env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=0 --remote-allow-origins=*";
// more browser arguments, beside those tblaunch gives (jobs/gpu-probe.job.json)
if (process.env.LR_BROWSER_ARGS) env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = [env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS, process.env.LR_BROWSER_ARGS].filter(Boolean).join(" ");
delete env.WEBVIEW2_USER_DATA_FOLDER;
const args = [
  "ide",
  ...pass,
  "--settings", "tbide-test", "--no-save",
  // the IDE's options and layouts as a fresh install's (contract 23), as the docs repo's tools give the shipped IDE
  // that s5/node-tb.mjs's oracles run: without it the IDE read the user's own, and the pictures differed
  "--default-settings",
  ...(own.includes("--real-dialogs") ? [] : ["--answer-dialogs"]),
  "--udf", path.join(out, "udf"),
  "--log", path.join(out, "tbide.log"),
  "--exit-after", String(secs),
  // a script captures what it needs (--shot is refused with --script)
  ...(pass.includes("--script") ? [] : ["--shot", path.join(out, "shot.png")]),
];
const t0 = Date.now();
const r = await launchOnDesktop({ exe, args, tag: `tbide-${run}`, env, dialogs: "close", stdout: path.join(out, "stdout.txt"), stderr: path.join(out, "stderr.txt") });
console.log(`pid ${r.pid} on ${r.desktop}`);

// --window-shot <s>: the whole window as the system draws it (PrintWindow), frame included, to window.png.
// --close-at <s>: WM_CLOSE to the window, as its close button sends.
async function ownWindow() {
  const ws = await desktopWindows(r.desktop);
  // The form: the largest visible top-level window of the process (it also owns small helper windows).
  const area = (w) => (w.rect[2] - w.rect[0]) * (w.rect[3] - w.rect[1]);
  return ws.filter((w) => w.pid === r.pid && w.visible).sort((a, b) => area(b) - area(a))[0];
}
const at = (flag) => (own.includes(flag) ? Number(own[own.indexOf(flag) + 1]) * 1000 : null);
if (at("--window-shot") !== null) {
  setTimeout(async () => {
    const w = await ownWindow();
    if (!w) return console.log("window-shot: no window");
    const c = await captureWindow(r.desktop, w.hwnd, path.join(out, "window.png"));
    console.log(`window-shot: class ${w.class}, style 0x${(w.style >>> 0).toString(16)}, ${c.width}x${c.height} at ${c.dpi} dpi, frame ${c.frame}, client ${c.client}`);
  }, at("--window-shot"));
}
// --eval <s> <js>: attach over CDP as the docs tools do (the DevToolsActivePort file in the profile) and
// evaluate <js> in the page at <s> seconds, awaiting a promise, printing the value.
if (evalAt >= 0) {
  setTimeout(async () => {
    const portFile = path.join(out, "udf", "EBWebView", "DevToolsActivePort");
    // Its first line is the port; parseInt stops at the line break.
    const port = existsSync(portFile) ? parseInt(readFileSync(portFile, "utf8"), 10) : null;
    const c = await attachIde(port, { tries: 3 });
    if (!c) return console.log("eval: no CDP page");
    const t = Date.now();
    const v = await c.evaluate(own[evalAt + 2], { awaitPromise: true, timeout: 8000 }).catch((e) => "(failed: " + e.message + ")");
    console.log(`eval at ${t - t0} ms over CDP port ${port}: ${JSON.stringify(v)} (${Date.now() - t} ms)`);
    c.close?.();
  }, Number(own[evalAt + 1]) * 1000);
}
if (at("--close-at") !== null) {
  setTimeout(async () => {
    const w = await ownWindow();
    if (!w) return console.log("close-at: no window");
    await postWindowMessage(r.desktop, w.hwnd, 0x10);
    console.log(`close-at: WM_CLOSE posted at ${Date.now() - t0} ms`);
  }, at("--close-at"));
}
const cap = setTimeout(() => {
  console.log(`hard cap ${secs + 10} s: ending the launcher (its job ends tbide)`);
  r.launcher.kill();
}, (secs + 10) * 1000);
const fin = await r.finished;
clearTimeout(cap);
console.log(`exit ${fin.code} after ${Date.now() - t0} ms; dialogs ${JSON.stringify(fin.dialogs)}`);
const log = path.join(out, "tbide.log");
console.log(existsSync(log) ? readFileSync(log, "utf8") : "(no log)");
