// A first look at tblaunch: help, echo, settings and one spawn, each through launchOnDesktop, on a private
// copy of the install. Prints what each does; checks nothing is left running from the copy.
//
//   node phase2/smoke.mjs [project] [--ide <twinBASIC.exe>]
import path from "node:path";
import { parseArgs } from "node:util";
import { docsImport } from "../tools/docs-root.mjs";
import { LR, installExe, makeCopy, processesUnder, runTblaunch } from "./lib.mjs";

const { removeIdeCopy } = await docsImport("scripts/lib/tb-ide-copy.mjs");

const { values, positionals } = parseArgs({ allowPositionals: true, options: { ide: { type: "string" } } });
const project = positionals[0] ?? path.join(LR, "projects", "diag-load", "diag-load.twinproj");
const copyExe = makeCopy(installExe(values.ide));
const root = path.dirname(copyExe);
console.log(`copy: ${root}`);

function show(label, r) {
  console.log(`--- ${label}: exit ${r.code}`);
  if (r.stdout.trim()) console.log(r.stdout.trimEnd().split("\n").slice(0, 6).join("\n"));
  if (r.stderr.trim()) console.log(`stderr: ${r.stderr.trimEnd()}`);
  if (r.dialogs.length) console.log(`DIALOGS: ${JSON.stringify(r.dialogs)}`);
}

try {
  show("--help", await runTblaunch(["--help"]));
  show("echo", await runTblaunch(["echo", "a b", "ü€", "--exit", "7"]));
  const s = await runTblaunch(["read-settings", project]);
  console.log(`--- settings: exit ${s.code}, ${s.stdout.length} chars: ${s.stdout.slice(0, 160).replace(/\n/g, "\\n")}`);
  show("spawn", await runTblaunch(["spawn", project, "--ide", copyExe]));
  show("spawn win64", await runTblaunch(["spawn", project, "--arch", "win64", "--ide", copyExe]));
  show("spawn, no project", await runTblaunch(["spawn", "--ide", copyExe]));
  show("spawn, missing file", await runTblaunch(["spawn", path.join(LR, "nope.twinproj"), "--ide", copyExe]));
  show("spawn, bad arch", await runTblaunch(["spawn", project, "--arch", "arm", "--ide", copyExe]));
  show("spawn, unknown option", await runTblaunch(["spawn", project, "--wat"]));
} finally {
  const left = await processesUnder(root);
  console.log(left.length ? `LEFT RUNNING under the copy: ${JSON.stringify(left)}` : "nothing left running under the copy");
  if (!left.length) removeIdeCopy(copyExe);
}
