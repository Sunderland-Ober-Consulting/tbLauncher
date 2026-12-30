// Shared helpers of the Phase 2 checks. Rules these keep (PLAN-launcher.md, the task's binding rules):
//
//   * tblaunch.exe is started only through the docs repo's launchOnDesktop (a private desktop, a job
//     unless a check says otherwise), never from a shell;
//   * every test runs against a private copy of the install made with makeIdeCopy, passed as --ide;
//   * processes are ended by pid, never by image name, and after a check nothing may be left running
//     from the copy's path;
//   * nothing polls: a wait is an event (a process's exit, a child's close, a promise).
//
// The licence key is never read, printed or stored here: tblaunch spawn does not use it.

import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DOCS, docsImport } from "../tools/docs-root.mjs";

const { launchOnDesktop } = await docsImport("scripts/lib/tb-ide.mjs");
const { makeIdeCopy } = await docsImport("scripts/lib/tb-ide-copy.mjs");
const { buildNumber, findIde, listIdes } = await docsImport("scripts/lib/tb-install.mjs");

export const here = path.dirname(fileURLToPath(import.meta.url));
export const LR = path.resolve(here, "..");
export { DOCS };
// LR_PREFIX renames the temp folders and desktops the checks make from "lr-p2" (2026-10-14).
const PFX = process.env.LR_PREFIX ?? "lr-p2";
// LR_TBLAUNCH names another build for the checks that take no --tblaunch option (tblaunch64.exe, 2026-10-14).
export let TBLAUNCH = process.env.LR_TBLAUNCH ? path.resolve(process.env.LR_TBLAUNCH) : path.join(LR, "out", "launcher", "tblaunch.exe");

/** Runs another build of tblaunch (the 995 build against 997's compiler, for one): every runTblaunch from here on. */
export function useTblaunch(exe) {
  TBLAUNCH = path.resolve(exe);
}

/** The twinBASIC builds the Phase 2 checks have been run on; a script refuses another unless --ide is given. */
export const CHECKED_BETAS = ["995", "997", "1005", "1007", "1010", "1042", "1052", "1055", "1063", "1064", "1067"];

/**
 * The install to copy: $TB_IDE, else the newest on the Desktop (tb-install.mjs). One older than BETA 1010 is refused
 * up front (exit 2), whether named or found, so that no check starts tblaunch against it by default: tblaunch refuses
 * it too (CompilerVersion.Refusal), because before 1010 the compiler did not check the licence. 1010 is written out
 * here as it is there (the user: no constant); it is not a list of checked betas, which is CHECKED_BETAS.
 */
export function installExe(explicit) {
  // TB_BETA=<n> (the job files under jobs/): the install of that BETA on the Desktop, after --ide and TB_IDE, so that a
  // committed file names a build and never a path, which contains a user name
  const beta = process.env.TB_BETA;
  const ide = explicit || process.env.TB_IDE || !beta ? findIde(explicit) : (listIdes().find((i) => String(i.build) === beta)?.exe ?? null);
  if (!ide && beta) throw new Error(`TB_BETA=${beta}: no twinBASIC_IDE_BETA_${beta} with a twinBASIC.exe on the Desktop`);
  if (!ide) throw new Error("no twinBASIC install of BETA 1010 or later: set TB_IDE or pass --ide");
  const build = buildNumber(ide);
  if (build !== null && build < 1010) {
    console.error(`refusing: the twinBASIC install ${ide} is BETA ${build}; tblaunch runs BETA 1010 or later (before it the compiler did not check the licence). Set TB_IDE or pass --ide naming a newer install.`);
    process.exit(2);
  }
  return ide;
}

/** A private copy of the install, in the temp folder; returns the copy's twinBASIC.exe. */
export function makeCopy(ide, name = "lr-p2") {
  return makeIdeCopy({ ide, dest: path.join(os.tmpdir(), name.replace(/^lr-p2/, PFX)) });
}

let seq = 0;

/**
 * Runs tblaunch.exe with args on a private desktop and waits for it to end.
 *
 * @param {string[]} args
 * @param {object} [o]
 * @param {boolean} [o.job]   the launcher's own kill-on-close job (default); false for none, so that
 *                            only tblaunch's own job can end what it started
 * @param {string|false} [o.dialogs]  "close" (default): the launcher closes every dialog box the program opens, every
 *                            250 ms; false for none (a test case that drives a dialog of its own would race it)
 * @returns {Promise<{pid: number, code: number|null, stdout: string, stderr: string, dialogs: object[]}>}
 */
export async function runTblaunch(args, { job = true, tag = "t", env = {}, dialogs = "close" } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), `${PFX}-run-`));
  const outFile = path.join(dir, "stdout.txt");
  const errFile = path.join(dir, "stderr.txt");
  try {
    const h = await launchOnDesktop({
      exe: TBLAUNCH,
      args,
      tag: `tblaunch ${PFX}-${process.pid}-${tag}-${seq++}`, // a broker lease, not a desktop of its own (DWM leaks one per desktop)
      job,
      env: { ...process.env, ...env },
      stdout: outFile,
      stderr: errFile,
      dialogs: dialogs || undefined,
    });
    const f = await h.finished;
    const stdout = readFileSync(outFile, "utf8");
    const stderr = readFileSync(errFile, "utf8");
    return { pid: h.pid, code: f.code, stdout, stderr, dialogs: f.dialogs };
  } finally {
    // Also when the program cannot be started: the folder is not left behind.
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Like runTblaunch, but resolves as soon as the program has started, with its handle and out files. */
export async function startTblaunch(args, { job = true, tag = "t", env = {} } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lr-p2-run-"));
  const outFile = path.join(dir, "stdout.txt");
  const errFile = path.join(dir, "stderr.txt");
  const h = await launchOnDesktop({
    exe: TBLAUNCH,
    args,
    tag: `tblaunch lr-p2-${process.pid}-${tag}-${seq++}`,
    job,
    env: { ...process.env, ...env },
    stdout: outFile,
    stderr: errFile,
    dialogs: "close",
  });
  return {
    handle: h,
    pid: h.pid,
    read: () => ({ stdout: readFileSync(outFile, "utf8"), stderr: readFileSync(errFile, "utf8") }),
    finished: h.finished,
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

/** PowerShell run to its end without blocking the event loop: stdout as text. Never rejects. */
export function ps(script, timeoutMs = 60000) {
  return new Promise((resolve) => {
    let out = "";
    let err = "";
    const p = spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: timeoutMs,
    });
    p.stdout.on("data", (d) => {
      out += d;
    });
    p.stderr.on("data", (d) => {
      err += d;
    });
    p.on("error", () => resolve({ out, err }));
    p.on("close", () => resolve({ out, err }));
  });
}

/** The processes whose image is under `root` (the copy's folder): "<pid> <name>" lines as {pid, name}. */
export async function processesUnder(root) {
  const quoted = root.replace(/'/g, "''");
  const { out } = await ps(
    `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '${quoted}\\*' } | ForEach-Object { "$($_.ProcessId) $($_.Name)" }`,
  );
  return out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [pid, ...name] = l.split(" ");
      return { pid: Number(pid), name: name.join(" ") };
    });
}

/**
 * Waits, on the processes' own handles (Wait-Process: no polling), until each pid has ended, for at
 * most `seconds` each. Resolves with the pids that were still running at the end.
 */
export async function waitEnded(pids, seconds = 10) {
  if (!pids.length) return [];
  const list = pids.join(",");
  const { out } = await ps(
    `foreach ($id in @(${list})) { try { Wait-Process -Id $id -Timeout ${seconds} -ErrorAction Stop } catch { if ($_.Exception.Message -notmatch 'Cannot find a process') { "alive $id" } } }`,
    (seconds * pids.length + 30) * 1000,
  );
  return [...out.matchAll(/^alive (\d+)/gm)].map((m) => Number(m[1]));
}

/** Ends processes by pid (never by image name). Returns nothing. */
export async function killPids(pids) {
  if (!pids.length) return;
  await ps(`foreach ($id in @(${pids.join(",")})) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }`);
}

export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};

/** Machine-wide CPU load between two cpuTimes() samples, in percent. */
export const cpuTimes = () => {
  let idle = 0;
  let total = 0;
  for (const c of os.cpus()) {
    idle += c.times.idle;
    total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
  }
  return { idle, total };
};
export const loadBetween = (a, b) => (b.total === a.total ? 0 : 100 * (1 - (b.idle - a.idle) / (b.total - a.total)));

// ---------------------------------------------------------------------------------------------------
// Lanes: tblaunch run several at a time (Phase 3, step 1a). A lane is a private copy of the install and a TEMP
// folder of its own, so that two lanes share neither an install nor a compiler temp file. Under the temp folder,
// with <id> the caller's process id and <i> the lane's number from 0:
//   <name>-copy-<id>-<i>   the lane's install copy (makeCopy's layout: <install folder>\twinBASIC.exe inside it)
//   <name>-tmp-<id>-<i>    the lane's TEMP
// Whoever makes lanes removes these folders (laneFolders lists them, made or not) after ending what runs from them.

/** The folders `jobs` lanes own, whether or not they exist yet: install copy and TEMP of each lane. */
export function laneFolders(name, id, jobs) {
  const out = [];
  for (let i = 0; i < jobs; i++) out.push(path.join(os.tmpdir(), `${name}-copy-${id}-${i}`), path.join(os.tmpdir(), `${name}-tmp-${id}-${i}`));
  return out;
}

/**
 * Makes `jobs` lanes of the install `ide`. A lane is { i, exe, root, tmp, env }: exe the copy's twinBASIC.exe (what
 * tblaunch's --ide takes), root the copy's folder (for processesUnder), tmp the lane's TEMP (made, empty), env the
 * TEMP and TMP of a tblaunch run on this lane (runTblaunch's `env`, so the compilers' temp files stay in tmp).
 */
export function makeLanes(ide, name, id, jobs) {
  const lanes = [];
  for (let i = 0; i < jobs; i++) {
    const exe = makeCopy(ide, `${name}-copy-${id}-${i}`);
    const tmp = path.join(os.tmpdir(), `${name}-tmp-${id}-${i}`);
    mkdirSync(tmp, { recursive: true });
    lanes.push({ i, exe, root: path.dirname(exe), tmp, env: { TEMP: tmp, TMP: tmp } });
  }
  return lanes;
}

/**
 * Runs worker(item, lane, index) over items on the lanes: each lane takes the next item of one shared queue when it
 * finishes its last, so a lane runs one item at a time. A worker that throws stops the queue: the items already
 * started finish, then the first error is thrown.
 */
export async function runLanes(lanes, items, worker) {
  let next = 0;
  let failed = null;
  const loop = async (lane) => {
    while (!failed && next < items.length) {
      const index = next++;
      try {
        await worker(items[index], lane, index);
      } catch (e) {
        failed ??= e;
      }
    }
  };
  await Promise.all(lanes.map(loop));
  if (failed) throw failed;
}
