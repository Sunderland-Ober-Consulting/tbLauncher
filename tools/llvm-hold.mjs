// llvm-hold.mjs --- the LLVM cache service of the job files under jobs/ (Lanes, spec/job-file.md section 6b): runs
// linux/accept/llvm_lease.mjs, as it is, on the twinBASIC install of one BETA, so that a job file names the build and
// no path (an install's path contains a user name).
//
//   node tools/llvm-hold.mjs <beta> [threads]
//
// llvm_lease.mjs takes the lock the cache server's other starters take, uses the server that is there or starts one
// with <threads>, prints one JSON line with "serverPid" once the lease is held, and lets go when its standard input
// ends. This program gives it its own standard input and output, and exits with its exit code. The server's pipe is
// the same for every install from BETA 1005 on, so the service is one whatever BETA a job names.
//
// Exit codes: llvm_lease.mjs's; 2 no install of that BETA on the Desktop.

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listIdes } from "../../../scripts/lib/tb-install.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const [beta, threads = "1"] = process.argv.slice(2);
const ide = listIdes().find((i) => String(i.build) === beta);
if (!ide) {
  console.error(`llvm-hold: no twinBASIC_IDE_BETA_${beta} with a twinBASIC.exe on the Desktop`);
  process.exit(2);
}
const child = spawn(process.execPath, [path.join(here, "..", "linux", "accept", "llvm_lease.mjs"), path.dirname(ide.exe), threads], {
  stdio: "inherit",
  windowsHide: true,
});
child.on("error", (e) => {
  console.error(`llvm-hold: ${e.message}`);
  process.exit(1);
});
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
