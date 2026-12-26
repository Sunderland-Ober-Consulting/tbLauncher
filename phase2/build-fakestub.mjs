// Builds phase2/fakestub into out/fakestub/fakestub.exe, the way build.mjs builds a target: the tree is
// staged, packed with the docs repo's packTree, and built with tbbuild --build. The packed project is
// kept beside it as out/fakestub/fakestub.twinproj, for opening in the IDE, as build.mjs keeps its own.
//
//   node phase2/build-fakestub.mjs [--port N] [--ide <twinBASIC.exe>]   (no --port: tbbuild leases from the broker)
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { docsImport } from "../tools/docs-root.mjs";
import { DOCS, LR, installExe } from "./lib.mjs";

const { stageProject } = await docsImport("scripts/lib/tb-project.mjs");

const { values } = parseArgs({ options: { port: { type: "string" }, ide: { type: "string" } } });
const ide = installExe(values.ide);
const work = mkdtempSync(path.join(tmpdir(), "tblaunch-build-"));
const project = path.join(work, "fakestub.twinproj");
stageProject({
  src: path.join(LR, "phase2", "fakestub"),
  stage: path.join(work, "fakestub"),
  project,
  settings: { "project.depAware": true },
});
const out = path.join(LR, "out", "fakestub");
mkdirSync(out, { recursive: true });
try {
  copyFileSync(project, path.join(out, "fakestub.twinproj"));
} catch (e) {
  console.log(`fakestub.twinproj: not replaced (${e.code ?? e.message})`);
}
const r = await new Promise((resolve) => {
  const p = spawn(process.execPath, [path.join(DOCS, "scripts", "tbbuild.mjs"), project, "--build", "--json", ...(values.port ? ["--port", values.port] : []), "--arch", "win32", "--ide", ide], { cwd: DOCS, windowsHide: true });
  let stdout = "";
  let stderr = "";
  p.stdout.on("data", (d) => {
    stdout += d;
  });
  p.stderr.on("data", (d) => {
    stderr += d;
  });
  p.on("close", (code) => resolve({ code, stdout, stderr }));
});
rmSync(work, { recursive: true, force: true });
let report = null;
try {
  report = JSON.parse(r.stdout);
} catch {
  /* reported below */
}
if (r.code !== 0 || !report?.built) {
  console.error(`tbbuild exit ${r.code}\n${report?.diagnostics?.join("\n") ?? r.stdout.trim()}\n${r.stderr.trim()}`);
  process.exit(1);
}
copyFileSync(report.built, path.join(out, "fakestub.exe"));
console.log(`built ${path.join(out, "fakestub.exe")}`);
