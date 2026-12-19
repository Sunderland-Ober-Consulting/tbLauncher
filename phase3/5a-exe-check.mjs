// tblaunch run --exe, synthetic projects (NOTES.md, "run --exe"). One project, %TEMP%\lr-5a-p1, whose Sub Main does
// what the environment variable TBL_CASE says; each case is a tblaunch run with --exe --json, judged on the exe
// object, the exit code and the time. Both tblaunch.exe (win32) and tblaunch64.exe (win64), plain and --llvm.
//
//   node phase3/5a-exe-check.mjs [--only <regex>] [--out <result.json>]
//
// Exit 0 every case as expected, 1 a case differed, 2 the tool could not run.
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, LR, installExe, makeCopy, runTblaunch, useTblaunch } from "../phase2/lib.mjs";

const { values } = parseArgs({ options: { only: { type: "string" }, out: { type: "string" }, dir: { type: "string" } } });
const proj = path.join(os.tmpdir(), `${process.env.LR_PREFIX ?? "lr-5a"}-p1`);
const ide = makeCopy(installExe(), `${process.env.LR_PREFIX ?? "lr-5a"}-ide`);

// The project is made here when it is not there: the Settings of the filed LLVM crash reproducer (its app title,
// LlvmUnhandledErrorCrash, is the plain error box's title) and one module whose Sub Main does what TBL_CASE says.
const MAIN = `Module Startup
    Private Declare PtrSafe Sub ExitProcess Lib "kernel32" (ByVal uExitCode As Long)
    Private Declare PtrSafe Sub Sleep Lib "kernel32" (ByVal ms As Long)

    Public Sub Main()
        Select Case Environ$("TBL_CASE")
            Case "print"
                TbRun.Out "hello é ünï"
                TbRun.Out "second line"
            Case "exit3"
                TbRun.Out "before exit"
                ExitProcess 3
            Case "error"
                TbRun.Out "before error"
                Err.Raise 5, "MySrc", "my text"
            Case "hang"
                TbRun.Out "hanging"
                Do
                    Sleep 100
                Loop
            Case "msgbox"
                MsgBox "hello box", vbOKOnly, "Title One"
                TbRun.Out "after box"
            Case "flood"
                Lines 30000
                Do
                    Sleep 100
                Loop
            Case "many"
                Lines 19999
        End Select
    End Sub

    ' "line 1" to "line <count>": the first 999 one by one, the rest 1,000 to a write. Each write opens the output file,
    ' so a busy machine gets through fewer than 20,000 of them in the exe run limit; the rule counts lines, not writes.
    Private Sub Lines(ByVal count As Long)
        Dim block() As String, k As Long, n As Long
        For k = 1 To count
            If k < 1000 Then
                TbRun.Out "line " & CStr(k)
            Else
                ReDim Preserve block(n)
                block(n) = "line " & CStr(k)
                n = n + 1
                If n = 1000 Or k = count Then
                    TbRun.Out Join(block, vbCrLf)
                    n = 0
                    Erase block
                End If
            End If
        Next
    End Sub

    [RunAfterBuild]
    Private Sub Built()
        Debug.Cls
        Debug.Print "built"
    End Sub

End Module
`;
if (!existsSync(path.join(proj, "Settings"))) {
  mkdirSync(path.join(proj, "Sources"), { recursive: true });
  copyFileSync(path.join(DOCS, "bugs", "filed", "llvm-unhandled-error-crash", "src", "Settings"), path.join(proj, "Settings"));
}
// written every time, so that a project left by an older version of this check gets the cases added since
writeFileSync(path.join(proj, "Sources", "Startup.twin"), MAIN.replace(/\n/g, "\r\n"));
const NT_AV = -1073741819;

const cases = [
  { name: "print", env: "print", exit: 0, exe: { exitCode: 0, lines: ["hello é ünï", "second line"], boxes: 0, fault: false } },
  // push 236 read before the log's success line (a test hook): the run waits for that line
  { name: "early-push", env: "print", hook: "early-push", exit: 0, exe: { exitCode: 0, lines: ["hello é ünï", "second line"], boxes: 0, fault: false } },
  { name: "exit3", env: "exit3", exit: 6, exe: { exitCode: 3, lines: ["before exit"], boxes: 0, fault: false } },
  { name: "error", env: "error", exit: 6, exe: { exitCode: 0, lines: ["before error"], boxes: 1, fault: false, title: /^LlvmUnhandledErrorCrash$/, text: /^Run-time error '5'\s+my text$/ } },
  { name: "error-llvm", env: "error", llvm: true, exit: 6, exe: { exitCode: NT_AV, lines: ["before error"], boxes: 1, fault: true, title: /_TB_ERROR_HANDLER|Run-time error/ } },
  { name: "hang", env: "hang", args: ["--run-timeout", "5"], exit: 6, exe: { timedOut: true, lines: ["hanging"], boxes: 0, fault: false }, maxMs: 40000 },
  { name: "msgbox", env: "msgbox", exit: 6, exe: { exitCode: 0, lines: ["after box"], boxes: 1, fault: false, title: /^Title One$/, text: /^hello box$/ } },
  // liveness R8 (contract 39): 20,000 lines end the exe, well before the exe run limit (10 s); with --liveness off the
  // limit ends it; 19,999 lines are a healthy run. The flood stops at 30,000 and waits, so that how much it writes does
  // not depend on the machine
  { name: "flood", env: "flood", exit: 6, exe: { timedOut: false, exitCode: null, minLines: 20000, boxes: 0, fault: false, r8: true }, maxMs: 30000 },
  { name: "flood-off", env: "flood", args: ["--liveness", "off"], exit: 6, exe: { timedOut: true, minLines: 20001, boxes: 0, fault: false, r8: false } },
  { name: "many", env: "many", exit: 0, exe: { exitCode: 0, countLines: 19999, boxes: 0, fault: false, r8: false } },
];

// --dir: the folder holding the tblaunch.exe and tblaunch64.exe to check (default out/launcher).
const exeDir = values.dir ? path.resolve(values.dir) : path.join(LR, "out", "launcher");
const builds = [
  { exe: path.join(exeDir, "tblaunch.exe"), arch: "win32", tag: "t32" },
  { exe: path.join(exeDir, "tblaunch64.exe"), arch: "win64", tag: "t64" },
];

const results = [];
let bad = 0;
for (const b of builds) {
  useTblaunch(b.exe);
  for (const c of cases) {
    const id = `${b.tag}/${c.name}`;
    if (values.only && !new RegExp(values.only).test(id)) continue;
    const outDir = path.join(os.tmpdir(), `lr-5a-out-${b.tag}-${c.name}`);
    rmSync(outDir, { recursive: true, force: true });
    mkdirSync(outDir, { recursive: true });
    const args = ["run", proj, "--exe", "--json", "--arch", b.arch, "--out", outDir, "--ide", ide, "--no-register", ...(c.llvm ? ["--llvm"] : []), ...(c.args ?? [])];
    const t0 = Date.now();
    const r = await runTblaunch(args, { tag: b.tag, env: { TBL_CASE: c.env, ...(c.hook ? { TBLAUNCH_TEST_END_COMPILER: c.hook } : {}) } });
    const ms = Date.now() - t0;
    let j = null;
    try {
      j = JSON.parse(r.stdout);
    } catch {}
    const e = j?.runs?.[0]?.exe ?? null;
    const why = [];
    if (r.code !== c.exit) why.push(`exit ${r.code}, wanted ${c.exit}`);
    if (!e) why.push("no exe object");
    else {
      const w = c.exe;
      if (w.timedOut !== undefined && e.timedOut !== w.timedOut) why.push(`timedOut ${e.timedOut}`);
      if (w.exitCode !== undefined && e.exitCode !== w.exitCode) why.push(`exitCode ${e.exitCode}, wanted ${w.exitCode}`);
      if (w.lines && JSON.stringify(e.lines) !== JSON.stringify(w.lines)) why.push(`lines ${JSON.stringify(e.lines)}`);
      if (w.minLines !== undefined && e.lines.length < w.minLines) why.push(`${e.lines.length} lines, wanted at least ${w.minLines}`);
      if (w.countLines !== undefined && (e.lines.length !== w.countLines || e.lines.at(-1) !== `line ${w.countLines}`)) why.push(`${e.lines.length} lines, the last ${JSON.stringify(e.lines.at(-1))}`);
      if (w.r8 === true) {
        const lv = e.liveness;
        if (lv?.rule !== "R8" || lv.baseline !== "exe start" || !(lv.lines >= 20000) || !(lv.ms > 0 && lv.ms < 9000)) why.push(`liveness ${JSON.stringify(lv)}`);
        if (!/^the exe wrote \d+ lines in [\d.]+ s, and was ended \(liveness rule R8\)\.$/.test(r.stderr.trim().split(/\r?\n/).find((l) => l.includes("R8"))?.replace(/^tblaunch: /, "") ?? ""))
          why.push("no R8 message on stderr");
      }
      if (w.r8 === false && e.liveness) why.push(`liveness ${JSON.stringify(e.liveness)}`);
      if (e.dialogs.length !== w.boxes) why.push(`${e.dialogs.length} boxes`);
      if (w.title && !w.title.test(e.dialogs[0]?.title ?? "")) why.push(`box title ${JSON.stringify(e.dialogs[0]?.title)}`);
      if (w.text && !w.text.test(e.dialogs[0]?.text ?? "")) why.push(`box text ${JSON.stringify(e.dialogs[0]?.text)}`);
      if (!!e.fault !== w.fault) why.push(`fault ${JSON.stringify(e.fault)}`);
    }
    if (c.maxMs && ms > c.maxMs) why.push(`took ${ms} ms`);
    const ok = why.length === 0;
    if (!ok) bad++;
    console.log(`${ok ? "PASS" : "FAIL"} ${id} (${ms} ms, exit ${r.code})${ok ? "" : ` -- ${why.join("; ")}`}`);
    console.log(`     exe=${JSON.stringify(e && e.lines.length > 20 ? { ...e, lines: `${e.lines.length} lines, the last ${JSON.stringify(e.lines.at(-1))}` } : e)}`);
    if (!ok || r.stderr) console.log(`     stderr=${JSON.stringify(r.stderr.slice(0, 400))}`);
    // with --json the reason of a run that never reached the exe is in the JSON, not on standard error
    if (!ok) console.log(`     json=${JSON.stringify(j) ?? JSON.stringify(r.stdout.slice(0, 4000))}`);
    results.push({ id, ok, why, code: r.code, ms, exe: e, stderr: r.stderr.slice(0, 400), dialogs: r.dialogs });
    rmSync(outDir, { recursive: true, force: true });
  }
}
if (values.out) writeFileSync(values.out, JSON.stringify(results, null, 2));
console.log(`${results.length - bad} of ${results.length} cases as expected`);
process.exit(bad ? 1 : 0);
