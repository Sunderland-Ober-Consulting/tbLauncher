// Phase 6's criterion (plan/PLAN-phase6-channel.md, step 3): the docs repo's lanes on `tblaunch ide --control`, with no
// remote debugging port. jobs/control-lanes.job.json runs it.
//
//   TB_BETA=<n> [LR_DOCS=<docs tree>] node experiments/docs-lanes/control-lanes.mjs <tblaunch.exe> <ide|addin> <only> [<folder>]
//
// Runs the docs repo's scripts/<suite>_test.mjs with control-hook.mjs preloaded, which gives its lanes a tblaunch on the
// control channel. The tests and the lane class are the docs repo's files, unchanged. Passes when the runner passed and
// each lane that matched opened at least one IDE over the channel.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DOCS, docsImport } from "../../tools/docs-root.mjs";

const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const here = path.dirname(fileURLToPath(import.meta.url));
// LR_DOCS: another docs tree (a worktree of the docs repo) whose lanes run; by default the one tools/docs-root.mjs names.
const docs = process.env.LR_DOCS || DOCS;
const [exe, suite, only, folder = process.env.TEMP] = process.argv.slice(2);
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!only || !install || !["ide", "addin"].includes(suite)) {
  console.error("usage: TB_BETA=<n> node control-lanes.mjs <tblaunch.exe> <ide|addin> <only> [<folder>]");
  process.exit(2);
}
const all = (await import(pathToFileURL(path.join(docs, "test", suite, "lanes.mjs")).href)).default;
const names = all.map((l) => l.name ?? path.basename(l.file).replace(/\.test\.mjs$/, "")).filter((n) => new RegExp(only).test(n));
if (!names.length) {
  console.error(`no lane of ${suite} matches ${only}`);
  process.exit(2);
}
mkdirSync(folder, { recursive: true });
const proof = path.join(folder, "connections.jsonl");
rmSync(proof, { force: true });
const env = {
  ...process.env,
  LR_TBLAUNCH: path.resolve(exe),
  LR_CONTROL_PROOF: proof,
  NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=${pathToFileURL(path.join(here, "control-hook.mjs")).href}`.trim(),
};
const args = [`scripts/${suite}_test.mjs`, "--only", `^(${names.join("|")})$`, "--jobs", "1", "--ide", install.exe];
const code = await new Promise((r) => spawn(process.execPath, args, { cwd: docs, env, stdio: ["ignore", "inherit", "inherit"], windowsHide: true }).on("close", r));
const seen = existsSync(proof) ? readFileSync(proof, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
for (const s of seen) console.log(`over the channel: lane ${s.lane}, tblaunch ${s.hello.version} pid ${s.hello.pid}`);
const without = names.filter((n) => !seen.some((s) => s.lane === n));
console.log(`the runner's exit ${code}; ${names.length} lane(s), ${seen.length} connection(s)${without.length ? `; not over the channel: ${without.join(", ")}` : ""}`);
process.exit(code === 0 && !without.length ? 0 : 1);
