// Contract 21: a build registers nothing unless --register is given. Reads, from tblaunch's own trace, the settings it
// hands the compiler (root push 243's answer, "massage out"), on Sample 1 (an exe: nothing to register, so no build
// here can register anything, whatever the answer says). Never builds an ActiveX project.
//
//   node phase2/register-default-check.mjs [--ide <twinBASIC.exe>]      (LR_TBLAUNCH names the tblaunch to check)
//
// Cases:
//   version             --version --json says contract 21 or later
//   both                build --register --no-register: exit 2 with the message, nothing started
//   default             build: exit 0, the answer sets project.dllRegisterAfterBuild false
//   no-register         build --no-register: the same answer as default
//   register            build --register: project.dllRegisterAfterBuild as the compiler handed it over (--out keeps
//                       the answer from being empty)
//   compile             compile: the answer is empty
// Exit 0 when every case passes, 1 when one fails, 2 when the harness fails.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { docsImport } from "../tools/docs-root.mjs";
import { CHECKED_BETAS, TBLAUNCH, installExe, makeCopy, processesUnder, runTblaunch } from "./lib.mjs";

const { removeIdeCopy } = await docsImport("scripts/lib/tb-ide-copy.mjs");

const { values } = parseArgs({ options: { ide: { type: "string" } } });
const ide = installExe(values.ide);
const beta = /twinBASIC_IDE_BETA_(\w+)/i.exec(ide)?.[1] ?? "?";
if (!CHECKED_BETAS.includes(beta) && !values.ide && !process.env.TB_BETA) {
  console.error(`refusing: the install is BETA ${beta}, not a checked one (${CHECKED_BETAS.join(", ")}); pass --ide to run anyway`);
  process.exit(2);
}
console.log(`tblaunch: ${TBLAUNCH}\ntwinBASIC: BETA ${beta} (${ide})`);

const work = path.join(os.tmpdir(), `lr-regdef-${process.pid}`);
mkdirSync(work, { recursive: true });
const copyExe = makeCopy(ide, "lr-p2-regdef");
const root = path.dirname(copyExe);

const sampleSrc = path.join(path.dirname(ide), "projects", readdirSync(path.join(path.dirname(ide), "projects")).find((n) => /^Sample 1\.\s/.test(n)) ?? "");
if (!existsSync(sampleSrc)) {
  console.error(`no Sample 1 under ${path.dirname(ide)}\\projects`);
  process.exit(2);
}

const decode = (b64) => {
  let text = Buffer.from(b64, "base64").toString("utf8");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return JSON.parse(text);
};

/** The settings tblaunch answered push 243 with, from its trace: null for an empty answer, else the parsed JSON. */
function massageOut(traceFile) {
  const lines = readFileSync(traceFile, "utf8").split(/\r?\n/);
  if (lines.some((l) => l.includes("massage out: empty"))) return null;
  const m = lines.map((l) => /massage out: bytes=\d+ utf8-base64=(\S+)/.exec(l)).find(Boolean);
  if (!m) throw new Error(`no "massage out" line in ${traceFile}`);
  return decode(m[1]);
}

/** The settings the compiler handed over in push 243, from the trace. */
function massageIn(traceFile) {
  const m = readFileSync(traceFile, "utf8")
    .split(/\r?\n/)
    .map((l) => /massage in: flags=-?\d+ bytes=\d+ utf8-base64=(\S+)/.exec(l))
    .find(Boolean);
  if (!m) throw new Error(`no "massage in" line with settings in ${traceFile}`);
  return decode(m[1]);
}

let seq = 0;
async function build(verb, extra) {
  const dir = path.join(work, `p${seq++}`);
  cpSync(sampleSrc, dir, { recursive: true });
  const proj = path.join(dir, readdirSync(dir).find((n) => /\.twinproj$/i.test(n)));
  const trace = path.join(work, `trace-${seq}.txt`);
  const args = [verb, proj, "--arch", "win32", "--ide", copyExe, "--trace", trace, ...(verb === "build" ? ["--out", path.join(dir, "out")] : []), ...extra];
  const r = await runTblaunch(args, { tag: `rd${seq}` });
  return { ...r, trace };
}

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? `: ${detail}` : ""}`);
};

try {
  const v = await runTblaunch(["--version", "--json"]);
  const vj = JSON.parse(v.stdout.trim());
  check("version", v.code === 0 && vj.contractVersion >= 21, `contract ${vj.contractVersion}, version ${vj.version}`);

  const both = await runTblaunch(["build", path.join(sampleSrc, "projectName.twinproj"), "--register", "--no-register"]);
  check("both", both.code === 2 && both.stderr.includes("--register and --no-register cannot be given together"), `exit ${both.code}: ${both.stderr.trim()}`);

  const flag = (s) => (s === null ? "empty" : JSON.stringify(s["project.dllRegisterAfterBuild"]));
  const d = await build("build", []);
  const ds = massageOut(d.trace);
  check("default", d.code === 0 && ds !== null && ds["project.dllRegisterAfterBuild"] === false, `exit ${d.code}, dllRegisterAfterBuild ${flag(ds)}`);

  const n = await build("build", ["--no-register"]);
  const ns = massageOut(n.trace);
  check("no-register", n.code === 0 && ns !== null && ns["project.dllRegisterAfterBuild"] === false, `exit ${n.code}, dllRegisterAfterBuild ${flag(ns)}`);

  // --out changes project.buildPath, so the answer is not empty; it must leave dllRegisterAfterBuild as the project has it
  const r = await build("build", ["--register"]);
  const rs = massageOut(r.trace);
  const own = massageIn(r.trace)["project.dllRegisterAfterBuild"];
  check("register", r.code === 0 && rs !== null && rs["project.dllRegisterAfterBuild"] === own, `exit ${r.code}, dllRegisterAfterBuild ${flag(rs)}, as handed over ${JSON.stringify(own)}`);

  const c = await build("compile", []);
  const cs = massageOut(c.trace);
  check("compile", c.code === 0 && cs === null, `exit ${c.code}, answer ${cs === null ? "empty" : "not empty"}`);
} catch (e) {
  console.error(`harness failed: ${e.stack ?? e}`);
  process.exitCode = 2;
} finally {
  const left = await processesUnder(root);
  console.log(left.length ? `LEFT RUNNING under the copy: ${JSON.stringify(left)}` : "nothing left running under the copy");
  if (!left.length) removeIdeCopy(copyExe);
  rmSync(work, { recursive: true, force: true });
}
if (process.exitCode !== 2) {
  const failed = results.filter((x) => !x.ok).length;
  console.log(`${results.length - failed} of ${results.length} passed`);
  process.exitCode = failed ? 1 : 0;
}
