# Plan: tblaunch hosts the IDE pane

`tblaunch ide` is built and installed (it began as `tbide`, option A of section 5, then moved into tblaunch as a verb). It hosts the IDE page in a WebView2
form, starts the page server and the compilers itself, relays and decodes the page's traffic, and runs JavaScript scripts against the page. Its contract is
`src/launcher/CONTRACT.md` 2.8; the current state, the next steps and the check jobs are in [RESUME.md](../RESUME.md) and
[RESUME-webview-ide.md](RESUME-webview-ide.md). **Only what looks forward, the rules that hold and the evidence they rest on are kept here: git has the history.**

**Section numbers are cited from code, scripts and CONTRACT.md (`PLAN-webview-ide.md section 20`): never renumber.** A missing number (2, 9, 10) is a section
that held only history. The host contract is in [facts-host.md](facts-host.md) (60 members, tiers a-d); the study used REPORT.md, PROTOCOL-*.md,
plan/facts-*.md, the install's `ide\main.js` (BETA 1010), and the docs repo's WebView2 reference, WIP.Broker.md, WIP.Harness.md, WIP.Screenshots.md and
`scripts/lib/tb-ide.mjs`.

## 0. Answer in brief

- The shipped shell, `bin\twinBASIC_ide_win32.dll`, is itself a twinBASIC program built on the same WebView2 package (its strings include `MainForm`,
  `WebView2EnvironmentOptions` and the package's loader). A tB host made from the package is the same kind of host.
- **Option A** (section 5) is the design: tblaunch hosts the page with its own `hostAppObject`, serves the page through the shipped page server, and starts
  the compilers itself; the page talks to the compilers directly, through tblaunch's relay (option B, built).
- **For screenshots** the gain is control, not the capture call: the host owns the registry state, the focus, the window and its DPI, and the compiler
  start, and captures in process. The page-side choreography is as slow as it was (section 7).

## 1. How the real launcher opens the IDE pane

Facts about the shipped IDE that the host reproduces. [CONF] means seen in a capture, [DOC] a static read. More in facts-protocol.md and facts-host.md.

- **Process tree** [CONF]:
  - `twinBASIC.exe` (a 17 KB stub) loads `bin\twinBASIC_ide_win32.dll` (the shell) in process and calls `TWINBASIC_INIT`.
  - The shell starts three kinds of children with `CreatePipe` + `CreateProcessW`, handles and environment inherited:
    1. `bin\twinBASIC_win32.exe --ide=<shell pid>`, the page server (keep-alive HTTP over `ide\`, with `{PASSKEY}` in `main.htm`'s `<base href>`);
    2. `twinBASIC_win32_LAA.exe settings "<pkg>.twinpack"`, once per user package, one after another;
    3. `twinBASIC_win32_<variant>.exe --compiler=<HWND>`. On a default project it starts twice: first `noDEP_LAA`, answered with -5, then the right variant.
  - The compiler starts `twinBASIC_nativedbg_win32.exe`, and on the first LLVM build the cache server. The WebView2 runtime adds about 7 `msedgewebview2.exe`.
  - The shell also loads `bin\twinBASIC_win32.dll` into its own process, at 94 ms. **Why is unknown** (`inProcessConnect` is the TBA mode).
- **WebView2 host:** in process, through the tB package's loader. It honours `WEBVIEW2_USER_DATA_FOLDER`, `..._BROWSER_EXECUTABLE_FOLDER` and
  `..._RELEASE_CHANNEL_PREFERENCE`; the runtime reads `..._ADDITIONAL_BROWSER_ARGUMENTS`. The profile is `%LOCALAPPDATA%\twinBASIC\v0\EBWebView`
  (`twinBASIC_Admin` when elevated); the web panel's second WebView2 uses `twinBASIC_WebPanel\v0`. The window class is `ThunderForm`; the user agent is the
  fixed string `twinBASIC`.
- **URL, port, passkey:** the shell navigates to `http://localhost:<port>/<{GUID}>/main.htm` (no virtual host, no query string, no injected script). Every
  child binds `127.0.0.1:0` and writes a 4-byte LE port and a 38-byte braced GUID to its stdout (42 bytes); nothing goes on a command line or in the
  environment. The page learns the compiler's endpoint from `hostAppObject.CreateCompilerInstance(isMain, arch, noCompile, dep, laa)` (returns the root
  port) and `GetCompilerPassKey("ignore")`.
- **What the page talks to:** WebSockets **directly to the compiler**: `ws://localhost:<root>/<key>/root`, then `/fs`, `/language`, `/debugger` on the ports
  the Initialize reply lists (it also lists the formImage and liveBackup ports). The shell relays nothing. The shell's part is the one host object (60
  members, async proxy, non-deferred), ten string messages to the page (`WINDOW-*`, `ACTIVATE`, `URL-CHANGE:`, `SCREENSHOT:`, ...) and the page globals
  `inProcessConnect` and `TestLatencyResult`.
- **Licence:** the page reads `LicenceKey` through `GetIDESetting` and sends it in PreInitialize. The compiler answers with root push 250
  `KeyValidationResult` (the licence answer) about 1 s after StartCompiler, and the page waits for it (`licenceIsSet`) before a build. The compiler also
  reads `LicenceKey` from the registry itself.
- **State and writes:** the page's state goes through the host into `HKCU\Software\VB and VBA Program Settings\twinBASIC_IDE\{IDESettings,ProjectState,
  RecentlyOpened,Window}`; the host also creates the `%APPDATA%\twinBASIC\...` folders and re-points the `.twinproj` association. The docs repo's
  `IDE_FLAGS` stop only the settings writes and the recents; `ProjectState` (every 5 s), `Window`, `RemoveRecentsList` and the association are still
  written, and `scripts/lib/tb-registry.mjs` puts them back.
- **Focus:** the page calls `ForceFocus` from `window.onload`; only a private desktop stops the IDE taking the foreground. Native dialogs on such a desktop
  are invisible, which is why the Save dialog can hang a build.
- **CDP:** the shipped IDE opens no debugging port of its own. The docs harness passes `--remote-debugging-port=0 --remote-allow-origins=*` through the
  environment variable and reads `EBWebView\DevToolsActivePort`. The shell calls CDP itself only for the web panel's `Page.captureScreenshot` and for
  `OpenDevTools`.

## 3. What the twinBASIC WebView2 package offers

The package (MIT, `WebView2.twin`) is exported with the docs repo's `scripts/impexp.mjs`. tblaunch carries a vendored, modified copy (section 13).

- `WebView2` is a form control; events `Create` (the last chance to set `EnvironmentOptions`), then `Ready` or `Error`. A controller failure is retried with
  `nextInstance\` appended to the profile folder, up to 10 times.
- `AddObject name, obj [, UseDeferredInvoke]`: non-deferred calls return values but **must not re-enter the control** (deadlock). `AddScriptToExecuteOnDocumentCreated`,
  `PostWebMessage`/`PostWebMessageJSON`, `ExecuteScript` (no result), `CallDevToolsProtocolMethod name, json [, id]` answered by `DevToolsProtocolResponse`.
- `WebResourceRequested`: setting any Response property answers a request in memory, whole bodies only.
- The shipped package's gaps (no CDP event subscription, `CapturePreview`, `WindowCloseRequested`, no `BrowserProcessExited`, CookieManager or composition
  controller) are why the copy is vendored; the first three are filled (section 13).
- Private desktop: proven for the shipped IDE (13 processes in a job on `tbpool-N`, WIP.Harness.md) and for a tB WebView2 program of our own (probe 1);
  tbbroker leases the slot, and the docs repo's `launchOnDesktop` starts a program there in a kill-on-close job.

## 4. Probes 1 and 2 (experiments/webview-ide/probe1, probe2)

A form with a docked `WebView2` on a tbbroker desktop, a kill-on-close job and a 15 s cap (`run-probe{1,2}.mjs`; logs `r1-` to `r4-wvprobe.log`). What they
settled, which later sections rely on:

| Measured | Result |
|---|---|
| runner start to the probe's first line | about 350 ms |
| first line to `WebView.Ready` (fresh profile) | 215-227 ms |
| `NavigateToString` to `NavigationComplete` | 75 ms |
| `Page.captureScreenshot` 1x, 1500x1050 | 110 ms first, 59-73 ms steady |
| the same at 2x, 2560x1760 | 140-190 ms |
| a 400x300 clip at 2x | 36-40 ms |
| captures minimized, hidden, shown again | all **fresh** (probe 2 changed the page meanwhile) |
| `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` alone (`--no-env` run) | opens the port: `EBWebView\DevToolsActivePort` written; absent without the variable |

- A tB WebView2 program works on a private desktop with no window on the user's desktop; in-process capture needs no foreground window, nor a visible one.
- Probe 1c: a console-subsystem exe can host a WebView2 form (`r4-wvprobe.log`).
- Consecutive captures of a still page were the same length every time. Not tested: a form created and never shown (section 22 later showed it works), and the
  user's desktop (forbidden).

## 5. Design options (decided: A, then B)

- **A. Host with pass-through (built).** tblaunch opens a form with the WebView2, adds `hostAppObject` (non-deferred) before navigating with the user agent
  `twinBASIC`, starts the shipped page server (`--ide=<own pid>`), reads its 42 bytes and navigates to `http://localhost:<port>/<key>/main.htm`. Members
  come in tiers a-d (facts-host.md); **an unknown member logs and returns a neutral value, never throws**; members that touch the control post to the
  message loop. The host owns every registry and disk write (so `--settings <app>` replaces the docs tools' tidy-up), `ForceFocus` touches only the host's
  window, the serial `settings` runs go (`Container` reads the settings), and every child is in the job.
- **B. A plus the relay (built, sections 18-20).** `CreateCompilerInstance` returns the relay's root port and the compiler's key; the relay passes frames
  through and rewrites only the five ports in the Initialize reply; a copy of the traffic is decoded into the event model.
- **C. Serve the page in process** (`WebResourceRequested` answering `ide\`): **not built.** It would save about 150 ms and one process, and the bodies are
  whole and in memory (main.js is 1.26 MB), so loads may get slower. Virtual-host mapping changes the origin to `https` (mixed-content and Private Network
  Access rules for `ws://localhost` unknown, facts-host.md 7.1). Do it only if a measurement says the page server matters.
- **E. Host the shipped shell and hook it:** only as an oracle for A (the same scenario should give the same relay log); 100% fidelity but no in-process CDP,
  and hooks into a late-bound Declare table are fragile across betas. **D. A plain Chrome with a JS `hostAppObject` shim:** no (the docs pictures would no
  longer show the IDE as shipped).

## 6. Risks and rules that hold

- **Licence:** the key is read, never written. `GetIDESetting("LicenceKey")` reads `twinBASIC_IDE`, even under `--settings <app>`; a `SaveIDESetting
  ("LicenceKey", ...)` from the page is passed through only in the shared default state. PLAN-launcher's rule stands: tblaunch never writes that key itself.
  Push 250 goes to the page untouched. **Open (the owner):** whether Wayne's blessing of the releases covers a host of the IDE page (it matters for
  releasing, not for studying).
- **IDE state:** the host is the writer. `--settings <app>` touches none of the shared keys. The compiler still reads `LicenceKey` itself and uses
  `%APPDATA%\twinBASIC` through StartCompiler (`--appdata`). PLAN-launcher's decision 2 stands (IDE mode's default state is shared with the shipped IDE;
  tools pass `--settings`).
- **No member may throw.** In a session started with a project, one rejected call shows an alert and closes the IDE (facts-host.md 1.1). A new beta can add
  members: **a check that lists `hostAppObject.<name>` in the install's `main.js` against the implemented ones should run with every BETA** (55 distinct names
  in BETA 1010, of the 60 in facts-host.md).
- **Re-entrancy:** value-returning members run on the non-deferred object and must not touch the control; UI work posts to the loop. The same goes for host
  calls inside CDP replies.
- **One loop:** tblaunch is a console exe whose form's loop runs the page; `WebSocket.Run`'s `GetMessage` loop must not nest inside it (section 12.3).
- **Native dialogs** (Open, Save As, Choose Folder) are the host's own and invisible on a private desktop: tblaunch answers or refuses them (`--answer-dialogs`,
  `tb.answerDialog`).
- **Second WebViews:** the web panel and the tool windows (`toolWindow.htm`, dead in 995; recheck on a new beta).
- **The page's outbound calls** (`twinbasic.com/notify`, `everythingaccess.com`) are unchanged; a resource filter could block them in tests.
- **The protocol across betas:** A is safe, the shipped page speaks the protocol; B depends only on the Initialize reply's port layout, stable since BETA 995.

## 7. What screenshotting gains, and what not

Against the docs repo's `shoot_docs.mjs` (WIP.Screenshots.md): one IDE per setup, 6-8 s cold start, CDP `Page.captureScreenshot` from Node, a fixed 1 s rest
plus up to 6 captures 150-1500 ms apart, about 17 minutes for about 370 pictures at `--jobs 6` (when measured).

- **Gained:** no second compiler (about 0.5 s), no serial `settings` runs (0.47-0.9 s), no registry tidy, no install copy for state, no focus problem;
  in-process capture (60 ms at 1x, about 145 ms at 2x on a simple page, works minimized or hidden); the DPI and window size set by the host; one IDE for many
  projects (section 23). The WebView2 is ready in about 0.22 s; the rest is the page and the licence answer, which stay.
- **Not gained:** page-side work stays (real-mouse menus with about 500 ms hovers, theme switches, condition waits, fonts and layout settling); pictures of
  running programs (`PrintWindow`, about 0.5 s each) are unchanged unless tblaunch does them on its desktop.
- **Fidelity:** page captures exclude the window frame and match the shipped IDE's pixel for pixel (sections 11, 22). Whole-window pictures, native dialogs
  and the web panel would show tblaunch's versions.
- The docs repo's rule stands: only a built `tblaunch.exe` may go there, its provenance unstated (PLAN-launcher, Decisions 1).

## 8. Open questions

For the owner: **Does Wayne's blessing of the tblaunch releases extend to tblaunch hosting the IDE page?** (section 6). The vendored package's MIT notice is
kept beside the package (`LICENCE.md`); whether a release wants it beside the exes is the owner's.

Technical, still open: why the shell loads `twinBASIC_win32.dll` in process (section 1); the facts-host.md section 7 list not yet probed (the WebView2
settings the original applies, `CloseWindow`, the page server's cookie, frameless resize, the `GetCmdLine` format).

## 11. Option A as built: tbide (2026-10-18)

Built first as `tbide` (`src/ide`), then moved into tblaunch as `Sources/Ide/` (section 14). The modules and what they do (the files are in
`src/launcher/Sources/Ide/`):

| Module | Does |
|---|---|
| `HostForm` | the window and WebView2; adds `hostAppObject` (non-deferred) before navigating, user agent `twinBASIC`, browser accelerator keys off (F5 is Run); sends ACTIVATE/DEACTIVATE, WINDOW-MAXIMIZED/NORMAL, WINDOW-CLOSE (closing asks the page, which calls Exit); allows clipboard read, refuses new windows and downloads; captures in process with `--exit-after` and `--shot` |
| `HostApp` | the 60 members: six Optional Variants each, never fail, each logs its call and answer (not the licence key or the publisher entry); control-touching work goes on the message loop (`HostFiles.Later`) |
| `HostState` | the install, the page server and the compilers; the variant from (arch, dep, laa) as the shell names it, `--nocompile`, `--compiler=<the form's hwnd>`, behind the version gate; `Shell("taskkill /PID n /F")` ends only a compiler the host started, other commands are not run |
| `IdeSettings` | the GetSetting store `twinBASIC_IDE`, shared by default; `--settings <app>` reads that app then `twinBASIC_IDE` and writes only to that app; `--no-save` writes nothing; `LicenceKey` is read from `twinBASIC_IDE`, never written |
| `HostFrame` | without RealTitlebar, WM_NCCALCSIZE removes the caption, the top border and the one-pixel side borders, so the client size equals the shipped window's |
| `HostDialogs` | Open, Save As and the folder browser with the shipped titles and filters; none shown under `--answer-dialogs` |

**Evidence** (each run on a tbbroker desktop in a kill-on-close job, private APPDATA, TEMP and profile, `--settings tbide-test --no-save`):
- HelloWorld followed the shipped sequence: the page asked for `noDEP_LAA`, got -5 on LoadProject, tbide ended it on the page's `taskkill` and started
  `noDEP` (121-158 ms to each handshake); the page streamed the three packages (4.7 MB of base64); the project was open about 1.5 s after the start; the page
  showed "tB Services: OPERATIONAL" and "ULTIMATE EDITION", so the licence answer reached it untouched.
- WM_CLOSE: the host posts WINDOW-CLOSE, the page calls `Exit` 0.4 s later, exit 0 with its children. `hostAppObject.OpenProject` over CDP shows the real
  "Open Project..." dialog (`#32770`).
- Against the shipped IDE (`compare-start.mjs`, `c1-results.json`, `c4-results.json`): launch to `licenceIsSet` shipped 2.73-3.29 s, tbide 2.71-2.82 s; a CDP
  page capture 63-80 ms in both; **page captures pixel-identical (2103x1538, 0 pixels differ) after the frame fix** (before it the client was 1 px narrower).
- Option A alone saves little start time (0.2-0.5 s of about 3 s): the time is the page, the package upload and the licence answer about 1 s after
  StartCompiler. The gains are fidelity and control.

**Not done** (as of the last update of this section; RESUME-webview-ide.md "Not done in `tblaunch ide`" and RESUME.md hold the current list): resizing a
frameless window from its top edge (the WebView2 covers it); `Window` persistence outside `--size` runs; add-ins; use on the user's desktop on purpose.

## 12. The long-term goal: `tblaunch ide` as a stand-alone UI test machine

### 12.1 Decisions (the owner, 2026-10-18)

1. **The verb is `tblaunch ide [<project>]`.** `--ide` stays what it is for every verb: the install's `twinBASIC.exe`. CONTRACT.md is the tblaunch
   session's to edit.
2. **The script runner lives inside tblaunch** (Node was only a stand-in). The aim: anyone, Wayne included, can use `tblaunch` as a UI test machine for the
   IDE with nothing installed but twinBASIC itself (the WebView2 runtime the IDE already needs counts as part of that).
3. **The WebView2 package is vendored**, from the MIT source an install ships; tblaunch carries a modified copy (CDP event receivers, `CapturePreview`,
   `WindowCloseRequested`, any interface the control keeps private).

### 12.2 What it is for

Screenshot scripts for the docs, run efficiently; scripted tests of the IDE in general (open, edit, compile, build, run, debug, dialogs, themes, add-ins).
tblaunch stays the intermediary between page and compiler and uses what it sees on the wire to know exactly when something has happened, instead of waiting a
fixed time and polling the page.

### 12.3 Architecture (rules that hold)

- **One thread, one message loop.** Sockets run on window messages (`WSAAsyncSelect` to a hidden window) and timers on thread timers; the form's loop
  dispatches both. **In IDE mode nothing may wait by running a loop**: `WebSocket.Run` and Session's "run until done" would nest inside WebView2 callbacks
  and host calls and deadlock. IDE-mode code is event-driven: state machines and callbacks. Headless `compile`, `build`, `run` keep their style.
- **The relay is the centre.** `CreateCompilerInstance` returns the relay's port and the compiler's key; frames are forwarded unchanged but for the five ports
  of the Initialize reply; a copy is decoded (`Codec`) into a live model: project loaded, compile started and finished (Session's rule), diagnostics per
  file, build lines and outcome, the licence answer, the compiler's pid, restarts and Safe Mode, debugger stops, console output. Large frames (package
  uploads) are forwarded raw and decoded only where something listens.
- **Page-side signals:** a script added at document creation could report "quiet for N frames". **Not needed for still shots** (section 24).
- **Driving the page:** CDP `Input.dispatchMouseEvent`, `dispatchKeyEvent`, `insertText` (work on a private desktop without the foreground; a DOM `.click()`
  does nothing on IDE controls), `Runtime.evaluate` for reads, both in process through the vendored package.
- **Capture:** `Page.captureScreenshot` in process with clips, device-scale overrides and transparent backgrounds for cut-outs; `PrintWindow` with
  `PW_RENDERFULLCONTENT` for whole windows and running programs, on tblaunch's own desktop.
- **The testing extras** come from owning the wire (stage 7, not built): assertions on what the compiler said, fault injection (delay or drop frames, end the
  compiler at a chosen moment), record and replay against recorded compiler replies.

### 12.4 What makes screenshot runs fast

1. One tblaunch across many shots and projects (done: section 23, about 1-2 s a switch against a cold IDE's 6-8 s).
2. Waits on events instead of fixed rests (done: section 22, 24).
3. **A compiler started ahead of time** for the variant the project needs (removes the -5 restart and the handshake from the critical path): wanted, later,
   not built (section 24; for `serve` also not built, the owner 2026-12-20, NOTES.md "A compiler started ahead, for `serve`").
4. Deterministic state: a settings app per lane, a fixed size and DPI, no registry tidy, no focus theft. **A settings app (or `--no-save`) is required for any
   automated run** (section 14).
5. In-process captures; one tblaunch per broker desktop for lighter parallel lanes.

### 12.5 The script language: JavaScript (the owner, 2026-10-18)

Scripts are JavaScript, run by tblaunch in a second, hidden WebView2 whose page has a `tb` object (section 22): a full language with async and await, the
engine is already present, and the docs repo's JS choreography ports over almost unchanged. The command set underneath is language-neutral, so later
alternatives are second front ends, not rewrites: **twinBASIC test scripts** compiled by the install's compiler and run against tblaunch over a pipe (each
script is a compile; needs a client library), or a **line-based command format** (useful only as a recording format).

### 12.6 Stages

1. `tblaunch ide`: built (section 14). 2. The vendored package: built (13). 3. The event-driven core, `Tcp.twin`: built (16). 4. The relay and event model:
built (17-20). 5. The runner and its command set: built (21, 22, 26). 6. Screenshot efficiency: project switching and the capture loop done (23-25); the
shoot_docs setups on the runner (27, 28) are superseded by shoot_docs running on tblaunch itself (RESUME.md, "shoot_docs on tblaunch"); the compiler pool
is `serve`'s (contract 48). 7. **The testing extras: not built.**

## 13. The vendored WebView2 package (stage 2, probe 3)

**Where:** `src/launcher/Packages/WebView2Package/`, exported unchanged from BETA 1010 (MIT) and modified; its `CHANGELOG.md` lists the changes (about 90
lines): the two placeholder slots in `ICoreWebView2` filled (`CapturePreview`, `GetDevToolsProtocolEventReceiver`), the `WindowCloseRequested` handler's
`Invoke`, four new interfaces (GUIDs checked against `WebView2.h`, SDK 1.0.2651.64), two helper classes, and on the control `SubscribeDevToolsProtocolEvent`,
`UnsubscribeDevToolsProtocolEvent`, `CapturePreview` with the events `DevToolsProtocolEvent`, `CapturePreviewCompleted`, `WindowCloseRequested` (later also
`DevToolsProtocolResult`, the method's HRESULT).
- **A new project id**, `{0861ADB7-0D42-4EDE-BC1E-2D4456673825}`, so a project referencing it never resolves to the install's package of the same name; **the
  class ids are unchanged**, so a `.tbform` holding a `WebView2` needs no edit. The reference is `[IMPORTED] WebView2Package`, path `/Packages/WebView2Package`.
- CDP events and capture results are raised at once, as the shipped `DevToolsProtocolResponse` is, so they keep their order with the replies;
  `WindowCloseRequested` follows `UseDeferredEvents`.
- The package's `LICENCE.md` is kept in the stripped pack (`pack-stripped --drop-md` keeps licence files, `--keep-md <pattern>` keeps others; the owner).

**Probe 3 evidence** (`probe3`, `run-probe3.mjs`; win32 and win64, three runs alike): `Runtime.consoleAPICalled` 13 ms after `NavigateToString`, then
`Page.loadEventFired` (22-25 ms); an `ExecuteScript("console.log(...)")` gave its event in 0.7-1.5 ms; a second subscription to a name did nothing; after
`Unsubscribe...` no event in 500 ms. `CapturePreview` PNG 1500x1050 in 55-59 ms warm (70-85 first), JPEG 34-36 ms; **five captures in a row were byte-identical
to each other, to the CDP capture of the same page, and across runs and architectures.** `WindowCloseRequested` fired 0.8-0.9 ms after `window.close()`.
Consequences: waits on CDP events in process need no polling; `CapturePreview` serves the visible page, but clips and device-scale overrides need
`Page.captureScreenshot`.

## 14. `tblaunch ide` in tblaunch (stage 1) and its rules

- `src/launcher/Sources/Ide/` and `src/launcher/Packages/WebView2Package/` are the webview-ide work's; CONTRACT.md and the rest of `src/launcher/` are the
  tbLaunch session's. **The tbLaunch session is told before any change to `Session.twin`, `CompileDone.twin` or `BuildLogRule.twin`** (calls are fine).
- **The IDE state rule.** `tblaunch ide` reads and writes the shipped IDE's own state by default (by design, for a person). **Every automated use passes
  `--no-save` or `--settings <app>`**, so the user's IDE options are never written (the docs repo's IDE_FLAGS rule): tests, the runner, any tool. Standard output
  not a console (a tool) and neither option: exit 2 (`HostOpts.StateGuard`).
- **Hardening** (after a check run once opened the IDE on the user's desktop with the default state, and was ended by pid so `Quit` never saved `Window`): only
  `--buildAndExit32` and `--buildAndExit64` go to the page; any other argument starting with `-` is exit 2; `IdeCmd.Start` checks the command line before
  `HostForm` is touched, so a refusal starts nothing; `ide-refusals.mjs` checks the refusals (the case count grows with the options) on private desktops.
  **`tblaunch ide` runs only on a private desktop when a tool or test starts it.** `--help`/`-h` after the verb prints `ide`'s usage, exit 0, a mistake before
  it is still refused.
- `Proc.Launch` is split into the compiler's own steps (version gate, `--stub`, handshake) and a shared `StartProcess` (job, completion port, pipes, suspended
  start); `StartChild`, `RunCapture` and `EndChild` serve the IDE's children with stderr on NUL.
- `Launcher.Main` returns without `ExitProcess` for `ide`, so the runtime's loop runs the form; `HostForm.Quit` ends the process. The default profile is
  `%LOCALAPPDATA%\tblaunch\ide`. **Public names are global in tB and two the same clash (TB5134)**, so each module's public names carry a prefix (`Tcp*`,
  `Relay*`, `Rev*`, `Run*`, `IdeBinDir`); a parameter or local that shadows a single global is fine.
- Cost: start-up of the other verbs is 6 ms longer (win32 29-35 ms, win64 25-31 ms, `echo` and `--version --json`, 30 each, alternating); no WebView2 DLL is
  loaded by a headless run; the exe stays console subsystem; `tblaunch.exe` 1.53-2.48 MB, `tblaunch64.exe` 2.34-3.69 MB, stripped packs 677-945 KB.
- **The regression set after a change to the `ide` sources** (every one passed on each landing): smoke, `--self-test`, ide-refusals, harness-defaults,
  compile-check, json-same against the installed build, 3-run-check plain win32 (1137/1137 findings 0), and for `Tcp.twin` probe 4. Known races, not
  regressions: json-same's `buildPush` in "run probe no-wrap json" (once also `stoppedExecution` 1 against 2 in "run probe json"); compile-check's reference
  exiting 4 now and then; 3-run-check's `FileSystemTools.md#17` "Permission denied" or "Folder already exists" under `%TEMP%` when another tblaunch run
  shares the machine. Rerun once before calling a difference real. The jobs that run all this are in RESUME.md.

## 15. Stage 3: the event-driven core

The study (a read of `WebSocket`, `Session`, `Proc` and `Sources/Ide` for every wait and message loop) and the tbLaunch session's answer:
- **`Tcp.twin` is a shared module, `src/launcher/Sources/Tcp.twin`**, not a copy in `Ide/` (the owner asked for duplication to be removed). `WebSocket.twin` was
  moved onto it later (the refactor's R10).
- **The compile-done rule is extracted, not copied**: `TrkStarted`, `TrkPublished`, `TrkCheck`, the settle window and the build-line parsing live in shared
  modules (`CompileDone.twin`, `BuildLogRule.twin`) that `Session` and the event model both call.
- The host never speaks the protocol; the page does, on its own sockets. So IDE mode does not use `Session` or `WebSocket`. The waits left in IDE mode are
  bounded child waits through `Proc`: the handshake in `CreateCompilerInstance` (up to `Harness.HandshakeMs`), `RunCapture` in `ReadProjectSettings` (up to 10 s),
  `EndChild` (up to 5 s).
- **The relay is a frame-aware pass-through** (section 18), not a WebSocket relay: it forwards the bytes both ways, the upgrade included (the passkey is in the
  upgrade's path, and the page gets the compiler's own key; the compilers and the relay bind `127.0.0.1` only). It changes one thing: the five `i32` ports in the
  reply to root `RequestInitialize` (PROTOCOL-client 3.1). It finds the reply thus: a client-to-server root frame with opcode 0 gives the request id; the
  server-to-client frame that echoes it with code 0 is the reply. The payload is 66 bytes and its length does not change, so the 20 bytes are patched in place
  (server frames are not masked). Why raw: every frame is forwarded unchanged, no server-side upgrade, no reversed framing roles, and no edit to `WebSocket.twin`.
- **Injecting requests (the owner, 2026-10-18; not built, section 20).** A script may send the compiler a request the page did not make, and the page then
  *reacts* to what the compiler says, so the relay must be able to add and remove whole frames:
  - *Insert, client to server:* at a frame boundary (waiting if the page is mid-frame in a large upload), masked with a key of its own, with ids from a range the
    page never reaches (from `0x7FFF0000`; on root and fs a per-socket `i32` counter from 0 (PROTOCOL-client 2.1); on language the JSON `id`; on the debugger the
    DAP `seq`). Measured: the compiler only echoes ids, in any order (section 17, 20).
  - *Remove, server to client:* the reply to an injected request goes to the script, not the page. A reply in a frame of its own is dropped whole; one inside
    a JSON batch (`0xFFEAEAEA`) means rebuilding that server frame (easy: unmasked). So server-to-client frames are held until whole.
  - **What the page reacts to is pushes, not replies** (fs pushes after a move, `compilationStarted` and diagnostics after a compile, `stopped` after `pause`,
    output). A request whose effect the page learns only from its own reply leaves the page out of step (text sent with `didChangeV2`: Monaco would not hold the
    compiler's text). So each injectable request needs a table entry: the pushes it causes and what the page shows afterwards, built from tbprobe captures.
  - The same insert and remove serve the stage 7 extras (delay or drop a frame, replay recorded replies).
- **An idea not built, to measure first:** the relay could return its port and a key of its own at once, holding the page's upgrade until the compiler's
  handshake arrives, then rewriting the upgrade's path to the compiler's key: that removes the one wait in a WebView2 callback.

## 16. `Sources/Tcp.twin` and probe 4

About 600 lines. `TcpListen` on `127.0.0.1` (port 0 gives a free one), `TcpConnect` to localhost or an IPv4 literal, `TcpSend` (offset), `TcpClose`, `TcpState`,
`TcpQueued`, `TcpListenerOf`; events `OnAccept`, `OnOpen`, `OnData`, `OnClose` (an accepted connection takes its listener's `OnData` and `OnClose`). Own
message-only window `TblaunchTcpWindow` (messages from `WM_APP` + 1024), `WSAAsyncSelect`, one `recv` per `FD_READ`.

**Rules that hold:**
- Every public name starts with `Tcp` (WebSocket's `Connect` and `State` clash otherwise, TB5134).
- **No handler runs inside a call to the module**: `OnClose` is always posted (`WM_TCP_FINISH`) and runs from the loop, after `TcpClose` and after a `TcpSend`
  that failed; until then the Id is `TCP_CLOSED`. (Probe 4's first run: a synchronous `OnClose` inside `TcpClose` was missed by a caller that began waiting
  after the call; closing one side from the other's `OnClose` would nest handlers.)
- A handler's error is kept for `TcpCallbackError` and passed to the fault handler (`TcpSetFaultHandler`); with none set it goes to `Guard.Die`, as WebSocket's.
- `TcpSend` sends straight from the caller's buffer while the queue is empty; the rest queues, compacted before it grows; a queue over 1 MB is freed when empty.
- **`TcpSetYield <ms>` (off by default; the relay sets 50 in `ide`).** Windows makes `WM_TIMER` and `WM_PAINT` only when no posted message waits, and a socket
  that keeps receiving keeps one waiting. With yielding on, a 15 ms beat timer holds `FD_READ`s back without a `recv` once the beat is `<ms>` late, so the queue
  empties and the low-priority messages go first; the beat posts the held `FD_READ`s again. `TcpYieldCount` counts yields.
- **Tcp ids carry a generation** (`slot + 1 + generation * TCP_MAX_SOCK`, `TCP_MAX_SOCK` 256) so a stale id names nothing; `TcpIndexOf(Id)` gives tables an index.
- Closing drains: `shutdown(SD_SEND)`, reads dropped until the peer's end, at most 2 s (`TCP_CLOSING`), then `closesocket` (an immediate close could send an RST
  and drop the last frames).

**Probe 4** (`probe4`, `run-probe4.mjs`; run it only when `Tcp.twin` changes; 21 of 21 checks on win32 and win64): an echo server, a pass-through pair as the relay
will be, and a client, all on the form's loop beside a WebView2. 1000 small sends came back whole and in order; 16 MB in one `TcpSend` came back through 4 hops
in 49-51 ms; a 128 MB flood ran at 62-72 MB/s through 4 hops, byte-exact; **a 50 ms timer during the flood ticked once in 1.8 s without yielding, and 20-25
times with `TcpSetYield 50` (longest gap 107-151 ms), at the same throughput**; every `ExecuteScript` sent during the flood gave its console event; closing the
client ended all four connections within 1-15 ms, each `OnClose` once; a connect to a closed port ends in `OnClose` with Winsock error 10061 after about 2 s
(Windows retries a refused SYN).

## 17. A second client on a channel (measured)

**Question** (section 15): can the relay open connections of its own, so it needs no frame surgery? `second-client.mjs` runs `spike/headless.mjs --keep-open` on
HelloWorld (BETA 1010, win32) as the first client and connects more clients on every channel of the same compiler (runs `sc1`-`sc3`, evidence of `sc2` and
`sc3` in `experiments/webview-ide/s4-second-client/`). Results, the same in all three:
- **Every channel accepts a second connection, and a third**; none is refused, none closes an earlier one. **Request ids are only echoed** (root, fs and
  language answered ids from `0x7FFF0000` up, given out of order); the language channel answers `didChangeV2` with its id.
- **Root, fs and debugger send their pushes to the newest connection only.** Root's push 250 (the licence) went to the second root connection and the first
  client never got it; `compilationStarted` went to the second debugger connection only; fs pushes went to the newest of three. **When the newest connection
  closes, the pushes do not go back to an earlier one** (after dbg2 closed, the next edit's `compilationStarted` reached no connection).
- **Language sends each push N times to each of N connections** (with 2 connections each got `publishDiagnostics` twice per compile, with 3 three times). A
  reply goes only to the connection that asked.

**So:** the relay opens no connections of its own (on root, fs and debugger it would take the page's pushes for good; on language it would multiply them).
A script's requests are injected into the page's own connections (section 15). A compiler is a single-client design: one current connection per channel for
pushes.

## 18. The relay, `--wire` and `tblaunch decode`

**`Sources/Ide/Relay.twin`** (about 700 lines), on `Tcp.twin`, all on the form's loop. One relay per compiler the page asks for; `HostState.StartCompiler` hands
the page the relay's root port and the key stays the compiler's (`--no-relay` hands it the compiler's port). Each connection the page makes gets one of its own
to the compiler. Page-to-compiler bytes stream through (held only until the compiler's end is open); on root a frame reader notes each message's opcode and id.
Compiler-to-page bytes are held until a frame is whole (a frame over 16 MB streams unheld). The one change: the reply to `RequestInitialize` gets the relay's ports
for fs, debugger, language, formImage and liveBackup (listeners made when that reply passes; **patched only on the connection that sent the Initialize, once**).
When the page ends a compiler (`taskkill`), its relay's listeners close. Every public name starts with `Relay`; nothing in a loop has a `Dim` with an initializer.
- If the stream carries no upgrade reply in the first 64 KB it passes through unread. A fragmented PreInitialize keeps its message state across continuation
  frames (position, opcode, id, the licence redaction); control frames leave it alone. A handler error closes both ends and frees the entry (`Abort`/`Finish`).
  Compiler bytes are dropped once the page's end is gone. `Pb` (the page's bytes held until the compiler's end opens) is unbounded but lives only for a loopback
  connect.

**`--wire <file>`:** every byte in tbprobe's capture format (`<us> <pid> <sock> A|R|S|C ...`), so `probe/decode-app.mjs` reads it as a tbprobe capture. It is the
compiler's side (the Initialize reply is written as sent, patched after). Neither key is in it: the upgrade request is written once whole with the passkey as
zeros; the licence key of PreInitialize and push 250 is asterisks. An empty value or one starting with `-` is exit 2; the file is overwritten, resolved against the
current directory, made when the first compiler starts. HelloWorld's open is about 10 MB of log.

**`tblaunch decode <capture> [--channel <name>] [--full]`** (`Sources/WireDecode.twin`; contract 2.9): a tbprobe capture or a `--wire` log, one message per line
through `Codec`; joins fragments, unmasks, skips non-WebSocket connections; neither key is printed; exit 0, 1 unreadable, 2 command line; 0.4 s for the 10 MB
log. It does not repair tbprobe's damaged server headers (decode-app does). `decode-check.mjs` compares its per-channel counts with decode-app's.

**Not exercised by a check:** a compiler crash while relayed beyond section 20's scenarios.

## 19. The tbLaunch session's review of stages 3 and 4a: what it fixed (all in force)

Ten fixes before landing, no redesign: stale Tcp ids (generations, section 16); the Initialize patch only on the sending connection; contract 11; the draining
close; `TCP_MAX_SOCK` 256; no upgrade reply in the first 64 KB; the fragmented PreInitialize's licence key; handler errors close both ends; the `--wire`
argument rules; the contract text for loopback binds, fallbacks and the socket limit. Then `Relay.Abort` frees an entry whose end was never mapped, and a send
queue or held buffer over 1 MB is freed when empty. Checked and fine: isolation (nothing outside `Ide/` reaches Tcp or Relay), the refusal before any window or
socket, the state guard, loopback-only binds, FD_WRITE and partial sends, re-entrancy, struct sizes, mask and length parsing.

## 20. Stage 4b: the live event model

**`Sources/Ide/RelayEvents.twin`** (public names `Rev*`), fed by `Relay.twin`; no change to `Session.twin`, `CompileDone.twin` or `BuildLogRule.twin`, only calls.

- **The messages.** Relay hands over every whole message of root, fs, debugger and language, both ways (formImage and liveBackup are not decoded). Each
  connection has a `CodecDecoder`. **A compiler message over `HOLD_MAX` and a page message over 64 KB are only counted**: page messages over 64 KB are package
  uploads and file writes, and decoding them moved the page's fs connection from 1622-1681 ms after the start to 1800-2008 ms; with the limit it is 1634-1652 ms.
  An error in the model stops it on that connection and is logged; the relay goes on. A connection whose handling raises 5 times (`MAX_FAILURES`) is not decoded
  any more; an undecodable frame is a `ckUnparsed` item (logged 5 times a connection, `MAX_UNPARSED`, not counted).
- **Bytes go first:** `PageData` sends (or holds) the page's bytes and then runs the reader; `ForwardServer` notes the batch's whole frames (`QueueEvent`) and
  hands them to the model after `TcpSend` (`EventsAfterSend`). Every public entry of RelayEvents has a handler: an error logs `ev the event model stopped on
  <where>` once and the model stops (`RevWants` says no); RevStop posts `modelStopped {where, error}` and the runner's `waitFor` on a relay event rejects.
- **The followed compiler.** The rules are modules with one state, so they follow the newest relay; in every run the page's first compiler refuses the
  project (LoadProject -5) and the second is followed. `RelayStart` clears both rules; `RelayEnd` logs `PendingText` if the compile was not done. **Two compilers
  at once never happened** (`compiler-overlap.mjs` over 125 runs, 225 `CreateCompilerInstance` calls: the page ends its compiler before asking for the next).
- **The compile.** fs DownloadFolderStructure's reply gives `ReadTree`; `compilationStarted` gives `NoteStarted`; each `textDocument/publishDiagnostics` gives
  `NotePublished`; `CheckDone` after each. Once done, a timer checks `SettleQuietMs` against `SETTLE_MS` (at most `SETTLE_MAX_ROUNDS` checks). After the
  settle the next `compilationStarted` starts a new round (the rule is cleared, given the kept tree and the start, then the publishes read since the settle). A
  start after done but before the settle is not a new round. **So while someone types, a round is done after the first keystroke's compile and settles once the
  typing stops: wait for *settled*, not done.** In Safe Mode no compile is ever done (below). Publishes kept after a settle are the latest of each file (past 4096
  files the oldest goes, logged once a round).
- **A compiler that dies.** When the followed compiler's last connection closes, its process is checked (`HostState.CompilerRunning`) every 250 ms for 5 s
  (`ORPHAN_CHECKS`), since its sockets close before it exits. Once it has exited, `EndTracked` runs as for the page's taskkill (`compilerEnded`, the compile not
  done, a doBuild unanswered, the unended console line, the rules follow nothing until the next relay). One still running after 5 s ends too (`compilerEnded`, "its
  connections all closed, and it still runs"); one whose connection reopens before then is followed on. A new relay starting during the checks ends the old compiler
  before the rules move. **Not exercised by a check:** the orphan paths and `modelStopped`.
- **The console and the build.** Output events are split at LF, lose a CR and are trimmed (`JsTrim`); each line is logged (at most 5000 per compiler). **Only an
  output of `color` 15395562 goes through `ConsoleText.PlainText`**: the page shows that color's text as HTML (the build's "Launch EXE / Open Folder" links) and
  escapes every other output (`DAPSocket.event_output`, `TEXTtoHTML`), so a debuggee's `Debug.Print "<b>&amp;</b>"` shows as it is. Between the page's `doBuild`
  request and response the lines go to `BuildLogRule.FeedLine`; the verdict is logged: `build built <file>`, `build failed: <LogFailure>`, `build refused by
  LLVM: ...` or `build did not start`. The unended console line is searched once for new text and a line unended at 64 KB (`PARTIAL_MAX`) is logged as it is;
  clearDebugConsole and each doBuild drop the unended line and restart the line count.
- **The log:** `ev <pid> <event>` lines in `tbide.log`: root pushes, root replies with a code other than 0, fs pushes, the fs tree's source and file counts,
  compilationStarted ids, publishDiagnostics with the count, compile done and settled with the problems count, console lines, doBuild requested and answered, the
  build's verdict, other debugger events. The compiler version is read passively from the reply to the page's first `threads` on the debugger channel
  (`CompilerVersion.FromThreadName`), logged once per connection.
- **The oracle: `events-check.mjs <tbide.log> <wire capture> [<run stdout>]`** reads the same run's `--wire` log with `probe/census.mjs` and checks the `ev` lines
  kind by kind, in order (compilationStarted ids, publishDiagnostics, root pushes and non-0 replies, doBuild requests and answers and the verdict, every compiler's
  console lines, the fs tree's counts, no failure lines), then the rounds by the rule as the two modules state it, expecting each `compile done` and `compile
  settled` line exactly. It leaves the page's own console entries out (`(time taken: ...)`, `(runtime error ...)`, `[IDE] ...`, `restarting from MEMORY [...]`).
  `EC_TIMELINE=1` prints the capture's timeline as the rule reads it.
- **Scenarios** (`experiments/webview-ide/`): `diag-proj` (HelloWorld's settings, three sources, two errors in `Broken.twin` which `Main` calls: the problems
  panel has 2 rows and the build fails at the linker; pack it with `tblaunch pack`), `run-proj` (five `Debug.Print` lines with `<b>&amp;</b>`), `crash-proj` (`Main`
  reads address 0), `exit-proj` (`Main` calls `TerminateProcess` on the compiler's own process), `repro-r1/proj-form/src` (a form). Page scripts for `--eval`:
  `edit-round.js` (double-clicks `Clean.twin` and adds a procedure with an error; the page's Monaco models are `inmemory://`, so the editor is found by its text),
  `edit-burst.js` (types a line one character every 40 ms, waits 1 s, deletes it: 25 compilationStarts), `console-after.js` (runs an IDE command such as
  `tbDebug_StartOrContinue` and returns `debugConsoleContent.dataNodes`), `open-file.js`, `safe-mode.js`, `dap-seq.js`.
- **What the runs established:**
  - **DAP `seq` and LSP `id`:** a `threads` request with seq `0x7FFF0000` sent on the page's own debugger socket is answered like any other; the compiler's response
    `seq` is one counter for all requests; the page pairs DAP responses by `request_seq` and LSP responses by `id` and drops one it did not ask for without a word
    (`DAPSocket.onReceivedObject`, `_LSPSocket.onReceivedObject`). So an injected *request* is safe on debugger and language even if its reply reached the page; an
    unknown event or request type raises an `alert`, so an injected *event* would not be. Root and fs were not looked at.
  - **F5's console** is "Executing 'Main'...", the run's lines, "[DEBUGGER] global variables have been cleared"; the page adds "(time taken: ...s)". Events:
    `started_execution`, `continued`, `thread`, then `stopped_execution`, `thread`.
  - **A native exception** (`crash-proj`): the compiler survives and writes `NATIVE EXCEPTION: ACCESS_VIOLATION ...` (color 16580608) after `stopped_execution`.
    **A compiler that ends** (`exit-proj`): the four connections fail with Winsock 10054, the relay closes the page's ends, the page writes "restarting from MEMORY
    [...]", starts a compiler (a new relay), and its compile settles about a second later.
  - **A form designer** is drawn from the formImage channel; the relayed run's shot and a `--no-relay` run's shot of the same steps are byte-identical.
  - **Safe Mode:** the build-configuration list has `win32`, `win64`, `nocompile`; the page ends its compiler and asks for `CreateCompilerInstance(True, "win32",
    True, ...)`, which the host starts with `--nocompile`: a tree of 5 files, `compilationStarted "00000000"`, the version, **no publish, so a test must not
    wait for settled there**.
- **Left:** fs pushes (FileCreated, ItemDeleted) do not change the kept tree yet (a file added in the page would not be waited for until the page downloads the
  tree again). **Injection is deferred:** every action measured so far is one the page can do itself from JavaScript (`debugSocket.build`, `request`, the editor),
  and the runner runs JavaScript in the page. It is built when stage 5's command set or stage 7's fault injection names a consumer (section 15). A page with two
  connections on a channel would log language events twice (section 17); the rule is not harmed. `s4b-suite` runs every relay scenario through both exes and
  events-check (the scenarios wait on events, section 24).

## 21. Stage 5: the runner, the design

**What the docs pictures need** (a survey of the docs repo's `scripts/shoot_docs.mjs` and `scripts/lib/`): a shot is `{ out, setup, take(ctx) }`; `take` is page
JavaScript plus CDP (`rectOf`, `snapOut`, `resetUi`, `openMenu`, `QUIET_CSS` port as they are). Pixels are repeatable by the IDE's browser arguments
`--force-device-scale-factor=1 --disable-lcd-text` and `Emulation.setDeviceMetricsOverride {width 1280, height 880, deviceScaleFactor 2}` once the page reports
`scale100`. Captures are `Page.captureScreenshot {format png, clip {..., scale 1}}`, the PNG as CDP gives it; menus are cut-outs
(`Emulation.setDefaultBackgroundColorOverride {a: 0}` and a hiding style). Input is CDP `Input.dispatchMouseEvent` and `dispatchKeyEvent` (the IDE ignores DOM
`.click()`), reads are `Runtime.evaluate`, IDE commands go through `executeIdeCommand`. What the Node tooling does that the runner must ask the host for: files,
CDP on the IDE page, the browser arguments, project staging (tblaunch's own `Pack`), the private desktop.

**The design** (built, section 22): `tblaunch ide [<project>] --script <file.js> [--out <dir>]`; a **second WebView2 on the form, never shown**, navigated to a
bootstrap page that defines `tb` and runs the script. **No host object and no blocking call:** the runner posts `{id, op, ...}` with `chrome.webview.postMessage`,
the host answers with `PostWebMessageAsJson({id, result | error})`, `tb`'s methods are promises over that; CDP replies and relay events arrive the same way, so
nothing waits inside a WebView2 callback (12.3).

**Probe 5** (`probe5-links.mjs <run> --tblaunch <exe>`; `s4b-tests/probe5-links.txt`, `probe5-links-win64.txt`): in Node over the remote-debugging port,
**`Links.png` was byte-identical to the docs file (3054 bytes) at the first capture**, in three runs, tblaunch and tblaunch64; attach at 1.7 s, the picture at
6.2-6.4 s. The host's window and WebView2 environment change no pixel.

## 22. Stage 5 built: the runner

- **`tblaunch ide [<project>] --script <file.js> [--out <dir>] [--read <dir>]...`** (`HostOpts`). Exit code: `tb.exit(n)`; 0 when the script returns; 1 when it
  throws (a syntax error included) or the runner fails, or the IDE page's WebView2 process fails ("the render process exited"); 3 when `--exit-after` comes
  first; **4 when the page exits before the script ends** (File > Exit, `--buildAndExit`). `--out` (default `<the script's folder>\out`) and `--read` need
  `--script`; `--shot` is refused with it. With `--script` both WebView2s get `--force-device-scale-factor=1 --disable-lcd-text` (`Runner.RUN_BROWSER_ARGS`).
- **The runner's form** (`RunnerForm`, loaded by `Form_Load` with `--script` only): one WebView2, `Page`, in the IDE's environment (one browser process). **A second
  WebView2 on a form that is never shown works**: its page reports `visibilityState` "visible" and its timers run at full speed (a `setTimeout(150)` took 164 ms);
  it is ready 0.34 s after start. The bootstrap page is `Runner.RunBootstrapHtml`, **generated: edit `experiments/webview-ide/s5/runner-bootstrap.js` (and
  `s5/tb-std.js`, section 26), then run `python -I experiments/webview-ide/s5/splice-bootstrap.py <that js> src/launcher/Sources/Ide/Runner.twin`**.
- **The protocol** (`Runner.twin`): the page posts `{id, op, ...}` as JSON text, the host answers `{id, result}` or `{id, error}` (a CDP result is passed as the
  protocol's JSON, unparsed, from the WebView2's completion callback `DevToolsProtocolResult`). Ops: `cdp`, `subscribe`, `readFile`, `writeFile`, `log`, `sleep`,
  `exit`, `wake`; and, with no id, `hello` and `fail`. Messages for the page before its `hello` are held. A host message posted before the page has loaded is
  lost (`WINDOW-MAXIMIZED` from `tb.window` at 0.38 s): set a window state after `fixPageSize`.
- **Files:** reads under the script's folder, `--out` and each `--read`; writes under `--out` only (folders made; data that is not a string refused). The check is
  on the full path after `.` and `..` (a junction inside a folder is followed). **The script is trusted code, not sandboxed.** The script and `tb.require` libraries
  load as a script element with the wrapper on the file's first line, so an error names the file, line and column (`syntax2.js:3:11`); code from `new Function`
  reports lines 2 too far.
- **Events** (`RelayEvents` calls `Runner.RunRelayEvent`): `compiler`, `compilerEnded` (`why`), `done` and `settled` (`round` from 0, `problems`, `files`;
  `byLimit`), `console` (`text`, every line), `build` (`verdict`: `built`, `failed`, `refused`, `notStarted`; `detail`), `ev`, `cdp` (`name`, `params`). A round
  whose compiler ends first gets `compilerEnded` and no `settled`. The bootstrap keeps them all: `tb.events(since)`, `tb.seq()`, `tb.waitFor(kind, {since, timeout,
  test})` (looks back from `since`, default now; no or an Infinity timeout waits for ever; its sleep is woken when the wait ends), `tb.on(f)`, `tb.poll(check,
  {timeout, interval})`.
- **`tb.window(state)`** (`maximized`, `normal`, `minimized`) is the form's real `WindowState`; the page hears `WINDOW-MAXIMIZED` from `Form_Resize` as from a user. The
  page's layout does not move (`fixPageSize` emulates 1280x880 at scale 2 whatever the view's size; a maximized and a normal capture were byte-identical).
- **`tb.require(path)`**: a library whose text is the body of a function of `tb`; its return value is the result; a syntax error rejects with its position.
  **`tb.answerDialog(path)`** queues the answer for the next native dialog (open, save, choose folder; `Runner.RunTakeDialogAnswer`, called first by each
  `HostDialogs` function; multi-select form and queue per the contract draft).
- **The runner checks** (`s5/probe-runner.js`, `s6/runner-edges.js`): host sleep, the page's timers, `cdp` and a protocol error's message, `subscribe`, UTF-8 and
  base64 files, a write outside `--out` and a read outside the folders refused, the crashed page (`Page.crash`: exit 1), writeFile's refusal and the timeouts.
- **`s5/shoot-lib.js`** carries shoot_docs's helpers on `tb` (menus, modals, themes, the cut-out, `capture`, `shootAll` for dark then light); a script loads it
  with `tb.require`. Left out: the user-name check by `os.userInfo` (scripts scrub the folder after `\Users\`: `nameUserAsUser`), `--svg`, unsteady regions, the
  light picture's preference for the dark one.
- **The oracle: `s5/node-tb.mjs`** runs the same script against the **shipped IDE** (`twinBASIC.exe` opened by the docs repo's `launchIde`, `tb` over the
  remote-debugging port; `--project <file>` opens a project, `waitFor('settled')` is the docs repo's `waitForCompile`). `s5/png-diff.mjs <a> <b> [--mark <dir>]`
  lists the pixels that differ, by how much and where. **Every picture taken through tblaunch and tblaunch64 was byte-identical to the shipped IDE's** (no-project
  18, glyphs 28, submenus 14, code-menus 4, debug-menus 4); the host changes no pixel, and where a picture differs from its docs file it differs by 1-3 levels
  because the docs files were taken on an older beta.
- **Staging a docs project:** `s5/stage-sample.mjs <work> [--setup ...]` stages a docs project as shoot_docs does (its setup's start, then `stageProject`;
  `tblaunch export` unpacks the template icon, `tblaunch pack` makes `<work>/project.twinproj`); the staging is Node's, a script reaches no process. A script that
  needs a project waits for the relay's `settled` (`lib.prepareSample()`), as shoot_docs's `waitForCompile`.
- The first script run: `Links.png` byte-identical to the docs file at the first capture, the whole run 6.3 s (probe 5 in Node: 7 s). `s5/events.js` on diag-proj:
  `compiler`, `done`, `settled` with 2 problems in 1 file, a build `failed` with 4 console lines, an edit and the next round settled with 3 problems in 2 files, the
  whole run 3.9 s where the fixed-timer runs took 12-25 s.
- **Not done:** `--json` for a script run.

## 23. Stage 6: one IDE, many projects

**There is no wedge.** The docs repo's old note ("Reusing a live IDE for a second project wedges it", `scripts/probe_build_twice.mjs`) came from calling
`root.loadProject(<B>)` from `Runtime.evaluate`, which skips File > Open Project's `closeProjectSafely`. The owner: the IDE opens other projects every day;
**switch the page's way** (File > Close Project, File > Open Project) and do not retest a bare `root.loadProject` (with a project open it sends a second LoadProject
on the connection that has A, no switch). A CDP client must not enable the Debugger domain: the page has about 90 `debugger;` statements.
- **Close Project** (`tbProject_Close`): the page sends the compiler nothing; it ends it (`Shell("taskkill /PID n /F")`, the relay's `compilerEnded` "the page
  ends it") and its root connection closes. No dialog; the page keeps its layout, empty, "tB Services: UNAVAILABLE". **Open Project** is `openProject()`:
  `hostAppObject.OpenProject` (the host's file dialog, answered by `tb.answerDialog`), then `closeProjectSafely(() => root.loadProject(path))`.
- **A changed project:** Open Project asks "You've made changes to this project. Save now?" (Save, Discard Changes, Cancel): **the page's own modal**, answered with
  `closeModal('Discard Changes')`.
- **Cost:** Close 75-142 ms; the next project settles about 1-2.5 s after the click (a cold IDE costs 6-8 s per project; a start to settled and exit about 3 s).
  **All pictures taken after switches are byte-identical to a fresh IDE's and the shipped IDE's** (`s6/switch.js`, `s6/setups.js`: three projects in one IDE).
- **Where a switch's time goes** (the code chapter's Open Project, 1.8 s): 22 ms to `CreateCompilerInstance`, then 333 ms from the compiler's start to its port (667 ms
  for the IDE's first project, 872 ms for the no-project compiler at the start); 0.4 s of package uploads on root (`GetPackageData`: VBA 0.8 MB, VBRUN 0.2 MB, VB 3.8
  MB, the host's reads 5-94 ms each); **0.8 s with nothing on the wire the relay logs** (the compiler's own load of the packages and project); 0.23 s from the fs
  connection to settled.
- **A project that crashes the compiler** (the owner: the IDE restarts the compiler two more times, then goes to Safe Mode; the remedy is to close the project and go
  on): when all four connections drop with no close of its own, the page pushes the time on `autoRestartHistory` and restarts from memory; **at the fourth entry
  within 60 s** it sets `buildConfigSelector` to `nocompile`, says "Compiler crash loop detected.  Restarting in SAFE mode." and starts a compiler with `--nocompile`,
  so **no `settled` comes**; once loaded, the Safe Mode dialog ("twinBASIC SafeMode is designed to give you access to the file system of your project ...", OK).
  **Safe Mode outlives Close Project** (`closeProjectNow` clears `autoRestartHistory` but not the target; `loadProject` keeps `nocompile`), so the next project would
  open in Safe Mode too: set the target back as the toolbar's list does (its `change`; with no project open it starts no compiler).
  - **`s6/switch-lib.js`** (`(await tb.require('switch-lib.js'))(lib)`): `closeProject`, `openProject(folder)` (waits for `settled` or `nocompile`; reports `safeMode`,
    the crashes, the dialogs), `leaveSafeMode(arch)` (each dialog with an OK closed, the "Please wait..." progress waited out, the Safe Mode dialog, Close Project, the
    target set back). `setups.js` leaves out a setup that goes to Safe Mode (exit +100).
  - **The crash, simulated** (the owner's choice; no crash diagnostics): `s6/crash-inject.mjs <run>` follows the run's `tbide.log` and, between the script's `inject:
    crash on` and `inject: crash off` lines, ends each compiler (TerminateProcess by pid) at its first `compilationStarted`, sparing Safe Mode's. **A simulated crash must
    land mid-compile**: a sample compiles in about 10 ms, so the crashing project is `s6/make-slow.mjs`'s (8000 procedures) and the injector ends a compiler at its
    fourth relay connection. `s6/crash.js`: Safe Mode 2.7 s after the click (3 compilers ended, 2 restarts), the remedy 0.4 s, the next project's pictures
    byte-identical. The relay's crash count is a lower bound (the page's taskkill of the dead compiler can reach it first).
- **Checks run in parallel** (the owner: no check needs the machine alone; walltime counts): `s5/checks.sh` starts its checks as background jobs, each IDE on its own
  tbbroker desktop, the longest first, and compares the pictures once all have ended; the Drover job `jobs/webview-ide.job.json` (steps in `wv-job.mjs`) is the
  current form (RESUME.md). **Never run two check sets at once** (two worktrees included): they share `%TEMP%`'s `lr-wv-run-ide` IDE copy and `tbbuild-tmp-N`.

## 24. The capture loop, measured and shortened

**Measured** (`s6/settle-lib.js` through shoot-lib's `setCapture`; `s6/settle-sub.js` and `s6/settle-gly.js`): each shot set up as before, then the page captured back to
back for 6 s (24-56 ms a capture) while a MutationObserver (the document and every shadow root) and a requestAnimationFrame counter ran. Alone and under load (6 IDEs
at once, both exes): 194 shots, about 35,000 captures. **Every picture is final at its first capture** (1-3 ms after `quiet()`, the cut-out and two frames), **and no
DOM mutation came in any shot's 6 s but one** (a childList in `#compilerLicence` at 197 ms, outside the clip). The one exception: **one pixel, by one level**, at x =
width-2, y = 276 (the shadow of the submenu's bottom-right corner) in Window > Panel Layouts and Keyboard Shortcuts, both themes, which wobbles between two values with
no DOM change. So **a page-side "quiet" signal is not needed for still shots**; the waits that matter come before the capture (the menu open, the hover, the theme's
images) and are DOM waits. shoot_docs's 1 s rest and gaps (150-1500 ms) waited on nothing: a picture equal to its docs file cost about 1.1 s, one that never is 5.5 s.

**The loop now** (shoot-lib `plainCapture`; shoot_docs's kept as `docsCapture`): captures back to back until two agree or one equals the docs file. A picture that agrees
but is not the docs file is kept at once, unless it is within the wobble of it (`nearPng`: at most 4 pixels, each by at most 2 levels): then captures go on,
`CAPTURE_GAPS` apart, until one equals the file or 5.5 s have gone. `decodePng` is a pure-JS PNG decoder over DecompressionStream (equal to the docs repo's on 287
files). Gaps, not captures back to back: with 100 ms gaps tblaunch never reached the docs file's Panel Layouts in 5.5 s (36 captures, both exes); a forced re-raster
between retries was not kept (one run held the other value through 25). The shipped IDE needs 6-7 captures for that picture. A picture that never settles leaves its
last captures in the run's output folder (`_unsettled-a.png`, `_unsettled-b.png`, `_unsettled.json`). **With the loop, the parallel set ran in 161 s against 484-667 s**
(glyphs 161-173 s to 15 s, setups 223 s to 37 s, switch 353 s to 33 s).

**A compiler started ahead of time:** would save the 333 ms a switch (about 18%) and about 0.7 s at the IDE's start; the rest is the compiler's work, driven by the
page. The owner (2026-10-20): wanted, later, not now. **Not built** (a change in `HostState`: guess the variant, start it, hand it over at `CreateCompilerInstance`, end
it when unused; RESUME.md has `serve`'s own decision).

**s4b-suite on the runner's events:** each scenario is `s4b/scenario.js`, named in `<--out>/scenario`; it waits for the first round settled and the licence answer
(`root push KeyValidationResult`), acts, waits for its own event, then for 0.5 s with no relay event (the quiet waits were superseded 2026-12-11, NOTES.md, "The s4b
scenarios wait for no silence"). Only Safe Mode keeps a fixed wait (1.5 s quiet after its compiler's fs tree and version: no event can show that no round comes). The
form scenario captures the page until unchanged for 1.5 s, with and without `--no-relay`. The suite packs its own projects. Alone 2 min 14 s where the timers took
6.5 min.

## 25. The settle timed by arrivals

**The bug.** The burst scenario failed now and then (`burst32` in `s7-tests3`, 2 of 16 runs of `s10/burst-stress.sh <build> <tag> <N> [J]` on the first build): the live
relay logged 3 compile rounds where events-check, applying the same rule to the `--wire` capture, read 4. The cause: Relay sends a batch of whole compiler frames to the
page, then hands its messages to the model (`EventsAfterSend`); the rule took its times from `Proc.NowTicks()` when it *read* each message, while the oracle times each
by its batch's `--wire` line. Under load the model can be 180 ms behind within one batch (8 IDEs on the machine), so done was 180 ms late, the quiet time to the next
`compilationStarted` was 12 ms live against 193 ms by the capture, and the round ran on. The `WM_TIMER` behind the settle is served late under load too. Settling on the
next start or publish once the quiet time had passed, but still timed by `CompileDone.SettleQuietMs`, made it worse (6 of 16): it is the times, not the timer.

**The fix** (`Relay.twin`, `RelayEvents.twin`; `CompileDone` unchanged): **the relay's rules time a message by its batch's arrival, never by when the event model reads
it.** Relay stamps each compiler batch (`Clock`/`Proc.NowTicks()`) as its `--wire` line is written and gives it to the model for each message
(`RelayEventTicks()`; a page message: when it is read). RelayEvents keeps the settle's quiet time itself (`trQuietFrom`: the arrival of the message that made the round
done, or of its latest late publish; `QuietMs`); the settle timer starts with what is left of `SETTLE_MS`, and a start or a publish arriving once the quiet time has
passed settles the round first (`SettleIfQuiet`). A probe logs "the event model entered again" / "compiler bytes forwarded inside the event model" if a runner post ever
pumps messages into the relay while the model reads a batch: none in 40 stress runs. **Results:** 0 of 16, 0 of 24 failures. `s10/burst-stress.sh` finds a timing race the
check set meets once in a few runs.

## 26. `tb.page` and `tb.ide`

The owner's word (2026-10-20): conveniences in `tb`, **nothing removed, layered namespaces and no top-level aliases**, the rarer helpers when a script needs them.
JavaScript only (no host op): `experiments/webview-ide/s5/tb-std.js`, a function body over `tb`, which `splice-bootstrap.py` puts into the bootstrap at `// @TB-STD@`
(wrapped `((tb) => { ... })(tb);`, so it runs before the script); `s5/node-tb.mjs` runs the same file over its own `tb`, so a script runs unchanged against the shipped
IDE. **Edit `tb-std.js`, then re-splice.**
- **`tb.page`**: `setViewport({width, height, scale})`, `rect(sel)`, `waitForSelector(sel)`, `snap(rect)` (out to device pixels, inside the viewport), `mouseMove`,
  `parkMouse()`, `click(x, y | sel, {button, count, ctrl, shift, alt, meta})` (flat options), `key(name, {ctrl, shift, alt, meta})`, `type(text)`, `frames(n)`,
  `addStyle(css, {id})`, `quiet()`, `text()` (the page's visible text, shadow roots and shown text boxes included), `captureScreenshot(path?, {clip | selector, snap,
  format, stable})`.
- **`tb.ide`**: `command(id)`, `theme()`/`theme('dark' | 'light')`, `menu(name[, item])`, `menuItems({sub})`, `closeMenus()`, `dialogs()` (`{title, text, x, y, width,
  height}`), `waitDialog(title)`, `closeDialog(caption)`, `resetUi()`, `target()`, `setTarget(name)`, `projectName()`, `settled({since, timeout})` (rejects in Safe
  Mode), `problems()`, `closeProject()`, `openProject(path)` (`answerDialog` and File > Open Project; `{settled}` or `{safeMode}`), `editorTabs()`,
  `closeTabs({keep, discard})`, `openFile(file, {line, column})`, `revealed()`.
- CONTRACT 2.8 names `tb`'s members: `tb.page` is contract as the primitives are; `tb.ide` is contract in its names, its behaviour following the IDE build it runs
  against. shoot-lib's generic helpers are one-line wrappers over them.

## 27. shoot_docs's setups on the runner, first batch

The owner's word (2026-10-20): the survey's tier 1, one setup per commit, each on `tb.page`/`tb.ide`, byte-identical to the shipped IDE's pictures, stopping at the
first setup that needs shoot_docs's annotation or compositing. **Superseded:** shoot_docs itself now runs on tblaunch (RESUME.md, "shoot_docs on tblaunch", annotated
pictures included), so no further setup needs a port; the scripts below stay as the runner's checks (`s5/checks.sh`, `wv-job.mjs`).

| Setup | Script | Stage (`stage-sample.mjs --setup`) | Pictures | Against the docs files |
|---|---|---|---|---|
| code | code.js | `code` (sample + test/shots/code) | 6 | 0 equal (text 1 level; the toolbar's icons up to 41: redrawn since BETA 1005) |
| sample9 | sample9.js | `sample9` (the install's Sample 9, exported) | 2 | 0 (1 level) |
| project | project.js | `helpdemo` (test/addin/helpdemo) | 9 | 2 equal |
| splash | splash.js | `helpdemo` | 2 | 0 (up to 11) |
| settings-symbols | settings-symbols.js | `settings-symbols` | 2 | 0 (up to 34) |
| settings-fusion | settings-fusion.js | `settings-fusion` | 2 | 2 equal |

All identical to the shipped IDE's on both exes except the raster wobble below. Notes: `nameUserAsUser` scrubs the folder after `\Users\`; the services tooltip is taken in
the dark pass only (`once`; shoot_docs keeps no light file of it); stage-sample also knows `code`, `sample<n>` (Lane.exportSample), `helpdemo`, `settings-<variant>`.

**The raster wobble** (`s6/dialog-settle.js`): About (scaled to fit, `transform: scale(0.982)`) and IDE Options (both on a 40 px box-shadow) change by 1-3 levels while
still, in the shipped IDE as under tblaunch: IDE Options is one picture at 180 ms after its blur, another from 340 ms to 2.2 s, a third by 4.2 s, the same in two runs;
About flips now and then. Nothing in the page changes (no DOM or shadow DOM mutation, no image load, no 2D canvas draw) and a fresh render
(`captureBeyondViewport`) moves the same way: it is below the page, as section 24's shadow pixel, only larger. Two runs of the shipped IDE differ from each other so.
`checks.sh`'s comparisons say how many differing pictures are within 3 levels; such a difference is counted, not a failure of the host (`known-diffs.json` lists the
known ones for `wv-job.mjs`'s `same` step). **Open:** a deterministic picture of these two would need the compositor's settling, not the page's.

**What shows behind a dialog's edge:** a dialog at a fractional position puts a 1-pixel sliver of the page behind it into the clip (snapOut rounds out): LibrarySymbols'
top row and the splash's bottom-left corner pixels (4 of them, by up to 28) change between runs with what the page behind shows. Seen only in the full set, never alone;
also shoot_docs's.

**The settings dialog under load:** in the full set a LibrarySymbols picture was taken before the compiler had answered (OLE Automation's symbol "...", the Forms package
still "WinNativeForms Package"): 500 ms of quiet is not enough, in shoot_docs too. **`settingsShot` takes `ready`; `referencesAnswered` waits until no
`.referencesListColSymbolInner` reads "..."** (the page writes that until its `librarySymbolRequest` is answered).

## 28. shoot_docs's setups on the runner, second batch

The owner's word (2026-10-20): annotation skipped; projects-start, projects-refs, community, codelens, one setup per commit; nothing was added to tb-std.js or shoot-lib.js.

| Setup | Script | Stage | Pictures | Against the docs files |
|---|---|---|---|---|
| projects-start | projects-start.js | none | 2 (Failed_To_Load) | 0 (2 levels: BETA 1005's) |
| projects-refs | projects-refs.js | `projects-refs` | 2 (References_Detail) | 0 (up to 34: redrawn since BETA 1005) |
| community | community.js | `helpdemo` | 4 (Licence_CommunityEdition, Services_Limited) | 4 when the status bar is 25 px |
| codelens | codelens.js | `codelens` | 4 | 0 (text 1 level) |

stage-sample gained `projects`, `projects-refs` (the template icon as AppIcon.ico, `project.exportPath` a tool folder, Microsoft Scripting Runtime's symbol SR and a missing
Charts Library) and `codelens`. projects-refs waits for Project Settings to open by itself and cancels it; community's restart is a real click on `#restartIcon` retried until
`g_CurrentCompilerProcessId` changes (one tblaunch64 run saw no restart in 60 s: the click came to nothing), and its Services_Limited holds the page's `fs.connect` as
shoot_docs does.

**Two flakes, both below the host** (the shipped IDE has them too):
- **The status bar is 24 or 25 px high, random per run and sticky for it** (six IDEs started at once gave 25, one alone 24; a viewport change does not undo it); the community
  badge pictures are 300x48 or 300x50, the docs files 50. The owner's word: **community.js forces the badges to 25 px and logs their own height** (seven tblaunch and three
  shipped-IDE probe runs, `s5/statusbar-probe.js`, all gave 25, so the 24 px case comes after community's restart).
- projects-refs: once the library list was taken with "..." in the symbol column though `referencesAnswered` was true; a stronger wait (no row reads "...") never became true,
  even in the shipped IDE, so it was not kept.
