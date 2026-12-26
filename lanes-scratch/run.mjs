// A scratch runner: the docs repo's lane runner over a suite folder beside this
// file (CC_SUITE, default "typing"), so the repo's test/ide/lanes.mjs never lists
// a lane still being worked on. A suite folder holds its own lanes.mjs and the
// lane files, whose imports of the repo's modules are absolute file URLs.
//
//   CC_SUITE=typing CC_LINES="Print tot|Call Tou" node run.mjs [--port 9700] [--ide <exe>] [--show]
//
// The lanes' work folders go under %TEMP%\tbide-scratch; remove the empty folder
// afterwards. Keep port 9700: other sessions use the defaults (9660, 9560, 9440).
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { requireDocs } from "../tools/docs-root.mjs";

const REPO = requireDocs();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { runLanes } = await import(pathToFileURL(`${REPO}/scripts/lib/lane-runner.mjs`).href);

await runLanes({
  tool: "scratch-lanes",
  suite: path.join(HERE, process.env.CC_SUITE ?? "typing"),
  workDir: "tbide-scratch",
  defaultPort: 9700,
  usage: "usage: node run.mjs [--only REGEX] [--port N] [--ide <exe>] [--show|--hide]",
  subject: "IDE",
});
