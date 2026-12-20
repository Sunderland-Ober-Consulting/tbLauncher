// For stall-cause.mjs: gives the procedures of a copy of projects/llvmbuild/src numbers nothing was built with before, so that the LLVM
// cache server, which the whole machine shares, does not have their code already.
import { randomInt } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Rewrites every `n * <number>` in the Sources of the project folder `src`. Throws when there are fewer than 8. */
export function freshNumbers(src) {
  const dir = path.join(src, "Sources");
  let count = 0;
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    const text = readFileSync(file, "utf8").replace(/\bn \* \d+/g, () => {
      count++;
      return `n * ${randomInt(1000, 1000000)}`;
    });
    writeFileSync(file, text);
  }
  if (count < 8) throw new Error(`only ${count} numbers to change in ${dir}`);
}
