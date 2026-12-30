// The parts of a build-mode corpus run put together: `node phase3/build-parts-merge.mjs --out <file.json> <part.json>...`
//
// `cmp-corpus.mjs --build --part <k>/<n>` and `--part guarded` each judge their own pairs and write a result file. This
// reads those files, checks that together they are one whole run, prints its totals and writes it as one file, in the form a
// run with no --part writes (`report`, the counts, `registry` by part), with `parts` beside it.
//
// It judges no pair again: a part that found a difference has failed as itself, and the pair is listed here too.
//
// Exit 0 the parts are one whole run: every part is there and ran to its end, they saw the same corpus, and every pair of it
// is in exactly one of them. 1 they are not, each reason printed. 2 the arguments are wrong.

import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { writeJsonAtomic } from "./2d-lib.mjs";

const { values, positionals: files } = parseArgs({ options: { out: { type: "string" } }, allowPositionals: true });
if (!values.out || !files.length) {
  console.error("usage: node phase3/build-parts-merge.mjs --out <file.json> <part.json>...");
  process.exit(2);
}

const faults = [];
const parts = [];
for (const file of files) {
  try {
    const run = JSON.parse(readFileSync(file, "utf8"));
    if (!run.part || !Array.isArray(run.corpusKeys)) faults.push(`${path.basename(file)} is not a part's result file`);
    else parts.push(run);
  } catch (e) {
    faults.push(`${path.basename(file)} cannot be read, so its part did not run to its end: ${e.message.split("\n")[0]}`);
  }
}

// the parts named: guarded once, and every k of one n once
const names = parts.map((p) => p.part);
for (const name of new Set(names)) if (names.filter((x) => x === name).length > 1) faults.push(`part ${name} is given more than once`);
if (!names.includes("guarded")) faults.push("part guarded is missing");
const counts = [...new Set(names.filter((x) => x !== "guarded").map((x) => Number(x.split("/")[1])))];
if (counts.length !== 1) faults.push(`the parts are of ${counts.length ? counts.join(" and of ") : "no count"}, not of one`);
else for (let k = 1; k <= counts[0]; k++) if (!names.includes(`${k}/${counts[0]}`)) faults.push(`part ${k}/${counts[0]} is missing`);

// one corpus, install and tblaunch for all: a reproducer that reaches the documentation repository during the run would shift the parts
const first = parts[0];
for (const p of parts.slice(1)) {
  if (p.corpusKeys.join("\n") !== first.corpusKeys.join("\n")) faults.push(`part ${p.part} saw another corpus (${p.corpusKeys.length} pairs) than part ${first.part} (${first.corpusKeys.length})`);
  if (p.tblaunchSha !== first.tblaunchSha) faults.push(`part ${p.part} ran another tblaunch than part ${first.part}`);
  if (p.ide !== first.ide) faults.push(`part ${p.part} ran another install than part ${first.part}`);
}
for (const p of parts) if (p.stopped) faults.push(`part ${p.part} was stopped ${p.stopped}`);

// every pair in exactly one part
const seen = new Map();
for (const p of parts) for (const r of p.report) seen.set(r.key, [...(seen.get(r.key) ?? []), p.part]);
const corpus = new Set(parts.flatMap((p) => p.corpusKeys));
for (const key of corpus) if (!seen.has(key)) faults.push(`no part has ${key}`);
for (const [key, where] of seen) if (where.length > 1) faults.push(`${key} is in parts ${where.join(" and ")}`);

const report = parts.flatMap((p) => p.report);
const sum = (field) => parts.reduce((n, p) => n + p[field], 0);
const totals = { nSame: sum("nSame"), nExplained: sum("nExplained"), nDiff: sum("nDiff"), nSkipped: sum("nSkipped"), nNotRun: sum("nNotRun"), nStray: sum("nStray") };
for (const p of parts) {
  const checks = p.registry.checks.length;
  console.log(`part ${p.part.padEnd(7)} ${String(p.report.length).padStart(3)} pairs: ${p.nSame} same, ${p.nExplained} explained, ${p.nDiff} unexplained, ${p.nNotRun} not run; ${(p.totalMs / 1000).toFixed(0)} s${checks ? `, ${checks} guarded builds` : ""}`);
}
for (const status of ["explained", "DIFFER", "not run"]) {
  for (const r of report.filter((x) => x.status === status)) {
    console.log(`${status.padEnd(9)} ${r.key}`);
    for (const p of r.problems ?? []) console.log(`          ${p}`);
  }
}
console.log(`\n${report.length} pairs: ${totals.nSame} same, ${totals.nExplained} different and explained, ${totals.nDiff} different and unexplained, ${totals.nSkipped} not built, ${totals.nNotRun} not run`);

if (parts.length) {
  const { mode, ide, tblaunchSha } = first;
  await writeJsonAtomic(values.out, {
    mode,
    ide,
    when: new Date().toISOString(),
    tblaunchSha,
    ...totals,
    faults,
    parts: parts.map(({ part, when, totalMs, oracleMs, verdictMs, timingMs, loadOracle, loadLaunch, timing, registry, stopped }) => ({ part, when, totalMs, oracleMs, verdictMs, timingMs, loadOracle, loadLaunch, timing, registry, stopped })),
    report,
  });
  console.log(`results: ${values.out}`);
}
for (const f of faults) console.log(`FAULT ${f}`);
process.exit(faults.length ? 1 : 0);
