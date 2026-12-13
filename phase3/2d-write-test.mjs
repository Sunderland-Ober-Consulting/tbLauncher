// Probe of 2d-lib.mjs's writeJsonAtomic with a scripted file system: no real error is provoked. Exit 0 all hold, 1 one fails.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeJsonAtomic } from "./2d-lib.mjs";

const dir = mkdtempSync(path.join(os.tmpdir(), "lr-2d-wt-"));
const file = path.join(dir, "cache.json");
let bad = 0;
const check = (name, ok) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) bad++;
};
const fake = (failures) => {
  const log = { writes: 0, renames: 0, sleeps: [], removed: [] };
  const ops = {
    write: (f, t) => {
      log.writes++;
      const e = failures.shift();
      if (e) throw Object.assign(new Error(e), { code: e });
      writeFileSyncReal(f, t);
    },
    rename: (a, b) => {
      log.renames++;
      renameReal(a, b);
    },
    remove: (f) => log.removed.push(f),
    sleep: async (ms) => {
      log.sleeps.push(ms);
    },
  };
  return { ops, log };
};
import { renameSync as renameReal, writeFileSync as writeFileSyncReal } from "node:fs";

try {
  // 1. a real write: the file holds the object, no temp file is left
  await writeJsonAtomic(file, { a: 1 });
  check("a real write lands", JSON.parse(readFileSync(file, "utf8")).a === 1 && !existsSync(`${file}.tmp-${process.pid}`));
  // 2. UNKNOWN, EBUSY, EPERM in a row, then success: three sleeps of at least 100 ms, the file written once
  let t = fake(["UNKNOWN", "EBUSY", "EPERM"]);
  await writeJsonAtomic(file, { a: 2 }, { ops: t.ops, delayMs: 1 });
  check("three transient errors are retried", t.log.writes === 4 && t.log.sleeps.length === 3 && t.log.sleeps.every((ms) => ms >= 100) && JSON.parse(readFileSync(file, "utf8")).a === 2);
  // 3. a transient error that never ends: the error is thrown after `tries`, the old file stays, the temp file is removed
  t = fake(Array(10).fill("UNKNOWN"));
  let thrown = null;
  await writeJsonAtomic(file, { a: 3 }, { ops: t.ops, tries: 4 }).catch((e) => {
    thrown = e;
  });
  check("an endless error is thrown after the tries", thrown?.code === "UNKNOWN" && t.log.writes === 4 && t.log.removed.length === 1 && JSON.parse(readFileSync(file, "utf8")).a === 2);
  // 4. another error is not retried
  t = fake(["ENOENT"]);
  thrown = null;
  await writeJsonAtomic(file, { a: 4 }, { ops: t.ops }).catch((e) => {
    thrown = e;
  });
  check("a non-transient error is thrown at once", thrown?.code === "ENOENT" && t.log.writes === 1 && t.log.sleeps.length === 0);
  // 5. the queue goes on after a failure, and two writes at once end with the second's state
  await Promise.all([writeJsonAtomic(file, { a: 5 }), writeJsonAtomic(file, { a: 6 })]);
  check("two writes at once end with the later one", JSON.parse(readFileSync(file, "utf8")).a === 6);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(bad ? 1 : 0);
