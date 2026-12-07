// Shared by phase2/cmp-corpus.mjs and phase3/corpus-build-mode.mjs (Phase 3 step 2d).
//
// writeJsonAtomic: a results or cache file written the safe way. The text goes to a temp file beside the target and is renamed over
// it, so a run that dies half way never leaves a cut-off file; a transient error of the file system (EBUSY, EPERM, UNKNOWN: a
// scanner or an indexer holding the file for a moment) is retried after an awaited timer. A one-lane LLVM run lost 40 minutes to an
// UNKNOWN error on the oracle cache's write. Writes to one process are queued, so two lanes finishing at once never share the temp file,
// and each write serialises the object as it is when its turn comes (the latest state).

import { renameSync, rmSync, writeFileSync } from "node:fs";

const TRANSIENT = new Set(["EBUSY", "EPERM", "UNKNOWN"]);
const defaultOps = { write: writeFileSync, rename: renameSync, remove: (f) => rmSync(f, { force: true }), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };

let chain = Promise.resolve();

/**
 * @param {string} file
 * @param {unknown} obj  serialised with JSON.stringify(obj, null, 1)
 * @param {{tries?: number, delayMs?: number, ops?: object}} [o]  tries counts the first attempt; delayMs is at least 100
 */
export function writeJsonAtomic(file, obj, { tries = 6, delayMs = 250, ops = defaultOps } = {}) {
  const wait = Math.max(100, delayMs);
  const run = async () => {
    const text = JSON.stringify(obj, null, 1);
    const tmp = `${file}.tmp-${process.pid}`;
    for (let i = 1; ; i++) {
      try {
        ops.write(tmp, text);
        ops.rename(tmp, file);
        return;
      } catch (e) {
        if (i >= tries || !TRANSIENT.has(e.code)) {
          try {
            ops.remove(tmp);
          } catch {}
          throw e;
        }
        await ops.sleep(wait);
      }
    }
  };
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}
