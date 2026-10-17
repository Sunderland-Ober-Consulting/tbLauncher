// Compares what the tB codec test wrote (work/tb-*.txt) with Node's (work/node-*), and prints the numbers.
//
//   node tests/codec/compare.mjs
//
// 1. tb-canon.txt against node-canon.txt: byte for byte, and on a difference the first differing line.
// 2. tb-json.txt: each JSON object tB serialised, parsed by Node's JSON.parse, deep-equals the original object.
// 3. tb-summary.txt: printed (decode times, re-encode and base64 results, failures).
//
// Exit 0 everything agrees, 1 something differs.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { EDGE_CASES } from "./edge-cases.mjs";

const work = path.join(path.dirname(fileURLToPath(import.meta.url)), "work");
let bad = 0;
const sha = (b) => createHash("sha256").update(b).digest("hex").slice(0, 16);

const nodeCanon = readFileSync(path.join(work, "node-canon.txt"));
const tbCanon = readFileSync(path.join(work, "tb-canon.txt"));
if (nodeCanon.equals(tbCanon)) {
  console.log(`canonical lines: IDENTICAL (${nodeCanon.toString("latin1").split("\n").length - 1} lines, ${nodeCanon.length} bytes, sha256 ${sha(nodeCanon)})`);
} else {
  bad++;
  const a = nodeCanon.toString("utf8").split("\n");
  const b = tbCanon.toString("utf8").split("\n");
  console.log(`canonical lines: DIFFER (node ${a.length - 1} lines ${nodeCanon.length} bytes, tB ${b.length - 1} lines ${tbCanon.length} bytes)`);
  let shown = 0;
  for (let i = 0; i < Math.max(a.length, b.length) && shown < 3; i++) {
    if (a[i] === b[i]) continue;
    shown++;
    const x = a[i] ?? "(missing)";
    const y = b[i] ?? "(missing)";
    let k = 0;
    while (k < x.length && k < y.length && x[k] === y[k]) k++;
    console.log(`  line ${i + 1}, first difference at column ${k + 1} (node ${x.length} chars, tB ${y.length} chars)`);
    console.log(`    node ${x.slice(Math.max(0, k - 60), k + 100)}`);
    console.log(`    tB   ${y.slice(Math.max(0, k - 60), k + 100)}`);
  }
}

const nj = readFileSync(path.join(work, "node-json.jsonl"), "utf8").split("\n").filter((l) => l.length);
const tj = readFileSync(path.join(work, "tb-json.txt"), "utf8").split("\n").filter((l) => l.length);
let jsonBad = 0;
if (nj.length !== tj.length) {
  jsonBad++;
  console.log(`json round trip: ${nj.length} objects expected, tB wrote ${tj.length}`);
}
for (let i = 0; i < Math.min(nj.length, tj.length); i++) {
  let ok = false;
  try {
    ok = isDeepStrictEqual(JSON.parse(tj[i]), JSON.parse(nj[i]));
  } catch (e) {
    console.log(`  object ${i}: tB's text does not parse: ${e.message}`);
  }
  if (!ok) {
    jsonBad++;
    if (jsonBad <= 3) console.log(`  object ${i} differs:\n    node ${nj[i].slice(0, 200)}\n    tB   ${tj[i].slice(0, 200)}`);
  }
}
console.log(`json round trip: ${nj.length - jsonBad}/${nj.length} objects deep-equal`);
bad += jsonBad;

// 2b. tb-json-tab.txt: Json.SerializeIndented of each of those objects (one JSON string literal per line) is byte-equal to
//     Node's JSON.stringify(JSON.parse(text), null, "\t"); so is tb-json-edge.txt for the cases of edge-cases.mjs.
const tabLines = (f) => readFileSync(path.join(work, f), "utf8").split("\n").filter((l) => l.length);
const checkTab = (label, got, want) => {
  let badCount = 0;
  if (got.length !== want.length) {
    badCount++;
    console.log(`${label}: ${want.length} expected, tB wrote ${got.length}`);
  }
  for (let i = 0; i < Math.min(got.length, want.length); i++) {
    let text;
    try {
      text = JSON.parse(got[i]);
    } catch (e) {
      badCount++;
      console.log(`  ${label} ${i}: tB's line does not parse: ${e.message}`);
      continue;
    }
    if (text !== want[i]) {
      badCount++;
      if (badCount <= 3) {
        let k = 0;
        while (k < text.length && k < want[i].length && text[k] === want[i][k]) k++;
        console.log(`  ${label} ${i} differs at ${k}:\n    node ${JSON.stringify(want[i].slice(Math.max(0, k - 40), k + 80))}\n    tB   ${JSON.stringify(String(text).slice(Math.max(0, k - 40), k + 80))}`);
      }
    }
  }
  console.log(`${label}: ${want.length - badCount}/${want.length} byte-equal to JSON.stringify(JSON.parse(text), null, "\\t")`);
  return badCount;
};
bad += checkTab("json tab-indented, replay objects", tabLines("tb-json-tab.txt"), nj.map((l) => JSON.stringify(JSON.parse(l), null, "\t")));
bad += checkTab("json tab-indented, edge cases", tabLines("tb-json-edge.txt"), EDGE_CASES.map((l) => JSON.stringify(JSON.parse(l), null, "\t")));

console.log("tB summary:");
const summary = readFileSync(path.join(work, "tb-summary.txt"), "utf8").trim();
console.log(summary.split(/\r?\n/).map((l) => `  ${l}`).join("\n"));
if (/^FAIL /m.test(summary)) bad++;
console.log(bad ? "RESULT: FAIL" : "RESULT: PASS");
process.exit(bad ? 1 : 0);
