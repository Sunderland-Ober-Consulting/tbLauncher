// Shared by the cache-server probes of Phase 3 (step 2a: tblaunch build --llvm). 2a-llvm-check.mjs, its first user, is retired.
//
// The LLVM cache server is `twinBASIC_win64.exe --threads=1 --keepalive=1 --cache=1`, started by a compiler at its first LLVM build,
// and it registers on a machine-wide pipe (\\.\pipe\twinBASIC.LLVMCache.Registration.v3), so a compiler of any install copy -- the
// user's IDE included -- can find and use the one that is running. The rule of this step: before every LLVM run, list the cache
// servers; one that does not run from one of my own install copies (a folder under %TEMP% whose name starts with `lr-2a-`) is
// never used and never ended: the run stops (exit 2) and says so. Everything here only lists processes; nothing starts or ends one
// except killPids (phase2/lib.mjs) on a pid of mine, by pid.

import os from "node:os";
import path from "node:path";
import { ps } from "../phase2/lib.mjs";

/** The prefix of every install copy and work folder of this step (lower case, as a path prefix). */
export const MINE = path.join(os.tmpdir(), "lr-2a-").toLowerCase();

/** Every twinBASIC_win64.exe whose command line holds --cache=1: { pid, ppid, exe, cmd }. Throws when the listing itself fails. */
export async function cacheServers() {
  const { out, err } = await ps(
    `Get-CimInstance Win32_Process -Filter "Name='twinBASIC_win64.exe'" | Where-Object { $_.CommandLine -match '--cache=1' } | ForEach-Object { "$($_.ProcessId)|$($_.ParentProcessId)|$($_.ExecutablePath)|$($_.CommandLine)" }`,
  );
  if (err.trim()) throw new Error(`could not list the cache servers: ${err.trim().slice(0, 300)}`);
  return out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [pid, ppid, exe, ...cmd] = l.split("|");
      return { pid: Number(pid), ppid: Number(ppid), exe, cmd: cmd.join("|") };
    });
}

/**
 * A cache server is mine when its image is under step 2a's own prefix (no `roots`), or (step 2b: phase3/corpus-build-mode.mjs
 * --llvm) under one of `roots`, the folders of the run's own install copies.
 */
export const isMine = (p, roots = null) => {
  const exe = (p.exe ?? "").toLowerCase();
  if (!roots) return exe.startsWith(MINE);
  return roots.some((r) => exe.startsWith(`${r.toLowerCase().replace(/[\\/]+$/, "")}${path.sep}`));
};

/**
 * Before an LLVM run. Returns the cache servers running (all mine). If one is not from my install copies (or, with `roots`, from the
 * run's own) it prints it and ends the process with exit 2: it is not used and not ended.
 */
export async function guardCache(label, roots = null) {
  const all = await cacheServers();
  const foreign = all.filter((p) => !isMine(p, roots));
  if (foreign.length) {
    console.error(
      `STOP before ${label}: a cache server (twinBASIC_win64.exe --cache=1) that is not from ${roots ? "this run's" : "my"} install copies is running: ${foreign
        .map((p) => `pid ${p.pid}, parent ${p.ppid}, ${p.exe || "(image path unreadable)"}`)
        .join("; ")}. Not used and not ended.`,
    );
    process.exit(2);
  }
  return all;
}
