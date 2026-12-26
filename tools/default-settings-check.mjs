// default-settings-check.mjs --- tblaunch ide --default-settings (contract 23) answers the keys the docs repo's tools
// blank for the shipped IDE, with the same answers: src/launcher/Sources/Ide/IdeSettings.twin's DefaultAnswer against
// scripts/lib/tb-defaults.mjs's BLANKED_KEYS. A key the docs repo adds after a new BETA (BF_2026_1 came with 1052)
// otherwise reaches the shipped IDE's oracles and not tblaunch's runs, and their pictures differ again.
//
//   node tools/default-settings-check.mjs
//
// Exit codes: 0 the same keys and answers; 1 they differ (each difference printed); 2 a list could not be read.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsPath } from "./docs-root.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const twin = path.resolve(here, "..", "src", "launcher", "Sources", "Ide", "IdeSettings.twin");
const docs = docsPath("scripts", "lib", "tb-defaults.mjs");

function fail(why) {
  console.log(`default-settings-check: ${why}`);
  process.exit(2);
}

let blanked;
try {
  ({ BLANKED_KEYS: blanked } = await import(`file:///${docs.replace(/\\/g, "/")}`));
} catch (e) {
  fail(`cannot read the docs repo's BLANKED_KEYS (${docs}): ${e.message}`);
}
if (!blanked || typeof blanked !== "object") fail(`${docs} has no BLANKED_KEYS`);

const lines = readFileSync(twin, "utf8").split(/\r?\n/);
const start = lines.findIndex((l) => l.includes("-- the keys ("));
const end = lines.findIndex((l) => l.includes("-- end of the keys --"));
if (start < 0 || end < start) fail(`${twin}: the markers around DefaultAnswer's keys are missing`);
const ours = {};
for (const l of lines.slice(start + 1, end)) {
  // twinBASIC doubles a quote inside a string
  const m = /^\s*Case "([^"]+)": Answer = "((?:[^"]|"")*)"\s*$/.exec(l);
  if (!m) fail(`${twin}: a line between the markers is not \`Case "<key>": Answer = "<value>"\`: ${l.trim()}`);
  ours[m[1]] = m[2].replace(/""/g, '"');
}

let bad = 0;
for (const [k, v] of Object.entries(blanked)) {
  if (!(k in ours)) (bad++, console.log(`missing from tblaunch: ${k} (the docs repo answers ${JSON.stringify(v)})`));
  else if (ours[k] !== v) (bad++, console.log(`${k}: tblaunch answers ${JSON.stringify(ours[k])}, the docs repo ${JSON.stringify(v)}`));
}
for (const k of Object.keys(ours)) if (!(k in blanked)) (bad++, console.log(`only in tblaunch: ${k}`));
console.log(`default-settings-check: ${Object.keys(ours).length} keys in tblaunch, ${Object.keys(blanked).length} in the docs repo; ${bad ? `${bad} difference(s)` : "equal"}`);
process.exit(bad ? 1 : 0);
