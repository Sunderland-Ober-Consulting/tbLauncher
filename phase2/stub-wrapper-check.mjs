// A compiler behind a --stub wrapper (contract 56): when PreInitialize returns another pid than that of the program
// tblaunch started, the settle is the quiet time and R3 and R5 give no verdict. The wrapper is `cmd /c {stub}
// --compiler=0`: cmd.exe is the process started, and the stub, its child, is the compiler. One lane, two projects
// written here on the docs repo's console example, and the docs repo's filed project whose compile never finishes:
//   plain          `compile` of a project with a generic class and one error, no --stub: the baseline; neither note
//   direct         the same with --stub "{stub} --compiler=0": exit and rows as plain, neither note
//   wrapped        the same with the wrapper: exit and rows as plain, and both notes (the pid's and the settle's)
//   wrapped-spin   `compile` of interface-extends-itself with the wrapper: exit 3 at the compile limit, no liveness
//                  member, a message with no liveness rule in it (without the wrapper R3 may end it sooner)
//   wrapped-run    `run` with the wrapper of a procedure that prints "before", sleeps 1.5 s and prints "after": exit 0,
//                  both lines, no liveness member: nothing calls the silent compiler frozen
//   late-root      `compile` behind phase2/late-port-stub.mjs, whose root port opens 3 s after it is named: exit and rows
//                  as plain, and a note that the root connected at a later try
//   never-root     the same with a root port that never opens: exit 2, "root: connect failed (...) after N tries in M
//                  ms", M between 10 and 15 s
//   limit-root     the same with a load limit of 5 s (a harness file): exit 2, the limit's message, which names the
//                  root channel, its port and how often it was refused (56.1)
//   dead-root     the same with a wrapper that ends after its handshake: exit 2 with no further try
// Exit 0 when every case is as above, 1 otherwise, 2 when the check could not run.
//
//   node phase2/stub-wrapper-check.mjs --exe <tblaunch.exe> [--arch win32|win64] [--ide <twinBASIC.exe>]
//
// Rules: processes end by pid; the lane folders are removed at the end by path; nothing polls.
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, here, installExe, killPids, laneFolders, makeLanes, processesUnder, runTblaunch, useTblaunch } from "./lib.mjs";

const { values } = parseArgs({
  options: { exe: { type: "string" }, arch: { type: "string", default: "win32" }, ide: { type: "string" } },
});
if (!values.exe) {
  console.error("usage: stub-wrapper-check.mjs --exe <tblaunch.exe> [--arch win32|win64] [--ide <twinBASIC.exe>]\nExit codes: 0 every case is as expected, 1 one is not, 2 could not run");
  process.exit(2);
}
useTblaunch(values.exe);
const ide = installExe(values.ide);
const NAME = `lr-stubwrap-${values.arch}`;
const [lane] = makeLanes(ide, NAME, process.pid, 1);

const DIRECT = "{stub} --compiler=0";
const WRAPPER = "cmd /c {stub} --compiler=0";
const PID_NOTE = /^PreInitialize returned pid \d+, not the \d+ that was started$/;
const QUIET_NOTE = "the compile settled by its quiet time: the compiler is not the process that was started";

// a generic class used with two types (the compiler publishes a file again when it instantiates a generic), and one
// error, so that `rows` is not empty
const GENERIC_TWIN = `Class Box(Of T)
    Public Value As T
End Class

Module UsesBox
    Public Sub UseThem()
        Dim a As New Box(Of Long)
        Dim b As New Box(Of String)
        a.Value = 1
        b.Value = "x"
        Dim c As Long = Undefined1
    End Sub
End Module
`;
const SLEEP_TWIN = `Module Sleeper
    Private Declare PtrSafe Sub Sleep Lib "kernel32" (ByVal ms As Long)

    [RunAfterBuild]
    Public Sub Built()
        Debug.Print "before"
        Sleep 1500
        Debug.Print "after"
    End Sub
End Module
`;

let bad = 0;
let cases = 0;
function judge(name, problems, line) {
  cases++;
  if (problems.length) bad++;
  console.log(`${problems.length ? "FAIL" : "ok  "} ${name}: ${line}${problems.length ? ` -- ${problems.join("; ")}` : ""}`);
}

try {
  const consoleProject = path.join(DOCS, "test", "example-projects", "console");
  const generic = path.join(lane.tmp, "generic");
  cpSync(consoleProject, generic, { recursive: true });
  writeFileSync(path.join(generic, "Sources", "Generic.twin"), GENERIC_TWIN.replace(/\n/g, "\r\n"));
  const sleeper = path.join(lane.tmp, "sleeper");
  cpSync(consoleProject, sleeper, { recursive: true });
  writeFileSync(path.join(sleeper, "Sources", "Sleeper.twin"), SLEEP_TWIN.replace(/\n/g, "\r\n"));
  const spin = path.join(DOCS, "bugs", "filed", "interface-extends-itself", "src");

  const run = async (name, verb, project, stub, extra = []) => {
    const out = path.join(lane.tmp, `out-${name}`);
    mkdirSync(out, { recursive: true });
    const args = [verb, project, "--arch", values.arch, "--json", "--ide", lane.exe, ...(verb === "compile" ? [] : ["--out", out]), ...(stub ? ["--stub", stub] : []), ...extra];
    const t0 = performance.now();
    const r = await runTblaunch(args, { tag: name, env: lane.env });
    const wall = Math.round(performance.now() - t0);
    let j = null;
    try {
      j = JSON.parse(r.stdout).runs[0];
    } catch {
      // judged by the caller: no run object
    }
    return { code: r.code, j, wall, text: r.stdout.replace(/\s+/g, " ").slice(0, 300) };
  };
  const notes = (r) => r.j?.notes ?? [];
  const hasPid = (r) => notes(r).some((n) => PID_NOTE.test(n));
  const hasQuiet = (r) => notes(r).includes(QUIET_NOTE);
  const line = (r) => `exit ${r.code}, ${r.wall} ms, ${(r.j?.rows ?? []).length} row(s)${r.j ? "" : ` (stdout: ${r.text})`}`;

  const plain = await run("plain", "compile", generic, null);
  {
    const p = [];
    if (!plain.j) p.push("no run object");
    if (plain.code !== 1) p.push(`exit ${plain.code}, not 1 (the project has one error)`);
    if (!(plain.j?.rows ?? []).length) p.push("no rows");
    if (hasPid(plain) || hasQuiet(plain)) p.push(`notes ${JSON.stringify(notes(plain))}`);
    judge("plain", p, line(plain));
  }
  for (const [name, stub, wrapped] of [
    ["direct", DIRECT, false],
    ["wrapped", WRAPPER, true],
  ]) {
    const r = await run(name, "compile", generic, stub);
    const p = [];
    if (r.code !== plain.code) p.push(`exit ${r.code}, plain's ${plain.code}`);
    if (JSON.stringify(r.j?.rows ?? null) !== JSON.stringify(plain.j?.rows ?? null)) p.push(`rows ${JSON.stringify(r.j?.rows ?? null)}, plain's ${JSON.stringify(plain.j?.rows ?? null)}`);
    if (hasPid(r) !== wrapped) p.push(`the pid's note is ${hasPid(r) ? "there" : "missing"}: ${JSON.stringify(notes(r))}`);
    if (hasQuiet(r) !== wrapped) p.push(`the settle's note is ${hasQuiet(r) ? "there" : "missing"}: ${JSON.stringify(notes(r))}`);
    if (r.j?.liveness) p.push(`liveness ${JSON.stringify(r.j.liveness)}`);
    judge(name, p, `${line(r)}, stubCommand ${JSON.stringify(r.j?.stubCommand ?? null)}`);
  }
  {
    const r = await run("wrapped-spin", "compile", spin, WRAPPER);
    const p = [];
    const m = r.j?.message ?? "";
    if (r.code !== 3) p.push(`exit ${r.code}, not 3`);
    if (r.j?.liveness) p.push(`liveness ${JSON.stringify(r.j.liveness)}: a rule judged the wrapper`);
    if (!m.startsWith("no finished compile within ") || m.includes("liveness rule")) p.push(`message "${m}"`);
    if (!hasPid(r)) p.push(`the pid's note is missing: ${JSON.stringify(notes(r))}`);
    judge("wrapped-spin", p, `${line(r)}, message "${m}"`);
  }
  {
    const r = await run("wrapped-run", "run", sleeper, WRAPPER);
    const p = [];
    if (r.code !== 0) p.push(`exit ${r.code}, not 0: ${r.j?.message ?? r.text}`);
    if (r.j?.liveness) p.push(`liveness ${JSON.stringify(r.j.liveness)} on a healthy run`);
    // run.output holds the build's console lines before the procedure's
    if (JSON.stringify((r.j?.run?.output ?? []).slice(-2)) !== JSON.stringify(["before", "after"])) p.push(`output ${JSON.stringify(r.j?.run?.output ?? null)}`);
    if (!hasPid(r) || !hasQuiet(r)) p.push(`notes ${JSON.stringify(notes(r))}`);
    judge("wrapped-run", p, line(r));
  }
  // A refused connect is tried again. late-port-stub.mjs names a root port of its own and listens on it late.
  const late = (mode) => `"${process.execPath}" "${path.join(here, "late-port-stub.mjs")}" ${mode} {stub}`;
  const TRY_NOTE = /^root: connected at try ([2-9]), (\d+) ms after the first began \(port \d+; the others were refused, Winsock error 10061\)$/;
  {
    const r = await run("late-root", "compile", generic, late(3000));
    const p = [];
    const note = notes(r).find((n) => TRY_NOTE.test(n));
    if (r.code !== plain.code) p.push(`exit ${r.code}, plain's ${plain.code}: ${r.j?.message ?? r.text}`);
    if (JSON.stringify(r.j?.rows ?? null) !== JSON.stringify(plain.j?.rows ?? null)) p.push("rows differ from plain's");
    if (!note) p.push(`no note of a later try: ${JSON.stringify(notes(r))}`);
    judge("late-root", p, `${line(r)}, note ${JSON.stringify(note ?? null)}`);
  }
  {
    const r = await run("never-root", "compile", generic, late("never"));
    const p = [];
    const m = r.j?.message ?? "";
    const got = /^root: connect failed \(could not connect to the server \(Winsock error 10061\)\) after (\d+) tries in (\d+) ms \(port \d+\)$/.exec(m);
    if (r.code !== 2) p.push(`exit ${r.code}, not 2`);
    if (!got) p.push(`message "${m}"`);
    else if (!(Number(got[1]) >= 2 && Number(got[2]) >= 10000 && Number(got[2]) < 15000)) p.push(`${got[1]} tries in ${got[2]} ms, not 2 or more in 10 to 15 s`);
    judge("never-root", p, `${line(r)}, message "${m}"`);
  }
  {
    // the load limit, 5 s from a harness file, ends before the tries do: its message names the channel and the port
    const harness = path.join(lane.tmp, "harness-load5.json");
    const timeouts = { projectOpen: 10, handshake: 20, load: 5, setup: 10, compile: 20, licence: 10, build: 10, compilerRun: 10, compilerRunQuiet: 8, exeRun: 10 };
    writeFileSync(harness, JSON.stringify({ version: 1, exclusions: {}, timeouts }));
    const r = await run("limit-root", "compile", generic, late("never"), ["--harness", harness]);
    const p = [];
    const m = r.j?.message ?? "";
    if (r.code !== 2) p.push(`exit ${r.code}, not 2`);
    if (!/^no answer from the compiler within 5 s \(waiting for the root connection\); root: the connect to port \d+ was refused [1-9] time\(s\) \(Winsock error 10061\) and was still being tried$/.test(m)) p.push(`message "${m}"`);
    judge("limit-root", p, `${line(r)}, message "${m}"`);
  }
  {
    const r = await run("dead-root", "compile", generic, late("die"));
    const p = [];
    const m = r.j?.message ?? "";
    if (r.code !== 2) p.push(`exit ${r.code}, not 2`);
    if (!m.startsWith("root: connect failed (") || m.includes(" tries in ")) p.push(`message "${m}": a connect was tried again though the program started had ended`);
    if (r.wall >= 8000) p.push(`took ${r.wall} ms`);
    judge("dead-root", p, `${line(r)}, message "${m}"`);
  }
} finally {
  const left = await processesUnder(lane.root);
  if (left.length) await killPids(left.map((p) => p.pid));
  for (const d of laneFolders(NAME, process.pid, 1)) rmSync(d, { recursive: true, force: true });
}
console.log(`\n${cases - bad} of ${cases} cases as expected`);
process.exit(bad ? 1 : 0);
