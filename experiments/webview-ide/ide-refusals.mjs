// `tblaunch ide` refuses a bad command line, and a tool (standard output not a console) that passes neither --no-save
// nor --settings, before any window, page server or WebView2 exists: exit 2, the message on
// standard error, nothing on standard output, and no child process. Each case runs on a private tbbroker desktop in a
// kill-on-close job all the same, so that a regression never opens the IDE on the user's desktop. Then --help and -h
// (since 9.1): tblaunch's usage on standard output, exit 0, nothing on standard error.
//
//   node experiments/webview-ide/ide-refusals.mjs <tblaunch.exe>
//
// Exit 0 every case refused as it should, 1 not.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsImport } from "../../tools/docs-root.mjs";

const { launchOnDesktop } = await docsImport("scripts/lib/tb-ide.mjs");
const here = path.dirname(fileURLToPath(import.meta.url));
const exe = path.resolve(process.argv[2] ?? path.join(here, "../../out/launcher/tblaunch.exe"));
// the cases' output files, in a temp folder of this run's own: two runs at once (tblaunch.exe and tblaunch64.exe, as
// jobs/landing.job.json runs them) shared experiments/webview-ide/out/ide-refusals, and each emptied it as it began
const out = mkdtempSync(path.join(os.tmpdir(), "ide-refusals-"));
process.on("exit", () => rmSync(out, { recursive: true, force: true }));
const cases = [
  [["ide", "--bogus-only-check"], /unknown option --bogus-only-check/],
  [["ide", "-x"], /unknown option -x/],
  [["ide", "a.twinproj", "b.twinproj"], /more than one project: b\.twinproj/],
  [["ide", "--size"], /--size needs a value/],
  [["ide", "--size", "50x50"], /--size is too small/],
  [["ide", "--shot", "x.png"], /--shot needs --exit-after/],
  [["ide", "--exit-after", "soon"], /--exit-after needs seconds/],
  // standard output is a file here, so this is a tool: without --no-save or --settings it may not start
  [["ide", "--exit-after", "5"], /standard output is not a console.*--no-save or --settings/],
  // the page's own options (contract 42): the recent list alone does not keep the state from being written, and the one
  // that resets the settings is refused
  [["ide", "--no-update-recent-files", "--exit-after", "5"], /standard output is not a console.*--no-save or --settings/],
  [["ide", "--no-save-ide-settings", "--reset-ide-settings"], /unknown option --reset-ide-settings/],
  // a mistake before --help is still refused, as Opts.Parse does for the other verbs
  [["ide", "--bogus", "--help"], /unknown option --bogus/],
  // the relay's options (stage 4)
  [["ide", "--wire"], /--wire needs a value/],
  [["ide", "--wire", "--no-relay", "--no-save"], /--wire needs a file name/],
  [["ide", "--wire", "", "--no-save"], /--wire needs a file name/],
  [["ide", "--no-relay", "--wire", "x.sock", "--no-save"], /--wire needs the relay/],
  // the runner's options (stage 5)
  [["ide", "--script", "--out", "o", "--no-save"], /--script needs a file name/],
  [["ide", "--out", "o", "--no-save"], /--out and --read need --script/],
  [["ide", "--script", path.join(here, "s5", "no-such-script.js"), "--no-save"], /--script: no such file/],
  [["ide", "--script", path.join(here, "s5"), "--no-save"], /--script: no such file/],
  [["ide", "--script", path.join(here, "s5", "probe-runner.js"), "--exit-after", "5", "--shot", "x.png", "--no-save"], /--shot is not used with --script/],
  // the control channel's (contract 47); a name in use is control.mjs's
  [["ide", "--control"], /--control needs a value/],
  [["ide", "--control", "--no-save"], /--control needs a pipe's name/],
  [["ide", "--control", "a\\b", "--no-save"], /--control needs a pipe's name/],
  [["ide", "--control", "", "--no-save"], /--control needs a pipe's name/],
  [["ide", "--control", "x".repeat(201), "--no-save"], /--control needs a pipe's name/],
  [["ide", "--control", "lr-refused"], /standard output is not a console.*--no-save or --settings/],
  [["ide", "--control", "lr-refused", "--script", path.join(here, "s5", "probe-runner.js"), "--no-save"], /--control is not used with --script/],
  [["ide", "--control", "lr-refused", "--exit-after", "5", "--shot", "x.png", "--no-save"], /--shot is not used with --control/],
  [["ide", "--control", "lr-refused", "--buildAndExit32", "--no-save"], /--control is not used with --buildAndExit32/],
  // a project folder's (contract 58); the folder's own refusals (a second ide, a run left over) are tree.mjs's
  [["ide", path.join(here, "..", "..", "projects", "serve1", "src"), "--no-relay", "--no-save"], /a project folder needs the relay/],
  [["ide", path.join(here, "..", "..", "projects", "serve1", "src"), "--buildAndExit32", "--no-save"], /a project folder is not used with --buildAndExit32/],
  [["ide", path.join(here, "s5", "probe-runner.js"), "--export", "--no-save"], /--export needs a project folder/],
  [["ide", "--export", "--no-save"], /--export needs a project folder/],
];
// --help and -h print ide's section of the usage text on standard output, exit 0, and start nothing (CONTRACT 2.8),
// even from a tool that passes neither --no-save nor --settings: the version line, then ide's usage line
const helps = [["ide", "--help"], ["ide", "-h"], ["ide", "p.twinproj", "--size", "900x700", "--help"]];
let bad = 0;
for (const [i, [args, want]] of cases.entries()) {
  const so = path.join(out, `${i}.out`), se = path.join(out, `${i}.err`);
  const t0 = Date.now();
  const r = await launchOnDesktop({ exe, args, tag: `ide-refusal-${i}`, dialogs: "close", stdout: so, stderr: se });
  const cap = setTimeout(() => r.launcher.kill(), 10000);
  const fin = await r.finished;
  clearTimeout(cap);
  const ms = Date.now() - t0;
  const err = readFileSync(se, "utf8"), std = readFileSync(so, "utf8");
  const ok = fin.code === 2 && want.test(err) && std === "" && fin.dialogs.length === 0;
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${args.join(" ").padEnd(36)} exit ${fin.code} in ${ms} ms | ${err.split(/\r?\n/)[0]}${std ? " | stdout: " + std.slice(0, 80) : ""}`);
}
console.log(`${cases.length - bad} of ${cases.length} refused as they should`);
let badHelp = 0;
for (const [i, args] of helps.entries()) {
  const so = path.join(out, `help${i}.out`), se = path.join(out, `help${i}.err`);
  const t0 = Date.now();
  const r = await launchOnDesktop({ exe, args, tag: `ide-help-${i}`, dialogs: "close", stdout: so, stderr: se });
  const cap = setTimeout(() => r.launcher.kill(), 10000);
  const fin = await r.finished;
  clearTimeout(cap);
  const ms = Date.now() - t0;
  const err = readFileSync(se, "utf8"), std = readFileSync(so, "utf8");
  const ok = fin.code === 0 && /^tblaunch \d+\.\d+ \(contract \d+\)[^\n]*\r?\nusage: tblaunch ide \[<project>\] /.test(std) && err === "" && fin.dialogs.length === 0;
  if (!ok) badHelp++;
  console.log(`${ok ? "ok  " : "FAIL"} ${args.join(" ").padEnd(36)} exit ${fin.code} in ${ms} ms | ${std.split(/\r?\n/)[0].slice(0, 80)}${err ? " | stderr: " + err.slice(0, 80) : ""}`);
}
console.log(`${helps.length - badHelp} of ${helps.length} printed the usage as they should`);
process.exitCode = bad || badHelp ? 1 : 0;
