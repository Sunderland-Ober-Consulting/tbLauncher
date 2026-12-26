// plan/PLAN-ide-tree.md, "The work, in steps", 1: the facts `ide <folder>` rests on, measured on the job's build.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/ide-tree/facts.mjs <unit> <tblaunch.exe> [--linked] [--rounds <n>]
//
// The tree is projects/serve1/src, copied into LR_WV_OUT/<unit>-work/serve1 and packed beside it by `tblaunch import`
// (with --linked, Sources/Helper.twin is a link, by an absolute path, to shared/Helper.twin in the work folder). The IDE
// opens the file (experiments/webview-ide/run-tbide.mjs: a private desktop, --settings tbide-test --no-save) and
// facts.js saves it, round 0 with nothing changed and each round after an edit. Then, from the copies of the saves:
//   whole      each save: the file as tblaunch read it when fs SaveProject's code 1 came is the file 1 s later
//   unchanged  `tblaunch export` of round 0's save, file by file against the tree (and the same for the file the import
//              made, before any IDE: the baseline)
//   linked     (--linked) the link's target before and after the edits, and whether the last save still has the link
// Each is a `fact:` line; the run's results go to LR_WV_OUT/<unit>-work/facts.json. Exit 0 when everything was measured,
// whatever the facts are; 1 when a step of the measurement failed.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { docsImport } from "../../tools/docs-root.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { linked: { type: "boolean" }, rounds: { type: "string", default: "5" } },
});
function die(text) {
  console.log(`facts: FAILED: ${text}`);
  process.exit(1);
}
if (positionals.length !== 2) die("usage: facts.mjs <unit> <tblaunch.exe> [--linked] [--rounds <n>]");
const [unit, exeArg] = positionals;
const exe = path.resolve(exeArg);
if (!existsSync(exe)) die(`no launcher at ${exe}`);
if (!process.env.LR_WV_OUT) die("LR_WV_OUT is not set");
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);

const work = path.join(path.resolve(process.env.LR_WV_OUT), `${unit}-work`);
rmSync(work, { recursive: true, force: true });
const tree = path.join(work, "serve1");
const project = path.join(work, "serve1.twinproj");
const file = "Sources/Helper.twin";
cpSync(path.join(root, "projects", "serve1", "src"), tree, { recursive: true });

let target = null;
if (values.linked) {
  target = path.join(work, "shared", "Helper.twin");
  mkdirSync(path.dirname(target), { recursive: true });
  cpSync(path.join(tree, ...file.split("/")), target);
  writeFileSync(path.join(tree, ".links"), `${file}\t${target}\r\n`);
}

const tbl = (...args) => {
  const r = spawnSync(exe, args, { encoding: "utf8", windowsHide: true });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
};
const imported = tbl("import", project, tree);
if (imported.code !== 0) die(`tblaunch import exited ${imported.code}: ${imported.out.trim()}`);
const targetBefore = target ? readFileSync(target) : null;

// every file under a folder, by its path with "/", .links left out
function files(dir, rel = "", into = new Map()) {
  for (const n of readdirSync(path.join(dir, rel))) {
    const r = rel ? `${rel}/${n}` : n;
    if (statSync(path.join(dir, r)).isDirectory()) files(dir, r, into);
    else if (r.toLowerCase() !== ".links") into.set(r, readFileSync(path.join(dir, r)));
  }
  return into;
}
// `tblaunch export` of a project file, compared with the tree: the files that differ, are missing or are extra
function againstTree(projectFile, name) {
  const to = path.join(work, `export-${name}`);
  const r = tbl("export", projectFile, to);
  if (r.code !== 0) return { exported: false, code: r.code, out: r.out.trim() };
  const want = files(tree);
  const got = files(to);
  const differ = [...want].filter(([k, v]) => got.has(k) && !got.get(k).equals(v)).map(([k]) => k);
  const missing = [...want.keys()].filter((k) => !got.has(k));
  const extra = [...got.keys()].filter((k) => !want.has(k));
  return { exported: true, files: got.size, differ, missing, extra, links: existsSync(path.join(to, ".links")) };
}
const baseline = againstTree(project, "import");

writeFileSync(path.join(work, "params.json"), JSON.stringify({ project, file, marker: "Module Helper", line: 3, rounds: Number(values.rounds) }));
const scriptOut = path.join(work, "script-out");
const run = spawnSync(
  process.execPath,
  [
    path.join(root, "experiments", "webview-ide", "run-tbide.mjs"), unit, "--tblaunch", exe, "--secs", "120", "--",
    project, "--ide", install.exe, "--no-update-recent-files",
    "--script", path.join(here, "facts.js"), "--out", scriptOut, "--read", work,
  ],
  { encoding: "utf8", windowsHide: true, maxBuffer: 64 << 20 },
);
const runText = (run.stdout || "") + (run.stderr || "");
const exitLine = /^exit (-?\d+) after/m.exec(runText);
console.log(`facts: run-tbide exited ${run.status}; the IDE ${exitLine ? `exited ${exitLine[1]}` : "gave no exit line"}`);
for (const l of runText.split(/\r?\n/)) if (/ ev \d+ fs SaveProject|script: facts:|script exit|error/i.test(l)) console.log(`  ${l.trim()}`);
const resultsFile = path.join(scriptOut, "results.json");
if (!existsSync(resultsFile)) die("the script wrote no results.json");
const results = JSON.parse(readFileSync(resultsFile, "utf8"));
if (results.failed) die(`the script failed: ${results.failed}`);

const rounds = results.rounds;
const facts = {
  unit,
  whole: rounds.map((r) => ({ n: r.n, code: r.code, afterMs: r.afterMs, atReply: r.atReply, later: r.later, whole: r.whole })),
  baseline,
  unchanged: againstTree(path.join(scriptOut, "save-0.twinproj"), "save-0"),
};
if (target) {
  const last = rounds[rounds.length - 1].n;
  const lastExport = againstTree(path.join(scriptOut, `save-${last}.twinproj`), `save-${last}`);
  facts.linked = {
    targetChanged: !readFileSync(target).equals(targetBefore),
    targetHasLastEdit: readFileSync(target, "utf8").includes(`' r${last}`),
    lastSaveKeepsLink: lastExport.exported && lastExport.links,
    lastExport,
  };
}
writeFileSync(path.join(work, "facts.json"), JSON.stringify(facts, null, 2));

const list = (a) => (a.length ? a.join(", ") : "none");
const cmp = (c) => (c.exported ? `differ ${list(c.differ)}; missing ${list(c.missing)}; extra ${list(c.extra)}` : `export exited ${c.code}: ${c.out}`);
console.log(`fact: whole: ${rounds.filter((r) => r.whole).length} of ${rounds.length} saves were the same file at the reply and 1 s later` +
  ` (reply after ${rounds.map((r) => r.afterMs).join(", ")} ms)`);
for (const r of rounds.filter((r) => !r.whole)) console.log(`  round ${r.n}: at the reply ${JSON.stringify(r.atReply)}, 1 s later ${JSON.stringify(r.later)}`);
console.log(`fact: baseline: the import's own file, exported: ${cmp(baseline)}`);
console.log(`fact: unchanged: round 0's save, exported: ${cmp(facts.unchanged)}`);
if (facts.linked) {
  const l = facts.linked;
  console.log(`fact: linked: the target ${l.targetChanged ? "changed" : "did not change"}` +
    `${l.targetChanged ? ` (it ${l.targetHasLastEdit ? "has" : "lacks"} the last edit)` : ""}; the last save ${l.lastSaveKeepsLink ? "keeps" : "lost"} the link`);
}
console.log(`facts: written to ${path.join(work, "facts.json")}`);
