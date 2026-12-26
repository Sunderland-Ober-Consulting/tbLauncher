// The probe behind `tblaunch serve` (plan/PLAN-phase6-channel.md, step 4): one compiler kept open, with no IDE, is given
// edits that are never saved, builds and runs. jobs/serve-probe.job.json runs it.
//
//   node serve-probe.mjs source <dir>
//       a copy of src/launcher in <dir>/launcher with SessionPart.twin and ServeProbe.twin added, for build.mjs --src
//   node serve-probe.mjs <group> --exe <the probe's tblaunch.exe> --truth <tblaunch.exe> --arch win32|win64 --out <dir>
//       [--count <n>] [--observe <ms>] [--big <dir>/launcher] [--loop spin|events|sleep]
//
// The groups: edits (each kind of edit once, with its events), builds (two and more builds and runs in one compiler),
// stress (--count edits, each read by the settle rule and then watched --observe ms for anything late), long (--count
// edits and a build and run every 50, with the compiler's memory), big (edits of tblaunch's own sources), llvm (builds
// with --llvm, then with an attribute an edit adds), busy (an edit and a build while a [RunAfterBuild] procedure runs),
// lf (texts with bare line feeds, edited and on disk), form (the install's _Standard EXE template, its form edited too),
// dll (the _ActiveX DLL template, built again and again, registered nowhere).
//
// What an edit must give is what `tblaunch compile` of --truth gives for the same texts in a folder, and what a build
// must give is what its `run` gives. The program's lines are kept in <out>/<group>-<arch>.jsonl. A check that fails says
// FAIL and the run goes on; exit 1 when one did. An open question's answer is a line that begins with "fact".

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { LR, installExe, killPids, laneFolders, makeLanes, median, processesUnder, runTblaunch, startTblaunch, useTblaunch } from "../../phase2/lib.mjs";
import { docsImport } from "../../tools/docs-root.mjs";

const { unpackProject } = await docsImport("scripts/lib/tb-project.mjs");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const crlf = (s) => s.replace(/\r?\n/g, "\r\n");

// ---- the changed copy -----------------------------------------------------------------------------------

function makeSource(dir) {
  const from = path.join(LR, "src", "launcher");
  const to = path.join(dir, "launcher");
  cpSync(from, to, { recursive: true });
  // the includes are relative to src/launcher
  const json = path.join(to, "tBLaunch.json");
  const doc = JSON.parse(readFileSync(json, "utf8"));
  doc.include = doc.include.map(([input, dest]) => [path.resolve(from, input), dest]);
  writeFileSync(json, JSON.stringify(doc, null, "\t"));
  cpSync(path.join(HERE, "ServeProbe.twin"), path.join(to, "Sources", "ServeProbe.twin"));
  const file = path.join(to, "Sources", "Session.twin");
  let text = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const put = (anchor, replacement) => {
    if (text.split(anchor).length !== 2) throw new Error(`Session.twin has not exactly one ${JSON.stringify(anchor)}`);
    text = text.replace(anchor, () => replacement);
  };
  const head = (line, added) => put(`${line}\n`, `${line}\n        ${added}\n`);
  put(
    "        If rExit = 0 And oBuild Then RunBuild\n",
    '        If Len(Environ$("LR_SERVEPROBE")) > 0 And (rExit = 0 Or rExit = 1) Then\n            SpMain\n            Exit Sub\n        End If\n        If rExit = 0 And oBuild Then RunBuild\n',
  );
  head("    Private Sub LanguageItem(ByVal It As CodecItem)", "If spOn Then SpLanguage It");
  head("    Private Sub DebuggerItem(ByVal It As CodecItem)", "If spOn Then SpDebugger It");
  head("    Private Sub RootPush(ByVal Code As Long, ByRef Payload() As Byte)", 'If spOn Then SpEvent "push", ",""code"":" & CStr(Code)');
  const part = readFileSync(path.join(HERE, "SessionPart.twin"), "utf8").replace(/\r\n/g, "\n");
  const end = text.lastIndexOf("End Module");
  text = `${text.slice(0, end)}${part}${text.slice(end)}`;
  writeFileSync(file, crlf(text));
  console.log(`the changed copy: ${to}`);
}

const [verb, ...argv] = process.argv.slice(2);
if (verb === "source") {
  makeSource(path.resolve(argv[0]));
  process.exit(0);
}

const { values: opt } = parseArgs({
  args: argv,
  options: {
    exe: { type: "string" },
    truth: { type: "string" },
    arch: { type: "string", default: "win32" },
    out: { type: "string" },
    count: { type: "string", default: "200" },
    observe: { type: "string", default: "100" },
    big: { type: "string" },
    loop: { type: "string", default: "spin" }, // busy: what the procedure's loop does
  },
});
const GROUPS = ["edits", "builds", "stress", "long", "big", "llvm", "busy", "lf", "form", "dll"];
const TEMPLATES = { form: "_Standard EXE", dll: "_ActiveX DLL" };
if (!GROUPS.includes(verb) || !opt.exe || !opt.truth || !opt.out) {
  console.error(`usage: serve-probe.mjs ${GROUPS.join("|")} --exe <exe> --truth <exe> --out <dir> [--arch win32|win64]`);
  process.exit(2);
}

const GROUP = `${verb}${verb === "busy" ? `-${opt.loop}` : ""}-${opt.arch}`;
const LANE = `lr-serve-${GROUP}`;
const out = path.resolve(opt.out);
mkdirSync(out, { recursive: true });
const [lane] = makeLanes(installExe(), LANE, process.pid, 1);
const texts = path.join(lane.tmp, "texts");
mkdirSync(texts, { recursive: true });

// ---- the texts ------------------------------------------------------------------------------------------

/** The install's template of that name, unpacked into the lane's temp folder. */
function template(name) {
  const from = path.join(path.dirname(installExe()), "projects", name);
  const to = path.join(lane.tmp, "template");
  unpackProject(path.join(from, readdirSync(from).find((f) => f.endsWith(".twinproj"))), to);
  return to;
}

const SERVE1 = !["big", ...Object.keys(TEMPLATES)].includes(verb);
const PROJECT = verb === "big" ? path.resolve(opt.big) : SERVE1 ? path.join(LR, "projects", "serve1", "src") : template(TEMPLATES[verb]);
const NAME = JSON.parse(readFileSync(path.join(PROJECT, "Settings"), "utf8").replace(/^\u{FEFF}/u, ""))["project.name"];
const source = (f) => crlf(readFileSync(path.join(PROJECT, "Sources", f), "utf8"));
const swap = (text, from, to) => {
  if (text.split(from).length !== 2) throw new Error(`not exactly one ${JSON.stringify(from)}`);
  return text.replace(from, () => to);
};

let failed = 0;
let lateStarts = 0; // edits whose compilationStarted was read after the rule said done
const check = (what, ok, o) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${o === undefined ? "" : ` ${JSON.stringify(o)}`}`);
  return ok;
};
const fact = (what, o) => console.log(`fact ${what}${o === undefined ? "" : ` ${JSON.stringify(o)}`}`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sha = (b) => createHash("sha1").update(b).digest("hex").slice(0, 12);


let scripts = 0; // how many scripts this group has made: the kept files' names
let extra = []; // more options of the build and run verbs, the truth's too
// A script of steps. `state` holds each file's text as the compiler should have it after the steps so far.
class Script {
  /** `loaded`: the texts on disk where they are not the project's own. */
  constructor(loaded = {}) {
    scripts++;
    this.state = { ...loaded };
    this.version = {};
    this.steps = [];
    this.info = [];
  }
  /** An edit is [file, text, version, the text on disk it stands for where that is another]. */
  put(label, edits, o = {}) {
    const list = [];
    for (const [f, text, version, disk] of edits) {
      this.state[f] = disk ?? text;
      this.version[f] = version ?? (this.version[f] ?? 1) + 1;
      const file = path.join(texts, `${sha(text)}.txt`);
      if (!existsSync(file)) writeFileSync(file, text);
      for (const e of list) if (e.name === f) e.last = 0;
      list.push({ name: f, uri: `twinbasic:/${NAME}/Sources/${f}`, file, version: this.version[f], empty: text ? 0 : 1, last: 1 });
    }
    return this.#add({ op: "edit", edits: list, ...o }, label);
  }
  build(label, o = {}) {
    return this.#add({ op: "build", keep: path.join(out, `${GROUP}-${scripts}-${this.steps.length}.${verb === "dll" ? "dll" : "exe"}`), ...o }, label);
  }
  /** A doBuild whose procedure is still running when the next step comes. */
  start(label, o = {}) {
    return this.#add({ op: "start", events: 1, ...o }, label);
  }
  debug(label, command, args = {}, o = {}) {
    return this.#add({ op: "debug", command, arguments: args, ...o }, label);
  }
  #add({ known, refused, ...step }, label) {
    this.steps.push(step);
    this.info.push({ label, known, refused, state: { ...this.state } });
    return this;
  }
}

let runs = 0;
async function runTb(exe, args, env = {}) {
  useTblaunch(exe);
  return runTblaunch(args, { tag: `${GROUP}-${runs++}`, env: { ...lane.env, ...env } });
}

/** A folder holding the project with these texts, under a name of its own folder: the rows name the project, not the folder. */
function folderOf(state, name) {
  const dir = path.join(lane.tmp, name, "serve");
  rmSync(path.dirname(dir), { recursive: true, force: true });
  cpSync(PROJECT, dir, { recursive: true });
  for (const [f, text] of Object.entries(state)) writeFileSync(path.join(dir, "Sources", f), text);
  return dir;
}

/** The procedure's own lines: those after the Executing line (the linker's name a folder of the run). */
const printed = (lines) => (lines ?? []).slice((lines ?? []).findIndex((l) => l.startsWith("[BUILD] Executing")) + 1);

const truths = new Map();
/**
 * What the checked tblaunch says of these texts on disk: { exit, rows, counts } and, for a run (`build` true) or a build
 * ("build"), the lines and the exe.
 */
async function truth(state, build) {
  const key = `${build}:${build ? extra.join(" ") : ""}:${sha(JSON.stringify(Object.entries(state).sort()))}`;
  if (!truths.has(key)) {
    const dir = folderOf(state, "truth");
    const exeDir = path.join(lane.tmp, "truth-out");
    const args = build === "build" ? ["build", dir, "--out", exeDir, ...extra] : build ? ["run", dir, "--no-wrap", "--out", exeDir, ...extra] : ["compile", dir];
    const r = await runTb(opt.truth, [...args, "--arch", opt.arch, "--ide", lane.exe, "--json"]);
    const run = JSON.parse(r.stdout).runs[0];
    const exe = build && run.built && existsSync(run.built) ? readFileSync(run.built) : null;
    truths.set(key, { exit: run.exit, message: run.message, rows: run.rows, counts: run.counts, out: printed(run.run?.output), exe });
  }
  return truths.get(key);
}

/** Runs the script in one compiler; gives { open, steps: [{ events, ...the step's line }], ended }. */
async function serve(script, dir, runVerb) {
  const before = hashTree(dir);
  const file = path.join(lane.tmp, "steps.json");
  writeFileSync(file, JSON.stringify({ steps: script.steps }));
  const exeDir = path.join(lane.tmp, "serve-out");
  const args = runVerb === "build" ? ["build", dir, "--out", exeDir, ...extra] : runVerb ? ["run", dir, "--no-wrap", "--out", exeDir, ...extra] : ["compile", dir];
  const r = await runTb(opt.exe, [...args, "--arch", opt.arch, "--ide", lane.exe, "--json"], { LR_SERVEPROBE: file });
  writeFileSync(path.join(out, `${GROUP}${scripts > 1 ? `-${scripts}` : ""}.jsonl`), r.stdout);
  if (r.stderr.trim()) console.log(`standard error: ${r.stderr.trim().slice(0, 1500)}`);
  const res = { open: null, steps: [], ended: null };
  let events = [];
  for (const line of r.stdout.split(/\r?\n/).filter((l) => l.startsWith('{"sp":'))) {
    const o = JSON.parse(line);
    if (o.sp === "open") res.open = o;
    else if (o.sp === "ended") res.ended = o;
    else if (o.sp === "ev") events.push(o);
    else {
      res.steps.push({ ...o, events });
      events = [];
    }
  }
  const last = r.stdout.trim().split(/\r?\n/).at(-1);
  res.last = last?.startsWith('{"contractVersion"') ? JSON.parse(last).runs[0] : null;
  check("every step was carried out", res.steps.length === script.steps.length && !res.ended, { steps: res.steps.length, of: script.steps.length, ended: res.ended ?? undefined, code: r.code });
  check("Shutdown ended the compiler with code 0", res.last?.exited?.code === 0, res.last?.notes);
  check("the project on disk is as it was", hashTree(dir) === before);
  return res;
}

function hashTree(dir) {
  const h = createHash("sha1");
  for (const e of readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())) h.update(e.name).update(readFileSync(path.join(e.parentPath, e.name)));
  return h.digest("hex");
}

/** An edit's step against the truth: its rows at the moment the rule said done. */
async function judge(step, info, quiet = false) {
  const t = await truth(info.state, false);
  const ok = step.settle === "idle" && same(step.rows, t.rows) && same(step.counts, t.counts);
  // an idle compiler can hold a compilationStarted back, as it can a `threads` reply: it changes no row, so it is counted apart
  const late = step.latePubs === undefined ? 0 : step.latePubs - step.pubs;
  if (step.lateStarts > step.starts) lateStarts++;
  if (!quiet || !ok || late) check(`${step.index} ${info.label}`, ok && late === 0, ok ? { settleMs: step.settleMs, replyMs: step.replyMs, starts: step.starts, pubs: step.pubs, checks: step.checks, late } : { settle: step.settle, got: step.rows, want: t.rows, late });
  return ok && late === 0;
}

const spread = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return { median: median(xs), p95: s[Math.floor(s.length * 0.95)], max: s.at(-1) };
};

// ---- the groups -----------------------------------------------------------------------------------------

const startup = SERVE1 ? source("Startup.twin") : "";
const helper = SERVE1 ? source("Helper.twin") : "";
const gen = SERVE1 ? source("Gen.twin") : "";
const word = (w) => swap(helper, "marker-alpha", w);
const helperError = !SERVE1 ? "" : swap(helper, 'Word = "marker-alpha"', "Word = NotDeclared");
const helperRenamed = !SERVE1 ? "" : swap(helper, "Function Word()", "Function Renamed()");
const generic = !SERVE1 ? "" : swap(gen, "' CALL", "Set m = Larger(Of Collection)(c1, c2)");

async function groupEdits() {
  const s = new Script();
  const o = { events: 1, observe: 1000 };
  s.put("the text as it was loaded", [["Helper.twin", helper]], o);
  s.put("an error", [["Helper.twin", helperError]], o);
  s.put("the same text again, a new version", [["Helper.twin", helperError]], o);
  s.put("the same text and the same version", [["Helper.twin", helperError, s.version["Helper.twin"]]], o);
  s.put("the error taken out", [["Helper.twin", helper]], o);
  s.put("a comment only", [["Helper.twin", `${helper}' a comment, not ASCII: \u{E9}\u{4E2D}\u{1F600}\r\n`]], o);
  s.put("an error the edit makes in another file", [["Helper.twin", helperRenamed]], o);
  s.put("two edits of one file at once, the second right", [["Helper.twin", helperError], ["Helper.twin", helper]], o);
  s.put("two edits of one file at once, the second wrong", [["Helper.twin", helper], ["Helper.twin", helperError]], o);
  s.put("two files at once", [["Helper.twin", helper], ["Startup.twin", swap(startup, "' AFTER", "NoSuchProcedure")]], o);
  s.put("a generic's body, published late", [["Gen.twin", generic]], o);
  s.put("the generic's caller alone put right", [["Gen.twin", gen]], o);
  s.put("an empty file", [["Gen.twin", ""]], o);
  s.put("a lower version than the last", [["Gen.twin", gen, 1]], o);
  s.put("ten edits at once", Array.from({ length: 10 }, (_, i) => ["Helper.twin", i % 2 ? helper : helperError]), o);
  s.put("everything as it was loaded", [["Helper.twin", helper], ["Startup.twin", startup], ["Gen.twin", gen]], o);
  const r = await serve(s, folderOf({}, "serve"), false);
  fact("open, from the start to the first compile's end", { ms: r.open?.ms });
  for (const [i, step] of r.steps.entries()) {
    await judge(step, s.info[i]);
    // the order of what came, and whether the page's own rule (every source since the latest start) would have seen it
    console.log(`       ${step.events.map((e) => `${e.ms} ${e.kind === "publish" ? `pub ${e.uri.split("/").at(-1)} v${e.docVersion} e${e.errors}` : e.kind === "debugger" ? e.name.replace(/^event /, "") + (/"compileId":"?([0-9a-fA-F]+)/.exec(e.text)?.[1] ?? "") : `${e.kind}${e.error ? " ERROR" : ""}${e.code ?? ""}`}`).join(" | ")}`);
    const at = step.events.findLastIndex((e) => e.kind === "debugger" && e.name === "event compilationStarted");
    const since = new Set(step.events.slice(at + 1).filter((e) => e.kind === "publish").map((e) => e.uri));
    const sources = 3;
    fact(`"every source since the latest start" ${at < 0 ? "has no start to count from" : since.size >= sources ? "would see it" : `would wait for ever (${since.size} of ${sources})`}`);
  }
}

async function groupBuilds() {
  const s = new Script();
  const o = { events: 1, observe: 500 };
  const err = swap(startup, "' AFTER", "Err.Raise 5");
  s.build("a build of the project as loaded", o);
  // known: what differs from a build from disk, found here on BETA 1063
  s.build("the same again, nothing edited", { ...o, known: "the module variables are the last run's" });
  s.put("the same text again", [["Helper.twin", helper]], o);
  s.build("a build after the same text was sent again", o);
  s.put("an edit never saved", [["Helper.twin", word("marker-bravo")]], o);
  s.build("a build of text never saved", o);
  s.put("another edit", [["Helper.twin", word("marker-charlie")]], o);
  s.build("a build after a second edit", o);
  s.put("an error", [["Helper.twin", helperError]], o);
  s.put("the error put right", [["Helper.twin", word("marker-delta")]], o);
  s.build("a build after an error was put right", o);
  s.put("a procedure that raises an error", [["Startup.twin", err]], o);
  s.build("a run an unhandled error ends", o);
  s.debug("terminate", "terminate", { threadId: -1 }, o);
  s.build("a build after an unhandled error and terminate", { ...o, known: "the module variables are the last run's" });
  s.debug("terminateMainThreadIfBusy", "terminateMainThreadIfBusy", {}, o);
  s.build("a build after an unhandled error and terminateMainThreadIfBusy", { ...o, known: "the main thread is busy: no build" });
  s.put("the same text, sent while the run is stopped", [["Startup.twin", err]], o);
  s.build("a build after an unhandled error and an edit", o);
  s.put("the procedure put right", [["Startup.twin", startup]], o);
  s.build("a build after the unhandled errors", o);
  s.put("a procedure that runs End", [["Startup.twin", swap(startup, "' AFTER", "End")]], o);
  s.build("a run End ends", o);
  s.put("the procedure put right again", [["Startup.twin", startup], ["Helper.twin", word("marker-echo")]], o);
  s.build("a build after End", o);
  const r = await serve(s, folderOf({}, "serve"), true);
  for (const [i, step] of r.steps.entries()) {
    const info = s.info[i];
    if (step.op === "debug") {
      fact(info.label, { answered: step.answered, ms: step.answerMs, starts: step.starts });
      console.log(`       ${step.events.map((e) => `${e.ms} ${e.name ?? e.kind} ${(e.text ?? "").slice(0, 160)}`).join(" | ")}`);
      continue;
    }
    if (step.op === "edit") {
      await judge(step, info);
      continue;
    }
    const t = await truth(info.state, true);
    const exe = step.kept ? readFileSync(s.steps[i].keep) : null;
    if (info.known) {
      const differs = !same(printed(step.out), t.out);
      check(`${i} ${info.label}: still so: ${info.known}`, differs, { exit: step.exit, message: step.message, out: printed(step.out), all: step.exit ? step.out : undefined });
      continue;
    }
    const marker = /marker-\w+/.exec(info.state["Helper.twin"] ?? helper)[0];
    const others = ["alpha", "bravo", "charlie", "delta", "echo"].map((w) => `marker-${w}`).filter((w) => w !== marker);
    const has = (w) => !!exe?.includes(Buffer.from(w, "utf16le"));
    if (exe) {
      const said = path.join(lane.tmp, "said.txt");
      rmSync(said, { force: true });
      const x = await runTb(s.steps[i].keep, [], { LR_SERVE_FILE: said });
      const text = existsSync(said) ? readFileSync(said, "utf8").trim() : null;
      check(`${i} ${info.label}: the exe runs the edited code`, text === `${marker} 4`, { text, code: x.code });
    }
    check(`${i} ${info.label}: what it printed`, same(printed(step.out), t.out), { exit: step.exit, buildMs: step.buildMs, wholeMs: step.wholeMs, rule: step.rule, replied: step.replied, pushed: step.pushed, out: printed(step.out), ...(same(printed(step.out), t.out) ? {} : { want: t.out }) });
    check(`${i} ${info.label}: the exit code and the message`, step.exit === t.exit && step.message === (t.message ?? ""), step.exit === t.exit ? step.message : { got: [step.exit, step.message], want: [t.exit, t.message] });
    check(`${i} ${info.label}: the exe has the edited text and no older one`, has(marker) && !others.some(has), { marker, others: others.filter(has) });
    let differ = null;
    if (exe && t.exe) {
      differ = Math.abs(exe.length - t.exe.length);
      for (let k = 0; k < Math.min(exe.length, t.exe.length); k++) if (exe[k] !== t.exe[k]) differ++;
    }
    fact("the exe against a build from disk", { bytes: exe?.length, truth: t.exe?.length, differ });
    console.log(`       ${step.events.filter((e) => e.kind !== "debugger" || !e.name.includes("output")).map((e) => `${e.ms} ${e.kind === "debugger" ? e.name.replace(/^event /, "") : e.kind}${e.code ?? ""}`).join(" | ")}`);
  }
  const [a, b] = [(await truth({}, true)).exe, (await truth({ "Helper.twin": helper }, true)).exe];
  if (a && b) fact("two builds of one text, each in a compiler of its own", { bytes: [a.length, b.length], differ: a.reduce((n, x, k) => n + (x === b[k] ? 0 : 1), 0) });
  if (r.open) fact("the compiler's memory, from the open to each step", [r.open, ...r.steps].map((x) => x.privateKb));
  for (let i = 0; i < s.steps.length; i++) if (s.steps[i].keep) rmSync(s.steps[i].keep, { force: true });
}

// Texts that differ in their rows, so that a rule that reads too early or too late is seen in them.
const cycle = [
  ["an error", [["Helper.twin", helperError]]],
  ["a generic's body", [["Helper.twin", helper], ["Gen.twin", generic]]],
  ["another file's error", [["Gen.twin", gen], ["Helper.twin", helperRenamed]]],
  ["clean", [["Helper.twin", helper]]],
  ["a generic's body alone", [["Gen.twin", generic]]],
  ["clean again", [["Gen.twin", gen]]],
  ["two at once", [["Helper.twin", helperError], ["Helper.twin", helper], ["Gen.twin", generic]]],
  ["clean at the end", [["Gen.twin", gen]]],
];

async function groupStress() {
  const s = new Script();
  const n = Number(opt.count);
  for (let i = 0; i < n; i++) s.put(cycle[i % cycle.length][0], cycle[i % cycle.length][1], { observe: Number(opt.observe) });
  const r = await serve(s, folderOf({}, "serve"), false);
  let good = 0;
  for (const [i, step] of r.steps.entries()) if (await judge(step, s.info[i], true)) good++;
  check("every edit's rows were right when the rule said done, and nothing came late", good === n, { good, of: n });
  fact("from the edit to its rows, ms", spread(r.steps.map((x) => x.settleMs)));
  fact("from the edit to its reply, ms", spread(r.steps.map((x) => x.replyMs)));
  fact("looks at the compiler for each edit", spread(r.steps.map((x) => x.checks)));
}

async function groupLong() {
  const s = new Script();
  const n = Number(opt.count);
  for (let i = 0; i < n; i++) {
    s.put(cycle[i % cycle.length][0], cycle[i % cycle.length][1]);
    if (i % 48 === 47) s.build("a build and a run");
  }
  for (const x of s.steps) delete x.keep;
  const r = await serve(s, folderOf({}, "serve"), true);
  let good = 0;
  const edits = r.steps.filter((x) => x.op === "edit");
  for (const step of edits) if (await judge(step, s.info[step.index], true)) good++;
  check("every edit's rows were right", good === n, { good, of: n });
  const builds = r.steps.filter((x) => x.op === "build");
  const want = builds[0]?.out;
  check("every build ran and printed the same", builds.length > 0 && builds.every((b) => b.exit === 0 && same(b.out, want)), { builds: builds.length, out: want });
  const tenth = Math.floor(edits.length / 10);
  for (let i = 0; i < 10; i++) {
    const part = edits.slice(i * tenth, (i + 1) * tenth);
    const b = builds.filter((x) => x.index >= part[0].index && x.index <= part.at(-1).index);
    fact(`tenth ${i + 1}`, { edit: spread(part.map((x) => x.settleMs)), buildMs: b.length ? median(b.map((x) => x.buildMs)) : undefined, privateMb: Math.round(part.at(-1).privateKb / 1024), handles: part.at(-1).handles });
  }
  fact("at the open", { privateMb: Math.round((r.open?.privateKb ?? 0) / 1024), handles: r.open?.handles });
}

async function groupBig() {
  const s = new Script();
  const session = source("Session.twin");
  const fmt = source("Fmt.twin");
  const bad = swap(session, "    Public Function FailureMessage() As String", "    Public Function FailureMessage() As Strings");
  const o = { observe: 500 };
  for (let i = 0; i < 8; i++) {
    s.put("Session.twin, a comment", [["Session.twin", `${session}' ${i}\r\n`]], o);
    s.put("Session.twin, an error", [["Session.twin", bad]], o);
    s.put("Session.twin, put right", [["Session.twin", session]], o);
    s.put("Fmt.twin, a comment", [["Fmt.twin", `${fmt}' ${i}\r\n`]], o);
    if (i % 2) s.build("a build");
  }
  for (const x of s.steps) delete x.keep;
  const r = await serve(s, PROJECT, "build");
  const builds = r.steps.filter((x) => x.op === "build");
  check("every build succeeded", builds.length === 4 && builds.every((b) => b.exit === 0), { ms: builds.map((b) => b.buildMs), whole: builds.map((b) => b.wholeMs), messages: builds.map((b) => b.message) });
  fact("open, from the start to the first compile's end", { ms: r.open?.ms, privateMb: Math.round((r.open?.privateKb ?? 0) / 1024) });
  for (const label of new Set(s.info.map((x) => x.label))) {
    const part = r.steps.filter((x) => s.info[x.index].label === label);
    const first = part[0];
    if (!first || first.op !== "edit") continue;
    check(`${label}: settled, and nothing came late`, part.every((x) => x.settle === "idle" && x.latePubs === x.pubs), { settle: spread(part.map((x) => x.settleMs)), reply: spread(part.map((x) => x.replyMs)), starts: first.starts, pubs: first.pubs });
    check(`${label}: the rows are the same each time`, part.every((x) => same(x.rows, first.rows)), { counts: first.counts, firstRows: first.rows.slice(0, 2) });
  }
  check("put right, the rows are those of the open", same(r.steps.filter((x) => x.op === "edit").at(-1)?.rows, r.open?.rows), { counts: r.open?.counts });
  fact("the compiler's memory after each step, MB", r.steps.map((x) => Math.round(x.privateKb / 1024)));
}

// ---- the further groups (what contract 48's draft asks to find out first) --------------------------------

/** The text of an output event, from the 300 characters of its JSON that the probe keeps. */
const outputOf = (e) => (/"output":"((?:[^"\\]|\\.)*)/.exec(e.text)?.[1] ?? "").replace(/\\[rnt]|<[^>]*>/g, " ").trim().slice(0, 90);
const eventLine = (step) =>
  step.events
    .filter((e) => e.name !== "event setBuildProgress")
    .map((e) => `${e.ms} ${e.kind === "debugger" ? e.name.replace(/^event /, "") : e.kind}${e.code ?? ""}${e.error ? " ERROR" : ""}${e.name === "event output" ? ` ${outputOf(e)}` : ""}`)
    .join(" | ");

/** What a built exe writes into the file it is given, or null; ended after 15 s. */
async function exeSays(exe) {
  const said = path.join(lane.tmp, "said.txt");
  rmSync(said, { force: true });
  useTblaunch(exe);
  const p = await startTblaunch([], { tag: `${GROUP}-said-${runs++}`, env: { ...lane.env, LR_SERVE_FILE: said } });
  const timer = setTimeout(() => killPids([p.pid]), 15000);
  await p.finished;
  clearTimeout(timer);
  p.cleanup();
  return existsSync(said) ? readFileSync(said, "utf8").trim() : null;
}

/** A build's step against the truth: its exit code, message and lines, and (`says`) what its exe does. */
async function judgeBuild(step, info, kept, kind, says = true) {
  const t = await truth(info.state, kind);
  const what = `${step.index} ${info.label}`;
  const bytes = step.kept ? readFileSync(kept) : null;
  check(`${what}: the exit code and the message`, step.exit === t.exit && step.message === (t.message ?? ""), step.exit === t.exit ? [step.exit, step.message] : { got: [step.exit, step.message, step.log], want: [t.exit, t.message] });
  // (a refusal's line is printed again and again, not always as often: each line once)
  const lines = (x) => (info.refused ? [...new Set(x)].filter(Boolean) : x);
  const [got, want] = [lines(printed(step.out)), lines(t.out)];
  check(`${what}: what it printed`, same(got, want), same(got, want) ? { buildMs: step.buildMs, out: want } : { got, want });
  if (!kept) return {};
  // (LLVM's file for one text is now and then 512 bytes longer, from disk too: groupLlvm's fact)
  const near = extra.includes("--llvm") ? 512 : 0;
  check(`${what}: a file as from disk`, !!bytes === !!t.exe && Math.abs((bytes?.length ?? 0) - (t.exe?.length ?? 0)) <= near, { bytes: bytes?.length, truth: t.exe?.length });
  if (bytes && t.exe && says) {
    const other = path.join(lane.tmp, "truth.exe");
    writeFileSync(other, t.exe);
    const [a, b] = [await exeSays(kept), await exeSays(other)];
    check(`${what}: the exe does what the one from disk does`, a !== null && a === b, { got: a, want: b });
  }
  return { bytes, truth: t.exe };
}

/** Each step of a script judged: edits by their rows, builds by judgeBuild. */
async function judgeAll(r, s, kind, says = () => true) {
  for (const [i, step] of r.steps.entries()) {
    if (step.op === "edit" && s.info[i].known) {
      const want = (await truth(s.info[i].state, false)).rows;
      check(`${i} ${s.info[i].label}: still so: ${s.info[i].known}`, !same(step.rows, want), { got: step.rows, disk: want });
    } else if (step.op === "edit") await judge(step, s.info[i]);
    else if (step.op === "build") await judgeBuild(step, s.info[i], s.steps[i].keep, kind, says(i));
    else fact(s.info[i].label, { executing: step.executing, startMs: step.startMs, answered: step.answered });
    if (s.steps[i].events) console.log(`       ${eventLine(step)}`);
  }
  for (const x of s.steps) if (x.keep) rmSync(x.keep, { force: true });
}

async function groupLlvm() {
  // as projects/llvm-refused: no row, and a codegen error in the build
  const refused = swap(swap(helper, "Module Helper\r\n", "Module Helper\r\n    Public Type R\r\n        X As Long\r\n        Function Copy() As R\r\n            Copy = Me\r\n        End Function\r\n    End Type\r\n\r\n"), 'Word = "marker-alpha"', 'Dim a As R, b As R\r\n        b = a.Copy()\r\n        Word = "marker-alpha" & b.X');
  // a condition of Debug.Assert is evaluated by the default compiler's run and not by LLVM's (CONTRACT.md 6.5)
  const counted = swap(
    helper,
    '    Public Function Word() As String\r\n        Word = "marker-alpha"\r\n    End Function\r\n',
    '    Private Hits As Long\r\n    Private Function Hit() As Boolean\r\n        Hits = Hits + 1\r\n        Return True\r\n    End Function\r\n\r\n    Public Function Word() As String\r\n        Debug.Assert Hit()\r\n        Word = "marker-alpha hits " & Hits\r\n    End Function\r\n',
  );
  const attribute = swap(counted, "    Public Function Word()", '    [CompilerOptions("+llvm")]\r\n    Public Function Word()');
  const progress = (r) => r.steps.filter((x) => x.op === "build").map((x) => x.events.filter((e) => e.name === "event setBuildProgress").length);
  const o = { events: 1, observe: 300 };
  const quiet = { observe: 300 };
  extra = ["--llvm"];
  const s = new Script();
  s.build("an LLVM build of the project as loaded", o);
  s.put("the same text again", [["Helper.twin", helper]], quiet);
  s.build("an LLVM build after the same text", o);
  s.put("an edit never saved", [["Helper.twin", word("marker-bravo")]], quiet);
  s.build("an LLVM build of text never saved", o);
  s.put("an error", [["Helper.twin", helperError]], quiet);
  s.put("the error put right", [["Helper.twin", word("marker-charlie")]], quiet);
  s.build("an LLVM build after an error was put right", o);
  s.put("code that is refused", [["Helper.twin", refused]], quiet);
  s.build("a build that is refused", { ...o, refused: true });
  s.put("the code put right", [["Helper.twin", word("marker-delta")]], quiet);
  s.build("an LLVM build after a refused one", o);
  for (let i = 0; i < 10; i++) {
    s.put("one of ten edits", [["Helper.twin", word(`marker-${i % 2 ? "echo" : "foxtrot"}`)]], quiet);
    s.build("one of ten LLVM builds");
  }
  const r = await serve(s, folderOf({}, "serve"), true);
  await judgeAll(r, s, true);
  check("the builds that are not refused used LLVM: they sent progress events", progress(r).slice(0, 4).every((n) => n > 0), progress(r));
  fact("the compiler's memory, from the open to each step, MB", [r.open, ...r.steps].map((x) => Math.round((x?.privateKb ?? 0) / 1024)));
  fact("from an edit to its rows, ms", spread(r.steps.filter((x) => x.op === "edit").map((x) => x.settleMs)));
  const sizes = [];
  for (let i = 0; i < 6; i++) {
    truths.clear();
    sizes.push((await truth({}, true)).exe?.length);
  }
  fact("the same text built from disk six times, each in a compiler of its own: bytes", sizes);

  // no option: an edit adds the attribute, which the load did not see
  extra = [];
  const a = new Script();
  a.put("an assertion that counts", [["Helper.twin", counted]], quiet);
  a.build("a build with no LLVM in it", o);
  a.put("an attribute that asks for LLVM", [["Helper.twin", attribute]], quiet);
  a.build("a build after the attribute was added", o);
  a.put("the attribute taken out", [["Helper.twin", counted]], quiet);
  a.build("a build after the attribute was taken out", o);
  const ra = await serve(a, folderOf({}, "serve"), true);
  await judgeAll(ra, a, true);
  const hits = ra.steps.filter((x) => x.op === "build").map((x) => /hits (\d+)/.exec(x.out.join(" "))?.[1]);
  check("the attribute's build alone used LLVM: the assertion was not evaluated", same(hits, ["1", "0", "1"]), hits);
  fact("the attribute's builds: progress events", progress(ra));
}

async function groupBusy() {
  const [name, body] = {
    spin: ["a loop with no DoEvents", ""],
    events: ["a loop with DoEvents", "            DoEvents\r\n"],
    sleep: ["a loop that sleeps", "            Sleep 20\r\n"],
  }[opt.loop];
  const loop = (body, limit = "1.5") =>
    swap(
      swap(startup, "    Private Runs As Long\r\n", '    Private Runs As Long\r\n    Private Declare PtrSafe Sub Sleep Lib "kernel32" (ByVal ms As Long)\r\n'),
      "        ' AFTER\r\n",
      `        Debug.Print "loop begins"\r\n        Dim t0 As Double = Timer\r\n        Do While Timer - t0 < ${limit}\r\n${body}        Loop\r\n        Debug.Print "loop ends"\r\n`,
    );
  const o = { events: 1, observe: 2500 };
  {
    const text = loop(body);
    const s = new Script();
    s.put("the loop", [["Startup.twin", text]]);
    s.build("a build, waited for as the verb waits", { ...o, keep: undefined });
    s.start("a build, left running (1)", { observe: 300 });
    s.put("an edit of another file while it runs", [["Helper.twin", word("marker-bravo")]], o);
    s.build("a build after that", { events: 1, observe: 500 });
    s.start("a build, left running (2)", { observe: 300 });
    s.put("an edit of the running file while it runs", [["Startup.twin", `${text}' edited\r\n`]], o);
    s.start("a build, left running (3)", { observe: 300 });
    s.start("a second build while it runs", o);
    s.start("a build, left running (4)", { observe: 300 });
    s.debug("terminate while it runs", "terminate", { threadId: -1 }, o);
    s.put("the loop taken out", [["Startup.twin", startup]], o);
    s.build("a build at the end", { events: 1, observe: 500 });
    const r = await serve(s, folderOf({}, "serve"), "build");
    const b = r.steps[1];
    const at = (pred) => b?.events.find(pred)?.ms;
    fact(`${name}: the build verb's wait`, { wholeMs: b?.wholeMs, executing: at((e) => e.text?.includes("[BUILD] Executing")), ends: at((e) => e.text?.includes("loop ends")), push236: at((e) => e.kind === "push" && e.code === 236), reply: at((e) => e.name === "resp doBuild"), replied: b?.replied, pushed: b?.pushed });
    await judgeAll(r, s, "build");
  }
  // the checked tblaunch's own build of a procedure that outlives its limit
  {
    const dir = folderOf({ "Startup.twin": loop(body, "6") }, "truth");
    const r = await runTb(opt.truth, ["build", dir, "--out", path.join(lane.tmp, "truth-out"), "--build-timeout", "3", "--arch", opt.arch, "--ide", lane.exe, "--json"]);
    const run = JSON.parse(r.stdout).runs[0];
    fact(`${name} for 6 s, the installed build with a limit of 3 s`, { exit: run.exit, message: run.message, built: !!run.built, phases: run.phases, exited: run.exited, notes: run.notes });
  }
}

async function groupLf() {
  const lf = (x) => x.replace(/\r\n/g, "\n");
  const long = swap(helper, 'Word = "marker-alpha"', 'Word = "marker-" & _\r\n            "bravo"');
  const wrong = swap(long, '"bravo"', '"bravo" & NotDeclared');
  const o = { events: 1, observe: 500 };
  // how impexp packs a folder: a line feed with no return before it gets one, in a .twin, .bas or .cls file; a lone return stays
  const asPacked = (x) => x.replace(/(?<!\r)\n/g, "\r\n");
  const sent = (f, disk) => [f, asPacked(disk), undefined, disk];
  const known = "the compiler misreads a bare line feed";
  const mixed = lf(wrong).replace("\n", "\r\n");
  const s = new Script();
  s.put("CRLF, an error", [["Helper.twin", wrong]], o);
  s.put("bare LF, the same error, sent as it is", [["Helper.twin", lf(wrong)]], { ...o, known });
  s.put("bare LF, put right, sent as it is", [["Helper.twin", lf(long)]], { ...o, known });
  s.put("CRLF and LF in one file, sent as it is", [["Helper.twin", mixed]], { ...o, known });
  s.put("bare LF, the same error, converted", [sent("Helper.twin", lf(wrong))], o);
  s.put("CRLF and LF in one file, converted", [sent("Helper.twin", mixed)], o);
  s.put("bare LF, put right, converted", [sent("Helper.twin", lf(long))], o);
  s.build("a build of a text with bare LF, converted", o);
  s.put("bare LF, every file, converted", [sent("Helper.twin", lf(long)), sent("Startup.twin", lf(startup)), sent("Gen.twin", lf(gen))], o);
  s.build("a build of a project with bare LF, converted", o);
  s.put("bare CR, the same error, sent as it is", [["Helper.twin", lf(wrong).replace(/\n/g, "\r")]], o);
  s.put("a generic's body, bare LF, converted", [["Helper.twin", helper], sent("Gen.twin", lf(generic))], o);
  s.put("CRLF again", [["Startup.twin", startup], ["Gen.twin", gen]], o);
  s.build("a build after CRLF came back", o);
  const r = await serve(s, folderOf({}, "serve"), true);
  await judgeAll(r, s, true);
  check("an error's row is the same with LF converted as with CRLF", same(r.steps[0]?.rows, r.steps[4]?.rows), r.steps[4]?.rows);

  const loaded = { "Helper.twin": lf(wrong), "Startup.twin": lf(startup), "Gen.twin": lf(gen) };
  const d = new Script(loaded);
  d.put("loaded with LF, the same text again, converted", [sent("Helper.twin", lf(wrong))], o);
  d.put("loaded with LF, edited with CRLF", [["Helper.twin", long]], o);
  d.build("a build of a project loaded with LF", o);
  d.put("loaded with LF, edited with LF, converted", [sent("Helper.twin", lf(helper))], o);
  d.build("a build of it, edited with LF", o);
  const rd = await serve(d, folderOf(loaded, "serve"), true);
  check("loaded with LF, the open's rows are compile's", same(rd.open?.rows, (await truth(loaded, false)).rows), rd.open?.rows);
  await judgeAll(rd, d, true);
}

async function groupForm() {
  const form = source("Form1.twin");
  const code = (w, body = "") =>
    swap(form, "    Sub New()\r\n", `    Private Sub Form_Load()\r\n        Dim path As String = Environ$("LR_SERVE_FILE")\r\n        If Len(path) > 0 Then\r\n            Open path For Output As #1\r\n            Print #1, "${w} " & Me.Caption${body}\r\n            Close #1\r\n        End If\r\n        End\r\n    End Sub\r\n\r\n    Sub New()\r\n`);
  const design = JSON.parse(source("Form1.tbform").replace(/^\u{FEFF}/u, ""));
  const designed = (change) => {
    const d = structuredClone(design);
    change(d[0]);
    return crlf(JSON.stringify(d, null, "\t"));
  };
  const caption = designed((f) => {
    f.Caption = "Edited";
  });
  const box = designed((f) => {
    f._children = [{ _className: "TextBox", _clsid: "{33AD4EE0-6699-11CF-B70C-00AA0060D393}", Name: "Text1", Left: 10, Top: 10, Width: 100, Height: 20, Index: -1, TabIndex: 0, Text: "box" }];
  });
  const o = { events: 1, observe: 500 };
  const s = new Script();
  s.build("a build of the template", o);
  s.put("code in the form", [["Form1.twin", code("marker-alpha")]], o);
  s.build("a build with that code", o);
  s.put("an error in the form", [["Form1.twin", code("marker-alpha", " & NotDeclared")]], o);
  s.put("put right, another text", [["Form1.twin", code("marker-bravo")]], o);
  s.build("a build after an error was put right", o);
  s.put("the form file: another caption, bare LF", [["Form1.tbform", caption.replace(/\r\n/g, "\n")]], o);
  s.build("a build with the edited caption", o);
  s.put("the form file: a text box", [["Form1.tbform", box]], o);
  s.put("code that uses the text box", [["Form1.twin", code("marker-charlie", " & Text1.Text")]], o);
  s.build("a build with the text box", o);
  s.put("the text box taken out, its use left", [["Form1.tbform", crlf(source("Form1.tbform"))]], o);
  s.put("its use taken out", [["Form1.twin", code("marker-delta")]], o);
  s.build("a build at the end", o);
  const r = await serve(s, folderOf({}, "serve"), "build");
  await judgeAll(r, s, "build", (i) => i > 0); // (the template's own exe shows its form and stays)
  fact("the compiler's memory, from the open to each step, MB", [r.open, ...r.steps].map((x) => Math.round((x?.privateKb ?? 0) / 1024)));
}

async function groupDll() {
  const cls = source("MyClass.twin");
  const member = (name, body) => `\tPublic Function ${name}() As String\r\n\t\tReturn ${body}\r\n\tEnd Function\r\n\r\n`;
  const withMembers = (x) => swap(cls, "End Class", `${x}End Class`);
  const one = withMembers(member("FirstMember", '"marker-alpha"'));
  const two = withMembers(member("FirstMember", '"marker-bravo"') + member("SecondMember", '"marker-charlie"'));
  // what a registration would leave: the class by its name, for this user and for the machine
  const registered = () => ["HKCU", "HKLM"].map((h) => spawnSync("reg", ["query", `${h}\\Software\\Classes\\NewProject.MyClass`, "/s"], { encoding: "utf8" }).stdout);
  const before = registered();
  const o = { events: 1, observe: 500 };
  const s = new Script();
  s.build("the template's DLL", o);
  s.build("the same again, nothing edited", o);
  s.put("a member", [["MyClass.twin", one]], o);
  s.build("the DLL with a member", o);
  s.put("a second member", [["MyClass.twin", two]], o);
  s.build("the DLL with two members", o);
  s.build("the DLL with two members again", o);
  s.put("an error", [["MyClass.twin", withMembers(member("FirstMember", "NotDeclared"))]], o);
  s.put("put right, one member", [["MyClass.twin", one]], o);
  s.build("the DLL with one member again", o);
  const r = await serve(s, folderOf({}, "serve"), "build");
  const has = (b, w, enc) => !!b?.includes(Buffer.from(w, enc));
  for (const [i, step] of r.steps.entries()) {
    if (step.op === "edit") {
      await judge(step, s.info[i]);
      continue;
    }
    const { bytes, truth: want } = await judgeBuild(step, s.info[i], s.steps[i].keep, "build", false);
    console.log(`       ${eventLine(step)}`);
    const text = s.info[i].state["MyClass.twin"] ?? cls;
    const members = ["FirstMember", "SecondMember"];
    const markers = ["marker-alpha", "marker-bravo", "marker-charlie"];
    const look = (b) => ({ library: members.filter((m) => has(b, m, "latin1")), code: markers.filter((m) => has(b, m, "utf16le")) });
    check(`${i} ${s.info[i].label}: the type library has the members of the text, and the code its strings`, same(look(bytes), { library: members.filter((m) => text.includes(m)), code: markers.filter((m) => text.includes(m)) }), look(bytes));
    if (!bytes || !want) continue;
    // where it differs from the one built from disk, in runs of bytes less than 32 apart
    const ranges = [];
    for (let k = 0; k < Math.min(bytes.length, want.length); k++) {
      if (bytes[k] === want[k]) continue;
      if (ranges.length && k - ranges.at(-1)[1] < 32) ranges.at(-1)[1] = k;
      else ranges.push([k, k]);
    }
    const lib = bytes.indexOf("MSFT", 0, "latin1");
    const inLib = lib < 0 ? null : ranges.filter(([a, b]) => b >= lib && a < lib + 4096);
    fact("against the DLL built from disk", { ranges: ranges.length, first: ranges.slice(0, 8), library: lib, differsThere: inLib });
  }
  for (const x of s.steps) if (x.keep) rmSync(x.keep, { force: true });
  check("nothing was registered", same(registered(), before));
}

try {
  await { edits: groupEdits, builds: groupBuilds, stress: groupStress, long: groupLong, big: groupBig, llvm: groupLlvm, busy: groupBusy, lf: groupLf, form: groupForm, dll: groupDll }[verb]();
} finally {
  const left = await processesUnder(lane.root);
  if (left.length) {
    check("nothing is left running", false, left);
    await killPids(left.map((p) => p.pid));
  }
  for (const d of laneFolders(LANE, process.pid, 1)) rmSync(d, { recursive: true, force: true });
}
if (verb === "edits" || verb === "stress") fact("edits whose compilationStarted came after the rule said done", lateStarts);
console.log(failed ? `${failed} check(s) failed` : "every check passed");
process.exit(failed ? 1 : 0);
