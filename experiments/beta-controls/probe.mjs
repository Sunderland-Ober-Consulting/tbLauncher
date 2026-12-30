// A documentation sample run by the shipped IDE of a BETA, with no tblaunch in it: whose fault a finding of landing's `3-run`
// is. phase3/3-run-check.mjs stages the sample as it does for tblaunch (--stage-to), the installed tblaunch packs that
// folder, and the shipped IDE opens the file and presses Build, whose [RunAfterBuild] Sub runs the sample.
//
//   TB_BETA=<n> node experiments/beta-controls/probe.mjs <sample id>       (Reference/Contributed/VBCCR18/CommandButtonW.md#5)
//   TB_BETA=<n> node experiments/beta-controls/probe.mjs --pages <regex>   every sample of those pages, in one run
//
// It prints the console from the build on. Exit 0 when the sample ran without an error, 1 when it raised one, 2 when it
// could not be tried.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsImport } from "../../tools/docs-root.mjs";

const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const { attachIde, buildProject, launchIde, shutdownIdeAsync, sleep } = await docsImport("scripts/lib/tb-ide.mjs");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pages = process.argv[2] === "--pages";
const id = pages ? process.argv[3] : process.argv[2];
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
const fail = (text) => {
  console.log(`probe: ${text}`);
  process.exit(2);
};
if (!id || !install) fail("usage: TB_BETA=<n> node probe.mjs <sample id>");
const work = mkdtempSync(path.join(process.env.TEMP, "beta-controls-"));
const staged = path.join(work, "staged");
const s = spawnSync(process.execPath, [path.join(root, "phase3", "3-run-check.mjs"), ...(pages ? ["--only", id] : ["--ids", `^${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`]), "--ide", install.exe, "--stage-to", staged], { cwd: root, encoding: "utf8", windowsHide: true });
if (s.status !== 0 || !existsSync(staged)) fail(`3-run-check --stage-to exited ${s.status}: ${(s.stdout + s.stderr).slice(-1500)}`);
// every batch is staged, and one of them runs the sample: index.json counts what each runs
const tree = JSON.parse(readFileSync(path.join(staged, "index.json"), "utf8")).find((b) => b.samples > 0)?.dir;
if (!tree) fail(`no staged project runs ${id}`);
// the run clears the console between samples, in the turn it prints: the clears are taken out, so that every line stays
let clears = 0;
for (const n of readdirSync(path.join(tree, "Sources"), { recursive: true })) {
  const f = path.join(tree, "Sources", n);
  if (!/\.(twin|bas|cls)$/i.test(n)) continue;
  const t = readFileSync(f, "utf8");
  const u = t.replace(/\bDebug\.Cls\b/g, () => (clears++, "Debug.Print \"(cleared)\""));
  if (u !== t) writeFileSync(f, u);
}
console.log(`probe: ${clears} Debug.Cls taken out of the staged copy`);
const file = path.join(work, "Sample.twinproj");
const p = spawnSync(path.join(root, "out", "launcher", "tblaunch.exe"), ["import", file, tree], { encoding: "utf8", windowsHide: true });
if (p.status !== 0 && p.status !== 6) fail(`tblaunch import exited ${p.status}: ${p.stdout + p.stderr}`);

const ide = await launchIde({ exe: install.exe, project: file });
let code = 2;
try {
  const c = await attachIde(ide.port);
  if (!c) throw new Error("no page");
  for (const end = Date.now() + 60000; ; await sleep(100)) {
    if (await c.evaluate("typeof root !== 'undefined' && !!context.projectLoaded.value && lockUICount === 0").catch(() => false)) break;
    if (Date.now() > end) throw new Error("the project did not load in 60 s");
  }
  const b = await buildProject(c, { followRun: true });
  const read = async () => (await c.evaluate("debugConsoleContent.innerText")).split(/\r?\n/).filter((l) => l.trim());
  let lines = [];
  for (const end = Date.now() + 60000; Date.now() < end; await sleep(200)) {
    lines = await read();
    if (lines.some((l) => l.includes("[tbx-run] done"))) break;
  }
  console.log(`shipped IDE, BETA ${process.env.TB_BETA}, ${id}: built ${b.ok}`);
  const from = lines.findIndex((l) => l.includes("Executing"));
  const errors = lines.filter((l) => l.startsWith("[tbx-run] error"));
  console.log(`  ${lines.filter((l) => l.startsWith("[tbx-run] begin")).length} sample(s) begun, ${errors.length} raised an error`);
  for (const l of pages ? errors.slice(0, 5) : lines.slice(Math.max(0, from))) console.log(`  ${l.slice(0, 220)}`);
  if (!lines.some((l) => l.includes("[tbx-run] done"))) throw new Error("the run did not come to its end");
  // the dispatcher prints a line of its own before each sample
  if (lines.filter((l) => l.includes("[tbx-run]")).length < 2) throw new Error("the sample was not run");
  code = lines.some((l) => /No such interface|2147467262/i.test(l)) ? 1 : 0;
  console.log(`probe: BETA ${process.env.TB_BETA}: ${code ? "the sample raised 'No such interface supported'" : "the sample ran without that error"}`);
} catch (e) {
  console.log(`probe: FAILED: ${e.message}`);
} finally {
  await shutdownIdeAsync(ide);
}
process.exit(code);
