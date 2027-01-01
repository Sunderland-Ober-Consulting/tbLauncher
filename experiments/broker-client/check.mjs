// tblaunch as a client of the machine's private-desktop broker (CONTRACT.md 6.3), whichever program serves the pipe: PicoLanes' from its 0.43.0 on.
// Four copies at once of `tblaunch run --exe`, whose program writes the name of the desktop it runs on.
//
//   node experiments/broker-client/check.mjs --exe <tblaunch.exe> [--arch win32|win64] [--ide <twinBASIC.exe>]
//
// Exit 0 when the broker answers hello, and each program ran on a desktop of the broker's pool, no two on one at once, with no note of the
// broker's. The job holds the service tbbroker, so that the broker is not one that tblaunch starts itself.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, installExe, killPids, laneFolders, makeLanes, processesUnder, runTblaunch, useTblaunch } from "../../phase2/lib.mjs";

const { values } = parseArgs({ options: { exe: { type: "string" }, arch: { type: "string", default: "win32" }, ide: { type: "string" } } });
if (!values.exe) { console.error("usage: check.mjs --exe <tblaunch.exe> [--arch win32|win64] [--ide <twinBASIC.exe>]"); process.exit(2); }
useTblaunch(values.exe);
const COPIES = 4;
const NAME = `lr-broker-client-${values.arch}`;
const lanes = makeLanes(installExe(values.ide), NAME, process.pid, COPIES);
// the program stays for 1.5 s, so that the copies' leases overlap
const STARTUP = `Module Startup
    Private Declare PtrSafe Function GetCurrentThreadId Lib "kernel32" () As Long
    Private Declare PtrSafe Function GetThreadDesktop Lib "user32" (ByVal dwThreadId As Long) As LongPtr
    Private Declare PtrSafe Function GetUserObjectInformationW Lib "user32" (ByVal hObj As LongPtr, ByVal nIndex As Long, ByVal pvInfo As LongPtr, ByVal nLength As Long, ByRef needed As Long) As Long
    Private Declare PtrSafe Sub Sleep Lib "kernel32" (ByVal ms As Long)
    Public Sub Main()
        Dim name As String = Space$(256)
        Dim needed As Long
        GetUserObjectInformationW(GetThreadDesktop(GetCurrentThreadId()), 2, StrPtr(name), 512, needed)
        Dim f As Integer = FreeFile
        Open Environ$("BROKER_CHECK_OUT") For Output As #f
        Print #f, Left$(name, needed \\ 2 - 1)
        Close #f
        Sleep 1500
    End Sub
End Module
`;
let bad = 0;
const check = (what, ok, d) => { if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${d === undefined ? "" : ` ${JSON.stringify(d)}`}`); };

const hello = await new Promise((done) => {
  const s = net.connect(`\\\\.\\pipe\\tbbroker-${process.env.USERNAME}`);
  const t = setTimeout(() => done({ error: "no answer in 5 s" }), 5000);
  let text = "";
  s.on("error", (e) => { clearTimeout(t); done({ error: e.code }); });
  s.on("connect", () => s.write('{"id":1,"op":"hello","client":"tblaunch broker-client check"}\n'));
  s.on("data", (d) => { text += d; if (text.includes("\n")) { clearTimeout(t); s.destroy(); done(JSON.parse(text.split("\n")[0])); } });
});
check("the broker answers hello with protocol 1", hello.ok === true && hello.protocol === 1, { version: hello.version, protocol: hello.protocol, error: hello.error });
try {
  const ran = await Promise.all(lanes.map(async (lane, i) => {
    const src = path.join(lane.tmp, "src");
    const out = path.join(lane.tmp, "desktop.txt");
    mkdirSync(path.join(src, "Sources"), { recursive: true });
    copyFileSync(path.join(DOCS, "bugs", "filed", "llvm-unhandled-error-crash", "src", "Settings"), path.join(src, "Settings"));
    writeFileSync(path.join(src, "Sources", "Startup.twin"), STARTUP.replace(/\n/g, "\r\n"));
    const r = await runTblaunch(["run", "--exe", src, "--arch", values.arch, "--json", "--ide", lane.exe], { tag: `copy${i}`, env: { ...lane.env, BROKER_CHECK_OUT: out } });
    let notes = null;
    try { notes = JSON.parse(r.stdout).runs[0].notes ?? []; } catch { /* told below by the code and the text */ }
    return { code: r.code, desktop: existsSync(out) ? readFileSync(out, "utf8").trim() : null, notes, text: r.code || !notes ? (r.stderr + r.stdout).slice(0, 600) : undefined };
  }));
  check("each program ran, on a desktop of the broker's pool", ran.every((r) => r.code === 0 && /^tbpool-/.test(r.desktop ?? "")), ran);
  check("no two on one desktop", new Set(ran.map((r) => r.desktop)).size === COPIES, ran.map((r) => r.desktop));
  check("and tblaunch has no note of the broker", ran.every((r) => r.notes && !r.notes.some((n) => /broker/i.test(n))), ran.map((r) => r.notes));
} finally {
  for (const lane of lanes) {
    const left = await processesUnder(lane.root);
    if (left.length) await killPids(left.map((p) => p.pid));
  }
  for (const d of laneFolders(NAME, process.pid, COPIES)) rmSync(d, { recursive: true, force: true });
}
console.log(bad ? `${bad} check(s) failed` : "every check passed");
process.exit(bad ? 1 : 0);
