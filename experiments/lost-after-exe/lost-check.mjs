// A compiler lost after the exe was written (58.4, topics/Liveness.md): a `build` whose compiler goes away while the
// project's [RunAfterBuild] procedure runs still ends with exit 0, since the file was written, and a note now says what
// happened, with the compiler's exit code. tblaunch on one lane, a project of one module written here, whose
// [RunAfterBuild] procedure prints "before", sleeps 1.5 s and prints "after". The cases:
//   lost-after-exe  `build` with TBLAUNCH_TEST_END_COMPILER=lost-after-exe, which ends the compiler at the Executing
//                   line: exit 0, `built` names a file that exists, and one note starts "the build wrote <built>, then
//                   the <channel> connection closed" (root or debugger, whichever closed first) and says "the compiler exited with code" and "the compiler went away"
//   plain-build     `build`, no hook: exit 0, the file exists, and no note starts "the build wrote "
// Exit 0 when every case is as above, 1 otherwise.
//
//   node experiments/lost-after-exe/lost-check.mjs --exe <tblaunch.exe> [--arch win32|win64] [--ide <twinBASIC.exe>]
//
// Rules: processes end by pid; the lane folders are removed at the end by path; nothing polls.
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, installExe, killPids, laneFolders, makeLanes, processesUnder, runTblaunch, useTblaunch } from "../../phase2/lib.mjs";

const { values } = parseArgs({
  options: { exe: { type: "string" }, arch: { type: "string", default: "win32" }, ide: { type: "string" } },
});
if (!values.exe) {
  console.error("usage: lost-check.mjs --exe <tblaunch.exe> [--arch win32|win64] [--ide <twinBASIC.exe>]");
  process.exit(2);
}
useTblaunch(values.exe);
const ide = installExe(values.ide);
const NAME = `lr-lost-check-${values.arch}`;
const [lane] = makeLanes(ide, NAME, process.pid, 1);
const STARTUP = `Module Startup
    Private Declare PtrSafe Sub Sleep Lib "kernel32" (ByVal ms As Long)

    Public Sub Main()
    End Sub

    [RunAfterBuild]
    Private Sub Built()
        Debug.Print "before"
        Sleep 1500
        Debug.Print "after"
    End Sub

End Module
`;
const NOTE_START = "the build wrote ";
let bad = 0;
let cases = 0;

function judge(name, problems, line) {
  cases++;
  if (problems.length) bad++;
  console.log(`${problems.length ? "FAIL" : "ok  "} ${name}: ${line}${problems.length ? ` -- ${problems.join("; ")}` : ""}`);
}

try {
  const src = path.join(lane.tmp, "src");
  mkdirSync(path.join(src, "Sources"), { recursive: true });
  copyFileSync(path.join(DOCS, "bugs", "filed", "llvm-unhandled-error-crash", "src", "Settings"), path.join(src, "Settings"));
  writeFileSync(path.join(src, "Sources", "Startup.twin"), STARTUP.replace(/\n/g, "\r\n"));
  const run = async (name, hook) => {
    const out = path.join(lane.tmp, `out-${name}`);
    mkdirSync(out, { recursive: true });
    const args = ["build", src, "--arch", values.arch, "--json", "--ide", lane.exe, "--out", out];
    const t0 = performance.now();
    const r = await runTblaunch(args, { tag: name, env: { ...lane.env, ...(hook ? { TBLAUNCH_TEST_END_COMPILER: hook } : {}) } });
    const wall = Math.round(performance.now() - t0);
    let j = null;
    try {
      j = JSON.parse(r.stdout).runs[0];
    } catch {
      // judged below: no run object
    }
    return { code: r.code, j, wall, text: r.stdout.replace(/\s+/g, " ").slice(0, 300) };
  };
  const common = (r, p) => {
    if (r.code !== 0) p.push(`exit ${r.code}, not 0: ${r.j?.message ?? r.text}`);
    const built = r.j?.built ?? null;
    if (!built) p.push("no built member");
    else if (!existsSync(built)) p.push(`built ${built} does not exist`);
    return built;
  };

  {
    const r = await run("lost-after-exe", "lost-after-exe");
    const p = [];
    const built = common(r, p);
    const notes = (r.j?.notes ?? []).filter((n) => n.startsWith(NOTE_START));
    if (notes.length !== 1) p.push(`${notes.length} notes start "${NOTE_START}", not 1: ${JSON.stringify(r.j?.notes ?? null)}`);
    else {
      const n = notes[0];
      // the first of the compiler's connections to close is named: root or debugger, as the machine has it
      if (built && !/^, then the (root|debugger|fs|language) connection closed \(code /.test(n.slice(NOTE_START.length + built.length)) || !n.startsWith(`${NOTE_START}${built}`)) p.push("note does not name the file and a closed connection");
      if (!n.includes("the compiler exited with code")) p.push("note has no exit code");
      if (!n.endsWith("the compiler went away")) p.push("note does not end \"the compiler went away\"");
    }
    judge("lost-after-exe", p, `exit ${r.code}, ${r.wall} ms, note ${JSON.stringify(notes[0] ?? null)}${r.j ? "" : ` (stdout: ${r.text})`}`);
  }
  {
    const r = await run("plain-build", null);
    const p = [];
    common(r, p);
    const notes = (r.j?.notes ?? []).filter((n) => n.startsWith(NOTE_START));
    if (notes.length) p.push(`a note on a healthy build: ${JSON.stringify(notes)}`);
    judge("plain-build", p, `exit ${r.code}, ${r.wall} ms`);
  }
} finally {
  const left = await processesUnder(lane.root);
  if (left.length) await killPids(left.map((p) => p.pid));
  for (const d of laneFolders(NAME, process.pid, 1)) rmSync(d, { recursive: true, force: true });
}
console.log(`SUMMARY lost-check ${values.arch}: ${bad ? `${bad} of ${cases} case(s) failed` : `all ${cases} cases as expected`}`);
process.exit(bad ? 1 : 0);
