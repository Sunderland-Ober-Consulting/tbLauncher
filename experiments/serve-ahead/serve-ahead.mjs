// What a compiler started ahead of the next `open` would save `tblaunch serve` (plan/PLAN-phase6-channel.md, step 6).
// jobs/serve-ahead.job.json runs it.
//
//   node serve-ahead.mjs source <dir>
//       a copy of src/launcher in <dir>/launcher that, with LR_AHEAD=1, starts a spare compiler of the variant last used
//       after every `open`, and takes it for the next one
//   node serve-ahead.mjs measure --exe <the copy's tblaunch.exe> --arch win32|win64 --projects <a,b,...> [--rounds <n>]
//       [--gap <ms>] [--burst <n>] [--big <dir>/launcher]
//
// `measure` keeps two programs, one with the spare and one without, and opens the same projects in both, a pair at a
// time, the order changing from pair to pair, with --gap ms after each open, in which the spare gets ready. Then --burst
// opens one after another in each, with no gap. The first open of a program has no spare and is left out. A project is
// serve1, diag-load, form (the install's _Standard EXE) or big (tblaunch's own sources, --big).
//
// The spare's standard error goes nowhere, so a kept version would need a second ChildErr.

import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { LR, installExe, killPids, laneFolders, makeLanes, median, processesUnder, ps } from "../../phase2/lib.mjs";
import { docsImport } from "../../tools/docs-root.mjs";
import { startServe } from "../../tools/tb-control.mjs";

const { launchOnDesktop } = await docsImport("scripts/lib/tb-ide.mjs");
const { unpackProject } = await docsImport("scripts/lib/tb-project.mjs");

const SELF = fileURLToPath(import.meta.url);

// ---- the changed copy -----------------------------------------------------------------------------------

function edit(file, changes) {
  let text = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  for (const [anchor, replacement] of changes) {
    if (text.split(anchor).length !== 2) throw new Error(`${path.basename(file)} has not exactly one ${JSON.stringify(anchor)}`);
    text = text.replace(anchor, () => replacement);
  }
  writeFileSync(file, text.replace(/\n/g, "\r\n"));
}

function makeSource(dir) {
  const from = path.join(LR, "src", "launcher");
  const to = path.join(dir, "launcher");
  cpSync(from, to, { recursive: true });
  // the includes are relative to src/launcher
  const json = path.join(to, "tBLaunch.json");
  const doc = JSON.parse(readFileSync(json, "utf8"));
  doc.include = doc.include.map(([input, dest]) => [path.resolve(from, input), dest]);
  writeFileSync(json, JSON.stringify(doc, null, "\t"));

  edit(path.join(to, "Sources", "Proc.twin"), [
    ["    Private pipeSeq As Long\n", "    Private spare As CompilerProcess\n    Private spareExe As String\n    Private spareDir As String\n    Private spareStub As String\n    Private pipeSeq As Long\n"],
    [
      "        C.Stub = Stub\n\n        ' --stub:",
      `        C.Stub = Stub
        If spare.hProcess <> 0 And spare.Stub = Stub Then
            Dim none As CompilerProcess
            C = spare
            spare = none
            Dim early(0 To 41) As Byte
            Dim tTaken As LongLong = NowTicks()
            If Not ReadHandshake("the compiler", C.hPipe, C.hProcess, tTaken, VarPtr(early(0)), Why) Then Return False
            C.HandshakeUs = TicksToUs(NowTicks() - tTaken)
            Return TakeHandshake(C, "the compiler", early, Why)
        End If
        spareExe = exe
        spareDir = binDir
        spareStub = Stub

        ' --stub:`,
    ],
    [
      "    ' The port and key of a 42-byte handshake into C.",
      `    ' The probe's: one more compiler of the variant last started, its handshake left unread. Its process id, or 0.
    Public Function StartSpare() As Long
        If Len(spareExe) = 0 Or spare.hProcess <> 0 Then Return 0
        Dim t0 As LongLong
        Dim why As String
        If Not StartProcess(spare, "the spare", spareExe, """" & spareExe & """ --compiler=0", spareDir, False, True, "the spare", t0, why) Then
            Abandon spare
            Return 0
        End If
        spare.Stub = spareStub
        Return spare.Pid
    End Function

    ' The port and key of a 42-byte handshake into C.`,
    ],
  ]);
  edit(path.join(to, "Sources", "Serve.twin"), [
    [
      "        Done\n        Exit Sub\n    Failed:\n",
      `        Dim wasOpen As Boolean = (vOp = "open")
        Done
        If wasOpen And Len(Environ$("LR_AHEAD")) > 0 Then Send "{""event"":""spare"",""pid"":" & CStr(Proc.StartSpare()) & "}"
        Exit Sub
    Failed:
`,
    ],
  ]);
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
    arch: { type: "string", default: "win32" },
    projects: { type: "string", default: "serve1" },
    rounds: { type: "string", default: "12" },
    gap: { type: "string", default: "500" },
    burst: { type: "string", default: "8" },
    big: { type: "string" },
    inner: { type: "boolean", default: false },
  },
});
if (verb !== "measure" || !opt.exe) {
  console.error("usage: serve-ahead.mjs source <dir> | measure --exe <exe> [--arch win32|win64] --projects <a,b> ...");
  process.exit(2);
}

if (!opt.inner) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lr-ahead-out-"));
  const files = ["out.txt", "err.txt"].map((f) => path.join(dir, f));
  const run = await launchOnDesktop({ exe: process.execPath, args: [SELF, verb, ...argv, "--inner"], tag: `serve-ahead ${opt.arch}`, env: process.env, cwd: process.cwd(), stdout: files[0], stderr: files[1] });
  const { code } = await run.finished;
  for (const f of files) process.stdout.write(readFileSync(f, "utf8"));
  rmSync(dir, { recursive: true, force: true });
  process.exit(code ?? 1);
}

// ---- the measurement --------------------------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LANE = `lr-ahead-${opt.projects.replace(/\W/g, "")}${opt.rounds === "0" ? "-b" : ""}-${opt.arch}`;
const [lane] = makeLanes(installExe(), LANE, process.pid, 1);
let failed = 0;
const check = (what, ok, o) => {
  if (!ok) failed++;
  if (!ok) console.log(`FAIL ${what} ${JSON.stringify(o ?? null)}`);
};

function projectOf(name) {
  if (name === "big") return path.resolve(opt.big);
  if (name !== "form") return path.join(LR, "projects", name, "src");
  const from = path.join(path.dirname(installExe()), "projects", "_Standard EXE");
  const to = path.join(lane.tmp, "form");
  unpackProject(path.join(from, readdirSync(from).find((f) => f.endsWith(".twinproj"))), to);
  return to;
}

/** One program; `spares` is whether it starts a compiler ahead. */
async function program(spares) {
  const env = { ...process.env, ...lane.env, LR_AHEAD: spares ? "1" : "" };
  const s = await startServe({ exe: path.resolve(opt.exe), args: ["--ide", lane.exe], env, onStderr: (t) => process.stdout.write(`stderr: ${t}`) });
  const seen = [];
  s.onEvent((m) => seen.push({ m, t: performance.now() }));
  let opens = 0;
  const open = async (project) => {
    const from = seen.length;
    const t0 = performance.now();
    const r = await s.open(project, { arch: opt.arch });
    const total = performance.now() - t0;
    const at = (f) => {
      const e = seen.slice(from).find((x) => f(x.m));
      return e ? e.t - t0 : null;
    };
    const ended = at((m) => m.event === "compilerEnded") ?? 0;
    const starting = at((m) => m.event === "phase" && m.name === "handshake");
    const got = at((m) => m.event === "compiler");
    // the last spare named before this compiler: with no gap, its event comes after this open was asked for
    const mine = seen.findLastIndex((x) => x.m.event === "compiler");
    const pid = seen[mine]?.m.pid;
    const spare = seen.slice(0, mine).findLast((x) => x.m.event === "spare")?.m.pid ?? 0;
    if (opens > 0) check("the spare is taken, or there is none", spares ? spare > 0 && pid === spare : spare === 0, { spares, spare, pid });
    opens++;
    return { total, end: ended, prepare: starting - ended, start: got - starting, rest: total - got, said: { exit: r.exit, counts: r.counts, rows: r.rows } };
  };
  return { s, open };
}

const PARTS = ["total", "end", "prepare", "start", "rest"];
const ms = (x) => Math.round(x);
const quantile = (xs, q) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * q))];
const row = (xs) => Object.fromEntries(PARTS.map((p) => [p, ms(median(xs.map((x) => x[p])))]));

try {
  const gap = Number(opt.gap);
  const names = opt.projects.split(",");
  const projects = names.map((n) => [n, projectOf(n)]);
  const without = await program(false);
  const withSpare = await program(true);
  for (const p of [without, withSpare]) {
    await p.open(projects[0][1]);
    await sleep(gap);
  }

  const got = new Map(names.map((n) => [n, []]));
  let turn = 0;
  for (let i = 0; i < Number(opt.rounds); i++)
    for (const [name, dir] of projects) {
      const order = turn++ % 2 ? [withSpare, without] : [without, withSpare];
      const pair = new Map();
      for (const p of order) {
        pair.set(p, await p.open(dir));
        await sleep(gap);
      }
      const [a, b] = [pair.get(without), pair.get(withSpare)];
      check(`${name}: the same result`, JSON.stringify(a.said) === JSON.stringify(b.said), [a.said, b.said]);
      got.get(name).push([a, b]);
    }
  for (const [name, pairs] of got) {
    if (!pairs.length) continue;
    const saved = pairs.map(([a, b]) => a.total - b.total);
    const [a, b] = [0, 1].map((i) => pairs.map((p) => p[i]));
    console.log(`fact ${opt.arch} ${name}, ${pairs.length} pairs, medians in ms: without ${JSON.stringify(row(a))} with ${JSON.stringify(row(b))}`);
    console.log(`fact ${opt.arch} ${name}: saved, pair by pair: median ${ms(median(saved))}, quarter ${ms(quantile(saved, 0.25))} to ${ms(quantile(saved, 0.75))}, least ${ms(Math.min(...saved))}, most ${ms(Math.max(...saved))}`);
  }

  // what the spare costs while it waits: the processes of the install's copy, the two programs' compilers and the spare
  const ids = (await processesUnder(lane.root)).map((p) => p.pid);
  const { out } = await ps(`Get-Process -Id ${ids.join(",")} | ForEach-Object { "$($_.Id) $([math]::Round($_.PrivateMemorySize64/1MB)) $([math]::Round($_.WorkingSet64/1MB)) $([math]::Round($_.TotalProcessorTime.TotalMilliseconds))" }`);
  const spare = withSpare.s.events().findLast((e) => e.event === "spare").pid;
  for (const line of out.split(/\r?\n/).filter(Boolean)) {
    const [pid, priv, ws, cpu] = line.split(" ").map(Number);
    console.log(`fact ${opt.arch} ${pid === spare ? "the spare, waiting" : "a compiler with a project"}: private ${priv} MB, working set ${ws} MB, CPU so far ${cpu} ms`);
  }

  const burst = Number(opt.burst);
  for (const [name, dir] of burst ? projects : []) {
    const times = new Map([[without, []], [withSpare, []]]);
    for (const p of [without, withSpare, withSpare, without]) {
      await p.open(dir); // its spare, if any, is only now being started
      for (let i = 0; i < burst; i++) times.get(p).push(await p.open(dir));
    }
    for (const [p, xs] of times) {
      const slow = xs.filter((x) => x.total > 2 * median(xs.map((y) => y.total)));
      console.log(`fact ${opt.arch} ${name}, no gap, ${p === without ? "without" : "with"}, ${xs.length} opens, medians in ms: ${JSON.stringify(row(xs))}; over twice the median: ${JSON.stringify(slow.map((x) => Object.fromEntries(PARTS.map((k) => [k, ms(x[k])]))))}`);
    }
  }

  for (const p of [without, withSpare]) {
    await p.s.quit(0);
    check("quit ends the program", (await p.s.exited) === 0);
  }
  const left = await processesUnder(lane.root);
  check("no process is left", left.length === 0, left);
  console.log(failed ? `${failed} FAILED` : "every check passed");
} finally {
  await killPids((await processesUnder(lane.root)).map((p) => p.pid));
  for (const d of laneFolders(LANE, process.pid, 1)) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
