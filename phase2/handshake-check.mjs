// The paths of `tblaunch spawn` that a real compiler does not take, tried with a stand-in for the stub
// (out/fakestub/fakestub.exe, or LR_FAKESTUB; built by build-fakestub.mjs) put over bin\twinBASIC_win32_noDEP.exe in a
// private copy of the install, and the ways of naming the install.
//
//   handshake   good, split (4 bytes then 38), banner (42 bytes and more after them): exit 0
//   failure     idle and short (no handshake within 20 s: exit 1 after about 20 s), exit3 and close
//               (the compiler ends or closes its output first: exit 1 at once), badkey, badport,
//               bigport (a handshake that is not one: exit 1); a missing stub (exit 1)
//   install     --ide (also with forward slashes), TB_IDE, --ide before TB_IDE, a TB_IDE that names
//               nothing, and the Desktop search on a home folder of its own (the newest
//               twinBASIC_IDE_BETA_<n> that holds a twinBASIC.exe, a name with letters after the
//               digits left out, a file or a folder without the exe skipped)
//   command     refused command lines (exit 2) with nothing started
//
// After every run nothing may be running under the copy.
//
//   node phase2/handshake-check.mjs [--ide <twinBASIC.exe>]
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { docsImport } from "../tools/docs-root.mjs";
import { LR, installExe, killPids, makeCopy, processesUnder, runTblaunch } from "./lib.mjs";

const { removeIdeCopy } = await docsImport("scripts/lib/tb-ide-copy.mjs");

const { values } = parseArgs({ options: { ide: { type: "string" } } });
const ide = installExe(values.ide);
const copyExe = makeCopy(ide, "lr-p2-handshake");
const root = path.dirname(copyExe);
// LR_FAKESTUB names the stand-in another run built (landing builds its own into its job folder)
const fake = process.env.LR_FAKESTUB ? path.resolve(process.env.LR_FAKESTUB) : path.join(LR, "out", "fakestub", "fakestub.exe");
if (!existsSync(fake)) {
  console.error(`build the stand-in first: node phase2/build-fakestub.mjs (no ${fake})`);
  process.exit(2);
}
const project = path.join(LR, "projects", "diag-load", "diag-load.twinproj"); // noDEP, no LAA
const projectLaa = path.join(LR, "projects", "diag-load-laa", "diag-load-laa.twinproj");
const stubFile = (name) => path.join(root, "bin", `${name}.exe`);
copyFileSync(fake, stubFile("twinBASIC_win32_noDEP"));
const home = mkdtempSync(path.join(os.tmpdir(), "lr-p2-home-"));

let failures = 0;
const fail = (msg) => {
  failures++;
  console.log(`FAIL ${msg}`);
};
let checks = 0;
const ok = (cond, msg) => {
  checks++;
  if (!cond) fail(msg);
  return cond;
};

async function afterwards(label) {
  const left = await processesUnder(root);
  if (left.length) {
    fail(`${label}: left running under the copy: ${JSON.stringify(left)}`);
    await killPids(left.map((p) => p.pid));
  }
}

async function spawnWith(mode, extra = [], opts = {}) {
  const t0 = Date.now();
  const r = await runTblaunch(["spawn", project, "--ide", copyExe, ...extra], { tag: "h", env: { FAKESTUB: mode, ...(opts.env ?? {}) } });
  return { ...r, wall: Date.now() - t0 };
}

const json = (r) => {
  try {
    return JSON.parse(r.stdout.trim());
  } catch {
    return null;
  }
};

try {
  // ---- handshakes that work ------------------------------------------------------------------------
  for (const [mode, minMs] of [["good", 200], ["split", 300], ["banner", 0]]) {
    const r = await spawnWith(mode);
    const o = json(r);
    ok(r.code === 0 && o, `${mode}: exit ${r.code}: ${r.stderr.trim()} ${r.stdout.trim()}`);
    if (o) {
      ok(o.stub === "twinBASIC_win32_noDEP" && o.port === 12345 && o.ms >= minMs && Number.isInteger(o.pid), `${mode}: ${JSON.stringify(o)}`);
      ok(!/\{12345678-/.test(r.stdout + r.stderr), `${mode}: the key was printed`);
      console.log(`${mode}: ${JSON.stringify(o)}`);
    }
    await afterwards(mode);
  }

  // ---- handshakes that do not ----------------------------------------------------------------------
  const slow = await Promise.all([spawnWith("idle"), spawnWith("short")]);
  for (const [mode, r] of [["idle", slow[0]], ["short", slow[1]]]) {
    ok(r.code === 1 && /no handshake from the compiler within 20 s/.test(r.stderr), `${mode}: exit ${r.code}, stderr ${JSON.stringify(r.stderr)}`);
    ok(r.stdout.trim() === "", `${mode}: stdout ${JSON.stringify(r.stdout)}`);
    ok(r.wall >= 20000 && r.wall < 26000, `${mode}: took ${r.wall} ms (the launcher's start included), expected about 20 s`);
    console.log(`${mode}: exit ${r.code} after ${r.wall} ms: ${r.stderr.trim()}`);
  }
  await afterwards("idle and short");
  for (const [mode, re, wallMax] of [
    ["exit3", /exit code 3 before its handshake/, 6000],
    ["close", /closed its output before its handshake/, 6000],
    ["badkey", /no braced GUID key/, 6000],
    ["badport", /no usable port/, 6000],
    ["bigport", /no usable port/, 6000],
  ]) {
    const r = await spawnWith(mode);
    ok(r.code === 1 && re.test(r.stderr) && r.stdout.trim() === "", `${mode}: exit ${r.code}, stderr ${JSON.stringify(r.stderr)}, stdout ${JSON.stringify(r.stdout)}`);
    ok(r.wall < wallMax, `${mode}: took ${r.wall} ms`);
    console.log(`${mode}: exit ${r.code} after ${r.wall} ms: ${r.stderr.trim()}`);
    await afterwards(mode);
  }
  {
    const hidden = stubFile("twinBASIC_win64_noDEP");
    rmSync(hidden);
    const r = await runTblaunch(["spawn", project, "--arch", "win64", "--ide", copyExe], { tag: "h" });
    ok(r.code === 1 && /no such compiler stub/.test(r.stderr), `missing stub: exit ${r.code}, stderr ${JSON.stringify(r.stderr)}`);
    console.log(`missing stub: exit ${r.code}: ${r.stderr.trim()}`);
  }

  // ---- naming the install -----------------------------------------------------------------------------
  const slashes = copyExe.replace(/\\/g, "/");
  const real = (extra, env) => runTblaunch(["spawn", projectLaa, ...extra], { tag: "i", env });
  const good = (r) => r.code === 0 && json(r)?.stub === "twinBASIC_win32_noDEP_LAA";
  let r = await real(["--ide", slashes], { TB_IDE: undefined });
  ok(good(r), `--ide with forward slashes: exit ${r.code} ${r.stderr.trim()}`);
  r = await real([`--ide=${copyExe}`], { TB_IDE: undefined });
  ok(good(r), `--ide=...: exit ${r.code} ${r.stderr.trim()}`);
  r = await real([], { TB_IDE: copyExe });
  ok(good(r), `TB_IDE: exit ${r.code} ${r.stderr.trim()}`);
  r = await real(["--ide", copyExe], { TB_IDE: path.join(os.tmpdir(), "no", "such", "twinBASIC.exe") });
  ok(good(r), `--ide before TB_IDE: exit ${r.code} ${r.stderr.trim()}`);
  r = await real([], { TB_IDE: path.join(os.tmpdir(), "no", "such", "twinBASIC.exe") });
  ok(r.code === 2 && /no such file/.test(r.stderr), `a TB_IDE that names nothing: exit ${r.code} ${r.stderr.trim()}`);

  // The Desktop search, on a home folder of its own. The only install that can start a compiler is
  // the copy under the install's own name, twinBASIC_IDE_BETA_<n>; the others are what the search
  // has to leave out, and one that is wrongly taken makes the spawn fail with "no such compiler
  // stub". Their numbers are taken from n, so that none of them can be the copy's own folder (which
  // a decoy of another case would be, on a case-insensitive disk, once n is 997): every decoy but
  // _12 is newer than the copy.
  const betaN = Number(/^twinBASIC_IDE_BETA_(\d+)$/i.exec(path.basename(path.dirname(copyExe)))?.[1]);
  if (!Number.isInteger(betaN)) throw new Error(`the install copy's folder is not named twinBASIC_IDE_BETA_<n>: ${copyExe}`);
  const desktop = path.join(home, "Desktop");
  mkdirSync(desktop);
  const dummy = (name, withExe = true) => {
    mkdirSync(path.join(desktop, name), { recursive: true });
    if (withExe) writeFileSync(path.join(desktop, name, "twinBASIC.exe"), "not an exe");
  };
  dummy("twinBASIC_IDE_BETA_12");
  dummy(`twinBASIC_IDE_BETA_${betaN + 1}a`); // newer, but not digits only
  dummy(`twinBASIC_IDE_BETA_${betaN + 2}`, false); // newer, but no twinBASIC.exe
  dummy(`twinbasic_ide_beta_${betaN + 3}`); // newer, but not the right case
  dummy("twinBASIC_IDE_BETA_");
  writeFileSync(path.join(desktop, `twinBASIC_IDE_BETA_${betaN + 4}`), "a file"); // newer, but a file
  const { makeIdeCopy } = await docsImport("scripts/lib/tb-ide-copy.mjs");
  const desktopCopy = makeIdeCopy({ ide: copyExe, dest: desktop }); // Desktop\twinBASIC_IDE_BETA_<n>
  r = await real([], { TB_IDE: undefined, USERPROFILE: home });
  ok(good(r), `Desktop search: exit ${r.code} ${r.stderr.trim()} ${r.stdout.trim()}`);
  console.log(`Desktop search found ${path.basename(path.dirname(desktopCopy))}: exit ${r.code} ${r.stdout.trim()}`);
  removeIdeCopy(desktopCopy);
  // Without the copy, the only folders left are older than BETA 1010 (the dummy _12, whose exe is not an exe) or not
  // installs at all, and tblaunch passes over an install older than its floor: the search finds none, exit 2.
  r = await real([], { TB_IDE: undefined, USERPROFILE: home });
  ok(r.code === 2 && /no twinBASIC install/.test(r.stderr), `Desktop search with only the dummies: exit ${r.code} ${r.stderr.trim()}`);
  rmSync(path.join(desktop, "twinBASIC_IDE_BETA_12"), { recursive: true, force: true });
  r = await real([], { TB_IDE: undefined, USERPROFILE: home });
  ok(r.code === 2 && /no twinBASIC install/.test(r.stderr), `Desktop search with no install: exit ${r.code} ${r.stderr.trim()}`);
  rmSync(desktop, { recursive: true, force: true });
  r = await real([], { TB_IDE: undefined, USERPROFILE: home });
  ok(r.code === 2 && /no twinBASIC install/.test(r.stderr), `Desktop search with no Desktop: exit ${r.code} ${r.stderr.trim()}`);
  await afterwards("naming the install");

  // ---- refused command lines -------------------------------------------------------------------------------
  const refused = [
    [[], /no command given/],
    [["wat"], /unknown command wat/],
    [["spawn"], /spawn needs a project/],
    [["spawn", project, "extra"], /takes one project/],
    [["spawn", project, "--arch"], /--arch needs a value/],
    [["spawn", project, "--arch", "arm64"], /win32 or win64/],
    [["spawn", project, "--arch="], /not be empty|needs a value/],
    [["spawn", project, "--ide", ""], /not be empty|needs a value/],
    [["spawn", project, "--ide", "--arch"], /looks like an option/],
    [["spawn", project, "--hold", "soon"], /milliseconds/],
    [["spawn", project, "--hold", "12345678"], /milliseconds/],
    [["spawn", project, "--bogus"], /unknown option --bogus/],
    [["spawn", "-x"], /unknown option -x/],
    [["read-settings"], /at least one/],
    [["read-settings", "--wat"], /unknown option/],
    [["spawn", path.join(home, "missing.twinproj"), "--ide", copyExe], /cannot open/],
  ];
  for (const [args, re] of refused) {
    const rr = await runTblaunch(args, { tag: "c" });
    ok(rr.code === 2 && re.test(rr.stderr) && rr.stdout.trim() === "", `refused ${JSON.stringify(args)}: exit ${rr.code}, stderr ${JSON.stringify(rr.stderr)}`);
  }
  // --help and -h print the usage to stdout, exit 0, with the exit codes: the overview, or after a verb that verb's
  // section, whose usage line names it (per-verb help; tools/usage-check.mjs checks every section)
  for (const [a, usage] of [[["--help"], "<verb>"], [["-h"], "<verb>"], [["spawn", "--help"], "spawn"], [["read-settings", "-h"], "read-settings"]]) {
    const rr = await runTblaunch(a, { tag: "c" });
    ok(rr.code === 0 && new RegExp(`^tblaunch \\d+\\.\\d+ \\(contract \\d+\\)[^\\n]*\\r?\\nusage: tblaunch ${usage} `).test(rr.stdout) && /Exit codes:\r?\n/.test(rr.stdout) && rr.stderr === "", `${a.join(" ")}: exit ${rr.code}`);
  }
  await afterwards("refused command lines");
} finally {
  const left = await processesUnder(root);
  console.log(left.length ? `LEFT RUNNING under the copy: ${JSON.stringify(left)}` : "nothing left running under the copy");
  if (left.length) await killPids(left.map((p) => p.pid));
  else removeIdeCopy(copyExe);
  rmSync(home, { recursive: true, force: true });
}
console.log(failures ? `${failures} FAILED of ${checks} checks` : `all ${checks} checks passed`);
process.exit(failures ? 1 : 0);
