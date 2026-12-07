// r20a: the LLVM cache lease for the phase 3 tools that build with LLVM (tools/llvm-cache/README.md).
//
//   const lease = await takeCacheLease({ ide: <twinBASIC.exe or undefined>, enabled: values.llvm && !values["no-cache-lease"], threads: 4 });
//   ... any number of LLVM builds ...
//   await lease.release();      // also done by an exit handler (release is synchronous there), so a failure releases too
//
// Without `enabled` it does nothing (the returned lease is a no-op). The install is the one installExe(ide) finds, as the tool's own
// private copy is made from; a lease that cannot be taken is a note on stderr and the tool goes on without (the compiler or tblaunch
// then starts a server as before). A tool killed by pid releases too: the holder process exits at the end of its stdin.
import path from "node:path";
import { acquireLlvmCache } from "../tools/llvm-cache/llvm-cache.mjs";
import { installExe } from "../phase2/lib.mjs";

export async function takeCacheLease({ ide, enabled = true, threads = 4, tag = "lease" } = {}) {
  const none = { held: false, started: false, serverPid: null, release: async () => {} };
  if (!enabled) return none;
  let lease;
  try {
    lease = await acquireLlvmCache({ install: path.dirname(installExe(ide)), threads, log: (m) => console.error(`${tag}: ${m}`) });
  } catch (e) {
    console.error(`${tag}: no LLVM cache lease (${e.message}); going on without`);
    return none;
  }
  console.error(`${tag}: LLVM cache lease held (server ${lease.serverPid}, started by this tool: ${lease.started})`);
  process.on("exit", () => lease.releaseSync());
  return {
    held: true,
    started: lease.started,
    serverPid: lease.serverPid,
    release: async () => {
      await lease.release();
      console.error(`${tag}: LLVM cache lease released`);
    },
  };
}
