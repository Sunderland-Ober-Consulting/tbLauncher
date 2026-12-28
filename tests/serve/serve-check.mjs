// The checks of `tblaunch serve` (CONTRACT.md 2.10), through the Node client tools/tb-control.mjs. jobs/serve.job.json runs them.
//
//   node serve-check.mjs <group> --exe <the tblaunch to check> --truth <tblaunch.exe> --arch win32|win64
//       [--count <n>] [--only <regex>] [--part <i>/<n>]
//
// The groups:
//   ops      each operation and event once, each error's code, what a request may hold
//   ends     close, quit, the end of the input and a killed tool, idle and in the middle of an open, a build and a run; the
//            exit codes; no process left (--only: close, quit, input or rest)
//   edits    edits of each kind, against `compile` of --truth for the same texts on disk
//   runs     builds and runs one after another: text never saved, module variables, errors, procedures still running, limits
//   big      edits of tblaunch's own sources, and a close in the middle of their build
//   corpus   the install's sample projects and the docs repo's bugs/, opened one after another in one program, against
//            `compile` of --truth (--only: the ones whose name matches; --part: every <n>th of them, from the <i>th)
//   broken   a compiler that crashes, spins, freezes or is killed, then an open that works
//   llvm     LLVM builds, asked for by a member of open and by an attribute an edit adds
//   refused  --count rounds of code that LLVM refuses and code that is right: a compiler kept after a refusal wrote native
//            exceptions in about half of them, so serve ends it (--only: run, build or edit, what is done with the refused code); the trace is kept in out/serve-refused/
//   long     --count edits, with a build and a run every 50, and the compiler's memory
//   links    a project file with a linked file (BETA 1064): the text on disk is what runs, an edit of it is not written, and
//            what a change on disk and a missing file do
//
// The check starts itself again on a private desktop (--inner), and there starts serve as a tool does: a child with pipes.
// A check that fails says FAIL and the run goes on; exit 1 when one did. A line that begins with "fact" is a measurement.
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { DOCS, LR, installExe, killPids, laneFolders, makeLanes, median, processesUnder } from "../../phase2/lib.mjs";
import { docsImport } from "../../tools/docs-root.mjs";
import { startServe } from "../../tools/tb-control.mjs";
import { applyIncludes, readIncludes } from "../../tools/tblaunch-json.mjs";

const { importProject } = await docsImport("scripts/impexp.mjs");
const { unpackProject } = await docsImport("scripts/lib/tb-project.mjs");
const { launchOnDesktop } = await docsImport("scripts/lib/tb-ide.mjs");

const SELF = fileURLToPath(import.meta.url);
const GROUPS = ["ops", "ends", "edits", "runs", "big", "corpus", "broken", "llvm", "refused", "long", "links"];
const [group, ...argv] = process.argv.slice(2);
const { values: opt } = parseArgs({
  args: argv,
  options: {
    exe: { type: "string" },
    truth: { type: "string" },
    arch: { type: "string", default: "win32" },
    count: { type: "string", default: "2000" },
    only: { type: "string" },
    part: { type: "string" },
    inner: { type: "boolean", default: false },
    hold: { type: "string" }, // ends: a tool to be killed, which opens this project and stays
    ide: { type: "string" },
  },
});
if (!GROUPS.includes(group) || !opt.exe || !opt.truth) {
  console.error(`usage: serve-check.mjs ${GROUPS.join("|")} --exe <exe> --truth <exe> [--arch win32|win64]`);
  process.exit(2);
}

if (!opt.inner) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lr-serve-out-"));
  const files = ["out.txt", "err.txt"].map((f) => path.join(dir, f));
  const run = await launchOnDesktop({ exe: process.execPath, args: [SELF, group, ...argv, "--inner"], tag: `serve-check ${group}-${opt.arch}`, env: process.env, cwd: process.cwd(), stdout: files[0], stderr: files[1] });
  const { code } = await run.finished;
  for (const f of files) process.stdout.write(readFileSync(f, "utf8"));
  rmSync(dir, { recursive: true, force: true });
  process.exit(code ?? 1);
}

// ---- what every group uses ------------------------------------------------------------------------------

const EXE = path.resolve(opt.exe);
const TRUTH = path.resolve(opt.truth);
const crlf = (s) => s.replace(/\r?\n/g, "\r\n");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const refusal = (p) => p.then((v) => ({ result: v }), (e) => ({ code: e.code, message: e.message }));
const swap = (text, from, to) => {
  if (text.split(from).length !== 2) throw new Error(`not exactly one ${JSON.stringify(from)}`);
  return text.replace(from, () => to);
};
const spread = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return { median: median(xs), p95: s[Math.floor(s.length * 0.95)], max: s.at(-1) };
};

let failed = 0;
function check(what, ok, o) {
  if (!ok) failed++;
  const said = o === undefined ? "" : ` ${JSON.stringify(o)}`;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? said.slice(0, 400) : said.slice(0, 3000)}`);
  return ok;
}
const fact = (what, o) => console.log(`fact ${what} ${JSON.stringify(o)}`);

// (a tool to be killed is given the install it uses)
const PROJECTS = path.join(path.dirname(opt.hold ? opt.ide : installExe()), "projects");
const LANE = `lr-srv-${group}${opt.only?.replace(/\W/g, "") ?? ""}${opt.part?.[0] ?? ""}-${opt.arch}`;
const lane = opt.hold ? { exe: opt.ide, env: {} } : makeLanes(installExe(), LANE, process.pid, 1)[0];
const ENV = { ...process.env, ...lane.env };

/** serve, with what it writes to standard error kept in `said`. */
async function start(args = [], env = {}) {
  const said = [];
  const s = await startServe({ exe: EXE, args: ["--ide", lane.exe, ...args], env: { ...ENV, ...env }, onStderr: (t) => said.push(t) });
  s.stderr = () => said.join("");
  s.kinds = (since = 0) => s.events(since).map((e) => e.event);
  s.open1 = (project, members = {}) => s.open(project, { arch: opt.arch, ...members });
  return s;
}

/** Ends serve with quit and checks the exit code, the last line and that nothing is left of the lane's install. */
async function end(s, what, code = 0) {
  await s.quit(code);
  const got = await s.exited;
  check(`${what}: quit ends the program`, got === code && same(s.exiting, { event: "exiting", code, why: "quit" }), { got, exiting: s.exiting });
  await nothingLeft(what);
}

async function nothingLeft(what) {
  const left = await processesUnder(lane.root);
  check(`${what}: no process is left`, left.length === 0, left);
  if (left.length) await killPids(left.map((p) => p.pid));
}

function tblaunch(args, env = {}) {
  return new Promise((ok) => {
    execFile(TRUTH, [...args, "--ide", lane.exe], { env: { ...ENV, ...env }, encoding: "utf8", windowsHide: true, maxBuffer: 1 << 28 }, (e, stdout, stderr) => ok({ code: e ? e.code : 0, stdout, stderr }));
  });
}

const projectName = (dir) => JSON.parse(readFileSync(path.join(dir, "Settings"), "utf8").replace(/^\u{FEFF}/u, ""))["project.name"];
const SERVE1 = path.join(LR, "projects", "serve1", "src");

/** The project in `dir` with these texts, { "<file under Sources>": text }, in a folder of its own. */
let folders = 0;
function folderOf(dir, texts = {}) {
  const to = path.join(lane.tmp, `p${folders++}`, "serve");
  cpSync(dir, to, { recursive: true });
  for (const [f, text] of Object.entries(texts)) writeFileSync(path.join(to, "Sources", f), text);
  return to;
}

const truths = new Map();
/** What --truth's verb says of the project with these texts on disk: the run object. */
async function truth(dir, texts, verb = "compile", more = []) {
  const key = createHash("sha1").update(JSON.stringify([dir, Object.entries(texts).sort(), verb, more])).digest("hex");
  if (!truths.has(key)) {
    const folder = folderOf(dir, texts);
    const args = verb === "run" ? ["run", folder, "--no-wrap", "--out", path.join(folder, "..", "out")] : verb === "build" ? ["build", folder, "--out", path.join(folder, "..", "out")] : [verb, folder];
    const r = await tblaunch([...args, ...more, "--arch", opt.arch, "--json"]);
    truths.set(key, JSON.parse(r.stdout).runs[0]);
    rmSync(path.dirname(folder), { recursive: true, force: true });
  }
  return truths.get(key);
}

/** The procedure's own lines: those after the Executing line. */
const printed = (run) => run.output.slice(run.output.findIndex((l) => l.startsWith("[BUILD] Executing")) + 1);

// projects/serve1: three small files
const read1 = (f) => crlf(readFileSync(path.join(SERVE1, "Sources", f), "utf8"));
const startup = read1("Startup.twin");
const helper = read1("Helper.twin");
const gen = read1("Gen.twin");
const NAME1 = projectName(SERVE1);
const at1 = (f) => `/${NAME1}/Sources/${f}`;
const edits1 = (texts) => Object.fromEntries(Object.entries(texts).map(([f, t]) => [at1(f), t]));
const word = (w) => swap(helper, "marker-alpha", w);
const helperError = swap(helper, 'Word = "marker-alpha"', "Word = NotDeclared");
const helperRenamed = swap(helper, "Function Word()", "Function Renamed()");
const generic = swap(gen, "' CALL", "Set m = Larger(Of Collection)(c1, c2)");
const loop = (limit, body = "            DoEvents\r\n") =>
  swap(startup, "        ' AFTER\r\n", `        Debug.Print "loop begins"\r\n        Dim t0 As Double = Timer\r\n        Do While Timer - t0 < ${limit}\r\n${body}        Loop\r\n        Debug.Print "loop ends"\r\n`);

/** Waits for an event that passes, from now on. */
const until = (s, test) =>
  new Promise((ok) => {
    const off = s.onEvent((e) => {
      if (!test(e)) return;
      off();
      ok(e);
    });
    s.onClose(() => ok(null));
  });

// ---- ops --------------------------------------------------------------------------------------------------

async function groupOps() {
  for (const [args, code, re] of [
    [["C:\\x"], 2, /takes no project/],
    [["--package", "x"], 2, /unknown option --package/],
    [["--package=x"], 2, /unknown option --package=x/],
    [["--json"], 2, /unknown option --json/],
    [["--arch", "win64"], 2, /unknown option --arch/],
    [["--cache-threads", "0"], 2, /--cache-threads/],
    [["--ide", "C:\\no\\twinBASIC.exe"], 2, /no such file/],
  ]) {
    const r = await new Promise((ok) => execFile(EXE, ["serve", ...args], { env: ENV, encoding: "utf8", windowsHide: true }, (e, stdout, stderr) => ok({ code: e ? e.code : 0, stdout, stderr })).stdin.end());
    check(`serve ${args.join(" ")}: exit ${code}`, r.code === code && r.stdout === "" && re.test(r.stderr), r);
  }

  const s = await start();
  check("hello is the first line", s.events()[0].event === "hello" && s.hello.contractVersion >= 48 && new RegExp(`^${s.hello.contractVersion}\\.\\d+$`).test(s.hello.version) && s.hello.mode === "serve" && s.hello.pid === s.child.pid, s.hello);
  check("status of nothing", same(await s.status(), { state: "closed" }), await s.status());
  // from contract 66 every missing folder of out is made, so the one that cannot be is below a file
  const notAFolder = path.join(lane.tmp, "not-a-folder");
  writeFileSync(notAFolder, "a file\r\n");
  for (const [what, p, code] of [
    ["no op", () => s.request(undefined), "badRequest"],
    ["an op that is no string", () => s.request(7), "badRequest"],
    ["an unknown op", () => s.request("fly"), "noSuchOp"],
    ["edit with nothing open", () => s.edit({ a: "b" }), "notOpen"],
    ["build with nothing open", () => s.build(), "notOpen"],
    ["open without a project", () => s.request("open"), "badRequest"],
    ["open of a number", () => s.open(7), "badRequest"],
    ["open for win16", () => s.open("x", { arch: "win16" }), "badRequest"],
    ["open with register as text", () => s.open("x", { register: "yes" }), "badRequest"],
    ["open with an empty out", () => s.open("x", { out: "" }), "badRequest"],
    ["open with an out that cannot be made", () => s.open("x", { out: path.join(notAFolder, "below") }), "badRequest"],
    ["open with a projectId that is none", () => s.open("x", { projectId: "7" }), "badRequest"],
    ["open with a package and no --harness", () => s.open("x", { package: "GdiPlus" }), "badRequest"],
    ["quit with a text for a code", () => s.request("quit", { code: "7" }), "badRequest"],
    ["quit with a code too large", () => s.request("quit", { code: 2 ** 40 }), "badRequest"],
  ]) {
    const e = await refusal(p());
    check(`${what}: ${code}`, e.code === code, e);
  }
  check("close with nothing open", same(await s.closeProject(), { exitCode: null }));
  const none = await s.open1(path.join(lane.tmp, "not-there"));
  check("open of a project that is not there is a result, exit 2", none.exit === 2 && none.failed && none.memoryKb === null && !!none.message, { exit: none.exit, message: none.message });
  check("and the state is closed", (await s.status()).state === "closed");

  // open, and the events on the way
  const folder = folderOf(SERVE1);
  const outDir = path.join(lane.tmp, "ops-out");
  let from = s.seq();
  const opening = s.open1(folder, { out: outDir, unknownMember: 1 });
  const busy = await Promise.all([refusal(s.build()), s.status()]);
  check("a second request is refused as busy", busy[0].code === "busy", busy[0]);
  check("status while it opens", busy[1].state === "busy", busy[1]);
  const o = await opening;
  const want = await truth(SERVE1, {});
  check("open gives compile's rows", o.exit === 0 && same(o.rows, want.rows) && same(o.counts, want.counts) && same(o.sources, want.sources), { exit: o.exit, message: o.message, rows: o.rows, sources: o.sources });
  const missing = Object.keys(want).filter((k) => !(k in o) && !["exited"].includes(k));
  check("open has every member of compile's run object, and memoryKb", missing.length === 0 && o.memoryKb > 10000, { missing, memoryKb: o.memoryKb });
  check("the events of an open", same(s.events(from).map((e) => e.name ?? e.event), ["handshake", "compiler", "load", "setup", "compile"]), s.events(from));
  const compiler = s.events(from).find((e) => e.event === "compiler");
  check("the event compiler", compiler.pid === o.compilerPid && compiler.arch === opt.arch, compiler);
  let st = await s.status();
  check("status when open", st.state === "open" && st.project === folder && st.arch === opt.arch && st.compilerPid === o.compilerPid && st.compilerVersion === o.compilerVersion && st.memoryKb > 0 && same(st.edited, []), st);

  for (const [what, p, code] of [
    ["edit without edits", () => s.request("edit"), "badRequest"],
    ["edit with file and text beside op", () => s.request("edit", { file: at1("Helper.twin"), text: "" }), "badRequest"],
    ["edit of nothing", () => s.edit([]), "badRequest"],
    ["edit with no text", () => s.edit([{ file: at1("Helper.twin") }]), "badRequest"],
    ["edit of a file there is not", () => s.edit({ [at1("Helper.twin")]: helperError, [at1("Other.twin")]: "" }), "noSuchFile"],
    ["edit of Settings", () => s.edit({ [`/${NAME1}/Settings`]: "{}" }), "noSuchFile"],
    ["evaluate without an expression", () => s.request("evaluate"), "badRequest"],
    ["run with maxOutput 0", () => s.run({ maxOutput: 0 }), "badRequest"],
    ["run with a fraction", () => s.run({ maxOutput: 1.5 }), "badRequest"],
    ["run with raw as a number", () => s.run({ raw: 1 }), "badRequest"],
    ["run with an empty sentinel", () => s.run({ sentinel: "" }), "badRequest"],
  ]) {
    const e = await refusal(p());
    check(`${what}: ${code}`, e.code === code, e);
  }
  check("none of a refused request's edits was sent", same((await s.status()).edited, []));

  // ids, unknown members, no id, raw bytes
  const raw = [];
  const keep = (b) => raw.push(b.toString("utf8"));
  s.child.stdout.on("data", keep);
  s.child.stdin.write('{"id":"a \\"b\\"","op":"status","more":[1]}\n{"op":"status"}\r\n{"id":{},"op":"status"}\n');
  await s.status();
  s.child.stdout.off("data", keep);
  const lines = raw.join("").split("\n");
  check("an id that is text comes back", lines.some((l) => l.startsWith('{"id":"a \\"b\\"","result":{"state":"open"')), lines);
  check("an id that is an object is refused", lines.some((l) => l.startsWith('{"id":null,"error":') && l.endsWith('"code":"badRequest"}')), lines);
  check("a request with no id gets no answer", lines.filter((l) => l.includes('"result"')).length === 2, lines);

  from = s.seq();
  let e = await s.edit(edits1({ "Helper.twin": helperError }));
  check("edit: the members", same(Object.keys(e), ["exit", "message", "rows", "counts", "crashFiles", "ms", "memoryKb"]) && e.exit === 1 && e.counts[0] === 1, e);
  check("edit: its event", same(s.events(from), [{ event: "phase", name: "compile" }]), s.events(from));
  check("status: the edited file", same((await s.status()).edited, [at1("Helper.twin")]));
  const [b, r, v] = [await s.build(), await s.run(), await s.evaluate("Startup.Report")];
  check("build with compile errors", b.exit === 1 && b.built === null && b.buildAttempted === false && b.counts[0] === 1, b);
  check("run with compile errors", r.exit === 1 && r.buildAttempted === false, { exit: r.exit });
  check("evaluate with compile errors", v.pass === false && /compile errors/.test(v.detail), v);
  e = await s.edit(edits1({ "Helper.twin": helper }));
  check("the text as it was loaded: no longer edited", e.exit === 0 && same((await s.status()).edited, []), e);

  from = s.seq();
  const b1 = await s.build();
  check("build: the members", same(Object.keys(b1), ["exit", "message", "rows", "counts", "crashFiles", "built", "buildLog", "buildAttempted", "buildReply", "buildPush", "cacheServer", "ms", "memoryKb"]), Object.keys(b1));
  check("build writes the file into out", b1.exit === 0 && path.dirname(b1.built) === outDir && existsSync(b1.built), { exit: b1.exit, message: b1.message, built: b1.built });
  check("build: the events", same([...new Set(s.events(from).map((x) => x.name))], ["licence", "build"]) || same([...new Set(s.events(from).map((x) => x.name))], ["build"]), s.events(from));
  from = s.seq();
  const r1 = await s.run({ raw: true });
  const tr = await truth(SERVE1, {}, "run");
  check("run: what it printed", r1.exit === 0 && same(printed(r1.run), printed(tr.run)) && r1.run.returned === null, { exit: r1.exit, message: r1.message, run: r1.run });
  check("run: raw", r1.run.raw.length === r1.run.output.length && r1.run.raw.some((l) => /^\d\d:\d\d:\d\d\.\d{3} word/.test(l)), r1.run.raw);
  const said = s.events(from).filter((x) => x.event === "console").map((x) => x.text).join("");
  check("run: the console events have the same lines", printed(r1.run).every((l) => said.includes(l)) && !said.includes("[LINKER]"), said);
  check("run: the events", s.events(from).some((x) => x.name === "compilerRun"), s.kinds(from));
  const v1 = await s.evaluate("Startup.Report");
  check("evaluate: a procedure that returns", same(Object.keys(v1), ["pass", "detail", "ms", "memoryKb"]) && v1.pass === true && v1.detail === "", v1);
  const v2 = await s.evaluate("Startup.NoSuch");
  check("evaluate: one that is not there", v2.pass === false && v2.detail.length > 0, v2);
  from = s.seq();
  const c = await s.closeProject();
  check("close: the compiler's exit code after Shutdown", Number.isInteger(c.exitCode) && same(s.events(from), [{ event: "compilerEnded", pid: o.compilerPid, exitCode: c.exitCode, why: "close" }]), [c, s.events(from)]);
  check("after close: closed", same(await s.status(), { state: "closed" }) && (await refusal(s.build())).code === "notOpen");

  // Debug.Cls, a sentinel, maxOutput
  const prints = swap(startup, "        ' AFTER\r\n", '        Debug.Cls\r\n        Debug.Print "after the clear"\r\n');
  const p2 = folderOf(SERVE1, { "Startup.twin": prints });
  await s.open1(p2, { out: outDir });
  from = s.seq();
  const r2 = await s.run({ sentinel: "end" });
  check("a sentinel: returned is true", r2.exit === 0 && r2.run.returned === true && same(r2.run.output, ["after the clear"]), r2.run);
  check("Debug.Cls: the event", s.events(from).some((x) => x.event === "console" && x.clear === true), s.events(from));
  const flood = swap(startup, "        ' AFTER\r\n", "        Dim i As Long\r\n        For i = 1 To 5000\r\n            Debug.Print i\r\n        Next\r\n");
  await s.edit(edits1({ "Startup.twin": flood }));
  from = s.seq();
  const r3 = await s.run({ maxOutput: 10 });
  check("maxOutput: exit 5, truncated, and the compiler is ended for a limit", r3.exit === 5 && r3.run.truncated && s.events(from).at(-1).why === "limit", { exit: r3.exit, message: r3.message, last: s.events(from).at(-1) });
  st = await s.status();
  check("status after that: ended", st.state === "ended" && st.compilerPid > 0 && st.memoryKb === null, st);
  check("and a build: notOpen", (await refusal(s.build())).code === "notOpen");
  const again = await s.open1(folder, { out: outDir });
  check("an open after that works", again.exit === 0, again.message);
  await end(s, "ops", 7);
  const notes = s.stderr();
  check("standard error holds notes at most", notes.split(/\r?\n/).filter(Boolean).every((l) => /^tblaunch(?: serve)?: /.test(l)), notes);

  // the options that need a file or a key
  const h = await start(["--harness", path.join(DOCS, "test", "harness.json"), "--community", "--compile-timeout", "9"]);
  const ho = await h.open1(folder, { package: "no-such-package", out: outDir, projectId: "auto", register: false });
  check("--harness, a package and --community", ho.exit === 0 && ho.notes.some((n) => /--community/.test(n)), { exit: ho.exit, notes: ho.notes });
  const hb = await h.build();
  const ht = await truth(SERVE1, {}, "build", ["--community"]);
  check("a build for Community: as the verb's", hb.exit === ht.exit && hb.message === ht.message, { exit: hb.exit, message: hb.message, want: [ht.exit, ht.message] });
  await end(h, "options");
}

// ---- ends ---------------------------------------------------------------------------------------------------

async function groupEnds() {
  const folder = folderOf(SERVE1, { "Startup.twin": loop(30) });
  const out = path.join(lane.tmp, "ends-out");
  const endings = {
    async close(s, when) {
      const c = await s.closeProject();
      const st = await s.status();
      // (a compile that was over first leaves a compiler that can shut down)
      check("  then closed", (c.exitCode === null || (when === "compile" && c.exitCode === 0)) && st.state === "closed", [c, st]);
      const o = await s.open1(folder, { out });
      check("  and an open works", o.exit === 0, o.message);
      await end(s, "  close");
    },
    async quit(s) {
      await s.quit(5);
      const code = await s.exited;
      check("  exit 5", code === 5 && s.exiting?.why === "quit", { code, exiting: s.exiting });
      await nothingLeft("  quit");
    },
    async input(s) {
      s.child.stdin.end();
      const code = await s.exited;
      check("  exit 0 at the end of standard input", code === 0 && s.exiting?.code === 0, { code, exiting: s.exiting });
      await nothingLeft("  the end of the input");
    },
  };
  for (const [how, finish] of Object.entries(endings)) {
    if (opt.only && opt.only !== how) continue;
    for (const when of ["idle, nothing open", "idle, a project open", "handshake", "load", "compile", "licence", "run"]) {
      const s = await start();
      console.log(`--   ${how}, ${when}`);
      let asked = null;
      if (when === "idle, a project open") await s.open1(folder, { out });
      if (["handshake", "load", "compile"].includes(when)) {
        const begun = until(s, (e) => e.name === when);
        asked = refusal(s.open1(folder, { out }));
        await begun;
      }
      if (when === "licence") {
        await s.open1(folder, { out });
        const begun = until(s, (e) => e.name === "licence");
        asked = refusal(s.build());
        await begun;
      }
      if (when === "run") {
        await s.open1(folder, { out });
        const begun = until(s, (e) => e.event === "console" && /loop begins/.test(e.text));
        asked = refusal(s.run());
        await begun;
      }
      const t0 = performance.now();
      if (how === "close" && !asked && when === "idle, a project open") {
        const c = await s.closeProject();
        check("  Shutdown's exit code", Number.isInteger(c.exitCode), c);
        await end(s, "  close");
        continue;
      }
      const done = finish(s, when);
      if (asked) {
        const a = await asked;
        // (a compile of three small files is over in 5 ms, so its result can be out first)
        check("  the request is answered: closed", a.code === "closed" || (when === "compile" && a.result?.exit === 0), a.result ? { exit: a.result.exit, message: a.result.message } : a);
        fact("  answered after, ms", Math.round(performance.now() - t0));
      }
      await done;
    }
  }

  if (opt.only && opt.only !== "rest") return;
  console.log("--   lines that cannot be trusted");
  for (const [what, line] of [
    ["no JSON", "hello\n"],
    ["an array", "[1]\n"],
    ["longer than 64 MB", Buffer.alloc(66 * 1024 * 1024, 120)],
  ]) {
    const s = await start();
    await s.open1(folder, { out });
    s.child.stdin.write(line);
    const code = await s.exited;
    check(`a line that is ${what}: exit 1`, code === 1 && s.exiting?.code === 1 && /^failed: /.test(s.exiting.why) && /tblaunch serve: /.test(s.stderr()), { code, exiting: s.exiting, stderr: s.stderr().slice(0, 300) });
    await nothingLeft(`  ${what}`);
  }
  {
    // a line of 60 MB is taken
    const s = await start();
    const st = await s.request("status", { more: "x".repeat(60 * 1024 * 1024) });
    check("a line of 60 MB is taken", st.state === "closed");
    await end(s, "  a long line");
  }
  {
    // standard input at its end from the start, as with < NUL
    const r = await new Promise((ok) => {
      const p = spawn(EXE, ["serve", "--ide", lane.exe], { env: ENV, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      let text = "";
      p.stdout.on("data", (b) => (text += b));
      p.on("close", (code) => ok({ code, text }));
    });
    check("standard input from NUL: hello, exiting, exit 0", r.code === 0 && r.text.split("\n").filter(Boolean).length === 2, r);
  }
  console.log("--   a tool that is killed");
  for (const when of ["open", "run"]) {
    const p = spawn(process.execPath, [SELF, "ends", "--exe", EXE, "--truth", TRUTH, "--arch", opt.arch, "--inner", "--hold", folder, "--only", when, "--ide", lane.exe], { env: ENV, windowsHide: true, stdio: ["ignore", "pipe", "inherit"] });
    const pid = await new Promise((ok) => p.stdout.on("data", (b) => /serve (\d+)/.test(b) && ok(Number(/serve (\d+)/.exec(b)[1]))));
    const before = await processesUnder(lane.root);
    p.kill();
    let gone = false;
    for (let i = 0; i < 50 && !gone; i++) {
      await sleep(100);
      try {
        process.kill(pid, 0);
      } catch {
        gone = true;
      }
    }
    check(`killed with a project open (${when}): serve ends`, gone && before.length > 0, { pid, compilers: before.length });
    await nothingLeft("  a killed tool");
  }
}

/** The tool that is killed: a project open, or running, and then nothing. */
async function hold() {
  const s = await start();
  await s.open1(opt.hold);
  if (opt.only === "run") {
    const begun = until(s, (e) => e.event === "console" && /loop begins/.test(e.text));
    s.run().catch(() => {});
    await begun;
  }
  console.log(`serve ${s.child.pid}`);
  await new Promise(() => setInterval(() => {}, 1 << 30));
}

// ---- edits ----------------------------------------------------------------------------------------------------

/** Edits one after another, each judged by what compile says of the texts so far. `steps`: [label, { file: text sent }, { file: text on disk }?] */
async function judgeEdits(s, dir, at, steps) {
  const state = {};
  const times = [];
  for (const [label, sent, disk] of steps) {
    Object.assign(state, disk ?? sent);
    const e = await s.edit(Object.fromEntries(Object.entries(sent).map(([f, t]) => [at(f), t])));
    const t = await truth(dir, state);
    const ok = e.exit === t.exit && same(e.rows, t.rows) && same(e.counts, t.counts);
    check(label, ok, ok ? { exit: e.exit, ms: e.ms, rows: e.rows.length } : { got: e, want: { exit: t.exit, rows: t.rows } });
    times.push(e.ms);
  }
  return times;
}

async function groupEdits() {
  const s = await start();
  const o = await s.open1(folderOf(SERVE1));
  check("open", o.exit === 0, o.message);
  const lf = (x) => x.replace(/\r\n/g, "\n");
  const long = swap(helper, 'Word = "marker-alpha"', 'Word = "marker-" & _\r\n            "bravo" & NotDeclared');
  const times = await judgeEdits(s, SERVE1, at1, [
    ["the text as it was loaded", { "Helper.twin": helper }],
    ["an error", { "Helper.twin": helperError }],
    ["the same again", { "Helper.twin": helperError }],
    ["put right, with a comment that is not ASCII", { "Helper.twin": `${helper}' \u{E9}\u{4E2D}\u{1F600}\r\n` }],
    ["an error the edit makes in another file", { "Helper.twin": helperRenamed }],
    ["two files at once", { "Helper.twin": helperError, "Startup.twin": swap(startup, "' AFTER", "NoSuchProcedure") }],
    ["both put right", { "Helper.twin": helper, "Startup.twin": startup }],
    ["a generic's body, published late", { "Gen.twin": generic }],
    ["an empty file", { "Gen.twin": "" }],
    ["everything as it was", { "Gen.twin": gen }],
    ["bare line feeds, an error", { "Helper.twin": lf(long) }],
    ["some line feeds bare", { "Helper.twin": lf(long).replace("\n", "\r\n") }],
    ["a byte order mark", { "Helper.twin": `\u{FEFF}${helperError}` }],
    ["and as it was", { "Helper.twin": helper }],
  ]);
  const twice = await s.edit([
    { file: at1("Helper.twin"), text: helper },
    { file: at1("Helper.twin"), text: helperError },
  ]);
  check("two edits of one file: the last holds", twice.exit === 1, twice);
  check("nothing is written: the folder is as it was", same((await truth(SERVE1, {})).rows, o.rows));
  fact("from the request to the rows, ms", spread(times));
  await s.closeProject();

  // the project opened again has the disk's text
  const o2 = await s.open1(SERVE1);
  check("an open after edits has the texts on disk", o2.exit === 0 && same((await s.status()).edited, []), o2.rows);

  // a form, its form file too
  const from = path.join(PROJECTS, "_Standard EXE");
  const dir = path.join(lane.tmp, "form");
  unpackProject(path.join(from, readdirSync(from).find((f) => f.endsWith(".twinproj"))), dir);
  const name = projectName(dir);
  const at = (f) => `/${name}/Sources/${f}`;
  const form = crlf(readFileSync(path.join(dir, "Sources", "Form1.twin"), "utf8").replace(/^\u{FEFF}/u, ""));
  const design = readFileSync(path.join(dir, "Sources", "Form1.tbform"), "utf8").replace(/^\u{FEFF}/u, "");
  const withBox = JSON.parse(design);
  withBox[0]._children = [{ _className: "TextBox", _clsid: "{33AD4EE0-6699-11CF-B70C-00AA0060D393}", Name: "Text1", Left: 10, Top: 10, Width: 100, Height: 20, Index: -1, TabIndex: 0, Text: "box" }];
  const uses = swap(form, "    Sub New()\r\n", "    Public Sub Uses()\r\n        Text1.Text = NotDeclared & Me.Caption\r\n    End Sub\r\n\r\n    Sub New()\r\n");
  const of = await s.open1(dir);
  check("open of a project with a form", of.exit === 0 && !of.sources.some((f) => f.endsWith(".tbform")), of.sources);
  await judgeEdits(s, dir, at, [
    ["a form: code that names a text box there is not", { "Form1.twin": uses }],
    ["a form: the text box added to its form file", { "Form1.tbform": JSON.stringify(withBox, null, "\t") }],
    ["a form: the code taken out", { "Form1.twin": form }],
    ["a form: the form file as it was", { "Form1.tbform": design }],
  ]);
  await end(s, "edits");
}

// ---- runs --------------------------------------------------------------------------------------------------------

async function groupRuns() {
  const s = await start(["--compiler-run-timeout", "3"]);
  const outDir = path.join(lane.tmp, "runs-out");
  await s.open1(folderOf(SERVE1), { out: outDir });
  const state = {};
  const put = async (texts) => {
    Object.assign(state, texts);
    const e = await s.edit(edits1(texts));
    if (e.exit) check("an edit", false, e);
  };
  const judge = async (label, verb = "run") => {
    const r = await s[verb]();
    const t = await truth(SERVE1, state, verb);
    const ok = r.exit === t.exit && (verb === "build" || same(printed(r.run), printed(t.run)));
    check(label, ok, ok ? { exit: r.exit, ms: r.ms, out: r.run && printed(r.run) } : { got: [r.exit, r.message, r.run?.output], want: [t.exit, t.message, t.run?.output] });
    return r;
  };
  await judge("a run of the project as loaded");
  await judge("the same again: fresh module variables");
  await put({ "Helper.twin": word("marker-bravo") });
  const r = await judge("text never saved");
  check("the exe has the text never saved", readFileSync(r.built).includes(Buffer.from("marker-bravo", "utf16le")) && !readFileSync(r.built).includes(Buffer.from("marker-alpha", "utf16le")));
  const b = await judge("a build after a run", "build");
  check("a build does not wait for the procedure", b.buildLog.length > 1 && b.exit === 0, { ms: b.ms, log: b.buildLog });
  await judge("a run after a build: fresh module variables");

  // evaluate sees what the last evaluation left, until a build
  const counts = swap(startup, "        Runs = Runs + 1\r\n", '        Runs = Runs + 1\r\n        If Runs > 2 Then Err.Raise 5, , "third"\r\n');
  await put({ "Startup.twin": counts });
  const evals = [await s.evaluate("Startup.Report"), await s.evaluate("Startup.Report"), await s.evaluate("Startup.Report")];
  check("evaluate: the variables of the evaluation before", same(evals.map((x) => x.pass), [true, true, false]) && /third/.test(evals[2].detail), evals);
  const after = await s.run();
  check("a run after evaluations: fresh module variables", after.exit === 0 && printed(after.run)[0].endsWith("runs 1"), after.run.output);

  // errors, Stop, End, a failed assertion
  for (const [label, line, want] of [
    ["an unhandled error", "Err.Raise 5", { exit: 5, returned: false, re: /Invalid procedure call/ }],
    ["a failed assertion", "Debug.Assert False", { exit: 5, returned: false, re: /stopped_at/ }],
    ["Stop", "Stop", { exit: 5, returned: false, re: /stopped_at_breakpoint/ }],
    ["End", "End", { exit: 0, returned: null }],
  ]) {
    await put({ "Startup.twin": swap(startup, "' AFTER", line) });
    const x = await s.run();
    check(`${label}: exit ${want.exit}`, x.exit === want.exit && x.run.returned === want.returned && (!want.re || want.re.test(x.message)) && printed(x.run).length === 2, { exit: x.exit, message: x.message, run: x.run, liveness: x.liveness });
    const y = await s.run();
    check(`${label}: the same again, with no edit between`, y.exit === x.exit && same(printed(y.run), printed(x.run)), { exit: y.exit, message: y.message, out: y.run.output });
    const z = await s.evaluate("Helper.Word");
    check(`${label}: an evaluation after it`, z.pass, z);
  }
  check("the compiler was the same all along", s.kinds().filter((k) => k === "compiler").length === 1);

  // a procedure that a build leaves running
  await put({ "Startup.twin": loop(1) });
  let q = await s.build();
  check("a build that leaves a procedure running", q.exit === 0 && q.ms < 900, { ms: q.ms });
  let t0 = performance.now();
  let e = await s.edit(edits1({ "Helper.twin": helper }));
  let ms = performance.now() - t0;
  check("the edit after it waits for the procedure", e.exit === 0 && ms > 300 && ms < 2500, { ms });
  for (const [what, text] of [
    ["with DoEvents", loop(30)],
    ["with no DoEvents", loop(30, "")],
  ]) {
    await put({ "Startup.twin": text });
    q = await s.build();
    t0 = performance.now();
    const n = await s.build();
    ms = performance.now() - t0;
    check(`a procedure ${what} that outlives the limit: the next build ends it`, q.exit === 0 && n.exit === 0 && ms > 2000 && ms < 5000 && s.kinds().filter((k) => k === "compiler").length === 1, { ms, exit: n.exit, message: n.message });
    e = await s.edit(edits1({ "Startup.twin": startup }));
    Object.assign(state, { "Startup.twin": startup, "Helper.twin": helper });
    check(`and an edit after that, ${what}`, e.exit === 0, e);
  }
  await judge("a run after all that");

  // a limit in a run ends the compiler
  await put({ "Startup.twin": loop(30) });
  let from = s.seq();
  const l = await s.run();
  check("a run at its limit: exit 5, timedOut, and the compiler is ended", l.exit === 5 && l.run.returned === false && l.run.timedOut && s.events(from).at(-1).why === "limit", { exit: l.exit, message: l.message, events: s.events(from).slice(-2) });
  await s.open1(folderOf(SERVE1, { "Startup.twin": loop(30) }), { out: outDir });
  from = s.seq();
  const v = await s.evaluate("Startup.Report");
  check("an evaluation at its limit: the same", v.timedOut === true && !v.pass && s.events(from).at(-1).why === "limit", [v, s.events(from).at(-1)]);

  // a procedure that prints nothing for longer than the quiet time: the result is out, and the next request waits for it
  const quiet = await start(["--compiler-run-quiet", "1", "--compiler-run-timeout", "4"]);
  await quiet.open1(folderOf(SERVE1, { "Startup.twin": loop(2.5) }), { out: outDir });
  const z = await quiet.run();
  check("a run that falls silent: exit 5, and the compiler goes on", z.exit === 5 && !z.run.timedOut && z.ms < 4000 && (await quiet.status()).state === "open", { exit: z.exit, ms: z.ms, message: z.message });
  const zb = await quiet.build();
  check("a build after it waits for the procedure", zb.exit === 0 && zb.ms > 500, { ms: zb.ms, message: zb.message });
  await end(quiet, "quiet");

  // no [RunAfterBuild] procedure
  const none = swap(startup, "    [RunAfterBuild]\r\n", "");
  await s.open1(folderOf(SERVE1, { "Startup.twin": none }), { out: outDir });
  const bn = await s.build();
  check("a build with no procedure", bn.exit === 0 && bn.buildReply?.success === true, { exit: bn.exit, ms: bn.ms });
  from = s.seq();
  const rn = await s.run();
  const still = await s.build();
  check("a run with no procedure: exit 3, and the compiler goes on", rn.exit === 3 && rn.run.executing === null && s.events(from).every((e) => e.event !== "compilerEnded") && still.exit === 0, { exit: rn.exit, message: rn.message, liveness: rn.liveness, events: s.events(from).slice(-1) });
  await end(s, "runs");

  // with the rules off, the stop event still ends a run
  const off = await start(["--liveness", "off"]);
  await off.open1(folderOf(SERVE1, { "Startup.twin": swap(startup, "' AFTER", "Err.Raise 5") }), { out: outDir });
  const x = await off.run();
  check("--liveness off: an error ends the run at once", x.exit === 5 && x.ms < 5000 && x.liveness === undefined, { exit: x.exit, ms: x.ms, message: x.message });
  await end(off, "rules off");
}

// ---- big ------------------------------------------------------------------------------------------------------------

async function groupBig() {
  const src = path.join(LR, "src", "launcher");
  const dir = path.join(lane.tmp, "launcher");
  cpSync(src, dir, { recursive: true });
  // the files its tBLaunch.json names, put into the copy, whose place they would not be found from
  applyIncludes(dir, readIncludes(src));
  rmSync(path.join(dir, "tBLaunch.json"), { force: true });
  const name = projectName(dir);
  const at = (f) => `/${name}/Sources/${f}`;
  const text = (f) => crlf(readFileSync(path.join(dir, "Sources", f), "utf8"));
  const session = text("Session.twin");
  const fmt = text("Fmt.twin");
  const s = await start(["--no-cache-server"]);
  const o = await s.open1(dir, { out: path.join(lane.tmp, "big-out") });
  check("open", o.exit === 0 && same(o.rows, (await truth(dir, {})).rows), { counts: o.counts, ms: o.phases.compile.to });
  const times = await judgeEdits(s, dir, at, [
    ["Session.twin, a comment", { "Session.twin": `${session}' a comment\r\n` }],
    ["Session.twin, an error", { "Session.twin": swap(session, "    Public Function FailureMessage() As String", "    Public Function FailureMessage() As Strings") }],
    ["Fmt.twin, a name others use", { "Fmt.twin": swap(fmt, "Public Function MsText(", "Public Function MsTexts(") }],
    ["both put right", { "Session.twin": session, "Fmt.twin": fmt }],
  ]);
  fact("from the request to the rows, ms", spread(times));
  const b = await s.build();
  check("a build", b.exit === 0 && existsSync(b.built), { ms: b.ms, message: b.message });
  let caught = 0;
  for (let i = 0; i < 3; i++) {
    const begun = until(s, (e) => e.name === "build");
    const asked = refusal(s.build());
    await begun;
    const c = s.closeProject();
    const a = await asked;
    if (a.code === "closed") caught++;
    check("a close in the middle of a build: the build is answered", a.code === "closed" || a.result?.exit === 0, a.code ?? a.result?.exit);
    check("  and the close", "exitCode" in (await c));
    const again = await s.open1(dir, { out: path.join(lane.tmp, "big-out") });
    check("  and an open works", again.exit === 0, again.message);
  }
  fact("builds the close came in time for", `${caught} of 3`);
  await end(s, "big");
}

// ---- corpus ------------------------------------------------------------------------------------------------------------

async function groupCorpus() {
  const only = opt.only ? new RegExp(opt.only, "i") : null;
  const found = [];
  const walk = (dir, root, kind) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, root, kind);
      else if (e.name.endsWith(".twinproj")) found.push({ file: p, key: `${kind}/${path.relative(root, p).replace(/\\/g, "/")}` });
    }
  };
  const samples = path.join(lane.tmp, "samples");
  cpSync(PROJECTS, samples, { recursive: true });
  walk(samples, samples, "samples");
  const bugs = path.join(lane.tmp, "bugs");
  cpSync(path.join(DOCS, "bugs"), bugs, { recursive: true });
  walk(bugs, bugs, "bugs");
  const [part, parts] = (opt.part ?? "0/1").split("/").map(Number);
  const list = found
    .filter((x) => !only || only.test(x.key))
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .filter((_, i) => i % parts === part);
  const s = await start();
  const same1 = [];
  let times = [0, 0];
  for (const { file, key } of list) {
    const got = await s.open1(file).catch((e) => ({ exit: `${e.code}: ${e.message}` }));
    const r = await tblaunch(["compile", file, "--arch", opt.arch, "--json"]);
    const want = JSON.parse(r.stdout).runs[0];
    const ok = got.exit === want.exit && same(got.rows, want.rows) && same(got.counts, want.counts) && same(got.crashFiles, want.crashFiles);
    if (ok) same1.push(key);
    else check(key, false, { got: [got.exit, got.message, got.counts, got.rows], want: [want.exit, want.message, want.counts, want.rows] });
    times[0] += got.phases?.compile?.to ?? 0;
    times[1] += want.phases?.compile?.to ?? 0;
  }
  check(`${same1.length} of ${list.length} projects gave what compile gives, one after another in one program`, same1.length === list.length && list.length > 0);
  fact("ms to the end of the compile, serve and compile, summed", times.map(Math.round));
  const ended = s.events().filter((e) => e.event === "compilerEnded").map((e) => e.why);
  fact("why the compilers ended", Object.fromEntries([...new Set(ended)].map((w) => [w, ended.filter((x) => x === w).length])));
  await end(s, "corpus");
}

// ---- broken ---------------------------------------------------------------------------------------------------------------

async function groupBroken() {
  const good = folderOf(SERVE1);
  const works = async (s, what) => {
    const st = await s.status();
    check(`${what}: the state is ended`, st.state === "ended", st);
    check(`${what}: a build is refused`, (await refusal(s.build())).code === "notOpen");
    const o = await s.open1(good);
    const e = await s.edit(edits1({ "Helper.twin": helperError }));
    check(`${what}: then an open and an edit work`, o.exit === 0 && e.exit === 1, [o.message, e]);
  };
  const last = (s) => s.events().filter((e) => e.event === "compilerEnded").at(-1);
  {
    const s = await start();
    const crash = path.join(LR, "projects", "crash-compile", "src");
    const spin = path.join(DOCS, "bugs", "filed", "interface-extends-itself", "src");
    let o = await s.open1(crash);
    check("a crash in an open: exit 4", o.exit === 4 && o.crashFiles.length > 0 && last(s).why === "crash", { exit: o.exit, message: o.message, ended: last(s) });
    await works(s, "after the crash");
    o = await s.open1(spin);
    check("a spin in an open: exit 3, rule R3", o.exit === 3 && o.liveness?.rule === "R3" && last(s).why === "liveness", { exit: o.exit, message: o.message, ended: last(s) });
    await works(s, "after the spin");

    await s.edit(edits1({ "Helper.twin": helper }));
    let e = await s.edit(edits1({ "Gen.twin": `${gen}\r\nClass Box(Of T)\r\nEnd Class\r\n\r\nModule Uses2\r\n    Public Sub Main2()\r\n        Dim b As Box(Of Long())\r\n    End Sub\r\nEnd Module\r\n` }));
    check("a crash in an edit: exit 4", e.exit === 4 && e.rows === undefined && last(s).why === "crash", [e, last(s)]);
    await works(s, "after that crash");
    await s.edit(edits1({ "Helper.twin": helper }));
    e = await s.edit(edits1({ "Gen.twin": `${gen}\r\nInterface IA Extends IA\r\nEnd Interface\r\n` }));
    check("a spin in an edit: exit 3, rule R3", e.exit === 3 && e.liveness?.rule === "R3" && last(s).why === "liveness", [e, last(s)]);
    await works(s, "after that spin");

    // killed by someone else, between two requests
    const st = await s.status();
    const ended = until(s, (x) => x.event === "compilerEnded");
    process.kill(st.compilerPid);
    const x = await ended;
    check("a compiler killed between two requests: compilerEnded, crash", x.why === "crash" && x.pid === st.compilerPid, x);
    await works(s, "after the kill");
    await end(s, "broken");
  }
  // a frozen compiler (a hook of tblaunch's suspends it): every open, build or run of the program
  for (const [hook, op] of [
    ["freeze-build", "build"],
    ["freeze-run", "run"],
    ["build", "build"],
  ]) {
    const s = await start([], { TBLAUNCH_TEST_END_COMPILER: hook });
    await s.open1(good);
    const r = await s[op]();
    const why = hook === "build" ? "crash" : "liveness";
    check(`${hook}: the ${op} is answered, and the compiler ended (${why})`, r.exit > 1 && last(s).why === why, { exit: r.exit, message: r.message, liveness: r.liveness, ended: last(s), ms: r.ms });
    await works(s, hook);
    await end(s, hook);
  }
  {
    const s = await start([], { TBLAUNCH_TEST_END_COMPILER: "freeze-compile" });
    let o = await s.open1(good);
    if (o.exit === 0) {
      // the hook came after the compile, which takes 5 ms: then the compiler is frozen all the same, and an edit finds it
      fact("freeze-compile: the compile was over before the hook", { ms: o.phases.compile });
      o = await s.edit(edits1({ "Helper.twin": helperError }));
    }
    check("freeze-compile: exit 3, rule R5", o.exit === 3 && o.liveness?.rule === "R5" && last(s).why === "liveness", { exit: o.exit, message: o.message });
    await end(s, "freeze-compile");
  }
}

// ---- llvm ---------------------------------------------------------------------------------------------------------------------

async function groupLlvm() {
  const outDir = path.join(lane.tmp, "llvm-out");
  const s = await start();
  const llvm = ["--llvm"];
  const state = {};
  await s.open1(folderOf(SERVE1), { out: outDir, compilerOptions: "+llvm" });
  const judge = async (label) => {
    const r = await s.run();
    const t = await truth(SERVE1, state, "run", llvm);
    const lines = (x) => (t.exit === 5 ? [...new Set(printed(x))].filter(Boolean) : printed(x));
    check(label, r.exit === t.exit && same(lines(r.run), lines(t.run)), { exit: r.exit, ms: r.ms, message: r.message, want: r.exit === t.exit ? undefined : t.message, out: lines(r.run) });
    return r;
  };
  const r = await judge("an LLVM run");
  check("a cache server was seen to", ["found", "started"].includes(r.cacheServer.state), r.cacheServer);
  state["Helper.twin"] = word("marker-bravo");
  await s.edit(edits1(state));
  await judge("an LLVM run of text never saved");
  state["Helper.twin"] = swap(swap(helper, "Module Helper\r\n", "Module Helper\r\n    Public Type R\r\n        X As Long\r\n        Function Copy() As R\r\n            Copy = Me\r\n        End Function\r\n    End Type\r\n\r\n"), 'Word = "marker-alpha"', 'Dim a As R, b As R\r\n        b = a.Copy()\r\n        Word = "marker-alpha" & b.X');
  await s.edit(edits1(state));
  // the compiler is not used any more after a refusal
  const gone = async (what) => {
    const st = await s.status();
    const { why } = s.events().filter((e) => e.event === "compilerEnded").at(-1);
    // (crash when its first crash line came with the refusal)
    check(`${what}: the compiler is ended`, st.state === "ended" && (why === "failed" || why === "crash"), [st, why]);
    await s.open1(folderOf(SERVE1), { out: outDir, compilerOptions: "+llvm" });
  };
  await judge("code that LLVM refuses");
  await gone("a refused run");
  await s.edit(edits1(state));
  const b = await s.build();
  check("a build of code that LLVM refuses", b.exit === 5 && /LLVM compilation error/.test(b.message), { exit: b.exit, message: b.message });
  await gone("a refused build");
  state["Helper.twin"] = helper;
  await s.edit(edits1(state));
  await judge("an LLVM run after an open");
  await s.closeProject();

  // an attribute that an edit adds
  const counted = swap(helper, '    Public Function Word() As String\r\n        Word = "marker-alpha"\r\n    End Function\r\n', '    Private Hits As Long\r\n    Private Function Hit() As Boolean\r\n        Hits = Hits + 1\r\n        Return True\r\n    End Function\r\n\r\n    Public Function Word() As String\r\n        Debug.Assert Hit()\r\n        Word = "marker-alpha hits " & Hits\r\n    End Function\r\n');
  const attribute = swap(counted, "    Public Function Word()", '    [CompilerOptions("+llvm")]\r\n    Public Function Word()');
  await s.open1(folderOf(SERVE1), { out: outDir });
  const hits = [];
  const servers = [];
  for (const text of [counted, attribute, counted]) {
    await s.edit(edits1({ "Helper.twin": text }));
    const x = await s.run();
    hits.push(/hits (\d+)/.exec(x.run.output.join(" "))?.[1]);
    servers.push(x.cacheServer.state);
  }
  check("an attribute an edit adds: its run alone uses LLVM", same(hits, ["1", "0", "1"]), hits);
  check("and the cache server is seen to from then on", servers[0] === "not-needed" && ["found", "started"].includes(servers[1]), servers);
  await end(s, "llvm");

  // a licence that does not allow LLVM: refused, and the project stays open
  const c = await start(["--community"]);
  await c.open1(folderOf(SERVE1), { out: outDir, compilerOptions: "+llvm" });
  const x = await c.run();
  check("Community and +llvm: the run is refused, exit 2", x.exit === 2 && /licence/.test(x.message), { exit: x.exit, message: x.message });
  const v = await c.evaluate("Helper.Word");
  check("so is an evaluation", !v.pass && /licence/.test(v.detail), v);
  const e = await c.edit(edits1({ "Helper.twin": helperError }));
  check("and the project is open all the same", e.exit === 1 && (await c.status()).state === "open", e);
  await end(c, "Community");
}

// ---- refused ----------------------------------------------------------------------------------------------------------------------

const refusedText = () => swap(swap(helper, "Module Helper\r\n", "Module Helper\r\n    Public Type R\r\n        X As Long\r\n        Function Copy() As R\r\n            Copy = Me\r\n        End Function\r\n    End Type\r\n\r\n"), 'Word = "marker-alpha"', 'Dim a As R, b As R\r\n        b = a.Copy()\r\n        Word = "marker-alpha" & b.X');

async function groupRefused() {
  const op = opt.only ?? "run";
  const keep = path.join(LR, "out", "serve-refused");
  mkdirSync(keep, { recursive: true });
  const s = await start(["--trace", path.join(keep, `${op}-${opt.arch}.trace`)]);
  await s.open1(folderOf(SERVE1), { out: path.join(lane.tmp, "refused-out"), compilerOptions: "+llvm" });
  const wrong = [];
  const ended = [];
  const bad = refusedText();
  // a step of a round: its exit code, or why it was not carried out; false when the compiler is gone after it
  const step = async (i, what, p, want) => {
    const r = await refusal(p);
    const exit = r.code ?? r.result.exit;
    if (exit !== want) wrong.push([i, what, exit, r.message ?? r.result.message, r.result?.run && printed(r.result.run)]);
    if ((await s.status()).state === "open") return true;
    ended.push([i, what, s.events().filter((e) => e.event === "compilerEnded").at(-1).why]);
    await s.open1(folderOf(SERVE1), { out: path.join(lane.tmp, "refused-out"), compilerOptions: "+llvm" });
    return false;
  };
  for (let i = 0; i < Number(opt.count); i++) {
    if (!(await step(i, "the edit to refused code", s.edit(edits1({ "Helper.twin": bad })), 0))) continue;
    if (op !== "edit") await step(i, op, s[op](), 5);
    if (!(await step(i, "the edit to right code", s.edit(edits1({ "Helper.twin": word(`marker-${i % 2 ? "bravo" : "delta"}`) })), 0))) continue;
    await step(i, "the run of right code", s.run(), 0);
  }
  fact(`${op}: rounds that went wrong, of ${opt.count}`, wrong.length);
  for (const w of wrong.slice(0, 20)) fact("wrong", w);
  // the refused build ends the compiler each time, and nothing else does
  check("every round was right", wrong.length === 0, wrong.length);
  check("the compiler was ended by each refusal alone", ended.length === (op === "edit" ? 0 : Number(opt.count)) && ended.every(([, what, why]) => what === op && (why === "failed" || why === "crash")), [...new Set(ended.map((x) => x.slice(1).join(": ")))]);
  await end(s, "refused");
}

// ---- long -----------------------------------------------------------------------------------------------------------------------

async function groupLong() {
  const cycle = [
    { "Helper.twin": helperError },
    { "Helper.twin": helper, "Gen.twin": generic },
    { "Gen.twin": gen, "Helper.twin": helperRenamed },
    { "Helper.twin": helper },
    { "Gen.twin": generic },
    { "Gen.twin": gen },
  ];
  const state = {};
  const want = [];
  for (const c of cycle) {
    Object.assign(state, c);
    want.push(await truth(SERVE1, state));
  }
  const run = await truth(SERVE1, state, "run");
  const s = await start();
  const o = await s.open1(folderOf(SERVE1), { out: path.join(lane.tmp, "long-out") });
  const n = Math.floor(Number(opt.count) / cycle.length) * cycle.length;
  const ms = [];
  const memory = [o.memoryKb];
  let good = 0;
  let runs = 0;
  let goodRuns = 0;
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    const e = await s.edit(edits1(cycle[i % cycle.length]));
    const t = want[i % cycle.length];
    if (e.exit === t.exit && same(e.rows, t.rows)) good++;
    else check(`edit ${i}`, false, { got: e, want: t.rows });
    ms.push(e.ms);
    if (i % 48 === 47) {
      const r = await s.run();
      runs++;
      if (r.exit === 0 && same(printed(r.run), printed(run.run))) goodRuns++;
      else check(`the run after edit ${i}`, false, { exit: r.exit, message: r.message, out: r.run.output });
    }
    if (i % Math.floor(n / 10) === 0) memory.push(e.memoryKb);
  }
  check("every edit's rows were right", good === n, `${good} of ${n}`);
  check("every run was right", goodRuns === runs, `${goodRuns} of ${runs}`);
  fact("from the request to the rows, ms", spread(ms));
  fact("the whole, s", Math.round((performance.now() - t0) / 1000));
  fact("the compiler's memory, MB, from the open on", memory.map((k) => Math.round(k / 1024)));
  await end(s, "long");
}

// ---- links ----------------------------------------------------------------------------------------------------------

async function groupLinks() {
  const home = path.join(lane.tmp, "links");
  const tree = path.join(home, "tree");
  cpSync(SERVE1, tree, { recursive: true });
  const disk = path.join(home, "ext", "Helper.twin");
  mkdirSync(path.dirname(disk), { recursive: true });
  writeFileSync(disk, readFileSync(path.join(tree, "Sources", "Helper.twin")));
  writeFileSync(path.join(tree, ".links"), "Sources/Helper.twin\t\\ext\\Helper.twin\r\n");
  const project = path.join(home, "Linked.twinproj");
  importProject(project, tree);
  const outDir = path.join(lane.tmp, "links-out");
  const first = (r) => (r.run ? printed(r.run)[0] : `exit ${r.exit}: ${r.message}`);

  // the file on disk, not the text the project was made from
  writeFileSync(disk, word("marker-disk"));
  const s = await start();
  const o = await s.open1(project, { out: outDir });
  const at = (o.sources ?? []).find((f) => /\/Helper\.twin$/.test(f));
  check("open: a clean compile, and the linked file is a source", o.exit === 0 && !!at, { exit: o.exit, message: o.message, sources: o.sources, rows: o.rows });
  if (!at) return end(s, "links");
  let r = await s.run();
  check("a run prints the word of the file on disk", r.exit === 0 && first(r) === "word marker-disk runs 1", first(r));
  r = await s.run();
  check("the same again: the text sent again is the file's", r.exit === 0 && first(r) === "word marker-disk runs 1", first(r));

  // an edit is not written to the linked file
  const e = await s.edit({ [at]: word("marker-edit") });
  r = await s.run();
  check("an edit of the linked file: the run has it", e.exit === 0 && r.exit === 0 && first(r) === "word marker-edit runs 1", [e.exit, first(r)]);
  check("and the file on disk is as it was", readFileSync(disk, "utf8") === word("marker-disk") && same((await s.status()).edited, [at]), (await s.status()).edited);
  const back = await s.edit({ [at]: word("marker-disk") });
  check("the text as it was loaded: no longer edited", back.exit === 0 && same((await s.status()).edited, []), (await s.status()).edited);

  // a change on disk while the project is open: what the next build has is the compiler's own business
  writeFileSync(disk, word("marker-later"));
  r = await s.run();
  fact("a run right after the file changed on disk prints", first(r));
  const o2 = await s.open1(project, { out: outDir });
  r = await s.run();
  check("an open after it has the file's text", o2.exit === 0 && r.exit === 0 && first(r) === "word marker-later runs 1", first(r));

  // the file gone
  rmSync(disk);
  const o3 = await s.open1(project, { out: outDir });
  check("an open with the linked file gone: compile errors, and the compiler goes on", o3.exit === 1 && (await s.status()).state === "open", { exit: o3.exit, message: o3.message, rows: (o3.rows ?? []).slice(0, 3), sources: o3.sources });
  if (o3.exit === 1) {
    // an edit of it is refused, with the other edits of the request, and the compiler goes on (contract 55)
    const startAt = o3.sources.find((f) => /\/Startup\.twin$/.test(f));
    const e3 = await refusal(s.edit({ [startAt]: swap(startup, "' AFTER", "Debug.Print 1"), [at]: word("marker-given") }));
    const st = await s.status();
    check("an edit of the missing file: the error noText, nothing sent, and the compiler goes on", e3.code === "noText" && e3.message.includes(at) && st.state === "open" && same(st.edited, []), [e3, st]);
    check("and the file is still gone", !existsSync(disk));
    const e4 = await s.edit({ [startAt]: startup });
    check("an edit of another file after it", e4.exit === 1 && e4.rows.some((row) => /TB5261/.test(row)), e4);
  }
  await end(s, "links");
}

if (opt.hold) await hold();
try {
  await { ops: groupOps, ends: groupEnds, edits: groupEdits, runs: groupRuns, big: groupBig, corpus: groupCorpus, broken: groupBroken, llvm: groupLlvm, refused: groupRefused, long: groupLong, links: groupLinks }[group]();
} catch (e) {
  check("the group ran to its end", false, e.stack);
} finally {
  const left = await processesUnder(lane.root);
  if (left.length) await killPids(left.map((p) => p.pid));
  for (const d of laneFolders(LANE, process.pid, 1)) rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
console.log(failed ? `${failed} check(s) failed` : "every check passed");
process.exit(failed ? 1 : 0);
