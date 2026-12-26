// Runs cdp.js in a tblaunch (plan/CONTRACT-47-draft.md (removed; in git)'s evidence), on a private desktop, on a copy of projects/diag-load.
// jobs/control-cdp.job.json runs it.
//   node cdp.mjs <tblaunch.exe> <folder>
// Exit code: the script's, the number of answers that were no.
import { copyFileSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsImport } from "../../tools/docs-root.mjs";

const { launchOnDesktop } = await docsImport("scripts/lib/tb-ide.mjs");
const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const [exe, folder] = process.argv.slice(2);
const ide = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!ide) throw new Error(`no install of BETA ${process.env.TB_BETA}`);
const src = path.join(HERE, "..", "..", "projects", "diag-load");
const packed = readdirSync(src).find((f) => f.endsWith(".twinproj"));
for (const d of ["appdata", "out"]) mkdirSync(path.join(folder, d), { recursive: true });
const project = path.join(folder, packed);
copyFileSync(path.join(src, packed), project);
const stdout = path.join(folder, "log.txt");
const stderr = path.join(folder, "err.txt");
// no --answer-dialogs: the page's boxes are the script's to answer
const args = ["ide", project, "--ide", ide.exe, "--settings", "tbide-test", "--no-save", "--default-settings"];
args.push("--udf", path.join(folder, "udf"), "--exit-after", "60", "--script", path.join(HERE, "cdp.js"), "--out", path.join(folder, "out"));
const r = await launchOnDesktop({
  exe: path.resolve(exe),
  args,
  tag: "control-cdp",
  env: { ...process.env, APPDATA: path.join(folder, "appdata") },
  stdout,
  stderr,
});
const code = await r.exited;
const log = readFileSync(stdout, "utf8");
console.log(log.split(/\r?\n/).filter((l) => /script|tblaunch ide|failed|exit/.test(l)).join("\n"));
console.log(readFileSync(stderr, "utf8"));
console.log(`exit ${code}`);
process.exit(code ?? 1);
