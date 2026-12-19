// Compares what shared-load.js got from the docs repo's comparison modules on each host with what Node's own import of
// them gives, and prints how each scheme did. The wanted schemes of a host follow its folder:
//   node experiments/webview-ide/s5/shared-load-check.mjs <run's folder>=blob,data ...
// Exit 0 when every wanted scheme of every host loaded and answered as Node does, else 1.
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { decodePng } from "../../../../../scripts/lib/png.mjs";
import * as change from "../../../../../scripts/lib/shot-change.mjs";
import * as caption from "../../../../../scripts/lib/shot-caption.mjs";
import { answers } from "./shared-load-ops.mjs";

const IMAGES = fileURLToPath(new URL("../../../../../docs/IDE/Code/Images", import.meta.url));
const [A, B] = ["Bookmarks.png", "Bookmarks.light.png"].map((n) => decodePng(readFileSync(path.join(IMAGES, n))));
const t = performance.now();
const want = JSON.parse(JSON.stringify(answers({ change, caption, A, B })));
console.log(`node: answered in ${Math.round(performance.now() - t)} ms: ${JSON.stringify(want)}`);

let failed = 0;
for (const arg of process.argv.slice(2)) {
  const at = arg.lastIndexOf("=");
  const dir = arg.slice(0, at);
  const wanted = arg.slice(at + 1).split(",");
  const got = JSON.parse(readFileSync(path.join(dir, "shared-load.json"), "utf8"));
  for (const [scheme, r] of Object.entries(got)) {
    const differ = r.ok ? Object.keys(want).filter((k) => !isDeepStrictEqual(r.answers[k], want[k])) : [];
    // an error names the file it is in, and a thrown one its line too
    if (r.ok && !/throws\.mjs:4:/.test(r.thrown?.stack)) differ.push("thrown");
    if (r.ok && !/syntax\.mjs: SyntaxError/.test(r.syntax?.message)) differ.push("syntax");
    const good = r.ok && differ.length === 0;
    const needed = wanted.includes(scheme);
    if (needed && !good) failed++;
    const how = !r.ok
      ? `did not load: ${r.error.message}`
      : good
        ? `as Node (${r.loaded.join(", ")}; load ${r.loadMs} ms, answers ${r.answersMs} ms)`
        : `DIFFERS in ${differ.map((k) => `${k} ${JSON.stringify(r.answers[k] ?? r[k]?.message)}`).join("; ")}`;
    console.log(`${needed ? (good ? "PASS" : "FAIL") : "note"}: ${path.basename(dir)} ${scheme}: ${how}`);
    for (const k of ["thrown", "syntax"]) if (r[k]) console.log(`  ${k}: ${JSON.stringify(r[k].message)}`);
  }
}
if (process.argv.length < 3) {
  console.error("shared-load-check: no run given");
  process.exit(2);
}
process.exit(failed ? 1 : 0);
