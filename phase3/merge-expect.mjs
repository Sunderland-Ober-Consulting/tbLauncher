// Joins the expectations files that the shards of a run wrote (3-run-check.mjs --shard i/n --write-expect <file>) into
// one: for each mode, the union of the shards' sample entries and of their buildFails groups (a group's samples joined,
// sorted). A shard judges only its own samples, so no sample is in two files; one that is, with different entries, is an
// error and nothing is written. The output's other modes are kept; the modes the inputs hold are replaced whole.
//
//   node phase3/merge-expect.mjs --out <file> <shard file> [<shard file> ...]
//
// Exit 0 when written, 2 when a file is missing or malformed or two shards disagree.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({ options: { out: { type: "string" } }, allowPositionals: true });
const fail = (m) => {
  console.error(`merge-expect: ${m}`);
  process.exit(2);
};
if (!values.out || positionals.length === 0) fail("usage: node phase3/merge-expect.mjs --out <file> <shard file> [<shard file> ...]");

function read(file) {
  let j;
  try {
    j = JSON.parse(readFileSync(file, "utf8").replace(/^\u{FEFF}/u, ""));
  } catch (e) {
    fail(`${file}: ${e.message}`);
  }
  if (j?.format !== 1 || typeof j.modes !== "object" || j.modes === null) fail(`${file}: not an expectations file of format 1`);
  return j;
}
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
  return v;
}
const canon = (v) => JSON.stringify(sortKeys(v));

const merged = {}; // mode -> { buildFails, samples }
const from = new Map(); // `${mode} ${id}` -> the file that gave it
for (const file of positionals) {
  const j = read(path.resolve(file));
  for (const [mode, entry] of Object.entries(j.modes)) {
    const m = (merged[mode] ??= { buildFails: {}, samples: {} });
    for (const [id, e] of Object.entries(entry.samples ?? {})) {
      const key = `${mode} ${id}`;
      if (from.has(key) && canon(m.samples[id]) !== canon(e)) fail(`${mode}: ${id} is in ${from.get(key)} and in ${file}, with different entries`);
      m.samples[id] = e;
      from.set(key, file);
    }
    for (const [group, g] of Object.entries(entry.buildFails ?? {})) {
      const set = new Set(m.buildFails[group]?.samples ?? []);
      for (const id of g.samples ?? []) set.add(id);
      m.buildFails[group] = { samples: [...set].sort() };
    }
  }
}
const outFile = path.resolve(values.out);
const out = existsSync(outFile) ? read(outFile) : { format: 1, modes: {} };
for (const [mode, m] of Object.entries(merged)) out.modes[mode] = m;
writeFileSync(outFile, `${JSON.stringify(sortKeys(out), null, 1)}\n`, "utf8");
for (const [mode, m] of Object.entries(merged)) {
  const groups = Object.values(m.buildFails);
  console.log(
    `merge-expect: ${values.out} [${mode}]: ${Object.keys(m.samples).length} sample entries, ${groups.length} buildFails group(s) of ${groups.reduce((n, g) => n + g.samples.length, 0)} sample(s), from ${positionals.length} file(s)`,
  );
}
