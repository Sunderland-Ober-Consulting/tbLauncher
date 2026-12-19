// Runs the docs repo's run samples of some pages under LLVM again and again and counts how often each does not pass: for a
// crash seen now and then (Single.md#4: c0000005 at 0, then passes its rerun). Each round builds afresh, through
// phase3/3-run-check.mjs with --no-bisect, so that a batch's first death is seen as it was and not run away from.
//
//   node experiments/r7-llvm/sample-repeat.mjs --tblaunch <exe> --only <page regex> --ids <id regex> --arch win32|win64 --rounds <n> --dir <folder> [--exe]
//
// Exit 0 when every round ran (whatever its samples did: the last lines count them), 2 when one could not.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values: v } = parseArgs({
  options: { tblaunch: { type: "string" }, only: { type: "string" }, ids: { type: "string" }, arch: { type: "string" }, rounds: { type: "string" }, dir: { type: "string" }, exe: { type: "boolean", default: false } },
});
if (!v.tblaunch || !v.only || !v.ids || !v.arch || !v.dir || !(Number(v.rounds) > 0)) {
  console.error("usage: sample-repeat.mjs --tblaunch <exe> --only <page regex> --ids <id regex> --arch win32|win64 --rounds <n> --dir <folder> [--exe]");
  process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
mkdirSync(v.dir, { recursive: true });
const fails = new Map();
let bad = 0;
for (let n = 1; n <= Number(v.rounds); n++) {
  const json = path.join(v.dir, `round-${n}.json`);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, ["phase3/3-run-check.mjs", "--tblaunch", v.tblaunch, "--llvm", ...(v.exe ? ["--exe"] : []), "--arch", v.arch, "--only", v.only, "--ids", v.ids, "--no-bisect", "--no-canaries", "--no-cache-lease", "--out", json], {
    cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true, maxBuffer: 1 << 28,
  });
  writeFileSync(path.join(v.dir, `round-${n}.log`), `${r.stdout}\n${r.stderr}`);
  const said = r.stdout.trim().split(/\r?\n/);
  const sum = said.filter((l) => / batches run /.test(l)).pop() ?? said.at(-1);
  console.log(`round ${n}: exit ${r.status}, ${((Date.now() - t0) / 1000).toFixed(1)} s; ${sum}`);
  // a batch that did not run or build says why in a note, and may count as no finding
  for (const l of said.filter((l) => /^\s*note:/.test(l) && !/which is no sample$| was not run: /.test(l))) console.log(`  ${l.trim().slice(0, 400)}`);
  if ((r.status !== 0 && r.status !== 1) || !existsSync(json)) {
    bad++;
    console.log(r.stderr.slice(-600));
    continue;
  }
  for (const f of JSON.parse(readFileSync(json, "utf8")).findings ?? []) {
    const key = JSON.stringify(f).slice(0, 360);
    fails.set(key, (fails.get(key) ?? 0) + 1);
  }
}
console.log(fails.size ? "findings, by the number of rounds:" : "no finding in any round");
for (const [k, c] of [...fails].sort((a, b) => b[1] - a[1])) console.log(`  ${c} of ${v.rounds}: ${k}`);
process.exit(bad ? 2 : 0);
