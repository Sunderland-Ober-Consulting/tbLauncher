// Checks tblaunch's usage text as an exe prints it (src/launcher/Resources/HELP/usage.md, laid out by UsageText.twin).
//
//   node tools/usage-check.mjs <tblaunch.exe>
//
// For `--help` and for `help <name>` of every section the resource has: exit 0, nothing on standard error, the
// first line naming tblaunch's version and contract, the second a "usage: tblaunch" line, no line longer than 90
// characters, and nothing of the source's markup left ({version}, {contract}, a fence, a "## " heading). For each verb
// that reads --help itself, `<verb> --help` must print what `help <verb>` prints. `help <unknown>` and an unknown
// verb are exit 2 with a pointer to --help on standard error and nothing on standard output. Prints one line per
// command and a summary. Every command it runs prints and exits: none starts a compiler, a window or the IDE.
//
// Exit codes: 0 every check passed, 1 a check failed, 2 a mistake in the command line.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WIDTH = 90;
// the verbs that take --help as an argument of theirs, so that only `help <verb>` prints their section
const NO_OWN_HELP = new Set(["echo", "versiontest"]);

const exe = process.argv[2];
if (!exe || process.argv.length > 3 || exe.startsWith("-")) {
  console.error("usage: node tools/usage-check.mjs <tblaunch.exe>\nExit codes: 0 every check passed, 1 a check failed, 2 a mistake in the command line");
  process.exit(2);
}
const here = path.dirname(fileURLToPath(import.meta.url));
const source = readFileSync(path.join(here, "..", "src", "launcher", "Resources", "HELP", "usage.md"), "utf8");
const sections = [...source.matchAll(/^## (.+?)\r?$/gm)].map((m) => m[1]);

let failed = 0;
const run = (args) => {
  const r = spawnSync(exe, args, { encoding: "utf8", timeout: 10000 });
  return { code: r.status, out: r.stdout ?? "", err: r.stderr ?? "" };
};
const report = (label, problems) => {
  if (problems.length) failed++;
  console.log(`${problems.length ? "FAIL" : "ok  "} ${label}${problems.length ? ": " + problems.join("; ") : ""}`);
};
const helpProblems = (r) => {
  const p = [];
  if (r.code !== 0) p.push(`exit ${r.code}`);
  if (r.err) p.push(`stderr: ${r.err.trim().slice(0, 80)}`);
  const lines = r.out.replace(/\r?\n$/, "").split(/\r?\n/);
  if (!/^tblaunch \d+\.\d+ \(contract \d+\): /.test(lines[0] ?? "")) p.push(`first line: ${lines[0]}`);
  if (!/^usage: tblaunch /.test(lines[1] ?? "")) p.push(`second line: ${lines[1]}`);
  const long = lines.map((l, i) => [i + 1, l.length]).filter(([, n]) => n > WIDTH);
  if (long.length) p.push(`${long.length} line(s) over ${WIDTH}: ${long.slice(0, 5).map(([i, n]) => `line ${i} (${n})`).join(", ")}`);
  for (const mark of ["{version}", "{contract}", "```", "\n## "]) if (r.out.includes(mark)) p.push(`markup left: ${JSON.stringify(mark)}`);
  return p;
};

if (!sections.includes("tblaunch")) report("usage.md has a tblaunch section", ["no"]);
report("--help", helpProblems(run(["--help"])));
for (const name of sections.filter((s) => s !== "tblaunch")) {
  const viaHelp = run(["help", name]);
  report(`help ${name}`, helpProblems(viaHelp));
  if (NO_OWN_HELP.has(name)) continue;
  const own = run([name, "--help"]);
  const p = helpProblems(own);
  if (own.out !== viaHelp.out) p.push("differs from help " + name);
  report(`${name} --help`, p);
}
for (const [args, re] of [[["help", "bogus"], /no help for bogus; tblaunch --help lists the verbs/], [["bogus"], /unknown command bogus\r?\ntblaunch --help lists the verbs/]]) {
  const r = run(args);
  const p = [];
  if (r.code !== 2) p.push(`exit ${r.code}`);
  if (r.out) p.push("something on standard output");
  if (!re.test(r.err)) p.push(`stderr: ${r.err.trim().slice(0, 120)}`);
  report(args.join(" "), p);
}
console.log(failed ? `usage-check: ${failed} failed` : `usage-check: every check passed (${sections.length} sections)`);
process.exitCode = failed ? 1 : 0;
