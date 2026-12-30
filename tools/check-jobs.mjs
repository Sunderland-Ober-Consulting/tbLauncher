// Checks every job file under jobs/ with `python -m drover check`, which starts nothing: the step after the Lanes pin moves
// (RESUME.md, "Warden and Drover"). A parameter a job leaves null gets a stand-in value from NEEDED, so that its file can be
// expanded; a null one not listed there fails the check, so that a new one is noticed.
//
//   node tools/check-jobs.mjs [--out <file>]
//
// Exit 0 when every file passes, 1 otherwise. Each file's output goes to --out (default: the temp folder) as it ends.
import { spawnSync } from "node:child_process";
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DOCS } from "./docs-root.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const JOBS = path.join(ROOT, "jobs");
const PYTHON = path.join(ROOT, "modules", "PicoLanes", "python");

// stand-ins for the parameters a job needs given; only expansion depends on them
const NEEDED = {
  beta: "1067",
  docs: DOCS,
  stage: path.join(os.tmpdir(), "check-jobs-stage"),
  out: "run0",
  scenario: "scenarios/none.mjs",
  src: ".",
};

const at = process.argv.indexOf("--out");
const out = at > 0 ? process.argv[at + 1] : path.join(os.tmpdir(), `check-jobs-${process.pid}.log`);
writeFileSync(out, "");

let failed = 0;
const files = readdirSync(JOBS).filter((f) => f.endsWith(".job.json")).sort();
for (const f of files) {
  const job = JSON.parse(readFileSync(path.join(JOBS, f), "utf8"));
  const params = Object.entries(job.params ?? {}).filter(([, v]) => v === null).map(([k]) => k);
  const missing = params.filter((k) => !(k in NEEDED));
  const args = ["-m", "drover", "check", ...params.filter((k) => k in NEEDED).flatMap((k) => ["--param", `${k}=${NEEDED[k]}`]), path.join(JOBS, f)];
  const r = spawnSync("python", args, { cwd: PYTHON, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  const ok = r.status === 0 && missing.length === 0;
  if (!ok) failed++;
  const why = missing.length ? ` (no stand-in for ${missing.join(", ")})` : r.status === 0 ? "" : ` (exit ${r.status})`;
  console.log(`${ok ? "ok  " : "FAIL"} ${f}${why}`);
  appendFileSync(out, `=== ${f}: exit ${r.status}${why}\n${r.stdout}${r.stderr}\n`);
}
console.log(`${files.length - failed} of ${files.length} job files pass; output in ${out}`);
process.exit(failed ? 1 : 0);
