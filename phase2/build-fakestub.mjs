// Builds phase2/fakestub, the stand-in for the stub that handshake-check.mjs puts over a compiler, into
// <out>/fakestub.exe (out/fakestub/ by default). It is built as build.mjs builds a target: the tree is staged and
// packed with the docs repo's stageProject, and built with `tblaunch build <packed project> --arch win32 --out <staging
// folder> --no-register --no-cache-server --json`, on a private desktop and a private copy of the install
// (phase2/lib.mjs). Until 2026-12-26 it was built with the docs repo's tbbuild, which runs only with the owner's yes;
// tblaunch's own build lets landing build it each run. The packed project is kept beside it as fakestub.twinproj, for
// opening in the IDE, as build.mjs keeps its own.
//
//   node phase2/build-fakestub.mjs [--tblaunch <exe>] [--out <dir>] [--ide <twinBASIC.exe>]
//
// --tblaunch: the tblaunch that builds (default: LR_TBLAUNCH, else out/launcher/tblaunch.exe). Exit 0 built, 1 the
// build failed, 2 a refused command line.
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { docsImport } from "../tools/docs-root.mjs";
import { LR, installExe, makeCopy, runTblaunch, useTblaunch } from "./lib.mjs";

const { stageProject } = await docsImport("scripts/lib/tb-project.mjs");
const { removeIdeCopy } = await docsImport("scripts/lib/tb-ide-copy.mjs");

let values;
try {
  ({ values } = parseArgs({ options: { tblaunch: { type: "string" }, out: { type: "string" }, ide: { type: "string" } } }));
} catch (e) {
  console.error(`build-fakestub: ${e.message}`);
  process.exit(2);
}
if (values.tblaunch) useTblaunch(values.tblaunch);
const ide = installExe(values.ide);
const out = path.resolve(values.out ?? path.join(LR, "out", "fakestub"));
const work = mkdtempSync(path.join(tmpdir(), "lr-fakestub-"));
const project = path.join(work, "fakestub.twinproj");
stageProject({
  src: path.join(LR, "phase2", "fakestub"),
  stage: path.join(work, "fakestub"),
  project,
  settings: { "project.depAware": true },
});
mkdirSync(out, { recursive: true });
try {
  copyFileSync(project, path.join(out, "fakestub.twinproj"));
} catch (e) {
  console.log(`fakestub.twinproj: not replaced (${e.code ?? e.message})`);
}
const built = path.join(work, "built");
mkdirSync(built, { recursive: true });
const copyExe = makeCopy(ide, "lr-p2-fakestub");
let r;
try {
  // --no-cache-server: the stand-in uses no LLVM, so no cache server is wanted from the copy
  r = await runTblaunch(["build", project, "--arch", "win32", "--out", built, "--no-register", "--no-cache-server", "--json", "--ide", copyExe], { tag: "fakestub" });
} finally {
  removeIdeCopy(copyExe);
}
let report = null;
try {
  report = JSON.parse(r.stdout);
} catch {
  /* reported below */
}
const exe = report?.built ?? report?.runs?.[0]?.built ?? null;
if (r.code !== 0 || !exe) {
  const rows = (report?.runs ?? []).flatMap((x) => x.rows ?? []);
  console.error(`tblaunch build exit ${r.code}\n${rows.length ? rows.slice(0, 20).join("\n") : r.stdout.trim().slice(0, 1500)}\n${r.stderr.trim().slice(0, 1500)}`);
  rmSync(work, { recursive: true, force: true });
  process.exit(1);
}
copyFileSync(exe, path.join(out, "fakestub.exe"));
rmSync(work, { recursive: true, force: true });
console.log(`built ${path.join(out, "fakestub.exe")}`);
