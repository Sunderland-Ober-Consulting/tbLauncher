# What the twinBASIC IDE page expects from its native host (BETA 995)

Purpose: the interface a reimplemented launcher/host (the role of `twinBASIC.exe` + `bin\twinBASIC_ide_win32.dll`) must provide to host the shipped IDE page unchanged in WebView2.

## Sources and conventions

- Install: `%USERPROFILE%\Desktop\twinBASIC_IDE_BETA_995` (highest `n` on the Desktop; `ide\build.js` says `twinBASIC IDE BETA 995`). Page = `ide\main.htm` + `main.js` (1,253,964 B, one line) + `main2.js` (7,572 B) + `build.js`. `toolWindow.js`, `toolWindow.htm`, `websocketWorker.js`, `liveBackupWorker.js` are not referenced by the live page (section 1.6).
- **Offsets** are JS string indices (what `String.indexOf` returns), as in `PROTOCOL-client.md` ("PC" below); `main.js@N` unless another file is named. Protocol content (frames, opcodes, URL paths of the four compiler channels) is **not repeated**: see PC section 1 (URLs), 3 (messages).
- Evidence tags: **[page]** read from the scripts (scope analysis with acorn: every identifier read but never declared in `main.js`+`main2.js`+`build.js` was listed; every `hostAppObject.<x>(...)` call was extracted from the AST), **[capture]** seen in `.claude/launcher-re/probe/run*.sock` (23 captures, 791 HTTP requests), **[strings]** from `twinBASIC_ide_win32.dll.strings.txt` / `twinBASIC_win32.dll.strings.txt` (the shell DLL there is byte-identical to the install's: same SHA-1), **[registry]** read on this machine (names and sizes only, no secrets printed), **[decomp]** `appendix/core_xref.c`, **[inferred]** not directly observed.
- Helper scripts (scratchpad, read-only analysis): `q.mjs` (offset queries), `freevars.mjs`, `callsites.mjs`, `groupsites.mjs`, `urls.mjs`, `cssurls.mjs`, `allhttp.mjs`, `statuses.mjs`, `mainhtm_check.mjs`, `httpraw.mjs`.

---

## 0. Conclusions at a glance

1. **One host object, 60 members, one async proxy.** `hostAppObject = chrome.webview.hostObjects.hostAppObject` (`initHostAppObject` @967691, assignment @967796; the `var` is @964640). Never the `.sync` proxy, never `window.external`. Every call returns a Promise; `promiseCefWrapper` (@462989) returns it unchanged under WebView2. Of 134 call sites in `main.js`/`main2.js`, 60 consume the result (`.then`/`await`); 27 of the 60 members are never awaited (fire-and-forget).
2. **Host -> page traffic is 10 string tokens** through `chrome.webview.addEventListener("message", ...)` (@1095600), plus **two page globals the host calls by name** (`inProcessConnect` @1024583 for the in-process/TBA mode, `TestLatencyResult` @461070, a dead developer hook). Those two and `hostAppObject` are the only page identifiers that occur in the shell DLL's strings (exhaustive match against all 1,830 top-level names).
3. **`chrome.webview.postMessage` is unreachable** in BETA 995: its 5 `main.js` sites (@1146468, @1147179, @1147316, @1147472, @1147606) sit in a tree-view class that is only constructed with an `isToolWindow` flag, which only the unreferenced `toolWindow.js` passes. The legacy "tool window in a native window" path (`PostMessageToToolWindow`, `createToolWindowComms` @28634, non-string web messages) is dead code.
4. **No injected globals under WebView2, no URL or query parameters.** The names the page reads but never defines are DOM `id`s, CEF-only natives, and a few stray reads (section 1.5). The only URL input is `<base href="/{PASSKEY}/">` in `main.htm`.
5. **HTTP: everything the page requests is a plain GET of a file under `<install>\ide\`**: 26 distinct files plus `/favicon.ico` in 23 captured sessions (621 requests to the page server: 598 x 200, 23 x 404 for the favicon; no POST/HEAD, no XHR/fetch to the server). The one dynamic thing is `{PASSKEY}` in `main.htm`. A virtual-host folder mapping can serve the files but **not unchanged**: the `<base>` path, the `ws://` target from an `https` origin and the `//` in Monaco's paths each need a probe (section 3.4). Cheapest faithful choice: spawn `bin\twinBASIC_win32.exe --ide=<pid>` exactly as the original does.
6. **All persistence goes through the host**: settings, project state and recents in `HKCU\Software\VB and VBA Program Settings\twinBASIC_IDE\...` via `SaveSetting`/`GetSetting`; window rectangle is saved by the host alone (the page never sees it). The **compiler itself also reads `LicenceKey` from that same registry key** (CLI verbs), so the layout is a compatibility requirement.
7. **Hazard for a tB host**: value-returning methods must be on a non-deferred `AddObject` (`UseDeferredInvoke:=False`) and then **must not call back into the WebView2 control** (deadlock, per the repo's Re-entrancy tutorial); several of the 60 members (`ForceFocus`, `OpenDevTools`, the web-panel family, window changes) need the control. They must defer through the message loop.

---

## 1. The host interface the page uses

### 1.1 How it is obtained, calling convention, failure behaviour

- `initHostAppObject(cb)` @967691 runs first in `window.onload` (main2.js@3595): `if(!chrome.webview) hostAppObject=cefGetHostAppObject(); else hostAppObject=chrome.webview.hostObjects.hostAppObject;`. The object must exist when `onload` fires, so `AddObject("hostAppObject", ...)` must precede navigation. **[page]** The name `hostAppObject` is also a UTF-16 string in the shell DLL (@0x110f98, next to `\bin\twinBASIC_win32.exe` and ` --ide=`) and the class is `THostAppObject` (@0x143514). **[strings]**
- **Async**: the page `await`s or `.then`s 60 of the 134 call sites (marked "await" below) and ignores the result of the others (27 members are never awaited: `Shell`, `Exit`, `CloseWindow`, `Min/Max/RestoreWindow`, `DragFormStart`, `ForceFocus`, `OpenDevTools`, `SetWindowTitle`, `ChangeWindowSetting`, `AddRecentsList`, `RemoveRecentsList`, `SaveProjectMetaState`, `ShowIDE`, `HideIDE`, `ideToForeground`, `PostMessageToToolWindow` and the nine web-panel members). Methods that return values must run on a non-deferred `AddObject`.
- **Arity**: all members except one are called with at least one argument, a dummy string (`"ignore"`, `"ignoreMe"`, `""`) where nothing is needed; **`GetOSTextScaleFactor()` is called with none**. Implement every member to accept 0..n arguments (an `Optional`/`ParamArray Variant` signature) and resolve names case-insensitively (the page mixes `ideToForeground` with `ShowIDE`).
- **Failure**: a rejected call becomes an unhandled rejection. The `window.onunhandledrejection` handler (main2.js@507) ignores a reason that is not an `Error`; for an `Error` it either writes to the debug console and POSTs to `https://twinbasic.com/notify` (@667384) when `reportIDEerrorsToDebugConsole` is true, or shows `alert("IDE startup failure ...")` and calls `hostAppObject.CloseWindow("ignore")`. The flag is declared `false` (@628937) and **set only by `startNow()` (main2.js@6147), which runs only when no project is on the command line** (or the command line is bad). So in a session started with a project path, as the test harness does, one rejected host call (or any unhandled `Error` rejection) shows the alert and closes the IDE. **No member may throw.**
- **Order**: calls from one script are processed in order; the page relies on it (`SetAdditionalWebview2UserAgent` before `SetAdditionalWebview2Url`; `SaveIDESetting` last-writer-wins).
- **Values**: strings are BSTR; the page passes JS Booleans/Numbers (`CreateCompilerInstance`, `ChangeWindowSetting`, `SaveIDESetting("NEWYEAR_JAN2026_1", 1)`); binary results are accepted as `ArrayBuffer` **or** a number array **or** (for package and project data) a base64 string (`HostReadFileData` @572702, `HostGetProjectData` @573235, `GetPackageFileData` @977416). The real host returns **base64 text** for package data: lengths in the capture equal `ceil(n/3)*4` of the file size exactly (VB package 2,836,413 B -> 3,781,884 chars), i.e. standard base64, padded, **no line breaks**.

### 1.2 The 60 members

Tier = first need: **a** headless compile (as native capability), **b** page loads/connects/compiles, **c** everyday use, **d** rare/dead (section 6). Offsets are call sites (`main.js` unless stated). "await" = result used.

**A. Compiler and process**

| Member | Offsets | Args as used | Returns as used | When / purpose | Tier |
|---|---|---|---|---|---|
| `CreateCompilerInstance` | 1023256 (`createCompilerInstance` @1023036) | `(isMain Bool, arch "win32"/"win64", noCompile Bool, dep Bool, laa Bool)` | await: root **port** (Number); `0` = failure (page just hides its progress box, nothing retries). `8075` is rewritten to `9015` (@1023299) | first project load (`ensureWebsocketConnected` @1032868), every compiler restart, `isMain=false` for import-from-project (@1047004) | a |
| `GetCompilerPassKey` | 1023498 | `("ignore")` | await: **passkey** string `{GUID}` (38 chars, braces) of the instance just created | straight after the above; stored in global `compilerPassKey` | a |
| `Shell` | 596333, 744399, 744563, 744725, 744876, 745036, 1058122 | `(commandLine String, show 0/1)` | not used | `cmd.exe /c start "link" "<url>"`, show=1, for Help-menu links and VIP-logo clicks; **`taskkill /PID <compilerPid> /F`, show=0, to end a compiler** (`forceTerminate` @1058055) | a (taskkill), c (URLs) |
| `AllowCompilerProcessToSetForegroundWIndow` | 529398 | `("ignoreMe")` | await, value unused | before `continue`, `ignoreAndResumeNext`, form Preview and root `Shell` (@175818, @176160, @529898, @727141, @1059752): lets the compiler/debuggee take the foreground. **Must resolve** or F5 stalls | b |
| `Exit` | 156823, 591102, 1046297, 1095997 (1086076 is CEF-only) | `("ignore")` | - | end the process: after `WINDOW-CLOSE` and a safe close, licence refusal (@591102), `--buildAndExit` after BuildCompleted (@1046248; the exit code is not chosen), TBA recovery (@156823) | b |

**B. Paths, lists, files**

| Member | Offsets | Args | Returns | When / purpose | Tier |
|---|---|---|---|---|---|
| `CreateCommonFolders` | 967908 | `("packages\|themes\|locale\|addins\\win32\|addins\\win64", "%APPDATA%\\twinBASIC")` | await: root path with env vars expanded **and a trailing `\`** (capture: `C:\Users\<u>\AppData\Roaming\twinBASIC\`); creates the sub-folders. Stored as `commonFolderRootPath` and sent in StartCompiler / LoadAddins (PC 3.1) | first host call of the session | a |
| `ExpandCommonPath` | 968425 | `("packages", "%APPDATA%\\twinBASIC")` | await: `...\twinBASIC\packages\` (trailing `\`; the page appends file names, @966324) | startup | a |
| `GetPackagesList` | 968064 | `("ignoreMe")` | await: `?`-joined sub-folder names of `<install>\packages\` in NTFS order (`.{GUID}_VBA?.{GUID}_VBRUN?{GUID}_...?`); the order in the Initialize capture is exactly the GUID-sorted `dir` order | startup; becomes the package string of root Initialize (PC 3.1, `onConnected` @1033283) | a |
| `GetProjectsList` | 968134 | `("ignoreMe")` | await: `?`-joined folder names of `<install>\projects\` that start with `_` (the new-project templates, **[inferred]** split from the `Sample` folders, which `GetSamplesList` returns; the page copes with and without the `_`; a `#` inside a name starts a sub-caption: `_Standard DLL#(non-ActiveX)`) | startup; front page "New" tab (@571315) | b |
| `GetSamplesList` | 968204 | `("ignoreMe")` | await: `?`-joined `Sample ...` folder names | startup; "Samples" tab | b |
| `GetFolderList` | 965807, 966063, 966835, 966904, 968273, 968342 | `(kind "locale"\|"themes"\|"packages", root)`; root `""` = install folder, else the unexpanded `%APPDATA%\twinBASIC` | await: `?`-joined **file names** (`*.lang`, `*.theme`, `*.twinpack`; the page filters locale/themes by extension, not packages) | startup; again on the first package request to detect user-package changes (the call @965807 sits in `refreshLocalPackagesInfoQuick`, started from the 255 push @1036777) | a |
| `GetFileText` | 974249, 975379 | `(kind "locale"\|"themes", root, fileName)` | await: file text (UTF-8) | startup, every `.lang` and `.theme` file (`addLanguage` @974203, `addTheme` @975336); the parsed `en-gb.lang` becomes the ~15 KB localisation JSON sent in root Initialize | a |
| `ReadProjectSettings` | 966379 | `(fullPath of a .twinpack)` | await: settings JSON text. Host spawns `bin\twinBASIC_win32_LAA.exe settings "<path>"` and reads stdout to EOF (REPORT.md; ` settings "` and the exe name are in the strings) | startup, once per user package; supplies `project.id` for the `!<id>?` entries | a |
| `GetPackageData` | 977467 | `(packageFolderName)` e.g. `.{GUID}_VBA` | await: base64 of `packages\<name>\package.twinproj` [capture] (page also takes ArrayBuffer / array) | each time the compiler pushes 255 `GetPackageFileData` (PC 3.2) | a |
| `ReadFileDataBase64` | 573001 | `(path)` | await: base64 text. Native helper: `twinBASIC_ide_win32_2.dll!ReadFileDataBase64` (its only export) | user packages to the compiler (@1036882), package import (@509595, @148568) | a |
| `ReadFileData` | 572751 | `(path)` | await: ArrayBuffer or number array | type-library import (@507428) only | c |
| `GetProjectData` | 573286 | `(folderName)` e.g. `_Standard EXE`, `Sample 1.    HelloWorld` | await: contents of `<install>\projects\<folderName>\projectName.twinproj` (base64 / ArrayBuffer / array); sent as LoadProjectFromMemory | "New project" and samples (`frontPageOpenProject` @570746) | c |

**C. Settings, state, command line**

| Member | Offsets | Args | Returns | When / purpose | Tier |
|---|---|---|---|---|---|
| `GetIDESetting` | 586553, 590338, 591216, 591857, 592903, 592970, 593855, 871492, 902502, 902568, 902636, 902716, 902800, 902891, 965409, 993014, 993243, 1197380; main2.js@7318 | `(name)` | await: **string**, `""` when absent (callers do `.substr`, `JSON.parse` in try/catch) | see section 4 for every name | a (`LicenceKey`, flags) / b |
| `SaveIDESetting` | 590909, 591955, 592342, 594646, 594796, 871927, 921397, 921581, 923794, 939265, 942041, 942201, 965628, 993348, 993492, 1038303, 1116817, 1116929, 1118402, 1121141, 1201973; main2.js@7449 | `(name, value)` (string; Number 1 once) | mostly ignored; `GENERAL2` and `NEWYEAR_JAN2026_1` chain on the promise, so it must resolve | any option, layout or licence change | b |
| `LoadProjectMetaState` | 983984 | `(projectPath)` | await: JSON string or `""` (then the page falls back to a `.meta` file in the project through the fs socket, `loadProjectMetaStateFromFile` @983486) | after a project is loaded (`loadProjectMetaState` @983892) | b |
| `SaveProjectMetaState` | 981350 | `(projectPath, json)` | - | `setInterval(saveProjectMetaState, 5000)` @982927 (function @981401), active once a project has a path | b |
| `GetRecentsList` | 572410 | `("ignoreMe")` | await: `?`-joined paths, newest first | front page "Recent" tab | c |
| `AddRecentsList` | 1041873, 1046501, 1047378 | `(path)` | - | **every** project open attempt, before it succeeds (suppressed under `--buildAndExit`), and Save As | b |
| `RemoveRecentsList` | 572663, 1048540, 1049125, 1052372, 1053877 | `(path)` | - | the X on a recents entry; "Remove it" after a failed open | c |
| | | | | **From BETA 1042 the page calls none of the three:** it sends `ReadFileDataBase64("GetRecentsList")`, `("AddRecentsList:" + path)` and `("RemoveRecentsList:" + path)` instead, answered by `bin\twinBASIC_ide_win32_2.dll`, which also honours a `MaxRecentsHistoryCount` setting (PROTOCOL-client.md section 5) | |
| `GetVB6RecentProjects` | 573171 | `("ignoreMe")` | await: `?`-joined `.vbp` paths, `""` if none (adds a "Recent (VB6)" tab) | front page build (@575031) | c |
| `GetOSTextScaleFactor` | 630010 | `()` | await: Number (percent); falsy = 100 | startup (`initTextScaleFactor` @629961) | b |
| `GetCmdLine` | 1023676 | `("ignore")` | await: the **arguments after the program path** as one string (parsed by `parseCommandLine`, main2.js@5154: quotes honoured, `--buildAndExit32/64` recognised, any other `--x` ignored, a second bare token = "Bad command line syntax") | startup, once, after options load | b |

**D. Native dialogs** (all return the chosen path, `""` on cancel; titles and filters below are from the DLL strings [strings] unless the page passes them)

| Member | Offsets | Args | Dialog | Tier |
|---|---|---|---|---|
| `OpenProject` | 977777 | `("ignoreMe")` | "Open Project...", `TWINPROJ or VBP|*.twinproj;*.vbp|All Files (*.*)|*.*` | c |
| `OpenProjectVBP` | 978064 | `("ignore")` | "Open Project...", `Visual Basic Project (*.VBP)|*.VBP|All Files (*.*)|*.*` | c |
| `SaveProjectAs` | 978476 | `(defaultName)` = the project's root folder name | "Save Project As...", `TWINPROJ (*.twinproj)|*.twinproj|All Files (*.*)|*.*` | c |
| `ChooseFolder` | 978210, 1079854 | `(title, startFolder)` | folder browser (`SHBrowseForFolderW`) | c |
| `OpenFiles` | 463250 | `("Import File(s)...", "All Files (*.*)|*.*")` | multi-select; **single file = the path; several = `dir?name1?name2`** (OFN NULs shown as `?`; the page adds the `\` after `dir`, @463437) | c |
| `OpenImage` | 529075 | `("ignoreMe")` | "Load Picture...", bmp/dib/gif/jpeg/wmf/emf/png/cur/ico/svg | c |
| `OpenIconCursor` | 529223 | `("ignoreMe")` | "Load Icon...", `*.ico;*.cur` | c |
| `OpenTypeLibrary` | 507259 | `("ignoreMe")` | "Select COM Type Library File...", `*.tlb;*.ocx;*.dll;*.olb` | c |
| `OpenPackage` | 509529 | `("ignoreMe")` | "Select TWINPACK Package File...", `*.twinpack` | c |

**E. Window and focus**

| Member | Offsets | Args | Returns | Purpose | Tier |
|---|---|---|---|---|---|
| `GetWindowState` | 1097681 | `("ignore")` | await: `"WINDOW-NORMAL"` or `"WINDOW-MAXIMIZED"` | initial state of the maximize button (`GetInitialWindowState` @1097605) | b |
| `IsAdmin` | 1097951 | `("ignore")` | await: truthy if elevated; the page shows `ADMIN` | startup (`IsAdminCheck` @1097884) | b |
| `SetWindowTitle` | 1024473 | `("• " if dirty + "<file> - twinBASIC (twinBASIC IDE BETA 995)")` | - | taskbar / Alt+Tab caption (`syncTitleBar` @1023728) | b |
| `ChangeWindowSetting` | 585485 | `("RealTitlebar", Boolean)` | - | switch native caption on/off; called **at every options sync, i.e. at startup**; the page hides its own min/max/close when true | b |
| `MinimizeWindow` / `MaximizeWindow` / `RestoreWindow` | 727616 / 727831 / 727788 | `("ignore")` | - | custom title-bar buttons (`tbIdeWindow_*` commands) | c |
| `CloseWindow` | 158425 (only if `isDebugMode`, never true), 727951, main2.js@932 | `("ignore")` | - | the page's X button, and the startup-failure exit. **[inferred]** it asks the host to close; the host's close handler cancels and posts `WINDOW-CLOSE`, the page then saves/asks and calls `Exit`. Nothing in the page calls `closeProjectSafely`+`Exit` for this command | c |
| `DragFormStart` | 1088135, 1097302 | `("ignore")` | - | start moving the window: 250 ms after a mouse-down on the title text, or on the full-screen bar | c |
| `ForceFocus` | 978611 | `("")` | - | put keyboard focus into the page; at startup, on `WINDOW-GOTFOCUS`, after the debuggee steals focus (@1188917) | b |
| `OpenDevTools` | 786687, 967853 (only if `isDebugMode`), 1095450 | `("ignore")` | - | `tbIdeDevTools_Show`; the `DEVTOOLS` menu button is hidden (class `hide`, nothing unhides it) | d |
| `ShowIDE` / `HideIDE` | 993610 / 993708 | `("ignoreMe")` | - | TBA only: show on `ReverseRequestTBAShowIDE`; hide instead of closing when `inProcessPortNumber` is set (@727936) | d |
| `ideToForeground` | 529510 | `("ignoreMe")` | - | **never called** (the wrapper at @529483 has no caller) | d |

**F. The WEBPAGE panel: a second WebView2 (9 members)**

`restorePanelsConfiguration` (@919806) constructs every panel at startup, including the web panel (`createWebpagePanel(hiddenPanel)` @920607), so **five of these run in every session** (and the panel's settings default to `https://www.google.com`).

| Member | Offsets | Args | Called |
|---|---|---|---|
| `SetAdditionalWebview2UserAgent` | 1201168 (mobile UA), 1201417 (Windows Chrome 120 UA) | `(ua)` | startup (`syncSettings`) |
| `SetAdditionalWebview2Url` | 1199917, 1201606 | `(url)` | startup, and Enter in the panel's URL box |
| `SetAdditionalWebview2Zoom` | 1200229 | `(factor as the option value, e.g. "0.7")` | startup, zoom select |
| `SetAdditionalWebview2Pos` | 1202145 | `(left+1, top+1, width-2, height-2)` in CSS pixels of the panel body; at startup the panel is in a hidden holder, so the rectangle is degenerate (negative size) and **must be clamped/ignored** | startup, panel resize |
| `SetAdditionalWebview2Visibility` | 1202747, 1097126 | `(Boolean)` | startup (`true`), when something covers the panel (`false`) |
| `AdditionalWebview2Back` / `Forward` / `Reload` | 730821 / 730911 / 731001 | `("Ignore")` | panel toolbar |
| `AskForAdditionalWebview2Screenshot` | 1202526 | `(requestId as string)` | when the panel is obscured; the host runs CDP `Page.captureScreenshot` (`{"format":"png","fromSurface":true,"captureBeyondViewport":false,"optimizeForSpeed":true}` [strings]) and answers with the `SCREENSHOT:` message |

**G. Dead**

| Member | Offsets | Note |
|---|---|---|
| `PostMessageToToolWindow(commsID, text)` | 28114, 28231, 28347, 28858, 29181 | all inside `createToolWindowComms`-made objects and `closeAll/minimizeAll/restoreAllToolWindows`; `toolWindows_ALL` is never pushed to, `createToolWindowComms` has no caller |

### 1.3 Host -> page: web messages and called globals

`window.chrome.webview.addEventListener("message", e => ...)` @1095600 (in `initTopLevelMenus` @1086243, guarded by a presence test @1095584) handles **string** `e.data` only (the host posts with `PostWebMessageAsString`); the same 10 tokens are UTF-16 strings in the shell DLL [strings]:

| Token | Page action | Offset |
|---|---|---|
| `WINDOW-NORMAL` / `WINDOW-MAXIMIZED` | remove / add `isMaximized` on the maximize buttons | @1095694 / @1095827 |
| `WINDOW-CLOSE` | `closeProjectSafely(() => hostAppObject.Exit(...))`: the **only** graceful close | @1095957 |
| `ACTIVATE` / `DEACTIVATE` | remove / add class `Unfocused` on `<body>` (title-bar dimming) | @1096045 / @1096118 |
| `WINDOW-FOCUS` | `restoreAllToolWIndows()` (empty loop) | @1096190 |
| `WINDOW-GOTFOCUS` | `HostForceFocus()` | @1096247 |
| `WINDOW-LOSTFOCUS` | ignored | @1096300 |
| `URL-CHANGE:<url>` | web panel's URL box and saved settings (ignores `about:blank`) | @1096344 |
| `SCREENSHOT:<id><one char><CDP result JSON>` | the page parses `{data: base64png}` and shows it as the panel's background | @1096586 |
| non-string value | `handleToolWindowMessage(e.data)` @29895: dead | |

Page globals the host calls (UTF-16 strings in the DLL, no argument built from them): `inProcessConnect(port, passKey, hwnd, isWin64)` @1024583 (sets TBA mode, `context.projectIsTBA`; then `_RootConnection.connectInProcess` @1032536, which sends `RequestInitializeTBA`); `TestLatencyResult()` @461070 (reads the never-assigned `pendingObjectVisibleRangeRequestTimeStart`, would throw: developer-only).

### 1.4 Page -> host without `hostAppObject`

- `chrome.webview.postMessage(...)`: dead (conclusion 3). `window.external`: not used anywhere (0 hits in all scripts). `hostObjects.sync`: not used. `chrome.webview` is only tested for presence (to pick WebView2 vs CEF) at 12 sites in `main.js` and one in `main2.js@227`.
- Clipboard: the page uses the **web** async clipboard API (`navigator.clipboard.readText/writeText/read/write(ClipboardItem)`, 19 sites) and, for the code editor, the compiler's `copyClipboardIDE` / `readClipboardIDE` DAP commands (PC 3.5), not a host member. `read()` needs the host to allow the clipboard-read permission (`PermissionRequested` is an event name in the shell DLL).
- Drag and drop: only inside the page (tabs, panels); no OS file drops are handled by the page. WebView2's default for a dropped file is to navigate; **[inferred]** the host should disable external drop.
- `alert(` is used 33 times, `confirm`/`prompt`/`print`: 0; so the default script dialogs must work.

### 1.5 Names the page reads but never defines

Complete list (acorn, shared global scope across `main.js`, `main2.js`, `build.js`), after removing browser built-ins:

- **CEF-only natives** (read only behind `!window.chrome.webview`): `cefGetHostAppObject` @967755, `A_cefSendCompilerMsg_Root` @1033206, `B_..._Fs` @490158, `C_..._Lsp` @621249, `D_..._Dap` @170264, `E_..._Des` @436045, `cefBufferIn_Root/Fs/Lsp/Dap/Des` @1027908..1031377, `cefBufferOut_Root/Fs/Lsp/Dap/Des` @1033232..170289, `cefFirstRender` (main2.js@297). None applies to WebView2.
- **DOM `id`s used as globals (named access)**: `bodyInner`, `codePanelMain`, `codePanelTabsContainer/Left/Right/DropDown`, `columnNum`, `lineNum`, `statusLineCol`, `statusHoveringCommand`, `statusProgressBar`, `rootTop`, `zoomSelect`, `menuBar*` (14), `msgBox2text`/`msgBox3text`, `ResourcesGDIObjects/InUse/UIObjects`. All are ids in `main.htm`. (The page also assigns about twenty implicit globals without `var`, e.g. `buttonDiv`, `domContainer`, `selectionText`, `stepAmount`, `targetArchitectureMemory`; none concerns the host.)
- **Stray reads that are bugs or dead code**: `backdrop` @388576, `configManager` @54195, `event` (window.event) @1030287/@1031153, `filePath` @1053909, `global` @637452, `pendingObjectVisibleRangeRequestTimeStart` @461123, `propertyName` @406476, `toolWindowID` (@1146524.., dead).
- The host injects nothing else; the **page** sets `window.monaco`, `window.MonacoEnvironment`, `window.localStorage["twinbasic.formColors"]` (colour-picker scratch only; the palette persists through `SaveIDESetting("FORMS_windowsPalette")`).
- **No URL or query-string input**: 0 hits for `location`, `URLSearchParams`, `document.URL`, `baseURI`. `document.getElementsByTagName("base")[0].href` (@838687) is the only URL read, used for Monaco (section 3.1). `localStorage`/`sessionStorage`/IndexedDB/cookies hold nothing the page needs across runs (the origin's port changes every run anyway).

### 1.6 Unreferenced or dead files in `ide\`

`toolWindow.htm`/`toolWindow.js` (a pop-out Problems/Outline window; it would call `GetIDESetting`, `SaveIDESetting`, `GetOSTextScaleFactor` and `chrome.webview.postMessage`), `websocketWorker.js` (see PC 4.8), `liveBackupWorker.js` (0 bytes), `licences\*.txt`, `favicon.ico` (0 bytes, requested by the browser). The `isDebugMode` and `debugMode` page variables (@3513, @3539) are declared and never assigned anywhere in the scripts; nothing the shell DLL contains (no script string) sets them.

### 1.7 Startup order of host-visible events (page side)

`main2.js@3595` `window.onload` -> `initHostAppObject`: `CreateCommonFolders` -> `GetPackagesList` -> `GetProjectsList` -> `GetSamplesList` -> `GetFolderList("locale","")` -> `GetFolderList("locale", root)` -> `ExpandCommonPath("packages")` -> (`GetFolderList("packages")` + `ReadProjectSettings` per user package, `GetFileText("locale"...)` per language) -> `reloadThemesFromDisk` (`GetFolderList("themes")` x2, `GetFileText("themes"...)`) -> `GetIDESetting("FORMS_windowsPalette")`. Then, in this order: `initMonaco`, `GetOSTextScaleFactor`, `initTopLevelMenus` (registers the message listener; `GetWindowState`, `IsAdmin`), `initLayout` (6 x `GetIDESetting`), `restorePanelsConfiguration` (web panel: `GetIDESetting("WEBPANEL_SETTINGS")`, 5 x `SetAdditionalWebview2*`), then `loadIDEOptions` starts its chain (`GENERAL`, `GENERAL2`, the `LICENCEAGREEMENTV3` and `ALLOWERRORREPORTINGV3` checks, `LicenceKey`) while `loadPublisherInfo` (`PUBLISHER`) and `ForceFocus` are issued right behind it; when the chain ends `parseCommandLine` runs -> `GetCmdLine` -> `prepareToStart` -> `ChangeWindowSetting`, `SetWindowTitle` -> either `loadProject(path)` (`AddRecentsList`, `CreateCompilerInstance`, `GetCompilerPassKey`, root/fs/lsp/debugger sockets as in PC section 1) or the front page.

---

## 2. Compiler port, passkey, URLs, architecture, restart (the parts PC leaves to the host)

PC section 1 gives the URLs and the 5-argument call; this adds what the page does around it.

- **Port and passkey**: `createCompilerInstance(isMain, cb)` @1023036 reads `buildConfigSelector.value`; `"nocompile"` (the "safeMode" option, `value="nocompile"`) is sent as `arch="win32", noCompile=true`. The reply of `CreateCompilerInstance` is the root port; then `GetCompilerPassKey` fills `compilerPassKey`; both root and the other channels use `"ws://localhost:" + port + "/" + passKey + "/<channel>"` (PC 1). A re-entrancy guard `isCreatingCompilerInstance` ignores a second call while one is pending. `compilerPassKey` is **overwritten by every creation, including an `isMain=false` one**, so the host should return the key of the most recently started instance.
- **Win32 or Win64**: the toolbar `<select id="buildConfigSelector">` is filled in `main2.js` onload with `win32`, `win64`, `safeMode`; first option = win32. Changing it (`changedActiveBuildConfig`, main2.js@6201) stores the choice per project (`setProjectLastUsedTargetArchitecture` @993170 -> registry `IDESettings\targetArchitectureMemory`, a JSON map path -> arch) and calls `restartCompilerSafely()` (@1098056) when a compiler exists. `_RootConnection.loadProject` (@1049309) reads that memory (`getProjectLastUsedTargetArchitecture` @992881) and switches the selector first; `--buildAndExit32/64` overrides it (`g_BuildAndExitOverride`); VBP import forces win32 (@1050352). `liveIDEOptions["64bitMode"]` and the DEP/LAA option keys still in the registry **are not read by this page**.
- **DEP and LAA variants**: globals `liveDEPOption=false`, `liveLAAOption=true` (@989260) go into every `CreateCompilerInstance`. The executables named in the shell DLL are `twinBASIC_win32.exe`, `_LAA`, `_noDEP`, `_noDEP_LAA` (win32) and `twinBASIC_win64.exe`, `_noDEP` (win64) [strings]; the observed first start is `twinBASIC_win32_noDEP_LAA.exe` for (dep=false, laa=true) (REPORT.md probe). The command line is `"<install>\bin\<variant>.exe"[ --nocompile] --compiler=<HWND decimal>` [strings: ` --nocompile`, ` --compiler=`].
- **-4 / -5 / -6 on LoadProject** (PC 2.1: wrong DEP, wrong LAA, both): in `loadProjectNow` @1047300 the reply code is tested (@1047980): -6 flips both flags, -4 flips DEP, -5 flips LAA, sets a retry flag; then `hideModalProgressIndicator(); closeProjectNow(() => root.loadProject(path, true, ...))` with `g_UseLastMassagedSettings=true`. **One retry only**: a second mismatch shows "MISMATCHED LAA OR DEP AWARENESS". Same logic for `RequestImportProjectFolder` (@1051150) and `RequestLoadProjectFromMemory` (@1052823); opening a `.vbp` (front page @571172, Open Project @977927, `loadProjectVBP` @1050352) sets DEP=false/LAA=true first. Observed: the first compiler, `twinBASIC_win32_noDEP_LAA.exe`, answers -5 and the second is `twinBASIC_win32_noDEP.exe` (REPORT.md probe; PROTOCOL-verified.md section 2 for the reply).
- **Ending a compiler**: `closeProjectNow` (@1098133) and `restartCompilerSafely` (@1098056) call `root.forceTerminate()` (@1058055): `hostAppObject.Shell("taskkill /PID <g_CurrentCompilerProcessId> /F", 0)` then `webSocket.close()`. The pid is the reply of `RequestPreInitialize` (@1034419, main project only). The page never sends `RequestShutdown`/`RequestTerminate` (no call sites, PC 3.1).
- **Restart**: `connectionStateChanged` (@155364): when **all four** sockets (root, fs, lsp, debugger) are down, `restartCompiler()` (@158326) clears the UI, builds a new `_RootConnection`, and re-loads the project (from memory if it has one) -> `ensureWebsocketConnected` -> a new `CreateCompilerInstance`. More than 3 restarts within 60 s switches to safe mode ("Compiler crash loop detected"). `restartCompiler` in `isDebugMode` would call `CloseWindow` instead (never). The host's side of a restart (REPORT.md probe): the shell ends the old process (`taskkill` from the page, then `TerminateProcess`) and starts the next with the **same `--compiler=<HWND>`**.
- **Children watch the parent**: `--ide=<shell pid>` runs an `OpenProcess(SYNCHRONIZE)` watchdog, `--compiler=<HWND>` resolves the owner pid with `GetWindowThreadProcessId` (REPORT.md). A replacement launcher must pass a pid/HWND of a window it keeps alive, and drain the child's stdout pipe after the 4-byte port + 38-byte passkey handshake (the compiler writes its banner there afterwards).

---

## 3. HTTP requests to the page's own server

### 3.1 Where URLs come from

`main.htm` (served with `{PASSKEY}` replaced, e.g. `<base href="/{978C18DF-...}/">`): relative `<script>`/`<link>` URLs. `initMonaco` (@838525): `baseURL=document.getElementsByTagName("base")[0].href`; `e = baseURL + "monaco-editor-0.35.1-pre-min/"`; `require.config({paths:{vs: e + "/vs"}})` (**note the doubled slash**); the worker is a **Blob URL** whose body is `importScripts('<e>vs/base/worker/workerMain.js')` with `MonacoEnvironment.baseUrl = e`; `getWorkerUrl` returns that one blob for every label. Add-in tool windows (shadow DOM) add `<link href="styles.css">` and `<link href="monaco-editor-0.35.1-pre-min\vs\editor\editor.main.css">` (backslashes: the URL parser turns them into `/`). Fonts: only `codicon.css -> ./codicon.ttf` and Monaco's `editor.main.css -> ../base/browser/ui/codicons/codicon/codicon.ttf`; **every other image and font in all stylesheets is a `data:` URI** (styles.css: 111, formDesigner.css: 17, ...). `<link id="cssTheme" href="">` has an empty href and fetches nothing. Themes and language packs arrive as **text through `GetFileText`**, never as URLs. The page itself never navigates (no `location` use, no anchors with `href`); the single `window.open(url, "_blank", "noopener")` (main2.js@7088) belongs to a promotion that runs only on 1-7 January 2026, so the host's `NewWindowRequested` policy is not exercised in a normal session. The page code contains no `fetch`/XHR to its own server (`readBinaryFile` @631041 has no caller); the only `fetch`/XHR targets are external (`https://twinbasic.com/notify` @667384, `https://www.everythingaccess.com` package server @634912/@872530, the web panel's own WebView2).

### 3.2 What the captures show (23 sessions, 791 GETs: 621 to the page server, 171 WebSocket upgrades to the compilers)

31 distinct URLs: 26 files (`main.htm` + 25 others), `/favicon.ico`, and the 4 WebSocket paths. Passkey shown as `<k>` (the path carries it percent-encoded: `/%7B...%7D/`):

| URL | Requested by | Count |
|---|---|---|
| `/<k>/main.htm` | the host's navigation (`User-Agent: twinBASIC`, no cookie) | 23 |
| `/<k>/codemirror5.min.css`, `codemirror5.min.js`, `codemirror5_searchcursor.min.js`, `chart.js`, `jquery.min.js`, `spectrum.min.js`, `grapick.min.js`, `markdownit.min.js`, `main.js`, `main2.js`, `build.js`, `styles.css`, `formDesigner.css`, `configEditor.css`, `spectrum.min.css`, `grapick.min.css`, `codicon.css` | main.htm tags | 23 each |
| `/<k>/codicon.ttf` | codicon.css | 23 |
| `/<k>/monaco-editor-0.35.1-pre-min/vs/loader.js` | main.htm | 23 |
| `/<k>/monaco-editor-0.35.1-pre-min//vs/editor/editor.main.js`, `.../editor.main.css`, `.../editor.main.nls.js`, `.../base/browser/ui/codicons/codicon/codicon.ttf` | AMD loader (**`//`**) | 23 each |
| `/<k>/monaco-editor-0.35.1-pre-min/vs/base/worker/workerMain.js`, `.../vs/base/common/worker/simpleWorker.nls.js` | the blob worker | 23 each |
| `/favicon.ico` | automatic, **no passkey** | 23 (all `404 bad passkey`, harmless) |
| `/<k>/root`, `/fs`, `/language`, `/debugger` | WebSocket upgrades to the **compiler** ports (not the page server) | 23 each |

Statuses over all captures: 598 x `200 OK`, 171 x `101 Switching Protocols`, 23 x `404 bad passkey` (the favicon). Not seen in these captures (lazy): `vs/basic-languages/<lang>/<lang>.js` and `vs/language/{json,css,html,typescript}/...` when a `.html`/`.js`/`.json` file is opened (`setModelLanguage`, @565578).

### 3.3 The server's behaviour (the `--ide` process)

Process `bin\twinBASIC_win32.exe --ide=<shell pid>`; it binds one socket and writes **4-byte LE port + 38-byte `{GUID}` passkey** to stdout (REPORT.md; the passkey is `CoCreateGuid` per run, decompiled init `FUN_1eb1c160`). It serves `<dll folder>\..\ide\` (`\..\ide\` [strings] at W 0x4a984c; [decomp]). Request handler `FUN_1eb1c360` [decomp] + [strings] + [capture] + `test/addin/ideserver.test.mjs` (P13):

- Path must be `/<passkey>/<relative>` (percent-decoded `{...}`); else **`404 bad passkey`**. A relative path that fails a substring test (an `InStr`-style call in the decompiled code, **[inferred]** to be the `..` traversal guard) gives `404 bad url`; a file that cannot be read gives `404 not found`. A query string is not stripped: it becomes part of the file name and the request is a 404 (P13).
- File lookup is a **per-request disk read** (files added after start are served, P13) with the Windows file system's **case-insensitivity**: `main.htm` says `codemirror5.min.js`, the file on disk is `codeMirror5.min.js`.
- **Only `.htm`** is a template: every occurrence of `{PASSKEY}` is replaced by the passkey. Bug [capture]: the substituted body is 29 bytes longer but `Content-Length` and the bytes sent stay at the original 12,583, so the response is **truncated** (it ends `...\t\t</di`); harmless, the HTML parser closes the tags.
- Content types by extension (`_stricmp`): `.js` `text/javascript; charset=utf-8`, `.htm` `text/html; charset=utf-8`, `.css` `text/css; charset=utf-8`, `.ttf` `font/ttf`, `.png` `image/png`, `.svg` `image/svg+xml`, `.gif` `image/gif`; **no `Content-Type` at all** for `.html .json .jpg .woff2 .mjs .txt` (P13). Every file response carries `Connection: keep-alive`, `Access-Control-Allow-Origin: *`, `Cache-Control: no-cache, no-store, must-revalidate`, `Pragma: no-cache`, `Expires: 0`; `main.htm` and the WebSocket `101` also `Set-Cookie: s=<32 hex>; HttpOnly` (the later static requests send it back; **no evidence the server requires it**).
- `GET` only in practice; the parser also has `POST `, `HEAD `, `414 URI too long`, `400 Bad Request` and reads only `Host`, `Cookie`, `Referer`, `Content-Length`, `Content-Type`, `Connection`. The compiler's WebSocket servers do not parse `Origin` (the page's `Origin: http://localhost:<ide port>` is sent but no `Origin:` string exists in the DLL).
- The shell navigates to `http://localhost:<port>/<passkey>/main.htm` (`http://localhost:` x2 and `/main.htm` are UTF-16 strings in the shell DLL), the WebView2 user agent is the fixed string `twinBASIC` (every request header [capture]), and Monaco's `baseUrl` becomes that origin.

### 3.4 Verdict: virtual-host mapping instead of the HTTP server

**Dynamic routes: exactly one**, `main.htm` (`{PASSKEY}` substitution and `Set-Cookie`). Everything else is a static file under `<install>\ide\`: 25 other files in the captures, plus any file a user or test places there (P13 depends on the per-request read).

Folding it into `SetVirtualHostNameToFolderMapping("<host>", "<install>\ide\")` is **possible in principle, not drop-in**:

1. **The base path.** Unmodified `main.htm` makes every URL, Monaco's `baseUrl` and the worker's `importScripts` URL start with `/{PASSKEY}/` (percent-encoded `/%7BPASSKEY%7D/` if nothing substitutes it), so those paths must resolve. Options: a folder `<mapped root>\{PASSKEY}` that is a **junction to `ide\`**; or a `WebResourceRequested` filter that serves a substituted `main.htm` and maps the rest; or a patched copy of `main.htm` (changes the page). A literal `{PASSKEY}` folder needs no substitution at all, because the page does not use the HTTP passkey for anything (the compiler key comes from `GetCompilerPassKey`).
2. **Origin and sockets.** A virtual host is `https://...` (the repo's WebView2 docs say so), and the page opens `ws://localhost:<port>/...`. Whether WebView2 (Chromium 154 here) lets an `https` virtual-host document open insecure loopback WebSockets, and whether Private Network Access applies, is **not known**; it must be probed in WebView2 itself. A plain `http://localhost` origin, as shipped, avoids both questions.
3. **`//` in `monaco-editor-0.35.1-pre-min//vs/...`**: the original server tolerates it. Whether a virtual-host mapping normalises or 404s is unknown.
4. **MIME types**: a mapping infers them (registry `Content Type`), the original sets them itself; a machine with `.js` mapped to `text/plain` breaks classic scripts. (`main.htm` has no doctype, so stylesheets are not MIME-checked.)
5. The file case-insensitivity comes with the file system either way.

**Recommendation for a faithful default**: spawn `bin\twinBASIC_win32.exe --ide=<own pid>` (no server to write; same origin, same behaviour); the fallback is an in-process listener of about the behaviours listed in 3.3 (passkey path, `.htm` substitution with a correct `Content-Length`, the MIME table, `//` tolerance, case-insensitive disk reads).

---

## 4. Where settings, options, recents and window state live

All through host calls; none in `localStorage` or page files (except the `.meta` fallback inside the project).

Store: `HKCU\Software\VB and VBA Program Settings\twinBASIC_IDE\<Section>\<Key>`, all `REG_SZ`: the Visual Basic `SaveSetting`/`GetSetting` store (`Software\VB and VBA Program Settings\` is a string in both DLLs; AppName `twinBASIC_IDE`, sections `Window`, `ProjectState`, `IDESettings`, `RecentlyOpened`). Names, kinds and sizes below were **read on this machine [registry]** unless the row says "not present here" (the page code writes it, this installation has not yet):

| Section\Key | Written / read by | Notes |
|---|---|---|
| `IDESettings\GENERAL` (JSON, ~1.3 KB) | `GetIDESetting`@592903 / `SaveIDESetting`@594646 | `liveIDEOptions` (fonts, theme, `showRealTitlebar`, `llvmThreadCount`, ...). Also holds stale keys the page no longer reads (`64bitMode`, `ideDataExecutionPrevention`, `ideLargeAddressAware`) |
| `IDESettings\GENERAL2` (`{"projectExplorerFileMode":true}`) | @592970 / @594796 | |
| `IDESettings\LicenceKey` (88 chars) | read @593855; written @1038303 on the compiler's KeyValidationResult | **the compiler DLL reads the same value itself** (`LicenceKey`, `IDESettings`, `twinBASIC_IDE` are adjacent strings at W 0x517180 of `twinBASIC_win32.dll`) for its CLI verbs `export import settings licence changelog readme` |
| `IDESettings\LICENCEAGREEMENTV3`, `ALLOWERRORREPORTINGV3` | @586553/@590338/@590909; @591216/@591857/@591955/@592342 | values `AGREED_<date>` / `DISAGREED_<date>`; `LICENCEAGREEMENTV1/V2` are stale |
| `IDESettings\PUBLISHER` (`{name, pass}`, obfuscated) | @871492 / @871927 | package publishing |
| `IDESettings\LAYOUTv2` (~1 KB), `ACTIVE_PANEL_LAYOUT_NAME` present; `LAYOUT`, `CUSTOM_PANEL_LAYOUTS`, `CUSTOM_KEYBOARD_SHORTCUT_GROUPS`, `ACTIVE_KEYBOARD_SHORTCUT_GROUPS` not present here | read @902502, @902568, @902636, @902716, @902800, @902891; written @921397, @921581, @923794, @939265, @942041, @942201, @1116817, @1116929, @1118402, @1121141 | panel and shortcut configuration (floating tool-window geometry is page-level, in `LAYOUTv2`); a missing value must read as `""` |
| `IDESettings\FORMS_windowsPalette` | @965409 / @965628 | form-designer colour palette |
| `IDESettings\targetArchitectureMemory` (JSON map, 1.3 KB) | @993014, @993243 / @993348, @993492 | project path -> `win32`/`win64`; grows without pruning |
| `IDESettings\WEBPANEL_SETTINGS` (`{zoom,url,mobileMode}`) | @1197380 / @1201973 | |
| `IDESettings\NEWYEAR_JAN2026_1` (not present here) | main2.js@7318 / @7449 | Community-edition nag flag (`doCommunityNagScreens` @1039779; this machine holds an Ultimate key) |
| `ProjectState\<full project path>` (JSON, 1-34 KB each; 150+ entries here, test paths included) | `LoadProjectMetaState`@983984 / `SaveProjectMetaState`@981350 | open editors, expanded folders, watches, bookmarks, find history; written every 5 s |
| `RecentlyOpened\0 .. 20` (21 slots, the last three empty; **[inferred]** index 0 is the newest) | `GetRecentsList` / `AddRecentsList` / `RemoveRecentsList` | one entry here holds a path followed by `?` and JSON-looking text (a bad concatenation), so entries are not validated |
| `Window\Left, Top, Width, Height, State, RealTitlebar` (strings: `738 260 1455 1249`, `0`, `0`) | **host only**, never the page | saved on move/resize/close, read before the window is shown; `RealTitlebar` also arrives via `ChangeWindowSetting` |

Also **[strings]**: `HKCU\SOFTWARE\Microsoft\Accessibility` `TextScaleFactor` (read by `GetOSTextScaleFactor`); `HKCU\Software\Microsoft\Visual Basic\6.0\RecentFiles` (`GetVB6RecentProjects`).

Files: `%APPDATA%\twinBASIC\{packages,themes,locale,addins\win32,addins\win64}` (created by `CreateCommonFolders`; here `packages\` holds 3 `.twinpack`), `<install>\{packages,projects,themes,locale,addins}`; WebView2 user-data folders `%LOCALAPPDATA%\twinBASIC\v0` (elevated: `twinBASIC_Admin\v0`) and `%LOCALAPPDATA%\twinBASIC_WebPanel\v0` (elevated: `twinBASIC_WebPanel_Admin\v0`); each holds only `EBWebView` **[strings + registry/filesystem here]**. The harness overrides these with `WEBVIEW2_USER_DATA_FOLDER` and adds `--remote-debugging-port` through `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` (`scripts/lib/tb-ide.mjs` lines 157-158; it also gives each IDE its own `TEMP` and starts it on a private desktop inside a job object): a replacement host must let those environment variables through.

---

## 5. Cross-check with the DLL strings

**What the strings confirm**: the object name `hostAppObject`; the class `THostAppObject`; the 10 message tokens; `inProcessConnect` and `TestLatencyResult`; the exe variants and ` --nocompile`, ` --compiler=`, ` --ide=`, ` settings "`; `\bin\twinBASIC_win32.exe`; `http://localhost:` and `/main.htm`; the dialog titles and filters of section 1.2 D; the registry names of section 4; the CDP screenshot call; the WebView2 user-data folder names; `ReadFileDataBase64` as the helper DLL's single export; `Software\VB and VBA Program Settings\`.

**What the strings cannot confirm**: **no `hostAppObject` member name appears in the DLL in any encoding** (ASCII or UTF-16, case-insensitive search for `CreateCompilerInstance`, `GetCompilerPassKey`, `OpenDevTools`, `SaveIDESetting`, `GetCmdLine`, ...: none; only `hostAppObject` itself). The member list therefore comes from the page alone: **60**, not the "about 55" in REPORT.md.

**What the strings suggest the host does that `main.js` does not reveal**

1. **Frame and window management**: saves `Window\{Left,Top,Width,Height,State}` and `RealTitlebar` in the registry (the registry values and the read/write pairs of `Window`/`twinBASIC_IDE`/`Width`/`Height`/`State` strings are there); **[inferred]** it restores them before showing the window, so before the page exists; `SetWindowLongW`/`GetWindowLongW`/`SetWindowPos`/`GetWindowPlacement`/`SetWindowPlacement` are among its imports. How a frameless window gets resize borders is not visible; the page only offers `DragFormStart`.
2. **WebView2 environment** (it does pass browser arguments, read from the browser's command line on BETA 1063, 2026-12-19: `--disable-features=msEnhancedTrackingPreventionEnabled --disable-web-security`; their strings were not found in the DLLs): the loader reimplemented in the tB WebView2 package (`EmbeddedBrowserWebView.dll`, `CreateWebViewEnvironmentWithOptionsInternal`, `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER`/`WEBVIEW2_USER_DATA_FOLDER`/`WEBVIEW2_RELEASE_CHANNEL_PREFERENCE`, `Software\Policies\Microsoft\Edge\WebView2\`, the five channel GUIDs and `Microsoft.WebView2Runtime.{Stable,Beta,Dev,Canary,Internal}_8wekyb3d8bbwe`, minimum version `86.0.616.0`); no Chromium `--` switch appears, so none is passed. The user agent is the fixed string `twinBASIC` in every captured request, but no standalone `twinBASIC` string exists in the DLL, so where it is set is not visible. Error UI: "Failed to initialize the WebView2 control. Please check that the WebView2 runtime (Evergreen) is installed...", "Open the WebView2 download page now?" + `https://developer.microsoft.com/en-us/microsoft-edge/webview2/#download-section`, "WebView2 Runtime error (" for `ProcessFailed`.
3. **Event handling of the control** (names only): `PermissionRequested`, `NewWindowRequested`, `ScriptDialogOpening`, `DownloadStarting`, `ProcessFailed`, `SourceChanged` (drives `URL-CHANGE:`), `DocumentTitleChanged`, `NavigationComplete`, `DOMContentLoaded`, `WebResourceRequested`, `JSMessage`, `DevToolsProtocolResponse`. Which ones the IDE subscribes to is **not visible** (these are the generic control's strings): treat clipboard permission, new-window policy, download policy, accelerator keys, context menus and external drop as settings to probe.
4. **File association**: registers `.twinproj` -> ProgID `twinBASIC.ProjectFile` (`"<exe>" "%1"`, `DefaultIcon`, `shell\open\command`, `ShellNew` with `FileName` = `projects\_Standard EXE\projectName.twinproj`), and `.vbp\OpenWithProgids`; also an old `SOFTWARE\Classes\twinBASIC.Project` key.
5. **Elevation and DPI**: `IsUserAnAdmin` is imported and the `_Admin` profile-folder names exist, so **[inferred]** an elevated host uses the `_Admin` folders (and answers `IsAdmin`); `SetProcessDpiAwareness` (`shcore.dll`) is imported, so **[inferred]** the host is DPI-aware; `window.devicePixelRatio` then drives the page's `scale<N>` body class (`document.body.classList.add("scale"+Math.trunc(window.devicePixelRatio*100))` at startup; only `.scale100` and `.scale125` rules exist) and the `currentDPI*96` sent to the compiler in PreInitialize (PC 3.1).
6. **TBA mode**: command-line `--tba=`, the `inProcessConnect` call, `TWINBASIC_INIT_IDE` loaded from `twinBASIC_win32.dll` into the shell process (REPORT.md). The compiler also embeds `{"compilerVersion":"0.15.995","compatibleIDEVersion":11,"isBeta":true}`; its consumer is **not** `main.js` and not in the shell strings.
7. **Developer mode**: `--debug` plus the constant `{5AA5721F-EC50-4E77-82E0-45F5DFDD8FA5}` (present in the shell and in the compiler's `--host=`/`--hostPort=` branch, `core_annot_all.txt`@1EE5D5A1) and the page's `8075 -> 9015` rewrite look like one mechanism: an externally started compiler on fixed ports and a fixed key. **[inferred]**, nothing in a normal run.
8. **Process management**: `CreatePipe`/`ReadFile`/`TerminateProcess`/`GetExitCodeProcess`/`WaitForInputIdle`, `AllowSetForegroundWindow` (behind the page's `AllowCompilerProcess...`), `ExecuteCommand` with the VBA "File or command not found" error (behind `Shell`).
9. **Common dialogs** are the tB `CommonDialog` classes over `comdlg32` (`GetOpenFileNameW`, `GetSaveFileNameW`, with hook callbacks) and `SHBrowseForFolderW`/`SHGetPathFromIDListW`/`ILCreateFromPath`; `ExpandEnvironmentStringsW`, `SHCreateDirectoryExW`, `SHGetFolderPathW` behind the folder helpers.
10. **Startup failure messages** if `\bin\twinBASIC_win32.dll`/`.exe` is missing: "ERROR: failed to load the twinBASIC DLL/EXE ... See https://twinbasic.com/missing".
11. The shell contains the whole tB runtime (forms, printing, OLE drag-drop, VB controls): not relevant to the host contract.

---

## 6. Classification of the host surface

Tier key. **a**: needed for a **headless compile with no page** (the launcher does the page's job itself, so these are *capabilities*; the page-facing member is named). **b**: needed for the **page to load, connect and compile a project**: the call is made during startup or project load, or the build/run path waits for it; it must exist and must not fail (a no-op is enough where noted). **c**: everyday IDE use (open/save, dialogs, window buttons). **d**: rare, dead or developer-only. Each member has one tier, the first at which it is needed.

| Tier | Members (60 in all) | Why |
|---|---|---|
| **a** (12) | `CreateCompilerInstance`, `GetCompilerPassKey` | spawn the compiler variant, read the 4-byte port + 38-byte passkey from its stdout, keep the passkey |
| | `Shell` (the `taskkill` use; opening URLs is tier c) | end the compiler; restart after -4/-5/-6 (a headless tool would use `TerminateProcess`) |
| | `GetPackagesList`, `GetPackageData` | the package string of Initialize and every package the compiler pulls (PC 3.2) |
| | `CreateCommonFolders`, `ExpandCommonPath` | `commonFolderRootPath` for StartCompiler and LoadAddins; the user-package folder |
| | `GetFolderList("packages")`, `ReadProjectSettings`, `ReadFileDataBase64` | the `!<id>?` entries of Initialize and the data of user packages |
| | `GetIDESetting` (`LicenceKey`, `GENERAL` flags) | PreInitialize/Initialize payload |
| | `GetFileText("locale", ...)` | the localisation JSON of Initialize (whether `{}` would do is unknown) |
| **b** (20) | `GetCmdLine`, `GetProjectsList`, `GetSamplesList`, `GetOSTextScaleFactor` | startup chain; a missing answer stalls `initHostAppObject` |
| | `SaveIDESetting`, `LoadProjectMetaState`, `SaveProjectMetaState`, `AddRecentsList` | any option or layout change; every project load; the 5-second state timer |
| | `GetWindowState`, `IsAdmin`, `SetWindowTitle`, `ChangeWindowSetting`, `ForceFocus` | startup (`initTopLevelMenus`, `prepareToStart`, `HostForceFocus`) |
| | `AllowCompilerProcessToSetForegroundWIndow` | F5/continue, Preview and root `Shell` wait for it |
| | `Exit` | `--buildAndExit`, licence refusal, close after `WINDOW-CLOSE` (as a capability it is also tier a) |
| | `SetAdditionalWebview2UserAgent`, `...Url`, `...Zoom`, `...Pos`, `...Visibility` | the web panel is built at startup; no-ops are enough, **the `Pos` rectangle is degenerate (negative size) and must not fail** |
| **c** (19) | `OpenProject`, `OpenProjectVBP`, `SaveProjectAs`, `ChooseFolder`, `OpenFiles`, `OpenImage`, `OpenIconCursor`, `OpenTypeLibrary`, `OpenPackage` | native dialogs |
| | `GetProjectData`, `GetRecentsList`, `RemoveRecentsList`, `GetVB6RecentProjects`, `ReadFileData` | front page (New, Samples, Recent, VB6 recent), type-library import |
| | `MinimizeWindow`, `MaximizeWindow`, `RestoreWindow`, `CloseWindow`, `DragFormStart` | the page's own title-bar buttons and window move |
| **d** (9) | `OpenDevTools` | developer command |
| | `ShowIDE`, `HideIDE` | TBA only |
| | `ideToForeground`, `PostMessageToToolWindow` | **dead code** (no caller / no tool window is ever created) |
| | `AdditionalWebview2Back`, `...Forward`, `...Reload`, `AskForAdditionalWebview2Screenshot` | web-panel buttons; screenshot only when the panel is covered |

Counts: 12 + 20 + 19 + 9 = 60.

Non-member items:

| Item | Tier | Note |
|---|---|---|
| `AddObject("hostAppObject", obj, UseDeferredInvoke:=False)` before navigation; tolerant arity; case-insensitive names | b | section 1.1; value-returning methods cannot be deferred |
| methods that touch a WebView2 control (`ForceFocus`, `OpenDevTools`, window changes, the web-panel family) | b | must defer through the message loop: they are called on the non-deferred object, and re-entering the control deadlocks (repo tutorial "Re-entrancy") |
| the page origin: `http://localhost:<port>/<passkey>/main.htm`, via `bin\twinBASIC_win32.exe --ide=<pid>` or an equivalent server | b | section 3 |
| `Window\*` registry persistence and `RealTitlebar` | b | the page never does it |
| registry store `twinBASIC_IDE` (same names) | a/b | the compiler reads `LicenceKey` itself |
| children's watchdogs (`--ide=<pid>`, `--compiler=<HWND>`) | a/b | pass a live pid/HWND; drain the stdout pipe |
| messages `WINDOW-CLOSE`, `WINDOW-NORMAL`, `WINDOW-MAXIMIZED` | c | `WINDOW-CLOSE` is the only graceful close; the other two set the maximize-button state |
| messages `ACTIVATE`, `DEACTIVATE`, `WINDOW-GOTFOCUS` | c | title-bar dimming, keyboard focus |
| messages `WINDOW-FOCUS`, `WINDOW-LOSTFOCUS`, `URL-CHANGE:`, `SCREENSHOT:` | d | no-op / web panel |
| `inProcessConnect(...)`, `--tba=` | d | TBA mode |
| `TestLatencyResult()`, `--debug`, the `{5AA5721F-...}` constant, the `8075 -> 9015` rewrite | d | developer mode, nothing in a normal run |
| `WEBVIEW2_*` environment variables pass-through | harness | `tbbuild`, `tbrun` and the lanes attach through them |

---

## 7. Open questions and probes

1. **Virtual host**: does an `https` virtual-host document get `ws://localhost` (mixed content, Private Network Access)? Does the mapping accept `monaco-editor-0.35.1-pre-min//vs/...` and a `{PASSKEY}` junction? (Probe: a tB project with a WebView2 control, `SetVirtualHostNameToFolderMapping`, a loopback WebSocket; run through `tbrun`.)
2. **WebView2 settings the original applies** (not in strings): UA `twinBASIC`, `AreBrowserAcceleratorKeysEnabled` (F5 is the run key), default context menus, script dialogs, external drop, zoom control, status bar, new-window and download handling, clipboard-read permission. Observe the original with DevTools.
3. **`CloseWindow`**: does it post `WINDOW-CLOSE` (as inferred) or close at once? What is `--compiler=<HWND>`'s window (main form or the WebView2 child)?
4. **Page server cookie `s`**: required for static requests? (curl without it.) **Frameless resize**: how does the original provide resize borders?
5. `GetCmdLine` exact format (quoted project path? are `--tba=`/`--debug` included?); `Exit` exit code; whether `GetFolderList("packages")` filters to `*.twinpack`.
6. `RecentlyOpened` capacity/dedup rules (21 slots seen; one corrupted entry).
7. `--tba=` argument format and the TBA flow (`RequestInitializeTBA`, `ShowIDE`/`HideIDE`); `--debug` and the `{5AA5721F-...}` constant; consumer of `{"compilerVersion":...,"compatibleIDEVersion":11}`.
8. Does `GetCompilerPassKey` have to return the **latest** instance's key (page overwrites it on `isMain=false`) or the main's? Does the compiler tolerate `{}` as the localisation JSON?
9. Does the host drain the compiler's stdout after the handshake, and what happens if nobody does?
