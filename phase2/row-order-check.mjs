// tblaunch's tie rule for files of one base name (contract version 20; src/launcher/Sources/ConsoleText.twin,
// OrderSameNamedFiles and RowFile) against the docs repo's own: orderSameNamedFiles and ROW_FILE_RE in
// <docs>\scripts\lib\tb-ide.mjs, which tbrun and tbbuild apply to every compile's rows.
//
//   node phase2/row-order-check.mjs [--tblaunch <tblaunch.exe>] [--random N] [--seed S]
//
// The cases: the docs repo's own test (test/example-batches.test.mjs, "rows of files that share a base name are
// ordered by full name"), rows of the shapes ROW_FILE_RE does and does not read, runs that the rule sorts and rows it
// must leave, and N random cases (default 400) drawn from files that share base names. They are written to a JSON
// file and given to `tblaunch rowordertest <file>` once, on a private desktop (lib.mjs runTblaunch); for each case the
// files tblaunch reads from the rows must be ROW_FILE_RE's, and its rows orderSameNamedFiles'. ROW_FILE_RE is not
// exported, so it is read out of tb-ide.mjs's text, and a missing or changed definition fails the check.
// Starts no compiler and no IDE. Exit 0 every case agreed, 1 one did not, 2 the harness failed.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { DOCS, runTblaunch, useTblaunch } from "./lib.mjs";

const { values } = parseArgs({
  options: {
    tblaunch: { type: "string" },
    random: { type: "string", default: "400" },
    seed: { type: "string", default: "20261114" },
  },
});
if (values.tblaunch) useTblaunch(values.tblaunch);

const ideLib = path.join(DOCS, "scripts", "lib", "tb-ide.mjs");
const { orderSameNamedFiles } = await import(pathToFileURL(ideLib).href);
const source = readFileSync(ideLib, "utf8");
const reText = /^const ROW_FILE_RE = \/(.+)\/;\r?$/m.exec(source)?.[1];
const EXPECTED_RE = String.raw`^\{[A-Z0-9]+\} (\S.*?) \[\d+,\d+\]: `;
if (typeof orderSameNamedFiles !== "function" || reText !== EXPECTED_RE) {
  console.error(`row-order-check: ${ideLib} has no orderSameNamedFiles, or its ROW_FILE_RE is not /${EXPECTED_RE}/ (found ${reText})`);
  process.exit(2);
}
const ROW_FILE_RE = new RegExp(reText);

const cases = [];
const add = (name, rows) => cases.push({ name, rows });
const row = (file, line, text = "TB0003 x", label = "ERROR") => `{${label}} ${file} [${line},1]: ${text}`;

// The docs repo's own test.
const top = "twinbasic:/P/Packages/WinDevLib/Sources/wdAPIComCtl.twin";
const nested = "twinbasic:/P/Packages/WinReg/Packages/WinDevLib/Sources/wdAPIComCtl.twin";
const a = row("twinbasic:/P/Sources/a.twin", 1);
const z = row("twinbasic:/P/Sources/z.twin", 2);
add("docs: nested first", [a, row(nested, 5), row(nested, 9), row(top, 5), row(top, 7), z]);
add("docs: top first", [a, row(top, 5), row(top, 7), row(nested, 5), row(nested, 9), z]);
add("docs: kept", [z, a, row(nested, 1), z, row(top, 1), "Some row the IDE's copy helper wrote", a]);
add("docs: empty", []);

// tblaunch's own row form (no twinbasic: prefix) and WinReg win64's three names.
const t2 = (base) => [`/WinReg/Packages/WinDevLib/Sources/${base}`, `/WinReg/Packages/WinReg/Packages/WinDevLib/Sources/${base}`];
const [c1, c2] = t2("wdAPIComCtl.twin");
const [d1, d2] = t2("wdDefs.twin");
add("WinReg-like, nested first", [row(c2, 10, "TB0003 a", "WARNING"), row(c2, 11), row(c1, 10), row(c1, 11), row(d2, 3), row(d1, 3), row("/WinReg/Sources/x.twin", 1)]);
add("WinReg-like, top first", [row(c1, 10), row(c1, 11), row(c2, 10, "TB0003 a", "WARNING"), row(c2, 11), row(d1, 3), row(d2, 3), row("/WinReg/Sources/x.twin", 1)]);
add("one row", [row(c2, 1)]);
add("three copies, any order", [row("/c/x/f.twin", 1), row("/a/x/f.twin", 1), row("/b/x/f.twin", 2), row("/b/x/f.twin", 1)]);
add("a name that comes back after another file of the name", [row("/b/f.twin", 1), row("/a/f.twin", 1), row("/b/f.twin", 2)]);
add("a row of another shape splits a run", [row("/b/f.twin", 1), "not a row", row("/a/f.twin", 1)]);
add("a row of another shape between two of one file", [row("/b/f.twin", 1), "{ERROR}", row("/b/f.twin", 2), row("/a/f.twin", 1)]);
add("names that differ in case only are not one name", [row("/b/F.twin", 1), row("/a/f.twin", 1)]);
add("no slash", [row("f.twin", 1), row("/a/f.twin", 1), row("f.twin", 2)]);
add("names past ASCII, code units", [row("/b/\u00e9.twin", 1), row("/a/\u00e9.twin", 1), row("/\u{1F600}/g.twin", 1), row("/\uff21/g.twin", 1)]);
add("files of other names out of order", [row("/z.twin", 1), row("/a.twin", 1), row("/m.twin", 1)]);

// Shapes ROW_FILE_RE does and does not read.
add("shapes", [
  "{error} /a/f.twin [1,1]: x",
  "{} /a/f.twin [1,1]: x",
  "{ERROR}  /a/f.twin [1,1]: x",
  "{ERROR}\t/a/f.twin [1,1]: x",
  "{ERROR} \t/a/f.twin [1,1]: x",
  "{ERROR} \u00a0/a/f.twin [1,1]: x",
  "{ERROR} /a/f.twin [1,1]:x",
  "{ERROR} /a/f.twin [1,1]:",
  "{ERROR} /a/f.twin [1,1]: ",
  "{ERROR} /a/f.twin [,1]: x",
  "{ERROR} /a/f.twin [1,]: x",
  "{ERROR} /a/f.twin [a,1]: x",
  "{ERROR} /a/f.twin [1;1]: x",
  "{ERROR} /a/f.twin [1,1] : x",
  "{ERROR} /a/f.twin[1,1]: x",
  "{ERROR} /a/f.twin [\uff11,1]: x",
  "{ERROR} /a b/f g.twin [12,345]: x",
  "{ERROR} /a/f.twin [1,2] [3,4]: x",
  "{ERROR} /a/f.twin [1,2]: [3,4]: x",
  "{ERROR} /a/f\n.twin [1,1]: x",
  "{ERROR} /a/f\r.twin [1,1]: x",
  "{ERROR} /a/f\u2028.twin [1,1]: x",
  "{ERROR} /a/f\u2029.twin [1,1]: x",
  "{ERROR} /a/f.twin [1,1]: x\ny",
  "{ERROR} x [1,1]: x",
  "{E1} /a/f.twin [1,1]: x",
  "{E-1} /a/f.twin [1,1]: x",
  " {ERROR} /a/f.twin [1,1]: x",
  "{ERROR} /a/f.twin [1,1]: x",
  "{ERROR} /a/f.twin [01,0]: x",
  "",
  "{",
  "{ERROR",
  "{ERROR}",
  "{ERROR} ",
  "{ERROR} /",
]);

// Random cases: a few base names, each under a few folders, with rows of other shapes now and then.
let seed = Number(values.seed) >>> 0;
const rand = (n) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed % n;
};
const bases = ["f.twin", "F.twin", "g.twin", "wdAPIComCtl.twin", "\u00e9.twin"];
const folders = ["/P/Sources/", "/P/Packages/A/Sources/", "/P/Packages/B/Packages/A/Sources/", "/P/Packages/a/Sources/", "/Q/", ""];
const labels = ["ERROR", "WARNING", "HINT", "INFO"];
for (let c = 0; c < Number(values.random); c++) {
  const rows = [];
  const groups = 1 + rand(8);
  for (let g = 0; g < groups; g++) {
    if (rand(10) === 0) {
      rows.push(["a row of another shape", "{ERROR} no position", ""][rand(3)]);
      continue;
    }
    const file = folders[rand(folders.length)] + bases[rand(bases.length)];
    const n = 1 + rand(3);
    for (let i = 0; i < n; i++) rows.push(row(file, 1 + rand(50), `TB000${rand(9)} m${c}.${g}.${i}`, labels[rand(4)]));
  }
  add(`random ${c}`, rows);
}

const dir = mkdtempSync(path.join(os.tmpdir(), `${process.env.LR_PREFIX ?? "lr-p2"}-roworder-`));
let failed = 0;
try {
  const file = path.join(dir, "cases.json");
  writeFileSync(file, JSON.stringify(cases.map((c) => c.rows)), "utf8");
  const r = await runTblaunch(["rowordertest", file], { tag: "roworder" });
  const lines = r.stdout.split(/\r?\n/).filter((l) => l.length > 0);
  if (r.code !== 0 || lines.length !== cases.length) {
    console.error(`row-order-check: tblaunch rowordertest exit ${r.code}, ${lines.length} lines for ${cases.length} cases; stderr: ${r.stderr.trim().slice(0, 400)}`);
    process.exit(2);
  }
  cases.forEach((c, i) => {
    const got = JSON.parse(lines[i]);
    const wantFiles = c.rows.map((x) => ROW_FILE_RE.exec(x)?.[1] ?? null);
    const wantRows = orderSameNamedFiles(c.rows);
    const problems = [];
    if (JSON.stringify(got.files) !== JSON.stringify(wantFiles)) problems.push(`files ${JSON.stringify(got.files)}, want ${JSON.stringify(wantFiles)}`);
    if (JSON.stringify(got.rows) !== JSON.stringify(wantRows)) problems.push(`rows ${JSON.stringify(got.rows)}, want ${JSON.stringify(wantRows)}`);
    if (problems.length) {
      failed++;
      console.log(`FAIL ${c.name}: ${problems.join("; ")}`);
    } else if (!c.name.startsWith("random ")) console.log(`ok   ${c.name}`);
  });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const rows = cases.reduce((n, c) => n + c.rows.length, 0);
console.log(failed ? `row-order-check: ${failed} of ${cases.length} cases differ` : `row-order-check: ${cases.length} of ${cases.length} cases agree (${rows} rows)`);
process.exitCode = failed ? 1 : 0;
