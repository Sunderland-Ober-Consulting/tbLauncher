// Native parity step 1: `--compiler-options <s>` and `--project-id <guid|auto>` (contract version 4).
//
//   LR_PREFIX=lr-r29a node phase3/np1-options-check.mjs [--tblaunch <exe>] [--ide <twinBASIC.exe>] [--arch win32|win64]
//                                                      [--only <regex>] [--no-llvm] [--no-tbrun] [--rounds N] [--out <json>]
//
// Part A needs no LLVM and no cache server (it runs whatever else is on the machine):
//   * the probe (phase3/np1-probe: a [RunAfterBuild] Sub that prints how many times Debug.Assert's condition was
//     evaluated, 1 with the default compiler) with --compiler-options +optimize: 1, and the options reach the compiler
//     (the trace holds the answer to root push 243: both keys set, nothing else of the project changed);
//   * --llvm and --compiler-options together: exit 2, nothing printed on standard output, for build and run;
//   * the licence refusals, on a Community licence (--community, with --no-cache-server so no server is started):
//     run and build with --llvm or an options string that has +llvm as a word (lower case only from contract 33: +LLVM in
//     the options, the settings or an attribute is not refused), refused before the build is
//     asked for; compile is not refused; a string with +llvm only inside a word (+llvm_x) is not LLVM; run is also
//     refused when the project's own settings or a [CompilerOptions("... +llvm ...")] attribute name LLVM, build is not
//     (tbrun's usesLlvm against tbbuild's rule); a settings text or attribute that holds "llvm" without "+llvm" is not;
//   * --project-id: auto gives a new GUID on each run, a GUID is put in capitals and braced, a bad value is exit 2, compile
//     does not take it, and without it the project keeps its id; the id reaches the compiler (the trace);
//   * the concurrent-builds case of the filed defect concurrent-builds-shared-temp: --rounds (default 3) rounds of 3
//     builds at once of copies of that project in one TEMP, with and without --project-id auto. All must be exit 0; the
//     defect fails about one build in 24 with eight at once, so a failure here is reported, not judged.
// Part B needs the Professional or Ultimate licence of this machine and a quiet cache server (a foreign one stops the part,
// exit 2: it is not used and not ended):
//   * a project with +LLVM in its settings or in its Sub's [CompilerOptions] attribute: 1 evaluation (the default compiler),
//     and with +llvm there: 0;
//   * the probe with --llvm, --compiler-options +llvm and "+llvm +optimize": 0 evaluations, +LLVM 1, and --llvm against
//     --compiler-options +llvm: the same result object apart from times, pids and ports;
//   * build with --llvm against build with --compiler-options +llvm: the same exit, log and exe size, and the cache
//     server was needed (state found or started) in both, not in a plain build;
//   * the oracle: tbrun (the docs repo) with --llvm, --compiler-options +llvm and --compiler-options +optimize on the same tree,
//     the same output (--no-tbrun leaves it out).
//
// tblaunch is started only through runTblaunch (private desktop, a job) on a private copy of the install; tbrun starts
// its own IDE on its own private desktop. Processes are ended by pid; the licence key is never read here.
// Exit 0 every check passed, 1 one failed, 2 the harness failed or a foreign cache server stopped part B.

import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, LR, installExe, killPids, makeCopy, processesUnder, runTblaunch, useTblaunch } from "../phase2/lib.mjs";
import { guardCache } from "./2a-lib.mjs";

const { values } = parseArgs({
  options: {
    tblaunch: { type: "string" },
    ide: { type: "string" },
    arch: { type: "string", default: "win32" },
    only: { type: "string" },
    "no-llvm": { type: "boolean", default: false },
    "no-tbrun": { type: "boolean", default: false },
    rounds: { type: "string", default: "3" },
    repro: { type: "string" },
    out: { type: "string" },
    help: { type: "boolean", short: "h", default: false },
  },
});
if (values.help) {
  console.log(
    "usage: node phase3/np1-options-check.mjs [--tblaunch <exe>] [--ide <twinBASIC.exe>] [--arch win32|win64] [--only <regex>] [--no-llvm] [--no-tbrun] [--rounds N] [--out <json>]\nExit codes: 0 every check passed, 1 one failed, 2 the harness failed or a foreign cache server stopped part B",
  );
  process.exit(0);
}
if (values.tblaunch) useTblaunch(path.resolve(values.tblaunch));
const PFX = process.env.LR_PREFIX ?? "lr-np1";
const work = path.join(os.tmpdir(), `${PFX}-np1-check`);
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const probe = path.join(LR, "phase3", "np1-probe");
const ide = makeCopy(installExe(values.ide), `${PFX}-np1-ide`);
const ideRoot = path.dirname(ide);
const only = values.only ? new RegExp(values.only, "i") : null;
const results = [];
let failures = 0;

function check(name, ok, detail = "") {
  if (!ok) failures++;
  results.push({ name, ok, detail });
  console.log(`${ok ? "ok    " : "FAIL  "}${name}${detail ? `  -- ${detail}` : ""}`);
}
const wanted = (name) => !only || only.test(name);

let seq = 0;
/** tblaunch <verb> <tree> with the usual staging arguments; returns { code, stdout, stderr, json, run, trace }. */
async function tl(verb, tree, extra = [], { trace = false, arch = values.arch, env = {} } = {}) {
  const id = seq++;
  const out = path.join(work, `out-${id}`);
  mkdirSync(out, { recursive: true });
  const args = [verb, tree, "--json", "--arch", arch, "--ide", ide];
  if (verb !== "compile") args.push("--out", out, "--no-register");
  let tracePath = null;
  if (trace) {
    tracePath = path.join(work, `trace-${id}.txt`);
    args.push("--trace", tracePath);
  }
  args.push(...extra);
  const r = await runTblaunch(args, { tag: `np1-${id}`, env });
  let json = null;
  try {
    json = JSON.parse(r.stdout);
  } catch {
    /* a refusal prints no JSON */
  }
  const run = json?.runs?.[0] ?? null;
  const traceText = tracePath && existsSync(tracePath) ? readFileSync(tracePath, "latin1") : "";
  return { code: r.code, stdout: r.stdout, stderr: r.stderr, json, run, trace: traceText, out };
}

/** The settings the compiler was answered with at push 243, from a trace: { text, doc } or null when the answer was empty. */
function massage(traceText) {
  const m = /massage out: bytes=\d+ utf8-base64=([A-Za-z0-9+/=]+)/.exec(traceText);
  if (!m) return null;
  const text = Buffer.from(m[1], "base64").toString("utf8").replace(/^\u{FEFF}/u, "");
  return { text, doc: JSON.parse(text) };
}
const probeOut = (r) => (r.run?.run?.output ?? []).join("|");

/** A copy of the probe tree with its Settings edited and, when given, its module text replaced. */
function variant(name, edit, moduleText = null) {
  const dir = path.join(work, `tree-${name}`);
  cpSync(probe, dir, { recursive: true });
  const sp = path.join(dir, "Settings");
  const doc = JSON.parse(readFileSync(sp, "utf8"));
  edit?.(doc);
  writeFileSync(sp, JSON.stringify(doc, null, "\t"), "utf8");
  if (moduleText) writeFileSync(path.join(dir, "Sources", "ProbeMod.twin"), moduleText, "utf8");
  return dir;
}
const probeModule = readFileSync(path.join(probe, "Sources", "ProbeMod.twin"), "utf8");
const withAttribute = (opts) => probeModule.replace("[RunAfterBuild]", `[CompilerOptions("${opts}")]\n    [RunAfterBuild]`);

const stable = (r) => {
  const x = r.run ?? {};
  return JSON.stringify({
    exit: r.code,
    message: x.message ?? null,
    counts: x.counts ?? null,
    rows: x.rows ?? null,
    output: x.run?.output ?? null,
    returned: x.run?.returned ?? null,
    licenceResult: x.licenceResult ?? null,
    // (r30a: the cache server's state is left out: the first run of a sequence starts the server, the next finds it)
    cacheNeeded: ["found", "started"].includes(x.cacheServer?.state),
    built: x.built ? path.basename(x.built) : null,
    notes: x.notes ?? null,
  });
};

// ------------------------------------------------------------------------------------------------ part A

if (wanted("options reach the compiler")) {
  const r = await tl("run", probe, ["--compiler-options", "+optimize"], { trace: true });
  check("run --compiler-options +optimize: exit 0, the default compiler's assert count (1)", r.code === 0 && probeOut(r) === "assert-evaluations=1", `exit ${r.code} ${probeOut(r)} ${r.stderr.trim().slice(0, 200)}`);
  const m = massage(r.trace);
  check("... the answer to push 243 sets compiler.debugOptions and compiler.buildOptions", !!m && m.doc["compiler.debugOptions"] === "+optimize" && m.doc["compiler.buildOptions"] === "+optimize", m ? JSON.stringify([m.doc["compiler.debugOptions"], m.doc["compiler.buildOptions"]]) : "no answer");
  const plain = await tl("run", probe, [], { trace: true });
  const mp = massage(plain.trace);
  check("run with no option: exit 0, assert count 1, and the compiler's settings answered with only --out's changes", plain.code === 0 && probeOut(plain) === "assert-evaluations=1" && mp && !("compiler.debugOptions" in mp.doc && mp.doc["compiler.debugOptions"] === "+optimize"), `exit ${plain.code} ${probeOut(plain)}`);
  const c = await tl("compile", probe, ["--compiler-options", "+optimize"], { trace: true });
  const mc = massage(c.trace);
  check("compile --compiler-options +optimize: exit 0, the options set in the answer to push 243", c.code === 0 && !!mc && mc.doc["compiler.debugOptions"] === "+optimize" && mc.doc["compiler.buildOptions"] === "+optimize", `exit ${c.code} ${c.stderr.trim().slice(0, 200)}`);
  const b = await tl("build", probe, ["--compiler-options", "+optimize"], { trace: true });
  check("build --compiler-options +optimize: exit 0, built, no cache server needed", b.code === 0 && !!b.run?.built && b.run?.cacheServer?.state === "not-needed", `exit ${b.code} cache ${b.run?.cacheServer?.state} ${b.stderr.trim().slice(0, 200)}`);
}

if (wanted("exclusive")) {
  for (const verb of ["build", "run"]) {
    const r = await tl(verb, probe, ["--llvm", "--compiler-options", "+llvm"]);
    check(`${verb} --llvm --compiler-options +llvm: exit 2, the refusal, nothing on standard output`, r.code === 2 && r.stdout === "" && /--llvm and --compiler-options cannot be given together/.test(r.stderr), `exit ${r.code} stdout ${JSON.stringify(r.stdout.slice(0, 80))} stderr ${JSON.stringify(r.stderr.trim().slice(0, 160))}`);
  }
  const c = await tl("compile", probe, ["--llvm"]);
  check("compile --llvm: still an unknown option (exit 2)", c.code === 2 && /unknown option --llvm/.test(c.stderr), c.stderr.trim().slice(0, 120));
}

if (wanted("refusal")) {
  const settingsLlvm = variant("settings-llvm", (d) => {
    d["compiler.debugOptions"] = "+llvm";
  });
  const attrLlvm = variant("attr-llvm", null, withAttribute("+optimize +llvm"));
  const attrNotPlus = variant("attr-notplus", null, withAttribute("-llvm"));
  const settingsUpper = variant("settings-upper", (d) => {
    d["compiler.debugOptions"] = "+LLVM";
  });
  const attrUpper = variant("attr-upper", null, withAttribute("+LLVM"));
  const settingsWord = variant("settings-word", (d) => {
    d["project.description"] = "mentions llvm, and is not an LLVM project";
  });
  const noCache = ["--community", "--no-cache-server"];
  // A Community licence never builds (the compiler: "[BUILD] licence restriction - unable to compile autonomously with this licence."),
  // so "not refused" is: doBuild was sent, and the failure is the compiler's, not this program's refusal.
  const refused = (r, what) => r.code === 2 && /does not compile user code with LLVM/.test(r.run?.message ?? "") && (r.run?.buildAttempted ?? false) === false && what;
  const notRefused = (r) => (r.run?.buildAttempted ?? false) === true && !/does not compile user code with LLVM/.test(r.run?.message ?? "");
  for (const [verb, opts] of [
    ["run", ["--llvm"]],
    ["build", ["--llvm"]],
    ["run", ["--compiler-options", "+llvm"]],
    ["build", ["--compiler-options", "+llvm"]],
    ["run", ["--compiler-options", "+optimize +llvm"]],
    ["build", ["--compiler-options", "+llvm +optimize"]],
  ]) {
    const r = await tl(verb, probe, [...noCache, ...opts]);
    const named = opts[0] === "--llvm" ? "--llvm would build" : "--compiler-options would build";
    check(`${verb} ${opts.join(" ")} on a Community licence: exit 2 before the build is asked for`, !!refused(r, (r.run?.message ?? "").includes(named)), `exit ${r.code} ${(r.run?.message ?? r.stderr).slice(0, 160)}`);
  }
  // contract 33: the compiler reads +llvm in lower case only (part B), so +LLVM is not refused, as an option, in the
  // settings or in an attribute
  for (const verb of ["run", "build"]) {
    const u = await tl(verb, probe, [...noCache, "--compiler-options", "+LLVM"]);
    check(`${verb} --compiler-options +LLVM on a Community licence: not LLVM, not refused (contract 33)`, notRefused(u), `exit ${u.code} ${(u.run?.message ?? "").slice(0, 160)}`);
  }
  const ru = await tl("run", settingsUpper, noCache);
  check("run --community of a project whose settings have +LLVM: not refused (contract 33)", notRefused(ru), `exit ${ru.code} ${(ru.run?.message ?? "").slice(0, 160)}`);
  const rau = await tl("run", attrUpper, noCache);
  check('run --community of a project with [CompilerOptions("+LLVM")]: not refused (contract 33)', notRefused(rau), `exit ${rau.code} ${(rau.run?.message ?? "").slice(0, 160)}`);
  const wordInside = await tl("run", probe, [...noCache, "--compiler-options", "+llvm_x"]);
  check("run --compiler-options +llvm_x (+llvm only inside a word): not LLVM, not refused", notRefused(wordInside), `exit ${wordInside.code} ${(wordInside.run?.message ?? "").slice(0, 160)}`);
  const cmp = await tl("compile", probe, ["--community", "--compiler-options", "+llvm"]);
  check("compile --community --compiler-options +llvm: not refused (nothing is built)", cmp.code === 0, `exit ${cmp.code} ${(cmp.run?.message ?? cmp.stderr).slice(0, 160)}`);
  const rs = await tl("run", settingsLlvm, noCache);
  check("run --community of a project whose settings have +llvm: exit 2 (tbrun's rule)", !!refused(rs, /a project that asks for LLVM/.test(rs.run?.message ?? "")), `exit ${rs.code} ${(rs.run?.message ?? "").slice(0, 160)}`);
  const bs = await tl("build", settingsLlvm, noCache);
  check("build --community of the same project: not refused (tbbuild's rule): doBuild was sent", notRefused(bs), `exit ${bs.code} ${(bs.run?.message ?? "").slice(0, 160)}`);
  const ra = await tl("run", attrLlvm, noCache);
  check('run --community of a project with [CompilerOptions("+optimize +llvm")] on its Sub: exit 2', !!refused(ra, /a project that asks for LLVM/.test(ra.run?.message ?? "")), `exit ${ra.code} ${(ra.run?.message ?? "").slice(0, 160)}`);
  const ba = await tl("build", attrLlvm, noCache);
  check("build --community of the same project: not refused: doBuild was sent", notRefused(ba), `exit ${ba.code} ${(ba.run?.message ?? "").slice(0, 160)}`);
  const rn = await tl("run", attrNotPlus, noCache);
  check('run --community of a project with [CompilerOptions("-llvm")]: not refused: doBuild was sent', notRefused(rn), `exit ${rn.code} ${probeOut(rn)} ${(rn.run?.message ?? "").slice(0, 160)}`);
  const rw = await tl("run", settingsWord, noCache);
  check('run --community of a project whose settings only mention "llvm" in a description: not refused: doBuild was sent', notRefused(rw), `exit ${rw.code} ${probeOut(rw)} ${(rw.run?.message ?? "").slice(0, 160)}`);
}

if (wanted("project-id")) {
  const ids = [];
  for (let k = 0; k < 2; k++) {
    const r = await tl("build", probe, ["--project-id", "auto"], { trace: true });
    const m = massage(r.trace);
    ids.push(m?.doc["project.id"]);
    check(`build --project-id auto (${k + 1}): exit 0, a braced GUID in capitals reaches the compiler`, r.code === 0 && /^\{[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}\}$/.test(m?.doc["project.id"] ?? ""), `exit ${r.code} id ${m?.doc["project.id"]}`);
  }
  check("... the two ids differ, and neither is the project's own", ids[0] !== ids[1] && !ids.includes("{7B247900-0000-4000-9000-7B2479000001}"), JSON.stringify(ids));
  const given = await tl("run", probe, ["--project-id", "{7b247900-0000-4000-9000-7b24790000aa}"], { trace: true });
  const mg = massage(given.trace);
  check("run --project-id {lower-case GUID}: exit 0, put in capitals", given.code === 0 && mg?.doc["project.id"] === "{7B247900-0000-4000-9000-7B24790000AA}", `exit ${given.code} id ${mg?.doc["project.id"]}`);
  const bare = await tl("build", probe, ["--project-id=7b247900-0000-4000-9000-7b24790000bb"], { trace: true });
  const mb = massage(bare.trace);
  check("build --project-id=<GUID without braces>: braced", bare.code === 0 && mb?.doc["project.id"] === "{7B247900-0000-4000-9000-7B24790000BB}", `exit ${bare.code} id ${mb?.doc["project.id"]}`);
  const own = await tl("build", probe, [], { trace: true });
  const mo = massage(own.trace);
  check("build without --project-id: the project's own id is left alone", own.code === 0 && mo?.doc["project.id"] === "{7B247900-0000-4000-9000-7B2479000001}", `exit ${own.code} id ${mo?.doc["project.id"]}`);
  for (const bad of ["not-a-guid", "{7B247900-0000-4000-9000-7B24790000}", "7B247900-0000-4000-9000-7B24790000ZZ"]) {
    const r = await tl("build", probe, ["--project-id", bad]);
    check(`build --project-id ${bad}: exit 2, nothing on standard output`, r.code === 2 && r.stdout === "" && /--project-id is a GUID/.test(r.stderr), `exit ${r.code} ${r.stderr.trim().slice(0, 140)}`);
  }
  const cp = await tl("compile", probe, ["--project-id", "auto"]);
  check("compile --project-id auto: an unknown option (exit 2)", cp.code === 2 && /unknown option --project-id/.test(cp.stderr), cp.stderr.trim().slice(0, 120));
}

if (wanted("concurrent")) {
  // the filed defect's own project, three copies at once in one TEMP, with and without --project-id auto
  // --repro <file.twinproj>: the project itself, for a docs repo that no longer holds the zip (r30a: the reproducer was
  // removed from bugs/filed; its .twinproj is in git history, `git show f982c2f7^:bugs/filed/concurrent-builds-shared-temp/concurrent-builds-shared-temp.twinproj`)
  let proj;
  if (values.repro) {
    proj = path.resolve(values.repro);
  } else {
    const zip = path.join(DOCS, "bugs", "filed", "concurrent-builds-shared-temp", "concurrent-builds-shared-temp.zip");
    const unz = path.join(work, "cbst");
    mkdirSync(unz, { recursive: true });
    // Windows' own tar (bsdtar): the tar of Git Bash reads D: as a host name
    execFileSync(path.join(process.env.SystemRoot ?? "C:\Windows", "System32", "tar.exe"), ["-xf", zip, "-C", unz], { windowsHide: true });
    proj = path.join(unz, readdirSync(unz).find((f) => f.endsWith(".twinproj")));
  }
  const rounds = Math.max(1, Number(values.rounds) || 3);
  const lanes = 3;
  for (const mode of ["no --project-id", "--project-id auto"]) {
    let fail = 0;
    const msgs = [];
    for (let round = 0; round < rounds; round++) {
      const copies = Array.from({ length: lanes }, (_, i) => {
        const d = path.join(work, `cb-${mode.startsWith("no") ? "n" : "a"}-${round}-${i}`);
        mkdirSync(d, { recursive: true });
        const p = path.join(d, path.basename(proj));
        cpSync(proj, p);
        return p;
      });
      const rs = await Promise.all(copies.map((p) => tl("build", p, mode.startsWith("no") ? [] : ["--project-id", "auto"])));
      for (const r of rs) {
        if (r.code !== 0) {
          fail++;
          msgs.push(`exit ${r.code} ${(r.run?.message ?? r.stderr).slice(0, 120)}`);
        }
      }
    }
    check(`${rounds} rounds of ${lanes} builds at once in one TEMP, ${mode}: all exit 0`, fail === 0, fail ? `${fail} of ${rounds * lanes} failed: ${msgs.join(" / ")}` : `${rounds * lanes} of ${rounds * lanes} built`);
  }
}

// ------------------------------------------------------------------------------------------------ part B

async function tbrun(options) {
  return await new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(DOCS, "scripts", "tbrun.mjs"), probe, "--arch", values.arch, ...options], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => {
      out += d;
    });
    p.stderr.on("data", () => {});
    p.on("close", (code) => resolve({ code, lines: out.split(/\r?\n/).filter(Boolean) }));
  });
}

if (!values["no-llvm"] && (wanted("llvm") || wanted("tbrun"))) {
  await guardCache("part B (LLVM)", [ideRoot]);
  const variants = [
    ["--llvm", ["--llvm"]],
    ["--compiler-options +llvm", ["--compiler-options", "+llvm"]],
    ["--compiler-options +LLVM", ["--compiler-options", "+LLVM"]],
    ["--compiler-options '+llvm +optimize'", ["--compiler-options", "+llvm +optimize"]],
  ];
  const runs = {};
  for (const [label, opts] of variants) {
    const r = await tl("run", probe, opts, { trace: true });
    runs[label] = r;
    // r30a: the compiler reads its options string case-sensitively: "+LLVM" is not LLVM to it (1 evaluation, as tbrun
    // gives, compared below); only the licence refusal tests the word without regard to case, as tbrun's usesLlvm does
    const expectEvals = label.includes("+LLVM") ? "assert-evaluations=1" : "assert-evaluations=0";
    check(`run ${label}: exit 0, Debug.Assert's condition evaluated ${expectEvals.slice(-1)} time(s) (${expectEvals.endsWith("0") ? "LLVM in" : "the default compiler in"} the compiler's own run)`, r.code === 0 && probeOut(r) === expectEvals,`exit ${r.code} ${probeOut(r)} cache ${r.run?.cacheServer?.state} ${(r.run?.message ?? r.stderr).slice(0, 160)}`);
  }
  // contract 33 rests on this: +LLVM in the project's settings or in a procedure's attribute is not LLVM to the compiler
  // either, as in the options (1 evaluation, the default compiler); +llvm in the same places is (0)
  for (const [label, dir, expectEvals] of [
    ["settings +LLVM", variant("b-settings-upper", (d) => { d["compiler.debugOptions"] = "+LLVM"; }), "assert-evaluations=1"],
    ['[CompilerOptions("+LLVM")]', variant("b-attr-upper", null, withAttribute("+LLVM")), "assert-evaluations=1"],
    ["settings +llvm", variant("b-settings-lower", (d) => { d["compiler.debugOptions"] = "+llvm"; }), "assert-evaluations=0"],
    ['[CompilerOptions("+llvm")]', variant("b-attr-lower", null, withAttribute("+llvm")), "assert-evaluations=0"],
  ]) {
    const r = await tl("run", dir, []);
    check(`run of a project with ${label}: exit 0, Debug.Assert's condition evaluated ${expectEvals.slice(-1)} time(s)`, r.code === 0 && probeOut(r) === expectEvals, `exit ${r.code} ${probeOut(r)} ${(r.run?.message ?? r.stderr).slice(0, 160)}`);
  }
  const a = stable(runs["--llvm"]);
  const b = stable(runs["--compiler-options +llvm"]);
  check("run --llvm and run --compiler-options +llvm: the same result", a === b, a === b ? "" : `${a}\n    ${b}`);
  const ma = massage(runs["--llvm"].trace);
  const mb = massage(runs["--compiler-options +llvm"].trace);
  check("... and the same answer to push 243", !!ma && !!mb && ma.text.replace(/"project.buildPath":[^\n]*/, "") === mb.text.replace(/"project.buildPath":[^\n]*/, ""));
  const w64 = await tl("run", probe, ["--compiler-options", "+llvm"], { arch: "win64" });
  check("run --arch win64 --compiler-options +llvm: exit 0, 0 evaluations", w64.code === 0 && probeOut(w64) === "assert-evaluations=0", `exit ${w64.code} ${probeOut(w64)} ${(w64.run?.message ?? w64.stderr).slice(0, 160)}`);
  const pa = await tl("build", probe, ["--llvm"]);
  const pb = await tl("build", probe, ["--compiler-options", "+llvm"]);
  const pn = await tl("build", probe, []);
  const size = (r) => (r.run?.built && existsSync(r.run.built) ? statSync(r.run.built).size : -1);
  check("build --llvm and build --compiler-options +llvm: both exit 0, the same exe size, the cache server needed in both", pa.code === 0 && pb.code === 0 && size(pa) > 0 && size(pa) === size(pb) && ["found", "started"].includes(pa.run?.cacheServer?.state) && ["found", "started"].includes(pb.run?.cacheServer?.state), `exit ${pa.code}/${pb.code} sizes ${size(pa)}/${size(pb)} cache ${pa.run?.cacheServer?.state}/${pb.run?.cacheServer?.state}`);
  // r30a: the probe is so small that the plain and the LLVM exe have the same size (20992), so the size cannot show that the option did
  // something; the answer to push 243 (checked above) and the cache server being needed do
  check("... and a plain build needed no server (its exe is the same size here: the probe is tiny)", pn.code === 0 && size(pn) > 0 && pn.run?.cacheServer?.state === "not-needed", `plain ${size(pn)} cache ${pn.run?.cacheServer?.state}`);
  if (!values["no-tbrun"]) {
    for (const [label, o, opts] of [
      ["--llvm", ["--llvm"], ["--llvm"]],
      ["--compiler-options +llvm", ["--compiler-options", "+llvm"], ["--compiler-options", "+llvm"]],
      ["--compiler-options +optimize", ["--compiler-options", "+optimize"], ["--compiler-options", "+optimize"]],
      ["--compiler-options +LLVM", ["--compiler-options", "+LLVM"], ["--compiler-options", "+LLVM"]],
    ]) {
      const t = await tbrun(o);
      const mine = await tl("run", probe, opts);
      check(`tbrun ${label}: the same exit and output as tblaunch run`, t.code === mine.code && t.lines.join("|") === probeOut(mine), `tbrun ${t.code} ${t.lines.join("|")}; tblaunch ${mine.code} ${probeOut(mine)}`);
    }
  }
}

// ------------------------------------------------------------------------------------------------ end

const left = await processesUnder(ideRoot);
check("nothing left running from the install copy", left.length === 0, left.map((p) => `${p.pid} ${p.name}`).join(", "));
if (left.length) await killPids(left.map((p) => p.pid));
rmSync(work, { recursive: true, force: true });
rmSync(ideRoot, { recursive: true, force: true });
if (values.out) writeFileSync(path.resolve(values.out), JSON.stringify({ failures, results }, null, 1));
console.log(`np1-options-check: ${results.length} check(s), ${failures} failed`);
process.exit(failures ? 1 : 0);
