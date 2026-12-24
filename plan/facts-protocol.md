# Launcher and protocol facts for the twinBASIC host reimplementation (BETA 995)

Extracted 2026-10-04 from `D:\OCP\wc\twinBASIC-documentation\.claude\launcher-re\` (notes, probe logs, probe streams), plus
direct reads of the BETA 995 install and of the docs repo where a note was thin. Nothing was started; no file was changed
except this one.

## 0. How to read this file

**Tags**

- **CONFIRMED** -- seen in a capture or log (a `.tbprobe.log`, a decoded transcript, or a captured frame).
- **DOCUMENTED** -- from a static read (main.js, a DLL's strings or decompile) as recorded in the notes.
- **UNKNOWN** -- not settled by the notes or the captures.
- A trailing **+** (`CONFIRMED+`, `DOCUMENTED+`) means this extraction checked or read it directly, and the notes do not
  state it: main.js read by offset, a file under `%USERPROFILE%\Desktop\twinBASIC_IDE_BETA_995\`, a PE header, or a figure
  computed from the captures (method in Appendix C).

**Source abbreviations** (paths under `.claude\launcher-re\` unless a full path is given)

| key | file |
|---|---|
| R | `REPORT.md` |
| PC | `PROTOCOL-client.md` |
| PV | `PROTOCOL-verified.md` |
| RS | `RESUME.md` |
| | R, PC, PV and RS are cited as of this repository's commit `3a0d40d7`, by heading: a numbered one as § and its number, another by its text, without a closing parenthesis or tag. A script is cited by the name that holds the lines. Only the captures, logs and dumps below are cited by line |
| L10, L14, L42, L43 | `probe/run10.tbprobe.log`, `run14`, `run42`, `run43` (line numbers). Each line's `ms` is `GetTickCount` since *that process* started (15.6 ms granularity), so only same-pid lines compare |
| A10, A14, A35, A37, A42, A43 | `probe/app-run10.txt` ... (decoded transcripts; times are ms on the socket clock, zero at the first HTTP packet) |
| S10:n | `probe/run10.sock` line n (single lines, headers hex-decoded; the file was not read otherwise) |
| ST14 | `probe/run14.stream` `#L <us>` records plus `run14.marks`: absolute QueryPerformanceCounter microseconds, comparable across processes (gitignored, present locally) |
| STR | `twinBASIC_ide_win32.dll.strings.txt` (the shell DLL) |
| CSTR | `twinBASIC_win32.dll.strings.txt` (the compiler/server DLL). The repository's copy is BETA 1055's since 2026-12-12, and the line numbers here are its own; the strings cited are the same in 995's file 1,547 lines earlier, but for the LLVM cache's pipe name |
| CX | `appendix/core_xref.c`: Ghidra's analysis of BETA 995's compiler DLL, with 995's addresses (the DLL beside it is 1055's since 2026-12-12; `run_core.bat` redoes the analysis) |
| MJ@n | `<install>\ide\main.js`, JS string offset (same convention as PC) |
| M2@n | `<install>\ide\main2.js` |
| INST | a file or PE header of `%USERPROFILE%\Desktop\twinBASIC_IDE_BETA_995\` |
| WH, TI, TP, TR | docs repo: `WIP.Harness.md`, `scripts/lib/tb-ide.mjs`, `tb-project.mjs`, `tb-registry.mjs`, as of its commit `8169dd30` |

**Caveats that apply to everything below**

1. BETA 995 only. Every capture is the **win32** target. No win64 compiler was ever probed (the probe replaced the four
   `twinBASIC_win32*.exe` stubs only, RS "Tools" / `probe/session.mjs`, the loop that copies the four stubs).
2. All captures ran through the probe: `probe_shell.exe` replaces `twinBASIC.exe`, four 133 KB stubs replace the compiler
   stubs, and every child logs each call (R "Dynamic probe: processes and handshake", "Dynamic probe: socket capture"). **Absolute times are inflated**, and the live-stream runs (run14 onwards)
   look more so than run10 (a `settings` child finishes in 235 ms in run14 against 109 ms in run10: L14:229 vs L10:221). The only
   un-probed anchor is tbbuild's own total, 6.1-6.3 s for a one-file project (RS "Verified 2026-10-03").
3. The install copy lived at `%TEMP%\launcher-probe-9781\twinBASIC_IDE_BETA_995\` (no spaces in the path), under the
   harness's private desktop and job (TI launchIde, WH "The IDE runs inside a job").
4. Three statements in the notes are superseded: **R "Dynamic probe: socket capture"** ("a 14978-byte project tree", "93-byte project path and 1804-byte
   config JSON") describes frames that are really the `Initialize` request (17 + 967 + 13,994 = 14,978 B, A10:7), the
   `LoadProject` request and push 243; **PC §3.1** says StartCompiler carries "install root" but the capture shows
   `%APPDATA%\twinBASIC\` (A10:43, PV §2); **RS "Next jobs"** lists "how the native host spawns the compiler and makes the
   passkey" as open but R "Dynamic probe: processes and handshake" answers it (the child makes the passkey).

---

## At a glance

1. The shell spawns three kinds of child with one pattern: anonymous stdout pipe, `bInheritHandles=1`, `NORMAL_PRIORITY_CLASS`, no cwd, no
   environment block (section 1.2).
2. **The compiler (and the page's HTTP server) make their own passkey and ports and print them to stdout**: DWORD port + 38-char braced GUID
   (2.1). The command line is only `--compiler=<decimal HWND>`. Any decimal number works, 0 included: a compile and a build need no
   window (CONFIRMED, the headless spike, 10.2).
3. The first compiler is always `noDEP_LAA`; it replies **-5** (project is not LAA) after the 243/24 exchange; the host kills it with `taskkill`
   plus `TerminateProcess` and starts `noDEP`. The right stub is a function of `project.depAware` and `project.largeAddressAware` (3.2-3.5).
4. Root handshake: `22, 0, 1` (LoadProject carries a **path**), answer **243 with 24** and each **255 with 4** (the package file
   `<install>\packages\<id>\package.twinproj`, base64), then `41, 3`, connect fs/language/debugger, `40`, `31` (section 4).
5. A compile needs nothing from the client on `language` or `debugger`. **There is no compile-done event**: done = every `.twin` source has
   published since the latest `compilationStarted` (5.4).
6. Build = `doBuild` on the debugger channel; success is the console line `[LINKER] SUCCESS created output file '<path>'`; LLVM adds
   `setBuildProgress` and, on the first build, a `twinBASIC_win64.exe --cache=1` child (6).
7. Nothing shuts a compiler down cleanly: the page kills it (`taskkill /F`). Do the same, under a kill-on-close job (7).
8. Timing, probe-inflated: root handshake to compile done ~0.9 s (median), of which LoadProject ~0.9 s and the compile ~5 ms; launcher start to
   compile done 2.6-5.0 s (median 3.3 s) (8).
9. Licence key goes in PreInitialize's last field; the tier comes back in push 250 about 1.0 s after StartCompiler and gates LLVM inside the
   compiler (9).

---

## 1. Process tree

### 1.1 Who spawns whom (CONFIRMED, L10 and L14)

```
twinBASIC.exe  "<project.twinproj>"            GUI stub; LoadLibraryA("bin\twinBASIC_ide_win32.dll"); TWINBASIC_INIT
 |  [the shell IS twinBASIC_ide_win32.dll, in this process; it also loads bin\twinBASIC_win32.dll in-process, L10:17-18]
 |  WebView2: EmbeddedBrowserWebView.dll loaded in-process (L10:34); the runtime spawns its own msedgewebview2 processes
 +- bin\twinBASIC_win32.exe --ide=<shell pid>                        HTTP server for ide\   [L10:66-72]
 +- bin\twinBASIC_win32_LAA.exe settings "<pkg>.twinpack"             one per user package, serial, short-lived [L10:159-164 ...]
 +- bin\twinBASIC_win32_noDEP_LAA.exe --compiler=<HWND>               compiler #1, rejected with -5 [L10:984-989]
 |     +- twinBASIC_nativedbg_win32.exe <compiler pid>                [L10:1075-1081]
 +- taskkill /PID <compiler #1> /F                                     [L10:1085-1089]
 +- bin\twinBASIC_win32_noDEP.exe --compiler=<same HWND>              compiler #2, does the work [L10:1095-1100]
       +- twinBASIC_nativedbg_win32.exe <compiler pid>                [L10:1186-1197]
       +- (first LLVM build only) twinBASIC_win64.exe --threads=1 --keepalive=1 --cache=1   [L42:1249-1254, L43:1252-1255]
```

Under the harness the IDE counted 13 processes: shell, page server, compiler, native debugger, seven WebView2 processes and
two console hosts (WH "The IDE runs inside a job").

### 1.2 Spawn table (verbatim from the shell's `CreateProcessW` hook)

All of rows 1-4 use `lpApplicationName = NULL`, `lpCurrentDirectory = NULL`, `lpEnvironment = NULL`, `lpDesktop = NULL`
(the log prints `desktop=inherited`).

| # | child | parent | `lpCommandLine` | inherit / flags / stdout | evidence |
|---|---|---|---|---|---|
| 1 | page server | shell | `<install>\bin\twinBASIC_win32.exe --ide=<shell pid>` (exe path **unquoted**) | `bInheritHandles=1`, `flags=0x20` (NORMAL_PRIORITY_CLASS), `hStdOutput` = anonymous pipe write end | CONFIRMED L10:66-72, L14:69-73, L42:70-73, L43:70-73 |
| 2 | `settings` | shell | `<install>\bin\twinBASIC_win32_LAA.exe settings "%APPDATA%\twinBASIC\packages\<name>.twinpack"` (package path quoted) | same as 1; the shell reads stdout in 16,384-byte reads to EOF (`ERROR_BROKEN_PIPE`=109); the child writes 1,271 / 1,785 / 1,848 bytes of settings JSON and calls `ExitProcess(0)` | CONFIRMED L10:159-164, 303-304, 385; L14:165-169, 229-230, 311 |
| 3 | compiler #1 | shell | `<install>\bin\twinBASIC_win32_noDEP_LAA.exe --compiler=8461012` | same as 1; `8461012` = 0x811AD4, a decimal window handle | CONFIRMED L10:984-989 |
| 4 | compiler #2 | shell | `<install>\bin\twinBASIC_win32_noDEP.exe --compiler=8461012` (same HWND) | same as 1 | CONFIRMED L10:1095-1100; L14:1003, 1130 (both `--compiler=5577594`) |
| 5 | native debugger | **compiler** | `lpApplicationName=<install>\bin\twinBASIC_nativedbg_win32.exe`, `lpCommandLine=twinBASIC_nativedbg_win32.exe <compiler pid>` | `bInheritHandles=0`, `flags=0x0`, env NULL, cwd NULL | CONFIRMED L10:1075-1081, 1091, 1186-1197 |
| 6 | killer | shell | `taskkill /PID <old compiler pid> /F` | `bInheritHandles=0`, `flags=0x10` (CREATE_NEW_CONSOLE) | CONFIRMED L10:1085-1089, L14:1119-1123 |
| 7 | LLVM cache server | **compiler** | `lpApplicationName=<install>\bin\twinBASIC_win64.exe`, `lpCommandLine=twinBASIC_win64.exe --threads=1 --keepalive=1 --cache=1` | `bInheritHandles=0`, `flags=0x0` | CONFIRMED L42:1249-1254, L43:1252-1255; run62 and run63 show the same lines with the shipped stub and with tbprobe's, which hosts the process (24 log lines, no socket record) and does not change the build |

Notes on the rows:

- **The page server and the compilers are the same executable family** (`twinBASIC_win32*.exe` = stub; options parsed by
  `twinBASIC_win32.dll` from `GetCommandLineW`: `--ide= --threads= --keepalive= --cache= --cef= --compiler= --nocompile --host=
  --hostPort= --rootPort= --fsPort= --debugPort= --lspPort= --cmdLine= --overwrite --pass= --migrate= --createFusion=
  --rebuildTypelib=`) [DOCUMENTED R "Compiler / server DLL"; CSTR:27039-27066]. The stub only does `LoadLibraryA("twinBASIC_win32.dll")` +
  `TWINBASIC_INIT`, exit codes 0xEAEA1112 (DLL missing) / 0xEAEA1111 (entry missing) [DOCUMENTED R "Stubs",
  `appendix/stubs_decompiled.md`].
- The compiler's own command-line **verbs** (not `--` options) are `export`, `import`, `settings`, `licence`, `changelog`,
  `readme`; there is **no build verb** (usage text: `twinbasic_win32.exe export ... | import ...`) [DOCUMENTED
  CSTR:27068-27082].
- **Row 2 purpose** (CONFIRMED+): `settings` prints a package's settings JSON; the three outputs' `project.id` values
  (`{4EE417B6-…}`, `{36057D8B-…}`, `{1FCDB98D-…}`) are exactly the three `!{GUID}?` entries at the end of the `Initialize`
  package string (A10:7; decode of L10:222-303, 451-564, 742-859). The page triggers it through `hostAppObject.ReadProjectSettings`
  (one call per `%APPDATA%\twinBASIC\packages\*` entry, MJ@966008 `refreshLocalPackagesInfo`, DOCUMENTED+). It runs **before** the first
  compiler, serially: 0.47 s for three packages in run10 (shell clock 954-1422 ms, lines 159-977) and 0.9 s in run14 (1281-2187 ms,
  lines 165-994).
- **Row 6 is page-initiated** (DOCUMENTED+ MJ@1058055): `forceTerminate()` calls `hostAppObject.Shell("taskkill /PID <pid> /F", 0)`
  with the pid from the PreInitialize reply, then closes the root WebSocket. So `taskkill` is spawned by the host's generic `Shell`
  method (flags 0x10 in that spawn). The host then calls `TerminateProcess(old pid, 0)` in the same millisecond as, and immediately
  before, the next compiler's `CreateProcessW` (CONFIRMED L14:1126-1133; first resolved lazily at L10:1094). That this call sits inside
  `CreateCompilerInstance` is inferred.
- **Row 7 timing** (CONFIRMED+): spawned by the compiler 3.8 ms after the first LLVM `doBuild` request (request at sock 3457.204 ms,
  `CreateProcessW` at 3460.98 ms, returning 34 ms later, from `run42.stream` against A42:66). It is not spawned at compiler start.
  Its registration pipe is machine-global: `\\.\pipe\twinBASIC.LLVMCache.Registration.v3` on BETA 995, `.v6` on 1055 (CSTR:25466), so concurrent compilers
  share one cache process (RS "Verified 2026-10-03" notes concurrent LLVM builds hang now and then).

### 1.3 Environment, working directory, handles, creation flags

- **Environment.** Every spawn passes `env = NULL`, so each child inherits the shell's environment unchanged (CONFIRMED
  L10:71, 163, 988, 1099; R "Dynamic probe: processes and handshake"). The shell sets nothing for its children. What the harness puts in the shell's environment
  (and so everyone's): `TEMP`/`TMP` (per-IDE folder), `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<p>
  --remote-allow-origins=*`, `WEBVIEW2_USER_DATA_FOLDER`, `TB_ADDIN_TEST=1` (TI launchIde). **Concurrent compilers need distinct `TEMP`:**
  type-library finalisation writes there and failed 8 times in 192 builds with one shared folder against 0 in 192 with one each
  (TI launchIde).
- **Environment the shell itself reads** (DOCUMENTED STR:6645-6649, R "Shell DLL"): `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER`,
  `WEBVIEW2_USER_DATA_FOLDER`, `WEBVIEW2_RELEASE_CHANNEL_PREFERENCE` (the runtime itself reads `..._ADDITIONAL_BROWSER_ARGUMENTS`).
  Default WebView2 user-data folders: `%LOCALAPPDATA%\twinBASIC\v0\` (`twinBASIC_Admin\v0\` when elevated), and
  `twinBASIC_WebPanel\v0\` for the extra web-panel view (DOCUMENTED+ STR:5952-5955; the folders exist on disk).
- **Working directory.** `NULL` for all spawns, so the children get the shell's. The real stub finds its DLL with a
  **relative** `LoadLibraryA("bin\twinBASIC_ide_win32.dll")`, so the shell is normally started with cwd = install root
  [DOCUMENTED R "Process chain", `appendix/stubs_decompiled.md`]. Nothing in a capture depends on the compilers' cwd.
- **Handles.** For rows 1-4 `bInheritHandles=1` and `hStdOutput` is the write end of a `CreatePipe` made just before; the
  child's own `GetStdHandle(STD_OUTPUT_HANDLE)` is the same numeric value (CONFIRMED: shell `write=00000724`, L10:984; compiler
  `WriteFile(std OUT 00000724` L10:1064). **UNKNOWN:** `STARTUPINFO.dwFlags`, `hStdInput`, `hStdError`, `wShowWindow` and the
  pipe's `SECURITY_ATTRIBUTES` are not logged (`probe/probe.c, H_CreateProcessW` logs only app, command line, cwd, inherit, flags, env pointer,
  `hStdOutput` and whether `lpDesktop` is set).
  `bInheritHandles=1` also hands over any other inheritable handle of the shell.
- **Console windows.** The children are console-subsystem exes (R `appendix/stubs_decompiled.md`) and no `CREATE_NO_WINDOW` flag
  is used (flags are 0x20/0x0/0x10), so how the real shell keeps consoles from showing is **UNKNOWN** (probably `wShowWindow`,
  which is not logged). A reimplementation should set `CREATE_NO_WINDOW` or `SW_HIDE` itself; untested against these exes.
- **Priority class** is NORMAL (0x20) for rows 1-4 (rows 5-7 pass 0x0 or 0x10).

### 1.4 Job objects

- **The shell creates none.** No `CreateJobObject*` import or string in `twinBASIC_ide_win32.dll` (CONFIRMED+ by grep of
  STR and `appendix/dump_twinBASIC_ide_win32.dll.txt`), and none among the shell's late-bound kernel32 lookups, which the probe logs
  by name: `RtlMoveMemory, GetModuleFileNameW, GetCurrentProcessId, CreatePipe, CloseHandle, ReadFile, GetExitCodeProcess,
  ExpandEnvironmentStringsW, MultiByteToWideChar, TerminateProcess` (L10 `GetProcAddress` lines; `probe.c, H_GetProcAddress`).
- The compiler/server DLL **imports** `CreateJobObjectA`, `SetInformationJobObject`, `AssignProcessToJobObject`,
  `SetHandleInformation`, `QueryFullProcessImageNameW` (`appendix/dump_twinBASIC_win32.dll.txt:454-456, 474, 494`). Whether any is
  called on the launch or compile path is **UNKNOWN** (the probe hooks none of them).
- The **harness** puts the IDE in a `KILL_ON_JOB_CLOSE` job (suspended start, assign, resume) so that a compiler started during a
  tree kill is not orphaned (WH "The IDE runs inside a job"). That job is the harness's, not the IDE's.

### 1.5 WebView2

- In-process in the shell: `LoadLibraryExW(...\EdgeWebView\Application\154.0.4258.48\EBWebView\x86\EmbeddedBrowserWebView.dll)`
  then `CreateWebViewEnvironmentWithOptionsInternal` (CONFIRMED L10:34, 38; DOCUMENTED R "Shell DLL"). The user agent is the fixed string
  `twinBASIC` (S10:3). The WebView2 browser/renderer processes are spawned by the runtime, not by the shell's `CreateProcessW`, so
  their command lines are **UNKNOWN** (not hooked).
- Not on the critical path after ~0.5 s: the first HTTP request reaches the page server 1-4 ms after the server wrote its port
  (ST14: handshake 754.4 ms, first request 756.2 ms; the 19-run table in section 8.3 gives 1-4 ms).
- The page talks to the host through `chrome.webview.hostObjects.hostAppObject` (60 distinct members, Appendix A) and
  `chrome.webview.postMessage` / `message` events (`WINDOW-NORMAL`, `WINDOW-MAXIMIZED`, `WINDOW-CLOSE`, `ACTIVATE`, `DEACTIVATE`)
  (DOCUMENTED+ MJ@1095997).

### 1.6 How each process ends

| process | at compiler restart | at IDE exit |
|---|---|---|
| compiler | page: `Shell("taskkill /PID <pid> /F",0)`, then WS close (DOCUMENTED+ MJ@1058055); host: `TerminateProcess(old,0)` then spawn (CONFIRMED L14:1119-1133, L10:1085-1100). The old compiler's sockets just close; no close frame appears (PV §6) | `WINDOW-CLOSE` -> `closeProjectSafely(() => hostAppObject.Exit("ignore"))` (DOCUMENTED+ MJ@1095997); `closeProjectNow` calls `forceTerminate` (MJ@1098133), so the same `taskkill` runs when a project is open. **The host's `Exit` was never captured: UNKNOWN** what it kills |
| `settings` | self: `ExitProcess(0)` once the JSON is written (CONFIRMED L14:311, 576, 875; L42:311) | n/a |
| native debugger | not observed; it attaches with `DebugActiveProcess` / `WaitForDebugEvent` and the strings include `DebugSetProcessKillOnExit` (`twinBASIC_nativedbg_win32.exe.strings.txt:27-31`). **UNKNOWN** whether it exits with its compiler | not observed |
| page server | n/a | **DOCUMENTED:** `--ide=<pid>` does `OpenProcess(SYNCHRONIZE)` + a watcher thread (CX:355-381; R "Compiler / server DLL"); the thread body is a trampoline (`core_annot_all.txt:28773`, `1EACF526 call dword ptr [eax+4]`) whose target was not decompiled. Not captured |
| LLVM cache server | `RequestTerminateLlvmCacheServer (44)` ends it cleanly, sent by "Restart compiler and flush LLVM cache" (DOCUMENTED PC §3.1; DOCUMENTED+ MJ@724684 `tbCompiler_RestartAndFlushLlvmCache`); an ordinary restart does not (`--keepalive=1`) | UNKNOWN |
| everything, in a capture | the session ended each IDE with `taskkill /PID <shell> /T /F`; the page server and compiler #2 were still running at that moment (CONFIRMED R "Dynamic probe: processes and handshake") | harness: tree kill or job close (TI killTree, WH "Compiling a twinBASIC project without the IDE in front of you", "The IDE runs inside a job") |

An orphan hazard exists: a compiler started while a tree kill walks the tree outlives it, with its native debugger, still holding
the install's files (CONFIRMED WH "The IDE runs inside a job"). So a host must end its own compilers; it cannot rely on a compiler-side watcher.

---

## 2. Passkey, ports, the page's HTTP server

### 2.1 The child makes the passkey and the port; the host only relays them

- Neither value is on any command line (L10:69, 986, 1097) and no environment variable carries them: **the compiler is never told a
  passkey; it makes one.** The **child binds its sockets, then writes to its stdout pipe a 4-byte little-endian DWORD port followed by a
  38-byte ASCII braced GUID passkey**; the shell reads them with two `ReadFile` calls, `want 4` then `want 38` (CONFIRMED).
  - Page server: bind `127.0.0.1:0` -> 43243 (L10:132-134), `eb a8 00 00` + `{978C18DF-E97D-422F-AFCB-781D0914DEB1}` (L10:135-150); the
    shell read at L10:141-150.
  - Compiler #1: bound 43265..43270 (L10:1046-1063), `01 a9 00 00` + `{8AC49D17-BCF9-4E55-8521-9CD24BFBF588}` (L10:1064-1083).
  - Compiler #2: bound 43274..43279 (L10:1157-1174), `0a a9 00 00` + `{B2270B45-5C01-497F-AEEB-F8F05F61BACA}` (L10:1175-1194).
- The passkey is a random GUID per process; every compiler has its own (PV "Additions to the spec"; five distinct keys seen in run10 and run14: A10:3, 16;
  A14:89, 99, and the page server's in run10). How the child generates it is not visible (no hook on `CoCreateGuid`/`UuidCreate`).
- After the handshake the compiler writes its banner `\ntwinBASIC v0.15.995 by TWINBASIC LTD.\n\n` as three writes of 1, 37 and 1
  bytes (L10:1198-1208) to the same pipe; the shell **never reads past byte 42** of a compiler pipe (no further `ReadFile` on it).
- **UNKNOWN:** whether the options `--pass=`, `--rootPort=`, `--fsPort=`, `--debugPort=`, `--lspPort=`, `--hostPort=` (CSTR:27047-27055,
  R "Compiler / server DLL") let a client fix the passkey or the ports. None is used in any capture.

### 2.2 Which port is root, how the others are found

- **Root = the first of six consecutive ephemeral binds** (the OS hands out successive ports), and it is the port written to the
  pipe. The next five are, in order, `fs, debugger, lsp, formImage, liveBackup`, delivered in the `Initialize` reply
  (CONFIRMED A10:8: 43266, 43267, 43268, 43269, 43270; A10:21: 43275..43279; R "Dynamic probe: processes and handshake"). All bind `127.0.0.1` only.
- fs, lsp and debugger connections matched those ports (A10:110-112); formImage and liveBackup were allocated and never connected
  (PV "Additions to the spec", §6).

### 2.3 How the page and host learn them

- **Host to page** (DOCUMENTED+ MJ@1023036-1023551; PC §1): `hostAppObject.CreateCompilerInstance(isPrimary, "win32"|"win64", noCompile,
  liveDEP, liveLAA)` spawns the compiler, reads the 4 + 38 bytes and returns the **root port**; then
  `hostAppObject.GetCompilerPassKey("ignore")` returns the passkey. A returned `0` means failure; a returned `8075` is remapped to
  `9015` by the page (so a host must never return 8075). `isPrimary=false` is used for the "additional compiler" that
  `loadProjectForImport` starts, without killing the primary.
- **URLs** (CONFIRMED A10:4, 17, 51, 61, 68; PC §1): `ws://localhost:<root>/<passkey>/root`, and `/fs`, `/language`, `/debugger` on the
  ports from `Initialize`. On the wire the braces are percent-encoded: `GET /%7B8AC49D17-...%7D/root HTTP/1.1` with
  `Host: localhost:<port>`, `Origin: http://localhost:<http port>`, `User-Agent: twinBASIC`, standard RFC 6455 headers, and an offer
  of `permessage-deflate` that the server does **not** accept (the 101 has no `Sec-WebSocket-Extensions`, and carries
  `Set-Cookie: s=<32 hex>; HttpOnly`) (S10:55-56, hex-decoded). The formImage socket would use
  `/<serverID>/` instead of the passkey (PC §1; never connected). Client frames are masked and server frames are not (R "Dynamic probe: socket capture").
- **UNKNOWN:** whether the compiler checks `Origin`, `Host` or `User-Agent` (every captured upgrade carried the page's values).

### 2.4 The page's HTTP server

- **Process:** `bin\twinBASIC_win32.exe --ide=<shell pid>` (L10:69, R "Process chain"). **Port:** ephemeral (43243 in run10, 50716 in run14,
  L14:137). **Key:** its own GUID, not shared with any compiler (PV "Additions to the spec"). The server is spawned first, ~0.4-0.7 s after the shell
  starts (section 8.3), and writes its handshake 16-32 ms after its own process starts (L14:139, L10:135).
- **What the WebView navigates to** (CONFIRMED S10:3; DOCUMENTED STR:6222-6224 `http://localhost:` + `/main.htm`):
  `http://localhost:<port>/<{GUID}>/main.htm`, sent as `GET /%7B978C18DF-...%7D/main.htm`, `Host: localhost:43243`.
- **What it serves:** `<install>\ide\` as plain keep-alive HTTP (main.htm, `*.js`, `*.css`, codicon, monaco); no WebSocket, no API
  (R "Dynamic probe: socket capture"). A path without the key gets `HTTP/1.1 404 bad passkey` (R "Dynamic probe: socket capture", PV "Additions to the spec"). Responses carry `Cache-Control: no-cache, no-store`,
  `Access-Control-Allow-Origin: *`, `Set-Cookie: s=<32 hex>; HttpOnly`, and the browser sends the cookie back on later requests
  (S10:4, S10:13); whether the server enforces it is **UNKNOWN**.
- **Template quirk** (CONFIRMED+ S10:4 against the on-disk file): `ide\main.htm` line 3 is `<base href="/{PASSKEY}/">`; the server
  substitutes the 38-character GUID but keeps the on-disk `Content-Length` (12,583), so the served body ends 29 bytes early
  (mid-tag, `...\t\t</di`). Harmless to the browser; a reimplementation that serves the page itself should send the true length.
- The page's online calls (package repository, version checks) go straight to `https://www.everythingaccess.com` by XHR
  (DOCUMENTED+ MJ@634865); the page server proxies nothing.

---

## 3. The two-compiler start

### 3.1 What differs

| | compiler #1 | compiler #2 |
|---|---|---|
| stub | `twinBASIC_win32_noDEP_LAA.exe` | `twinBASIC_win32_noDEP.exe` |
| arguments | `--compiler=<HWND>` | `--compiler=<same HWND>` |
| cwd, env, inherit, flags, desktop | identical | identical |
| pid, passkey, ports | 36284, `{8AC49D17-…}`, 43265-70 | 29912, `{B2270B45-…}`, 43274-79 |
| messages | `22, 0, 1, 24`, then LoadProject -> **-5** | `22, 0, 1, 24, 4×4, 41, 3, 40, 31` and the compile |

(CONFIRMED L10:984-991, 1095-1102; A10:3-47.) The HWND is the same for both and for every later restart (L14:1003, 1130;
R "Open probes"); it is a decimal window handle the compiler resolves with `GetWindowThreadProcessId` to find the IDE's pid (DOCUMENTED CX:692-693;
R "Compiler / server DLL"). **UNKNOWN:** which window it is, and what happens with 0 or a stale handle (open probe 1, R "Open probes"). One hint: a compiler started
after its IDE had died ran on as an orphan (WH "The IDE runs inside a job"), so a dead handle did not make it exit at once.

### 3.2 What the stubs are

The four stubs have identical code; they differ only in two PE bits (CONFIRMED+ INST, PE headers read):

| stub | LAA (`Characteristics & 0x20`) | NX_COMPAT (`DllCharacteristics & 0x100`) |
|---|---|---|
| `twinBASIC_win32.exe` | 0 | 1 |
| `twinBASIC_win32_LAA.exe` | 1 | 1 |
| `twinBASIC_win32_noDEP.exe` | 0 | 0 |
| `twinBASIC_win32_noDEP_LAA.exe` | 1 | 0 |
| `twinBASIC_win64.exe` | 1 (64-bit, PE32+) | 1 |
| `twinBASIC_win64_noDEP.exe` | 1 | 0 |

More of their headers (CONFIRMED, `pe-flags.mjs`, BETA 995, 2026-10-04): all six are console-subsystem (WINDOWS_CUI, subsystem
version 5.1), DYNAMIC_BASE and TERMINAL_SERVER_AWARE, and the two win64 ones HIGH_ENTROPY_VA, with image base `0xEAEAEA80000000`.
Their sections are byte-identical across variants; each file is 29,008 bytes, ending in an 11,176-byte Authenticode certificate
table, and its stored PE checksum does not match its contents. `twinBASIC.exe` is GUI (subsystem 6.0), DYNAMIC_BASE, NX_COMPAT,
TERMINAL_SERVER_AWARE, not LAA, and signed the same way. `build.mjs` reproduces every one of those flags in tbprobe's seven builds
(facts-tb.md section 1).

The shell's string table lists exactly these six names plus ` --nocompile` and ` --compiler=` (DOCUMENTED STR:6025-6036); the mapping is
`(arch, DEP, LAA) -> stub`, and ` --nocompile` is appended for the toolbar's "safeMode" (`buildConfigSelector` options `win32`,
`win64`, `nocompile`; DOCUMENTED+ M2). The `settings` verb uses `twinBASIC_win32_LAA.exe` (STR:6049-6051). **win64 spawns, CONFIRMED
(run64 under tbprobe, run65 under the C probe, `--arch win64`):** after the project has compiled in win32, the target switch ends the
win32 compiler (`taskkill /PID <pid> /F`, then `TerminateProcess`) and the shell starts `<install>\bin\twinBASIC_win64_noDEP.exe
--compiler=<same HWND>` in the form of the win32 spawns (`inherit=1`, `flags=0x20`, stdout a pipe); a project without `depAware` takes
the `_noDEP` stub first time (`LoadProject` accepted at once). The win64 compiler starts `twinBASIC_nativedbg_win64.exe <its pid>`.

### 3.3 Why LoadProject replies -5

- The compiler runs the user's program in its own process, so the compiler process's own **LAA** and **DEP** state must match the
  project's `project.largeAddressAware` and `project.depAware` settings (DOCUMENTED+ MJ@77444-78143, the settings editor's text;
  "64-bit builds always have LAA ON").
- The page's first guess is fixed: `liveDEPOption=false`, `liveLAAOption=true` -> `noDEP_LAA` (DOCUMENTED+ MJ@989288).
- The probe project's Settings JSON has neither key (CONFIRMED+ decode of S10:62), i.e. both default to false; `noDEP_LAA` therefore
  mismatches on LAA and the compiler answers **code -5, empty payload**, 4.7-13.8 ms after the request (A10:13; A14:13; median 6.2 ms
  over 34 runs). Error codes: -4 wrong DEP, -5 wrong LAA, -6 both (PC §2.1).
- The compiler decides **after** the settings round trip: the `LoadProject` request, push 243, the client's 24, and only then the -5
  (0.19 ms after the 24 reply, A10:11-13). The IDE's new-project dialog may change settings there, which is why.
- IDE-created projects set `project.largeAddressAware=true` (DOCUMENTED+ MJ@1042880), so for them the first guess is right and
  there is no second compiler. **CONFIRMED** (run66 under the C probe, run67 under tbprobe): `projects/diag-load-laa`, diag-load with
  only `"project.largeAddressAware": true` added, starts `twinBASIC_win32_noDEP_LAA.exe --compiler=<HWND>`, which answers `LoadProject`
  with code 0 at once (run55's diag-load answers -5); no `taskkill`, no second compiler, 6 processes against 7. The harness's projects
  (packed by impexp) lack the key, hence the detour in every capture.

### 3.4 What happens in between (CONFIRMED + DOCUMENTED+)

1. -5 arrives (sock 1188.4 ms, A10:13). The page flips `liveLAAOption` (DEP for -4, both for -6), and calls `closeProjectNow(...)`,
   which calls `forceTerminate()`: host `Shell("taskkill /PID <pid> /F",0)` and `webSocket.close()` (MJ@1047300-1049100, @1058055).
   - run14: `taskkill` spawned 10 ms after the -5 reply (ST14: 3035.7 -> 3046.1 ms).
2. The page calls `loadProject(path, retry=true)` with `g_UseLastMassagedSettings=true`; one retry only, a second mismatch shows the
   "MISMATCHED LAA OR DEP AWARENESS" dialog.
3. `ensureWebsocketConnected` -> `createCompilerInstance` -> host `CreateCompilerInstance` (second call): the host calls
   `TerminateProcess(old, 0)`, then spawns the new stub (the order is CONFIRMED; that both belong to `CreateCompilerInstance` is
   inferred). **~270-300 ms pass between the `taskkill` spawn and the next
   `CreateProcessW`** (run10: 1719 -> 1985 ms on the shell clock; run14: 3046.1 -> 3350.4 ms). The cause is not captured; it is the
   length of `taskkill.exe`'s own run, probably waited out (inferred; `GetExitCodeProcess` is resolved lazily at L10:152).
4. The new compiler's handshake is read and the page connects 1-6 ms later (section 8.3); `22, 0, 1, 24` repeat (A10:18-25).

### 3.5 Can a client start the right compiler the first time?

**Yes in principle, UNKNOWN in practice.** The right stub is a pure function of (target arch, `project.depAware`,
`project.largeAddressAware`) as they stand after the 243/24 exchange, with absent keys meaning false (CONFIRMED: absent keys + `noDEP`
accepted, absent keys + `noDEP_LAA` rejected). A client that reads the project's `Settings` before launching (it is JSON inside the
`.twinproj` container, which the docs repo's `impexp` already parses) can pick the stub and skip the whole detour (saves the first
compiler's start, the kill, and the 0.42-1.1 s gap; medians in 8.4). **UNKNOWN:** whether the `settings` verb also accepts a `.twinproj`
(it was only run on `.twinpack` files); whether a project with `depAware=true` needs only a DEP retry. win64, **CONFIRMED** (run64): the
page started `twinBASIC_win64_noDEP` for a project with no `depAware` and `LoadProjectFromMemory` (op 2, the project file as base64 plus
its path) was answered at once; the spike's -4 on a wrong stub (`spike/RESUME.md`) shows only DEP can mismatch. After a target switch the
page loads the project with op 2 in place of `LoadProject` (op 1) (run64, the third root connection's opcodes `22,0,2,24,4,4,4,4,41,3,40,31`).
The page's alternative is also cheap for a client: spawn `noDEP_LAA`, react to -4/-5/-6 by flipping and respawning,
and kill with `TerminateProcess` at once instead of the ~300 ms wait.

---

## 4. The root handshake, message by message

### 4.1 Framing (CONFIRMED PV §1; DOCUMENTED PC §2.1)

- WebSocket binary frames, little-endian. **Client frame payload:** `u8 opcode, i32 requestId, body`. `requestId` starts at 0 per
  socket and rises by 1 (A10: ids 0..11). **Server reply:** `i32 requestId, i32 code, payload`. **Push:** `requestId = -1`, `code` =
  push type. Code 0 is success; negatives are errors; every request gets a reply (PV §1), not necessarily in request order (the
  LoadProject reply arrived after replies 3..7, PV §1).
- Body helpers: `request1(op, a)` = raw `a`; `request1a(op, i, a)` = `i32 i`, raw `a`; `request2(op, a, b)` = `i32 len(a)`, `a`, raw `b`;
  `request2a(op, i, j, a, b)` = `i32 i`, `i32 j`, `i32 len(a)`, `a`, raw `b`. Strings are UTF-8, never terminated; the last field runs to
  end of frame (PC §2.1).
- Client WS frames are masked, server frames unmasked (R "Dynamic probe: socket capture"). A large client message is fragmented by the browser: the 3.78 MB
  package message went out as 58 frames (about 64 KB each), 11 and 4 for the smaller ones (PV §1). Server frames are unfragmented
  (PV §1). Whether the server accepts one 3.8 MB frame is **UNKNOWN**.
- There is no ping/pong/close frame in any capture (PV §6).

### 4.2 The sequence on the working compiler (CONFIRMED A10:16-47, run10, sock ms)

```
1615.6 WS open  -> 1616.4 C 22 PreInitialize      reply 1616.5 (+0.10 ms) compiler pid
                   1617.5 C 0  Initialize         reply 1617.9 (+0.43 ms) 5 ports + serverID
                   1618.1 C 1  LoadProject (id 2) (reply held back)
                   1618.5 S push 243 MassageSettings        1621.0 C 24 -> reply 1621.1
                   1621.2 S push 255 .{54F90FBF-…}_VBA      1692.3 C 4 (763 KB b64)   reply 1699.7
                   1699.7 S push 255 .{8BEB50D8-…}_VBRUN    1728.8 C 4                reply 1731.4
                   1731.8 S push 255 {F50B82D0-…}_VB        2013.7 C 4 (3.78 MB b64)  reply 2061.4
                   2061.5 S push 255 {C192FB39-…}_AppGlobalClassObject  2071.2 C 4    reply 2071.9
                   2362.5 S reply to LoadProject: code 0 + project info   (744.4 ms after the request)
                   2363.1 C 41 InMemoryFileSystemBase64     reply 2363.2 (+0.13 ms)
                   2366.8 C 3  AllProjectsLoaded            reply 2367.0 (+0.24 ms) build path
2368.3 fs WS open, 2373.3 language WS open, 2378.9 debugger WS open (page order fs -> lsp -> debugger; DOCUMENTED+ MJ@1054068)
                   2380.0 C 40 StartCompiler    reply +0.06 ms        compilationStarted 00000001 at 2380.055
                   2380.6 C 31 LoadAddins       reply +0.69 ms
                   3367.7 S push 250 KeyValidationResult (987.7 ms after StartCompiler)
```

Client opcode order `22,0,1,24,4,4,4,4,41,3,40,31`, ids 0..11 contiguous (A10:105-106). run14 is the same sequence (A14:14-53).

### 4.3 Request and reply layouts

| op | request body (after `opcode, id`) | reply (`code 0` unless noted) | observed |
|---|---|---|---|
| **22 PreInitialize** (must be first) | `i32 dpi*96`; ASCII `"<trace 0/1>,<llvmThreads>,<llvmSlowThresholdMs>,<llvmKeepCacheAlive 0/1>,<licenceKey>"` | `i32 compilerPid` (12-byte frame) | `144` (1.5 dpi); `0,1,10000,1,<88-char key>`; pid equals the socket's owner (A10:5-6, 18-19; PC §3.1; MJ@1034351) |
| **0 Initialize** | `i32 flags`; `i32 0`; `i32 len(a)`; `a` = packages string UTF-8; `b` = language JSON UTF-8 | five `i32` ports `fs, debugger, lsp, formImage, liveBackup` + 38-char `{GUID}` serverID (66 bytes) | flags `0x10`; `a` 967 B; `b` 13,994 B (268 keys); frame 14,978 B (A10:7-8, 20-21). Flag bits: 0 showAdvancedHoverInfo, 1 showHiddenMembers, 2 useHandlesImplementsSyntax, 3 showDebuggerMemUsage, 4 refreshExplorerIconCache (PC §3.1). `b` is `JSON.stringify(activeLanguageData)`: the parsed `locale\en-gb.lang` plus any user `.lang` (DOCUMENTED+ MJ@969345, @1034081) |
| **1 LoadProject** | UTF-8 **absolute path of the `.twinproj`** | text of 9 fields joined by `\|\|\|`: `verMajor, verMinor, verRevision, verBuild, isPackage(0/1), name, description, licence, visibility` (A10:38: `1,0,0,0,0,BuildAndExitSilent,Reproduces…,"",PRIVATE`); on error `-4/-5/-6` and an empty payload (only -5 was ever seen, A10:13) | reply is held until every pushed package has been supplied (A10:26-38) |
| **2 LoadProjectFromMemory** | `i32 len(a)`; `a` = **base64 text of the project container**; `b` = project file path UTF-8 | same as 1 | CONFIRMED+ A37:96 (`a` = `HKUL6g…` i.e. `1c a5 0b ea…`, `b` = a 73-byte path); used when a restart has unsaved changes (PV "Breakpoints") |
| **24 ProvideMassagedSettingsResult** | `i32 flags` (visual-styles 0/1); UTF-8 settings JSON, or empty | code 0, empty | `flags 0`, empty (A10:11-12). Answer to push 243. Empty = keep the project's settings; non-empty replaces them (the page sends a modified copy only after its New Project dialog, DOCUMENTED+ MJ@1042880) |
| **4 ProvidePackageFileData** | `i32 len(a)`; `a` = the pushed id echoed verbatim; `b` = the package file | code 0, empty | `b` is **base64 text** on the WebView2 host (A10:27-36); 0.7-47.8 ms to reply |
| **41 InMemoryFileSystemBase64** | none (5-byte frame) | UTF-8 base64 of the compiler's in-memory project | 3,132 chars = 2,349 B (A10:40); in run14 2,745 B (A14:36) = exactly the size of `diag-load.twinproj` on disk (CONFIRMED+ `projects/diag-load/diag-load.twinproj`); the page caches it for restarts |
| **3 AllProjectsLoaded** | none | UTF-8 `projectBuildPath`, template already expanded | `…\proj\Build\BuildAndExitSilent_win32.exe` (A10:42) |
| **40 StartCompiler** | UTF-8 `commonFolderRootPath` | code 0, empty | `%USERPROFILE%\AppData\Roaming\twinBASIC\` with trailing backslash (A10:43); it is **not** the install root. The page gets the string from `hostAppObject.CreateCommonFolders("packages\|themes\|locale\|addins\win32\|addins\win64", <root>)`, which also creates those folders (DOCUMENTED+ MJ@967691 `initHostAppObject`) |
| **31 LoadAddins** | the same string | code 0, empty | A10:45-46 |

Pushes seen: 243 `[i32 flags][settings JSON]` (A10:23, 1,792 B; sent 1.4 ms after LoadProject), 255 `[package id UTF-8]` ×4, 250
`[i32 result][UTF-8 key]`, 236 BuildCompleted (no payload). Opcodes and pushes not seen are listed in section 10.

### 4.4 Answers to the specific questions

**Does LoadProject carry a path or the project's bytes?** A **path** (op 1: A10:9). Bytes go in op 2 as base64 with the path
beside them (A37:96). The `.twinproj` the compiler reads is on disk; the container header is `1c a5 0b ea 01 00 <i32 nameLen> <name>`
(PV "Additions to the spec").

**Where do the package bytes come from?** CONFIRMED+ (capture against the install): the whole file
`<install>\packages\<id>\package.twinproj` base64-encoded. Evidence: the captured sizes 572,573 / 128,696 / 2,836,413 / 19,023 B
(A10:27-36) equal the file sizes of the four files, and the first 12 bytes base64 to the captured `HKUL6gEAAwAAAFZC`, `HKUL6gEABQAAAFZC`,
`HKUL6gEAAgAAAFZC`, `HKUL6gEAFQAAAEFw` (INST). The shell's strings hold `\packages\` and `\package.twinproj` (STR:6016-6017).
The host method is `GetPackageData(id)`; the page passes a string through unchanged, base64s a number array, or sends an
`ArrayBuffer` raw (DOCUMENTED+ MJ@977416); the WebView2 host returns a string.
**User packages** (DOCUMENTED+ MJ@1036773): if the pushed id is a key of the page's user-package table (`project.id` of each
`%APPDATA%\twinBASIC\packages\*.twinpack`, from the `settings` verb), the page answers with `ReadFileDataBase64(<full path of that
.twinpack>)`. No capture has a user package fetched, so the exact id form in that push (with or without `!`) is **UNKNOWN**; the
lookup in the code is by bare `{GUID}`.

**How is a package identified?** By a UTF-8 id string.
- Built-in: the **folder name** under `<install>\packages\` (`.{54F90FBF-5CDC-41D6-AEC2-983DEF203B07}_VBA`, `.{8BEB50D8-…}_VBRUN`,
  `{F50B82D0-…}_VB`, `{C192FB39-…}_AppGlobalClassObject`, ...); the `.` prefix is part of the folder name (VBA and VBRUN only).
  The GUID equals the project's `references[].id` (e.g. VB `{F50B82D0-…}` in the push-243 JSON, CONFIRMED+ S10:62).
- User: `!{project.id}` in the `Initialize` string; `{project.id}` as the key when the page serves it.
- **The `Initialize` package string** (CONFIRMED+): 19 entries, each terminated by `?`: the 16 folder names of `<install>\packages\` in
  sorted order (`.…_VBA`, `.…_VBRUN`, `{31FD…}_WinServicesLib`, `{4DF1…}_WinEventLogLib`, `{5D19…}_WebView2Package`,
  `{697A…}_CustomControlsPackage`, `{9847…}_TwinBasicAssertions`, `{99DE…}_tbIDE`, `{AD2C…0049}_cefPackage49`, `…0109`, `…0145`,
  `{C192…}_AppGlobalClassObject`, `{C1C6…}_WinNamedPipesLib`, `{D63C…}_WinNativeCommonCtls`, `{EA18…}_CustomControls`, `{F50B…}_VB`) then
  three `!{GUID}?`. This matches A10:7 name for name and in order. It also settles PC's "GetPackagesList entry format" question
  (PC §4). **Inferred, not tested:** the list tells the compiler the full id (prefix and suffix) of each available package, which it
  needs to push `255` for a referenced GUID.
- **Which packages the compiler asks for:** VBA and VBRUN in every capture (A10:26-37, A14:22-33), then the project's compiler-package
  references in order (here VB and AppGlobalClassObject, the ones in the push-243 JSON). One at a time, each push 0.06-0.37 ms after the
  previous reply (PV "Additions to the spec").

**What do 24, 41 and 31 do?**
- **24** answers push 243. The compiler sends the project's Settings JSON (`i32 flags` + JSON) at the start of LoadProject so the IDE
  may change it; it **blocks** until 24 arrives. The page may also show a modal first ("HKLM warning" when
  `project.dllRegisterLocalMachine && project.dllRegisterAfterBuild && !elevated`), which a headless client skips (DOCUMENTED+
  MJ@1042880). Skipping 24 stalls LoadProject.
  - **The compiler builds with the settings 24 returns** (CONFIRMED, Phase 3 step 1a, BETA 997, `phase3/build-check.mjs`). With
    `project.buildPath` set to `<dir>\${ProjectName}_${Architecture}.${FileExtension}` in the returned JSON (flags 0), the
    AllProjectsLoaded `buildPath` and the built file are under `<dir>`, and the project file is unchanged. With
    `project.dllRegisterAfterBuild` false, a build of the `_ActiveX DLL` template changed no key under `HKCU\Software\Classes`,
    `HKCU\Software\Microsoft\VBA` or `HKCU\Software\Microsoft\Office` (`phase3/build-regcheck.mjs`).
  - **A missing `project.dllRegisterAfterBuild` means true** (DOCUMENTED, BETA 997 main.js: the settings defaults hold
    `"project.dllRegisterAfterBuild":true`, and both 243 handlers do `if(i===undefined)i=true`). The template has no such key, so it
    registers by default; the build without the flag was not run, because it writes the user's registry.
- **41** fetches the compiler's in-memory copy of the project (the container, base64). The page caches it as
  `g_CurrentInMemoryProjectBase64` and replays it with op 2 on a restart (DOCUMENTED+ MJ@1047300). Not needed for one compile; whether
  the compiler needs 41 before 3 is **UNKNOWN**.
- **31** asks the compiler to load add-ins from `<install>\addins\<arch>\` and `%APPDATA%\twinBASIC\addins\<arch>\` (DOCUMENTED+
  MJ@1054068; the install ships `addins\win32\tbGlobalSearchAddIn1.dll`). Add-ins call back to the page through push 242 and expect
  modal-result replies (ops 26-29) (PC §3.2, §3.1). **UNKNOWN:** whether omitting 31 changes diagnostics; whether an add-in blocks
  the compiler when no client answers. Safest assumption: send 31 only if add-ins are wanted and a client can answer 242.

### 4.5 Order constraints that matter to a client

- Do not block on the LoadProject reply: the compiler sends 243 and four 255 pushes while it is outstanding, and each must be answered
  in turn (A10:22-38).
- The page sends StartCompiler only after **all three** auxiliary sockets are connected (DOCUMENTED+ MJ@1054068/@1054371): connect
  fs, language, debugger first. The compile takes about 4 ms, so a debugger socket opened after StartCompiler can miss
  `compilationStarted 00000001` (A10:69-70).
- `compilationStarted 00000000` fires when the debugger socket connects, before StartCompiler (A10:69); `00000001` follows StartCompiler
  by 0.07 ms (A10:70).

---

## 5. fs, language and debugger channels; the compile-done rule

### 5.1 fs (path `/<passkey>/fs`, binary, same envelope as root) (CONFIRMED PV §3)

- On connect the page sends op 0 DownloadFolderStructure (no body): reply `i64 FSVersion` + UTF-8 JSON
  `{"name":"","entries":[{"name":"<Project>","entries":[...]}]}`; an entry with `entries` is a folder; fields `readOnly`, `hidden`,
  `specialItemId` (1 References, 2 Resources, 3 Sources, 4 Settings, 5 ImportedTypeLibraries, 6 Miscellaneous, 7 Packages) (A10:52-53;
  PV §3). run10: 73 folders, 485 files.
- `ReadFileContent` (op 1) takes `/<Project>/Settings`-style paths with a leading `/` (PV §3); the page reads Settings twice at load
  (A10:54-57). Pushes on fs (255 file created, 254 folder created, 253 deleted) start with an `i64 FSVersion` (PC §3.3).
- **What a compile needs from fs:** nothing is *requested* before the compile in any capture except op 0, which the page sends at
  once. The compile starts at StartCompiler (A10:43, 70), not at fs connect. Op 0 is what tells a client **which files to expect**
  diagnostics for. Whether fs must be connected, or op 0 sent, for the compiler to publish is **UNKNOWN** (never omitted).

### 5.2 language (path `/<passkey>/language`) (CONFIRMED PV §4)

- **A client sends nothing before diagnostics arrive.** run10's language socket carries exactly two messages, both server to client
  (A10:62-64): a server *request* `custom/provideCustomControls` with `id:1` (39,647 B, 25 VB controls; the page never replies,
  PV §4) and the `textDocument/publishDiagnostics` notification.
- Server JSON carries `"jsonrpc":"2.0"`; the client's never does (PV §4). Server frames are **binary** holding UTF-8 JSON: one object, or
  a batch `i32 0xFFEAEAEA` then repeated `{i32 len, json}` (PC §2.3; PV §5). Client frames are WebSocket **text**: CONFIRMED on the
  debugger channel (PV §5), DOCUMENTED for language (PC §2.3; seen in the edit session, RS "The format in brief"). A `textDocument/didChangeV2` is sent as
  `":<len>,<json><raw text>"` (PC §2.3). No client language frame is needed for a compile.
- `publishDiagnostics` params: `{uri:"twinbasic:/<Project>/Sources/<File>.twin", diagnostics:[{range:{start:{line,character},end},
  code, message, severity}], errorCount, warningCount, hintCount, infoCount, docVersion}`; lines and characters 0-based; severity 1
  error, 2 warning, 3 info, 4 hint; counts per file, `docVersion` 0 for a project compile; **one publish per source file, clean files
  included** (empty `diagnostics`), the `Settings` file excluded (PV §4, §7).
- **UNKNOWN:** whether diagnostics are dropped when no `language` client is connected at publish time (the page always is).

### 5.3 debugger (path `/<passkey>/debugger`) (CONFIRMED PV §5)

- Client frames are JSON **text** `{"seq":n,"type":"request","command":...,"arguments":{}}`; server frames are binary JSON, single or
  batch. Events have no `seq`; responses carry `seq, request_seq, success, command, body|message`.
- Before the first compile the page sends only `threads`, `getFontsList`, `stackTrace` ×2 (A10:72-78); none is a prerequisite: the
  compile began at StartCompiler (2380.055 ms) before the first of them (2380.058 ms) and the diagnostics followed at 2383.868 ms.
- This channel carries `compilationStarted {compileId:"00000000"}` (8-digit zero-padded string), `output`, `setBuildProgress`, run
  control events (PC §3.5; PV §10 to "Build").

### 5.4 The compile-done rule and its pitfalls

**There is no compile-finished signal** (PV §7). The rule that found every end exactly (43 full compiles in run10-run15, resolved on
the last publish; PV §9) is implemented in `probe/live.mjs, NOT_SOURCES, uriOf, #track to #checkDone, treeSources`:

- *sources* = every file named `*.twin` in the fs tree (op 0 reply), skipping any folder whose `specialItemId` is 1 (References) or 7
  (Packages); URI = `twinbasic:/<path>`; kept current from fs pushes 255 (create) and 253 (delete);
- a compile is *done* when, after the **latest** `compilationStarted`, a `publishDiagnostics` has arrived for **every** source URI.

Pitfalls (all CONFIRMED unless marked):

1. **Count from the latest `compilationStarted`.** `00000000` fires at debugger connect and is overtaken at once; 9 overtaken compiles
   never resolve (PV §7, §9). A compile overtaken by a newer one stops publishing partway (`0F` published nothing, `10` only one file;
   PV "Recompiles and diagnostics").
2. **Connect the debugger socket before StartCompiler**, or the event is missed (4 ms compile).
3. **A compile can end with no publish at all**, with `compilationStarted` `00000000`/`00000001` and no diagnostics for any file
   (`bugs/filed/interface-extends-itself`; PV §9). The rule never resolves there; the client needs a timeout. Likewise a project
   with **no `.twin` source** never completes (`live.mjs, #checkDone`).
4. **Each text change is a compile** (didChangeV2, WriteFileContent, fs create/move/delete; not hover, completion or SaveProject); changes
   arriving together start one (PV "Recompiles and diagnostics"). After an *edit*, wait for the compile to settle: done, then 300 ms with no newer
   `compilationStarted` (PV §9).
5. **Old URIs are never cleared** after a rename, move or delete (PV "Recompiles and diagnostics").
6. **A compiler crash** (the compiler runs in the same process as user code): sockets close; the console shows `NATIVE EXCEPTION` and
   `restarting from MEMORY`, up to three times, and after the third the status reads OPERATIONAL with zero counts, byte-identical to a
   clean build (DOCUMENTED WH "Compiling a twinBASIC project without the IDE in front of you"). A client must watch `output` events and the sockets, not only the counts.
7. `publishDiagnostics` carries no compile id, and `docVersion` is 0 (PV §7).
8. The first publish comes 3-7 ms after StartCompiler (section 8.3); in run12 the three files' publishes were 0.2 ms apart (PV §7).

---

## 6. Build

### 6.1 How a build is requested (CONFIRMED PV "Build", A35:592-618, A42:66-77, A43:75-98; DOCUMENTED+ MJ@177021)

- On the **debugger** socket: `{"seq":n,"type":"request","command":"doBuild","arguments":{"projectFullPath":"<the path given to LoadProject>",
  "cleanOnly":false,"ignoreOldBuild":false}}`; `cleanOnly:true` is the Clean command; `ignoreOldBuild:true` only comes from the
  unregister-failed dialog; `cmd:true` only from `--buildAndExit32/64` (its effect is **UNKNOWN**). The page ignores the reply
  (`this.request("doBuild", {...}, e => {})`). With no project path the page refuses (HTML "You must first save the project" modal).
- The page first waits up to 5 s for `licenceIsSet` (50 polls of 100 ms), else prints `[BUILD] failed due to licence error.  Please try
  again.` (DOCUMENTED+ MJ@724335). See section 9.
- The IDE's own command-line build is `twinBASIC.exe --buildAndExit32|64 <project>`: the page loads the project, waits for
  `licenceIsSet`, refuses on a Personal licence, sends `doBuild {cmd:true}`, and on push 236 calls `hostAppObject.Exit` (DOCUMENTED+
  M2@parseCommandLine, MJ@1055330, @1046297). The architecture then comes from the flag; otherwise from the IDE setting
  `targetArchitectureMemory` (JSON keyed by project path) and the toolbar selector (DOCUMENTED+ MJ@992881).

### 6.2 What reports success or failure

Sequence for a successful non-LLVM build (A35:592-602): `started_execution {reason:"started", threadId:102}`, `output "[BUILD] Starting...\r\n"`,
`output "[LINKER] SUCCESS created output file '<path>'"`, an `output` holding the Launch link's HTML (colour 15395562), the **reply**
`{command:"doBuild", success:true}` (24.3 ms after the request in the small probe), root **push 236 BuildCompleted** (no payload, 0.1-0.2
ms after the reply), `stopped_execution`, `thread`. Clean: `output "[BUILD-CLEAN] build cleanup completed."` and success in 0.5 ms
(A35:610-618).

- **Output file path:** the `'<path>'` in the `[LINKER] SUCCESS created output file` line; it is also in the earlier `AllProjectsLoaded`
  reply (`projectBuildPath`, A10:42).
- **Package builds:** `[BUILD] Creating TWINPACK file '<path>'` then `[BUILD] successful.` (TI PACKAGE_FILE, PACKAGE_OK).
- **Failure lines** (TI BUILD_START to BUILD_CRASHED, strings of BETA 983/995): `[LINKER] FAILED …`, `[BUILD] FAILED …`, `[BUILD] ERROR …`, `[BUILD] failed`,
  `[LINKER] compilation (codegen) error …`, `LLVM compilation error in '<proc>'`; a crash prints `NATIVE EXCEPTION:` and restarts the compiler
  with no further report. tbbuild treats a failure line as final only after 2 s with no success line, because
  `[BUILD] failed to use project.iconForm setting` is not fatal.
- **A failed build** (CONFIRMED, Phase 3 step 1a, BETA 997, Sample 23, which has no `Sub Main`): the lines `[BUILD] Starting...`,
  `[COMPILER] error binding to subroutine Main(): Unrecognized symbol 'Main'` and `[BUILD] failed`, then the reply
  `{"type":"response","seq":2,"request_seq":1,"success":false,"command":"doBuild","message":"Compilation failed.  Check the debug console
  for more information."}`, and **no push 236** (none in 3 s). The page uses neither, and tbbuild keys off the console lines. tblaunch
  decides by the lines, and uses the reply only to stop waiting for push 236 after a failure.
- **A successful build's timing** (BETA 997, Sample 1, win32): `doBuild` to the success line takes 14-24 ms. The licence result, root push
  250, arrives about 1 s after StartCompiler, later than the compile's end, so a build that waits for it spends about 1 s waiting.

### 6.3 LLVM build progress (CONFIRMED PV "setBuildProgress"; A42:66-77; A43:75-98)

- `setBuildProgress {text:"Compiling with LLVM...", percent10:n}` on the debugger channel, **only** for a build whose
  `compiler.buildOptions` contains `+llvm` and whose licence allows it. First event `percent10:0` 2.6-3.3 ms after the request; `percent10:-10`
  ends it; the page reads `percent10` alone (progress 0-1000, -10 = hide).
- Large builds step by **time**, not by work: run43 (311 procedures, 11 files) sent 14 events in 1.79 s, one per 108-112 ms
  (`0 55 133 218 307 395 480 571 643 709 774 862 941 -10`, A43:80-93). Total doBuild 1,854 ms (A43:96).
- The **first** LLVM build in a compiler's life also spawns the cache server (section 1.2 row 7) and takes ~450 ms for a trivial
  project (A42:71-76: 0 at +3.3 ms, 0 again at +346 ms, -10 at +455 ms, reply +473 ms). A rebuild or a build after Clean sends 0 and -10
  within 6 ms (cache hit), reply 14-32 ms (A42:96-106, 138-147).
- `setStatusProgress` has **no sender** in BETA 995 (PV "setStatusProgress has no sender"). `procMonInfo` needs Initialize flag bit 3 (PV "procMonInfo").

### 6.4 Where the `${SourcePath}` Save dialog comes from

- **The dialog is the host's.** Only `twinBASIC_ide_win32.dll` imports `GetSaveFileNameW`, `GetOpenFileNameW` and `SHBrowseForFolderW`
  (CONFIRMED+ STR:3192, 3216-3217); no file-dialog API appears in the compiler DLL's strings (CSTR grep). The page reaches it only through
  `hostAppObject.SaveProjectAs(name)` (DOCUMENTED+ MJ@978476) with the filter `TWINPROJ (*.twinproj)|*.twinproj|All Files (*.*)|*.*`
  (STR:6057-6058 region, `Save Project As...`).
- **What triggers it is UNKNOWN.** Candidates read in main.js: the page's `saveProjectAs()` when `projectFilePath` is empty (reached from
  `build()` through an HTML confirm, and from `tbProject_SaveAllChanges`), and compiler push 254 `SaveInMemoryProject`, which shows an HTML
  "This project has not yet been saved. Save now?" box (DOCUMENTED+ MJ@177021, @1037249). The harness records that the **default
  `${SourcePath}\Build\…` template** "makes the IDE open a native Save dialog on the build" (TP header comment; TI buildProject), with no capture of it.
- **Counter-evidence for file-based projects:** loading `build-and-exit-silent.twinproj` from a path resolved the template to
  `…\proj\Build\BuildAndExitSilent_win32.exe` in the `AllProjectsLoaded` reply (A10:42). So the trigger is probably an unsaved/in-memory or
  template-created project. A headless client should load by path (op 1) and, to be safe, set an explicit `project.buildPath`.

---

## 7. Shutdown

- **No clean-shutdown message is in use.** `RequestShutdown (9)`, `RequestWaitForSaveProjectCompletion (10)` and `RequestTerminate (16)`
  have no call site in main.js (PC §3.1, §4); opcode 21 has no constant (PC §3.1).
- The compiler is ended by force: page `forceTerminate()` = host `Shell("taskkill /PID <pid> /F",0)` + `webSocket.close()` (DOCUMENTED+ MJ@1058055),
  and the host's `TerminateProcess(old,0)` at the next create (CONFIRMED L14:1126-1133). `closeProjectNow`, "Restart compiler"
  (`restartCompilerSafely`), a build-target change and a window close all use it (MJ@1098056, @1098133, M2@changedActiveBuildConfig,
  MJ@1095997).
- Ends cleanly only: the LLVM cache process, via `RequestTerminateLlvmCacheServer (44)` (PC §3.1).
- A headless client should therefore `TerminateProcess` its compiler (and its native debugger if it lingers, and the cache server if it
  started one), preferably under a kill-on-close job; section 1.6 explains the orphan hazard.
- **UNKNOWN:** what happens to the compiler when its root socket closes with no kill; what the compiler does when the HWND's owner dies.

---

## 8. Timing

### 8.1 Caveats

All of this is probe-inflated (caveat 2). Three clocks exist: shell-clock lines in the logs (per process, 15.6 ms granularity), the
socket clock of the transcripts (zero at the first HTTP packet), and absolute QPC microseconds in `.stream`/`.marks`. For run14 the
mapping is exact: **launcher-ms = socket-ms + 756.194** (compile-done mark 4805.045 ms after launcher start = socket 4048.851 ms,
A14:66). For run10 (no stream) the mapping is shell-ms ≈ socket-ms + 525 ± 16 (the two compiler handshake reads are 524.8 and 525.4 ms
ahead of their connections).

### 8.2 One run in full

**run14, ms since `twinBASIC.exe` started** (ST14 + A14 + L14):

| t | event | source |
|---|---|---|
| 0 | stub starts | ST14 |
| 108 | shell DLL loaded, `TWINBASIC_INIT` called | ST14 |
| 171-203 | runtime DLL `twinBASIC_win32.dll` and the WebView2 loader loaded in-process | L14:18-39 |
| 613 | `CreateProcessW` page server (returns 704: 91 ms inside the call) | L14:69-73 |
| 754 | page server wrote port+key, shell read | L14:139-151 |
| 756 | **first HTTP request** (WebView2 was already waiting) | A14 map |
| 1076 | page's first host call (`ExpandEnvironmentStringsW`) | ST14 |
| 1280-2187 | three serial `settings` runs | L14:165-994 |
| 2349 | `CreateProcessW` compiler #1 (returns 2444) | L14:1002-1006 |
| 2697 | compiler #1 wrote port+key, shell read | L14:1084-1100 |
| 2998 | page connects to root (301 ms after the handshake: the page was busy; run10 and most runs show 1-6 ms) | ST |
| 3010 / 3014 / 3022 | PreInit / Initialize / LoadProject | A14:5-9 |
| 3036 | LoadProject -> **-5** | A14:13 |
| 3046 | `taskkill` spawned | L14:1119-1123 |
| 3350 | `TerminateProcess` + `CreateProcessW` compiler #2 (returns 3435) | L14:1126-1133 |
| 3666 | compiler #2 handshake read; page connects 2 ms later | L14:1211-1224 |
| 3669 / 3672 | PreInit / LoadProject | A14:14, 18 |
| 3677-4335 | four package pushes answered (the page feeding 4.74 MB of base64, 3.56 MB of files: 658 ms) | A14:22-33 |
| 4775 | LoadProject reply (1,103.5 ms after the request) | A14:34 |
| 4776-4783 | 41, 3, then fs/language/debugger connect | A14:35-42 |
| 4800 | StartCompiler | A14:43 |
| 4805 | **compile done** (last `publishDiagnostics`; 5.3 ms) | A14:56-66 |
| 5789 | push 250 (989 ms after StartCompiler) | A14:71 |
| 10152 | old tbbuild DOM rule settles (5,347 ms after the wire) | run14.marks |

**run10** (shell clock, with socket-mapped events marked `~`): server spawn 422, handshake read 532; first host call 813; `settings`
954-1422; compiler #1 call 1516 (returns 1594), handshake read 1704, connect ~1704, PreInit ~1706, -5 ~1713; `taskkill` 1719; compiler #2 call
1985 (returns 2032), handshake read 2141, connect ~2141; LoadProject request ~2143, reply ~2887; StartCompiler ~2905; compile done ~2909
(L10:66-1213, A10).

### 8.3 Across runs

From 19 sessions with a live stream (run14-18, 24, 27, 31, 34-44), computed from `.stream` and `.marks` (method: Appendix C):

| interval | min | median | max |
|---|---|---|---|
| launcher start -> `CreateProcessW` of the page server | 400 ms | 475 ms | 699 ms |
| page-server `CreateProcessW` call duration | 58 ms | 78 ms | 103 ms |
| page-server handshake -> first HTTP request | 1 ms | 2 ms | 4 ms |
| launcher start -> compiler #1 `CreateProcessW` | 1,267 ms | 1,581 ms | 2,349 ms |
| compiler #1: `CreateProcessW` call -> root socket connect | 152 ms | 223 ms | 1,514 ms (slow runs 14, 35, 40, 41, 43, 44: 593-1,514) |
| compiler #2: same | 151 ms | 258 ms | 378 ms |
| a restart's compiler (3rd and later, runs 36-40): same | 97 ms | 120 ms | 212 ms |
| handshake read -> connect | 1 ms | 2 ms | 6 ms (run24 10 ms, run44 21 ms; runs 14, 35, 40, 41: 256-323 ms when the page was busy) |
| **launcher start -> compile done (last publish)** | **2,636 ms** | **3,284 ms** | **4,977 ms** |

From the 34 transcripts `app-run10..44` (run40 excluded), the root handshake on the second compiler:

| interval | min | median | max |
|---|---|---|---|
| socket open -> PreInitialize sent | 0.8 ms | | 2.1 ms (A10:4-5, 17-18) |
| PreInitialize reply latency | 0.10 ms | | 0.28 ms (A10:6, 19; A14:6, 15) |
| Initialize reply latency | 0.34 ms | | 0.76 ms (A10:8, 21; A14:8, 17) |
| -5 reply latency (compiler #1) | 3.6 ms | 6.2 ms | 224 ms |
| -5 reply -> compiler #2's PreInitialize | 416 ms | 509 ms | 1,095 ms |
| **LoadProject request -> reply** (4 packages) | 716 ms | 888 ms | 1,332 ms |
| LoadProject reply -> StartCompiler | 15.6 ms | 20.9 ms | 44.4 ms |
| **compiler #2 PreInitialize -> StartCompiler** | 733 ms | 910 ms | 1,378 ms |
| **StartCompiler -> last `publishDiagnostics`** | 3.3 ms | 4.4 ms | 28.2 ms (the 11-file `llvmbig`: 25.7) |
| compiler #2 PreInitialize -> compile done | 736 ms | 914 ms | 1,407 ms |
| compiler #1 PreInitialize -> compile done | 1,203 ms | 1,486 ms | 2,330 ms |
| StartCompiler -> push 250 (n=35) | 980 ms | 994 ms | 1,027 ms |

Package supply inside LoadProject (run10, A10:26-38): pushes from 1621.2 to 2071.9 ms = 450.7 ms of the 744.4 ms; the page's answer
delays were 71 ms (VBA, 763 KB), 29 ms (VBRUN), **282 ms** (VB, 3.78 MB base64, 58 frames), 10 ms (AppGlobalClassObject); the compiler
then took 290.6 ms to reply. In run14 the supply was 657.8 ms of 1,103.5 ms (A14:22-34).

### 8.4 Where tbbuild's 6-8 s goes

Anchors: tbbuild, one-file project, one run: **6.1-6.3 s** now, 10.9-11.1 s before the wire-based early end (RS "Verified so far", "Verified 2026-10-03");
with tbbuild `Network.enable` came at **2.6 s**, before the first compiler's root socket (RS "Verified so far"); the early end adds a 300 ms quiet
period (RS "What is written"); the old DOM rule alone needed 5 s of identical samples (PV §9).

The IDE-internal part, from the captures (probe-inflated; a lean run10-style session is ~2.9 s, the 19-run median 3.3 s):

| phase | cost | source |
|---|---|---|
| shell start + runtime DLL + WebView2 environment, to the page-server spawn | 0.40-0.70 s (median 0.48) | section 8.3 |
| page-server spawn and handshake | ~0.1 s | L10:72, 141 |
| page JS load and init, to its first host call | 0.28-0.32 s | L10 shell clock 532 -> 813 ms; ST14 756 -> 1076 ms |
| three `settings` runs for user packages (not needed for a project that references none) | 0.47-0.9 s | L10 shell clock 954-1422 ms (lines 159-977); L14 1281-2187 ms (lines 165-994) |
| compiler #1: spawn, start, connect | 0.15-0.38 s (median 0.22) | section 8.3 |
| the wrong-compiler detour: kill, wait, respawn | 0.42-1.1 s (median 0.51 s from -5 to PreInit #2) | A10, A14 |
| LoadProject on compiler #2 (page feeds 4.74 MB of base64 packages, compiler loads them) | 0.72-1.33 s (median 0.89 s; 0.45-0.66 s of it is the page's feeding) | section 8.3 |
| 41, 3, three connects, StartCompiler | 0.02-0.04 s | A10:39-44 |
| the compile | 3-28 ms (median 4.4 ms) | section 8.3 |

The rest of the 6.1 s, about 2.8-3.3 s, is outside what the captures cover: the PowerShell launcher start (`tb-launch.ps1`, an
`-EncodedCommand` with C#), port checks, CDP attach, the 300 ms quiet, result reads, and teardown. **UNKNOWN:** no per-phase timing of
tbbuild's own overhead exists in the notes. The captures say the *IDE* is not dominated by compilation: the compile is ~5 ms, package
loading ~0.9 s, and the rest is process starts and page initialisation.

---

## 9. Licensing

- **Storage (host).** The key is an IDE setting read and written by the host: `hostAppObject.GetIDESetting("LicenceKey")` at page start and
  `SaveIDESetting("LicenceKey", key)` (DOCUMENTED+ MJ@593907, @1038291). IDE settings live under
  `HKCU\Software\VB and VBA Program Settings\twinBASIC_IDE\IDESettings` (DOCUMENTED TR IDE_SETTINGS_KEY, readArchitectureMemory; STR:5994 `IDESettings`, STR:6001
  `twinBASIC_IDE`), and WH "Measuring LLVM" says "the licence key is in HKCU, so a lane IDE sees the user's". That the value is named `LicenceKey`
  under that key is inferred from the two facts.
- **The compiler DLLs hold the same strings** `LicenceKey`, `IDESettings`, `twinBASIC_IDE` (CONFIRMED+ CSTR:27060-27062; the win64 DLL too, INST),
  so a compiler can read the stored key itself (probably for its `export`/`import`/`settings`/`licence` verbs). Whether it does so in `--compiler`
  mode is **UNKNOWN**.
- **Page to compiler.** The key is the **fifth comma-separated field of PreInitialize** (CONFIRMED A10:5, 18: 88 characters). Later, a key
  typed in the UI goes on the debugger channel as `k {k:"<32-character key, or 32 zeros to clear>"}` (DOCUMENTED+ MJ@595262); the 88-character
  value the compiler returns is the stored token.
- **Compiler to page.** Push 250 `[i32 result][UTF-8 key]` arrives **0.98-1.03 s after StartCompiler** (median 0.994 s, n=35), in every run:
  `4` PROFESSIONAL, `2` ULTIMATE, `1` PERSONAL, `-1` expired or revoked, anything else COMMUNITY (CONFIRMED A10:47, `result=2 (ultimate)`;
  DOCUMENTED PC §3.2; MJ@1038205). If the returned key differs from the stored one the page saves it. The fixed ~1 s suggests a timer or
  a slow check; whether it is online is **UNKNOWN** (the probe hooks `connect` but only ws2_32; WinHTTP/WinInet would be invisible).
- **Page-local fallback.** On debugger connect, if there is no key or it is shorter than 84 characters, the page declares COMMUNITY itself and
  sets `licenceIsSet` (DOCUMENTED+ MJ@170450-170900); with a key it waits for push 250.
- **What the tier gates.**
  - **LLVM** (compiler-side): Community ignores `compiler.buildOptions`/`debugOptions`; Personal applies them only to built-in packages;
    Professional and Ultimate to everything (DOCUMENTED+ MJ@86263, @87895 header text; TI llvmLicence; WH "Measuring LLVM"). The page only displays this.
    A headless client therefore gets a silent non-LLVM build on Community/Personal and must read the tier (push 250) to know.
  - **Command-line builds** (page-side): `--buildAndExit` shows "Personal Edition does not support command line builds" when
    `g_LicenceKeyResult==1` (DOCUMENTED+ MJ@1055330). Whether the compiler enforces anything for a direct `doBuild` is **UNKNOWN**.
  - **Page build button:** waits up to 5 s for `licenceIsSet` (MJ@724335). A headless client has no such wait unless it adds one; whether the
    compiler's LLVM decision depends on push 250 having arrived before `doBuild` is **UNKNOWN**. Waiting for the push (about 1 s after
    StartCompiler) before `doBuild` is the page's behaviour.

---

## 10. Open questions

### 10.1 Listed in the notes

- R "Open probes"-95: which window `--compiler=<HWND>` is (class); what `QueryFullProcessImageNameW` and `NtQuery*` are used for; a frame-rewriting man in the middle.
- PC §4-296: (1) native host side, now answered by R "Dynamic probe: processes and handshake"; (2) server handling of text frames, settled for debugger only at the time; (3)
  `GetPackagesList` entry format, answered in 4.4; (4) payload type of op 4, base64 on WebView2; (5) the `i32` in push 254 and push 253's
  meaning, and opcodes 9, 10, 16, 21 with no call site; (6) LoadProjectFromMemory layout, now confirmed (A37:96); (7) liveBackup protocol
  (the IDE never connects; `liveBackupWorker.js` is 0 bytes); (8) `websocketWorker.js` is unreferenced; (9) flow control, keep-alive, maximum
  frame sizes.
- PV "PROTOCOL-client.md checked against the run10 capture", "Still not seen" listed what run10 never exercised. **Across every transcript `app-run10..44`** (CONFIRMED+, union of the opcode and push
  lines): root opcodes seen `0 1 2 3 4 22 24 31 33 36 37 40 41`; **never seen** 5-21 (all of them), 23, 25-30, 32, 34, 35, 38, 39, 42-44;
  root pushes seen `236 243 250 255` (never 235, 237-242, 244-249, 251-254); fs opcodes seen 0-6 and 8 (never 7), fs pushes 253-255; error
  codes in replies: only -5; the formImage and liveBackup sockets never connected; no reply to `setDebugExecutionLine` (PV "Still not seen").
- RS "Next jobs"-822: the designer socket; liveBackup; the repeated `didChangeV2` after a `.` keystroke; rename-symbol; whether the server accepts
  *binary* frames on language/debugger.

### 10.2 What would block or bite a headless client

**The headless spike answered most of these** (CONFIRMED, `spike/headless.mjs` and `spike/RESUME.md`, BETA 995, 2026-10-04). It
matches tbbuild on all 32 install projects and on win64. The answers are marked **Spike:** below.

1. **`--compiler=<HWND>`**: meaning, and tolerance of a missing or invalid window. A hidden window of the client's own process is the obvious
   value, untested. It is the first thing to probe. (Related: `--pass=`, `--rootPort=` and friends may remove the pipe handshake.)
   **Spike:** any decimal number works (`0`, `12345`, even `abc`). The stub writes its 42 bytes 130-220 ms after its pid, opens no window and
   no dialog, compiles and builds, and never exits by itself. Without `--compiler=` it serves nothing. `--pass=` and `--rootPort=` are
   ignored, so the 42 bytes are the only way to learn the port and key.
2. **Reverse requests the page normally answers**: 243 (answer 24, blocks LoadProject), 255 (answer 4, blocks LoadProject), 245 (answer op 20),
   246 (op 19), 254, 242 with modal results (ops 26-29). Only 243, 255, 250 and 236 were ever seen; the others are unobserved and a client
   should log and answer them, or avoid what triggers them (LoadAddins, import, unsaved projects).
3. **What `Initialize` really needs**: a minimal package list, an empty language JSON, `flags 0`, `dpi 96`. Never varied; the full values are cheap
   to reproduce (folder listing plus `locale\en-gb.lang`). **Spike:** the full en-gb language JSON is needed; `{}` or an empty one opens a
   modal "missing locale entry" box (a subset was not bisected). The package list may name only the packages the project needs. `flags 0`
   and `dpi 96` compile the same; at dpi 96 the compiler sends a larger provideCustomControls frame.
4. **Raw versus base64 package bytes** and the largest acceptable frame. The raw (`ArrayBuffer`) branch exists in main.js (CEF host);
   the compiler's acceptance was never captured. Mimic the browser: base64, fragments of about 64 KB. **Spike:** raw bytes are accepted, and
   so is base64 in one 3.78 MB frame, or in 64 KB fragments. No limit was found.
5. **Which stub**: needs the project's `largeAddressAware`/`depAware` from the `.twinproj` (section 3.5); the `settings` verb on a `.twinproj` is untested.
   **Spike:** the settings read from the container choose the right stub the first time, for all four win32 combinations and both win64
   ones; a wrong stub answers LoadProject -4 (DEP), -5 (LAA) or -6 (both).
6. **Licence**: send the stored key in PreInitialize and wait about 1 s for push 250 before an LLVM build; online or offline unknown.
   **Spike:** push 250 (result 2, Ultimate) comes about 0.99 s after StartCompiler; the compile never waits for it, and a build is sent after it, as the page does.
7. **A failed build's replies** (`doBuild` response, push 236), and what `cmd:true` does.
8. **A crash**: sockets close; auto-restart is the IDE's job (`compiler.autoRestart` is a project setting, DOCUMENTED+ MJ@54834). A headless
   client must detect it and decide itself.
9. **Orphans**: the compiler may outlive its parent; kill it, and its native debugger, and the LLVM cache server if one was started. Use a
   kill-on-close job (WH "The IDE runs inside a job"). **Concurrent compilers** need separate `TEMP` folders, and share one global LLVM-cache pipe (CSTR:25466).
   **Spike:** closing the sockets does not end a compiler. Root request 9 (Shutdown) or 16 (Terminate), with no body, does: exit 0 in about
   10 ms, the native debugger with it. A kill (the page's `taskkill /PID <pid> /F`) closes the root socket 2-3 ms later. A hard-killed
   client leaves nothing behind when the compiler runs in its job.
10. **The native Save dialog**: use `LoadProject` by path and an explicit build path (6.4). Trigger unknown.
11. **Console windows and `STARTUPINFO`** of the children: the shell's flags are not logged (1.3).
12. **Whether fs op 0, the `language` socket, or LoadAddins are prerequisites** of a compile; all were present in every capture.
    **Spike:** neither fs (its tree only names the files to wait for) nor 41 nor 31 (LoadAddins) is needed. The language socket carries the
    diagnostics and the debugger socket `compilationStarted`, so both are connected.
13. **win64**: no capture; the stub names and the nativedbg name (`twinBASIC_nativedbg_win64.exe` is in the win64 DLL's strings, INST) are static only.
    **Spike:** a headless win64 compile matches `tbbuild --arch win64`, and a win64 build runs.
16. **A second project on one compiler** (**Spike**): the page never sends one. Before every `root.loadProject` it ends the compiler
    (`closeProjectNow` @1098133, `root.forceTerminate()` @1058055) and starts a new one. A second LoadProject on the same compiler compiles at
    once only when a new package arrives, so one compiler per project is the rule.
14. **Paths with spaces**: in every capture the exe path in `lpCommandLine` is unquoted and the install path has no spaces; whether the real shell quotes it is unknown. Quote it yourself.
15. **User packages**: exact push id and `ReadFileDataBase64` flow never captured.

---

## Appendix A -- `hostAppObject` members the page uses (DOCUMENTED+, scan of main.js, main2.js, toolWindow.js, main.htm)

60 distinct members. Those on the launch/compile path are marked `*`.

- Compiler and process: `CreateCompilerInstance*`, `GetCompilerPassKey*`, `Shell*` (also `cmd.exe /c start "link" "<url>"` for links),
  `ReadProjectSettings*` (runs the `settings` verb), `AllowCompilerProcessToSetForegroundWIndow`, `ideToForeground`, `Exit*`, `CloseWindow`,
  `IsAdmin`, `GetCmdLine*`.
- Packages and files: `GetPackagesList*`, `GetPackageData*`, `ReadFileData`, `ReadFileDataBase64*`, `GetProjectData`, `GetProjectsList`,
  `GetSamplesList`, `GetFolderList*` (`"packages"`, `"locale"`, `"themes"`, with a root), `ExpandCommonPath*`, `CreateCommonFolders*`, `GetFileText`.
- Settings and state: `GetIDESetting*`, `SaveIDESetting*` (keys seen: `LicenceKey`, `targetArchitectureMemory`, `GENERAL`, `GENERAL2`, `LAYOUT`,
  `LAYOUTv2`, `ACTIVE_PANEL_LAYOUT_NAME`, `CUSTOM_PANEL_LAYOUTS`, `ACTIVE_KEYBOARD_SHORTCUT_GROUPS`, `CUSTOM_KEYBOARD_SHORTCUT_GROUPS`,
  `FORMS_windowsPalette`, `PUBLISHER`, `WEBPANEL_SETTINGS`, `ALLOWERRORREPORTINGV3`, `LICENCEAGREEMENTV3` (the first-run licence-agreement
  modal), `NEWYEAR_JAN2026_1`), `AddRecentsList`, `RemoveRecentsList`, `GetRecentsList`, `GetVB6RecentProjects`, `LoadProjectMetaState`,
  `SaveProjectMetaState`.
- Window: `ChangeWindowSetting`, `MaximizeWindow`, `MinimizeWindow`, `RestoreWindow`, `GetWindowState`, `HideIDE`, `ShowIDE`, `SetWindowTitle`,
  `GetOSTextScaleFactor`, `DragFormStart`, `ForceFocus`, `OpenDevTools`.
- Native dialogs: `ChooseFolder`, `OpenProject`, `OpenProjectVBP`, `OpenPackage`, `OpenFiles`, `OpenImage`, `OpenIconCursor`, `OpenTypeLibrary`,
  `SaveProjectAs`.
- Tool windows and the web panel: `PostMessageToToolWindow`, `AdditionalWebview2Back/Forward/Reload`, `SetAdditionalWebview2Pos/Url/UserAgent/
  Visibility/Zoom`, `AskForAdditionalWebview2Screenshot`.

## Appendix B -- the page's order of operations at start, as a checklist (DOCUMENTED+ MJ, M2; derived, not tested)

1. `window.onload`: `initHostAppObject` -> `CreateCommonFolders`, `GetPackagesList`, `GetProjectsList`, `GetSamplesList`, `GetFolderList`,
   `ExpandCommonPath`, then `refreshLocalPackagesInfo` (one `ReadProjectSettings` per user package).
2. `loadIDEOptions` -> `parseCommandLine` (`GetCmdLine`): tokens split on spaces, quotes joined; `--buildAndExit32|64`; one non-option token is the
   project; two give "Bad command line syntax."; `.vbp` forces `liveDEP=false, liveLAA=true`.
3. `loadProject(path)` -> arch from `targetArchitectureMemory` -> `ensureWebsocketConnected` -> `CreateCompilerInstance` + `GetCompilerPassKey`
   -> WS root -> `22`, `0` -> `1`.
4. On `-4/-5/-6`: flip, `forceTerminate`, retry once. On 243: reply 24. On each 255: reply 4. On the LoadProject reply: `41`, then `3`.
5. Connect fs (-> op 0), language, debugger; then `40`; then (unless Shift is held) `31`.
6. After the compile: build via `doBuild` on the debugger socket once the licence is known.

## Appendix C -- how the figures were computed

- **Transcript intervals (8.3, second table; n=34):** a script over `probe/app-run10..44.txt` (run40 excluded) read these lines by regex:
  `C->S root REQUEST PreInitialize`, `REPLY id=2 (LoadProject, +<lat>ms) code=<c>`, `C->S root REQUEST StartCompiler`, and
  `S->C language NOTIFY textDocument/publishDiagnostics` (the last one within 50 ms of the first after StartCompiler). Push 250: first
  `PUSH KeyValidationResult(250)` after the first StartCompiler (n=35).
- **Spawn-to-connect and launch-to-done (8.3, first table; n=19):** a script streamed each `probe/runNN.stream`: `#L <us>` records give
  `start exe: ...twinBASIC.exe` (t0), `CreateProcessW cmd: ...--ide=` / `--compiler=` (call), the next `CreateProcessW -> 1 err=0 pid=` of the
  same pid (return), `WriteFile(std OUT ..., 38)` of the child (handshake); the first `A` (accept) socket record of the child's pid gives the
  first connection. Launch-to-done is `compile done (wire …)` in `runNN.marks` minus t0. Runs: 14-18, 24, 27, 31, 34-44.
- **Install checks:** package sizes and first bytes (`packages\*\package.twinproj`); PE `Characteristics` / `DllCharacteristics` of the six stubs;
  `locale`, `addins`, `ide\main.htm` (on-disk length 12,583 B, line 3); `%LOCALAPPDATA%\twinBASIC\v0` and `twinBASIC_WebPanel\v0`;
  UTF-16 and ANSI string searches in the win32 and win64 compiler DLLs and the shell DLL.
- **main.js reads:** BETA 995 `ide\main.js` (1,253,964 B) and `main2.js`; offsets are JS string indices as in PC.
- **BETA 997 re-check** (CONFIRMED, `spike/RESUME.md` section "BETA 997 re-check", 2026-10-05): `ide\main.js` is 1,253,924 B and differs from 995's only in `toggleSigHelp` (the editor's signature-help fold, offset 827,510: no event parameter, no `stopPropagation` / `preventDefault`). The protocol code is unchanged, and every offset cited in this file after 827,510 is 40 lower in 997. The page's capture of diag-load (run71) equals 995's (run55) in every request, reply, push and JSON method, field for field, except content: the VBA package is 573,545 B (995: 572,573 B, as captured above), VB's bytes differ at the same 2,836,413 B, the 25 `custom/provideCustomControls` entries and the VB package folder's fs-tree entries arrive in the reverse order of 995's, and the compiler names itself `v0.15.997` (the `threads` reply says so; the stdout banner was not read on 997).
- **BETA 1005 re-check** (CONFIRMED, `spike/RESUME.md` section "BETA 1005 re-check (part A)", 2026-10-12): `ide\main.js` is 1,261,650 B (997: 1,253,924) and its op and push tables and request builders are unchanged; the 40 hunks are the debug console's list view (cached item heights), scroll bars and Monaco's sticky hover, plus one reply field: `tbDebug_BreakpointsClear` reads `body.affectedUris` from the debugger channel's `clearAllBreakpoints` reply (offset 744,508 in 1005; no capture or tool here sends that request). Offsets cited in this file are, in 1005, 995's plus 156 (158 K), 171 (177 K, 524 K), 2,423 (724 K), 2,569 (969 K to 1,098 K) and 7,681 (1,217 K); from 997's, plus 40 more. The page's capture of diag-load (run74) equals 997's (run71) in every request, reply, push and JSON method, field for field (43 groups, 0 count and 0 shape differences; the language JSON is the same 13,994 B), except content: VBA 573,906 B, VBRUN 132,239 B (997: 128,696), VB 2,842,152 B, the compiler's `threads` name `v0.15.1005`, and the push 250 `KeyValidationResult` (arrives ~1.0 s after StartCompiler; run71 ended its capture before it).
- Two throw-away scripts were written to the session scratchpad for the stream passes and deleted afterwards.
