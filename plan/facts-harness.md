# facts-harness: what the harness works around, where its time goes, what a headless compile must reproduce

Compiled 2026-10-04 by reading only. No IDE was started, nothing was run, no repo file was changed.
Repo: `D:\OCP\wc\twinBASIC-documentation`, HEAD `ff7ae54f`, BETA 995 unless a line says otherwise.

## How to read this file

Tags mark where a claim comes from. An untagged claim is [R].

- **[M]** the notes say they measured it (numbers are theirs).
- **[R]** stated plainly in code or notes, not measured by me.
- **[I]** my inference. Not in any source. Check before relying on it.
- **[P]** from the owner's private notes under `.claude/` (`launcher-re/`, `tooling-review-scratch/`, `RESUME-tooling-review.md`). These are outside the list of sources you gave me. I used them because only they hold fine-grained timings and the page-to-compiler wire detail. **The owner's rule (`.claude/launcher-re/RESUME.md at 78538a2d, "DONE: the wire in tbbuild, through CDP (docs repo, 0e3779b3)"`): the public repo never mentions the launcher-re sub-project and carries no protocol-level detail (channel names, message or method names, opcodes, frame formats, host-object method names).** The public notes were scrubbed to that rule in commits `93a947e8` and `c4ede162`. This file lives outside the repo, but anything copied from a [P] item into repo prose has to be scrubbed first.

Short names for [P] files: `REPORT.md`, `PROTOCOL-client.md`, `PROTOCOL-verified.md` and `RESUME.md` are the files of those names under `.claude/launcher-re/`; `app-run10.txt` and `app-run14.txt` are under `.claude/launcher-re/probe/`; `cmp-*.json`, `why-not-early.mjs` are under `.claude/launcher-re/tbbuild-wire/`; `RESUME-tooling-review.md` is under `.claude/`; `ide-driving-survey.md` and the `llvmharness/*.log` files are under `.claude/tooling-review-scratch/beta995-probes/`. Unprefixed `WIP.*.md`, `BUGS-TO-REPORT.md`, `scripts/...` are the repo's own.

Line numbers are from the working tree as I read it. Another session committed while I worked (`04945f42`, `ff7ae54f`), so refs into `WIP.HelpAddin.md` (1003 to 1010 lines) and `scripts/lib/tb-lane.mjs` (319 to 322) may be off by up to 7 and 3 lines. Everything else was stable.

Component names used for "fault in":
HOST = `twinBASIC.exe` stub + `bin\twinBASIC_ide_win32.dll` (the native shell/launcher, WebView2 hosting, host objects).
PAGE = the IDE's JavaScript (`ide\main.htm`, `main.js`, `main2.js`).
COMPILER = `bin\twinBASIC_win32|win64[_noDEP][_LAA].exe` and `twinBASIC_win32.dll` (also runs the debuggee and `[RunAfterBuild]` code).
VERBS = the compiler executable's six command-line verbs.
PLATFORM = Windows or WebView2.
HARNESS = the harness's own limitation.

---

## 0. The twelve things to know first

1. A "compile" in this harness is: start a whole IDE, let its page load the project into a compiler, read the diagnostics the compiler pushed. The harness never talks to the compiler itself. Reason on record: the compiler's port and pass key are minted inside the page by native host calls, and `--compiler=` is an opaque handle, not a port (`WIP.Harness.md at 8169dd30, "Why it drives the WebView rather than the compiler directly"`, detail in git `fd97fe63`). Your new host is exactly the component that removes that obstacle.
2. Wall clock per project, BETA 995, whole `tbbuild.mjs` process: **about 6.1 s solo, median 8.2 s with 4 lanes** (section 3). It includes about 9 PowerShell spawns of harness overhead. The notes have no per-stage profile.
3. The only fine-grained timeline is a probe capture [P]. Its clock starts at the capture's first packet (the first socket operation of any hosted process), not at process start. On it: the page's first request to a compiler at 2.25 s, the second compiler's project load 1.1 s (the first compiler was refused with -5 and replaced, 0.63 s), compile result at 4.05 s, and **the compile itself 4-7 ms**.
4. The compile has no "finished" signal anywhere. Harness rule (and the wire rule behind it): finished = after the latest `compilationStarted`, a diagnostics publish has arrived for every `.twin` file outside References and Packages. Counting from the latest start matters (the first of two starts is always overtaken). A project can end a compile with no publish at all (`interface-extends-itself`). (`tb-wire.mjs`, `tb-ide.mjs, waitForCompile`; [P] `PROTOCOL-verified.md, "7. Diagnostics under load (run11, run12)", "Recompiles and diagnostics", "9. The completion test on the live stream (run14, run15)"`)
5. Crash detection cannot use the status bar. A compiler crash-restart cycle takes about 1.3 s, the IDE restarts it 3 times, then leaves the status OPERATIONAL with zero counts, byte-identical to a clean build. The harness reads the DEBUG CONSOLE for `NATIVE EXCEPTION` lines. The file being parsed is named only from the second crash on (`tb-ide.mjs, CRASH_JS, awaitCrashName`; `WIP.Harness.md at bef31dd3, "Compiling a twinBASIC project without the IDE in front of you"`).
6. Exit codes the callers depend on: tbbuild 0-5, tbrun 0-6 (section 4.1). `check_examples`, `sweep_attributes`, `bug_repro` all branch on them. Crash = 4 and build-failed-after-clean-compile = 5 drive crash isolation and retries.
7. `[RunAfterBuild]` code runs **inside the compiler process**, after the exe is linked, in the compiler's own bitness. `Debug.Print` output reaches the DEBUG CONSOLE. Probes must start with `Debug.Cls`, and the harness wraps `clearDebugConsole` so a clear cannot erase build-failure lines (`WIP.Harness.md at 5f8fb374, "Capturing what a probe prints, not just whether it compiles"`).
8. The IDE writes the user's registry on every run (recent list, project state, `.twinproj` association, remembered build target, theme). Most of the harness's machinery exists because of that, because of focus and dialogs, or because the compiler can only be reached through the page. A host that does not use `IDESettings`/`ProjectState`/`RecentlyOpened` needs none of the tidy (section 2E).
9. Native dialogs are invisible on the private desktop while the WebView2 page stays responsive, so every health check says "fine" and the run hangs. Known triggers: the default `${SourcePath}\Build\...` build path (Save dialog), native pickers (package import, export folder), the compiler executable's modal box on a damaged project, `--buildAndExit32`'s "Please wait..." box.
10. Every IDE the harness starts has its own DevTools port, WebView2 user-data folder, TEMP/TMP, private desktop and workspace. A shared TEMP made builds fail to write the type library (8 of 192 builds vs 0 of 192).
11. Licence: LLVM user code needs Professional or Ultimate. The harness reads the status bar's edition text and refuses Community/Personal runs with exit 2 (`tb-ide.mjs, llvmLicence`).
12. The notes never tested reusing a compiler process for a second project, only reusing the IDE page (which wedges). Nothing says whether the compiler could take a second `LoadProject`.

---

## 1. The shipped system as the harness sees it

- **Three processes** (`WIP.Harness.md at bef31dd3, "Why it drives the WebView rather than the compiler directly"`): `twinBASIC.exe <project.twinproj>` is the shell, hosts the WebView2, and is the only one given the project; `twinBASIC_win32.exe --ide=<shell pid>` serves `ide\` over HTTP on an ephemeral port; `twinBASIC_win32_noDEP.exe --compiler=<opaque token>` is the compiler. Add-ins load into the compiler process (P10, `WIP.HelpAddin.md` "Loading"). The compiler also has `twinBASIC_nativedbg_win32.exe` attached as a child (`WIP.Harness.md at 5d4af2a3, "The IDE runs inside a job"`).
- **Console strings** [R]: the IDE page and compiler write the build log to the DEBUG CONSOLE; the harness parses its exact wording (section 4.5).
- **The page's four services** (docs `IDE/Status Bar.md`): COMPILER, FS, LSP, DEBUGGER. Status text `tB Services: OPERATIONAL | LIMITED | UNAVAILABLE`. On a switch of build target UNAVAILABLE for about 1 s (`WIP.Harness.md at 41bb2d1f, "Building for win64"`).
- **[P] launcher facts** (`.claude/launcher-re/REPORT.md`):
  - `twinBASIC.exe` is a 17 KB stub: `LoadLibraryA("bin\twinBASIC_ide_win32.dll")` relative to the CWD, call `TWINBASIC_INIT`, `ExitProcess(0)` (REPORT.md, "Process chain"). The CWD must be the install root; `scripts/lib/tb-launch.ps1 (removed; in git)` passes the exe's folder.
  - Children are started with `CreatePipe` + `CreateProcessW(inherit=1)`, environment NULL (inherits the shell's), stdout piped. Each child binds `127.0.0.1:0`, then writes a 4-byte LE port and a 38-byte braced GUID pass key to the pipe (REPORT.md, "Dynamic probe: processes and handshake (BETA 995, 2026-10-02) [m]"). The compiler binds six consecutive ports; the first is the root port.
  - The shell also runs `twinBASIC_win32_LAA.exe settings "<%APPDATA%\twinBASIC\packages\X.twinpack>"` once per user package at start (REPORT.md, "Dynamic probe: processes and handshake (BETA 995, 2026-10-02) [m]"). Undocumented verb. Start cost grows with the user's package count.
  - `hostAppObject` is an IDispatch host object with about 55 methods (REPORT.md, "Shell DLL (twinBASIC_ide_win32.dll)"). Names that appear in notes and tests: `CreateCompilerInstance`, `GetCompilerPassKey`, `GetCmdLine`, `OpenProject`, `Shell`, `OpenDevTools`, `Get/SaveIDESetting`, `OpenPackage` (native picker), `ChooseFolder` (native picker), `ReadFileDataBase64`, `CreateCommonFolders`, `GetPackagesList`, `SetAdditionalWebview2Url`; page globals `HostForceFocus()`, `HostReadFileDataBase64(path, cb)`. **No full catalogue exists in the notes**; extracting it from `<install>\ide\main.js` is a one-regex job.
  - Compiler switches (REPORT.md, "Compiler / server DLL (twinBASIC_win32.dll, 237 exports)"): `--ide= --threads= --keepalive= --cache= --cef= --compiler= --nocompile --host= --hostPort= --rootPort= --fsPort= --debugPort= --lspPort= --cmdLine= --overwrite --pass= --migrate= --createFusion= --rebuildTypelib=`. Fixed-port switches exist. `--ide=<pid>` starts a watchdog; `--compiler=<HWND>` is resolved with `GetWindowThreadProcessId` to find the owner pid.
  - **Replacing the launcher works**: a C stub replacing `twinBASIC.exe` and all `bin\twinBASIC_win32*.exe`, run through `tbbuild` on a private desktop, produced the expected diagnostic; no signature, parent or image check fired (REPORT.md, "Dynamic probe: processes and handshake (BETA 995, 2026-10-02) [m]").
  - An in-process compiler mode exists (`TWINBASIC_INIT_IDE`, `inProcessConnect`; the shell loads `twinBASIC_win32.dll` into its own process at 94 ms) (REPORT.md, "Compiler / server DLL (twinBASIC_win32.dll, 237 exports)", "Dynamic probe: processes and handshake (BETA 995, 2026-10-02) [m]").

---

## 2. Workarounds

Format: what is wrong, fault in, workaround, refs. Grouped A to G.

### A. Focus, desktops, dialogs

**W1. The IDE steals focus.**
- Wrong: the page calls `HostForceFocus()` from its own `window.onload`; `start /min` still brings the window to the front.
- Fault: PAGE calls a HOST method.
- Workaround: start the IDE on a private Windows desktop (`CreateDesktop`, `CreateProcess` with `STARTUPINFO.lpDesktop`). `--show`/`--hide`/`TBBUILD_SHOW` choose; `--show` spawns the IDE directly, no launcher, no job.
- Cost: a wedged IDE is invisible; every native dialog becomes unreachable.
- Refs: `WIP.Harness.md at c4b78564, "Compiling a twinBASIC project without the IDE in front of you"`; `scripts/lib/tb-launch.ps1 (removed; in git)`; `tb-ide.mjs, wantShow, launchIde, startIde`; `tbbuild.mjs, USAGE`.

**W2. Native Save dialog on Build with the default build path.**
- Wrong: a project whose `project.buildPath` is the default `${SourcePath}\Build\...` opens a native *Save* dialog on Build. On the private desktop it is invisible, the build never happens, and the WebView2 renderer stays responsive, so every health check passes.
- Fault: HOST/PAGE (the dialog is native). The compiler itself expands the template fine ([P] the `AllProjectsLoaded` reply carries the expanded path `...\Build\DiagLoad_win32.exe`, `launcher-re/probe/app-run14.txt` at 4023 ms), and `--buildAndExit32` wrote `Build\...exe` with no dialog. **Which part of the template triggers the dialog is not isolated.**
- Workaround: the harness never builds a tree it was given. It stages a copy and sets `project.buildPath` to an explicit folder, using the IDE's own name template `${ProjectName}_${Architecture}.${FileExtension}` (measured: variables in an explicit folder open no dialog, BETA 983). It also sets a harness-owned `project.id`.
- Refs: `WIP.Harness.md at fdce0ba9, "Capturing what a probe prints, not just whether it compiles", "Building for win64"`; `WIP.ExamplesBuild.md at 7b0e2d09, "Traps"`; `tb-project.mjs, header comment, stageProject`; `tbrun.mjs, header comment (item 1, the build path), buildPath`; `tbbuild.mjs, the settings it passes to stageProject`; the build-never-started message `tb-ide.mjs at c3d79211, buildProject`.

**W3. Other UI that waits for a human.**
- (a) Native pickers `hostAppObject.OpenPackage` and `ChooseFolder`: tests stub them from the page (`test/ide/packages.test.mjs, stubsJs, WAITING_JS`) and avoid `exportProject()` without `project.exportPath` (`ide-driving-survey.md, "c) IDE internals (BETA 995 main.js)"` [P]).
- (b) The compiler executable opens a modal `TWINBASIC ERROR` box on a damaged project and waits for ever. `bug_repro`'s `cli` mode runs every command on a private desktop in a job, and `tb-launch.ps1` polls every 250 ms for visible `#32770` boxes owned by the process or its job, reports each as `dialog <base64 JSON {title,text}>`, and presses OK (else first button, else WM_CLOSE). Refs: `scripts/lib/tb-launch.ps1 (removed; in git)`; `bug_repro.mjs, runCli`; `BUGS-TO-REPORT.md, "A damaged project file opens a message box, and the command waits until it is closed"`.
- (c) `--buildAndExit32` sits on a "Please wait..." box at 100% for an error the build reaches (see W4).
- (d) The page calls `alert()` at 37 sites (33 in `main.js`, 4 in `main2.js`), never `confirm()`/`prompt()`. An alert blocks the renderer. `attachIde` sends `Page.enable` and accepts every alert. **An alert open before the harness attached cannot be answered over CDP** (no dialog reported, `Page.handleJavaScriptDialog` says "No dialog is showing"); the harness marks `c.pageBlocked` and says so. Candidates: "IDE startup failure", "Bad command line syntax.". Refs: `tb-ide.mjs, attachIde`; `WIP.Harness.md at bef31dd3, "Operating the IDE and reading it"`; `WIP.HelpAddin.md` "Dialogs".
- (e) After four compiler crashes in a minute the IDE switches itself to safe mode (`nocompile` target) with a message box; "Compiler crash loop detected. Restarting in SAFE mode." (`WIP.Harness.md at bef31dd3, "Building for win64"`; `bugs/filed/embed-package-without-packages-folder/REPORT.md`).
- (f) A compiler that is handed wrong package bytes stops at a native run-time error box nobody sees, then dies; the page's `getTypeLibrariesInfo` is never answered ([P] `RESUME-tooling-review.md` (gone; in no history)).

**W4. `--buildAndExit32` / `--buildAndExit64` are unusable.**
- Wrong: nothing is written to stdout or stderr; exit 0 with the exe written when the error is in code nothing calls; for an error the build reaches (unknown symbol, no `Sub Main`, bare `Dim`, `y = 1` under Option Explicit) it never exits. Measured BETA 983 and 995.
- Fault: HOST (IDE executable).
- Workaround: drive the IDE (this is why tbbuild exists).
- Refs: `WIP.Harness.md at 5f8fb374, "Compiling a twinBASIC project without the IDE in front of you"`; `BUGS-TO-REPORT.md, "--buildAndExit32 writes nothing, exits 0 on a project with errors, and hangs on a failing build"`; `tbbuild.mjs, header comment (why this)`.

**W5. "Bad command line syntax."**
- Wrong: `parseCommandLine()` in `ide/main2.js` splits the raw command line on `" "` and pushes every token, so a trailing space becomes an empty second file argument and the launch is refused. PowerShell `Start-Process` appends exactly that space. Loading through `root.loadProject` afterwards flashes the splash and New/Open dialog.
- Fault: PAGE.
- Workaround: assemble the command line by hand in `tb-launch.ps1`; pass the project on the command line; `spawn(exe,[path])` with an argv array for `--show`.
- Refs: `tb-ide.mjs, launchIde`; `scripts/lib/tb-launch.ps1 (removed; in git)`; `WIP.Harness.md at bef31dd3, "Compiling a twinBASIC project without the IDE in front of you"`.

### B. Process model and cleanup

**W6. A tree kill races the IDE's compiler restarts; orphans hold install files.**
- Wrong: after a crash the IDE restarts its compiler; one started while `taskkill /T` walks the tree survives (about 1 crash-fixture run in 12): a `twinBASIC_win32_noDEP.exe --compiler=...` with `nativedbg` attached, holding the install's files.
- Fault: HOST/PAGE lifecycle. The IDE restarts its compiler by itself, and a compiler started during a kill outlives its parent. [P] The compiler has a watchdog on the IDE pid (`REPORT.md, "Compiler / server DLL (twinBASIC_win32.dll, 237 exports)"`), yet the orphan was observed holding files; the notes do not explain that.
- Workaround: `tb-launch.ps1` creates a job with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, starts the IDE `CREATE_SUSPENDED`, assigns it, resumes it, no breakaway. The launcher PowerShell lives as long as the IDE; Node's own kill-on-close job makes it die with Node, closing the IDE's job. Killing only `tbbuild` mid-compile ended all 13 processes (shell, page server, compiler, nativedbg, 7 WebView2, 2 console hosts). **`--keep` gets no job** (a job dies with the launcher, a detached launcher exits at once without a pid). `--show` has none either.
- Refs: `WIP.Harness.md at bef31dd3, "The IDE runs inside a job"`; `scripts/lib/tb-launch.ps1 (removed; in git)`; `tb-ide.mjs, startIde`.

**W7. Ending an IDE.**
- Wrong: an IDE showing a modal ignores a normal close; `taskkill /IM twinBASIC.exe` would kill every other session's and the user's IDE.
- Workaround: kill by the launcher-reported pid (`taskkill /PID /T /F`); the helper reports the pid on stdout; wait up to 5 s for the process to be gone before tidying the registry (`taskkill` only asks); an async variant so other lanes' CDP timers are not frozen (`shutdownIdeAsync`); port is free about 15 ms after (once 2 s).
- Refs: `tb-ide.mjs, killTree, shutdownIdeAsync, shutdownIde, waitForExit`; `WIP.Harness.md, "Compiling a twinBASIC project without the IDE in front of you"; WIP.Harness.md at 9f96da70, "One project per IDE, and that is the scaling unit"`; `WIP.md, "Driving the twinBASIC compiler"`.

**W8. DevTools port collisions.**
- Wrong: the harness attaches to whatever page answers on its port; Windows may reserve a port (bind gives EACCES with nothing listening); a lingering `msedgewebview2.exe` held a lane port and stopped `examples.bat` twice.
- Workaround: bind the port for a moment first; wait 10 s; refuse naming the holder (`netstat` + `tasklist`).
- Refs: `tb-ide.mjs, launchIde, waitForPort, portListeners, portTaken`; `WIP.Harness.md at 9f96da70, "One project per IDE, and that is the scaling unit"`; [P] `RESUME-tooling-review.md` (gone; in no history).

**W9. COM servers a probe leaves behind.**
- Wrong: `CreateObject("Excel.Application")` yields an `EXCEL.EXE` whose parent is `svchost.exe`; no tree kill or job reaches it; DCOM does not reclaim it on a timer (563 s later still running).
- Fault: user code, not the IDE.
- Workaround: before/after process snapshot (`Get-Process | ConvertTo-Json`, about 0.4 s per snapshot), restricted to new + image allowlist + windowless.
- Refs: `tbrun.mjs, header comment (item 7, a COM server the probe started), reapOrphans, snapshotProcesses`; `WIP.Harness.md at bef31dd3, "Capturing what a probe prints, not just whether it compiles"`; `WIP.ExamplesBuild.md at 7b0e2d09, "Traps"`.

**W10. Files held after a process is gone.**
- Wrong: a loaded add-in DLL cannot be overwritten (EBUSY) or deleted (EPERM) while the compiler runs, and for a few tens of ms after it exits; `rmSync`'s own retries do nothing on Node 24.13.
- Workaround: `removeTree` retries up to 5 s; `addAddin` retries 2 s and also on EIO; the DLL is built into the lane's work folder, never into `addins`.
- Refs: `tb-ide-copy.mjs, addAddin, removeTree`; `WIP.Harness.md at a9bbbb50, "A private IDE for every lane"; WIP.Harness.md at bef31dd3, "Building an add-in and loading it"`.

**W11. A run that dies leaves its lanes' IDEs running on invisible desktops** holding their workspaces (bare `EPERM` on the next run). Fixed by the job object (W6); the harness explains the EPERM and says to end the `twinBASIC.exe` whose command line names that folder, by pid. Refs: `WIP.ExamplesBuild.md at 768ca42f, "Traps"`.

### C. Driving the page over CDP

**W12. Reaching the page at all.**
- WebView2 honours `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`, so the IDE is started with `--remote-debugging-port=<port> --remote-allow-origins=*` and the page target containing `main.htm` is attached over a **raw** CDP client (puppeteer's `connect()` hangs on exactly the blocked-by-alert state).
- Every CDP call has a 30 s limit. A frame that is not JSON is dropped (a throw in the event callback would end every lane).
- `attachIde` sleeps 1 s **before** each attempt and tries up to 60 times, so the first attach is never before 1 s.
- Refs: `tb-cdp.mjs, attach, connect`; `tb-ide.mjs, startIde, attachIde`; `WIP.Harness.md at bef31dd3, "Compiling a twinBASIC project without the IDE in front of you"`.

**W13. Knowing a compile has finished.** See section 4.3. Short version: the page's window never says. Old rule (until 2026-10-03): status OPERATIONAL and unchanged for 5 s at 1 Hz, "nearly half of a run" (11 s to 6 s on a one-file template). New rule: watch the page's websocket traffic through CDP's Network domain and end 300 ms after the latest compile completed, if the window agrees (same four counts and a row each). Falls back to the 5 s rule if the traffic never shows an end or a dialog blocked the page. Refs: `WIP.Harness.md at bef31dd3, "Compiling a twinBASIC project without the IDE in front of you"`; `tb-wire.mjs`; `tb-ide.mjs, waitForCompile, EARLY_QUIET_MS`; commit `0e3779b3`.

**W14. Reading all four severities.**
- Wrong: the Problems panel hides hints and info by default (`hideGroup3`/`hideGroup4`), and the IDE's own copy-report helper is errors-only (`generateCopyPasteTextForProblem(node, true)`). A project with a warning then showed `0 rows against 0/2/0/0` and exited 3 (the code comment calls the invariant unsatisfiable on any project with a warning).
- Workaround: clear the four group flags, walk the panel's backing data reading severity, line and char from each node's custom data, restore the flags, all in one synchronous `Runtime.evaluate`. Counters and rows are read in the same evaluate (read separately they race).
- Refs: `tb-ide.mjs, BUILD_STATE_JS, CRASH_JS, compileOutcome`; `WIP.Harness.md at bef31dd3, "Compiling a twinBASIC project without the IDE in front of you"`.

**W15. Compiler crash is invisible in the status bar.** See W16/4.4. Refs: `tb-ide.mjs, CRASH_JS, awaitCrashName`; `WIP.Harness.md at bef31dd3, "Compiling a twinBASIC project without the IDE in front of you"`; `WIP.ExamplesBuild.md at 4efc4ec4, "Traps"`.

**W16. Real input, and reading backing data.**
- `#buildIcon` is a plain DIV behind the IDE's pointer handling: `element.click()` does nothing; needs `Input.dispatchMouseEvent` press and release at its centre. `click` also checks the hit target, scrolls only when hidden or covered, retries 100 ms up to 5 s, and installs a one-shot capture-phase `pointerdown` listener to catch the page moving between aim and press. Keys are one real key-down/up pair per character.
- Lists and the DEBUG CONSOLE are virtual: read `debugConsoleContent.dataNodes`, not the pane (a 120-line probe came back with 11). Entry = `<span class=COLOR><span class=ts>TIME</span>TEXT</span>`; decode on a detached node; the timestamp is always in the data.
- A console entry is stored HTML-escaped; **text continuing a line left open by `Debug.Print ...;` is escaped twice** (twinbasic#2444), so `&` reads as `&amp;`. The harness returns what the console shows.
- Refs: `tb-click.mjs`; `tb-input.mjs, pressKey, typeText`; `tb-ide-console.mjs, header comment, consoleJs`; `WIP.Harness.md at bef31dd3, "Capturing what a probe prints, not just whether it compiles", "Operating the IDE and reading it"`.

**W17. Build success is read from log lines.** See section 4.5. Refs: `tb-ide.mjs, buildProject, llvmLicence, buildLines`.

**W18. `Debug.Cls` erases evidence.**
- Wrong: the IDE does not clear the console when a build starts; the linker writes `[LINKER]` lines after the build; a `[RunAfterBuild]` Sub's first `Debug.Cls` erases the build log, and a callee's code-generation failure is reported before the probe's first statement and then erased by that same clear.
- Workaround: probe must start with `Debug.Cls`; the harness wraps the page global `clearDebugConsole()` (called by name from the compiler's clear event, the pane's Clear command and on project close) and keeps what each clear erases; a failure line after the last `[BUILD] Executing` line exits 2.
- Refs: `WIP.Harness.md at 5d4af2a3, "Capturing what a probe prints, not just whether it compiles"`; `tb-ide-console.mjs, KEEP_CLEARS_JS, keepClears, keptClears`; `tb-run.mjs, checkCapture`; `tbrun.mjs, reaped`.

**W19. Run end is unknowable by silence.**
- A probe that ends early (`End`, or an unhandled error in LLVM-compiled code) leaves the console unchanged exactly like a finished one. tbrun moves `[RunAfterBuild]` (blanked to spaces so diagnostics keep their positions) onto an appended wrapper Sub that calls the probe then prints `[tbrun] the probe returned`; absence of the sentinel = exit 5. A probe that leaves a form loaded makes the IDE print `[DEBUGGER] Waiting for remaining forms to close...` after the sentinel (allowed). check_run's dispatcher unloads every form after each sample.
- Refs: `tb-probe.mjs, wrapProbe, sentinelIndex, AFTER_RETURN_RE`; `WIP.Harness.md at c4c0595f, "Capturing what a probe prints, not just whether it compiles"`; `WIP.ExamplesBuild.md at 7b0e2d09, "The form template"`.

**W20. Switching build target restarts the compiler.**
- `buildConfigSelector` options: `win32`, `win64`, `nocompile` (safe mode). Setting the value and calling `onchange` runs `changedActiveBuildConfig`, which saves the target for the project's path and calls `restartCompilerSafely` (kills the compiler). New compiler = the target's own (`twinBASIC_win64_noDEP.exe`). A project opening with a remembered target goes through the same switch before it loads.
- Status bar: OPERATIONAL for about 250 ms after the switch, UNAVAILABLE until the new pid appears (about 510 ms), LIMITED until OPERATIONAL at about 1.4 s (BETA 983, 50 ms sampling). A fixed pause counts the flap as a crash. Harness waits for `g_CurrentCompilerProcessId` to change (250 ms poll, 60 s limit), then for the compile.
- The target is set on every run, win32 included (an entry somebody left would decide the build).
- Refs: `WIP.Harness.md at bef31dd3, "Building for win64"`; `tb-ide.mjs, setBuildTarget, awaitNewCompiler, TARGET_JS`.

### D. One project per IDE, concurrency

**W21. Reusing a live IDE wedges it.** `root.loadProject` against a running IDE: `Runtime.evaluate` stops returning while browser-level CDP answers and no dialog is pending, so the renderer is blocked inside a synchronous host call. Hence **one project per IDE, and lanes are the scaling unit** (3 projects: 26 s sequential, 10 s in parallel, early measurement). Concurrency needs distinct: DevTools port, WebView2 user-data folder (`%TEMP%/tbbuild-wv2-<port>`), IDE TEMP/TMP (`%TEMP%\tbbuild-tmp-<port>`, emptied at each launch), private desktop (`tbbuild-<port>`), workspace, `project.id` (`laneProjectId`). Fault: PAGE. Refs: `WIP.Harness.md at 9f96da70, "One project per IDE, and that is the scaling unit"`; `tb-ide.mjs, startIde`; `tb-project.mjs, laneProjectId`.

**W22. Two IDEs on one source tree both wedge**, distinct ports notwithstanding; each lane owns a workspace. Two projects sharing one `project.id` confuse the IDE's recents list. Refs: `WIP.ExamplesBuild.md at 768ca42f, "Traps"`; `WIP.Harness.md, "Compiling a twinBASIC project without the IDE in front of you"`.

**W23. Shared TEMP breaks type-library writes.** When several IDEs build at once with one TEMP, a build now and then fails: `[TYPELIB] failed to finalize typelibrary.  Disk error?`, `[LINKER] FAILED to create type library`, `[BUILD] failed`. 8 failures in 192 builds with one TEMP for eight IDEs; 0 in 192 with a TEMP each; 0 of 120 with one or two IDEs. The compiler imports `GetTempFileNameW`; a name two processes both take fits the counts (**[I]-grade: not proved**). Fault: COMPILER. Workaround: per-IDE TEMP. Refs: `BUGS-TO-REPORT.md at ccbc0e56, "Builds running at the same time in one TEMP folder sometimes fail to write the type library"`; `WIP.ExamplesBuild.md at c4c0595f, "--build and --llvm: what a compile does not ask"`; `tb-ide.mjs, startIde`.

**W24. WebView2 profile.** The IDE's default profile is `%LOCALAPPDATA%\twinBASIC\v0` (WEBPAGE panel: `%LOCALAPPDATA%\twinBASIC_WebPanel\v0`). The harness sets `WEBVIEW2_USER_DATA_FOLDER=%TEMP%/tbbuild-wv2-<port>` per port (never deleted by the harness). The notes list it as part of "distinct per port" but do not say why a shared folder fails [I: WebView2 wants one set of browser arguments per user-data folder, and the DevTools port is one]. The folder persists across runs on the same port, so repeat runs have a warm profile and a new port a cold one; the cost difference is unmeasured. Refs: `WIP.HelpAddin.md` "IDE state outside the install"; `tb-ide.mjs, startIde`.

**W25. The harness's environment leaks into user code.** `[RunAfterBuild]` and debuggee code run in the compiler process, which inherits `WEBVIEW2_USER_DATA_FOLDER`, `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` (and `TB_ADDIN_TEST`, `TEMP`, `TMP`, `APPDATA` when set). A WebView2 control in a probe then joins the IDE's browser with other options and fails (8007139F ERROR_INVALID_STATE; BETA 995). `bug_repro`'s run probe clears both variables for the length of `Main`. Refs: `bug_repro.mjs, PROBE`.

**W26. `--llvm` with four lanes can hang a build** (4 of 52 builds reported nothing for 120 s; one at a time they build). Not narrowed; `examples.bat` builds a failed batch a second time. [P] the compiler starts a helper `twinBASIC_win64.exe --threads=1 --keepalive=1 --cache=1`; "is it a shared LLVM cache?" is open. Refs: `WIP.Harness.md at 3dbb4591, "Compiling a twinBASIC project without the IDE in front of you"`; `WIP.ExamplesBuild.md at e2e3eccd, "--build and --llvm: what a compile does not ask"`; [P] `launcher-re/RESUME.md at 78538a2d, "Verified 2026-10-03 (results in tbbuild-wire/, beside the earlier ones)"`.

### E. State outside the install

**W27. Registry writes (the big one).** Every IDE the harness starts writes under `HKCU\Software\VB and VBA Program Settings\twinBASIC_IDE` (shared by every installed build): `IDESettings` (13 values: `GENERAL`, `GENERAL2`, `LAYOUTv2`, `WEBPANEL_SETTINGS`, `targetArchitectureMemory`, the licence values, ...), `ProjectState` (one value per project ever opened, up to 34 KB each: tabs, watches, DEBUG CONSOLE history), `RecentlyOpened` (21 slots), `Window` (6). One `examples.bat` run adds 41 values and fills the recent list. Starting an IDE from a path the `.twinproj` association does not name rewrites `HKCU\Software\Classes\.twinproj` and `twinBASIC.ProjectFile` (`DefaultIcon`, `shell\open\command`).
- Workaround, `tb-registry.mjs` (rule: leave everything as found):
  - sweep by prefix the entries of folders only the harness writes to (`%TEMP%\tbrun\<port>`, `%TEMP%\tbbuild\<port>`, `%TEMP%\tbexamples\...`), also at run start (an earlier run may have died); a prefix must lie inside TEMP or it is refused;
  - snapshot and restore a **named** project's `ProjectState` and place in the recent list;
  - put the recent list back as found (keep no more copies of a path than before, restore entries that fell off the end, never bring back an entry in TEMP);
  - restore the association keys value by value, writing only differences, unless they named TEMP when the run began (another run's IDE copy);
  - delete `targetArchitectureMemory` entries (one JSON object in `IDESettings`, keyed by project path) under the harness folders before and after; snapshot/restore a named project's entry;
  - restore the IDE's theme (`colorTheme` in `IDESettings\GENERAL`, JSON written with a tab indent) because a scenario switches it;
  - add-in runner: also record, delete and restore every `SaveSetting` application a lane names.
- Mechanics: .NET registry API via `powershell -EncodedCommand`, **one spawn per request**, request on stdin as UTF-8 JSON (state can reach 34 KB; env vars stop at 32 K), answer on stdout; not `reg.exe` (mangles value names outside the console code page). Silence `$ProgressPreference` (progress goes to stderr as CLIXML). Refuse a restore of a key shallower than three segments. Every delete tolerates a missing value (concurrent runs race). `WriteValueIf` writes only if the value is unchanged since read.
- **One process owns the tidy per run**: `startTidy` sets `TB_REGISTRY_OWNER`; a child sees it and leaves the registry alone; the owner pid must be alive. No tidy under `--keep`.
- IDE bug interplay: with fewer than 21 recent entries the IDE fills every empty slot with copies of the last entry (new installs have it too; `BUGS-TO-REPORT.md at d9a4286f, "The recent-projects list fills its empty slots with copies of its last entry"`), and a full list loses its oldest entry per project opened.
- Verified by `scripts/check_tb_registry.mjs` (not a gate; needs real registry).
- Refs: `WIP.Harness.md at 3fba25f8, "What a run leaves in the registry, and putting it back"`; `tb-registry.mjs, header comment, SCRIPT, request, finishTidy, startTidy`; `WIP.HelpAddin.md` "IDE state outside the install".
- Cost: a plain `tbbuild` (named project) makes **4 PowerShell spawns in `startTidy` and 4 in `finishTidy`**; with `--build` 5 + 4; `tbrun` 5 + 4 plus 2 process snapshots. Notes put one tidy at "a second or more of PowerShell" (`WIP.Harness.md at a9bbbb50, "A private IDE for every lane"`). [I: about 0.3-0.5 s per spawn.]

**W28. Add-ins load into every compiler.**
- Wrong: the compiler loads every DLL in `<install>\addins\win32|win64` (the shipped install holds `tbGlobalSearchAddIn1.dll` in both) and in `%APPDATA%\twinBASIC\addins\<arch>`, from the folder the page sends it (`commonFolderRootPath`), as it starts. So every `tbbuild`/`tbrun`/`examples.bat` compiler loads the Global Search add-in and whatever the user installed; an add-in runs code per project load.
- Workaround for test lanes: a private copy of the install (`makeIdeCopy`: 380 ms, 57 MB without `projects\` and `addins\`, folder name kept so `buildNumber` works, marker file, only inside TEMP) with empty add-in folders, plus a private `APPDATA` per lane IDE; `checkAddinsRoot` verifies afterwards. **`tbbuild`/`tbrun`/`examples.bat` do not do this**: they use the real install and the user's `APPDATA` (the same folder holds the user's downloaded packages), and only `TB_ADDIN_TEST=1` keeps an add-in from acting outside the IDE.
- Starting a copy re-points the `.twinproj` association at the copy (W27 restores it).
- Switching target loads the other bitness's folders; a compiler restart reloads every add-in; holding Shift while a project opens skips them (PAGE only sends the load request when Shift is up). The notes do not say whether a host that never sends the load request loads none [I: plausible].
- Refs: `WIP.Harness.md at 41bb2d1f, "A private IDE for every lane"; WIP.Harness.md at bef31dd3, "The add-in test runner"`; `tb-ide-copy.mjs`; `tb-ide-addins.mjs`; `WIP.HelpAddin.md` "Loading" (P6, P7, P9).

**W29. `TB_ADDIN_TEST=1`** is set in every IDE's environment so an add-in does nothing outside the IDE (prints `open <url>` instead of starting a browser). It reaches the compiler and add-ins, including after restarts (P10). Refs: `tb-ide.mjs, ADDIN_TEST_ENV, startIde`; `WIP.Harness.md at 5f8fb374, "An add-in under test opens nothing"`.

**W30. IDE options in the user's settings change harness results** and are not pinned. Known: the three LLVM options (maximum threads default 1, complex-procedure reporting threshold 10 s, keep cache process alive after exiting the IDE default on), theme, "show memory and resource usage", "restore editors state when opening project" (ticked in the docs' picture), licence. Only the theme is restored. [P] these options travel to the compiler in its first two requests (`llvmThreads`, `slowMs`, `keepCache`, a trace flag, the 88-character licence key; flag bits for memory usage and icon-cache refresh). The harness inherits whatever the user set. Refs: `docs/IDE/Menu/Tools.md`; `docs/LLVM/Getting-Started.md at 1cdf98bf, "General LLVM options"`; `tb-registry.mjs at 768ca42f, snapshotTheme, restoreTheme`; [P] `PROTOCOL-client.md, "3.1 Root channel (client -> server requests; all numbers i32 unless noted)"`, `PROTOCOL-verified.md, "2. Root opcodes", "procMonInfo (run39, run40)"`.

**W31. Install and per-user folders are left alone by a compile.** [M] BETA 983: a compile, a compiler crash and a tbrun build-and-run left all 233 install files byte-identical, mtimes included, and `%APPDATA%\twinBASIC` unchanged. BETA 995: the install's 235 files byte-identical after exports, a tbbuild and two tbrun runs (`%APPDATA%` not re-checked). A compile's whole footprint outside its temp folders is the registry. Refs: `WIP.Harness.md at c4c0595f, "A private IDE for every lane"`; `WIP.HelpAddin.md` P11.

### F. Project files and the compiler executable

**W32. The compiler executable's `import` and `export` verbs are not used.** Reasons: `import` exits 999 with nothing written when `Packages` holds a folder (twinbasic#841; the install's Samples 8, 17, 23 and the VBCCR template are such projects); both verbs exit 0 after every failure they report (only a last line `... DONE` says success); neither writes a path of 260 characters or more; `import` packs a folder's files in reverse alphabetical order where impexp uses alphabetical, and the order can decide what compiles. The harness packs and unpacks **in process** with `scripts/impexp.mjs` (`packTree`, `unpackProject`), MIT licensed, a documented container (`MAGIC 0xea0ba51c`, version 1, categories Default/References/Resources/Sources/Settings/ImportedTypeLibraries/Miscellaneous/Packages, CRLF for `.twin/.bas/.cls`, `.meta` left out, `.git` never packed, the five standard folders added when missing because a package without `Packages` puts the compiler in a crash loop). Refs: `WIP.Harness.md at 41bb2d1f, "Getting at the .twin sources"`; `impexp.mjs, CATEGORY_BY_NAME, CATEGORY, DOCUMENTS`; `tb-project.mjs, unpackProject, packTree`; `bugs/filed/import-packages-folder/REPORT.md`; `bugs/filed/embed-package-without-packages-folder/REPORT.md`.

**W33. Rules for anything that does run the executable** (`bug_repro` `cli` only): use backslashes (a folder with forward slashes fails with `output folder does not exist and could not be created`, exits 0, creates nothing; the project path is prefixed `\\?\`, so it must be full); redirect stdin when looping (`</dev/null`, or the executable consumes the loop's input); run on a private desktop in a job with dialogs closed (W3b). Refs: `WIP.Harness.md, "Getting at the .twin sources"`; `BUGS-TO-REPORT.md, "export and import stop at the 260-character path limit, apart from the one path they prefix with \\?\", "export refused for lack of --overwrite still writes part of the tree", "export needs a full, backslashed project path, and no folder path may use forward slashes"; BUGS-TO-REPORT.md at 4192f106, "import of a folder with no Settings file fails without saying why"`.

**W34. Project settings the harness edits** (`Settings` is JSON with tab indent, `JSON.stringify(staged,null,"\t")`, `tb-project.mjs, stageProject`): `project.buildPath`, `project.id`, `project.name` (read), `project.buildType` (add-ins must be `Standard DLL`), `compiler.debugOptions`, `compiler.buildOptions` (tbbuild --llvm, tbrun --llvm/--compiler-options). Templates add `project.references` entries by hand (`id`, `name`, `symbolId`, `isCompilerPackage`, version fields, optional `overrideSymbol` for a package's private half, `path32/path64` for the stdole type library), `project.warnings` `{errors,hints,ignored,info,warnings}` arrays of `TBnnnn`, `project.optionExplicit`, `project.startupObject`, `runtime.useUnicodeStandardLibrary`. Harness project ids all start `7B247`, role digit, then the lane port in hex. Refs: `test/example-projects/console/Settings`; `WIP.ExamplesBuild.md at 7b0e2d09, "Embedded packages: the TWINSERV package cache"`; `tb-project.mjs, laneProjectId`.

**W35. Choosing the compiler binary** [P]: `CreateCompilerInstance(isMain, "win32"|"win64", noCompile, liveDEP, liveLAA)`. In the probe run the first compiler (the `noDEP_LAA` variant) answered `LoadProject` with -5 ("wrong LAA awareness") and the shell ended it and started `twinBASIC_win32_noDEP.exe`; the page re-tries on error codes -4..-6 with flipped DEP/LAA (`PROTOCOL-client.md, "3.1 Root channel (client -> server requests; all numbers i32 unless noted)"`). Whether a normal (non-probe) run starts two compilers is not established in the notes ([P] `RESUME.md at 78538a2d, "Verified so far"` speaks of "the first compiler's root socket"). `--arch win64` always costs a second compiler: the project opens in the remembered/default win32 compiler, compiles, then the switch kills it and starts the win64 one (W20).

### G. Compile-result hygiene (check_examples, sweeps)

**W36. A batch that reports nothing is not clean: a canary rides in every batch.** Module `tbxCanary` with `[EnforceWarnings(TB0005)]` and a `#Warning` must draw warning TB0005 (a plain `#Warning` vanishes when the project ignores TB0005 and becomes an error when it promotes it). A read with no errors that lacks the canary is read again, then split; a unit that stays silent stops the run (exit 2) without being blamed. Real errors in a read already prove the page published. One sweep build in 136 drew ACCEPT for all three canaries (cause not established). Refs: `WIP.ExamplesBuild.md at 7b0e2d09, "What a batch runner must do"`.

**W37. Crash isolation.** In-process compiler: one bad sample takes the batch's result. The unit named by the crash report is built alone and the rest without it (3 builds and 22 s vs 7 builds and 48 s by halving, on a nine-sample page); no name: bisect, O(log n) builds; a crash needing several samples is searched for and all members blamed. A failed build is isolated as a crash (code 5), and built twice before halving. Refs: `WIP.ExamplesBuild.md at 7b0e2d09, "What a batch runner must do", "--build and --llvm: what a compile does not ask"; WIP.ExamplesBuild.md at d93117b8, "What a batch runner must do"`.

**W38. A diagnostic that lands in a package's own source** (`Packages/WinServicesLib/Sources/ServiceCreator.twin [10,20]: TB5079 Unrecognized datatype symbol 'T'`) with no row in the sample: one build of the empty template decides whose row it is (memoised per template). Refs: `WIP.ExamplesBuild.md at 7b0e2d09, "A diagnostic that lands in a package's own source"`.

**W39. Build-time collisions a compile does not have**: `expect-error` samples batched apart (a project with an error is not built); a unit with its own `Sub Main` gets its own project without the template's Main (two Mains compile, binding the startup object fails); two `[DllExport]` names collide at link; `[RunAfterBuild]` is one per project (TB5114) so check_run uses one dispatcher. Refs: `WIP.ExamplesBuild.md at 7b0e2d09, "check_run: one dispatcher per batch"; WIP.ExamplesBuild.md at beb0080c, "--build and --llvm: what a compile does not ask"`.

---

## 3. Where the time goes

### 3.1 Measured totals

The unit is the whole `node scripts/tbbuild.mjs` process wall clock (Node start, `startTidy`, launcher, IDE, compile, shutdown, `finishTidy`) unless stated.

| What | Time | Source |
|---|---|---|
| tbbuild, one-file template, solo, quiet machine, after wire wait | **6.1-8.1 s** (HelloWorld 6.1-6.3, `_Standard EXE` 6.1-6.2, VBCCR template 6.1-8.1; three runs each) | [P] `launcher-re/RESUME.md at 78538a2d, "Verified 2026-10-03 (results in tbbuild-wire/, beside the earlier ones)"`; `WIP.Harness.md at c4c0595f, "Compiling a twinBASIC project without the IDE in front of you"` |
| same, before wire wait (5 s still-window) | 10.9-11.9 s | same |
| tbbuild compile-only, 32 install samples and templates, 4 lanes, loaded machine, wire wait | median **8.2 s**, min 7.0, max 9.8; old rule median 13.0 s | [P] computed by me from `launcher-re/tbbuild-wire/cmp-samples.json` |
| same, 41 `bugs/` projects | median 8.3 s (7.0 to 15.9); old 13.3 | same, `cmp-bugs.json` |
| `--build`, 21 samples that build clean | median 8.8 s (7.8-10.9); old 12.8 (so the link adds about 0.6 s median here, though the sets differ); per project 12.5-15 s old vs 7.8-10.9 s new | `cmp-build.json`; `RESUME.md at 78538a2d, "Verified so far"` |
| `--arch win64`, all 32 | median **13.6 s** (9.7-32.2); old 23.7; i.e. the switch adds about 5.4 s median | `cmp-arch.json` |
| `--llvm`, 18 samples, 4 lanes | median 11.2 s (8.6-21.3); old 17.4 | `cmp-llvm.json` |
| `tbrun` (compile, build, run, capture, tidy, snapshots), BETA 995 | **18.6-21.8 s** typical; 25.1, 30.5 and 32.0 s seen; `20-31 s` in another note | [P] `beta995-probes/llvmharness/run-995.log`, `run2-995.log`; `RESUME-tooling-review.md` (gone; in no history); `WIP.Harness.md at c4c0595f, "Capturing what a probe prints, not just whether it compiles"` |
| `examples.bat` 1,144 samples | 127 s old, 76 s new, quiet machine; first run after a pause costs about 25 s more | [P] `RESUME.md at 78538a2d, "Verified 2026-10-03 (results in tbbuild-wire/, beside the earlier ones)"` |
| `examples.bat` now (1,197 samples, 33 `check_run`) | about 110 s | `WIP.md` build section; `WIP.ExamplesBuild.md at 515dfe89, "State"` |
| `examples.bat` first measurement, 1,082 fences, 16 projects, 4 lanes | 36.6 s wall incl. packing (about 9 s per build per lane) | `check_examples.mjs, header comment` |
| `sweep_attributes`, BETA 987 | 34,526 probes in 134 builds, 8-16 min on 4 lanes, i.e. about 14-29 s per build with about 258 probes each. **So "flat in project size" holds for small projects only** [I: my arithmetic] | `WIP.Harness.md at c4c0595f, "Sweeping every attribute at every site"` |
| Add-in build in a lane (BETA 983) | about 9-10 s; host IDE open about 9 s | `WIP.Harness.md at 41bb2d1f, "Building an add-in and loading it"; WIP.Harness.md at 1e63e388, "The add-in test runner"` |
| New IDE open + compile settled vs compiler restart + compile settled (BETA 983, old 5 s rule in force) | 7.6 s vs 6.6 s; restart's first add-in line 1.0 s after the click (4.4 s with another lane busy) | `WIP.HelpAddin.md` P9 ("Loading") |
| Compiler restart seen from the status bar (BETA 983, 50 ms sampling) | new pid at about 510 ms, OPERATIONAL at about 1.4 s | `WIP.Harness.md at 41bb2d1f, "Building for win64"` |
| Subprocess cost of starting `tbbuild` vs the IDE start | about 100 ms vs about 10 s (old figure) | `WIP.Harness.md at a9bbbb50, "Compiling a twinBASIC project without the IDE in front of you"` |
| Crash-restart cycle | about 1.3 s; second crash 1.6-1.9 s after the first (idle), 1.8-3.0 s with four IDEs; third as late as 6.4 s | `WIP.Harness.md at bef31dd3, "Compiling a twinBASIC project without the IDE in front of you"` |

Early or superseded numbers (kept so nobody re-quotes them): "roughly 40 s" was a guess; 8-11 s was true until the wire wait; 26 s vs 10 s for three projects was measured at 8-11 s each.

### 3.2 Stage boundaries that were measured

Instrumented run (a replacement launcher with socket capture, BETA 995, project `diag-load`, 3 small files; absolute times are inflated by the hooks). The clock is **milliseconds from the capture's first packet**, which is the first socket operation of any hosted process, not process start; how long after process start that is was not recorded. [P] `launcher-re/probe/app-run14.txt`, decoded by `probe/decode-app.mjs`:

| Event | ms | Note |
|---|---|---|
| harness's own "compile wait begins" mark | 307.8 | after the harness attached over CDP |
| page's first request to a compiler (`PreInitialize`) | **2253.7** | a first compiler; its `LoadProject` is refused at 2279.5 with -5 (wrong LAA awareness) |
| second compiler's first request | 2913.1 | 634 ms after the refusal: end the first, start the second, page reconnects |
| `LoadProject` sent | 2915.4 | |
| package 1 requested and supplied (VBA, 572 KB raw, 763,432 base64 chars) | push 2920.5, supplied 3030.9 | 110 ms |
| package 2 (VBRUN, 129 KB raw) | supplied 3081.6 | +37 ms |
| package 3 (VB, 2.8 MB raw, 3,781,884 chars) | supplied 3495.5 | **+410 ms** |
| package 4 (AppGlobalClassObject, 19 KB raw) | supplied 3577.5 | +12 ms |
| `LoadProject` reply | 4018.9 | 1103 ms after the request; 440 ms after the last package |
| both `compilationStarted` | 4041.4, 4043.6 | |
| diagnostics for the three files | 4048.4 to 4048.9 | **compile 4-7 ms** (5.2 and 3.9 ms in two captures, `PROTOCOL-verified.md, "9. The completion test on the live stream (run14, run15)"`) |
| earlier capture (`run10`): `LoadProject` reply | 744 ms after the request; package stream about 380 ms (1692 to 2072) | `PROTOCOL-verified.md, "Actual handshake"` |
| licence validation result pushed | about 1 s after `StartCompiler` | `run10`, 2380 to 3368 |

Real tbbuild run: the first compiler's root socket is created about **2.6 s after `launchIde` was called**, and `Network.enable` came before it (`RESUME.md at 78538a2d, "Verified so far"`, measured with `tbbuild-wire/why-not-early.mjs`, whose clock starts just before `launchIde`). The wire's compile-done lands 5.1-5.3 s before the old DOM rule ended (`RESUME.md at 78538a2d, "Status"`; `PROTOCOL-verified.md, "9. The completion test on the live stream (run14, run15)"`). With the old solo figure of 11.0 s that puts compile-done at about 5.7-5.9 s into a standalone tbbuild [I: my subtraction], and the new rule ended 0.2-0.4 s later (6.1 s total).

[I] Reading the two together: about 2.6 s from launch to the page's first compiler contact, then about 1.1 s (or 1.8 s if a first compiler is refused and replaced) to a compile result, then about 0.3 s of wait, leaving about 2 s of the solo 6.1 s for everything else: Node start, the 4+4 registry PowerShell spawns, the launcher's PowerShell with `Add-Type`, `attachIde`'s 1 s quantisation, shutdown. The two timelines have different origins, so this is a sketch with error bars of a second or more. **Neither the notes nor the code measure the harness-side items separately**; instrument before trusting it.

### 3.3 Harness-side costs visible in the code (unmeasured)

- `startTidy` + `finishTidy`: 8 PowerShell spawns (named project), 9 with `--build`; tbrun 9 plus 2 `Get-Process | ConvertTo-Json` snapshots (`tbrun.mjs, processesBefore` calls one about 0.4 s). `registry` requests: `tb-registry.mjs, request`.
- Launch: one PowerShell spawn that compiles the C# in `tb-launch.ps1` with `Add-Type` on every launch (about 280 lines), `CreateDesktop`, `CreateProcess`, suspended, job. Script travels in an env var because `-EncodedCommand` of it overflows the 32,767-character command line (`ENAMETOOLONG` at about 12,000 characters).
- `rmSync(%TEMP%\tbbuild-tmp-<port>)` and `mkdirSync` at every launch; port bind probe (`tb-ide.mjs, waitForPort, startIde`).
- `attachIde`: `sleep(1000)` before every attempt (min 1 s; up to 1 s quantisation after the page exists).
- `waitForCompile`: first sample at +1 s; 1 Hz scheduled samples; the wire wakes it early; `EARLY_QUIET_MS = 300` after the compile completed and the window agrees; while the wire is complete and the page has not caught up it samples every 50 ms for at most 2 s (`tb-ide.mjs, waitForCompile, EARLY_QUIET_MS`; `RESUME.md at 78538a2d, "What is written (docs repo working tree, on top of b22606df; nothing committed)"`).
- `setBuildTarget`: no cost when the target equals the project's; otherwise restart (about 5.4 s median measured).
- `shutdownIdeAsync`: `taskkill` + up to 5 s wait, normally under a second. Shutdown then tidy.
- `buildProject`: polls every 250 ms; failure line gets a 2 s grace for a later success line; default limit 120 s. `captureRun` polls every 400 ms; tbrun quiet period default 2.5 s but the sentinel normally ends it first; `check_run` batches 8 s quiet, 180 s limit (`check_examples.mjs at c3d79211, RUN_QUIET_MS, RUN_TIMEOUT_MS`).
- The page's Build command waits up to 5 s for the licence result before sending the build [P] (`PROTOCOL-client.md, "3.6 What sends each debugger and breakpoint message (BETA 995)"`), a candidate part of tbrun's extra 12-14 s over tbbuild. **tbrun's 18.6-21.8 s against tbbuild's 6 s is not broken down anywhere**; the link itself was 24 ms in a probe capture (`PROTOCOL-verified.md, "Build"`) and +0.6 s median in `--build`.

### 3.4 What the notes say about cold effects

- First `examples.bat` run after a pause: about +25 s [P].
- A new port means a cold WebView2 profile folder; a reused port a warm one (unmeasured).
- Four lanes on a loaded machine: samples median 8.2 s against 6.1 s solo.
- `tbbuild --llvm`: LLVM progress modal; LLVM has its own cache (a rebuild reported 0 and -10 within 6 ms); the harness kills the whole IDE job at the end of each run, which presumably also ends a keep-alive cache helper (the IDE option "keep cache process alive after exiting the IDE" is on by default) [I: unmeasured whether the cache persists across harness runs].

### 3.5 Facts that bear on a headless design (all [I] unless tagged)

- The compile is milliseconds; startup and project load are everything. Project load = the page streaming every referenced package's full source to the compiler as base64 text, one package at a time (about 0.66 s for VBA+VBRUN+VB+AppGlobal, of which VB is 0.41 s of host file read plus base64 in the page), then the compiler's own load about 0.44 s [P].
- The page is not needed for a compile result. What the harness gets from the page and host together: the compiler connection (the host mints port and key), the package stream, the project and settings handshake, the compiler-variant choice, and the summed counts. [P] wire detail is in `PROTOCOL-client.md`/`PROTOCOL-verified.md`.
- Skipping add-ins, the registry tidy, the per-run PowerShell, the WebView and the page's own startup leaves compiler spawn + package stream + compiler load. The BETA 983 figures put a whole compiler restart at about 1.4 s to OPERATIONAL, and restart + compile at about 1.6 s (6.6 s measured under the old rule, less its 5 s still-window).
- The cost of reusing one compiler across projects is unknown (W21 only tested the page).

---

## 4. What a headless compile must reproduce

### 4.1 Exit codes

**tbbuild** (`tbbuild.mjs, header comment (Exit codes), USAGE`; `tb-build.mjs, compileProject`; `tb-ide.mjs, compileOutcome`):

| Code | Meaning |
|---|---|
| 0 | compiled, 0 errors (warnings, hints, infos allowed) |
| 1 | project has errors (rows and summary printed); checked only after the LLVM licence check |
| 2 | harness could not run: refused command line (also a path that is not an existing `.twinproj`), no IDE, launch failure, no debug port in 60 s, project not exportable/packable, target switch failure, **`--llvm` on Community/Personal licence (wins over compile errors)**, or the harness crashed |
| 3 | compile never settled: IDE never reported the project open (message adds the page-blocked hint), or `unsettled: N rows against e/w/h/i in the status bar` (rows do not equal the sum of the four counts) |
| 4 | project crashes the compiler: a crash recorded in the DEBUG CONSOLE (with `last parsing:` files when named), or the status left OPERATIONAL 2 or more times |
| 5 | build failed after a clean compile (`--build`/`--llvm`); build log printed on stdout, failing line on stderr |

Stdout shape: optional `target: <arch>` line (when arch is not win32 or the IDE remembered another), each row, `--- N error(s), N warning(s), N hint(s), N info`, `built: <file>`, `dialogs: [...]`. `--json` object: `project, arch, openedIn, errors, warnings, hints, infos, idePid, kept, diagnostics, dialogs, built, buildLog`. Defaults: port 9333, timeout 180 s (`--timeout`). `tbbuild.mjs, jsonReport, r`.

**tbrun** (`tbrun.mjs, header comment (Exit), USAGE, reaped, exeRun, printed`):

| Code | Meaning |
|---|---|
| 0 | the probe ran and its output was captured |
| 1 | compile errors; rows and summary printed (on stdout) |
| 2 | harness failure, refused command line (missing source folder, no `Settings`), no IDE, IDE did not start or expose a port, compile never settled (tbbuild's 3 maps here), build failed after a clean compile (a `BUILD_FAILED` line left in the console), a probe whose code generation failed so it never ran, a callee's failure erased by the probe's `Debug.Cls`, `--llvm` on Community/Personal, `--exe` with no exe built, or a crash |
| 3 | no output: nothing in the console before `--timeout` (120 s), or the probe ran (`[BUILD] Executing` among what a clear erased) and printed nothing after its last `Debug.Cls` |
| 4 | compiler crashed or restarted twice while compiling (tbbuild's 4) |
| 5 | probe ended before it returned (no sentinel): `End`, or an unhandled error ending the run silently in LLVM code; output printed all the same |
| 6 | with `--exe`: the exe exited with a code other than 0, or was still running at `--timeout` and was ended; output and `exit N` printed. A run that would be 5 is 5 first |

`--json` fields: `exe, arch, lines, returned, licence, exeRun {file, exitCode, timedOut, lines}, idePid, reaped`. Defaults: port 9346, `--timeout 120`, `--quiet 2500`.

`bug_repro`'s own tables map these: `TBBUILD_EXIT = {0:0,1:1,2:2,3:4,4:5,5:1}`, `TBRUN_EXIT = {0:0,1:1,2:2,3:6,4:5,5:7,6:8}` (`bug_repro.mjs, TBBUILD_EXIT, TBRUN_EXIT, mapped`).

### 4.2 Diagnostics: rows, counts, severities

- Row text as printed (and as `check_examples`, `sweep_attributes`, `bug_repro` parse it): `{SEVERITY} <path> [line,col]: <TBnnnn message>`. Severity labels `{ERROR} {WARNING} {INFO} {HINT}`. The path is what the Problems panel's file header holds; the fixtures show `/<Project>/Sources/<File>.twin` and `/<Project>/Packages/<Pkg>/Sources/<File>.twin` for a package (no `twinbasic:` prefix, which the wire's URIs do carry), and one fixture a `C:\...` spelling; callers use the base name or match either separator. `check_examples` regex: `^\{(\w+)\}\s+(\S+)\s+\[(\d+),(\d+)\]:\s*(.*)$`. Lines and columns are **1-based**: the compiler's LSP positions are 0-based and the harness adds 1. HTML in captions is stripped and white space collapsed. Refs: `tb-ide.mjs, BUILD_STATE_JS, compileOutcome`; `check_examples.mjs, buildStaged`; `example-batches.mjs, runProbes`; `check_attribute_sweep.mjs, drawn`.
- LSP severities: 1 Error, 2 Warning, 3 Information, 4 Hint (the status bar's column order is hint then info, the opposite; guessing from it was wrong once). Counts printed as `[errors, warnings, hints, infos]`.
- **All four severities must be reported**, hints and info included, in one consistent read; **rows must equal the sum of the four counts** or the compile counts as unsettled (exit 3).
- Severities follow `project.warnings` (`errors/hints/ignored/info/warnings` arrays of `TBnnnn`); [P] the server applies the overrides, the client does nothing with them; defaults not listed come from the page (`TB0015`/`TB0030` hint; `TB0018-0021`, `TB0024`, `TB0025`, `TB0029` ignored) (`PROTOCOL-verified.md, "7. Diagnostics under load (run11, run12)"`). `[EnforceWarnings]` and `[IgnoreWarnings]` attributes matter to canaries.
- [P] The compiler publishes **one diagnostics notification per source file, clean files included**, and the `Settings` file gets none; every recompile republishes every file; counts per file sum to the totals; order is project order, not alphabetical (`PROTOCOL-verified.md, "7. Diagnostics under load (run11, run12)", "Recompiles and diagnostics"`). Positions can be zero-length. A renamed, moved or deleted file's old URI is never cleared by the compiler.
- Rows can name a **package's own source** with no row in the sample (W38).
- Canary and attribution rules in W36-W38.

### 4.3 Compile-completion detection

The harness's rule (`tb-ide.mjs, waitForCompile`, `tb-wire.mjs`):
1. The expected set = every `.twin` file in the page's file tree **outside References (specialItemId 1) and Packages (7)**, as `twinbasic:` + full path (the compiler publishes none for those two).
2. A compile opens at each `compilationStarted` event (debugger channel). Each diagnostics publish (language channel) records `uri -> [e,w,h,i]`. The compile is complete when every expected URI has published since the **latest** start.
3. A compile "generation" voids any compile in progress when one of the four compiler sockets is created or closed (so a compile from before a compiler restart never counts).
4. A compile that had already ended when the wait began does not count; a compile is believed only once it has been the latest for **300 ms** (each keystroke starts one).
5. The window must agree: status OPERATIONAL, the four status-bar counts equal the wire's sums, and one panel row per count; while the wire is complete and the window is not, sample every 50 ms for at most 2 s.
6. Fallback: OPERATIONAL and the whole sample unchanged for 5 s (1 Hz). Also for a blocked page. **`interface-extends-itself`**: `compilationStarted` x2 and not one publish ever; the harness reports it "clean" through the fallback (status bar 0/0/0/0) even though the project is invalid.
7. A project that crashes the compiler is decided by the crash rule first (W15).
8. Frames on the wire (`tb-wire.mjs, objects`): either a binary frame beginning `0xFFEAEAEA` followed by `int32 length + JSON` objects, or a single JSON text beginning `{`. Events look like `{"type":"event","event":"compilationStarted","body":{"compileId":"00000001"}}`; diagnostics are `textDocument/publishDiagnostics` with `params {uri, diagnostics[], errorCount, warningCount, hintCount, infoCount, docVersion}`. [P] Two `compilationStarted` events (00000000, 00000001) arrive within about 1 ms of load, so the first is always overtaken and never completes; a compile that a newer one overtakes stops publishing partway through (`PROTOCOL-verified.md, "5. debugger -- CONFIRMED, with additions", "7. Diagnostics under load (run11, run12)", "Recompiles and diagnostics"`).
9. After an edit burst use "latest compile done, then 300 ms with no newer start" ([P] table at `PROTOCOL-verified.md, "9. The completion test on the live stream (run14, run15)"` gives per-step times, 4-600 ms).

### 4.4 Crash detection and policy

- **Evidence**: the DEBUG CONSOLE, never the status bar (W15). Count of entries containing `NATIVE EXCEPTION`; files from lines matching `/ParsingFileStart, ([^<\s]+)/` (a thread dump). The IDE also writes `restarting from MEMORY [<project>]` (or `restarting from FILE`). [P] The compiler's own line is `<n> <time> NATIVE EXCEPTION: ACCESS_VIOLATION {unknown} [$addr:twinBASIC_win32.dll+offset]`.
- **Timing**: the IDE restarts the compiler 3 times before giving up; each cycle about 1.3 s; after the third the status is OPERATIONAL with zero counts; four crashes in a minute: safe mode (`nocompile`) and a message box.
- **Naming the file**: the first exception carries no thread dump. Only a compiler started in TRACE-MODE writes one, and the IDE switches that on in answer to the first exception and passes it to the restarted compiler. So the second crash names the file (1.6-1.9 s later idle; 1.8-3.0 s with four IDEs; a third as late as 6.4 s). The harness polls every 250 ms up to 5 s (`awaitCrashName`); a single re-read after a fixed 2 s missed 31% of the time. [P] the trace flag is the first field of the compiler's first request.
- **Message** exit 4: `the compiler crashed Nx -- this project takes it down\nlast parsing: <files>\n(read the IDE's DEBUG CONSOLE with --keep for the exception detail)`; second form `the compiler restarted Nx -- this project crashes it`. `check_examples` maps a crashed file to a sample by the generated module name (`crashedIn`).
- **User code can crash the compiler** (same process): `[RunAfterBuild]` and the debuggee; an access violation under a debug stop; `End` in an LLVM-compiled procedure restarts the compiler (`restarting from MEMORY`, `BUGS-TO-REPORT.md, "End in an LLVM-compiled procedure restarts the IDE's compiler"`).
- A crash during a **build** (LLVM): the log has a `NATIVE EXCEPTION` line and no success or failure line; `buildProject` treats the exception line as failure or it would wait out its whole timeout.
- Rule from experience: "treat any tooling that infers finished from stopped changing as suspect on this compiler" (`WIP.ExamplesBuild.md at 4efc4ec4, "Traps"`).

### 4.5 Build and build-success detection

- Trigger: the toolbar Build button (`#buildIcon`). Wire equivalent [P]: `doBuild {projectFullPath, cleanOnly:false, ignoreOldBuild:false}`; the server sends `started_execution`, `output "[BUILD] Starting..."`, `output "[LINKER] SUCCESS created output file '<path>'"`, an output with the Launch link, the reply `{command:"doBuild", success:true}` 24 ms after the request, a root push BuildCompleted, `stopped_execution`. Clean: `doBuild {cleanOnly:true}` -> `[BUILD-CLEAN] build cleanup completed.` (`PROTOCOL-verified.md, "Build"`). The IDE does not build a project it flags with errors.
- Success lines (from the compiler's strings, BETA 983 and 995): binary `[LINKER] SUCCESS created output file '<path>'` (matched whole, `^\[LINKER\] SUCCESS created output file '(.+)'$`); package `[BUILD] Creating TWINPACK file '<path>'` then, after it, `[BUILD] successful.` (matched whole, since `[BUILD] successfully built Fusion server file` is another line).
- Failure lines: `/^\[(?:LINKER|BUILD)\] (?:FAILED|ERROR|failed)\b|^\[LINKER\] compilation \(codegen\) error|^LLVM compilation error in /` and any `\bNATIVE EXCEPTION:`. About twenty strings exist: `[LINKER] FAILED ...`, `[BUILD] FAILED ...`, `[BUILD] ERROR ...`, `[BUILD] failed`, `[LINKER] FAILED to create output file '...' (error code 32)` then `LOCKED BY:` and the process name, `[TYPELIB] failed to finalize typelibrary.  Disk error?`, `[LINKER] FAILED to create type library`, `[BUILD] failed to use project.iconForm setting`.
- **A failure line gets 2 s** to be followed by a success line (not every failure string ends a build); default limit 120 s; message when nothing starts: "the build did not start in 120 s -- is a dialog open? A template buildPath opens a Save dialog, which the private desktop hides".
- **Only lines added after the click count**; the console mark records count, first entry and last entry; a first-entry change or a smaller count means a clear, and then everything is new; text appended to the entry that was last counts as new (the IDE adds to a line still open).
- A `[RunAfterBuild]` Sub runs during the build: the build wait ends before that Sub's output arrives, so `captureRun` reads the console afterwards.
- Output file checks for add-ins: PE machine `0x14c` (win32) or `0x8664` (win64) and an export named `tbCreateCompilerAddin`, `_v2` or `_v3` (`tb-addin.mjs, dllInfo, buildAddin`).
- Build output name: `${ProjectName}_${Architecture}.${FileExtension}` in the explicit folder; the harness looks for it after the build and tells the binary by its `MZ` header (`tbrun.mjs, builtFile`).
- LLVM codegen refusals ("a feature used in your code is not yet supported with the LLVM compiler") and shifts of `Single` appear in a build, never in a compile.

### 4.6 tbrun: capturing a `[RunAfterBuild]` probe's output

- The Sub marked `[RunAfterBuild]` runs after the exe is linked, **inside the compiler process** (so a win64 probe runs in `twinBASIC_win64_noDEP.exe` as a 64-bit process: `LenB(LongPtr)` 8, `#If Win64` True, `ProcessorArchitecture()` 1, `PROCESSOR_ARCHITECTURE` AMD64, `IsWow64Process` 0, PE machine of the built file 0x8664) (`WIP.Harness.md at bef31dd3, "Building for win64"`). `[RunAfterBuild]` is once per project (TB5114).
- The IDE prints `[BUILD] Executing '<project>.<module>.<Sub>'...` when it starts the Sub. A generated module must not share a name with the project (`project.name = "ProbeWS"` beside `Module ProbeWS` makes the call ambiguous, and the IDE refuses at execution time: a green build and nothing runs).
- Capture = the console from the first line to quiet or sentinel. Rules in W16-W19. Details a replacement must keep: timestamps are separate from text (`--raw` returns them); entries are HTML-decoded; text continuing an open line appends to the last entry; leading/trailing blank lines trimmed; a clear empties the log and the pre-clear text is kept for failure checks; the probe's `Debug.Cls` leaves the log holding only what the probe prints.
- Failure interpretation after capture (`tb-run.mjs, checkCapture`; `tbrun.mjs, reaped, printed, returned`): any `BUILD_FAILED` line left in the console means the probe never ran (exit 2); a `BUILD_FAILED` line among erased text **after the last** `[BUILD] Executing` line means the probe stopped where it called the failing procedure (exit 2, output printed); an empty console with `[BUILD] Executing` in the erased text means "ran, printed nothing" (exit 3); empty with none means the build produced no console output (exit 3).
- Settle: the sentinel line (if the wrapper could be added) or a quiet period (`--quiet` default 2500 ms; `check_run` 8000 ms to outlast pauses in an LLVM build's log).
- The wrapper is only added when the probe Sub is in a Module, takes no parameters, and exactly one `[RunAfterBuild]` exists. Otherwise tbrun warns, ends the wait by the quiet period alone, and cannot tell an early end from a finished probe (exit 5 is then never produced).
- Probes that `MsgBox`, `InputBox` or `End` are refused by `check_run` (a box waits for a click on a desktop nobody sees; `End` ends the run and every sample after it).
- COM servers: see W9. Exit codes: 4.1.

### 4.7 tbrun `--exe`

- The built exe is started through `launchOnDesktop` on a private desktop in a kill-on-close job, **with no inherited handles** (nothing reaches its stdout). The launcher prints the pid, then `exit <n>` when it ends.
- `Debug.Print` writes nothing in an exe, so the module `TbRun` (added to the staged copy; a tree's own `TbRun` is kept and its wrapper sets no flag) writes UTF-8 to the file named by `TBRUN_OUT` and to standard output only when none. `TbRun.Out` knows it is in the IDE through a flag the wrapper sets (`tbrun_InIDE`), not `App.IsInIDE` (`App` exists only in projects that reference the VB package: TB5079 otherwise).
- Measured on BETA 995: `ExitProcess 7` returns 7; a hung exe is ended at `--timeout` with nothing left running; **the exe never evaluates `Debug.Assert`**, with or without LLVM (VB6 drops `Debug` statements from a compiled program); LLVM-compiled code skips `Debug.Assert` in the IDE too.
- Refs: `tbrun.mjs, runExe, exeRun`; `WIP.Harness.md at bef31dd3, "Measuring LLVM"`; `tb-probe.mjs, TBRUN_MODULE`; `tb-ide.mjs, launchOnDesktop`.

### 4.8 LLVM options and licence

- Options live in two project settings: **`compiler.debugOptions`** is what the IDE's `[RunAfterBuild]`/debug run is compiled with; **`compiler.buildOptions`** is what the exe is compiled with. Measured BETA 995 (`debugOptions`-only: `Debug.Assert` condition evaluated 0 times, a 200-million-step loop took 516 ms; `buildOptions`-only: 1 time, 672 ms, same as neither). `tbbuild --llvm` and `tbrun --llvm` write `+llvm` into both; `--compiler-options "<s>"` writes any string into both. `+llvm` alone is not `+llvm +optimize` (62 ms for the loop). Option language: `+llvm`, `+optimize`, `+optimizesize`, `+aes +avx +avx2 +bmi2 +fma +fxsr +lzcnt +popcnt +rdseed +sha +sse +sse2 +sse3 +sse4.1 +sse4.2 +ssse3 +xsave +xsavec +xsaveopt +xsaves`; per procedure `[CompilerOptions("...")]` (empty string turns LLVM off for that procedure) (`docs/LLVM/Getting-Started.md, "Per-procedure LLVM options"`). Spellings measured on BETA 995 with `tbrun --llvm` and `--exe`: comma, space and comma-space `[CompilerOptions]` all work (`WIP.md` LLVM bullet).
- Licence gate: LLVM compiles user code only on Professional or Ultimate. Community ignores the settings; Personal compiles only the built-in packages (`docs/LLVM/Getting-Started.md, "Availability"`). The harness reads the status bar's `compilerLicence` text, one of `COMMUNITY EDITION`, `PERSONAL EDITION`, `PROFESSIONAL EDITION`, `ULTIMATE EDITION`, or `tB Licence: ...` until known; polls 250 ms up to 15 s; refuses (exit 2) on the first two; refuses when it never appears. Read once the compile has settled. The key is in HKCU, so a lane IDE sees the user's licence. Cannot be tested with a real Community licence here. Refs: `tb-ide.mjs, llvmLicence`; `WIP.Harness.md at c4c0595f, "Measuring LLVM"`.
- [P] The licence key (88 characters) is sent in the compiler's first request; the result comes back about 1 s after `StartCompiler` as a push (`result` 4 pro, 2 ultimate, 1 personal, -1 expired/revoked, else community). The page's Build command waits up to 5 s for it (`PROTOCOL-client.md, "3.2 Root channel (server -> client notifications; requestId = -1, code below; handler _RootConnection.onNotification, main.js@1035193)", "3.6 What sends each debugger and breakpoint message (BETA 995)"`). The compile itself does not wait for it.
- LLVM builds: a modal "Compiling..." in the page driven by progress events about 110 ms apart; "a rebuild sends 0 and -10 within 6 ms" (cache hit); first build of 311 procedures in 11 files took 1.79 s (`PROTOCOL-verified.md, "setBuildProgress (run42, run43)"`). "Complex procedure reporting threshold" (default 10 s) lists slow procedures in the console. Concurrent LLVM builds hang now and then (W26). Building with LLVM does not work on Windows 7.
- Known LLVM limits that change what a probe can show (BETA 995): an error handler cannot read an `Err.Raise` error raised in the same LLVM-compiled procedure (`Err.Number` is `&HEAEAEA01`, empty source); an unhandled error in an LLVM-compiled caller or callee ends the run silently (tbrun exit 5); `End` restarts the compiler; `Debug.Assert` is skipped (`docs/LLVM/Getting-Started.md at 07ececa8, "Language support"`; `BUGS-TO-REPORT.md, "End in an LLVM-compiled procedure restarts the IDE's compiler"`).

### 4.9 `--arch win64`

- Options: `win32`, `win64` (`nocompile` is safe mode). The project target decides the compiler binary: `twinBASIC_win64_noDEP.exe` (+ `twinBASIC_nativedbg_win64.exe`) for win64. `#If Win64` and `LongPtr` size change what compiles: a probe declaring an undeclared type under both branches gave `OnlyUnder32Bit` (line 6) on win32 and `OnlyUnder64Bit` (line 4) on win64.
- The target must be set on every run, win32 included. The IDE remembers each project's target by path in `targetArchitectureMemory`.
- Add-in builds: also check the PE machine type of the DLL (`tb-addin.mjs`).
- Cost: see W20/W35 (restart; +5.4 s median in the harness).

### 4.10 Project staging

- A project to compile is a packed `.twinproj` (impexp format) or, for tbrun and `--build`, an exported tree staged into a copy.
- Required edits in the staged copy: explicit `project.buildPath` (W2), harness `project.id`, options. **Not** the caller's tree.
- `Packages` folder must exist in every project and package (impexp adds it); embedded packages sit under `Packages\<name>` and are legal.
- `ImportedTypeLibraries`, `Miscellaneous`, `Resources`, `Sources` are the other standard folders.
- Compile/build of a project that embeds a package must not use the compiler's `import` (W32).
- The reference list is in `project.references`; a hand-written entry composed from a package's own `Settings` (id, name, version, `symbolId`, `isCompilerPackage: true`) resolves the package's symbols exactly as the package manager's does; `overrideSymbol` gives access to a package's private half (`*VB`).
- Sample projects with the VB package need `Form`/`UserControl` designer files (`.tbform` + a class with `FormDesignerId`) to draw (`WIP.ExamplesBuild.md at 7b0e2d09, "The form template"`).

### 4.11 Registry and settings: what must stay, what can go

Read by the IDE and effective on compile results: licence key (and so the edition), the user's IDE options (LLVM threads, keep-cache, slow threshold, theme only visually), the project's remembered target (`targetArchitectureMemory`).

Written by the IDE on every project open and removable only by tidying: `ProjectState[path]`, `RecentlyOpened` list (21 slots, with the padding bug), `.twinproj` association rewrite when started from a different path, `targetArchitectureMemory` entries, `Window`, add-in `SaveSetting` keys, `GENERAL.colorTheme` when a scenario switches it. A host that never writes them needs no tidy, no snapshot and no `TB_REGISTRY_OWNER`. All of W27 and `check_tb_registry.mjs` fall away.

What the tidy needed to be correct, in case a hybrid keeps any of it: path comparison with either separator and lower case (`norm`), refuse a key shallower than three segments, never edit `twinBASIC_IDE` as a whole (value by value), compare-and-write for JSON values, do not restore an association that named TEMP (another run's copy), and wait until the IDE process is gone before reading.

### 4.12 Environment, directories, process conditions

- Per-compiler TEMP/TMP (W23) unless the compiler's temp-file naming is fixed.
- The compiler inherits the host's environment (P10); `TB_ADDIN_TEST=1` reaches add-ins and user code. A harness environment variable is visible to a probe (`Environ$`) and to WebView2 controls it creates (W25); the CWD of the IDE is the install root (`tb-launch.ps1` passes the exe's directory).
- `%APPDATA%\twinBASIC` holds user packages, `addins\win32|win64`, `locale`, `themes`; the IDE creates it at startup (`CreateCommonFolders`); `StartCompiler` and `LoadAddins` carry its path with a trailing backslash ([P] `PROTOCOL-verified.md, "2. Root opcodes"`). The harness's lanes override `APPDATA` per IDE to keep the user's add-ins out; tbbuild/tbrun do not.
- Compiler start options: `--threads= --keepalive= --cache=` for LLVM; `--nocompile` for safe mode; the shell starts the compiler once per target and kills it on every target switch or restart.
- A watchdog: `--ide=<pid>` makes the compiler/server exit when the shell dies; `--compiler=<HWND>` resolves to the owner pid ([P] REPORT.md, "Compiler / server DLL (twinBASIC_win32.dll, 237 exports)"). A host with no window needs a stand-in handle [I: untested].

### 4.13 Timeouts and limits the harness uses (so a replacement can match or beat them)

| What | Value | Where |
|---|---|---|
| compile settle, tbbuild | 180 s (`--timeout`) | `tb-ide.mjs at c3d79211, COMPILE_TIMEOUT`, `tbbuild.mjs, usageError` |
| wait for debug port | 60 attempts, 1 s apart | `tb-ide.mjs, attachIde` |
| wait for DevTools port to free | 10 s | `tb-ide.mjs, waitForPort` |
| each CDP call | 30 s | `tb-cdp.mjs, attach` |
| compile fallback "still" window | 5 s | `tb-ide.mjs, waitForCompile` |
| early end quiet | 300 ms; 50 ms polls up to 2 s while the page catches up | `tb-ide.mjs, EARLY_QUIET_MS, RESUME.md at 78538a2d, "What is written (docs repo working tree, on top of b22606df; nothing committed)"` |
| crash name poll | 250 ms, up to 5 s | `tb-ide.mjs, awaitCrashName` |
| wait for new compiler pid | 250 ms poll, 60 s | `tb-ide.mjs, awaitNewCompiler` |
| build wait | 120 s default; failure grace 2 s; 250 ms poll | `tb-ide.mjs, buildProject` |
| tbrun capture | `--timeout` 120 s; `--quiet` 2500 ms; 400 ms poll | `tbrun.mjs, the --timeout and --quiet options`, `tb-run.mjs, captureRun` |
| check_run | 8 s quiet, 180 s | `check_examples.mjs at c3d79211, RUN_QUIET_MS, RUN_TIMEOUT_MS` |
| licence poll | 250 ms, 15 s | `tb-ide.mjs, llvmLicence` |
| shutdown wait | up to 5 s | `tb-ide.mjs, shutdownIde, shutdownIdeAsync` |
| `removeTree` | 5 s; `addAddin` retry 2 s | `tb-ide-copy.mjs` |
| lane runner | lane timeout 600 s, 2 lanes at once, ports 9560/9660 | `WIP.Harness.md at bef31dd3, "The add-in test runner"` |
| default ports | tbbuild 9333, tbrun 9346, bug_repro 9440, check_examples 9480, sweeps 9560, addin lanes 9560, ide lanes 9660, try-help 9590 | the tools' usage text |
| lanes | check_examples 4, batch 120; sweeps 4 | `example-batches.mjs, DEFAULT_JOBS, DEFAULT_BATCH` |

### 4.14 Console and page strings the harness depends on

Console: `[BUILD] Starting...`; `[LINKER] SUCCESS created output file '<path>'`; `[BUILD] Creating TWINPACK file '<path>'`; `[BUILD] successful.`; `[BUILD] Executing '<project>.<module>.<Sub>'...`; `[LINKER] compilation (codegen) error detected in '<module>.<proc>' at line #n`; `LLVM compilation error in '<project>.<proc>': ...`; `NATIVE EXCEPTION: ...`; `restarting from MEMORY [<project>]`; `ParsingFileStart, <file>`; `[DEBUGGER] Waiting for remaining forms to close...`; `[IDE] SHIFT KEY DETECTED: DISABLED LOADING OF ADDINS`; `[COMPILER] Project settings updated`; `[EXPORT] ...`; `[PROJECT] twinBASIC project saving to disk [DONE]`; `[<file>.dll] Failed to load addin.  LoadLibrary() failed.`.

Page globals and ids the harness reads (all disappear in a headless host; their data must come from the compiler): `#compilerStatus`, `#errorCount`, `#warningCount`, `#hintCount`, `#infoCount`, `projectFilePath`, `fs.tree.rootFolder`, `problemsPanel.tree.view.data` with `PROBLEMSPANEL_CUSTOMPROPERTY_*`, `debugConsoleContent.dataNodes`, `clearDebugConsole`, `#buildIcon`, `#restartIcon`, `buildConfigSelector`, `g_CurrentCompilerProcessId`, `compilerLicence`, `commonFolderRootPath`, `root.getAddinsList`, `toolWindowsById`, `window.editor`, `openEditors`, `revealedLineTime`, `lspSocket`, `debugSocket`, `hostAppObject`, `HostReadFileDataBase64`, `executeIdeCommand`, `exportProjectTo`, `context.*`.

### 4.15 What the existing harness requires of a drop-in default-mode host

If the new host also replaces `twinBASIC.exe` for the add-in lanes, the IDE lanes, `try-help-addin`, `bug_repro` and `tbbuild` as they are today, it has to keep these contract points (all [R] from the tools; the host side of each is [I]):

- Command line: `twinBASIC.exe "<full path>.twinproj"`, exactly one argument, the project opened as the host's first act (no splash or New/Open dialog flash). The launcher builds `"<exe>" "<arg>"` itself; a trailing space is a bug today.
- Environment honoured: `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` (`--remote-debugging-port=<n> --remote-allow-origins=*`), `WEBVIEW2_USER_DATA_FOLDER`; [P] also `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER` and `..._RELEASE_CHANNEL_PREFERENCE`. `TEMP`/`TMP` and `TB_ADDIN_TEST` must reach the compiler and its add-ins (P10); `APPDATA` must be expanded in the host's own environment to make `%APPDATA%\twinBASIC` (lanes rely on it to keep the user's add-ins out; `checkAddinsRoot` fails the lane otherwise).
- DevTools: the page target's URL contains `main.htm`; it is the only `type=page` target the harness picks. WebView2 binds `127.0.0.1:<port>`; `launchIde` probes the port by binding it first.
- Windowing: must work on a private desktop created with `CreateDesktop` and a process started with `lpDesktop`, inside a kill-on-close job without breakaway, started suspended and resumed (WebView2 itself works in such a job today). No dependence on a foreground window; no `HostForceFocus` side effects.
- Process tree: the shell, the page server, every compiler (and its `nativedbg` helper) must be in the job so killing the launcher ends them; the shell must start children with the shell's environment.
- Page contract: `ide\main.htm` and the page globals listed in 4.14 (this holds automatically if the host serves the shipped `ide\` unchanged), the DEBUG CONSOLE backing array and `clearDebugConsole`, the toolbar build and restart buttons, `buildConfigSelector` with `win32`/`win64`/`nocompile`, and the status-bar texts.
- Console output strings in 4.14 and the diagnostics and counts of 4.2, because the harness parses them.
- Registry: the tidy snapshots and restores the keys of W27 around a run; a host that writes nothing there still passes (restores are no-ops), but `restoreProjects` removes entries by prefix, so any path it writes under TEMP must be inside the harness work folders or the tidy leaves it.
- Install layout: `bin\twinBASIC_win32.exe` exists beside `twinBASIC.exe` (`compilerExe`, used by `bug_repro` `cli` and `ide-test` export lane); `projects\` and `addins\` are optional for a lane copy; `packages\<GUID>_<Name>\package.twinproj` files are read for `build_package_api.mjs` and the census; the install folder is named `twinBASIC_IDE_BETA_<n>` (build number read from the path).

---

## 5. BUGS-TO-REPORT.md entries about host, launcher or process behaviour

Queue (`BUGS-TO-REPORT.md`):

| Lines | Entry | Component | Why it matters for a host |
|---|---|---|---|
| 177-212 | recent-projects list fills empty slots with copies of its last entry (BETA 995, 983) | PAGE/HOST settings | the harness tidy exists because of it; a new host should not write it at all |
| 216-260 | `--buildAndExit32/64` silent, exit 0 on unreached errors, hang on reached ones | HOST | the reason there is no command-line compile |
| 313-350 | export/import stop at 260 characters, exit 0, partial tree | VERBS | impexp is used instead |
| 354-384 | damaged project opens a modal box; export/settings/readme wait for ever, exit 0 after | VERBS | the dialogs hook in `tb-launch.ps1` |
| 388-421 | refused `export` (no `--overwrite`) still writes the files not present | VERBS | |
| 425-459 | `export` needs full backslashed paths (`\\?\` prefix) | VERBS | |
| 463-494 | `import` of a folder with no `Settings` fails silently | VERBS | |
| 498-542 | Export Project deletes before a read-only file, then stops, IDE reports nothing | PAGE/COMPILER | |
| 638-663 | Import from file... leaves package unticked (page reads `t.packageSymbol`, not `t.body.packageSymbol`) | PAGE | |
| 667-701 | replacing an embedded package under one Apply keeps running the old copy (no restart, no save) | PAGE/COMPILER | state across compiler restarts |
| 750-781 | `End` in an LLVM-compiled procedure restarts the compiler (BETA 995; 983 ignored `End`) | COMPILER | process behaviour |
| 785-817 | concurrent builds in one TEMP sometimes fail to write the type library | COMPILER | per-compiler TEMP |
| 1255-1293 | Clear All Breakpoints undone by a compiler restart | PAGE (replays `g_SessionFilesystemTransactions` into a new compiler, a save empties it) | restart semantics |
| 1341-1379 | Break Into Code in DoEvents then any evaluation ends the program (access violation) and the page keeps showing a paused run | COMPILER/PAGE | not compile-relevant |

Not process-related, skip: 264 PreserveSig, 546 step key, 589 static ctor order, 705 generic body error, 821-1250 late-bound/COM, 1295 UDT watch, 1383-1589 colour/LSet/TextBox, 1620 and 1663 console completion.

Filed entries under `bugs/filed/*/REPORT.md` that touch the host or compiler process (not asked for, relevant): `import-packages-folder` (twinbasic#841, exit 999), `embed-package-without-packages-folder` (#2442, compiler crash loop and safe mode), `interface-extends-itself` (#2434, compile publishes nothing, Build does nothing; "builds in about 16 seconds" for a comparable project), `duplicate-names-shipped` (#2435, shipped project files hold names twice, so unpacking keeps one), `export-writes-compiler-packages` (Export Project writes the compiler packages), `debug-print-escaped-twice` (#2444), `crash-placeholder-interface` (#2453, compiler crash), `populatefrom-no-args` (compiler crash), `forms-by-index-crash`, `wv2-headers-foreach-crash`, `typing-after-open-reversed` and `toolwindow-no-id` (page), `addin-shortcut-ctrl-alt` (page), `f1-fold-signature-help`, `export-path-sourcepath-as-path`, `export-follows-junction`.

---

## 6. Gaps and open questions the notes leave

1. No per-stage timing of a tbbuild run. Nothing times: the registry tidy spawns, the launcher's `Add-Type`, WebView2 environment creation, page load of `main.htm`/`main.js` (1.25 MB minified), the shell's per-user-package `settings` children, add-in loading, or shutdown. The only boundaries: first compiler socket about 2.6 s after launch [P], compile-done about 5.8 s into an old 11 s run [I].
2. Why tbrun takes 18.6-21.8 s against tbbuild's 6.1 s. Not explained anywhere.
3. Whether a normal (non-probe) run starts two compilers (LAA/DEP retry, error codes -4..-6) and how often.
4. Whether the compiler can load a second project, or be left running between projects.
5. Whether the LLVM cache persists across harness runs when the harness kills the IDE's job at the end.
6. Why the default `${SourcePath}\Build\...` build path opens the Save dialog while the compiler expands it fine.
7. Whether the page's `LoadAddins` request can be skipped, and what the compiler then loads.
8. The IDE-host method catalogue (about 55 `hostAppObject` methods) is not written down; only about a dozen names appear.
9. Whether a headless client needs a window handle for `--compiler=<HWND>` and what the compiler does with it beyond the watchdog.
10. Licence behaviour offline (the validation result arrives about 1 s after start; the notes do not say whether it needs the network).
11. P9 and the 983 numbers are from BETA 983 under the old 5 s rule; the 995 per-project figures are from a machine another session was loading.
12. Whether the harness's own session-wide effects hold up for a host written in twinBASIC (the compiler runs the host's add-ins and probes in-process).

## 7. Pointers to material I did not read in depth

- `.claude/launcher-re/` (own git repo): `REPORT.md` (processes, handshake, stubs), `PROTOCOL-client.md` (message tables from `main.js`, with offsets), `PROTOCOL-verified.md` (what captures confirm: envelopes, root opcodes, fs, language, debugger, build, LLVM progress, per-file diagnostics, completion rule), `RESUME.md` (history and the wire-in-tbbuild verification record), `probe/*.txt` timelines (`app-run10.txt`, `app-run14.txt`). This is the right base for the protocol and launcher-replacement facts.
- `.claude/tooling-review-scratch/beta995-probes/ide-driving-survey.md` (IDE internals: commands, build, export, packages) and `.claude/RESUME-tooling-review.md` (working facts).
- `bugs/filed/*/REPORT.md`, `bugs/*/repro.json` (reproducers and what `verify` expects).
- `docs/Documentation/Tools.md` sections tbbuild/tbrun/bug_repro/check_examples: reader-facing descriptions of the same behaviour.
- `scripts/impexp.mjs` for the `.twinproj` container format.
- `<install>\ide\main.js` (not read): the hostAppObject catalogue.

## 8. Implications for the plan [I]

- **Removed by a headless path** (they exist because the compiler is reachable only through the IDE page and the user's IDE state): W12-W20 (CDP, input, console scraping, status-bar waits, target-switch waits), W21-W22 (one project per IDE, shared source tree), W24, W27 (registry tidy), W28-W29 (add-ins, `TB_ADDIN_TEST`), W32-W34 in part (packing still needs impexp or an equivalent), the 5 s fallback in W13.
- **Candidates to fix at source in a default-mode launcher** (these are annoyances of the shipped host or page, not only of the harness): W1 focus theft (`HostForceFocus` from `window.onload`), W2 the Save dialog on Build, W5 the command-line parser that splits on a space, W6/W7 process lifecycle (a kill-on-close job and a reported pid by default), W8 a DevTools port as a host option instead of an environment variable, W21 loading a second project into a live host, W23 per-compiler TEMP, W24 a per-instance WebView2 profile option, W27 optional state writes (the recent-list padding bug, the association rewrite), W28 optional add-in loading, W35 choosing the compiler variant without a refuse-and-retry.
- **Still needed in any host** because they concern the compiler, not the IDE: W23 (TEMP), W25 (environment hygiene for user code), W35 (variant and target), W36-W39 (result hygiene: a compile can crash the compiler, publish nothing, or finish with no signal), and the whole of section 4.
- The compile-result contract to preserve is small: rows in the format of 4.2, counts, the crash rule, the build log lines, the console capture with clear semantics, and the exit-code table. Everything in section 4.11 about the registry is optional.
- Budget: the lower bound on a per-project cold compile is compiler spawn + the package stream + the compiler's load. The notes give about 1.1 s for the stream and load, and about 1.4-1.6 s for a whole compiler restart-and-compile on BETA 983. Sub-second needs a resident compiler, a faster package feed (in the capture the page's host file reads and base64 of the 2.8 MB VB package took 0.41 s of the 0.66 s stream), or both. Neither has been tried in the notes.
