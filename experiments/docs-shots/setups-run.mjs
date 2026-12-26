// The docs repo's shoot_docs.mjs on tblaunch, judged against the docs files (plan/PLAN-retire-s5-setups.md): the pictures
// of the setups named, taken into a stage, and every picture's verdict read. A unit of jobs/webview-ide.job.json's
// `pictures` set; it replaces the setups once ported into experiments/webview-ide/s5/.
//
//   TB_BETA=<n> node experiments/docs-shots/setups-run.mjs <stage> --setups <a,b,...> (--copy <exe> | --pipe <exe> | --shipped)
//
//   --copy <exe>   over the port: a copy of the install of BETA <n> whose twinBASIC.exe is <exe> (tblaunch's windowed
//                  build), the whole install copied into the temp folder and removed after
//   --pipe <exe>   through the control channel: shoot_docs --pipe-launcher <exe>, its client our tools/tb-control.mjs,
//                  or the module --client names (experiments/control-pipe/timed-client.mjs times each start)
//   --shipped      the install of BETA <n> as it ships (jobs/limits.job.json's load beside its compiles)
//
// The stage is emptied first. shoot_docs runs as a plain process: the job holds tbdocs-office-host and
// tb-addin-settings for it. Exit 0 when shoot_docs exited 0 and every picture's verdict, dark and light, PNG and SVG,
// is unchanged, noise, dark or restored; 1 when a picture failed or differs; 2 when the run could not be made.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { DOCS, requireDocs } from "../../tools/docs-root.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
requireDocs();
const lib = (name) => pathToFileURL(path.join(DOCS, "scripts", "lib", name)).href;
const { listIdes } = await import(lib("tb-install.mjs"));
const { removeTree } = await import(lib("tb-ide-copy.mjs"));
const { readVerdicts } = await import(lib("shot-stage.mjs"));

const PASS = new Set(["unchanged", "noise", "dark", "restored"]);

function die(code, text) {
  console.error(`setups-run: ${text}`);
  process.exit(code);
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    setups: { type: "string" },
    copy: { type: "string" },
    pipe: { type: "string" },
    shipped: { type: "boolean" },
    client: { type: "string" },
  },
});
const ways = [values.copy, values.pipe, values.shipped].filter(Boolean).length;
if (positionals.length !== 1 || !values.setups || ways !== 1)
  die(2, "usage: setups-run.mjs <stage> --setups <a,b,...> (--copy <exe> | --pipe <exe> | --shipped)");
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install && !values.pipe) die(2, `no install of BETA ${process.env.TB_BETA} on the Desktop`);
const stage = path.resolve(positionals[0]);
const setups = values.setups.split(",").filter(Boolean);

// the pictures of the setups named, as shoot_docs lists them
const listed = spawnSync(process.execPath, ["scripts/shoot_docs.mjs", "--list"], {
  cwd: DOCS,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "inherit"],
  maxBuffer: 64 << 20,
});
if (listed.status !== 0) die(2, `shoot_docs --list exited ${listed.status}`);
const all = JSON.parse(listed.stdout);
const unknown = setups.filter((s) => !all.some((p) => p.setup === s));
if (unknown.length) die(2, `no such setup in shoot_docs: ${unknown.join(", ")}`);
const pictures = all.filter((p) => setups.includes(p.setup));
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const only = `^(?:${pictures.map((p) => escape(p.out)).join("|")})$`;
console.log(`setups-run: ${pictures.length} pictures of ${setups.length} setups (${setups.join(", ")})`);

rmSync(stage, { recursive: true, force: true });
mkdirSync(path.dirname(stage), { recursive: true });

const args = ["scripts/shoot_docs.mjs", "--only", only, "--stage", stage];
const env = { ...process.env };
let copy = null;
if (values.shipped) {
  console.log(`setups-run: the shipped IDE, ${install.exe}`);
  args.push("--ide", install.exe);
} else if (values.copy) {
  // the whole install, as jobs/docs-lanes.job.json copies it: makeIdeCopy leaves out the samples' `projects` folder,
  // which shoot_docs opens projects from
  const root = path.join(tmpdir(), `setups-run-${process.pid}`, path.basename(path.dirname(install.exe)));
  cpSync(path.dirname(install.exe), root, { recursive: true });
  copy = path.join(root, "twinBASIC.exe");
  copyFileSync(path.resolve(values.copy), copy);
  console.log(`setups-run: over the port, ${values.copy} as the twinBASIC.exe of ${path.dirname(copy)}`);
  args.push("--ide", copy);
} else {
  if (!existsSync(values.pipe)) die(2, `no launcher at ${values.pipe}`);
  env.TB_PIPE_CLIENT = values.client ? path.resolve(values.client) : path.resolve(here, "../../tools/tb-control.mjs");
  if (!existsSync(env.TB_PIPE_CLIENT)) die(2, `no client module at ${env.TB_PIPE_CLIENT}`);
  console.log(`setups-run: through the pipe, ${values.pipe}`);
  args.push("--pipe-launcher", path.resolve(values.pipe));
}

let code;
try {
  code = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: DOCS, env, stdio: ["ignore", "inherit", "inherit"] });
    child.on("error", reject);
    child.on("exit", (c, signal) => resolve(c ?? (signal ? 2 : 0)));
  });
} finally {
  if (copy) removeTree(path.dirname(path.dirname(copy)));
}
if (code >= 2) die(2, `shoot_docs exited ${code}`);

// every picture's verdict: the dark one always, the light one for a picture taken in both themes
const verdicts = new Map(readVerdicts(stage).map((v) => [v.out, v]));
const bad = [];
for (const p of pictures) {
  const outs = p.once || p.window ? [p.out] : [p.out, p.out.replace(/\.png$/, ".light.png")];
  for (const out of outs) {
    const v = verdicts.get(out);
    if (!v) bad.push(`${out}: no verdict`);
    else if (!v.png || !PASS.has(v.png.state)) bad.push(`${out}: PNG ${v.png?.state ?? "none"}`);
    else if (v.svg && !PASS.has(v.svg.state)) bad.push(`${out}: SVG ${v.svg.state}`);
  }
}
for (const line of bad) console.log(`setups-run: ${line}`);
const pass = code === 0 && bad.length === 0;
console.log(
  `setups-run: ${pass ? "PASS" : "FAIL"}: shoot_docs exited ${code}; ${bad.length} of ${verdicts.size} verdicts differ`,
);
process.exit(pass ? 0 : 1);
