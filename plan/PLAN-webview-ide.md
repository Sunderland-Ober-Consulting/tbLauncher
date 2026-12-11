# Plan: tblaunch hosts the IDE pane (preliminary study)

A study, written 2026-10-18 on BETA 1010, branch `webview-ide`. **Option A is now built, as `tbide`
(`src/ide`); section 11 has its state.** Nothing in tblaunch itself is changed.
It extends [PLAN-launcher.md](../PLAN-launcher.md) Phase 4 ("the IDE": `Host`) and Phase 5 ("the
relay"), which were planned 2026-10-04 and never started. The host contract is already compiled
in [facts-host.md](facts-host.md) (60 members, tiers a-d, section 6; open questions, section 7),
and this study does not restate it. Sources: REPORT.md, PROTOCOL-*.md, plan/facts-*.md, the tblaunch
sources and CONTRACT.md, the install's `ide\main.js` (BETA 1010), and the docs repo's WebView2 reference,
WIP.Broker.md, WIP.Harness.md, WIP.Screenshots.md and `scripts/lib/tb-ide.mjs`. Two small probes ran on a
private desktop (section 4).

## 0. Answer in brief

- **It is feasible, and it is the shipped design.** The shipped shell, `bin\twinBASIC_ide_win32.dll`,
  is itself a twinBASIC program built on this same WebView2 package. Its strings include `MainForm`,
  `WebView2`, `WebView2EnvironmentOptions` and the package's loader (`EBWebView\x86\EmbeddedBrowserWebView.dll`).
  A tB host made from the package is therefore the same kind of host as the original.
- **The probes say the basics work** (section 4):
  - A tB WebView2 form, built by tblaunch, runs on a tbbroker desktop. `Ready` came about
    0.22 s after the process started, with a fresh profile, and the whole run lasted 2.9 s.
  - An in-process `Page.captureScreenshot` costs about 60 ms at 1x (1500x1050), 140-190 ms at 2x
    (2560x1760) and 36 ms for a 400x300 clip.
  - Captures of a minimized or hidden window still come out freshly rendered.
  - `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` reaches a user program's WebView2 too, so the docs tools'
    external CDP keeps working.
- **Recommendation: option A, then B.** First tblaunch hosts the page with its own `hostAppObject`,
  serves the page through the shipped page server, and starts the compilers itself; the page talks
  to the compilers directly. Then comes the relay, Phase 5. Serving the page in-process (C) is a later
  optimisation. Hooking the shipped shell (E) is useful only as a cheap relay or oracle, not as the
  product. Driving a plain Chrome (D) is last. Section 5 has the ranking.
- **For screenshots** the gain is in control rather than in the capture call. The host owns the
  registry state, the focus, the window and its DPI, and the compiler start. The capture runs in
  process with no settle loop needed for host-side waits. One host can be reused across projects by
  restarting only the compiler and the page. The page-side choreography stays as slow as it is now
  (section 7).

## 1. How the real launcher opens the IDE pane today

Notes: [CONF] means seen in a capture. [DOC] means a static read. Details and citations are in the
group's notes `webview-ide-A-real-launcher.md` and in facts-protocol.md and facts-host.md.

- **Process tree** [CONF, REPORT.md, facts-protocol.md]:
  - `twinBASIC.exe` (a 17 KB stub) loads `bin\twinBASIC_ide_win32.dll` (the shell, a tB program) in
    process and calls `TWINBASIC_INIT`.
  - The shell starts three kinds of children, each with `CreatePipe` + `CreateProcessW`, handles
    inherited and the environment inherited:
    1. `bin\twinBASIC_win32.exe --ide=<shell pid>`, the page server (plain keep-alive HTTP over
       `ide\`, 26 files, with `{PASSKEY}` in `main.htm`'s `<base href>`).
    2. `twinBASIC_win32_LAA.exe settings "<pkg>.twinpack"`, once per user package, one after another.
    3. `twinBASIC_win32_<variant>.exe --compiler=<HWND>`. On a default project it starts twice: first
       `noDEP_LAA`, answered with -5, then the right variant.
  - The compiler starts `twinBASIC_nativedbg_win32.exe`, and on the first LLVM build the cache server.
  - The WebView2 runtime adds about 7 `msedgewebview2.exe` processes.
  - The shell also loads `bin\twinBASIC_win32.dll` into its own process, at 94 ms. Why is unknown;
    `inProcessConnect` is the TBA mode.
- **WebView2 host**: in process in the shell, through the tB package's loader. It honours
  `WEBVIEW2_USER_DATA_FOLDER`, `..._BROWSER_EXECUTABLE_FOLDER` and `..._RELEASE_CHANNEL_PREFERENCE`. The
  runtime itself reads `..._ADDITIONAL_BROWSER_ARGUMENTS`.
  - The profile is `%LOCALAPPDATA%\twinBASIC\v0\EBWebView` (`twinBASIC_Admin` when elevated). The web
    panel's second WebView2 uses `twinBASIC_WebPanel\v0` (both are on disk here).
  - The window class is `ThunderForm`.
  - The user agent is the fixed string `twinBASIC`.
- **URL, port and passkey**:
  - The shell navigates to `http://localhost:<port>/<{GUID}>/main.htm`. That is not a virtual host,
    has no query string, and injects no script.
  - Every child binds `127.0.0.1:0` and writes a 4-byte LE port and a 38-byte braced GUID to its
    stdout; the shell reads those 42 bytes. Nothing goes on a command line or in the environment.
  - The page learns the compiler's endpoint from `hostAppObject.CreateCompilerInstance(isMain, arch,
    noCompile, dep, laa)`, which returns the root port, and then `GetCompilerPassKey("ignore")`
    (main.js, BETA 1010; checked here).
- **What the page talks to**:
  - It opens WebSockets **directly to the compiler**: `ws://localhost:<root>/<key>/root`, then `/fs`,
    `/language` and `/debugger` on the ports the Initialize reply lists. The reply also lists the
    formImage and liveBackup ports.
  - The shell relays nothing; no twinBASIC process ever calls `connect()`.
  - The shell is involved only through the one host object (60 members, async proxy, non-deferred),
    ten string messages sent to the page (`WINDOW-*`, `ACTIVATE`, `URL-CHANGE:`, `SCREENSHOT:`, ...),
    and the page globals `inProcessConnect` and `TestLatencyResult`.
- **Licence**:
  - The page reads `LicenceKey` through `GetIDESetting` and sends it in PreInitialize.
  - The compiler answers with root push 250 `KeyValidationResult` ("the licence answer") about 1 s
    after StartCompiler. The page waits for it (`licenceIsSet`) before a build.
  - The compiler also reads `LicenceKey` from the registry itself.
- **State and writes**:
  - All of the page's state goes through the host, into `HKCU\Software\VB and VBA Program
    Settings\twinBASIC_IDE\{IDESettings,ProjectState,RecentlyOpened,Window}`.
  - The host also creates the `%APPDATA%\twinBASIC\...` folders and re-points the `.twinproj`
    association.
  - The docs repo's `IDE_FLAGS` (`--no-update-recent-files --no-save-ide-settings`) stop only the
    settings writes and the recents. `ProjectState` (every 5 s), `Window`, `RemoveRecentsList` and the
    association are still written, and `scripts/lib/tb-registry.mjs` puts them back.
- **Focus**: the page calls `ForceFocus` from `window.onload`. Only a private desktop stops the IDE from
  taking the foreground. Native dialogs on such a desktop are invisible, which is why the Save dialog
  can hang a build.
- **CDP**: the shipped IDE opens no debugging port of its own. The harness passes
  `--remote-debugging-port=0 --remote-allow-origins=*` through the environment variable and reads
  `EBWebView\DevToolsActivePort`. The shell itself calls CDP only for the web panel's
  `Page.captureScreenshot` and for `OpenDevTools`.

## 2. What tblaunch does today, and what an IDE pane needs from it

Details are in the group's notes `webview-ide-B-tblaunch.md`.

- **Today** tblaunch is a console exe that plays the page itself. It starts the compiler (`--compiler=0`,
  suspended, in a kill-on-close job, stdout on a pipe), reads the 42 bytes, and is a WebSocket
  **client** on root, fs, language and debugger. It sends the page's subset: 22, 0, 1/2, 3, 4, 24, 40, 9,
  `threads` and `doBuild`.
- **It has no server**: no TCP listener, no HTTP, no window apart from a message-only one, no forms,
  and no WebView2 or VB package reference.
- **Its runtime fits a GUI.** It is single-threaded and event-driven: `WSAAsyncSelect` posts to a hidden
  window, `SetTimer` callbacks run with hwnd 0, and `WebSocket.Run` is a `GetMessage` loop. A form's
  message loop can carry the same work, but two loops must not nest (open question 2).
- **Reusable for a host**, about 4-5k of its 15.3k lines: `Proc` (stub choice, job, handshake), `Install`,
  `CompilerVersion`, `Json`, `Base64`, `Codec`, the `WebSocket` framing and event loop, `Trace`, `Fmt`,
  `Opts`, `Harness`, `Container` and `Pack` (for `ReadProjectSettings` and the package list), and the
  Broker.
- **`Session` is not reusable as a relay.** It is the client, and one global-state module. Pieces of it
  can become a decoded-traffic watcher in B: the licence and 243 answers, R1/R2 and the build-line
  parsing.
- **Missing for option A**:
  - a window with the WebView2;
  - `hostAppObject`, with tiers a and b first (32 members, facts-host.md section 6);
  - a compiler lifecycle (variant choice, restart on -4/-5/-6, `taskkill` through `Shell`, Safe Mode's
    `noCompile`);
  - a long-lived drain of each child's stdout;
  - starting the page server.
- **Missing in addition for option B**:
  - `bind`, `listen`, `accept` and `FD_ACCEPT`;
  - a server-side upgrade, with the framing roles reversed (today it rejects masked frames and always
    masks its own);
  - six listening ports per compiler (root plus the five in the Initialize reply);
  - the port rewrite in the Initialize reply;
  - per-message logging through `Codec`.

## 3. What the twinBASIC WebView2 package offers

Details and citations are in the group's notes `webview-ide-C-webview2-docs.md`. The package source
(BETA 1010, MIT, `WebView2.twin` 1452 lines) was exported with the docs repo's `scripts/impexp.mjs` into
a scratch folder.

- **Creation**:
  - `WebView2` is a form control (`Inherits VB.BaseControlFocusableNoFont`). The events are `Create`
    (the last chance to set `EnvironmentOptions`), then `Ready`, or `Error`.
  - The environment and controller come from the runtime global `CreateCoreWebView2Environment`, which
    is not defined in the package source.
  - A controller failure is retried with `nextInstance\` appended to the profile folder, up to 10 times.
- **Navigation**: `Navigate`, `NavigateCustom`, `NavigateToString`, `Reload`, `BrowserProcessId`.
  `SetVirtualHostNameToFolderMapping` serves `https://<host>/...` URLs.
- **Host objects**: `AddObject name, obj [, UseDeferredInvoke]`.
  - Non-deferred calls return values, but must not re-enter the control: that deadlocks, as the
    Re-entrancy tutorial says.
  - `AddScriptToExecuteOnDocumentCreated`, `PostWebMessage` / `PostWebMessageJSON`, `JsMessage`,
    `ExecuteScript` (no result), `JsRun` / `JsProp` / `JsRunAsync`.
- **Interception**: `AddWebResourceRequestedFilter` and the `WebResourceRequested(Request, Response)`
  event. Setting any Response property answers the request in memory, whole bodies only. Setting none
  lets the request through to the network.
- **CDP**: `CallDevToolsProtocolMethod name, json [, id]`, answered by the `DevToolsProtocolResponse(id,
  json)` event.
- **Gaps** (each is a stub, a `NotYetSupported` placeholder or a private interface):
  - no CDP event subscription (`GetDevToolsProtocolEventReceiver` is a stub);
  - no `CapturePreview`;
  - no `WindowCloseRequested`;
  - no `BrowserProcessExited`;
  - no CookieManager;
  - no composition controller.

  The package is MIT, so tblaunch can carry a modified copy of its source to get these; that is open
  question 4. PLAN-launcher already names this, as risk 5.
- **EnvironmentOptions**: `AdditionalBrowserArguments`, `UserDataFolder` (default `<exe>.WebView2`),
  `BrowserExecutableFolder`, `Language`, `TargetCompatibleBrowserVersion` (86.0.616.0),
  `ExclusiveUserDataFolderAccess`, `EnableTrackingPrevention`.
- **Private desktop**:
  - Proven for the shipped IDE: 13 processes in a job on `tbpool-N` (WIP.Harness.md).
  - Proven for a tB WebView2 program of our own by probe 1.
  - tbbroker leases the slot.
  - The docs repo's `launchOnDesktop` (`scripts/lib/tb-ide.mjs`) starts a program there in a kill-on-close
    job.

## 4. Probes (experiments/webview-ide/)

`probe1/` is a tree of one form, `ProbeForm`, with a docked `WebView2` and the WebView2 and
WinNativeForms package references, taken from the shipped "Sample 1a. WebView2 Examples".
- It sets `UserDataFolder` from `%WVPROBE_UDF%` and navigates to a generated page (a 60x16 table of
  synthetic text).
- It then calls `Page.captureScreenshot` 8 times at 1x, sets
  `Emulation.setDeviceMetricsOverride` to 1280x880 at 2x, and captures 5 times.
- Then it captures a clip, then a capture with the shell's own flags (`fromSurface`,
  `optimizeForSpeed`), then captures minimized, hidden and shown again.
- It logs to `wvprobe.log` and closes itself.
- Each step runs from a thread timer, outside any WebView2 callback, under a 3 s watchdog.

`probe2/` is the same, plus a `Runtime.evaluate` that changes the heading while the window is minimized
and again while it is hidden. That shows whether those captures are fresh or a stale frame.

Both were built with `tblaunch build` (exit 0, 2.1 s). That was the main checkout's old tblaunch, not the installed one, and it makes no difference to a build of a form (section 10). Both were run by
`run-probe{1,2}.mjs` through tbbroker (`tbpool-1` and `tbpool-2`) in a kill-on-close job, with a 15 s
cap. No process was left behind. The logs are `r1-`, `r2-` and `r3-wvprobe.log`; the profiles and PNGs
are under the git-ignored `out/`.

| Measured | r1 | r2 | r3 (`--no-env`) |
|---|---|---|---|
| runner start to the probe's first line | 352 ms | 347 ms | 321 ms |
| first line to `WebView.Ready` (fresh profile) | 227 ms | about 220 ms | 215 ms |
| `NavigateToString` to `NavigationComplete` | 75 ms | about 75 ms | about 75 ms |
| capture 1x, 1500x1050 (first; then steady) | 110; 59-73 ms | 63 ms steady | 95; similar |
| capture 2x, 2560x1760 | 140-187 ms | similar | 189 ms first |
| capture of a 400x300 clip at 2x | 36 ms | 40 ms | |
| capture with the shell's flags | 125 ms | 104 ms | |
| captures minimized, hidden, shown again | all real content | **fresh** (the minimized and hidden headings appear) | |
| `EBWebView\DevToolsActivePort` | written | written | **absent** |
| process life | 3.0 s | 2.9 s | 2.9 s |

What the probes show:
1. A tB WebView2 program works on a private desktop with no window on the user's desktop.
2. In-process capture is cheap and needs no window in the foreground, nor even a visible window.
3. The environment variable alone opens the DevTools port of a user program's WebView2. This settles
   one of the C notes' unknowns.
4. Consecutive captures of a still page were the same length every time (295,315 and 745,883
   characters), so in-process capture looks byte-stable for a static page. Today's capture loop retries
   up to 6 times because CDP captures were not byte-stable; that was not tested on the IDE page here.

Not tested:
- a console-subsystem exe hosting a form (the probe is a Standard EXE);
- a form created and never shown;
- the real IDE page;
- the user's desktop (forbidden).

## 5. Design options, ranked

Sizes are in PLAN-launcher's terms (S, M, L) with rough line counts of new tB.

**A. Host with pass-through (recommended first). L, about 2-3k lines.**
- tblaunch opens a form with the WebView2 and `AddObject "hostAppObject"` (non-deferred) before
  navigating, with the user agent `twinBASIC`.
- It starts the shipped page server (`--ide=<own pid>`), reads its 42 bytes, and navigates to
  `http://localhost:<port>/<key>/main.htm`.
- `CreateCompilerInstance` reuses `Proc`: the stub choice, the job and the handshake. The host can start
  the variant the project needs straight away, which removes the second compiler.
- The page then connects to the compiler itself.
- Members come in tiers a, b, c, d (facts-host.md). An unknown or unsupported member logs and returns a
  neutral value, never throws.
- Members that touch the control (`ForceFocus`, `OpenDevTools`, window changes, the web panel) post to
  the message loop.
- Gains:
  - The host owns every registry and disk write, so the docs tools' tidy-up becomes an option of the
    launcher (`--settings <app>`, already in PLAN-launcher).
  - Focus theft ends: `ForceFocus` touches only the host's own window.
  - The serial `settings` runs go: `Container` reads the settings.
  - Every child is in the job.
- Limit: tblaunch does not see the traffic. It sees the compilers' lifecycle and stdout, and can see the
  page through in-process CDP calls (but not CDP events, section 3).

**B. A plus the relay (Phase 5). M on top of A, about 1.2-1.8k lines.**
- `CreateCompilerInstance` returns the relay's root port and key.
- The relay accepts the page's connections, connects to the real compiler, passes frames through
  unchanged, and rewrites the five ports in the Initialize reply to its own listeners.
- It logs every message, timed, in headless mode's record format (Codec).
- It can inject requests later, through Phase 6's control channel.
- This makes tblaunch the intermediary between page and compiler, which the task asks for. It replaces
  CDP's Network domain for watching compiles (the docs repo's `tb-wire.mjs`).
- Risks:
  - fragmented frames: package uploads are large, fragmented base64;
  - the binary formImage and liveBackup channels, never decoded;
  - latency on the message loop;
  - Origin and cookie checks by the compiler (unknown, facts-host.md 7.4).

**C. Serve the page in process. S-M, about 300-500 lines, after A.**
- `WebResourceRequested` would answer `http://localhost:<fake>/<key>/*` from `ide\`, rewriting
  `{PASSKEY}`. Virtual-host mapping changes the origin to `https`, with unknown mixed-content and
  Private Network Access rules for `ws://localhost` (facts-host.md 7.1).
- It saves one process (about 150 ms to its handshake) and nothing else of note.
- The bodies are whole and in memory (main.js is 1.26 MB, plus Monaco), through deferred events, so
  page loads may even get slower.
- Do it only if a measurement says the page server matters.

**E. Host the shipped shell and hook it (a cheap relay or oracle, not the product). S-M.**
- tblaunch would replace `twinBASIC.exe`: load the shell DLL in process, set the WebView2 variables, and
  hook `CreateProcessW` and the stdout pipe the way tbprobe does (REPORT.md "Feasibility"; Phase 1 proved
  tB hooks faithful).
- To relay, it would rewrite the 42 handshake bytes to the relay's port and key.
- Fidelity is 100% with no host work. But it is not "tblaunch hosts the pane", it gets no in-process
  CDP, and the hooks into a late-bound Declare table are fragile across betas.
- Worth keeping as **A's oracle**: the same scenario under E and under A should give the same relay log.

**D. No WebView2: a plain Chrome with a JS `hostAppObject` shim over a WebSocket to tblaunch. M-L.**
- It gives true headless running and full CDP events.
- Costs:
  - The page's WebView2 path needs `chrome.webview.hostObjects`, so it would be faked. The page's dead
    CEF path (`cefGetHostAppObject`) is an alternative to emulate.
  - Rendering, fonts and the web panel differ from the shipped host, so the docs pictures would no
    longer show the IDE as shipped.
- Last.

**Ranking**: A, then B, for the goal "the IDE through the launcher, working normally, with tblaunch as
the intermediary". E only as an oracle. C only after measuring. D not.

## 6. Risks

- **Licence (the licence answer)**:
  - The key is read, never written. The host's `GetIDESetting("LicenceKey")` reads `twinBASIC_IDE`, even
    under `--settings <app>`.
  - A `SaveIDESetting("LicenceKey", ...)` from the page is passed through only in the shared default
    state. PLAN-launcher's rule stays: tblaunch never writes that key itself.
  - Push 250 goes to the page untouched: directly in A, verbatim through the relay in B.
  - Whether Wayne's blessing of the releases covers a host of the IDE page is a question for the user
    (open question 5).
- **IDE state and the registry**:
  - Under A the host is the writer. With `--settings <app>` none of the shared keys are touched, and
    the leftovers `tb-registry.mjs` undoes today (`ProjectState`, `Window`, `RemoveRecentsList`, the
    association) become the host's choice.
  - The compiler still reads `LicenceKey` itself, and uses `%APPDATA%\twinBASIC` through StartCompiler
    (`--appdata`).
  - PLAN-launcher's decision 2 (IDE mode's default state is shared with the shipped IDE) still holds;
    the docs tools would pass `--settings`.
- **Host fidelity**:
  - **No member may throw.** In a session started with a project, one rejected call shows an alert and
    closes the IDE (facts-host.md 1.1).
  - A new beta can add members. A check verb that lists `hostAppObject.<name>` in the install's
    `main.js` against the implemented ones should run with every BETA. 55 distinct names are used in
    BETA 1010, of the 60 in facts-host.md.
- **Re-entrancy**: value-returning members run on the non-deferred object and must not touch the
  control; UI work posts to the loop. The same goes for host calls inside CDP replies (the probes
  stepped through thread timers).
- **Console subsystem and message loops**:
  - tblaunch is a console exe. Whether a tB form and WebView2 run in one is unknown (open question 2).
    If not, the pane is a second exe (`tbide.exe`) built from the same tree.
  - `WebSocket.Run`'s `GetMessage` loop must give way to the form's loop in IDE mode.
- **Native dialogs** (Open, Save As, Choose Folder): the host's own, invisible on a private desktop.
  Under A they are tblaunch's to answer or refuse when nobody can see them. PLAN-launcher already plans
  that for the Save dialog.
- **Second WebViews**: the web panel (9 members, no-ops are enough at tier b) and the tool windows
  (`toolWindow.htm`, dead in 995; recheck on 1010).
- **The page's outbound calls**: `twinbasic.com/notify` and `everythingaccess.com`. These are unchanged;
  C or a resource filter could block them in tests.
- **The protocol across betas**: A is safe, because the shipped page speaks the protocol. B depends only
  on the Initialize reply's port layout, which has been stable since BETA 995.

## 7. What screenshotting would gain, and what not

Today (WIP.Screenshots.md, `shoot_docs.mjs`):
- one IDE per setup, a cold start of 6-8 s;
- a CDP `Page.captureScreenshot` from Node over the DevTools port;
- a fixed 1 s rest plus up to 6 more captures spaced 150-1500 ms until two agree;
- about 17 minutes for about 370 pictures in both themes at `--jobs 6`.

Gains, in the order they would arrive:
1. **Drop-in first.** shoot_docs can attach to a tblaunch-hosted IDE exactly as it does now: the
   variable opens the port (probe r3). The first step changes nothing in shoot_docs except how the IDE
   is started.
2. **A shorter cold start.**
   - No second compiler: about 0.5 s.
   - No serial `settings` runs: 0.47-0.9 s with three user packages; the lanes may have fewer.
   - The WebView2 is ready in about 0.22 s on a fresh profile (probe). The rest is the page and the
     licence answer (about 1 s after StartCompiler), which stay.
3. **No registry tidy, no install copy for state, no focus problem.** The private desktop stays only for
   the native dialogs and for the pictures of running programs.
4. **In-process capture.**
   - 60 ms at 1x and about 145 ms at 2x 1280x880 on a simple page.
   - It works minimized or hidden.
   - The DPI and the window size are set by the host instead of by `Emulation` overrides; overrides still
     work, as the probe showed.
   - For a static page the capture looked byte-stable, which may let the "two agree" loop go: measure
     it on the IDE page.
   - Waits for "the page is still" would need page-side signals: a second host object, `tbShot`, added
     with `AddScriptToExecuteOnDocumentCreated`. The package gives no CDP events unless its copied source
     is extended.
5. **Reuse across projects.** Today a live IDE wedges on a second project, so every project costs a cold
   start. With tblaunch owning the compiler and the page, it could end the compiler and `Reload` the
   page in the same WebView2 environment, without restarting the process tree. Whether that avoids the
   wedge is unknown and must be measured.
6. **One process per lane, with the control channel (Phase 6).** tblaunch could take shot commands
   (open, set theme, capture, clip) over a pipe instead of shoot_docs driving raw CDP. That is far later,
   and shoot_docs is 12k lines of CDP choreography.

Not gained:
- The page-side work stays: real-mouse menus (about 500 ms hovers), theme switches, condition waits,
  fonts and layout settling.
- Pictures of running programs (`PrintWindow`, about 0.5 s each through a PowerShell start) are
  unchanged, unless tblaunch itself does the `PrintWindow` on its desktop.
- **Fidelity is a new risk**: the pictures would show the shipped page in tblaunch's host. Page captures
  exclude the window frame, so they are safe. Whole-window pictures, native dialogs and the web panel
  would show tblaunch's versions. Open question 3.
- The docs repo's rule stands: only a built `tblaunch.exe` may go there, with its provenance unstated
  (PLAN-launcher, Decisions 1).

## 8. Open questions

For the user:
1. Is A then B the direction, and is the pane a `tblaunch ide [<project>]` verb or a second exe?
2. Does a console-subsystem tB exe host a form and WebView2? (First step 1 answers it; if not, see 1.)
3. Fidelity: may docs pictures come from a tblaunch-hosted IDE? Page captures should match pixel for
   pixel. Window-frame pictures, native dialogs and the web panel would not.
4. May tblaunch carry a modified copy of the MIT WebView2 package source, for CDP events, `CapturePreview`
   and `WindowCloseRequested`?
5. Does Wayne's blessing of the tblaunch releases extend to tblaunch hosting the IDE page? This matters
   for releasing it, not for studying it.

Technical, to probe:
6. The facts-host.md section 7 list: the WebView2 settings the original applies, `CloseWindow`, the page
   server's cookie, frameless resize, the `GetCmdLine` format, and whether the host must drain the
   compiler's stdout.
7. Why the shell loads `twinBASIC_win32.dll` in process.
8. Does a page `Reload` with a fresh compiler avoid the second-project wedge?
9. Are in-process captures of the IDE page byte-stable, and at what cost at 2x?

## 9. First steps

1. **Probe 3, the host skeleton** (experiments/webview-ide/probe3, Standard EXE then console subsystem;
   private desktop only, 15 s cap):
   - a form with the WebView2;
   - a `hostAppObject` class whose 60 members take `Optional` arguments, log each call with its
     arguments, and return neutral values;
   - `GetIDESetting` read-only from a test app name, plus `LicenceKey` from `twinBASIC_IDE`; every
     `Save*` ignored;
   - the shipped page server started with the host's pid; navigation to its `main.htm` with the user
     agent `twinBASIC`;
   - in-process captures at fixed times.

   Done when the log shows the page's startup calls in order on BETA 1010, the captures show the start
   page, and the console-subsystem build answers open question 2.
2. **Compile through the pane**: `CreateCompilerInstance` and `GetCompilerPassKey` from `Proc`, `Shell`'s
   `taskkill` as `TerminateProcess` by pid, `GetPackagesList`, `GetPackageData` and the rest of tier a, and
   `GetCmdLine` with a project.

   Done when the page compiles HelloWorld and shows its diagnostics. The oracle is the shipped IDE on the
   same project: page captures compared pixel for pixel.
3. A CONTRACT.md section for IDE mode, drafted for the user's word: the verb, `--settings`, the exit and
   close rules. Then tier b complete, and the docs repo's IDE lane on a private install copy as Phase 4's
   "done when".
4. Phase 5, the relay, with E as its oracle.
5. Screenshots: shoot_docs attaches to the tblaunch-hosted IDE (a scratch copy, start-up only), and the
   cold start is measured against the shipped one. Then in-process capture through the control channel.

## 10. Notes for others (not acted on here)

- CONTRACT.md's section 2.x option tables still say compile 30, build 15 and run 60 s. The code's
  defaults are 10 s (`Harness.twin:51-75`) and section 5 agrees with the code. This is for the CONTRACT
  editor.
- **Withdrawn (2026-10-18).** Two earlier notes here came from the wrong tblaunch. The probes, and tbide
  until the frameless-frame commit, were built with the main checkout's `.claude/launcher-re/out/launcher/tblaunch.exe`,
  dated 10-14, which has no `--version` and predates contract 2. That build ignores `tBLaunch.json` and
  lists BETA 995, 997 and 1005 as checked. The installed build is
  `.claude/launcher-re-tbLaunch/out/launcher/tblaunch.exe` (contract 6, sha1 `e4f53eba`). It applies
  tbide's includes (`tblaunch pack src/ide` packs Install, Base64, Win32 and DllVersion), prints no such
  note on BETA 1010, and builds probe 1 and tbide (`node build.mjs ide --tblaunch <it>`). Nothing the
  probes found depended on tblaunch's own behaviour; they measure the WebView2 form it built. Use the
  installed build from now on, with `--liveness off` for a `[RunAfterBuild]` run until the R2 fix is
  installed (launcher-re 21).

## 11. Option A as built: tbide (2026-10-18)

The user chose option A (2026-10-18). It is built as `src/ide`, a twinBASIC project of its own named
`tbide`.
- It is a console exe, like tblaunch.
- It is built with `node build.mjs ide --tblaunch ../launcher-re-tbLaunch/out/launcher/tblaunch.exe` (the
  installed build, section 10), a target that builds only when named, into `out/ide/tbide.exe`.
- Through its `tBLaunch.json` it includes tblaunch's `Install` and `Base64` and the shared `Win32` and
  `DllVersion`, unchanged. So it edits nothing the tblaunch sessions are changing.
- Folding it into tblaunch as a verb comes later. Probe 1c showed that a console-subsystem exe can host a
  WebView2 form (`r4-wvprobe.log`).

The command line and exit codes are at the head of `src/ide/Sources/HostOpts.twin`:
`tbide [<project>] [--ide] [--settings <app>] [--no-save] [--udf] [--log] [--answer-dialogs]
[--exit-after <s>] [--shot <png>] [--size <w>x<h>]`.

| Module | Does |
|---|---|
| `HostForm` | The window and the WebView2. Adds `hostAppObject` (non-deferred) before navigating, with the user agent `twinBASIC` and the browser accelerator keys off (F5 is Run). Sends ACTIVATE/DEACTIVATE, WINDOW-MAXIMIZED/NORMAL and WINDOW-CLOSE; closing the window asks the page, which calls Exit. Allows clipboard read, refuses new windows and downloads, and logs the page's alerts under `--answer-dialogs`. With `--exit-after` and `--shot` it captures in process |
| `HostApp` | The 60 members. Each takes six Optional Variants and never fails. Each logs its call and its answer, except the licence key and the publisher entry. Anything that touches the control goes on the message loop (`HostFiles.Later`) |
| `HostState` | The install, the page server (`bin\twinBASIC_win32.exe --ide=<pid>`) and the compilers. The variant comes from (arch, dep, laa) as the shell names it, with `--nocompile` and `--compiler=<the form's hwnd>`, behind the version gate. `Shell("taskkill /PID n /F")` ends that compiler's job, and only for a compiler tbide started; other commands are not run |
| `Children` | Proc.Launch's start with arguments: a job with KILL_ON_JOB_CLOSE, suspended until it is in the job, an overlapped named pipe. Reads the 42-byte handshake, or the whole output (the `settings` verb) |
| `IdeSettings` | The GetSetting store `twinBASIC_IDE`, shared by default (PLAN-launcher decision 2). `--settings <app>` reads that app first and then `twinBASIC_IDE`, and writes only to that app. `--no-save` writes nothing. `LicenceKey` is read from `twinBASIC_IDE` and never written |
| `HostFrame` | The frame. Without RealTitlebar, WM_NCCALCSIZE removes the caption, the top border and the one-pixel visible borders on the left and right, so the client size equals the shipped window's |
| `HostDialogs` | Open, Save As and the folder browser, with the shipped titles and filters. None is shown under `--answer-dialogs` |
| `HostFiles`, `HostOpts` | Lists, files, environment expansion, timers and Later; the command line and the log |

**Verified.** Each run was on a tbbroker desktop in a kill-on-close job, with a private APPDATA, TEMP and
profile and `--settings tbide-test --no-save` (`experiments/webview-ide/run-tbide.mjs`).

- **No project:** the page's whole startup chain ran through the host and showed the shipped start page
  (t1).
- **HelloWorld** followed the shipped sequence (t3, t6):
  - The page asked for `noDEP_LAA` and got -5 on LoadProject.
  - tbide ended that compiler on the page's `taskkill` and started `noDEP`. Each compiler took 121-158 ms
    to its handshake.
  - The page streamed the three packages, 4.7 MB of base64.
  - The project was open about 1.5 s after the start.
  - The page then showed "tB Services: OPERATIONAL" and "ULTIMATE EDITION", so the licence answer reached
    it untouched.
- **Closing:** a WM_CLOSE to the window made the host post WINDOW-CLOSE. The page called `Exit` 0.4 s later,
  and tbide exited 0 with its children (t5).
- **External CDP:** `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` opens the port, and a client attaches through the
  profile's `DevToolsActivePort` the way the docs tools do (t8).
- **Dialogs:** calling `hostAppObject.OpenProject` over CDP showed the real "Open Project..." dialog
  (`#32770`, closed by the desktop launcher's dialog closer) (t8).
- **Against the shipped IDE** (`compare-start.mjs`; HelloWorld from a copy under %TEMP%; the same window size,
  from the Window key; alternating rounds; the docs repo's registry tidy around the run; results in
  `c1-results.json` and `c4-results.json`):
  - From launch to `licenceIsSet`: shipped 2.73-3.29 s, tbide 2.71-2.82 s.
  - A CDP page capture took 63-80 ms in both.
  - **The page captures are pixel-identical:** 2103x1538, 0 pixels differ (c4, after the frame fix). Before
    the fix the client was 1 px narrower and the right half was shifted.
  - The registry tidy restored nothing (c2-c4), and tbide wrote no `tbide-test` key under `--no-save`.

**What this means for screenshots** (section 7): option A alone saves little start time, 0.2-0.5 s of about
3 s. That time goes to the page, the package upload and the compiler's licence answer, which arrives about
1 s after StartCompiler. The gains are fidelity and control:
- the pictures are the shipped IDE's, pixel for pixel;
- the host owns the state, the focus, the window size and the compiler;
- capture works in process.

Faster screenshots need the next steps: reusing one tbide across projects (open question 8), a compiler
started ahead of time, and readiness signals from the page instead of fixed rests.

**Not done yet:**
- the web panel's second WebView2 (its nine members are logged no-ops, enough at tier b);
- resizing a frameless window from its top edge (the WebView2 covers it);
- `Window` persistence is written but was not exercised outside `--size` runs;
- Safe Mode (`noCompile`) was not exercised;
- starting the variant the project needs straight away (the page's -5 restart costs about 0.15 s);
- the debugger and Run (F5) path, and `AllowCompilerProcessToSetForegroundWIndow`;
- add-ins;
- a contract page for tbide;
- use on the user's desktop. It was never run there in this work. The user can try
  `out\ide\tbide.exe <project>`; without `--settings` it shares the shipped IDE's state, as decided;
- the relay (option B).

## 12. The long-term goal: `tblaunch ide` as a stand-alone UI test machine (2026-10-18)

### 12.1 Decisions (the user, 2026-10-18)

1. **The verb is `tblaunch ide [<project>]`.** `--ide` stays what it is today: the install's
   `twinBASIC.exe`, for every verb. tbide moves into tblaunch once the refactor has landed, with a
   CONTRACT.md section. CONTRACT.md is launcher-re 21's to edit, and the split is agreed with it first.
2. **The script runner lives inside tblaunch.** Node is only a stand-in while it is built. The aim is that
   anyone, Wayne included, can use `tblaunch` as a UI test machine for the IDE with nothing installed but
   twinBASIC itself. The WebView2 runtime the IDE already needs counts as part of that.
3. **The WebView2 package is vendored**, from the MIT source an install ships. tblaunch carries a modified
   copy, to get CDP event receivers, `CapturePreview` and `WindowCloseRequested`, and any interface the
   control keeps private.

### 12.2 What it is for

- **Screenshot scripts for the docs**, run efficiently: the docs repo's `shoot_docs.mjs` today, about 370
  pictures in 17 minutes at `--jobs 6`.
- **Scripted tests of the IDE in general**: open, edit, compile, build, run, debug, dialogs, themes, add-ins.
- tblaunch stays the intermediary between the page and the compiler. It uses what it sees on the wire to
  know exactly when something has happened, instead of waiting a fixed time and polling the page.

### 12.3 Architecture

**One thread, one message loop.**
- tblaunch's sockets already run on window messages (`WSAAsyncSelect` to a hidden window) and its timers on
  thread timers. The form's message loop dispatches both, so IDE mode needs no loop of its own.
- In IDE mode nothing may wait by running a loop. `WebSocket.Run` and Session's "run until done" style
  would nest inside WebView2 callbacks and host calls, which deadlocks, and they would hold the thread the
  page and the script need. IDE-mode code is therefore event-driven: state machines and callbacks.
- Headless `compile`, `build` and `run` keep their present style.

**The relay** (option B, PLAN-launcher Phase 5) is the centre.
- `CreateCompilerInstance` returns the relay's port and key. The relay forwards every frame unchanged and
  rewrites only the five ports in the Initialize reply.
- A copy of the traffic is decoded (`Codec`) into a live model, in IDE terms:
  - the project loaded;
  - compile started and finished, by Session's rule;
  - diagnostics per file;
  - build lines and the build's outcome;
  - the licence answer;
  - the compiler's pid, restarts and Safe Mode;
  - debugger stops and console output.
- Large frames (package uploads, several MB of base64) are forwarded raw and decoded only for the channels
  something listens to. The relay moves to a thread of its own only if latency on the UI thread shows.

**Page-side signals.**
- A script added at document creation (`AddScriptToExecuteOnDocumentCreated`) watches the DOM and
  `requestAnimationFrame`. It reports "quiet for N frames" through a second host object.
- That replaces fixed rests and the capture-until-two-agree loop. It is to be measured on the IDE page;
  probe 1 suggests in-process captures of a still page are byte-stable.

**Driving the page.**
- Input goes through CDP `Input.dispatchMouseEvent`, `dispatchKeyEvent` and `insertText`, which work on a
  private desktop without the foreground.
- `Runtime.evaluate` is used where a script must read the page.
- Both run in process through the vendored package, with its events.

**Capture.**
- `Page.captureScreenshot` in process (60-190 ms in probe 1), with clips, device-scale overrides and
  transparent backgrounds for cut-outs, as shoot_docs takes them.
- `PrintWindow` with `PW_RENDERFULLCONTENT` for whole windows and for running programs, on tblaunch's own
  desktop.

**The runner.** It runs a test or shot script against one IDE session, or more: open and switch projects,
act, wait for named events, assert, capture, report. Results go to stdout and `--json`, as tblaunch's other
verbs report. The script language is open (12.5).

**The testing extras** come from owning the wire:
- assertions on what the compiler said, not only on what the page drew;
- fault injection: delay or drop frames, end the compiler at a chosen moment, to test the page's restart
  and Safe Mode paths;
- record and replay: run a script against recorded compiler replies with no compiler, for fast,
  deterministic UI tests and pictures.

### 12.4 What makes screenshot runs fast, in order of expected payoff

1. **One tblaunch across many shots and projects.** Today each project is a cold IDE of 6-8 s, because a
   live IDE wedges on a second project. Switching would mean ending the compiler, starting one from a pool
   and reloading the page in the same WebView2 environment. Whether that avoids the wedge is the first
   measurement (open question 8).
2. **Waits on events** (12.3) instead of fixed rests.
3. **A compiler started ahead of time** for the variant the project needs. That removes the -5 restart and
   the handshake from the critical path.
4. **Deterministic state**: a settings app per lane, a fixed size and DPI, no registry tidy, no focus theft. A
   settings app (or `--no-save`) is required, not optional, for any automated run (section 14).
5. **Captures in process**, possibly byte-stable.
6. **Lighter parallel lanes**: one tblaunch per broker desktop.

### 12.5 The script language: JavaScript (the user, 2026-10-18)

**Decided: A.** Scripts are JavaScript, run by tblaunch in a second, hidden WebView2. B and C may come later
or never, as need decides. The options as they were weighed follow; each had to need nothing but twinBASIC
and the WebView2 runtime.

- **A. JavaScript, run by tblaunch in a second, hidden WebView2** (chosen). The runner page gets a host
  object (`tb.open`, `tb.waitFor`, `tb.click`, `tb.capture`, ...).
  - For: a full language with async and await, which suits waiting on events.
  - For: the engine is already present; no interpreter to write or maintain.
  - For: the docs repo's existing JS choreography (selectors, CSS, CDP parameters) ports over almost
    unchanged.
- **B. twinBASIC test scripts, compiled by the install's own compiler** and run against tblaunch over a
  pipe, as `tblaunch run` runs probes.
  - For: the natural language for tB users and for Wayne.
  - Against: each script is a compile; it needs a client library in tB; the debugger and the IDE under
    test share one compiler install.
  - May come later, on the same command set as A.
- **C. A line-based command format** interpreted by tblaunch (open, click, wait, capture, assert).
  - For: simplest to read.
  - Against: a language would grow inside it, with variables, loops and conditions.
  - Useful only as a recording format.

The command set underneath (12.3) is the same for all three, so a later B or C is a second front end, not a
rewrite.

### 12.6 Stages

1. **`tblaunch ide`** (built, section 14; not merged): tbide moved in. Add the WebView2 and WinNativeForms references and check the stripped
   packs. Show the form from `Sub Main` and let the form's loop run. Fold `Children` into `Proc`. Build and
   check tblaunch64 too.
2. **The vendored package** (probe proven, section 13): the exported source modified for CDP events and `CapturePreview`. Prove it
   with a probe first.
3. **The event-driven core** for IDE mode: the socket and timer machinery usable from the form's loop, with
   no blocking waits (section 15: a shared raw TCP layer, `Sources/Tcp.twin`, used first by `Ide`).
4. **The relay and the event model**, with a log in headless mode's record format. Its oracle is tbide on
   the shipped page, so the same scenario gives the same decoded messages as a tbprobe capture.
5. **The runner and its command set**, with a few docs pictures as the first scripts. Each must be
   pixel-identical to shoot_docs's picture of the same state.
6. **Screenshot efficiency**: project switching in one session (measure the wedge first), the compiler
   pool, settle detection. Then move shoot_docs's IDE setups onto the runner, one setup at a time.
7. **The testing extras**: assertions on the wire, fault injection, record and replay.

## 13. Stage 2: the vendored WebView2 package, probe 3 (2026-10-18)

**Where it is.** `experiments/webview-ide/probe3/Packages/WebView2Package/`, exported unchanged from BETA
1010 (the commit "the WebView2 package of BETA 1010 (MIT), exported unchanged") and then modified. Stage 1 moves it under `src/launcher/Packages/`.
- **A new project id**, `{0861ADB7-0D42-4EDE-BC1E-2D4456673825}`. So a project that references it never
  resolves to the install's compiler package of the same name.
- **The class ids are unchanged**, so a `.tbform` that holds a `WebView2` needs no edit.
- **The reference** is `[IMPORTED] WebView2Package`, path `/Packages/WebView2Package`, as the docs repo's
  bug projects reference an embedded package. tblaunch's `Pack` already packs a `Packages` folder.
- **The changes**, about 90 lines and listed in its `CHANGELOG.md`:
  - The two placeholder slots in `ICoreWebView2` are filled: `CapturePreview` and
    `GetDevToolsProtocolEventReceiver`.
  - The stub `ICoreWebView2WindowCloseRequestedEventHandler` gets its `Invoke`.
  - There are four new interfaces, with their GUIDs checked against `WebView2.h` (SDK 1.0.2651.64).
  - There are two helper classes.
  - The control gains `SubscribeDevToolsProtocolEvent`, `UnsubscribeDevToolsProtocolEvent` and
    `CapturePreview`, and the events `DevToolsProtocolEvent`, `CapturePreviewCompleted` and
    `WindowCloseRequested`.
  - CDP events and capture results are raised at once, as the shipped `DevToolsProtocolResponse` is, so
    they keep their order with the replies. `WindowCloseRequested` follows `UseDeferredEvents`.

**Probe 3** (`probe3`, `run-probe3.mjs`):
- It built at the first attempt with the installed tblaunch, win32 and win64. That build is itself proof
  that the vendored copy was compiled, since the shipped package has none of the new events.
- It ran on a tbbroker desktop, three runs (`p3-run1`, `p3-run2`, and `p3-run3-win64`), all with the
  same results:
  - **CDP events.**
    - `Page.enable` and `Runtime.enable` replied.
    - After `NavigateToString`, `Runtime.consoleAPICalled` arrived 13 ms later, then
      `Page.loadEventFired` (22-25 ms).
    - An `ExecuteScript("console.log(...)")` gave its event in 0.7-1.5 ms.
    - A second subscription to the same name did nothing.
    - After `UnsubscribeDevToolsProtocolEvent`, no event came in 500 ms.
  - **`CapturePreview`.**
    - PNG at 1500x1050: 55-59 ms warm and 70-85 ms for the first. That is about what CDP
      `Page.captureScreenshot` costs (57-67 ms), without the base64 and the JSON.
    - JPEG: 34-36 ms.
    - **Five captures in a row were byte-identical to each other, to the CDP capture of the same page,
      and across runs and architectures.**
  - **`WindowCloseRequested`** fired 0.8-0.9 ms after `window.close()`.
- Each whole run lasted 1.9 s.

**What this settles for the later stages.**
- Stage 3 can wait on CDP events in process, with no polling and no external port.
- Stage 5 can capture with `CapturePreview` when it needs the visible page. It needs
  `Page.captureScreenshot` for clips and device-scale overrides.
- `WindowCloseRequested` gives the host a page-initiated close.

## 14. Stage 1: `tblaunch ide` (2026-10-18)

**The split, agreed with launcher-re 21.**
- `src/launcher/Sources/Ide/` and `src/launcher/Packages/WebView2Package/` are webview-ide's.
- The three edits in launcher-re 21's files are for its review before any merge:
  - the `ide` case and usage in `Launcher.twin`;
  - `Proc`;
  - the two references in `Settings`.
- CONTRACT.md stays launcher-re 21's. The draft section 2.8 and the Version 9 entry are in
  [CONTRACT-ide-draft.md](CONTRACT-ide-draft.md). `contractVersion` is still 8 in the code.
- **Reviewed by launcher-re 21 (2026-10-18): approved for merge after R7 lands and this branch is rebased.**
  - The `Proc` split was read and found right.
  - The +6 ms start-up was accepted: no lazy loading, no separate exe.
  - Contract 9 is to be edited in, built and installed by launcher-re 21, at the user's word.

**The IDE state rule (launcher-re 21's point (c)).**
- `tblaunch ide` reads and writes the shipped IDE's own state by default. That is by design, for a person using it.
- **Every automated use must pass `--no-save` or `--settings <app>`**, so that the user's IDE options are never
  written. That covers tests, the screenshot runner of stages 5 and 6, and any tool. It is the docs repo's IDE_FLAGS
  rule.
- `run-tbide.mjs` and `compare-start.mjs` pass `--settings tbide-test --no-save` on every run.
- The runner of stage 5 must do the same, or refuse to start without one of them.

**A launch on the user's desktop (2026-10-18), and the hardening.**
- launcher-re 21's contract-9 check ran `tblaunch ide --bogus-only-check` from a shell, expecting a refusal.
- `ide` handed unknown options on to the page, as `twinBASIC.exe` does, so the IDE opened on the user's desktop,
  with the default state. It was ended by pid, so `Quit` never saved the `Window` key.
- Since then:
  - only `--buildAndExit32` and `--buildAndExit64` go to the page;
  - any other argument starting with `-` is exit 2;
  - `IdeCmd.Start` checks the command line before `HostForm` is touched, so a refusal starts nothing;
  - when standard output is not a console (a tool) and neither --no-save nor --settings is given, `ide` is exit 2
    (HostOpts.StateGuard; launcher-re 21's suggestion);
  - `ide-refusals.mjs` checks eight cases, on private desktops all the same.
- Rule: `tblaunch ide` runs only on a private desktop when a tool or test starts it (CONTRACT draft 2.8).
- Nothing is installed.

**What moved.**
- tbide's modules went to `Sources/Ide/` unchanged, apart from these edits:
  - the option parser skips the verb;
  - "tbide" became "tblaunch ide";
  - the default profile is `%LOCALAPPDATA%\tblaunch\ide`;
  - two public globals were renamed (`IdeBinDir` and `IdeInstallDir`). `HostState.BinDir` and the function
    `Install.BinDir` were two globals of one name. tB reported that as TB5134 at a parameter named `BinDir` in
    `CacheServer`. A parameter or local that shadows a single global is fine: `HostOpts.PassOn` against the
    broker's `passOn` compiles.
- `IdeCmd.Start` shows `HostForm`.
- `Launcher.Main` returns without `ExitProcess` for `ide`, so the runtime's loop runs the form. `HostForm.Quit`
  ends the process.
- `src/ide` and the `ide` build target are gone. The vendored package moved out of probe 3, which now needs a copy
  of it to rebuild.

**`Proc`.**
- `Launch` is split into the compiler's own steps and a shared `StartProcess`:
  - the compiler's own steps are the version gate, `--stub` and the handshake;
  - `StartProcess` does the job, the completion port, the pipes and the suspended start.
- `StartChild`, `RunCapture` and `EndChild` serve tblaunch ide's children, with stderr on NUL. ChildErr is used,
  and `lastCmd` recorded, only for a compiler.
- Every message of a compiler start keeps its text: the child's name is passed in, "the compiler" for a compiler.
- `StartCompiler`'s signature and behaviour are unchanged. `src/ide/Sources/Children.twin` is deleted.

**Checked** with the new build in `experiments/webview-ide/out/s1-build2/launcher/`:
- **`tblaunch ide` with HelloWorld on a private desktop:**
  - win32: the -5 restart, OPERATIONAL and ULTIMATE EDITION, the shot, exit 0;
  - win64: the same, and a `WM_CLOSE` went through the page to `Exit` and exit 0.
- **Start-up (`echo` and `--version --json`, 30 each, alternating):** 6 ms more.
  - win32: 29 to 35 ms;
  - win64: 25 to 31 ms.
- **Modules:** a held `spawn` loads `advapi32.dll` and `comctl32.dll` besides the old build's, and no WebView2
  DLL. The exe stays console subsystem.
- **Size:**
  - `tblaunch.exe`: 1.53 to 2.48 MB;
  - `tblaunch64.exe`: 2.34 to 3.69 MB;
  - the stripped packs: 677 to 944 KB. They compile clean, with the installed pack's 5 warnings on win32 and 1
    more on win64 (TB0012 on `HostForm`'s `HKEY_CURRENT_USER`, the same as `PageInputs`').
- **The package's `LICENCE.md` is kept now.** At the user's word, `pack-stripped --drop-md` keeps licence files
  (`LICENCE.md`, `LICENSE.md`, any folder), and `--keep-md <pattern>` keeps other `.md` files. The pack then
  holds `Packages/WebView2Package/LICENCE.md`, and it is 945 KB.
- **Tests** (logs in `experiments/webview-ide/s1-tests/`):
  - `smoke` passed, on win32 and win64;
  - `compile-check` agreed 10/10. Its medians were no slower than r42a's: `tbStartToDone` 605 against 848 ms, and
    `tbWall` 1196 against 1564 ms;
  - `harness-defaults-check` was equal;
  - `--self-test` passed 20/20;
  - `json-same` against the installed contract 8 found 22 of 22 cases the same;
  - `3-run-check` plain win32 matched 1137/1137, with 0 findings.
- **Re-run after the rebase onto `33cf581`** (R7 and R8) **and the hardening.** The build was in `out/s1-build5/`;
  the logs are in `experiments/webview-ide/s1-tests-rebased/`.
  - `smoke` passed, on win32 and win64.
  - `compile-check` agreed 10/10 (`tbStartToDone` 505 ms, `tbWall` 1051 ms).
  - `harness-defaults-check` was equal, and `--self-test` passed 20/20.
  - `3-run-check` plain win32 matched 1137/1137, with 0 findings.
  - `ide-refusals` refused 8 of 8. `tblaunch ide` with HelloWorld gave the shot and exit 0.
  - `json-same` against the installed `32d450f3` found 21 of 22 the same. The one difference was `buildPush` in
    `run probe no-wrap json`, a race between push 236 and the run's end (`Session.BuildCheck`), in code both builds
    share. Alone, 5 of 5 runs were the same.
  - In the earlier re-run on the rebased tip, `FileSystemTools.md#17` failed once with "Permission denied" under
    %TEMP%, while launcher-re 21's checks ran at the same time. Alone, it was clean in 10 of 10 runs (installed and
    new builds, alternating).

## 15. Stage 3: the event-driven core, a proposal for launcher-re 21 (2026-10-18)

Its study: a read of `WebSocket`, `Session`, `Proc` and `Sources/Ide` for every wait and every message loop.

**launcher-re 21's answer (2026-10-18), which overrides the proposal below where they differ.**
- **`Tcp.twin` is a shared module from the start: `src/launcher/Sources/Tcp.twin`**, not a copy in `Ide/`. The
  user asked for duplication to be removed.
  - It is webview-ide's to write: non-blocking, with its own message-only window, and errors go to the caller.
  - `Ide` is its first user.
- **A later refactor step, so it is not lost: move `WebSocket.twin` onto `Tcp.twin`.** It is checked with the full
  set (json-same, ws-check, handshake-check, 3-run-check) and is not part of stage 3.
- **The compile-done rule is extracted, not copied.** That covers `TrkStarted`, `TrkPublished`, `TrkCheck`, the
  settle window and the build-line parsing (part of it is already in `ConsoleText.twin`).
  - It goes into a shared module that `Session` calls.
  - The refactor session owns it, after its `Pack` change lands. It is shown unchanged with json-same,
    compile-check, folder-check and 3-run-check plain win32.
  - Stage 4 calls it.
- **The checks for stage 3:** probe 4, plus smoke, compile-check, json-same against the installed build, and
  `--self-test`. `ide` runs only on a private desktop, with `--no-save`.

**What IDE mode needs from the core, found by the study.**
- The host never speaks the protocol; the page does, on its own sockets. So IDE mode does not use `Session` or
  `WebSocket`, and it needs neither to be event-driven.
- The sockets it does need are the relay's (stage 4): a listener and a pass-through, on the form's loop.
- Timers already work there. `HostFiles.After` and `Later` use thread timers (`SetTimer(0, ...)`) with
  callbacks, and the runtime's loop dispatches them.
- The waits left in IDE mode are bounded child waits, all in webview-ide's files through `Proc`:
  - the handshake in `CreateCompilerInstance`, up to `Harness.HandshakeMs`;
  - `RunCapture` in `ReadProjectSettings`, up to 10 s;
  - `EndChild`, up to 5 s.
- `WebSocket` is already event-driven under any loop that dispatches the thread's messages. Only `Run` loops.
  Making `Session` event-driven (`Begin` and `Advance` in place of `Wait`) would be the large edit, and nothing
  in IDE mode needs it. It stays as it is.

**The proposal: a raw relay, not a WebSocket relay.**
- It forwards **the bytes** both ways unchanged, the HTTP upgrade included:
  - the passkey is in the upgrade's path, and the relay hands the page the compiler's own key;
  - the compilers bind `127.0.0.1` only (facts-protocol), and so does the relay.
- It changes one thing: the five `i32` ports in the reply to root `RequestInitialize` (PROTOCOL-client 3.1).
  - The relay finds the reply this way: a client-to-server root frame with opcode 0 gives the request id, and
    the server-to-client frame that echoes it with code 0 is the reply.
  - The payload is 66 bytes and its length does not change, so the 20 bytes are patched in place, with no
    re-framing.
  - Server frames are not masked, so the patch needs no masking.
- A frame reader on each direction (it unmasks client frames) hands whole messages to `Codec` in stage 4.
- Why raw:
  - every frame of the page's and the compiler's is forwarded with its bytes unchanged;
  - there is no server-side upgrade, no reversal of the framing roles and no change to masking;
  - **no edit to `WebSocket.twin`**.
- The cost is that the socket plumbing is duplicated, about 250 lines: `WSAStartup` (reference-counted), a
  message-only window, `WSAAsyncSelect`, the send queue and its `WSAEWOULDBLOCK` path.

**Scripts that tell the compiler something (the user, 2026-10-18).** A script may send the compiler a request
that the page did not make, and the page then *reacts* to what the compiler says. So the relay is not a byte pump
with one patch. It is a **frame-aware pass-through** that can add and remove whole frames.
- **Insert, client to server.** An injected request goes into the page's connection at a frame boundary. The
  relay masks it with a key of its own. If the page is in the middle of a large frame (a package upload), the
  request waits until that frame ends.
- **Request ids of their own, so the page's traffic is not renumbered.**
  - On root and fs the id is a per-socket `i32` counter from 0 (PROTOCOL-client 2.1). Injected requests take ids
    from a range the page never reaches, for example from `0x7FFF0000`.
  - On language and debugger the same is done with JSON `id` and DAP `seq`.
  - To check: that the compiler only echoes the id, and does not need it in order.
- **Remove, server to client.** The reply to an injected request goes to the script, and the page never sees
  it. The page has no callback for that id.
  - A reply in a frame of its own is dropped whole.
  - A reply inside a JSON batch (`0xFFEAEAEA`) means rebuilding that server frame without it. That is easy,
    because server frames are not masked.
  - So server-to-client frames are held until they are whole, and client-to-server bytes stream through with
    their boundaries tracked.
- **What the page reacts to is pushes, not replies.** For example: fs pushes after a move, `compilationStarted`
  and diagnostics after a compile, `stopped` after a `pause`, and output.
  - A request whose effect the page learns only from its own reply leaves the page out of step. Text sent with
    `didChangeV2` is one example: Monaco would not hold the compiler's text.
  - So each injectable request needs an entry in a table: the pushes it causes, and what the page shows
    afterwards. The table is built from tbprobe captures, one request at a time.
- **The other route, to measure first:** the relay opens its own extra connection on a channel. That needs no
  ids and no frame surgery. But whether a compiler takes a second client on a channel, and which connection
  gets the pushes, is unknown.
- The same insert and remove serve the stage 7 extras: delaying or dropping a frame, and replaying recorded
  replies.
- Stage 3 is not changed by this. `Tcp.twin` carries bytes; the frames are stage 4's relay.

**The split for stage 3.**
- **New, webview-ide's:** `src/launcher/Sources/Ide/Tcp.twin`.
  - It provides listen on `127.0.0.1:0`, accept, connect, send and close, with events through delegates.
  - It has its own message-only window class (`TblaunchIdeTcpWindow`) and its own timer ids, created lazily on
    the UI thread.
  - It never loops and never blocks. A handler error goes to a handler the host sets (a log line and the
    connection closed), not to `Guard.Die`, which would end the IDE.
  - Only `IdeCmd` reaches it, so the headless verbs are unchanged by construction, and a plain run creates no
    second window.
- **launcher-re 21's files:** no edits in stage 3.
- **CONTRACT:** nothing until the relay is wired in (stage 4). Stage 3 is not merged alone; it lands with stage 4,
  with a version bump and a changelog line, and with a CONTRACT 2.8 line if the relay adds an option (a relay
  log).

**Tests for stage 3.**
- **Probe 4** (`experiments/webview-ide/probe4`): a form with a WebView2 and a copy of `Tcp.twin`, on a tbbroker
  desktop, all on the form's loop:
  - an echo server and a pass-through pair on `127.0.0.1`;
  - 1000 small messages and one 16 MB blob through the pair, compared byte for byte;
  - a thread timer at 50 ms during the flood, its delays measured (WM_TIMER comes only when the queue is
    empty);
  - `ExecuteScript` and CDP events from the WebView2 interleaved with the traffic, with no nested loop.
- **tblaunch:** the build with `Tcp.twin` (not yet used), and the usual regression set (smoke, compile-check,
  harness-defaults, `--self-test`, json-same, 3-run-check), to show that the headless path is unchanged.

**For stage 4, to agree now.**
1. **The compile-done rule.** The event model needs `Session`'s rule (`TrkStarted`, `TrkPublished`, `TrkCheck`,
   the settle window) and its build-line parsing.
   - Copying them into `Sources/Ide` would let the two drift apart.
   - The proposal is to extract them into a shared module that `Session` calls, as a refactor step owned by
     launcher-re 21 or the refactor session, checked by np0/json-same.
2. **The handshake wait.** The relay could also remove the one wait in a WebView2 callback.
   - `CreateCompilerInstance` would return the relay's port and a key of its own at once.
   - The relay would hold the page's upgrade until the compiler's handshake arrives, then rewrite the
     upgrade's path to the compiler's key.
   - This is to be measured before it is built.

## 16. Stage 3 built: `Sources/Tcp.twin` and probe 4 (2026-10-18)

**`Tcp.twin`** (`src/launcher/Sources/Tcp.twin`, about 600 lines). Nothing in tblaunch calls it yet.
- **What it offers:** `TcpListen` on `127.0.0.1` (port 0 gives a free one), `TcpConnect` to localhost or an IPv4
  literal, `TcpSend` with an offset, `TcpClose`, `TcpState`, `TcpQueued` and `TcpListenerOf`.
- **The events** are `OnAccept`, `OnOpen`, `OnData` and `OnClose`. An accepted connection takes its listener's
  `OnData` and `OnClose`.
- **Every public name starts with `Tcp`.** WebSocket already has `Connect` and `State`, and two module-level
  public names that are the same clash (TB5134).
- **It has its own message-only window**, `TblaunchTcpWindow`, with messages from `WM_APP` + 1024. Sockets use
  `WSAAsyncSelect`, and there is one `recv` per `FD_READ`, as in WebSocket.
- **`TcpSend` sends straight from the caller's buffer** while the queue is empty. The rest goes into the queue,
  which is compacted before it grows.
- **No handler runs inside a call to the module.**
  - `OnClose` is always posted (`WM_TCP_FINISH`) and runs from the loop, after `TcpClose` and after a `TcpSend`
    that failed.
  - Until then the Id is `TCP_CLOSED` and names nothing else.
  - Probe 4's first run found why: a synchronous `OnClose` inside `TcpClose` was missed by a caller that began
    waiting only after the call. For the relay, closing one side from the other side's `OnClose` would also nest
    handlers.
- **Errors.** A handler's error is caught and kept for `TcpCallbackError`, then passed to the fault handler
  (`TcpSetFaultHandler`). An error in the dispatch goes to the fault handler too. With no fault handler set, it
  goes to `Guard.Die`, as WebSocket's does.
- **`TcpSetYield <ms>`, off by default.**
  - Windows makes `WM_TIMER` and `WM_PAINT` only when no posted message waits, and a socket that keeps
    receiving keeps one waiting.
  - With yielding on, a beat timer of the module's window runs every 15 ms. When the beat has not come for
    `<ms>`, `FD_READ`s are held back without a `recv`, so the queue empties and the low-priority messages go
    first. The beat then posts the held `FD_READ`s again.
  - `TcpYieldCount` counts the yields.

**Probe 4** (`experiments/webview-ide/probe4`, `run-probe4.mjs`).
- It is a form with a WebView2. `Tcp.twin` and `Win32.twin` come straight from `src/` through its
  `tBLaunch.json`, with stubs for `Trace` and `Guard`.
- It builds clean on win32 and win64.
- All on the form's loop, beside the WebView2 (runs `p4-run4` win32 and `p4-run5-win64`), it has an echo server,
  a pass-through in front of it as the relay will be, and a client. **20 of 20 checks passed on both.**
  - **1000 small sends** came back whole and in order. They took 5 ms to send.
  - **16 MB in one `TcpSend`** came back through 4 hops in 49-51 ms. The send returned in 2-3 ms; loopback took
    it all.
  - **A flood of 128 MB**, sent 1 MB at a time with at most 4 MB in flight and checked as it came, ran at 62-72
    MB/s through 4 hops, byte-exact. The probe's own byte-by-byte check takes most of that time.
  - **A 50 ms timer during the flood ticked once in 1.8 s without yielding.** With `TcpSetYield 50` it ticked 20
    (win32) and 25 (win64) times, the longest gap was 151 and 107 ms, and the throughput was the same. In that
    run the beat timer was the newer of the two.
  - Every `ExecuteScript` sent during the flood gave its console event, 21 of 21 and 26 of 26.
  - Closing the client ended all four connections, each `OnClose` once and clean, with no slot left in use.
  - A handler that raised went to the fault handler, not to `Guard.Die`, and its connection stayed open.
  - A connect to a closed port ended in `OnClose` with Winsock error 10061, after about 2 s. Windows retries a
    refused SYN.
- **For stage 4:** the relay sets `TcpSetYield` in `ide` mode. The runner's waits and watchdogs are timers, and
  a package upload is a burst of traffic.

**tblaunch with `Tcp.twin`** (the tip, built as `out/s3-build2`; logs in `experiments/webview-ide/s3-tests/`):
- it builds on win32 and win64, so no name in it clashes with tblaunch's globals;
- `--self-test` passed 20/20 on both, and `smoke` passed on both;
- `compile-check` agreed 10/10;
- `json-same` against the installed 9.0 found 22 of 22 cases the same.

**`tblaunch ide --help` (9.1, its own commit before stage 3).**
- CONTRACT section 2 says that `--help` or `-h` after a verb prints the whole usage, exit 0. The 9.0 changelog
  even points to `tblaunch ide --help`. But `ide` refused both as unknown options (exit 2).
- Now `HostOpts` notes `--help`/`-h` token by token, as `Opts.Parse` does, so a mistake before it is still
  refused. `IdeCmd.Start` prints `Launcher.Usage()` and exits 0.
- The version is 9.1 (`TBLAUNCH_VERSION`, Settings 9.1.0.0), with a CHANGELOG 9.1 "Fixed" entry. CONTRACT is
  unchanged.
- **Checked on that commit alone** (`out/fix91-build`; logs in `experiments/webview-ide/fix91-tests/`):
  - `ide-refusals`: 9 of 9 refused (one new: `--bogus --help`), and 3 of 3 help lines printed the usage, on
    win32 and win64;
  - `smoke` passed on both;
  - `--self-test` passed 20/20 on both;
  - `harness-defaults` was equal;
  - `compile-check` agreed 10/10;
  - `json-same` against the installed 9.0 found 22 of 22 the same;
  - `3-run-check` plain win32 matched 1137/1137, with 0 findings;
  - `tblaunch ide` with HelloWorld gave OPERATIONAL, ULTIMATE EDITION and exit 0.
- It is for launcher-re 21 (or its successor) to install, at the user's word.

## 17. Stage 4, first measurement: a second client on a channel (2026-10-18)

**The question** (section 15): can the relay open connections of its own to the compiler, and so need no frame
surgery? It works only if the compiler takes a second client on a channel and the page still gets its pushes.

**How.** `experiments/webview-ide/second-client.mjs` starts `spike/headless.mjs --keep-open` on HelloWorld (BETA
1010, win32). headless plays the page and is the first client. The script then connects more clients on every
channel of the same compiler and acts through them. headless's transcript shows what the first client got. Runs
`sc1`-`sc3`; the evidence of `sc2` and `sc3` is in `experiments/webview-ide/s4-second-client/`.

**Results (the same in all three runs).**
- **Every channel accepts a second connection, and a third.** None is refused, and none closes an earlier one.
- **Request ids are only echoed.** Root, fs and language answered ids from `0x7FFF0000` up, given out of order
  (root `0x7FFF0000`, then 7, then `0x7FFF0001`). The language channel answered `didChangeV2` with
  `id 0x7FFF0003`, so `didChangeV2` does get a reply on a first project.
- **Root, fs and debugger send their pushes to the newest connection only.**
  - Root: push 250 (the licence) came about 1 s after StartCompiler. It went to the second root connection, and
    the first client never got it.
  - Debugger: `compilationStarted` of the edit's compile went to the second debugger connection only.
  - fs: with fs2 and then fs3 connected, fs2 created and deleted a folder. Pushes 254 and 253 went to fs3, the
    newest. They did not go to fs2, which asked, or to the first client.
  - **When the newest connection closes, the pushes do not go back to an earlier one.** After dbg2 closed, the
    next edit's `compilationStarted` reached no debugger connection at all.
- **Language sends each push N times to each of N connections.**
  - With 2 language connections, each got `publishDiagnostics` twice per compile. With 3, each got it 3 times.
  - With one connection it comes once.
  - The reply to a request goes only to the connection that asked.

**What follows for stage 4.**
- **The relay opens no connections of its own.** On root, fs and debugger, an extra connection would take the
  page's pushes (the licence, `compilationStarted`, fs changes) for good. On language it would multiply every
  push the page gets.
- **So scripts' requests are injected into the page's connections**, with ids from `0x7FFF0000` and their
  replies removed, as section 15 proposed. The compiler echoes such ids without complaint.
- **Still to check:** DAP `seq` on the debugger channel, before a script injects there.
- A compiler server is a single-client design: one current connection per channel for pushes. The language
  channel's N-times loop looks like a broadcast loop that sends to every connection once per connection.

## 18. Stage 4a built: the relay, `--wire` and `tblaunch decode` (2026-10-18)

Stage 4 in two parts. **4a** (this section) is the relay, its log and a decoder. **4b** is the live event model
(Codec on the relay's frames, compile done by `CompileDone`, refactor R9a), and later the injection of scripts'
requests.

**`Sources/Ide/Relay.twin`** (about 700 lines), on `Tcp.twin`, all on the form's loop.
- One relay per compiler the page asks for. `HostState.StartCompiler` hands the page the relay's root port, and the
  key stays the compiler's. `--no-relay` hands it the compiler's port, as before.
- Each connection the page makes gets one of its own to the compiler. Page-to-compiler bytes stream through as they
  come (held only until the compiler's end is open). On root, a frame reader notes each message's opcode and id, for
  `RequestInitialize`'s id.
- Compiler-to-page bytes are held until a frame is whole, then sent on. A frame longer than 16 MB streams through
  unheld.
- The one change: the reply to `RequestInitialize` gets the relay's ports for fs, debugger, language, formImage and
  liveBackup. The listeners are made when that reply passes, and the 20 bytes are patched in place.
- When the page ends a compiler (`taskkill`), its relay's listeners close. `TcpSetYield 50` is on in `ide`.
- Every public name starts with `Relay` (TB5134). Nothing in a loop has a `Dim` with an initializer.

**`--wire <file>`.** The relay writes every byte in tbprobe's capture format (`<us> <pid> <sock> A|R|S|C ...`), so
`probe/decode-app.mjs` reads it as it reads a tbprobe capture.
- It is the compiler's side: the `RequestInitialize` reply is written as the compiler sent it, and the patch is made
  after the line is written. So decode-app matches each channel's connection to its port ("matches").
- Neither key is in it: the upgrade request is written once whole, with the passkey as zeros. The licence key of
  PreInitialize (masked frame: re-masked asterisks) and of push 250 is written as asterisks. Only the file's copy
  changes.
- HelloWorld's open is about 10 MB of log, mostly the three packages in base64 written as hex.

**`tblaunch decode <capture> [--channel <name>] [--full]`** (`Sources/WireDecode.twin`), asked for by the user. A
tbprobe capture or a `--wire` log, one message per line, through `Codec`.
- It joins fragments, unmasks, and skips connections that are not WebSocket (the page server's files in a tbprobe
  capture).
- Neither key is printed. Exit 0, 1 for an unreadable file, 2 for a command-line mistake.
- It does not repair tbprobe's damaged server headers (decode-app does).
- It takes 0.4 s for the 10 MB relay log and 0.6 s for `probe/run10.sock` (23 MB).

**Tests** (build `out/s4-build3`; logs in `experiments/webview-ide/s4-tests/`):
- `tblaunch ide` with HelloWorld through the relay: OPERATIONAL, ULTIMATE EDITION, the compiler in the call stack, exit
  0 (runs `s4-r1`, `s4-r2`). The first compiler is the wrong variant (-5), and the page ends it and starts another;
  both go through relays.
- `--buildAndExit32` through the relay built `HelloWorldProject_win32.exe`. The log has `doBuild success=true`, the
  `[LINKER] SUCCESS` output, push 236 and exit 0 (`s4-r3`).
- `--no-relay`: no relay lines, and the shot is byte-identical to the relayed run's.
- decode-app on the relay logs: every message decoded, 0 unparsed, 0 repaired.
- `decode-check.mjs` on 2 relay logs and 3 tbprobe captures (`run10`-`run12`): per-channel counts equal to
  decode-app's. None of the captures' keys (3 in each tbprobe capture) is in the output. 6 of 6 refusals.
- `ide-refusals`: 11 of 11 refused (two new: `--wire` with no value, `--wire` with `--no-relay`), 3 of 3 help.
- The headless set: smoke win32 and win64, `--self-test` 20/20 on both, harness-defaults equal, compile-check 10/10,
  json-same against the installed 9.0 22/22, 3-run-check plain win32 1137/1137 with 0 findings.

**Not exercised yet:** F5 (run and debug), a form designer (formImage), Safe Mode, a compiler crash while relayed.

**For the tblaunch session:** `plan/CONTRACT-relay-draft.md` (2.8 changes, a new 2.9 `decode`, and a Version entry). The
draft proposes contract 11, version 11.0, since contract 10 is the tblaunch session's (`run --raw`). After the rebase
onto main `01271f7` (10.0), the version places are main's and CHANGELOG has the 11.0 section; the CONTRACT edit sets
the rest. The checks were run again on the rebased build (`experiments/webview-ide/s4-tests-rebased/`):
- smoke and `--self-test` 20/20 on win32 and win64, harness-defaults equal (contract 10);
- ide-refusals 11 of 11 and 3 of 3 help, on both exes; decode-check all agreed;
- 3-run-check plain win32 1137/1137, 0 findings;
- compile-check 9/10 on the first run: the reference (`spike/headless.mjs`) exited 4 on MDI Forms win32 while
  tblaunch compiled it; 10/10 on the second run;
- json-same against the installed 10.0 21/22 on the first run: the known `buildPush` race in "run probe no-wrap
  json"; 22/22 on the second run.

## 19. launcher-re 21's review of stage 3 and 4a, and its fixes (2026-10-19)

launcher-re 21 reviewed the `src/launcher` diff and the contract draft and asked for ten fixes before landing, with no
redesign. It checked and found fine: isolation (nothing outside `Ide/` reaches Tcp or Relay; no window with
`--no-relay` or `decode`), the refusal before any window or socket, the state guard, loopback-only binds, FD_WRITE and
partial sends, re-entrancy, struct sizes, and the parsing of masks, lengths and split headers.

**The fixes** (commits `a3ffe9a` for the code, `149c71d` for contract 11):
1. **Stale Tcp ids.** `UpData` sent to the page's end after it had closed, and Tcp ids were slots reused after
   release, so bytes could reach an unrelated connection. Relay now drops compiler bytes once the page's end is
   gone, and every Tcp id carries its slot's generation (`slot + 1 + generation * TCP_MAX_SOCK`, the generation
   moved on at release), so a stale id names nothing. `TcpIndexOf(Id)` gives tables an index. Probe 4 checks it:
   the first client's id 3 is unused while a new client has id 259 in the same slot.
2. **The Initialize patch** matched any reply with the id, on any root connection. It now patches only the reply on
   the connection that sent the Initialize, once, and forgets the id after.
3. **Contract 11**: `CONTRACT_VERSION` 11, tblaunch 11.0, and CONTRACT.md written by this session at launcher-re 21's
   request (2.8, a new 2.9, the verb overview, section 4, Version 11).
4. **Closing.** `shutdown(SD_SEND)` then `closesocket` at once could send an RST and drop the last frames. A closing
   socket now drains (reads dropped) until the peer's end, at most 2 s, then closes. `TcpState` is `TCP_CLOSING`
   meanwhile. In probe 4 all four ends closed within 1-15 ms.
5. **`TCP_MAX_SOCK`** is 256 (was 64), one exported constant; Relay uses it.
6. **No upgrade reply** in the first 64 KB: the stream now passes through unread (it was parsed as frames).
7. **A fragmented PreInitialize** would have had its licence key written after the first fragment. The reader keeps
   the message's state (position, opcode, id, the redaction) across continuation frames, apart from each frame's
   mask position, and control frames leave it alone.
8. **Handler errors** in Relay now close both ends of the connection (logged); they left it half-updated.
9. **`--wire`** with an empty value or one that starts with `-` is exit 2 (`--wire --no-relay` took the option as the
   file). The contract says the file is overwritten, resolved against the current directory, and made when the
   first compiler starts.
10. **Contract text**: loopback and system-picked ports, the fallbacks when a listener fails, the socket limit.

**Checks on 11.0** (build `out/s4-build7`, logs in `experiments/webview-ide/s4-tests-fixes/`; probe 4 in
`out/p4-fix2-*`):
- probe 4: 21 of 21 on win32 and win64;
- ide-refusals: 13 of 13 and 3 of 3 help, on both exes; the relayed IDE run's shot is byte-identical to before;
  `--buildAndExit32` through tblaunch64's relay built the exe;
- smoke and `--self-test` 20/20 on both, harness-defaults equal (contract 11), decode-check on 2 relay logs and 3
  tbprobe captures, compile-check 10/10, json-same against the installed 10.0 22/22;
- np0 against the installed 10.0: 760 equal, 84 new-option cases not compared, 4 different, all `--version`
  (contract 10 against 11), as r45a's run had;
- `node build.mjs --check-install`: the install may go ahead (nothing installed);
- 3-run-check plain win32: 1137/1137, 0 findings.

**The review of the fixes** (launcher-re 21, `ce2c559`): all ten correct. Three small items, done in the next commit:
1. `Relay.Abort` freed nothing when the error came before `MapConn` (in `PageAccept`) or in a close handler before
   `Finish`: those ends bring no OnClose to the conn. `Abort` now counts an end that is not mapped to the conn as
   gone and calls `Finish`, which frees the entry once both ends are gone (and unmaps them).
2. The 11.0 dates (CHANGELOG, CONTRACT Version 11) are 2026-10-19, the expected install day; the installer sets the
   real one if it differs.
3. (optional, done) Tcp's trace lines print the Id, not the slot. A send queue (`Tcp`) or held-bytes buffer
   (`Relay` `Sb`) larger than 1 MB is freed when it empties, so a 16 MB frame's room is not kept. Left as it is:
   `Relay`'s `Pb`, the page's bytes held until the compiler's end opens. It is unbounded, but it lives only for the
   connect to loopback (milliseconds), and the page sends only its upgrade request before the upgrade reply.

**Checks on the rebased tip** (onto main `189d80c`; build `out/s4-build9`, logs in
`experiments/webview-ide/s4-tests-final/`): smoke win32 and win64, `--self-test` 20/20 both, ide-refusals 13 of 13
and 3 of 3 help both, harness-defaults equal (contract 11), compile-check 10/10, json-same against the installed 10.0
24/24, probe 4 21/21 win32 and win64, 3-run-check plain win32 (`LR_PREFIX=lr-wv`) 1137/1137, 0 findings.

launcher-re 21 accepted `dbcf78a` and asked the user about installing 11.0. It asked this session to start stage 4b
with one rule: a change to `Session.twin`, `CompileDone.twin` or `BuildLogRule.twin` (not only calls to them) is told
to it first, since its step 4 agent (`run --tests`, provisionally contract 12) edits them.

## 20. Stage 4b, first part: the live event model (2026-10-19)

**Built:** `Sources/Ide/RelayEvents.twin` (public names `Rev*`), fed by `Relay.twin`. No change to `Session.twin`,
`CompileDone.twin` or `BuildLogRule.twin`: only calls. No version moved (11.0 is being installed; this goes with the
next one).

- **The messages.** Relay hands over every whole message of root, fs, debugger and language, both ways (formImage and
  liveBackup are not decoded). Compiler to page: each frame as `ForwardServer` holds it, joined when fragmented. Page
  to compiler: the reader joins a message's frames and unmasks them (FIN per frame, the message state kept across
  continuation frames as for the licence key's mask). A compiler message over `HOLD_MAX` and a page message over
  64 KB are only counted. Each connection has a `CodecDecoder`. An error in the event model stops it on that
  connection and is logged; the relay goes on.
- **Page messages over 64 KB** are package uploads (`ProvidePackageFileData`, 0.1-0.8 MB each, about 10 MB in all)
  and file writes. Unmasking and decoding them all moved the page's fs connection from 1622-1681 ms after the start
  (3 runs of stage 4a) to 1800-2008 ms (4 runs). With the 64 KB limit it is at 1634 and 1652 ms again. They are
  logged once per connection (`root page messages over 64 KB are not decoded`).
- **The followed compiler.** The rules are modules with one state, so they follow the newest relay: in every run the
  page's first compiler refuses the project (LoadProject -5, wrong LAA awareness) and the second one is followed.
  `RelayStart` clears both rules; `RelayEnd` logs `PendingText` if the compile was not done.
- **The compile.** fs DownloadFolderStructure's reply gives `ReadTree` (the JSON after the reply's 8-byte version, as
  Session reads it); `compilationStarted` gives `NoteStarted`; each `textDocument/publishDiagnostics` gives
  `NotePublished`; `CheckDone` after each. Once done, a timer checks `SettleQuietMs` against `SETTLE_MS` (at most
  `SETTLE_MAX_ROUNDS` checks). **Rounds:** after the settle, the next `compilationStarted` starts a new round: the
  rule is cleared, given the kept tree and the start, then the publishes read since the settle (a quick compile's
  publishes can come before its start, as `NoteStarted` says of the first compile). A start after done but before
  the settle is not a new round (`NoteStarted` keeps a done compile done); its publishes are late ones, which put
  the settle off. So while someone types, a round is done after the first keystroke's compile and settles once the
  typing stops, with the problems of the last compile: **settled, not done, is the state to wait for.**
- **The console and the build.** Output events are split at LF, lose a CR and are trimmed (`JsTrim`), as Session's
  `BuildOutput` does; each line is logged (at most 5000 per compiler). Only an output of `color` 15395562 goes
  through `ConsoleText.PlainText` first: the page shows that color's text as HTML (the build's "Launch EXE / Open
  Folder" links) and escapes every other output (`DAPSocket.event_output`, `debugOutputPartial`'s third argument,
  `TEXTtoHTML`), so a debuggee's `Debug.Print "<b>&amp;</b>"` shows as it is. Between the
  page's `doBuild` request and its response the lines go to `BuildLogRule.FeedLine` (cleared at the request); at the
  response the verdict is logged: `build built <file>`, `build failed: <LogFailure>`, `build refused by LLVM: ...` or
  `build did not start`.
- **The log:** `ev <pid> <event>` lines in tbide.log: root pushes and root replies with a code other than 0, fs
  pushes, the fs tree's source and file counts, compilationStarted ids, publishDiagnostics with the count, compile
  done and settled with the problems count (the files the tree knows), console lines, doBuild requested and
  answered, the build's verdict, other debugger events by name.

**The oracle:** `experiments/webview-ide/events-check.mjs <tbide.log> <wire capture>` reads the same run's `--wire`
log with `probe/census.mjs` (the reference decoder's reader) and checks the `ev` lines kind by kind, in order:
compilationStarted ids, publishDiagnostics (uri and count), root pushes by name, root replies with a code other than
0, doBuild requests and answers and the build's verdict (the file from the console's success line, or a failure
line), the followed compiler's console lines (its own PlainText and trim), the fs tree's source and file counts (its
own tree walk), and no failure lines. Then the rounds: it reads the capture's starts and publishes in time order by
the rule as the two modules state it (done once every source has published since the round's latest start; a start
after the settle, 150 ms with no publish after done, opens a round that counts the publishes since the settle) and
expects each `compile done` and `compile settled` line exactly: round, source count, latest start id, late publishes
and the problems count (the latest publish of each file the tree knows).

**Edits in the page:** `--eval 5 "$(cat experiments/webview-ide/edit-round.js)"` double-clicks `Clean.twin` in the
explorer and adds a procedure with an error in its editor (the page's Monaco models are `inmemory://`, so the editor
is found by its text); `edit-burst.js` types a line one character every 40 ms, waits 1 s and deletes it. Each edit is
a `didChangeV2` and a compile (`compilationStarted "00000002"` and on; the burst and the deletion made 25 starts, up
to `"0000001A"`). (The burst's typed line reads `DimQ = Undeclared3`: the space after `Dim` is lost, presumably the
page's own handling; it does not matter here.)

**The scenario** `experiments/webview-ide/diag-proj/` (pack it with `tblaunch pack`): HelloWorld's settings, three
sources, two errors in `Broken.twin`, which `Main` calls, so that the problems panel has 2 rows and the build fails at
the linker. `tblaunch compile` gives the same two rows.

**Checks** (builds `out/s4b-build2`, and `out/s4b-build3` with the compiler version; logs in
`experiments/webview-ide/s4b-tests/`):
- events-check, all agreed, on eight runs: HelloWorld with `--buildAndExit32` (built), the scenario with
  `--buildAndExit32` (`build failed: [LINKER] compilation (codegen) error detected in 'ModBroken.UseIt' at line #1`),
  HelloWorld through tblaunch64 with `--buildAndExit64` (built), the scenario through tblaunch64 (compile done and
  settled, 2 diagnostics in 1 file), and `edit-round.js` and `edit-burst.js` through each exe (round 1 with 3
  diagnostics in 2 files; the burst's round 1 settled with 69 late publishes, then round 2 after the deletion);
  all eight again on `out/s4b-build3` (runs `out/s4b-s1` to `s8`, the log in `s4b-tests/events-check.txt`), each with
  `compiler version 0.15.1010`; earlier ones on `out/s4b-build1` too;
- the shot of a relayed HelloWorld run is byte-identical to stage 4a's reference (`out/s4-r2/shot.png`);
- ide-refusals 13 of 13 and 3 of 3 help, both exes.

**Checks on the rebased tip** (webview-ide rebased onto main `26ba7e8`, which carries the refactor session's R10:
WebSocket on Tcp, with Tcp's additions this session reviewed; build `out/s4b-build5` with the installed 11.0; logs
in `experiments/webview-ide/s4b-tests/`, which the pre-rebase logs were overwritten by):
- `bash experiments/webview-ide/s4b-suite.sh <build> <tag> <log folder>` runs every relay scenario of this section
  through both exes (22 runs, events-check on each, the page's console where read) and the two form pairs: **0
  failures**, both form pairs byte-identical (`events-check.txt`, `console-check.txt`, `crash-check.txt`,
  `safe-mode-check.txt`, `form-check.txt`);
- smoke and `--self-test` 20/20 on both, ide-refusals 13+3 on both, harness-defaults equal, compile-check 10/10,
  json-same against the installed 11.0 24/24, probe 4 21/21 win32 and win64, 3-run-check plain win32 (`LR_PREFIX=lr-wv`)
  1137/1137, 0 findings. (Before the rebase one 3-run-check sample failed with FileSystemTools' "Permission denied"
  on a temp file, the known race with another tblaunch run on the machine; the rerun was clean.)
- The suite takes about 6-7 minutes, almost all of it fixed `--exit-after` time: a run's work is 3-4 s. The user
  (2026-10-19): event-reactive suites wait for stage 5's runner; `run-tbide.mjs` stays on fixed timers.

**DAP `seq`, measured** (`--eval 5 "$(cat experiments/webview-ide/dap-seq.js)"`, run `out/s4b-d4`): a `threads`
request with seq `0x7FFF0000`, sent on the page's own debugger socket (`debugSocket.webSocket.sendObject`, the
`webSocketJson` wrapper of the raw socket), is answered like any other (`request_seq` 2147418112). The compiler's
own response `seq` is one counter for all requests (the injected answer took 5, the page's next one got 6). The page
does not read the server's `seq`. It pairs DAP responses by `request_seq` and LSP responses by `id`, and drops a
response it did not ask for without a word (`DAPSocket.onReceivedObject`, `_LSPSocket.onReceivedObject`); its own
`sequenceId` went on from 4 to 5. So on debugger and language, an injected request is safe even if its reply reached
the page. (Unknown event and request types do raise an `alert`, so an injected *event* would not be.) Root and fs
were not looked at.

**The compiler version** is read passively: the page sends `threads` first on the debugger channel, and the reply's
compiler thread name gives the version (`CompilerVersion.FromThreadName`); logged once per connection
(`compiler version 0.15.1010`), and checked by events-check.

**Injection, deferred:** every action measured so far is one the page can do itself from JavaScript (`debugSocket.build`,
`request`, the editor), and stage 5's runner runs JavaScript in the page. Injection has no consumer yet; it is built
when stage 5's command set or stage 7's fault injection names one, with ids from `0x7FFF0000` and the replies taken
out of the held server frames.

**F5 and the page's console** (build `out/s4b-build4`, the installed 11.0's build): `console-after.js` runs one of
the page's IDE commands (`executeIdeCommand`, e.g. `tbDebug_StartOrContinue` for F5, `tbBuild_Start`) and returns
the debug console's entries as the page holds them (`debugConsoleContent.dataNodes`, rendered, timestamps left out);
events-check's third argument compares them with the logged console lines. The run scenario
`experiments/webview-ide/run-proj/` prints five `Debug.Print` lines with `<b>&amp;</b>` in them. Six runs, all agreed
(`s4b-tests/console-check.txt`): F5, a failing build and a successful build, each through tblaunch and tblaunch64.
F5's console is "Executing 'Main'...", the run's lines, and "[DEBUGGER] global variables have been cleared"; the
page adds its own "(time taken: ...s)" entry, which is not compiler output. The events: `started_execution`,
`continued`, `thread`, then `stopped_execution`, `thread`.

**For launcher-re 21 (Session.twin, not changed here):** Session's `BuildOutput` applies `PlainText` to every output
before the Executing line, whatever its color. A build line with `<...>` or an entity such as `&amp;` in it would
then differ from the page's console. None was seen in these runs.

**A native exception and a compiler that ends** (`s4b-tests/crash-check.txt`, through each exe, F5 via
`console-after.js`):
- `experiments/webview-ide/crash-proj/`: `Main` reads address 0. The compiler survives: it writes
  `0001 <time> NATIVE EXCEPTION: ACCESS_VIOLATION /HelloWorld.twin; ModHelloWorld.Main LINE 000010 [...]` (color
  16580608) after `stopped_execution`, and the page adds its own `(runtime error -2147467259: NATIVE EXCEPTION:
  ACCESS_VIOLATION)` and two `[IDE]` lines (trace mode switched on). The relay logs the compiler's line.
- `experiments/webview-ide/exit-proj/`: `Main` calls `TerminateProcess` on the compiler's own process. The four
  connections' compiler ends fail with Winsock 10054, the relay closes the page's ends and frees each connection;
  the page writes "restarting from MEMORY [...]", starts a compiler (a new relay), and the rules move to it; its
  compile is done and settled about a second later. `RelayEnd` was not called (the host did not end it).
- events-check now checks every compiler alike (the event model followed the first one until the page restarted
  it), and leaves the page's own entries out of the console comparison: `(time taken: ...)`, `(runtime error ...)`,
  `[IDE] ...` and `restarting from MEMORY [...]`.

**A form designer** (`s4b-tests/form-check.txt`): `repro-r1/proj-form/src` packed, and `--eval 5 "$(sed
s/__FILE__/ChildBlue.tbform/ experiments/webview-ide/open-file.js)"` double-clicks the form in the explorer. The
designer shows the form, drawn from the formImage channel (`relay: formImage connection 4`). The relayed run's shot
and a `--no-relay` run's shot of the same steps are byte-identical, through tblaunch and through tblaunch64 (490193
bytes each); events-check agrees on both relayed runs (2 sources, done and settled).

**Safe Mode** (`s4b-tests/safe-mode-check.txt`): the page's build-configuration list has `win32`, `win64` and
`nocompile`; `safe-mode.js` picks `nocompile` as a user does. The page ends its compiler (`taskkill` through `Shell`,
so `RelayEnd` runs) and asks for `CreateCompilerInstance(True, "win32", True, ...)`, which the host starts with
`--nocompile`, through a new relay. That compiler gives a tree of 5 files, `compilationStarted "00000000"`, the
version, and no publish: **in Safe Mode a compile is never done**, so a test must not wait for settled there.
events-check agrees, through both exes.

**Stage 4b's list is done.** Left: fs pushes (FileCreated, ItemDeleted) do not change the kept tree yet (a file
added in the page would not be waited for until the page downloads the tree again); injection, deferred above. A
page with two connections on a channel would log language events twice (plan 17); the rule is not harmed (the
latest params per file).

**launcher-re 21's review of 4b, and the fixes** (2026-10-19; isolation, byte forwarding, keys, the 32/64-bit
declarations and most caps were found fine):
1. *The hooks delayed frames* (the decode, the tree's JSON parse and a synchronous log line ran before `TcpSend`).
   Now the bytes go first: `PageData` sends (or holds) the page's bytes and then runs the reader (`ReadClient`: the
   wire log, Initialize's id, the event model; the compiler's answer comes in a later event, so nothing it learns
   is late); `ForwardServer` notes the batch's whole frames (`QueueEvent`) and hands them to the model after
   `TcpSend` (`EventsAfterSend`), before the held bytes move, so the model reads the bytes the page got (the
   Initialize reply's ports as rewritten). A log line can still block the whole loop if the launcher stops reading
   standard output, the relay's own lines included: that is the log's, not the model's.
2. *An error in the model could break the relay* (`RevConnOpen`/`Closed` inside the relay's handlers, which abort
   the connection; `RevRelayStarted`/`Ended` with no handler, under `CreateCompilerInstance`). Every public entry of
   RelayEvents now has a handler: an error logs `ev the event model stopped on <where>` once, and the model stops
   (`RevWants` says no), as if there were none; the relay goes on. The settle timer's error does the same.
3. *A compiler that dies was not seen.* RelayEvents counts each relay's open connections; when the followed one's
   last connection closes, its process is checked (`HostState.CompilerRunning`) every 250 ms for 5 s, since its
   sockets close before it has exited. Once it has exited, the same code as the page's taskkill runs (`EndTracked`):
   `the followed compiler ends (its last connection closed, and it has exited)`, the compile not done, a doBuild not
   answered, the unended console line, the lines not logged; the rules then follow nothing until the next relay. A
   compiler still running after the 5 s (the page left its connections) is followed on, and a connection that opens
   stops the checks (the review's third note on `19a35e1`). The process is checked at the close first, and a new
   relay that starts during the checks ends the old compiler before the rules move (in exit-proj the page starts the
   next compiler 0.2 s after the last close).
4. *The unended console line was unbounded and rescanned* (quadratic). Only the new text is searched now, and a line
   still unended at 64 KB (`PARTIAL_MAX`) is logged as it is.
5. Minor: a connection whose handling of a message raises 5 times (`MAX_FAILURES`) is not decoded any more. **Only
   errors count:** a frame `Codec.Decode` cannot parse is an `ckUnparsed` item, logged 5 times a connection
   (`MAX_UNPARSED`) and not counted, and decoding goes on. clearDebugConsole drops the unended line and restarts the
   line count, and so does each doBuild (so each build's lines are logged, the earlier ones' dropped count first).
   The publishes kept after a settle are the latest of each file (as the rule keeps them); past 4096 files the
   oldest kept goes, logged once a round. After the model stops (or stops decoding a connection), Relay asks
   `RevWants` again on the connection's next bytes and joins nothing more for it.
   `CodecDecoder.Clear` (in `Codec.twin`, with launcher-re 21's yes; its own commit) lets a message's items go after
   RelayEvents has read them: a connection keeps no decoded message (up to 16 MB) between frames.
- *Uncertain: two compilers at once?* `experiments/webview-ide/compiler-overlap.mjs` reads every tbide.log of these experiments (125 runs:
  F5, builds, crash and exit, Safe Mode, forms, edits; 225 `CreateCompilerInstance` calls) and finds no call with
  another compiler still live: the page ends its compiler (taskkill) before it asks for the next, or the compiler
  has died. So following the newest relay follows the only one; and with fix 3 the rules let go of one that dies.

## 21. Stage 5: the runner, a design (2026-10-19)

**What the docs pictures need** (a survey of the docs repo's `scripts/shoot_docs.mjs` and `scripts/lib/`, read
only):
- A shot is `{ out, setup, take(ctx) }` (`SHOTS`, about 1,070 pictures, each dark and light). `take` is page
  JavaScript plus CDP: `rectOf`, `snapOut`, `resetUi`, `openMenu`, `QUIET_CSS` and the like are plain page code and
  port as they are.
- **Pixels are made repeatable** by the IDE's browser arguments `--force-device-scale-factor=1 --disable-lcd-text`
  and by `Emulation.setDeviceMetricsOverride {width 1280, height 880, deviceScaleFactor 2}` once the page reports
  `scale100`. Captures are `Page.captureScreenshot {format png, clip {x, y, width, height, scale 1}}`, the PNG as
  CDP gives it; menus are cut-outs (`Emulation.setDefaultBackgroundColorOverride {a: 0}` and a hiding style).
- **Settling:** a 1 s rest, then captures at 150, 150, 300, 600, 1500, 1500 ms until one equals the file already
  there, or two in a row agree.
- Input is CDP `Input.dispatchMouseEvent` and `dispatchKeyEvent` (the IDE ignores DOM `.click()`), reads are
  `Runtime.evaluate`, IDE commands go through `executeIdeCommand`.
- The simplest first pictures: `IDE/Images/Links.png` (no project: the status bar's links, one clip),
  `Toolbar_1.png`, `StatusBar.png`, then the `glyphs` setup's small icons (`Settings.png`,
  `DebugConsole_Clear.png`, ...), then `IDE/Menu/Images/Menu_File.png` (a cut-out).
- What the Node tooling does that the runner must ask the host for: files (reference PNGs, fixtures, the output),
  CDP on the IDE page, the IDE's browser arguments, project staging (tblaunch's own `Pack`), and the private
  desktop (tblaunch runs there already when a tool starts it).

**The design** (a proposal; the options need a CONTRACT.md section, launcher-re 21's):
- `tblaunch ide [<project>] --script <file.js> [--out <dir>]`, with `--settings`/`--no-save` as now; the exit code
  and a `--json` result come from the script. With `--script`, the IDE's WebView2 gets the two browser arguments.
- **The runner page** is a second WebView2 on the form, never shown, navigated to a small bootstrap page that
  defines `tb` and then runs the script (read by the host). **No host object and no blocking call:** the runner
  posts `{id, op, ...}` with `chrome.webview.postMessage`, the host answers with `PostWebMessageAsJson({id,
  result | error})`, and `tb`'s methods are promises over that. CDP replies and relay events arrive the same way, so
  nothing waits inside a WebView2 callback (12.3).
- **Ops:** `cdp(method, params)` on the IDE page (the vendored package's `CallDevToolsProtocolMethod`, its events
  by `SubscribeDevToolsProtocolEvent`); `capture(clip)`; `readFile`/`writeFile` (the script's folder and `--out`
  only); `log`; `exit(code, result)`.
- **Events:** the relay's model as messages: compiler started, compile done and settled (with the problems
  count), console lines, the build's verdict, a compiler ending. `tb.waitFor("settled")` and the like are written
  in the bootstrap's JavaScript over them.
- **The first script** reproduces `IDE/Images/Links.png`; its oracle is the docs file, byte for byte.

**First, a feasibility probe in Node** (the stand-in the user allowed): `tblaunch ide` with no project, the two
browser arguments, CDP over the remote-debugging port as `run-tbide.mjs --eval` attaches, the same steps as
`shoot_docs`'s `Links` shot, and the PNG compared with `docs/IDE/Images/Links.png`. If the host's window or
WebView2 environment changes the pixels, that shows before any runner code is written.

**Probe 5 done** (`experiments/webview-ide/probe5-links.mjs <run> --tblaunch <exe>`; logs
`s4b-tests/probe5-links.txt` and `probe5-links-win64.txt`): **`Links.png` is byte-identical to the docs file (3054
bytes) at the first capture**, in three runs, through tblaunch and tblaunch64; attach at 1.7 s, the picture at
6.2-6.4 s, the whole run 7 s. The host's window and WebView2 environment change no pixel. PAGE_DEFAULTS reported one
option differing in the `tbide-test` settings app (`showToolboxIconsOnly`), which it resets. The probe carries a
copy of shoot_docs's helpers (it is a script, not a module); stage 5's first script should carry the same, as page
JavaScript plus `tb.cdp`.

**Next for stage 5:** the CONTRACT.md options (launcher-re 21's), then the runner WebView2 and its message protocol,
then `Links.png` as the first script, then the `glyphs` setup's icons and `Menu_File.png` (a cut-out).

## 22. Stage 5 built: the runner (2026-10-19)

**Built** on branch `webview-ide` (commits `0206610`, `96972e2`, `f66477a`), in `Sources/Ide/` and the vendored package
only; no version moved. Its contract is the next after launcher-re 21's 12 (13 or 14, set when it lands beside the
usage-help rewrite); the CONTRACT text is a draft in the shared notes, `webview-ide-runner-contract-draft.md`.

- **`tblaunch ide [<project>] --script <file.js> [--out <dir>] [--read <dir>]...`** (`HostOpts`). The exit code is the
  script's: `tb.exit(n)`, 0 when it returns, 1 when it throws (a syntax error included) or the runner fails, 3 when
  `--exit-after` comes first. `--out` (default `<the script's folder>\out`) and `--read` need `--script`; `--shot` is
  refused with it. ide-refusals: 18 cases (5 new) and 3 help lines, both exes.
- **The runner's form** (`RunnerForm`, never shown, loaded by `Form_Load` with `--script` only): one WebView2, `Page`,
  in the IDE's environment (the same profile and arguments, so one browser process). It shows the bootstrap page
  (`NavigateToString`; `Runner.RunBootstrapHtml`, generated from `experiments/webview-ide/s5/runner-bootstrap.js` by
  `s5/splice-bootstrap.py`: edit the .js, then run the splice on `Runner.twin`).
- **The first unknown, answered:** a second WebView2 on a form that is never shown works. Its page reports
  `visibilityState` "visible", and its own `setTimeout(150)` took 164 ms (the host's sleep 155 ms), so its timers are
  not slowed. Both share one browser process. The page is ready 0.34 s after start, before the IDE's page has loaded
  (0.41 s).
- **The protocol** (`Runner.twin`): the page posts `{id, op, ...}` as a JSON text (`chrome.webview.postMessage`), the
  host answers `{id, result}` or `{id, error}` (`PostWebMessageAsJson`; a CDP result is passed as the protocol's JSON,
  unparsed). Ops: `cdp`, `subscribe`, `readFile`, `writeFile`, `log`, `sleep`, `exit`; and, with no id, `hello` and
  `fail`. Messages for the page before its `hello` are held. A CDP result comes in the WebView2's completion callback
  (`DevToolsProtocolResult`, new in the vendored package, with the HRESULT); the answer is a post, which does not wait.
- **Files:** reads under the script's folder, `--out` and each `--read`; writes under `--out` only (folders made). The
  check is on the full path after `.` and `..` (a junction inside a folder is followed).
- **Events** (`RelayEvents` calls `Runner.RunRelayEvent`): `compiler`, `compilerEnded` (`why`), `done` and `settled` (`round`,
  `problems`, `files`; `byLimit` when the round limit settled it), `console` (`text`, every line, not capped), `build`
  (`verdict`: `built`, `failed`, `refused`, `notStarted`; `detail`), `ev` (each `ev` line's text) and `cdp` (`name`,
  `params`). The bootstrap keeps them all: `tb.events(since)`, `tb.seq()`, `tb.waitFor(kind, {since, timeout, test})`
  (looks back from `since`, default now), `tb.on(f)`, `tb.poll(check, {timeout, interval})`.
- With `--script` both WebView2s get `--force-device-scale-factor=1 --disable-lcd-text` (`Runner.RUN_BROWSER_ARGS`).

**Checked** (build `experiments/webview-ide/out/s5-build3`; the runs' logs under `out/`, git-ignored):
- `s5/probe-runner.js` (exit 7 as designed): host sleep, the page's timers, `cdp` and a protocol error's message,
  `subscribe` with `Runtime.consoleAPICalled`, UTF-8 and base64 files, a write outside `--out` and a read outside the
  folders refused.
- **`s5/links.js`: `Links.png` byte-identical to `docs/IDE/Images/Links.png` at the first capture, tblaunch and
  tblaunch64, the whole run 6.3 s** (probe 5 over Node: 7 s). It is probe 5's steps with `c.send` as `tb.cdp`.
- `s5/events.js` on diag-proj: `compiler`, `done` then `settled` with 2 problems in 1 file, a build `failed` with 4
  console lines before its verdict, an edit (`edit-round.js`, read through `--read`) and the next round settled with
  3 problems in 2 files; **the whole run 3.9 s**, where the fixed-timer runs of stage 4b took 12-25 s. The events
  seen: compiler compilerEnded compiler done settled build done settled (the page restarts its first compiler).
- Exit codes: a throw 1, a syntax error 1, a return 0, a hang past `--exit-after 8` 3.
- ide-refusals 18+3, both exes.

The script runs as a script element whose wrapper is on its first line, so an error names the script's file, line
and column (a syntax error included: `syntax2.js:3:11`).

**The no-project pictures, and the oracle** (commit `95b8a82`):
- **`tb.window(state)`** (`maximized`, `normal`, `minimized`): the form's real `WindowState`, so the window takes the
  work area and the page hears `WINDOW-MAXIMIZED` from `Form_Resize`, as from a user. The page's layout does not
  move: `fixPageSize` emulates 1280x880 at scale 2 whatever the view's size, and the captures of a maximized and a
  normal window were byte-identical. A state set before the page has loaded is not heard by it (the post is lost):
  set it after `fixPageSize`.
- **`s5/shoot-lib.js`**: shoot_docs's helpers on `tb` (the menus, modals, themes, the cut-out, `capture` with its
  gaps, `prepareNoProject`, `linksShot`, `menuShot` with no item, `menuBarShot`, `shootAll` for dark then light). A
  script loads it with `new Function('tb', await tb.readFile('shoot-lib.js'))(tb)`. Left out: the user-name check,
  `--svg`, unsteady regions, the light picture's preference for the dark one.
- **`s5/no-project.js`**: Links, the menu bar and the seven plain drop-downs, dark and light, 18 pictures, 83 s.
  **5 equal the docs files** (Links both, Menu_Help both, Menu_Window light); the 7 drop-downs differ in 0.3-2% of
  their pixels by **one level at most**, and the menu bar shows the maximize button where the docs file shows the
  restore button.
- **The oracle, `s5/node-tb.mjs`:** the same script against the **shipped IDE** (`twinBASIC.exe`, no project, opened
  by the docs repo's `launchIde` as shoot_docs opens it, `tb` over the remote-debugging port). **The shipped IDE's 18
  pictures are byte-identical to tblaunch's, and tblaunch64's.** The docs files were retaken on BETA 1005
  (2026-10-14, `439bafb2`); the install is 1010, so they are older than both, and the shipped IDE today shows the
  maximize button too. tblaunch's host changes no pixel; the docs pictures are what is out of date.
- **`s5/png-diff.mjs <a> <b> [--mark <dir>]`**: for each PNG in two folders, the pixels that differ, by how much, and
  where; `--mark` writes them magenta.

**Not done yet:** no `--json`; the pictures that need a project (the `glyphs` setup opens shoot_docs's
`test/shots/sample`, packed with the install's `twinBASIC.ico`: a survey of what it needs, with shoot_docs's code quoted, is
`webview-ide-shoot-survey.md` in the shared notes); menus with a submenu, a `before` or an `after`.

**The pictures that need a project, and the other menus** (2026-10-19, commits `6acef12`, `a2e4745`, `9f00e49`):
- **Staging:** `s5/stage-sample.mjs <work> [--setup sample|code-chapter|debugging]` stages a docs project as shoot_docs
  does (its setup's start, then Lane.open's `stageProject`): `sample` is `test/shots/sample` with the Standard EXE
  template's `twinBASIC.ico` (unpacked by `tblaunch export`); `code-chapter` is `test/shots/featuremap` with
  `test/shots/codechapter` and the chapter's `project.warnings`; `debugging` adds `test/shots/debugging`. Settings gets
  an explicit `project.buildPath` and a harness `project.id`; `tblaunch pack` makes `<work>/project.twinproj`. The
  staging is Node's, outside the runner: a script reaches no process.
- **Waiting for the project:** `lib.prepareSample()` waits for the relay's `settled` (`tb.waitFor('settled', {since:
  0})`) where shoot_docs's Lane.open runs `waitForCompile`, then shoot_docs's prepareSample. The oracle, `node-tb.mjs
  --project <file>`, opens the same file in the shipped IDE and gives `waitFor('settled')` as the docs repo's own
  `waitForCompile` and `compileOutcome`. Both saw the same problems: 0 in the sample, 6 (4 warnings, a hint, an
  information) in the code chapter's project.
- **`s5/glyphs.js`**: the `glyphs` setup's 14 icons (`glyphShot`, `inDocked`, `treeIcon`, the Add submenu's icons with
  a right click in the Project Explorer and `hoverItem`, WATCHES floated for Clear), dark and light: **28 pictures,
  all byte-identical to the shipped IDE's**; 1 equals the docs file (`DebugConsole_Input.light.png`, the one kept from
  2026-10-11), the 27 others differ from them by 1 to 3 levels, as the drop-downs do. 155 s.
- **`s5/submenus.js`**: the no-project menus with a submenu (`menuShot` with `item`, one `subOnly`): Debug > Debugger
  Options and its submenu alone, Window's Theme, Language, Panel Layouts, Panel Features, Keyboard Shortcuts: **14,
  all byte-identical to the shipped IDE's**, 12 equal the docs files (the two Debugger Options pictures differ by one
  level). 41 s.
- **`s5/code-menus.js`** (`before`): Edit and View with the code editor focused (shoot_docs's `focusCode`:
  `chapterTabs`, `openFile`, `caretOn`, ported with tb-operate.mjs's `openFile`, `setCursor` and its 700 ms reveal
  wait): **4, all byte-identical to the shipped IDE's**, 3 equal the docs files. 16 s.
- **`s5/debug-menus.js`** (`before` and `after`): Debug with Main paused at a breakpoint set with F9 in Inventory's
  Total, Run with Checks' WaitAWhile running from F6, each followed by `debugReset` (Stop, the breakpoints and watches
  cleared, the tabs closed, the default layout, the console cleared): **4, all byte-identical to the shipped IDE's**,
  the two Debug pictures equal the docs files, the Run ones differ by one level. A run and a pause in the debugger,
  through the relay. 24 s.
- **`tb.require(path)`** (in the bootstrap, so in `Runner.twin`): a library whose text is the body of a function of
  `tb`; its return value is the result. It loads as the script does (a script element with the wrapper on the file's
  first line), so an error in it names the file, line and column, and a syntax error rejects with its position
  (`syntax.js:3:11`) rather than ending the run. The scripts load `shoot-lib.js` with it.
- `s5/checks.sh` runs the four new scripts on both exes and compares each with the shipped IDE's.

Every picture so far that differs from the docs file differs from it by 1 to 3 levels and equals the shipped IDE's:
the docs files are older (BETA 1005) than the install (1010). The cost of a picture that never equals its file is
the capture loop's full 5.5 s (seven captures); one that equals costs about 1.1 s (stage 6).

## 23. Stage 6, first: one IDE, many projects (2026-10-19)

**There is no wedge.** The docs repo's note (WIP.md, commit `fd97fe63f` of 2026-09-21: "Reusing a live IDE for a
second project wedges it", repeated in `scripts/probe_build_twice.mjs`) came from calling `root.loadProject(<B>)`
from `Runtime.evaluate`, which skips File > Open Project's `closeProjectSafely`. The owner: the IDE opens other
projects as a person uses it every day; use File > Close Project and see what it does on the wire. Measured on
BETA 1010 (`experiments/webview-ide/s6/`):
- **Close Project** (`tbProject_Close`, a real click, `s6/close-project.js` with `--wire`): the page sends the compiler
  nothing; it ends it (`Shell("taskkill /PID n /F")`, the relay's `compilerEnded` "the page ends it") and its root
  connection closes after the last push. No dialog. The page keeps its layout, empty, "tB Services: UNAVAILABLE".
- **Open Project** is `openProject()`: `hostAppObject.OpenProject` (the host's file dialog), then
  `closeProjectSafely(() => root.loadProject(path))`. The runner now answers the host's dialogs: **`tb.answerDialog(path)`**
  queues the answer for the next native dialog (open, save, choose folder; `Runner.RunTakeDialogAnswer`, called first
  by each `HostDialogs` function; logged as `(no dialog: "<title>" answered by the script: ...)`).
- **`s6/switch.js`**: one IDE, A (sample) then Close Project, Open Project B (code chapter), then Open Project A again
  with B open (the page closes B itself). Close 142 ms; B settled 2.2 s after the click; A again 2.0 s. **The
  pictures equal a fresh IDE's byte for byte**: A's 28 glyphs before and after the two switches, B's 4 menus
  (against `s5-tests2`'s runs). A fresh IDE costs 6-8 s per project.
- **A changed project** (`s6/modified-switch.js`): Open Project asks "You've made changes to this project. Save now?"
  (Save, Discard Changes, Cancel), **the page's own modal**, answered with `closeModal('Discard Changes')`; B settled
  2.5 s later. The owner's guess for the old "invisible" dialog.
- Not to be done again: a bare `root.loadProject` with a project open is not a path of the page's (it sends a second
  LoadProject on the connection that has A). Note for any CDP client: the page has 90 `debugger;` statements
  (`openProject`'s callback, `restoreProjectState`, ...), where a client with the Debugger domain enabled stops.

**So the unit of work is a project switch of about 2 s, not a cold IDE of 6-8 s.** Next: shoot several setups in one
IDE (the sample, the code chapter and debugging projects in one run), then the capture loop's cost (5.5 s for a
picture that never equals its file).

**Several setups in one IDE** (`s6/setups.js`, commit `9918519`, build `s6-build1`, run `out/set1`): the sample on the
command line, its 28 glyphs; File > Close Project (75 ms); File > Open Project on the code chapter's project, settled
**991 ms after the click**, its 4 menus (Edit and View with the code focused); File > Open Project on the debugging
project with the code chapter open (the page ends its compiler itself), settled **984 ms after the click**, its 4 menus
(Debug paused, Run running, each with `debugReset`). **All 36 pictures are byte-identical to the fresh IDEs' of
`s5-tests2`, tblaunch's and tblaunch64's, and to the shipped IDE's**; the counts that equal the docs files are the
cold runs' (1, 3, 2; exit 30).

| | glyphs | code-menus | debug-menus | the set |
|---|---|---|---|---|
| three cold runs (`s5-tests2`, tblaunch, process start to exit) | 156.5 s | 16.9 s | 25.2 s | 198.6 s |
| one IDE (`set1`, tblaunch) | 155.5 s (from start) | 15.0 s (from Close Project) | 23.2 s (from the click) | 194.2 s |

A switch costs about 1 s where a cold IDE costs about 3 s (start to settled, and its exit), so two switches save about
4 s. **The time is in the capture loop**: the glyphs' 27 pictures that never equal their docs files cost 5.5 s each
(150 of the set's 194 s). With the docs pictures retaken on the current IDE, each would cost about 1.1 s; until then
the loop's cost (Next) is what to shorten, not the IDE's start.

`s5/checks.sh` now runs `s6/switch.js` and `s6/setups.js` on both exes and compares each phase's pictures with the
fresh IDE's runs before it and the shipped IDE's (`ck-sw-*`, `ck-set-*`).

**A project that crashes the compiler** (the owner: the IDE restarts the compiler two more times, then goes to Safe
Mode, a target beside win32 and win64 where the compiler is disabled, with the compiler's crash diagnostics; the
remedy is to close the project and go on with the next). The page's code (`main.js`, BETA 1010): when all four
connections drop with no close of its own, it pushes the time on `autoRestartHistory` and restarts the compiler from
memory ("restarting from MEMORY"); at the fourth entry within 60 s (seen after 3 crashes when switching from another
project: the page's own end of the old compiler, after `closeProjectNow` cleared the list, likely is the first) it
sets `buildConfigSelector` to `nocompile`, says
"Compiler crash loop detected.  Restarting in SAFE mode." and starts a compiler with `--nocompile`
(`CreateCompilerInstance(True, "win32", True, ...)`), which never finishes a compile, so **no `settled` comes**; once
the project has loaded, the Safe Mode dialog ("twinBASIC SafeMode is designed to give you access to the file system of
your project ...", OK). **Safe Mode outlives Close Project**: `closeProjectNow` clears `autoRestartHistory` but not the
target, and `loadProject` keeps `nocompile` (it applies the project's last target only when not in Safe Mode), so the
next project would open in Safe Mode too. The target has to be set back as the toolbar's list does (its `change`;
with no project open it starts no compiler).
- **`s6/switch-lib.js`** (a library of `lib`: `(await tb.require('switch-lib.js'))(lib)`): `closeProject`,
  `openProject(folder)` (waits for `settled` or `buildConfigSelector.value === 'nocompile'`; reports `safeMode`, the
  crashes, the dialogs), `leaveSafeMode(arch)` (each dialog with an OK closed as it comes to the top, the "Please
  wait..." progress waited out, until the Safe Mode dialog; File > Close Project; the target set back). `setups.js`
  uses it: a setup whose project goes to Safe Mode is left out (exit +100) and the next goes on.
- **The crash, simulated** (the owner's choice; no crash diagnostics): **`s6/crash-inject.mjs <run>`** follows the
  run's `tbide.log` and, between the script's `inject: crash on` and `inject: crash off` lines, ends each compiler
  (TerminateProcess by pid) at its first `compilationStarted`, sparing Safe Mode's (`CreateCompilerInstance`'s third
  argument). A kill 800 ms after the start came too late: the sample compiles in about 10 ms and had settled.
- **`s6/crash.js`** (run `cr3`): the code chapter (4 pictures); Open Project on a staged sample with the injection on:
  3 compilers ended, 2 restarts, **Safe Mode 2.7 s after the click**; the remedy 0.4 s (the Safe Mode dialog's OK,
  Close Project 90 ms, the target back to win32); Open Project on the debugging project, settled 1.0 s after the
  click, its 4 pictures **byte-identical to a fresh IDE's and the shipped IDE's**. The crash loop's message never
  reached the top (the progress, then the Safe Mode dialog, were above it). The relay names the first two ends "its
  last connection closed, and it has exited" and the third "the page ends it": the page's switch to Safe Mode kills
  the dead compiler again, and that taskkill reaches the relay first, so the relay's crash count is a lower bound.
  `checks.sh` runs it on both exes (`ck-crash-*`).

**The check set in parallel** (the owner: no check needs the machine alone; `b6b8a16`): `checks.sh` starts its checks
as background jobs, `J` at once (default 8), the longest first, each IDE on its own tbbroker desktop (the broker makes
a launch wait while its slots, 32, are taken), and compares the pictures once all have ended. **On `s6-build1` the
whole set took 406 s** (sequential it was about 45 minutes before stage 6's scripts were added); a run took about as
long as alone (glyphs 162 s against 156 s), and 3-run-check (1137/1137), json-same, compile-check and s4b-suite
passed beside the IDE runs. Every picture equals the shipped IDE's but one per exe: `Menu_Window_PanelLayouts`
(tblaunch64's dark, tblaunch's light) differs by 1 pixel by 1 level at its right edge after the loop's 7 captures.
That picture settles slowly (the shipped IDE needed 4-5 captures to match its docs file, alone): under load the
fixed gaps ran out first. It is the capture loop's matter (12.3: wait for the page to be quiet rather than for fixed
gaps), not the host's.

## 24. The capture loop, measured and shortened (2026-10-19)

**Measured** (`s6/settle-lib.js`, through a capture hook in shoot-lib, `setCapture`; `s6/settle-sub.js`: the 14
submenu pictures, Menu_File, Menu_Help, the menu bar and Links; `s6/settle-gly.js`: the 28 glyphs; build `s7-build3`;
the reference is the shipped IDE's pictures of `s7-tests3`, copied to `out/ref-s7`). Each shot is set up as before;
then, in place of the loop, the page is captured back to back for 6 s (24-56 ms a capture) while a MutationObserver
(the document and every shadow root) and a requestAnimationFrame counter run in the page.
- Alone (`st-sub1`, `st-gly1`) and under load (6 IDEs at once, both exes, `st-l-*`): 194 shots, about 35,000
  captures. **Every picture is final at its first capture** (1-3 ms after `quiet()`, the cut-out and two frames), and
  **no DOM mutation** came in any shot's 6 s but one (a childList in `#compilerLicence` at 197 ms, outside the clip).
- The one exception: **one pixel, by one level**, at x = width-2, y = 276 (the shadow of the submenu's bottom-right
  corner, outside its edge), in Window > Panel Layouts and Window > Keyboard Shortcuts, both themes. It wobbles
  between two values with no DOM change: some runs hold one value for all 6 s, some flip back and forth. This is the
  `Menu_Window_PanelLayouts` difference of `s6-tests` and `s7-tests3`.
- So **a page-side "quiet for N frames" signal (12.3) is not needed for still shots**: nothing moves in the DOM while
  they are taken, and the one thing that does change is below the DOM. The waits that matter come before the capture
  (the menu open, the hover, the theme's images) and are DOM waits already.
- shoot_docs's 1 s rest and its gaps (150 to 1500 ms) waited on nothing: a picture that equals its docs file cost
  about 1.1 s, one that never does 5.5 s.

**The loop now** (shoot-lib `plainCapture`; shoot_docs's kept as `docsCapture`): captures back to back until two
agree or one equals the docs file. A picture that agrees but is not the docs file is kept at once, unless it is within
the wobble of it (`nearPng`: at most 4 pixels, each by at most 2 levels): then captures go on, `CAPTURE_GAPS` apart,
until one equals the file or 5.5 s have gone. `decodePng` is a pure-JS PNG decoder over DecompressionStream, so the
runner and `node-tb.mjs` decode alike; it equals the docs repo's `decodePng` on 287 files.
- Gaps there, not captures back to back: with 100 ms gaps tblaunch never reached the docs file's Panel Layouts in
  5.5 s (36 captures, both exes, `s8-tests`). With the gap ladder, 2 runs of 4 had all 14 submenus (`gap1`). A forced
  re-raster between retries (the cut-out off and on) gave 3 of 4 (`rr1`) and was not kept: one run held the other
  value through 25 re-rasters. The shipped IDE needs 6-7 captures for that picture.

**The check set on `s7-build3` with the new loop** (logs `experiments/webview-ide/s8-tests2`): every check passes,
and **all 552 picture comparisons are byte-identical** (344 against the shipped IDE's, 208 against the fresh IDEs'),
Panel Layouts too this time. 3-run-check 1137/1137, json-same 24/24, s4b-suite 0 failures, ide-refusals both exes.

| tblaunch, under the parallel set | `s7-tests3` | `s8-tests2` |
|---|---|---|
| glyphs (28) | 161-173 s | 15 s |
| no-project (18) | 91 s | 10 s |
| submenus (14) | 45-51 s | 18 s |
| setups (36, three projects) | 223 s | 37 s |
| switch (60) | 353 s | 33 s |
| the parallel set | 484-667 s with s4b-suite | 161 s |

**s4b-suite** passed alone on `s7-build3` (`s8-s4b`, 22 of 22, 6.5 min). Its failures in `s7-tests3` (`burst32`,
`ok32`, earlier `form32`) were its fixed timers under 8 IDEs at once, not the relay fix (`422a601`). `checks.sh` now
runs it alone after the parallel set, beside the picture comparisons: 343 of the set's 504 s. It is now the set's
long pole; porting it to the runner's events is open (the user's word first, 12.1 and section 20).

**Where a project switch's time goes** (12.4's item 3, a compiler started ahead of time; `ck-set-tblaunch`'s
`tbide.log` in `s8-tests2`, the code chapter's Open Project): from the click to settled 1.8 s, of which
- 22 ms to `CreateCompilerInstance`, then **333 ms from the compiler's start to its port** (667 ms for the IDE's first
  project, 872 ms for the no-project compiler at the IDE's start);
- 0.4 s of package uploads on the root channel (`GetPackageData`: VBA 0.8 MB, VBRUN 0.2 MB, VB 3.8 MB, the host's
  reads 5-94 ms each);
- **0.8 s with nothing on the wire the relay logs** after the last package, until the fs connection: the compiler's
  own load of the packages and the project;
- 0.23 s from the fs connection to settled.

A compiler started ahead of time would save the 333 ms a switch (about 18%) and about 0.7 s at the IDE's start; the
rest is the compiler's work, driven by the page. With the pictures now cheap, a setup in one IDE costs about 2 s of
switch and its shots; a docs retake of N setups would save about N/3 s. **Not built**: a small payoff for a change
in `HostState` (guess the variant, start it, hand it over at `CreateCompilerInstance`, end it when unused). The
owner's word decides.

**The owner's word on 24's open points (2026-10-20):** a compiler started ahead of time is wanted, later, not now;
s4b-suite is to be ported to the runner's events (done, below); the capture loop was offered to tbdocs-10 and goes
into shoot_docs with the deferred BETA 1010 retake, which serves as its settle run on the shipped IDE.

**s4b-suite on the runner** (`00174de`): each scenario is `s4b/scenario.js`, named in `<--out>/scenario`. It waits for
the first round settled and the licence answer (`root push KeyValidationResult`), acts, waits for its own event (the
round settled with the edit's problems, the build's verdict, stopped_execution, the NATIVE EXCEPTION console line, the
next compiler's settle), then for 0.5 s with no relay event; the page's console goes to events-check.mjs as a
`script: page console:` line. Only Safe Mode keeps a fixed wait (1.5 s quiet after its compiler's fs tree and version:
no event can show that no round comes; superseded 2026-12-11, as are the other quiet waits here: NOTES.md, "The s4b
scenarios wait for no silence"). The form scenario captures the page until it is unchanged for 1.5 s, with and
without `--no-relay`. The suite packs its own projects (`out/<tag>-proj`), so it runs in the parallel set beside
ck-events. Alone 2 min 14 s, 0 failures (`s9-s4b-r1`), where the timers took 6.5 min; in the set 182 s.

**launcher-re 21's review of stage 5** (`7679d04`, 2026-10-20): not yet "land", four fixes, all in `021fc46`:
1. RelayEvents: a followed compiler whose connections all closed and which still runs after ORPHAN_CHECKS (5 s) now
   ends (`compilerEnded`, "its connections all closed, and it still runs"); one whose connection opens again before
   then is followed on, and a round that was done restarts its settle timer. A round whose compiler ends first gets
   `compilerEnded` and no `settled` (documented).
2. HostForm: the IDE page's WebView2 process failing ends a script run (exit 1, "the IDE page's WebView2 process
   failed (the render process exited)").
3. HostForm: the page's Exit (File > Exit, `--buildAndExit`) during a script run is exit 4, not 0 ("the page exited
   before the script ended"); s4b-suite's build scenario takes 0 or 4.
4. RevStop posts `modelStopped {where, error}`; the bootstrap's `waitFor` on a relay event rejects once it has come.
The minor ones too: `waitFor`'s timeout sleep is woken when the wait ends (a `wake` op; `HostFiles.Cancel`), no or an
Infinity timeout waits for ever, a timer that cannot be set fires at once through Later; `writeFile` refuses data that
is not a string; `FileUrl` percent-encodes as encodeURI; `Under` with a drive root; a failed post to the runner page
is logged. The contract draft says the script is trusted code (not sandboxed) and names `tb.on`, `tb.script`,
`tb.out`, `tb.readDirs`, the events' members, `round` from 0, answerDialog's multi-select form and queue, exit 4.
`s6/runner-edges.js` checks writeFile's refusal, the timeouts and the crashed page (`Page.crash`: exit 1); checks.sh
runs it on both exes. Not exercised by a check: the orphan paths (a compiler alive with no connection, a reopened
connection) and `modelStopped`.

**The check set on `s9-build1`** (the review fixes; logs `experiments/webview-ide/s9-tests`): everything passes,
552 of 552 pictures byte-identical, s4b-suite 0 failures inside the parallel set, ck-edges both exes; **195 s** for the
whole set (504 s in `s8-tests2`).

## 25. The settle timed by arrivals (2026-10-20)

**After contract 13 landed** (main `f0c1104`, build `out/s10-build1`), the check set (logs `s10-tests`, 275 s) passed
but two: json-same's "run probe json" (`stoppedExecution` 1 against 2; 24/24 on the rerun, `s10-rerun`) and
s4b-suite's **burst32**, which had failed the same way in `s7-tests3`: the live relay logged 3 compile rounds where
events-check, applying the same rule to the run's `--wire` capture, read 4 (round 1 settled with 57 late publishes
live, 12 by the capture). The suite now waits on events, so its old timers were not the cause.

**`s10/burst-stress.sh <build> <tag> <N> [J]`** runs the burst scenario N times, J at once, both exes in turn, each
checked by events-check: on `s10-build1` **2 of 16 failed** (`bs-old`).

**The cause.** Relay sends a batch of whole compiler frames to the page, then hands its messages to the event model
(`EventsAfterSend`). The model's rule took its times from `CompileDone`, that is `Proc.NowTicks()` when it read each
message, while the capture's oracle times each message by its batch's `--wire` line. Under load the model can take a
while over one batch: in `bs-new-3` round 1's three publishes came in one batch (one capture line, the page had them
together), and the model read the first at 9001.5 ms and the other two at 9181.5 ms (the runner's posts to its
WebView2, 8 IDEs on the machine). Done was 180 ms late, so the quiet time to the next compilationStarted (193 ms by
the capture) was 12 ms live: no settle, and the round ran on. The `WM_TIMER` behind the settle is served late under
load too. (`EC_TIMELINE=1 node events-check.mjs ...` prints the capture's timeline as the rule reads it.)
- A first fix, settling on the next start or publish once the quiet time had passed but still timed by
  `CompileDone.SettleQuietMs`, made it worse (`s10-build2`, `bs-new`: 6 of 16): it is the times, not the timer.

**The fix** (`Sources/Ide/Relay.twin`, `Sources/Ide/RelayEvents.twin`; `CompileDone` unchanged, Session's settle as
it was):
- Relay stamps each compiler batch (`Proc.NowTicks()`) as its `--wire` line is written, and gives it to the event
  model for each of the batch's messages: `RelayEventTicks()` (a page message: when it is read).
- RelayEvents keeps the settle's quiet time itself (`trQuietFrom`: the arrival of the message that made the round
  done, or of its latest late publish; `QuietMs`). The settle timer starts with what is left of SETTLE_MS, and a
  start or a publish that arrives once the quiet time has passed settles the round first (`SettleIfQuiet`), so the
  timer's lag does not move a round either.
- A probe: Relay logs "the event model entered again" / "compiler bytes forwarded inside the event model" if a
  runner post ever pumps messages into the relay while the model reads a batch (its batch queue is the module's).
  None in 40 stress runs.

**Results** (`s10-build3`): `bs-b3` **0 of 16**, `bs-b3b` **0 of 24**; the check set (`s10-tests3`, 283 s): smoke,
self-test, ide-refusals both exes, harness-defaults, compile-check, json-same 24/24, 3-run-check, s4b-suite 0
failures, events, links, the console probe, ck-edges; every picture comparison byte-identical but the Panel Layouts
and Keyboard Shortcuts shadow pixel (x = width-2, y = 276, by 1; section 24's wobble below the DOM), 3 of 28
submenu comparisons this time.

## 26. `tb.page` and `tb.ide` (2026-10-20)

The user's word: conveniences in `tb`, nothing removed, **layered namespaces and no top-level aliases**, the rarer
helpers when a script needs them. The draft (`webview-ide-tb-api-draft.md` in the shared notes) was approved as it is.

**Built** (JavaScript only, no host op): `experiments/webview-ide/s5/tb-std.js` (381 lines), a function body over
`tb`.
- `splice-bootstrap.py` replaces the bootstrap's `// @TB-STD@` line with it, wrapped `((tb) => { ... })(tb);`, so it
  is in `Runner.RunBootstrapHtml` (Runner.twin, generated) and runs before the script. `s5/node-tb.mjs` runs the same
  file over its own `tb`, so a script on them runs unchanged against the shipped IDE.
- **`tb.page`**: `setViewport({width, height, scale})`, `rect(sel)`, `waitForSelector(sel)`, `snap(rect)` (out to
  device pixels, inside the viewport), `mouseMove`, `parkMouse()`, `click(x, y | sel, {button, count, ctrl...})`,
  `key(name, {ctrl, shift, alt, meta})` (Escape, Enter, Tab, arrows, F1-F12, letters, digits...), `type(text)`,
  `frames(n)`, `addStyle(css, {id})`, `quiet()`, `captureScreenshot(path?, {clip | selector, snap, format,
  stable})`.
- **`tb.ide`**: `command(id)`, `theme()`/`theme('dark' | 'light')`, `menu(name[, item])`, `menuItems({sub})`,
  `closeMenus()`, `dialogs()` (`{title, text, width, height}`), `waitDialog(title)`, `closeDialog(caption)`,
  `resetUi()`, `target()`, `setTarget(name)`, `projectName()`, `settled({since, timeout})` (rejects in Safe Mode),
  `problems()`, `closeProject()`, `openProject(path)` (`answerDialog` and File > Open Project; `{settled}` or
  `{safeMode}`), `editorTabs()`, `closeTabs({keep, discard})`, `openFile(file, {line, column})`, `revealed()`.

**Proof:** `s5/links.js` on them (227 lines to 86, 35 of them shoot_docs's PAGE_DEFAULTS), `s5/events.js`
(`tb.ide.settled`, `command`, `problems`), `s6/switch.js` (`closeProject`, `openProject`, `closeTabs`, 76 to 56);
shoot-lib's generic helpers are one-line wrappers over them (173 lines out), and switch-lib's open, close, target and
dialogs are `tb.ide`'s. Build `out/s11-build1`. The check set: `s11-tests` all but `ck-crash-tblaunch64` (exit 1: the
File menu did not open 5 s after leaving Safe Mode, while the page restarted its compiler for the target set back;
that run reached Safe Mode after 1 crash in 4.9 s, not the usual 3); **`s11-tests2` (226 s) everything passes**,
crash.js exit 3 on both exes; 552 picture comparisons byte-identical but the shadow pixel (1 a run, Panel Layouts).

**For launcher-re 21:** CONTRACT 2.8 names `tb`'s members; the proposal is that `tb.page` is contract as the
primitives are, and `tb.ide` in its names, its behaviour following the IDE build it runs against.

## 27. shoot_docs's setups on the runner, first batch (2026-10-20)

The user's word (2026-10-20 night): the survey's tier 1 (`webview-ide-setups-survey.md`), one setup per commit, each
on `tb.page`/`tb.ide`, byte-identical to the shipped IDE's pictures, and a stop at the first setup that needs
shoot_docs's annotation or compositing.

**Ported** (each `s5/<setup>.js`, staged by `s5/stage-sample.mjs --setup <setup>`, in `s5/checks.sh` with its oracle
and comparison):

| Setup | Commit | Script | Stage | Pictures | Against the shipped IDE's | Against the docs files |
|---|---|---|---|---|---|---|
| code | `e02e44f` | code.js | `code` (sample + test/shots/code) | 6 | 6 identical, both exes | 0 (text 1 level; the toolbar's icons up to 41: redrawn since BETA 1005) |
| sample9 | `200fd95` | sample9.js | `sample9` (the install's Sample 9, exported) | 2 | 2 identical | 0 (1 level) |
| project | `d6a6e82` | project.js | `helpdemo` (test/addin/helpdemo) | 9 | identical, but for the raster wobble (below) | 2 (llvmdoc2) |
| splash | `d7b8203` | splash.js | `helpdemo` | 2 | 2 identical | 0 (up to 11) |
| settings-symbols | `dbc63e9` | settings-symbols.js | `settings-symbols` | 2 | 2 identical | 0 (up to 34) |
| settings-fusion | `16504bf` | settings-fusion.js | `settings-fusion` | 2 | 2 identical | 2 |

**Stopped at sample6:** two of its three pictures (`ccGridButtonImage`, `22660f54-...`) are `annotatedPanelShot`s,
drawn over with shoot_docs's annotation (lib/shot-annotate.mjs). Porting annotation is the user's decision.

**What was added** (JavaScript only; Runner.twin re-spliced):
- `tb.page.text()`: the page's visible text, shadow roots and shown text boxes included (shoot_docs's `textOf`).
- `tb.ide.dialogs()` gives `x` and `y` too (a dialog's box, for its picture).
- shoot-lib: `atSize`, `toolbarRect`, `editorPanelRect`, `buildConfiguration` (the toolbar's list changed as a person
  does, a change event even for the same value, which restarts the compiler), `codeLines` (shoot_docs's, `bare`,
  without annotation, anchors or hover), `SAMPLE_FILE`; the dialogs' `TOP_MODAL`, `dialogStill`, `dialogBackgrounds`,
  `dialogShot`, `inDialog`, the tooltip replica (`tooltipOn`, `tooltipShotTake`), `prepareProject`, `DEMO_FILE`;
  Project Settings' `settingPart`, `nameUserAsUser`, `settingsShot`, `LIBRARY_REFERENCES`; `shootAll` takes `once`
  shots in the dark pass only (the services tooltip: shoot_docs keeps no light file of it, its light picture being
  the dark one).
- `nameUserAsUser` scrubs the folder after `\Users\` where shoot_docs scrubs `os.userInfo().username` anywhere: a
  script cannot read the user name. Same pictures here.
- stage-sample: `code`, `sample<n>` (Lane.exportSample), `helpdemo`, `settings-<variant>` (startSettings, the form
  taken out but for webview2).

**The raster wobble** (`s6/dialog-settle.js`): About (scaled to fit, `transform: scale(0.982)`) and IDE Options
(both on a 40 px box-shadow) change by 1 to 3 levels while still, in the shipped IDE as under tblaunch: IDE Options is
one picture at 180 ms after its blur, another from 340 ms to 2.2 s, a third by 4.2 s, the same in two runs, and About
flips now and then. Nothing in the page changes meanwhile (no DOM or shadow DOM mutation, no image load, no 2D canvas
draw), and a fresh render (`captureBeyondViewport`) moves the same way: it is below the page, as plan 24's shadow
pixel, only larger. Two runs of the shipped IDE differ from each other so. `checks.sh`'s comparisons now say how
many of the differing pictures are within 3 levels; such a difference is counted, not a failure of the host. A
deterministic picture of these two would need the compositor's settling, not the page's (open).

**What shows behind a dialog's edge:** a dialog at a fractional position puts a 1-pixel sliver of the page behind it
into the clip (snapOut rounds out): LibrarySymbols' top row and the splash's bottom-left corner pixels (4 of them, by
up to 28) change between runs, on either side, with what the page behind shows. Seen only in the full set, never
alone; also shoot_docs's.

**The settings dialog under load** (`da39a71` and the fix after it): in the full set tblaunch64 and then the shipped
IDE took LibrarySymbols before the compiler had answered (OLE Automation's symbol "...", the Forms package still
"WinNativeForms Package"): 500 ms of quiet is not enough there, in shoot_docs too. `settingsShot` takes `ready`;
`referencesAnswered` waits until no `.referencesListColSymbolInner` reads "..." (the page writes that until its
`librarySymbolRequest` is answered; the first try looked at `.referencesListColSymbolOverride`, the override line).

**The check set** (build `out/s13-build2`, the branch's sources): `s12-tests` first (on `s12-build1`, before the
batch: all pass, 549 of 552 identical, the 3 others the Panel Layouts shadow pixel); `s13-tests` (the settings dialog
half filled in, and 3-run-check's "Folder already exists" under %TEMP%, crash.js on tblaunch64 "the program would
not end": both known races, passing on the rerun); **`s13-tests3` (300 s): everything passes**, crash.js exit 3 on
both exes; **586 of 594 picture comparisons byte-identical**, 7 of the other 8 within 3 levels (Panel Layouts' shadow
pixel 4, About 2, the splash light 1) and the splash's 4 corner pixels.

## 28. shoot_docs's setups on the runner, second batch (2026-10-20)

The user's word (2026-10-20): annotation is skipped for now (sample6 waits); port projects-start, projects-refs,
community and codelens, one setup per commit, byte-identical to the shipped IDE's pictures. None needs annotation or
compositing, and none needed anything new in `tb.page`/`tb.ide` or shoot-lib: **nothing was added to tb-std.js or
shoot-lib.js** (no re-splice; build `out/s14-build1` is the branch's sources).

| Setup | Commit | Script | Stage | Pictures | Against the shipped IDE's | Against the docs files |
|---|---|---|---|---|---|---|
| projects-start | `2b3c83f` | projects-start.js | none | 2 (Failed_To_Load) | 2 identical, both exes | 0 (2 levels: BETA 1005's) |
| projects-refs | `73a913f` | projects-refs.js | `projects-refs` | 2 (References_Detail) | 2 identical (see the flake below) | 0 (up to 34: redrawn since BETA 1005) |
| community | `1b8990a` | community.js | `helpdemo` | 4 (Licence_CommunityEdition, Services_Limited) | 4 identical, but for the status bar flake below | 4 when the status bar is 25 px |
| codelens | `cef9f16` | codelens.js | `codelens` | 4 | 4 identical, both exes | 0 (text 1 level) |

stage-sample gained `projects`, `projects-refs` (shoot_docs's stageProjects: the template icon as AppIcon.ico,
project.exportPath a tool folder, and for refs Microsoft Scripting Runtime's symbol SR and a missing Charts Library)
and `codelens` (the fixture as it is). Notes: projects-refs waits for Project Settings to open by itself and cancels
it; community scrubs the user name as plan 27's `nameUserAsUser` does (its `clearUserFromConsole` looks for
`\Users\` in the page text: a script cannot read the user name), and its restart is a real click on `#restartIcon`
retried until `g_CurrentCompilerProcessId` changes (one tblaunch64 run saw no restart in 60 s: the click came to
nothing); its Services_Limited holds the page's `fs.connect` as shoot_docs does (`3ca5dd9`).

**Two flakes, both below the host** (the shipped IDE has them too):
- **The status bar is 24 or 25 px high, random per run and sticky for it** (y 854+24 or 853+25; six IDEs started at
  once gave 25, one alone 24; a viewport change does not undo it). The community badge pictures are 300x48 or
  300x50, the docs files 50. One run's three IDEs can disagree (`s14-tests3`: the shipped IDE 24, both exes 25), and
  checks.sh then reports community's 4 pictures per exe different. Open: the comparison could ignore a size
  difference of this kind, or the page's layout be settled to one state.
- projects-refs: in one run of tblaunch64 (`s14-tests2`) the library list was taken with "..." in the symbol column
  though `referencesAnswered` was true; the next run was identical to the shipped IDE's. A stronger wait (no row reads
  "...") never became true, even in the shipped IDE, so it was not kept.

**The check set** (build `out/s14-build1`; logs `s14-tests`, `s14-tests2`, `s14-tests3`, the last the one to read):
everything passes but 3-run-check (the known IDE-copy race); picture comparisons 603 of 622 byte-identical: community's
8 (the status bar flake), the splash's 2 corner pixels, and 9 within 3 levels (the raster wobble: Panel Layouts'
pixel, About, IDE Options).
