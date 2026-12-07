// llvm_lease.mjs --- holds a lease on twinBASIC's LLVM cache server for as long as its standard input stays open (Windows; the vendored llvm-cache.mjs, as it is).
//
//   node llvm_lease.mjs <twinBASIC install folder> [threads]
//
// Prints one JSON line {pipe, serverPid, holderPid, started} once the lease is held, and releases it when standard input ends (or when this process is killed: the holder the
// library starts ends with it). wref.py starts it before the first LLVM build, as vendor/llvm-cache/README.md's contract asks: a server started by a build's compiler dies with that
// build's job, while another build may be using it. The Linux counterpart is llvm_lease.py.
import { acquireLlvmCache } from "../vendor/llvm-cache/llvm-cache.mjs";

const [install, threads] = process.argv.slice(2);
if (!install) {
  console.error("usage: node llvm_lease.mjs <install> [threads]");
  process.exit(2);
}
const lease = await acquireLlvmCache({ install, threads: Number(threads || 1), log: (m) => console.error(`llvm_lease: ${m}`) });
console.log(JSON.stringify({ pipe: lease.pipe, serverPid: lease.serverPid, holderPid: lease.holderPid, started: lease.started }));
const done = async () => {
  await lease.release();
  process.exit(0);
};
process.stdin.on("end", done);
process.stdin.on("close", done);
process.stdin.resume();
