# tblaunch: working notes (Phase 2, part 1: how it starts a compiler)

Container and Proc are written, built and checked; `tblaunch spawn` works. Build: `node build.mjs launcher --port 9950` from LR (7-30 s). Checks run
on private copies of the install, with tblaunch started only through the docs repo's `launchOnDesktop` (private desktop, job). Checked builds:
BETA 995, 997, 1005, 1007 (see "Re-checks on BETA 997, 1005 and 1007"). This file is the evidence store; CHANGELOG.md is the history.

## What exists

| file | does |
|---|---|
| `Sources/Container.twin` | `ReadSettings(path, ByRef json, ByRef why)`: reads a `.twinproj` / `.twinpack` whole, walks the entry tree (impexp's format, header in the file), skips by length, returns the root `Settings` text (first match, any case, BOM removed). Errors say "damaged or is not a project file: ..." |
| `Sources/Proc.twin` | `ChooseStub(settingsJson, arch)`, `SettingsFlag(json, key)` (a scanner for a top-level boolean, not a parser), `StartCompiler(ByRef c As CompilerProcess, ideExe, stub, ByRef why)`, `WaitCompilerExit`, `EndCompiler`, `LayoutOk`, the QPC clock |
| `Sources/Install.twin` | `ResolveIde(explicit)` (--ide, else TB_IDE, else the newest `twinBASIC_IDE_BETA_<digits>` with a twinBASIC.exe on `<USERPROFILE>\Desktop`), `FullPath`, `FileExists`, `StubPath`, `BinDir` |
| `Sources/Fmt.twin` | `JsonQuote` (escapes `"` `\` and controls), `MsText` (microseconds as `143.217`, no locale) |
| `Sources/Launcher.twin` | `Main`: `spawn`, `settings`, `echo` (Phase 0's skeleton), `--help` |
| `Sources/StdIo.twin` | unchanged |
| `../shared/Sources/Win32.twin` | constants, `SECURITY_ATTRIBUTES`, `STARTUPINFOW`, `PROCESS_INFORMATION`, `OVERLAPPED`, `JOBOBJECT_ASSOCIATE_COMPLETION_PORT`, and the Declares for files, named pipes, events, waits, processes, jobs, completion ports, QPC (all `LongPtr` pointers; callers pass `VarPtr`/`StrPtr`) |

`CompilerProcess` (Proc): `Stub`, `Pid`, `Port`, `Key` (the 38-character braced GUID, **never print it**), `HandshakeUs`, and the handles
(`hProcess`, `hJob`, `hPort`, `hPipe`) that only Proc touches. The key stays in `CompilerProcess.Key` for Session; it is never output.

## Commands

```
tblaunch spawn <project> [--arch win32|win64] [--ide <twinBASIC.exe>] [--hold <ms>]
tblaunch settings <file>...        (test aid: one JSON line per file: file, dep, laa, settings text | error)
tblaunch echo [<argument>...] [--exit <n>]
tblaunch --help | -h
```

`spawn` prints `{"stub":...,"pid":...,"port":...,"ms":...}` (ms = CreateProcessW to the 42 bytes, three decimals, built from integers), then ends the
compiler and everything it started and waits until the job is empty. Exit: **0** done; **1** the compiler could not be started (the stub file is
missing, CreateProcessW or the job failed, the stub ended or closed its output first, a handshake that is not one), gave no 42 bytes in 10 s, or
did not end; **2** a refused command line, or an input that cannot be used (no install named or found, no such `--ide` file, a project file that
cannot be read, is not a project, or has no Settings). `--hold` (mine): after printing, wait that long on the compiler's process handle before ending it;
the TerminateProcess check needs it. `settings` is also mine: it runs Container over many files in one launch.

## How it starts a compiler (and why)

1. Settings are read first (milliseconds), so the right stub is started the first time: `twinBASIC_win32[_noDEP][_LAA]` (DEP is `project.depAware`
   true; absent or not exactly `true` is false), `twinBASIC_win64[_noDEP]` (no LAA variant). `--compiler=0`, cwd `<install>\bin`, the exe path quoted
   in the command line and also given as lpApplicationName, environment inherited, desktop inherited, `CREATE_SUSPENDED | NORMAL_PRIORITY_CLASS |
   CREATE_NEW_CONSOLE` with `STARTF_USESHOWWINDOW` and `SW_HIDE` (from 12.0; `CREATE_NO_WINDOW` before). The stub then has a console of its own with a
   hidden window, as the IDE starts it. Found in r46c: the contributed package TBMANLIB_ConsoleCore's cases `OnResize_OutsideFullScreenMode_...` (win32
   and win64) failed 0 of 4 under tblaunch and passed 4 of 4 under tbrun, because the cases resize the console and wait for the resize event, and
   under `CREATE_NO_WINDOW` the compiler has no console window (`GetConsoleWindow` returned NULL). The probe (`experiments/r46c/probe`): under tbrun's
   IDE a hidden `ConsoleWindowClass` window, `dwFlags` 0x101, `wShowWindow` 0; under tblaunch after the change the same. Every verb that starts the
   compiler through `Proc.StartCompiler` is affected (`compile`, `build`, `run`, with or without `--stub`, and `--ws-check`); a process started through
   `Proc.StartChild` (the compilers and the page server of `tblaunch ide`) keeps `CREATE_NO_WINDOW`, as do the built exe, the broker and the cache
   server. Whether `ide`'s compilers should get a console too has not been looked at.
2. **A job per compiler**, `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, with a completion port. The suspended process is assigned before it runs. Killing
   tblaunch (TerminateProcess) closes the job handle and ends the compiler and its native debugger (`phase2/kill-check.mjs`, win32 and win64, with
   and without a launcher job). `EndCompiler` does `TerminateJobObject` and then waits for the port's `JOB_OBJECT_MSG_ACTIVE_PROCESS_ZERO` (an event
   wait, no polling); failure paths do the same.
3. **The stdout pipe is a named pipe pair, not an anonymous pipe.** A `CreatePipe` handle cannot be read overlapped, and a blocking read has no
   timeout (an anonymous pipe would need a reader thread). The read end is a `CreateNamedPipeW` (unique name, `FILE_FLAG_FIRST_PIPE_INSTANCE`, no
   remote clients, overlapped, not inheritable); the stub gets an inheritable client handle opened for writing. The wait is `WaitForMultipleObjects`
   on the read's event and the process handle, with the rest of the 10 s: a stub that ends first gives its exit code at once, a timeout cancels the
   read (`CancelIoEx`, then `GetOverlappedResult` waits). Exactly 42 bytes are asked for, in as many reads as it takes; the banner stays in the pipe.
   stdin and stderr are the NUL device. The read end is kept open until the compiler is ended.
4. Validation: port 1..65535, key a braced GUID in capitals; otherwise exit 1 and the key is in no message.
5. `LayoutOk` checks the UDT sizes against the C ones (win32 / win64) before any API sees them.
6. tblaunch's stdout/stderr handles may be inheritable and `bInheritHandles` is TRUE (as the shipped shell does). Since 32.0 `Proc.StartProcess` passes
   a `PROC_THREAD_ATTRIBUTE_HANDLE_LIST` of exactly NUL, the pipe's write end and ChildErr's pipe (each once: the list refuses a handle twice, and
   stderr is NUL's handle outside a compile). It matters when a parent waits for EOF on tblaunch's pipe while compilers run (`serve`), and for a pipe
   another thread makes while a child starts.

## Checks (`phase2/`, all through launchOnDesktop, all on a private copy; run from LR with TB_IDE set)

| script | what | result (BETA 995) |
|---|---|---|
| `container-check.mjs` | `settings` on the install projects, diag-load, diag-load-laa and the install packages: JSON deep-equal to impexp's export; dep/laa equal to `JSON.parse`; 23 built containers (case of the name, BOM, a repeated or folder-shaped Settings, damaged, truncated, version 2, non-ASCII, empty); 18 texts for the key scanner | 50/50; 23/23; 18/18 |
| `spawn-matrix.mjs` | `spawn` on 34 projects + 3 variants of diag-load with every DEP x LAA setting, each on win32 and win64: the stub equals `chooseStub` of `spike/headless.mjs`, a port, `ms`, the compiler pid gone, nothing left under the copy | 148/148 (74/74 on 997) |
| `kill-check.mjs` | tblaunch killed with TerminateProcess while `--hold`ing: no compiler or debugger left, win32 and win64 with no launcher job, and win32 with it | all clean |
| `handshake-check.mjs` | with a stand-in stub (`phase2/fakestub`, built by `build-fakestub.mjs`; run it first in a fresh worktree): a split write, a banner after the 42 bytes, no handshake (10 s), the stub ending first, closing its output, a bad key, port 0 and 70000, a missing stub; the install named by --ide, TB_IDE, both, a bad TB_IDE, and the Desktop search (decoys derived from the copy's beta `n`: `n+1a`, `n+2` without exe, `twinbasic_ide_beta_<n+3>`, a file `n+4`); 16 refused command lines; the four help spellings | 55/55 |

Timing, `ms` to the 42 bytes: median 124.8 (min 100.8, p90 168.8) over 68 runs at 21% machine load; 212.3 over 148 runs at 62%; 137.5 on 1007. A
fresh copy's first runs are slower (312, 403 ms). `ms` follows the machine's load, not the code. `twinBASIC_win32`, `_win32_LAA` and `twinBASIC_win64`
(stubs no install project asks for) start as compilers and give their 42 bytes on 995 and 997.

## Things worth knowing

- **Identifiers do not differ by case.** `Dim magic` hid `Const MAGIC`, so the magic check compared a variable with itself and every real file
  passed. The negative tests of `container-check.mjs` found it. `Dim json` hides `Module Json` the same way.
- `put` is a keyword (a variable of that name gave TB5179/TB5184/TB5079 at its first use).
- **Win32 declares (since contract 15)** live in `src/shared/Sources/Win32.twin` under their API names; `Clock.twin` keeps its two for `tests/rules`.
  A new declare goes there. A module-private declare with the same name shadows the public one in its own module only, as impexp's and the broker's
  modules and Relay's `Listen` do.
- `%TEMP%\tbbuild\<port>\` is keyed by the DevTools port, so two sessions on the same port race (`claimPorts` keeps live runs apart, not a run that
  has just ended).
- Nothing polls: every wait is a handle (the read's event, the process, the job's port) with a timeout.

## Open

- No second compiler, no pool: `StartCompiler` is one process per call.
- Not run: `spawn` against an install where a stub needs elevation, a Community/Personal licence, a compiler slow to start under heavy load (the 10 s
  limit was exercised only with a stand-in).

## WebSocket (Phase 2, part 2: the RFC 6455 client)

`Sources/WebSocket.twin` is the client; its Declares (ws2_32, user32, bcrypt, crypt32, MultiByteToWideChar, GetModuleHandleW) and helpers are
`Private`. `Sources/WsCheck.twin` holds the test verbs. Check: `node phase2/ws-check.mjs [--ide ..] [--runs N] [--skip-e2e] [--skip-net] [--only <regex>]`
(a `ws` 8.21.3 echo server, a hand-written `net` server, the real compiler on win32 and win64). Last counts: 373/373 on 997, 359/373 on 1005 (the 14
were a stale `(BETA 995, 997)` in two regexes, since derived from `CHECKED_BETAS`), 377/377 on 1007.

API, called as `WebSocket.<name>` from the main thread:

```
Connect(Url, OnOpen, OnMessage, OnClose, OnError, ByRef Why) As Long   Id >= 1; or 0 + Why, and no event follows
SendText(Id, Text) / SendBinary(Id, ByRef Data() As Byte, Length) As Boolean
CloseConnection(Id, [Code = 1000], [Reason])        starts the close handshake
State(Id), ConnectedAt(Id), OpenedAt(Id)            Proc.NowTicks values (0 until it happened, and after OnClose)
Run(TimeoutMs) As Boolean, StopLoop                 a GetMessage loop for a program that has none
Utf8ToString(Data, Length), CallbackError(), SendBlockedCount(), SetSendBufferBytes(n)   (the last two are test aids)
Public Delegate Sub WsOpenProc(Id)
Public Delegate Sub WsMessageProc(Id, IsText As Boolean, ByRef Data() As Byte, Length As Long)
Public Delegate Sub WsCloseProc(Id, Code As Long, Reason As String, Clean As Boolean)
Public Delegate Sub WsErrorProc(Id, Why As String)
```

Contract: all four handlers are required (no null test; a null one crashes). **OnClose is the last event, exactly once**, after any error, refused
upgrade, abnormal end or close handshake; `OnError` comes before it. `Data` is the connection's own buffer: valid until the handler returns, longer
than `Length`, text is UTF-8. An Id is valid until its OnClose has returned; 16 connections at most. Handlers may call Send, Close and Connect. An
error a handler raises is kept in `CallbackError()`. `Why` strings never hold the URL, so the compiler's key cannot reach any output. Since 997
`WndProc` no longer swallows the errors of `OnSocketEvent` and `OnTimer`: they end the process through `Guard.Die` (see "Re-checks"); the `Call*`
wrappers still catch a handler's error.

How it works:

1. A message-only window (class `TblaunchWebSocketWindow`) gets every socket event as `WM_APP + slot` (`WSAAsyncSelect`) and every timer as
   `WM_TIMER`. All work is in its window procedure, on the thread that pumps: no thread, no lock, no polling. Timer ids are unique per arming.
   `WebSocket.Run` leaves on a flag `stopRequested` checked after every dispatched message (`StopLoop` and the `TIMER_RUN` handler set it; no
   `PostQuitMessage`, because queued socket messages starve `WM_TIMER` and `WM_QUIT`).
2. Connect: `ws://` only, host `localhost` or an IPv4 literal, path percent-encoded as the page does (`{` `}` -> `%7B` `%7D`), TCP_NODELAY,
   non-blocking connect, random 16-byte key (BCryptGenRandom). The answer is checked: HTTP 101, `Upgrade: websocket`, `Connection` has upgrade,
   `Sec-WebSocket-Accept`, no extension and no subprotocol. The limit on the upgrade answer is on the header (`MAX_HEADER_BYTES`, up to the blank line);
   the buffer grows to hold what follows it.
3. Frame reader: a state machine over any split of the stream. RSV bits, masked frames, reserved opcodes, fragmented or > 125-byte control frames, a
   bad continuation, a bad Close frame and invalid UTF-8 end the connection with 1002 or 1007; a message over 256 MiB (or a frame over 2 GB) 1009;
   `SetMaxMessage(Id, Bytes)` lowers the limit per connection (tblaunch's debugger channel: 80 MB). Fragments reassemble; ping gets a pong.
4. Sending: one frame per message, built in a growable queue (fresh mask), `send` as far as the socket takes it, the rest on FD_WRITE.
5. Close: a server Close frame is answered with its code, then the connection waits for the server's TCP close (3 s, then closes itself and still
   reports `Clean`). A server that never answers: error "did not answer the Close frame within 3 s", 1006. Connect + upgrade must finish in 10 s.
6. **`OnRead(i, Drain)`: an FD_READ takes one recv and returns to the loop** (Winsock posts FD_READ again while data is left); only FD_CLOSE drains.
   This keeps frames in the order the sockets became readable (the cause of "The flake" below).

Not done: TLS, host names, extensions (no permessage-deflate), subprotocols, redirects, a client ping, a server, more than 16 connections. `BCryptHash`
needs Windows 10. Not tested: more than 16 connections, a Close reason over 123 bytes, `CloseConnection` before the upgrade finished, a second `Run`.

### Verbs that are test aids (not in the usage text)

```
tblaunch wstest <ws-url> [--sizes a,b,..] [--kinds text,binary] [--burst] [--close client|server|none] [--timeout <ms>] [--listen] [--sndbuf <bytes>]
tblaunch wsexit <project> [--arch win32|win64] [--ide <twinBASIC.exe>] [--timeout <ms>]
```

`wstest` sends a text and a binary message of each size, checks each echo byte for byte, closes as `--close` says; exit 0 all well, 1 not, 2 refused,
3 no end in `--timeout`. `wsexit`: `StartCompiler`, connect to `ws://127.0.0.1:<port>/<key>/root`, send `09 00 00 00 00`, wait for the exit; prints stub,
pid, port, `handshakeMs`, `connectMs`, `openMs`, `closeMs`, `exitMs`, `exitCode`; exit 0 only when the compiler exited with code 0. Also
`errtest main|raise|wndproc|timer|timer-bare|compile [<project>] [--ide ..] [--trace <file>]` and `versiontest <thread name>...` (WsCheck.twin).

**The test hook of `build`: the environment variable `TBLAUNCH_TEST_END_COMPILER`** (read in `Session.RunBuild`; nothing sets it in a normal run).
`build`: right after doBuild is sent, tblaunch ends its own compiler with `TerminateProcess` (`Proc.TestTerminate`), as a crash would: the connections
close and the close handler gives exit 5, "the <channel> connection closed (code N) during the build: the compiler went away". `native-exception`:
instead of sending doBuild, tblaunch writes `[BUILD] Starting...` and `NATIVE EXCEPTION: ACCESS_VIOLATION (written by the test hook)` into the
build log and leaves the compiler up: the build ends by itself after `CRASH_GRACE_MS` (2 s) with exit 5 and that line as the message. Any other
value is ignored. Driven by `phase3/1c-a-endbuild.mjs`.

**The crash dump (contract 17; `experiments/r51a`, `r51b`).** With TRACE-MODE (PreInitialize's first field 1, the default since 17;
`--no-compiler-trace` sends 0) the compiler writes, after a compile-phase `NATIVE EXCEPTION` line, a dump of its threads inside the same `output`
event's text: lines separated by CR LF. The crashing thread's line starts `>>>`: `>>> thread NNNN: <stage>, <file>; module <m>; line <n>` (a thread with
no file has no `, <file>` part). BETA 1010 prints no `ParsingFileStart` line. `Session.CrashDump` takes `<file>` of each `>>>` line (unique, first
appearance) for `crashFiles`; `CrashFirstLine` keeps the message to the first line. A build-phase crash goes through `BuildOutput` and gives no
`crashFiles`.

### Measurements (BETA 995)

- End to end, median ms from the 42 bytes (6 runs per arch): win32 TCP connected 3.10, **101 reply 3.47**, socket closed 9.20, **compiler exited
  12.60**; win64 3.24, **3.98**, 10.63, **25.71**. The 3.3 ms includes the first use of Winsock, the window, bcrypt and crypt32.
- 4 MiB echo takes 40-65 ms round trip. On loopback Windows swallows more than 10 MiB from a paused reader without refusing a send (the FD_WRITE
  check needs `--sndbuf`).
- The compiler closes the connection with a reset (Winsock 10054, reported as 1006 with an error event) about 7 ms after request 9, and sends
  nothing back. It accepts the upgrade with no Origin, no User-Agent, no extension.
- `exitMs` is when the wait on the process handle returned, after the loop ended on the socket's close, so it can read a little late.

### Things worth knowing

- **A Byte times an Integer literal is an Integer**: `HdrBuf(2) * 256` overflowed at 255 * 256 (error 6), only for frames of 65535 bytes or more, and
  the old `On Error Resume Next` in the window procedure swallowed it, so the connection just stalled. Every byte read is `CLng`ed first. Anything
  that does byte arithmetic in this code base should too.
- Delegates worked everywhere they were tried: module-level types, parameters, members of a UDT in a module-level array, `Call h(...)`, `AddressOf` of
  a Private procedure into a delegate parameter.

## Session and compile (Phase 2, part 3: `tblaunch compile`)

`Session.twin` and `CompileCmd.twin`; Json, Base64 and Codec live in `src/launcher/Sources/` (`tests/codec/run.mjs` copies them from there: PASS,
canonical lines identical (892 lines), 602/602 JSON objects, failures=0; run with `--beta <n> --port 9984`; its `make-fixture.mjs` reads the
gitignored captures `probe/run*.sock`, which a fresh worktree lacks).

```
tblaunch compile <project> [--arch win32|win64] [--json] [--timeout <s>] [--ide <twinBASIC.exe>] [--trace <file>]
```
Exit 0 clean, 1 errors, 2 the harness failed (refused command line, no install, unusable project file, a compiler that gave no answer in a stage), 3
the compile never settled in `--timeout` (default 60 s; it bounds only the compile wait, the load stage has 120 s and the setup stage 30 s), 4 the
compiler crashed (a connection closed before done, or NATIVE EXCEPTION). Text mode prints the rows, then `--- E error(s), W warning(s), H hint(s),
I info`, then the times; the failure message and the notes go to stderr. `--json` prints ONE line, `{"project":..., "runs":[{...}]}`: headless's keys
(`exit message stub settings compilerPid rootPort ports projectInfo buildPath sources fileCount compilationStarts sourcesPublished rows counts
stageMarks marks pkg notes dialogs leftover failed`), plus `language` (keys, chars, bytes, fnv1a of the page's language JSON), `exited` (the
compiler's exit code after Shutdown), `licenceResult` (push 250, if it came) and `compilerVersion`. The compiler's key and the licence key are in no
output.

How Session works:
1. `Container.ReadSettings` -> `Proc.ChooseStub`. Before the compiler starts: the licence (`RegGetValueW`, read only, never printed), the package
   folder names (`<install>\packages\*`, sorted by UTF-16 unit, each + `?`), the language JSON (a port of the page's `applyLanguagePack` +
   `JSON.stringify` from `<install>\locale\en-gb.lang`: 268 keys, 13,994 bytes, fnv1a c36f55d2, equal to Node's `languageJson()`), and a private
   `%TEMP%\tblaunch-<pid>-<n>\common\` with the five sub-folders (removed at the end).
2. Three stages, each its own `WebSocket.Run(limit)`; a handler stops the loop when its stage's condition holds: LOAD (root: 22 PreInitialize with
   `0,1,10000,1,<licence>` and dpi 144; 0 Initialize flags 0x10; 1 LoadProject, answering push 243 with 24 and each 255 with 4 = the package as base64;
   3 AllProjectsLoaded), SETUP (fs, language, debugger connected together, fs 0 -> the tree -> sources and files, 40 StartCompiler with the common
   folder), COMPILE (until every source has published since the latest compilationStarted).
3. Root and fs frames are split by hand (`i32 id, i32 code, payload`, id -1 = push); the language and debugger frames go through `CodecDecoder`
   (`ckJson`). Requests are `Codec.BuildRequest`. `Codec` is not used for root/fs replies, so one unparsable push cannot stall a load.
4. The done rule, rows and counts are headless's: sources = `.twin` files outside specialItemId 1 and 7, URIs as Sets (the tree holds one URI twice),
   rows sorted by lower-cased base name, `<[^>]*>` -> space and `\s+` -> one space, counts from the compiler's own `errorCount` etc. A publish before the
   first compilationStarted is kept for it and noted.
5. Ending: root request 9, `Proc.WaitCompilerExit` (5 s), `Proc.EndCompiler`, `RemoveTree`. A failed run skips request 9 and ends the job at once.

`--trace <file>` (`Sources/Trace.twin`): every socket event with its time in ms and what Session understood, kept in memory and written when the
compile ends (so logging adds no file write to a race). Neither key is in it. An empty log writes a 0-byte file (the old `Flush` raised on
`VarPtr(b(0))`). `node phase2/flake-loop.mjs [--runs N] [--only <re>] [--archs ..] [--timeout 10] [--trace-dir <dir>] [--keep-all] [--stop-after N]` is
the loop of separate runs through `launchOnDesktop` that finds the flake and counts it.

Agreement with headless: `phase2/compile-check.mjs [--only <regex>] [--archs ..] [--tblaunch <exe>]`, 10 pairs (diag-load, diag-load-laa, Samples 1, 6,
19; win32 and win64): exit 1 with counts 4/1/1/1 and 7 identical rows for the two diag projects, exit 0 for the samples. 10/10 on 995, 997, 1005, 1007.
Time from the start of `Compile` to the diagnostics: median 668 ms on 995 (346-811), 756 on 997 (load 36%).

**The flake: cause and fix (BETA 995).** tblaunch timed out (exit 3, `latest compilationStarted "00000001"`, every source unpublished) in 9 of 40
runs of diag-load (win32 7 of 20, win64 2 of 20) before the fix. The compiler did publish and tblaunch received every frame; it **discarded the
publishes**. Passing order: started#0, tree, SC-sent, SC-reply, started#1, 3 publishes, DONE. Failing: started#0, tree, SC-sent, a 39 KB language
server request (`custom/provideCustomControls`, 3.7 ms to decode in tblaunch), publishes, DONE, SC-reply, started#1, nothing for 10 s. Two causes
together:
1. `WebSocket.OnRead` drained a socket until WSAEWOULDBLOCK, so while the server request was decoded the compile finished and the drain read the
   publishes ahead of the debugger and root sockets' older FD_READ messages. Fix: one recv per FD_READ (item 6 above).
2. `Session.TrkStarted` emptied the publishes when `compilationStarted` #1 came after them (`pubCount = 0`, `isDone = False`). Fix: a
   `compilationStarted` read after every source has published does not undo the done state.
Not run: each part alone, and the compiler's own send order on tbprobe's stubs (consistent with 40 traces). If a timeout comes back: `flake-loop.mjs
--keep-all --trace-dir <dir>` and compare the order of `track compilationStarted`, `tx root op=40`, the reply (`rx root id=<that id>`) and `track
publishDiagnostics`. After the fix: 200 runs, 0 timeouts (again 0 in 100 runs on 997, 1005, 1007).
**A second fault, fixed:** 1 run in 200 (Sample 6 win32) exited 2, `language: connect failed (the server's answer to the upgrade is longer than 16
KB)`: the old limit was on the bytes of one read, and a read that holds the 101 reply and the language socket's 39 KB first frame is over that.

Not done: the 39 KB `provideCustomControls` frame is still fully decoded and never used (a peek at its method would shorten any such race);
packages are read and encoded in the critical path (~25-30 ms for VB's 2.8 MB; a hook after ResumeThread would hide it); a modal box in the compiler
waits for `--timeout` (exit 3), only `launchOnDesktop`'s dialog closer answers it.

## Corpus comparison (Phase 2, part 4: `tblaunch compile` against the docs repo's `tbbuild`)

```
node phase2/cmp-corpus.mjs [--corpus samples,bugs,crash] [--only <regex on "<corpus>/<path>|<arch>">] [--tb-jobs 4] [--tb-port 9960]
    [--sample-archs win32,win64] [--bug-archs win32] [--timeout 60] [--out f.json] [--cache f.json] [--refresh-oracle] [--skip-oracle]
    [--skip-tblaunch] [--trace-dir <dir>] [--keep-work] [--ide <twinBASIC.exe>] [--tblaunch <exe>] [--work-name <prefix>] [--build] [--llvm] [--baseline <f.json>]
```
Run from LR with `TB_IDE` set (a beta not in `CHECKED_BETAS` of `phase2/lib.mjs` is refused without `--ide`). Exit 0 every pair the same or explained, 1 an
unexplained difference, 2 the harness failed.
- It copies the corpora first (the install's `projects`; the docs repo's `bugs`, links not followed; the three crash reproducers recovered with `git show
  <rev>^:<path>`, `RECOVERED` in the script), runs `node scripts/tbbuild.mjs <copy> --json --port <9960+lane> ...` on `--tb-jobs` lanes, then tblaunch one
  project at a time on a private copy of the install. tbbuild prints JSON for exit 0 and 1 only, so for exit 2 to 4 the exit code alone is compared; for 0
  and 1 it is the exit code, the four counts and the rows. The sha1 of every project file is checked after each side.
- The oracle's answers are cached (`phase2/cmp-corpus-oracle*.json`: one result set per IDE, keyed by `path.resolve(ide)`, the project's sha1 part of the
  key; saved after every tbbuild answer). A plain run after a change to tblaunch runs only tblaunch (about 3-6 minutes); `--refresh-oracle` runs tbbuild
  again (about 9-13 minutes at 4 jobs); `--skip-oracle` refuses a pair with no cached entry. `EXPLAINED` in the script holds the reasons below; each
  entry has a `when(oracle, tblaunch)` predicate, so a difference is explained only if it came out the way the text says.
- `--baseline <saved results>` compares tblaunch alone against an earlier run's results (no tbbuild or IDE); its report still says "vs tbbuild".
- The crash path: `crash-placeholder-interface` and `populatefrom-no-args` exit 4 on both sides on 995 (tblaunch's message `the compiler crashed:
  <NATIVE EXCEPTION line> (the root connection closed (code 1006))`; tbbuild adds `last parsing: <file>`; tblaunch got `crashFiles` with contract 17).
  Both compile on 997 and later; `generic-array-type-argument-crash` (1005) and `activex-control-class-variable` / `script-control-reference-win64-crash`
  (win64) exit 4 on both sides.

### The differences that stay explained (none a tblaunch fault)
1. **`damaged-project-modal-box/{cut,empty,firstbyte,garbage}`, `export-refused-partial-write/src/...`**: tblaunch exit 2 at once (`Container` refuses the
   file before any compiler starts, naming the reason: `is empty`, `the file ends too soon`, `Bad magic: ...`). On 995 tbbuild gave exit 0 after 66 s
   (or 3 for `garbage`); since the docs repo's `4c809d73` it gives exit 2 in 0.1 s too, and the two sides agree.
2. **`filed/interface-extends-itself` (win32 and win64): tblaunch exit 3 at `--timeout`, tbbuild exit 0 (clean).** After `compilationStarted
   00000001` the only frame is the licence push 250; the language socket sends nothing, so none of the 4 sources publishes (same on 995, 997, 1005).
   The filed report (#2434) says Build never starts on this project. tbbuild's rule (a status bar that stands still for 5 s) reads that as clean;
   tblaunch's rule (every source has published since the latest start) never holds, and `no finished compile within N ms (latest compilationStarted
   "00000001", 4 source file(s), unpublished: ...)` is the honest answer. **Open decision, the owner's:** PLAN-launcher.md's done-when says this
   project "must come out as tbbuild reports it". What would match is an opt-in quiet rule (`--settle-quiet <ms>`: settle when a whole slice of that
   length brings no frame since the latest start). It would also turn any lost-publish fault, the flake for one, into a silent clean, so it is not
   the default. Not built. (Build-mode: exit 3 vs 5, also explained.)
3. **`filed/static-ctor-args|win64`: tblaunch exit 1 with one TB5074 row (`Could not bind to parameterized constructor of class 'Dog'`), tbbuild exit
   0 with no row.** tbbuild alone gives exit 0 on win64 in every run on 995, 997 and 1005 (3 of 3, 4 of 4, 2 of 2), exit 1 with the row on win32;
   `openedIn: win32` on the win64 request (the IDE had remembered win32); `spike/headless.mjs` gives the row on both arches; the reproducer's
   `repro.json` expects `["TB5074"]`. So tbbuild's IDE-driven win64 answer is the odd one. Why its IDE shows no row on win64 is not known; tbbuild
   carries this forward into build mode.

### Timing (launch to diagnostics, CreateProcessW of the stub to the diagnostics)
tbbuild: median 7.1 s sequential, 10-11 s at 4 jobs. tblaunch: **median 518 ms on 995** (the 32 samples, one at a time, load 35%; wall of
`launchOnDesktop` 1.0 s, half of it the docs repo's PowerShell launcher), 510 / 561 on 997, 481 on 1005 (22%), 445 on 1007 (27%); A/B of the 995 and
997 builds under one load: 700 / 673 / 695 / 673 ms (load 51-55%), so the rebuild costs nothing and the rise is load.

## Re-checks on BETA 997, 1005 and 1007 (compile and build corpus)

Each beta: the previous tblaunch build against a fresh tbbuild oracle (`cmp-corpus --refresh-oracle`), then the rebuilt tblaunch with `--skip-oracle`.
Nothing on 997, 1005 or 1007 changed tblaunch's compile path; what changed was `CHECKED_BETAS` in `CompilerVersion.twin` (`"995,997,1005,1007"`),
`phase2/lib.mjs`'s list, and `ws-check`'s 1007 case.

| beta | compile pairs | same / explained / unexplained | build-mode pairs |
|---|---|---|---|
| 995 | 127 (win32 bugs) | 121 / 6 / 0 | |
| 997 | 194 (samples 64, bugs 124, crash 6) | 191 / 3 / 0 | |
| 1005 | 238 | 235 / 3 / 0 | 238: 232 / 6 / 0 |
| 1007 | 280 | 277 / 3 / 0 | 274: 261 / 8 / 5, then 13 explained after two entries |

The spike's headless agrees with the oracle on 32/32 samples on 997 (490 ms) and 1005 (445 ms). The install between 995 and 997 differs only in
the four compiler DLLs and `ide/main.js`; `en-gb.lang`, the stubs, the packages and the projects are the same. Every pair that compiled gave
`compilerVersion` 0.15.<beta> and `notes []` once the beta was in `CHECKED_BETAS`; a crash at load carries "the compiler's version was not read".

- **The version comes from the page's own `threads` request**, not the banner. `Session.SendThreads` (right after `SendRoot 40`) sends `{"seq":0,"type":"request",
  "command":"threads","arguments":{}}` on the debugger channel; `ThreadsReply` sets `rVersion` from the first thread name `CompilerVersion.FromThreadName`
  reads (`COMPILER [Win32] v0.15.997`: must start with `COMPILER `, the version is the run after the last ` v`, at least two dots, a digit after the last).
  `NoteVersion` adds a note for a beta not in `CHECKED_BETAS` and one for "not read". The banner is not read anywhere: it comes about 172 ms after the 42
  bytes (min 94, p90 265, max 875 over 104 compilers), later than a fast compile (Sample 6 is done 170-190 ms after the handshake), so a peek at its end
  gave a false note on about one compile in five.
- **`Guard.Die(Where)`** (`Guard.twin`): `tblaunch: internal error in <Where>: <description> (error <n>)` on stderr, `Trace.Flush`,
  `Session.EmergencyCleanup`, `ExitProcess 2`; called from `Main`'s `On Error GoTo Oops`, `WebSocket.WndProc` and `Session.CrashTimerProc` (the rule for a
  new thread procedure is in Guard.twin's header). **On BETA 997 an error raised in a procedure Windows calls (a TIMERPROC with no handler) shows no box:
  tB drops it and the run goes on**; the box exists only on Main's own call chain. So the guards turn a silent loss into exit 2; `ws-check` asserts the
  silent behaviour, so a build that changes it says so.
- **Registry guard** in build mode (`reg export` before and after each guarded pair, HKCU `Software\Classes`, `Microsoft\VBA`, `Microsoft\Office`): 0 keys
  under what a registration touches on 1005 and 1007. A run was once stopped by 3 Office keys (`GracefulExit\OPUSHUTI`, AppVersion Build 18827 -> 20430): Office
  updating itself, not the build; a new baseline showed 0 differences. Noise keys are reported, not judged.
- **Win64 build sizes do not repeat.** Sample 19 win64, `fastcall-delegate-stdcall` win64, `err-info-live-view` win64 (and 997's Sample 15) differ by one
  512-byte unit of `.data` raw size between two builds of the same input, on both sides (Sample 19: tbbuild 1,213,952 in 2 of 5, 1,214,464 in 3; tblaunch
  3 and 3). `EXPLAINED_BUILD` in `phase3/corpus-build-mode.mjs` covers them (`sizeStep` and `sizeOnly`, exit 0 on both sides). Likewise Sample 1a win32/win64,
  1b win64, Sample 0 win32 (size units).
- **Build-log differences that are the IDE page's, not the compiler's** (`EXPLAINED_BUILD`): after a crash tbbuild's console holds three page lines
  (`[IDE] auto-activated TRACE-MODE...`, `[IDE] NOTE...`, `restarting from MEMORY ...`) that tblaunch cannot see (`constantfoldable-declare-crash`,
  `runbeforestartupobject-generic-crash`, 4 pairs, 3 of 3 repeats; the LLVM compare drops them through `withoutPageLines`); and, not repeatable (2 of 8
  pair-runs), `[PACKAGE CHECK] VBCCR18 1.8.0.96 -- v1.8.0.125 is available` in `_Standard EXE (plus VBCCR v1.8)`. The 1007 build-mode corpus was not run again
  after those two entries (22 minutes): its committed `corpus-build-1007.{json,log}` say 5 unexplained, the re-judged total is 261 / 13 / 0.
- **tbbuild flakes, not tblaunch's:** a tbbuild run that stalls 175-214 s ("the IDE never reported ... as open"), or exit 5 "the compiler had not answered
  the licence key's validation after 60 s" (`Sample 3` win64: four reruns exit 0 and equal to tblaunch's). No EXPLAINED entry covers a flake.
- **`generic-body-error` win64**: the compile intermittently comes out clean (exit 0, no `TB5092 Missing argument 'Index'`, 2 of 4 runs of tblaunch on
  1005; same on 1007's corpus). Candidate twinBASIC defect (the win64 compiler sometimes omits the error), unproved on the tbbuild side; see also the
  section "generic-body-error false clean" later in this file.
- The oracle cache needs `path.resolve(ide)` as key (a `TB_IDE` with forward slashes once missed every entry).

## Folder projects (every `<project>` takes an exported folder; `compile --import`)

- `Sources/Pack.twin`: `PackFolder(folder, folderName, ByRef Packed(), ByRef Why)` is a port of impexp's `importProject`/`buildTree`/`serialize`/`toCrlf`/
  `categoryFor`/`projectNameIn`, byte-identical to it (32/32 samples, 16/16 packages, 57/57 `bugs/*/src`, 20 edge trees: no standard folders, packages with
  and without Settings, lower-case `packages`/`settings`, Kelvin-sign `Packages`, `.git` any case left out, `.meta` packed, BOM, odd `project.name`, bad JSON,
  LF/CRLF/mixed/CR-only/binary, `.TWIN`, empty files and folders). Paths over 240 characters get `\\?\`. LF -> CRLF only for `.twin/.bas/.cls`. Root named from
  `project.name` (last duplicate wins; else the folder's name).
- `Container.Resolve(Arg, ByRef Settings, ByRef LoadPath, ByRef IsFolder, ByRef Packed(), ByRef Why)`: a file gives its settings and full path; a folder is
  packed, LoadPath is `<parent>\<folder name>.twinproj` (a drive or share root is refused). `Session.Compile` sends root request 2 (`shAB`: base64 of the
  container, then the virtual path) for a folder, request 1 for a file; request 41 is not needed, and the compiler never touches the virtual path (decoy
  tests: the result follows the folder, the decoy file and the folder are unchanged).
- `tblaunch pack <folder> <file>` (CREATE_NEW, refuses an existing file with exit 2) prints `{"bytes":N,"ms":T}`. `compile --import [--overwrite]` writes the
  packed file before any compiler: same bytes -> left alone; different -> exit 2 unless `--overwrite`; `--overwrite` without `--import` -> exit 2.
- Build path for a folder project (`--json` `buildPath`): `<parent of the folder>\Build\<project name>_win32.exe`.
- Evidence (`phase2/folder-check.mjs [--only pack,refuse,settings,import,compile,decoy,timing]`, 997): 330/330; 97/97 compile pairs agree in everything but
  timing (exit codes 0 x86, 1 x10, 3 x1); pack of the VB package (2.8 MB) median 57-62 ms (a first pack after a quiet spell takes 1.4 s: file cache);
  launch to diagnostics folder 462-544 ms against file 440-534.

## Build (Phase 3 step 1a)

```
tblaunch build <project> [--arch win32|win64] [--out <dir>] [--no-register] [--llvm] [--json] [--timeout <s>] [--ide <twinBASIC.exe>] [--trace <file>] [--import [--overwrite]]
```
Exit codes are tbbuild's: 0 built; 1 compile errors (nothing is built, `buildAttempted` false); 2 harness failed; 3 the compile never settled; 4 the compiler
crashed; 5 the build failed after a clean compile, `message` = the failing line of the log. `--json` is compile's object plus `built` (the file, or null),
`buildLog` (console lines from `[BUILD] Starting...`), `buildAttempted`, `buildReply`, `buildPush` (push 236 seen), `buildMs` (`doBuildToDone`,
`launchToDone`, `startToDone`) and for exit 5 `failed`. Code: `Sources/BuildCmd.twin`, `Sources/Session.twin` (`RunBuild`, `BuildOutput`, `BuildReply`,
`BuildCheck`, `FinishBuild`, `SendMassage` and others; the console's lines are `ConsoleStore.twin`'s since contract 14). Check: `phase3/build-check.mjs`
(6/6 pairs against `tbbuild --build --json`), `phase3/build-regcheck.mjs`.

- **Same load and compile as `compile`**; a build is asked only for exit 0 (a warning does not stop it). `RunBuild` waits for root push 250 (up to 60 s), **only
  then** sends `{"seq":1,"type":"request","command":"doBuild","arguments":{"projectFullPath":<LoadProject's path>,"cleanOnly":false,"ignoreOldBuild":false}}` on
  the debugger channel. If push 250 never comes: exit 5 ("cannot build: the compiler had not answered the licence key's validation after 60 s ..."), tbbuild's
  mapping; **this path was never run**.
- **The log.** Each debugger `output` event's HTML becomes text (tags dropped, `&amp; &lt; &gt; &quot; &apos; &nbsp;` and numeric references decoded), split at
  line feeds, each line trimmed; `buildLog` starts at `[BUILD] Starting...`. The verdict is tbbuild's rule on the lines, not the reply's flag: `[LINKER] SUCCESS
  created output file '<f>'`, or `[BUILD] Creating TWINPACK file '<f>'` followed by `[BUILD] successful.`, is success; otherwise the first line matching
  `BUILD_FAILED` or `NATIVE EXCEPTION:` is the message (a success line wins).
- **The doBuild reply and push 236.** Success: `{"type":"response","seq":2,"request_seq":1,"success":true,"command":"doBuild"}`, then push 236 within ms. Failure:
  `success:false`, message `Compilation failed.  Check the debug console for more information.`, and **no push 236** (so after a reply that is not
  `success:true` the wait for 236 is skipped; else it costs 3 s). The reply never decides the result.
- **Where the build goes.** No `--out`: where the project's settings say (`<project folder>\Build\...`), project file unchanged. `--out <dir>` / `--no-register`: push
  243's payload (`i32 flags` + settings JSON) is parsed, `project.buildPath` = `<dir>\${ProjectName}_${Architecture}.${FileExtension}` and/or
  `project.dllRegisterAfterBuild` = false are set with `JsonValue.SetMember`, and the serialized object goes back in request 24 (flags 0). The compiler honours it,
  so no staged copy is needed. With neither option request 24 is empty.
- After a failed build the compiler is still shut down politely (request 9); a connection that closes during the build is exit 5.
- Evidence (997): all log lines equal to tbbuild's after masking paths and times. Sample 7's twinpack differs in size (5,907 vs 4,316 bytes; 5 of 6 entries
  byte-equal, `Settings` 771 vs 852; the container-size difference is not explained); the exes differ in sha1 at equal size and pe-flags (timestamp likely, not
  examined). Timing Sample 1 win32, launch to built: median **1,711 ms** (load 43%); the licence result arrives 1.6-1.95 s after the launch, so a build waits
  about 1 s for push 250; `doBuild` to built 14-24 ms. Registry: `--no-register` on the `_ActiveX DLL` template left 0 keys different (38,273 Classes keys); the
  template has no `project.dllRegisterAfterBuild` key, so the check shows the registry did not change, not that it would have without the flag.
- Not run: the licence-timeout path, a folder project or `--import` with `build`, a project whose build path has no existing parent folder.

## Step 1c, part A (two changes to tblaunch's source; BETA 997)

### 1. Request 24 in the page's layout
The page answers push 243 with `JSON.stringify(n, null, "\t")` of the changed settings (`phase3/NOTES-win64.md`, the 243 handler), so `build --out` /
`--no-register` do the same. `Json.SerializeIndented(v [, indent = vbTab])` (the compact `Serialize` is unchanged): a tab per level, `": "` after a key, `{}` and
`[]` when empty; it writes the value *as JSON.parse makes it*: **an object's array-index keys** (`"0"` .. `"4294967294"`) **come first in ascending order**, the rest
in insertion order; **a number is written as JavaScript writes it** (`1.0` as `1`, `1e3` as `1000`, `-0` as `0`, `1e21` as `1e+21`), exact only up to 15 significant
digits (more, or an exponent outside -300 .. 308, keeps the source text). The compiler's settings hold integers, booleans and strings only. In `SendMassage`, a
key present keeps its place, a key absent goes at the end (a JavaScript assignment's order). `--trace` logs both bodies as base64 (`massage in:` / `massage out:`).
- Evidence: 602/602 replay objects and 21/21 edge cases (`tests/codec/edge-cases.mjs`) equal Node's `JSON.stringify(JSON.parse(text), null, "\t")`; 58 builds on win32
  (`phase3/1c-a-req24.mjs`) with equal request-24 bodies, the files under `<dir>`, and identical registry exports around the 6 ActiveX builds. **No sample has
  `buildPath` absent or `dllRegisterAfterBuild` present**, so those two combinations went through `SetMember` only, not through the compiler (open).
- `phase3/NOTES-win64.md` (lines 137-139) still says request 24 carries the compact settings; it predates this change.

### 2. The compiler ending during a build
tbbuild's rule (`scripts/lib/tb-ide.mjs`: `BUILD_FAILED`, `BUILD_CRASHED = /\bNATIVE EXCEPTION:/`; the first such line starts a 2 s window; no success line after
it is a failed build, exit 5) reads the console only. tblaunch: a connection that closes during the build is exit 5 (`SClose` in `PH_BUILD`: the log decides, the
connection text is the message only when the log holds no failure line); a NATIVE EXCEPTION line with the connections still open starts a timer
(`CRASH_GRACE_MS`, 2 s; `BuildOutput`, `BuildCrashTimerProc`), then `FinishBuild` reads the log (a success line wins). Evidence (`phase3/1c-a-endbuild.mjs`): 7/7
hook runs exit 5 in 2,477-2,741 ms; `native-exception` 2 runs exit 5 in about 4.5 s; the same builds without the hook exit 0. No project is known to crash the
compiler during a build on 997 and the timer path ran only on the synthetic line.

## Step 2a: --llvm (Phase 3 step 2a; BETA 997)

`--llvm` on `build`: `SendMassage` is never empty with it; it sets `compiler.debugOptions` then `compiler.buildOptions` = `"+llvm"` after the `--out` /
`--no-register` keys (the value replaces any existing one). Guard: `phase3/2a-lib.mjs` `cacheServers()` / `guardCache(label)` (lists `twinBASIC_win64.exe` with
`--cache=1`; one not under `%TEMP%\lr-2a-*` stops the run, exit 2). `phase2/json-same.mjs --llvm` replaced the retired `2a-llvm-check.mjs`;
`phase3/2a-cache-probe.mjs` is the cache-server probe.

- **The licence refusal** (by reading; never run): `RunBuild` waits for push 250, then `LlvmRefusal` reads the tier (the first `i32`; the key after it is never read):
  **4 (Professional) and 2 (Ultimate) allow; 1 (Personal) and every other value, -1 included, refuse** with exit 2, "this IDE has a personal|community edition licence,
  which does not compile user code with LLVM ... --llvm needs a Professional or Ultimate licence.", before doBuild (`buildAttempted` false). The mapping is the
  page's (`ide\main.js`) and tbbuild's `llvmLicence`. The tier is `licenceResult` in `--json`: 2 in every run here.
- **The crash path.** `bugs/filed/array-const-paramarray-codegen-error` and `lset-long-codegen-error` fail a plain build with `[LINKER] compilation (codegen) error`;
  under `--llvm` the log is `LLVM compilation error in 'Startup.Main': a feature used in your code is not yet supported with the LLVM compiler.` (twice), then
  **`NATIVE EXCEPTION: ACCESS_VIOLATION`**; the compiler crashes ~0.1 s later and its connections close ~0.95 s after that. tbbuild's message is the first failure line
  (the LLVM one); tblaunch's `SClose` runs `FinishBuild` so it agrees. tbbuild's console holds three page lines after a crash that a client with no page cannot see.
- **Spot check results (997):** every pair agrees with tbbuild: Sample 1 win32 27,136 bytes both, win64 27,648 both; Sample 7 package equal but for `Settings`
  (`compiler.buildOptions` and `debugOptions` `"+llvm"` only in the `--llvm` package); Sample 23 exit 5 both; the two crash bugs exit 5 with equal messages;
  `shift-nonintegral` LLVM writes two `LLVM compilation error in 'Probe.Show'` lines and still builds (exit 0, plain exit 5). `doBuild` to done, LLVM against plain:
  Sample 1 win32 **415.7 ms against 12.2**, win64 714.6 against 32.4.
- **The cache server** (`phase3/2a-cache-probe.mjs`, 997):
  - **E1: it ends with tblaunch and costs a cold start**: `doBuild` to done N=200 procedures 1,566 ms, N=800 4,440 ms, plain N=800 47 ms: **4.79 ms per procedure plus
    609 ms fixed**. Launch to done about 2.2 s for a trivial win32 project (1.6-2.6 s of it the wait for push 250).
  - **E2: a later build in a new compiler finds nothing cached** (N=2,170: 10,433 ms, then 8,918 ms in a new compiler with a new server; a hit is 14-32 ms).
  - **E3: two lanes at once share one server, and the first lane's exit breaks the second's build.** Lane 0 started the server (its compiler is the parent), lane 1
    used it through the machine-wide registration pipe; when lane 0's tblaunch exited the server was gone at once and lane 1, 5.6 s into its build, got exit 5 "the root
    connection closed (code 1006) during the build: the compiler went away", no failure line. Not controlled: the swapped order was not run.
  - **E4: it ends when tblaunch is killed too** (579 ms after the kill): what tblaunch's job gives; job membership itself was not shown.
  - Consequence: **one lane for every run that builds with `--llvm`** (the superseded design; the LLVM cache lease, "The shared LLVM cache server in tblaunch", is the
    answer). Plain compile and build comparisons may stay concurrent. facts-protocol.md (1.2 row 7, 10.2 item 9) says concurrent LLVM builds "hang now and then"; here the
    second build's compiler went away with a closed connection, not a hang.
- Open: the licence refusal path (needs a Community or Personal licence); a Community tier's silent non-LLVM build; `--llvm` with a folder project or `--import`.
  That the LLVM build of the two crash projects reports `LLVM compilation error` and then crashes with an access violation is not in BUGS-TO-REPORT.md.

## Step 3: tblaunch run

`tblaunch run` builds, runs a `[RunAfterBuild]` procedure, captures its output raw, adds tbrun's wrapper itself, and survives a flood (a cap, `--max-output`). Code:
`RunWait` and `RunFinish` in `Session.twin`, `RunCmd.twin`, `Pack.twin` (the wrapper). `phase3/3-run-check.mjs` is the check (it passes `--sentinel "[tbx-run] done"`; reads
`LR_PREFIX`, default `lr-3b`; does not bisect a batch that fails to build, exit 2, such as tbRegExp's under LLVM; leaves its install copy `lr-3b-run-ide` in `%TEMP%`).

```
tblaunch run <tree|project> [--arch] [--llvm] [--json] [--out <dir>] [--no-register] [--timeout <s>] [--run-timeout <s>] [--quiet <ms>] [--sentinel <line>]
    [--expect-sentinel] [--no-wrap] [--max-output <lines>] [--ide] [--trace] [--import [--overwrite]]
```
- It is `build` (same load, compile, doBuild, `--out`, `--llvm`) plus the wait. The capture is the **debugger channel's `output` events** with the **bodiless
  `clearDebugConsole` event** (what `Debug.Cls` sends) emptying it: lines before the last clear move to `erased`, as tbrun's `keepClears`. `PlainText` (tags dropped,
  references decoded) applies only before the `Executing` line; the debuggee's lines are kept raw (all 772 samples match).
- **The wait ends** at the first of: the sentinel line (default tbrun's `[tbrun] the probe returned`), `--quiet` ms (default 2500; the check uses 8000, check_examples'
  RUN_QUIET_MS) with no output after the `[BUILD] Executing '` line, `--run-timeout` s (default 120) after that line, or a crash. No `Executing` line within `EXEC_START_MS`
  (5 s; it comes about 375-400 ms after `Launch EXE`) is exit 3. `stopped_execution` is only counted (F5 sends a start/stop pair at the start of a run too).
  Order at the end of a procedure: `Executing` line, `continued`, `thread`, [`clearDebugConsole`], `output` events, `resp evaluate` (the procedure ended), then
  `stopped_execution` and push 236 within 0.5 ms of each other, then `thread`. `resp evaluate` could end an unwrapped run sooner than `--quiet` (open).
- **Exit codes** (tbrun's where they apply): 0 captured; 1 compile errors; 2 refused or failed (build failed after a clean compile; `lost`; `--llvm` on a licence that does
  not allow it; `--exe`, until it was built, see "run --exe"); 3 no output; 4 the compiler crashed (also after the build succeeded); 5 `--expect-sentinel` and the procedure ended
  before it returned, a run timeout, or the cap (told apart by `timedOut` and `truncated`). Output: the capture on stdout, one line each, untrimmed, blank ends trimmed, the
  sentinel line removed. `--json` `run`: `{output, erased, executing, returned, timedOut, truncated, droppedLines, maxOutputLines, clears, stoppedExecution, quietMs, runTimeoutMs}`.
- **The wrapper is tblaunch's** (the main session's decision). On a project **folder** it is added to the file's *packed copy* (`Pack.twin`: `SetWrap`, `ScanWrap`, `WrapText`,
  `ApplyWrap`; the folder on disk is never written), as `wrapProbe` does (`scripts/lib/tb-probe.mjs`): the one `[RunAfterBuild]` attribute in a `.twin` file under `Sources` is
  blanked to 15 spaces (every line and column stays the caller's), and before the module's `End Module` a Sub `tbrun_RunProbe` marked `[RunAfterBuild]` is added that calls the
  probe's Sub and then does `Debug.Print "[tbrun] the probe returned"`. The Sub is the one on the attribute's line or the first line after it that is not blank, a comment or a
  lone attribute; no parameters, in a `Module`, which has an `End Module`. A wrapped run expects the sentinel: its absence is `returned` false and exit 5. **Left unwrapped, with a
  note:** `--no-wrap`; `--sentinel <line>`; a packed `.twinproj` argument; a folder whose Sources has no attribute, more than one, a Sub with parameters, a probe outside a Module, or no
  `End Module`. Not copied from tbrun: the `TbRun` module and the name-clash handling (BETA 1005 has none). A wrapped run ends at the sentinel, 2.1-2.3 s in all, against 4.7-4.8 s without.
- **The 120 s wait (fixed).** For a project with a `[RunAfterBuild]` procedure **the doBuild reply does not come, but push 236 does**; `RunBuild` stage 1 waited for the reply to
  `BUILD_WAIT_MS` (120 s) and reported exit 0. tbbuild never waits for the reply, and the page ignores it. Now `BuildCheck` stops stage 1 on `bReplied Or bPushed`, then reads
  `PUSH_SETTLE_MS` (250 ms) more so the log is not cut before the `Executing` line; `build` does not wait for the procedure to end. Test: the five run-mode reproducers
  (`phase3/verify-build-1c`) take about 2-3 s, exit 0; the build-mode corpus keeps its totals.
- **The output-flood fault (fixed).** `tblaunch.exe` is PE32 without LARGE_ADDRESS_AWARE (2 GB). A debuggee that prints without end (`TBMANLIB_Aes` under `--llvm`, about 400
  lines a second) ended tblaunch itself (exit -1073741819, or exit 2 `internal error in Main:` with a different text each time) after 21-38 s. Cause, proved: ~330 bytes per stored
  line, and the **debugger channel's output frames grow geometrically while tblaunch is busy** (4.4, 19.8, 33.2, then 141.8 MB), each decoded at ~8 times its size. Ruled out:
  re-entrancy through nested `Run`, line count alone. Fix: the cap (`ConsoleStore`: no debuggee line stored after the Executing line once `--max-output` lines (default 200,000;
  1 to 2,000,000) or 16 million characters are held; later lines are only counted: `truncated`, `droppedLines`, `maxOutputLines`; exit 5 and a stderr message); one copy per debuggee
  line (`csRaw`, with `csLines` empty and `LineTrimmed` trimming on demand); `WebSocket.SetMaxMessage` 80 MB on the debugger channel (close code 1009 is truncation, not a crash);
  `RunClockCheck` from `SMessage` for every frame stops the loop at the exec, run-timeout or quiet limits. Proof: the Aes batch five runs exit 5 by the cap in 12-15 s, private bytes
  353 MB; synthetic floods: cap in 7-8 s, `--max-output 1000` in 1.9 s, a slow flood ends by `--run-timeout 5`, one 90 MB `Debug.Print` ends by the backstop. A run that ends by the
  run timeout with the sentinel expected says "the procedure ended before it returned"; `timedOut` tells it apart (cosmetic).
- **Run check results.** Plain, win32, 772 run samples in 39 batches: 772 matched their pages. Earlier it showed that the printed `<`, `>`, `&` must not be stripped (fixed as above),
  and that the pages' `<ESC>` / `<CR><LF>` notation is not translated by `expectedOutput`/`judgeOutput` (not tblaunch's). LLVM, win32, with bisect (599 samples then): 55 isolated crashes
  (54 exit 4 `NATIVE EXCEPTION: ACCESS_VIOLATION {unknown} [$00000000]`, 1 exit 5), 98 mismatches on 474 that ran. Baselines, tblaunch alone (`cmp-corpus --build --baseline`): plain
  236 same / 1 explained / 1 unexplained (`generic-body-error` win64) / 10 not run (new bugs without a baseline record); LLVM 238 same / 2 not run.

### Open
- **For the main session, not tblaunch's:** the candidate twinBASIC LLVM crashes of the run check (units that crash alone: `COM-Interfaces/IErrorInfo.md` #4-#9; BigNumber; Fmt; TBMANLIB
  ToolsArray, ToolsDic, ToolsJScript, ToolsStr, ToolsStream, cCsv, cJson, cLogs; TBMANLIB_Aes cAes #13 and the endless retry loop of `DoEncryptCryptoAPI`; TBMANLIB_Diagnostic;
  TBMANLIB_Xml; tbFileSysTools; tsJson; tsPwGen; `Core/Graphics-Methods.md` #4), none in BUGS-TO-REPORT.md; whether `tbrun --llvm` crashes on the same samples was not tried. The
  `tbRegExp` package does not compile with LLVM (`LLVM compilation error in 'StaticRegex.AppendStr'`). The LLVM mismatches (`Application-defined or object-defined error` where the
  page states a specific error) look like BUGS-TO-REPORT.md's lost error under LLVM; not confirmed per sample. `generic-body-error` win64's TB5092 comes in about 2 of 4 compiles.
- **A procedure's runtime error box** (an unhandled error in a run in the compiler): whether it blocks the procedure. The `exe-error-box-title` reproducer under `run` settles it.
- Cosmetic: a `--baseline` report still says "vs tbbuild".

## The 64-bit tblaunch

**State (BETA 1005).** `out/launcher/tblaunch64.exe` is PE32+ AMD64, console, flags LARGE_ADDRESS_AWARE, HIGH_ENTROPY_VA (patched in by `build.mjs`), DYNAMIC_BASE, NX_COMPAT, NO_SEH, TERMINAL_SERVER_AWARE. It gives the 32-bit exe's verdicts on every check, with no `#If Win64` in any `.twin` file: the sources were already written for both (every handle, pointer, socket, timer id and `lParam` is a `LongPtr`; `Proc.LayoutOk` checks `LenB` of SECURITY_ATTRIBUTES (24), STARTUPINFOW (104), PROCESS_INFORMATION (24), OVERLAPPED (32) and JOBOBJECT_ASSOCIATE_COMPLETION_PORT (16) at run time; the job limit buffer is 144 bytes on win64 with `LimitFlags` at 16).

`phase2/lib.mjs` takes env `LR_TBLAUNCH` (another exe for the checks that take no `--tblaunch`: compile-check, folder-check, cmp-corpus) and `LR_PREFIX` (the prefix of the temp folders and desktops).

**Flood on win64 (`phase3/4a-flood.mjs`).** `--max-output 2000000 --run-timeout 5`: exit 5, truncated by the 16 million characters (475,651 lines held, 0 dropped, 11.4 s): the 64-bit exe prints faster than the 32-bit one's 276,158 lines in 5 s, so the character cap comes before the timeout. The default cap is 200,000 lines.

**The one difference: `bugs/llvm-error-not-passed-to-caller ... |win64`, plain build, "[LLVM] The LLVM cache process has terminated abruptly" (root connection closed, exit 5).** Not tblaunch64's fault: the race of the machine-wide LLVM cache server between concurrent lanes (the project's `[CompilerOptions("+llvm")]` starts the server inside a lane's job; the other architecture's pair ending in another lane kills it). The same two-pair command, 4 lanes: tblaunch.exe failed 1 of 5, tblaunch64.exe 2 of 5 (plus 1 of 3), and with `--tl-jobs 1` tblaunch64.exe 0 of 3. Counts too small to say the 64-bit exe fails more often.

**Open.** The race would be avoided by running pairs that use LLVM on one lane (as `--llvm-one-lane` does for `--llvm`); not done. `generic-body-error` win64's TB5092 is intermittent in both exes.

## The shared LLVM cache server in tblaunch

**Design as built** (`src/launcher/Sources/CacheServer.twin`; hooks in `Session.twin`, `BuildCmd.twin`, `RunCmd.twin`).
- `Session.Compile` calls `CacheServer.ScanProject` (when building without `--llvm`) before the project is sent: LLVM may be used when the settings text holds `llvm`, or any byte of the packed project has a `compileroptions` followed by `llvm` on the same line (case-insensitive; a comment matches, a false positive only costs a server).
- `RunBuild` calls `CacheServer.Ensure` after the licence checks, just before doBuild, when `--llvm` or the scan hit. It reads the pipe name from `bin\twinBASIC_win64.dll` (else `_win32.dll`): the UTF-16 text `twinBASIC.LLVMCache.Registration.v<digits>` (`unknown-pipe` and today's behaviour if absent). A pipe that exists (WaitNamedPipeW, 1 ms: only ERROR_FILE_NOT_FOUND means absent) means `found`, nothing started. Else, under the mutex `Local\tblaunch-llvm-cache-server` (10 s), it re-checks and starts `<install>\bin\twinBASIC_win64.exe --threads=<n> --keepalive=0 --cache=1`: no inherited handles, CREATE_NO_WINDOW, cwd inherited, CREATE_BREAKAWAY_FROM_JOB only when the process's job (IsProcessInJob, QueryInformationJobObject LimitFlags at 16) has BREAKAWAY_OK (retried without the flag if refused; SILENT_BREAKAWAY_OK needs none). It waits for the pipe in 100 ms steps on the server's process handle (3 s at most; a server that exits early because another registered first gives `found`; one that never registers is terminated: `none`).
- **The anchor (not in the first design; a probe made it necessary).** `--keepalive=0` ends a server only 15 s after its LAST CLIENT ends; a server no compiler ever connected to (the scan guessed wrong) never ends (probe: a plain build of a project with only a comment `' [CompilerOptions("+llvm")]`, the server was still there after 40 s). So tblaunch registers itself as a client of the server it started (two CoCreateGuid GUIDs plus its pid in one message to the pipe, reply of 4 bytes awaited 2 s, overlapped; the pipe handle is kept open until the process ends). After that the same probe: server gone 14.5 s after tblaunch ended. `--json` `anchored` says whether it worked.
- Options on `build` and `run`: `--no-cache-server` (state `off`, today's behaviour), `--cache-threads <n>` (1 to 64, default 1; not measured). `--json` `cacheServer: {pipe, state (found|started|none|unknown-pipe|off|not-needed), pid, inJob, breakaway, outsideJob, threads, anchored, anchorWhy, why}`.
- Under the docs repo's `launchOnDesktop` (job, no breakaway) the server it starts still ends with the job; the harness's shared server is found (state `found`, none started).
- Not probed: two servers started at once with no mutex (the mutex covers tblaunch against tblaunch; a compiler's own start racing a tblaunch is not covered); `--cache-threads` above 1; a server surviving a tblaunch inside the `--llvm-one-lane` guard.

**Evidence** (`phase3/4c-cache-race.mjs`: two tblaunch processes, a short and a long `--llvm` build one second apart, each exe run and its exit code compared). Before the change: 3 of 5 pass, 2 fail (long build exit 5, "root connection closed (code 1006)"). After: 5 of 5 on both exes (short `started`, long `found`, the server gone 9.7 to 14.4 s after the last tblaunch ended, the unused one 14.5 s). Corpus regressions on both exes, plain and LLVM: no "terminated abruptly" line in any log; the harness's shared server was the one used.

## run --exe

State: **works** on `tblaunch.exe` (win32) and `tblaunch64.exe` (win64).

**What exists**
- `src/launcher/Sources/ExeRun.twin`: `ExeRun.Run(exe, timeoutMs, why)`, `Verdict()`, `Message()`, `Text()`, `JsonField()`. Private desktop (`CreateDesktopW`, `STARTUPINFO.lpDesktop`, `bInheritHandles` 0, so no handle reaches the exe), a job with `KILL_ON_JOB_CLOSE` (JOBOBJECT_EXTENDED_LIMIT_INFORMATION, 112/144 bytes), the exe created suspended, assigned to the job, resumed. `TBRUN_OUT` is set in tblaunch's own environment for the `CreateProcessW` call and cleared at once (the exe inherits it); the file is `%TEMP%\tblaunch-exe-<pid>-<n>.txt`, deleted after it is read. `SetErrorMode(0)` around `CreateProcessW`: a child inherits its parent's error mode, and a parent that suppressed Windows Error Reporting leaves no fault record.
- **The box closer** is not a spin: the wait on the process is `WaitForSingleObject(hProcess, 150)` (an awaited timer), and between steps `EnumDesktopWindows` lists the private desktop's top-level windows; each visible `#32770` not seen before is read (title; the text of its `Static` children joined by a space) and closed as `scripts/lib/tb-launch.ps1` closes it: `BM_CLICK` on control id 1 if it is a `Button`, else the first `Button`, else `WM_CLOSE`. Seen handles are forgotten when the window is gone. Any visible dialog on the desktop counts (it is private to the exe), so there is no job-membership test.
- **The fault record** through wevtapi, no process: `EvtQuery(Application, "*[System[Provider[@Name='Application Error'] and (EventID=1000) and TimeCreated[timediff(@SystemTime) <= elapsed+5000]]]")`, `EvtNext`, `EvtRender` (XML). `win-fault.mjs`'s rule: the unnamed `<Data>` items, `data[10]` the exe path (case-insensitive equal), code `data[6]`, module `data[3]`, offset `data[7]`. The record's `SystemTime` is turned to a FILETIME (`SystemTimeToFileTime`) and must be at or after the process's creation time (`GetProcessTimes`), so an older run of the same path is no match. An exit code that is negative as a `Long` and no record yet is asked again, up to six times, with `Sleep(250)` (the record can lag the exit; bounded, not a spin). Not asked after a timeout (a killed exe has none).
- `--run-timeout` (default 120 s) now also ends the exe: `TerminateJobObject`, then a 5 s wait; `timedOut` true, `exitCode` null.
- `Pack.twin`: `SetExe`, `AddedTbRun`; `PackFolder` adds tbrun's `TbRun` module (the text of `scripts/lib/tb-probe.mjs`'s `TBRUN_MODULE`, flag `tbrun_InIDE`) to the packed copy's top-level `Sources` as `TbRun.twin` (a virtual entry sorted among the names; the folder on disk is never written) unless some `.twin` file has a line starting `Module TbRun` (after an optional Public/Private) or `Sources` already holds a `TbRun.twin`; the wrapper then also sets `TbRun.tbrun_InIDE = True` before it calls the probe, as `wrapProbe` does, so `TbRun.Out` prints to the DEBUG CONSOLE in the IDE run. **A packed `.twinproj` gets no TbRun module** (only a folder is repacked); it must carry its own.
- `RunCmd.twin`: after `Session.Compile`, with `--exe`, `Session.BuiltFile()` (new; `rBuilt`, the path in `Launch EXE '...'`/`SUCCESS`) is run. `Launcher.twin` usage updated.

**Decisions (tbrun ambiguous or tblaunch-specific)**
1. The IDE run (the `[RunAfterBuild]` procedure) happens first, as tbrun does; its output is printed, then `--- exe: exit N`, the fault line, one `--- exe: a box, closed: <title>: <text on one line>` per box, then the lines the exe wrote (tbrun's text format).
2. The exe runs after a run that gave 0, 3 or 5; **a 3 (no `[RunAfterBuild]` procedure started, or it printed nothing) is turned into 0 with `--exe`**, since the exe is what was asked for (cost: the no-procedure case waits `EXEC_START_MS`, 5 s). An exit 5 stays 5; 6 comes only when the run itself gave 0 (tbrun's order: its earlier `die`s win). Exit 1 (compile errors), 2 and 4 skip the exe.
3. Exit 2 for: no exe in the build's output, or the exe could not be started (desktop, job, `CreateProcessW`).
4. One timeout for both: `--run-timeout`. tbrun's `--timeout` is the compile wait here.
5. The exe's working folder is its own; stdin/stdout/stderr are not set (GUI exe), `CREATE_NO_WINDOW` is set (no console window for a console exe).
6. `--json`: `runs[0].exe = {file, started, exitCode (null on timeout), timedOut, dialogs: [{title, text}], fault: {code, module, offset} | null, lines}`; with `--exe` only. Text-mode failures go to stderr as `tblaunch: the exe exited with code N (0xHEX).` / `...was still running after --run-timeout (N s), and was ended.` / `...exited with code 0, and the event log records that it faulted.` / `...opened a box, which tblaunch closed: an unhandled error opens one.`
7. The plain error box of BETA 1005 has the project's title as its title (`LlvmUnhandledErrorCrash`) and the text `Run-time error '5'` + blank line + message; the LLVM one is `_TB_ERROR_HANDLER` / `unhandled error in Startup.Main`, exit code -1073741819, a fault record (code `c0000005`, module `unknown`, offset 0).

**Evidence and trap.** `phase3/5a-exe-check.mjs` (cases print, exit3, error, hang, msgbox, error-llvm on both archs): 12 of 12 as expected. `EvtNext` with a 100 ms timeout returned "timeout" before the first record and the loop took it for the end, so a fault was found in one run and missed in the next; the timeout is 3000 ms. With it the `error-llvm` cases need one to a few of the 250 ms retries (4.8-7.6 s a case), so the record does lag the exit. Text mode, `--llvm`, the error case: `built` / `--- exe: exit -1073741819 (0xC0000005)` / the box line / `before error`, exit 6.

**Open**
- A `.twinproj` argument gets no `TbRun` module; a project that calls `TbRun.Out` must be a folder or carry the module.
- The fault read waits at most 6 x 250 ms for a late record; whether WER ever lags more is not measured. A fault in a child process of the exe is not read (only the exe's own path matches).
- Not tried: `--llvm` with a licence that forbids it; an exe that spawns a child that outlives it (the job kills it at close; not tested).

## Step 4: build.mjs builds with tblaunch

`node build.mjs [launcher] [probe]` builds every variant (tblaunch win32 and win64, tbprobe's seven) with `tblaunch build`; the docs repo's tbbuild is used only with `--tbbuild` (never run here).

**Rules in force**
- Per variant: the packed `.twinproj` is built with `tblaunch build <packed project> --arch <arch> --out <staging> --no-register --json --ide <lane's copy>`; the kept file is the very file built.
- Lanes (`--jobs`, default 4, at most one per variant) are the phase 2 `makeLanes`: a private copy of the install and its own TEMP each, tblaunch started only through `runTblaunch`. No port is needed; `--port` and `claimPorts` are used only with `--tbbuild`. `LR_PREFIX` (default `lr-build`) names the copies, TEMP folders and desktops.
- The building tblaunch: `--tblaunch <exe>`, else `out/launcher/tblaunch.exe`, else `bootstrap/tblaunch.exe` (the committed pair, `bootstrap/MANIFEST.md`); none is exit 2. **Every built file is staged under the run's temp folder, flag-checked there, and copied to its folder only after all builds have ended**, so a tblaunch building itself is never overwritten while it runs. build.mjs never writes into `bootstrap/`.
- Exit codes: 0, 1 a build failed or flags differ, 2 refused. `.gitattributes` marks `*.exe` binary.

**Evidence (BETA 1005).** 9 variants built in 12.8 s wall on 4 lanes (3.5 to 4.2 s a build) against about 30 s for the 8 old builds with tbbuild. Sizes are equal across generations (`tblaunch.exe` 869,888 bytes, `tblaunch64.exe` 1,333,248), sha1s differ (embedded compiler memory). tbprobe built by tblaunch: 165 socket records in the file and on the stream, 0 missing, 0 extra; the census differs from the tbbuild one only in connection ids, ports and times.

**Open:** `--tbbuild` was never run (by rule); a build whose tblaunch crashes through build.mjs was not tried (see "build.mjs failure path and the LLVM scan" for the compile-failure and no-JSON paths).

## TracePrint probe (exe-mode sample check)

(BETA 1005; script `phase3/7a-traceprint.mjs`.) **Superseded by the `TbRun.Print` sink** (next section), which is what the exe-mode sample check uses. Kept: why `Debug.TracePrint` is not a way to get `Debug.Print`'s text out of an exe.

**Verdict: a plain rewrite of `Debug.Print` to `Debug.TracePrint` is not enough.** The settings are `"compiler.traceFlags": 32` (flag 32 = Debug.TracePrint output, 128 = buffered writing, 1 procedure entry and exit, 64 procedure arguments) and `"compiler.traceOutput"` with `${SESSIONID}` in the file name. The file is UTF-8 with a BOM, one file per process, each statement `HH:MM:SS.mmm`, two spaces, `├` (U+251C), a space, the text. `tblaunch run --exe` writes two files (the compiler run's and the exe's) with no distinguishing name.
- In the compiler run TracePrint equals `Debug.Print` except that **a trailing `;` or `,` does not join the next statement**.
- In an exe the runtime's own pieces (padding spaces of `,` zones, `Tab`, `Spc`, the spaces around a number, `Null`, a date's space, the `\r` of a `Tab(n)` going back) are written as 16-bit characters, each followed by a **NUL byte** (all four of win32, win64, each with `--llvm`). Removing every NUL repairs most, but **the `,` forms (`comma`, `longzone`, `tab`, `nums`) pad to the wrong column from the second zone on** (13 spaces then 14, 11 for 13, 10 for 12). Not explained.
- The file holds everything written before the end in every abnormal ending (box closed by tblaunch, `End`, `ExitProcess 3`, an `--llvm` fault); TracePrint does not disturb the debug-console capture; `Debug.Cls` in an exe is harmless and leaves no mark.

**Open (nothing is planned):** `Print #n` to a file as the formatter in an exe was not tried; why the zone padding is wrong; more than one thread (one file per thread by the settings page); a program with a real NUL in its output.

## IVBPrint probe (TbRun.Print)

(BETA 1005; script `phase3/7b-ivbprint.mjs`.) The sink class is now the text `SinkText` in `src/launcher/Sources/Pack.twin`; its source is not repeated here.

**Verdict: yes, it works.** `Debug.Print` rewritten to `TbRun.Print` (and `Debug.Cls` to `TbRun.Cls`), where `TbRun` is a predeclared class implementing `VB.IVBPrint`, gives all 24 layout sections character-for-character equal to `Debug.Print`'s text, in the compiler run and in the built exe, on win32, win64, win32 `--llvm` and win64 `--llvm`. The statement does the column arithmetic; `TbRun` only pads. No NUL bytes (the sink converts with `WideCharToMultiByte` itself). `Implements VB.IVBPrint` needs the VB package's private symbols: the project's Settings give the VB reference `"overrideSymbol": "*VB"` (the docs repo's `test/example-projects/vb-private/Settings`).

The padding rule is the whole of it: `Column` Let breaks the line first when the new column is less than the current one (a `Tab(n)` going back; matches what `Debug.Print` does), then pads with spaces up to the new column; `Column` Get returns the current column; text written adds its length to the column; a `vbCr`, `vbLf` or `vbCrLf` inside text ends the line and resets it. A line is held until it ends, so a trailing `;` or `,` joins the next statement. With `TBRUN_OUT` set (the exe under `run --exe`) a finished line is appended to that file as UTF-8 plus CRLF; unset (the compiler run) it goes to `Debug.Print`. A file is opened and closed for each line; the 58-line run is not slow.

A back-going `Tab` starts a line, as `Debug.Print` does; a statement writes `a` before it evaluates the next expression in `PRINT "a"; Noisy(); "b"`, in `Debug.Print` and `TbRun.Print` alike, so the order of side effects matches.

`TbRun.Cls` in an exe: `TbRun.Print "before"; : TbRun.Cls : TbRun.Print "after"` writes `<<CLS>>` then `after` (the pending `before` is dropped, as a clear drops it). The harness reads `<<CLS>>` as "forget the lines so far" if it wants `Debug.Cls`'s effect. In the compiler run `TbRun.Cls` writes the marker as a line too, it does not clear the console (the sample check for `Debug.Cls` there is the unchanged `Debug.Cls`).

**Restrictions and findings**
- **A wrapper trap, fixed in the exe-mode work:** `run --exe` set `TbRun.tbrun_InIDE = True` even when the project had its own `Class TbRun` (`TB5027 Unrecognized member 'tbrun_InIDE'`); `HasTbRunModule` now recognises `Class TbRun`.
- **A sample that itself declares `TbRun`** would collide with the sink; none found in the corpus. The rewrite is a token one, so the sink could take another name.
- Not tried: the sink inside a generic class, a UDT-using Property, a `With` block, a Form, a sample with `Option Explicit` removed, a thread other than the main one (the sink holds one line in module state, no lock). Only `Debug.Print` and `Debug.Cls` are rewritten; `Debug.Write` and `Debug.TracePrint` were not checked.


## Exe-mode sample check

State: `phase3/3-run-check.mjs --exe` builds each batch of the `check_run` samples as an exe and judges the exe's own output against each page. BETA 1005, win32 plain: 786 samples, 773 matched, 13 findings, none the harness's or tblaunch's (classes below; the 12 package ones are fixed by the package rewrite).

**Decisions**
1. **One TbRun, chosen by a flag: `run --exe --print-sink`.** With the flag `Pack.twin` adds, in place of tbrun's `TbRun` module, the predeclared class of the 7b probe as the virtual `Sources\TbRun.twin` (`SinkText`: `Implements VB.IVBPrint`, `WriteText`, `Column` with the padding rule, `Out`, `Cls` = the line `<<CLS>>`, `Public tbrun_InIDE`; a finished line goes to `Debug.Print` when `tbrun_InIDE` is set or `TBRUN_OUT` is empty, else UTF-8 + CRLF to the file). It also sets `"overrideSymbol": "*VB"` on the VB reference (the object whose `symbolId` is `"VB"`) in the **packed copy of Settings** (`ApplySinkSettings`; the folder is never written; nothing is done when that object already has an overrideSymbol). **Without the flag nothing changes**: the module `Out` as before, Settings untouched. Reason for a flag: `Implements VB.IVBPrint` needs the VB package's private symbols, which no ordinary project should get silently. `--print-sink` without `--exe` is refused (exit 2). Usage text updated.
2. **TB5027 clash gone:** `HasTbRunModule` now also recognises `Class TbRun`, so a project with its own `TbRun` class is no longer given the module and no longer gets `TbRun.tbrun_InIDE = True` from the wrapper. With the sink, a project needs no `TbRun` of its own.
3. **Harness (`--exe` mode of `3-run-check.mjs`, same batching, same judge, same bisect):** every sample module (hidden fences too) and the dispatcher text go through `rewritePrint`, a port of `scripts/lib/vb6.mjs`'s `rewriteLine` (strings with `""`, `'` comments, `Rem` at the start of a statement, `Foo.Debug.Print`, line numbers) with the target `TbRun.Print` / `TbRun.Cls`; the dispatcher is `dispatcherText` minus its `[RunAfterBuild]` line, called from a generated `tbxMain` `Sub Main`; a one-line `[RunAfterBuild]` Sub `tbxIde` (added to the dispatcher module) is the IDE run `run --exe` makes first. The exe's `exe.lines` are split by the same markers (`parseRun`); `<<CLS>>` inside a sample drops what the sample printed before it. tblaunch's exit is mapped to the plain mode's: 5 when the exe did not reach the `done` line (fault, box, timeout, ended early), else 0 (a fault or box after `done` is only a note), so the bisect-by-unit machinery applies unchanged; in `--exe` a compile error (exit 1) is also "bad" and bisected (the plain run compiles clean, so it would be the rewrite or the sink). A batch that declares its own `Sub Main` would be skipped (none is, in the current corpus).
4. 7b now uses the tblaunch-added sink by default (console Settings + `--print-sink`); `--own-sink` runs the old way.

**Findings (13), by class**
- *By design, 12 samples:* expected output includes lines that a **package prints with its own `Debug.Print`** (TBMANLIB_Aes cAes, TBMANLIB_Xml cXml/mXPath/mXml, tsJson index, tsPwGen index); the exe prints only the program's own lines. Fixed by the package rewrite below.
- *A twinBASIC difference, not reported:* TBMANLIB_Diagnostic List.md:76, error 5's text, see "The twinBASIC defects behind the LLVM baselines".

**Open**
- **`--exe --llvm` was started and stopped, no result** (superseded by "LLVM exe baseline and exclusion loop", which did it with a loop and baselines).
- `.twinproj` arguments get no sink (a folder is needed); inside a Form, a thread other than the main one, and the sink's per-line file open/close cost on a sample that prints very many lines are untested.

### Package rewrite and --no-bisect

(`phase3/3-run-check.mjs` only, BETA 1005.)

**1. Packages are rewritten too (`--exe` only).** In `stageBatch`, after an embedded package is copied from `TWINSERV_CACHE` into the staged `Packages/<folder>` (the cache itself is never written), `rewritePackage` runs over that copy: every `.twin` under its `Sources` (not under a nested `Packages`) that contains `Debug.Print` or `Debug.Cls` goes through `rewritePrint(text, "tbrun_PkgSink")`. For each package changed: `Sources/tbrun_PkgSink.twin` is added (the project sink's text under another name, without `tbrun_InIDE`; it prints with `Debug.Print` when `TBRUN_OUT` is empty), and the package's own `Settings` gets the `VB` reference with `"overrideSymbol": "*VB"` (added, cloned from `vb-private/Settings`, where the package lists none).
- Package and sample lines come out in the order printed (each sink appends to the file per finished line).
- **Open by design, a trailing `;` or `,`:** each sink holds its unfinished line and column itself. A package `Debug.Print "a";` that the sample finishes with `Debug.Print "b"` gives two lines, not `ab`. No sample does it.

**2. `--no-bisect`.** A batch that is bad (exit 4, 5, an exe that did not reach `done`, a compile error in `--exe`, any unexpected exit) is reported as a failed batch like a clean-failing one: `stats.batchFailures`, a note, and every sample of it a finding "its batch could not be run" with the batch's exit and message; no sub-batch is run, `isolation` stays empty. The JSON has `bisect: false` (`true` by default); the usage text names the option. Default behaviour unchanged.

**Evidence.** The 128 samples of the five package pages: all matched with the rewrite (the 12 package findings of the first run go). `--no-bisect` run on one page: 33 samples reported "its batch could not be run", `isolation` empty.

**Open:** a package that is a Form or runs on another thread; two packages in one project each with its own `tbrun_PkgSink` (the batches here embed one package).

## LLVM exe baseline and exclusion loop

(BETA 1005, win32; `phase3/3-run-check.mjs` and `phase3/15a-llvm-loop.mjs`.)

**Decisions**
1. **A baseline file per mode, mode key `<exe|plain>[+llvm]+<arch>`** (`exe+llvm+win32`, `exe+win32`, `plain+win32`). `--write-expect <file>` replaces only that mode's entry and keeps the others in the file; `--expect` reads only its own mode's entry (entries for other modes are ignored). Format (keys sorted, so a diff of two baselines means something):
   `{format:1, modes:{"<mode>": {buildFails: {"<template>: LLVM compilation error in '<Module.Proc>'": {samples:[id...]}}, samples: {"<id>": {kind:"dies", box?, exit?, fault?, timeout?, detail?} | {kind:"mismatch", findings:[text...]}}}}}`.
   - `dies` (exe): `box` is `<dialog title>: <text>` of the box the exe opened (`_TB_ERROR_HANDLER: unhandled error in Worker.Fail`), with `exit` and `fault` (the code); a timeout stores only `timeout: true` (its exit code is not stable). In plain mode a `detail` text takes the place.
   - `mismatch`: the finding messages, de-duplicated and sorted; no file or line (they move).
   - `buildFails`: a batch tblaunch could not build or run at all (no output), grouped by template and the LLVM error's module and procedure, not by sample.
2. **Judging (`--expect`):** each sample is *expected* (same entry as the baseline, compared as sorted JSON), *gone* (in the baseline, matches the page now), *new* (a failure the baseline does not list, or lists differently; the line shows both) or *left out* (`--skip-expected`) or *not run* (nothing examined it: it follows a dying sample in its batch). The summary line gives the counts. **Exit 0 only when nothing is new and nothing is not run** (stricter than "nothing new": a not-run sample hides a failure); gone is reported and does not fail. The `--out` JSON gets an `expect` object (`expected`, `gone`, `new` with entry and `was`, `matched`, `skipped`, `notRun`). With `--expect` the per-finding `FAIL` list is not printed (the `NEW` lines replace it); without it the output is as before.
3. **`--skip-expected`** (needs `--expect`) takes out of the run every sample whose baseline entry is `dies`, every sample of a `buildFails` group, and the **other samples of the same unit** (a `projname` group is one project; leaving one member out would break the rest), then the hidden fences and resource files of pages left with no sample. These are reported as left out, not as run. `--write-expect` together with `--expect` keeps the baseline's entry for a sample that was left out or not reached.
4. **The loop** (`phase3/15a-llvm-loop.mjs`): `--exe --llvm --no-bisect --run-timeout 40 --expect B --skip-expected --write-expect B` repeated, so each run writes what it exposed (dying samples, groups that do not build, mismatches) into B for the next; it stops when a run exposes no new dying sample or group, then makes the final run (`--expect B --skip-expected`, no write). A sample that matched in an earlier iteration and fails now with no baseline entry is a *suspect* (it may depend on a left-out sample, or be flaky); it is still written to B but listed in `phase3/15a-llvm-loop.suspects.json` and the log.

**The loop on BETA 1005 win32** (`--max 12`, then `--max 8`): 18 iterations, each exposing the first death in each batch, so the number of iterations is the largest number of dying samples in one batch. Final run: 53 expected, 0 gone, 0 new, 128 left out, 0 not run; 659 ran, 606 matched, 31 batches, exit 0. No suspect in any iteration: leaving samples out only meant a later sample in the same batch ran for the first time. Plain exe: 787 samples, 786 matched, 1 finding (`TBMANLIB_Diagnostic List.md#3`).

**The BETA 1005 baselines** (since replaced by later betas' files, see RESUME.md): mode `exe+llvm+win32`: **62 `dies`** (53 with a box: 46 `_TB_ERROR_HANDLER: unhandled error in ...`, 7 `_TB_ERROR_HANDLER_WITH_RESUME: ...`; 6 timeouts: TBMANLIB cJson#4, TBMANLIB_Aes cAes#4 #13 #15 #19 and cAesHelper#2; 3 neither), **53 `mismatch`**, **one `buildFails` group of 42 samples**: `contributed-tbRegExp: LLVM compilation error in 'StaticRegex.AppendStr'`. 128 samples are left out by `--skip-expected`: those 62 + 42 and 24 more that share a unit with a dying one.

**Open**
- A run **without** `--skip-expected` dies at the first of the dying samples and leaves the rest of the batch not run (and tbRegExp does not build). A dying sample that turns into a match shows as *gone* only if `--skip-expected` is left off. After a new beta, run once without `--skip-expected` and `--no-bisect` to find what is *gone*; this takes the longest (18 iterations of dying batches) and is not made automatic.
- The unit-mates left out with a dying sample are not in the baseline; they are never checked while their unit-mate dies.
- Timeouts use `--run-timeout 40`; with a slower machine or another value a baseline timeout can become a match (*gone*) or a box.
- `--write-expect` for plain (non-exe) mode is untested beyond the code path.

## The twinBASIC defects behind the LLVM baselines

(BETA 1005; re-checked unchanged on 1007, "BETA 1007: run checks (r10a)".) The run check's LLVM baselines keep these samples as twinBASIC's
defects, not the packages'. Each defect's own record is the docs repo's, named below; this section keeps only what the baselines and our probes rest on.

- **`GoSub` in an LLVM exe** crashes at the `GoSub` (c0000005, no box); the compiler run and the plain exe are right. Docs repo: filed,
  `bugs/filed/gosub-llvm-exe-crash`. Samples: `TBMANLIB/ToolsDic.md#3` and `#4`, `cCsv.md#5`; ToolsDic#3 has the lost-error defect behind it.
  Reproducers here: `phase3/16a-repro/` (`gosub-basic` is the minimal one: after a new beta, build it before the corpus).
- **`ByVal 0&` for a `ByRef Long` eighth parameter of a `Declare`, win64 LLVM**, crashes the call when the stack held junk. Docs repo: filed,
  `bugs/filed/llvm64-byval-to-byref-declare-crash`. Samples: tbFileSysTools File#1, FileSystemObject#1, FileSystemTools#2 and #20, which die with no
  box on win64 only, in `WideCharToMultiByte` under `TextCodec.Encode`. With that parameter declared `ByVal ... As LongPtr`, #2 and #20 match and File#1
  and FileSystemObject#1 show the lost-error box. **A probe's trap:** calling a `SetLastError` declared with eight `LongPtr` parameters fills the
  argument slots with junk on win64, and corrupts the stdcall stack on win32. Reproducers here: `phase3/22a-repro/`, `phase3/23a-repro/br`.
- **A `ByVal` argument for a `ByRef` parameter of a twinBASIC procedure** is an LLVM codegen error, and the procedure that makes the call does not
  run; VB6 refuses such a call. Filed as twinbasic/twinbasic#2513, no longer in the docs repo. `Bitmap.New` is the same defect in a constructor
  ("Bitmap.New: an LLVM call the build accepts and the compiler's run refuses (r25a)"). Reproducer here: `phase3/23a-repro/brq`.
- **`For ... Step x` under LLVM** takes its step from the address of a `ByRef Boolean` or `ByRef Integer` parameter after `x` (the address shifted
  right by 16 bits), in 32-bit and 64-bit exes and in the compiler run. Docs repo: `BUGS-TO-REPORT.md`, `llvm-for-step-constant`. Samples: TBMANLIB
  cToolsStr#1 and index#1 ("abcdefg" and "Ann" for "abc-def-g" and "A-n-n"), wrong on win64 only, since a second read of the step hides it on win32.
  Reproducers here: `phase3/24a-repro/stepx/`, `phase3/25a-repro/steps/` and `steps-ide/`. Unexplained, win32 LLVM only: `P_str(ByVal s As String,
  ByVal x As Long, ByRef flag As Boolean)` with `Step x` ends the exe in `ucrtbase.dll`.
- **Error 5's text in the compiler run** is "Automation error" for one `Collection.Add` in a generic class on an auto-instantiated local (`Dim a As
  New MyList(Of String)`), in the 32-bit compiler run only; the exe, the 64-bit compiler run and VB6 say "Invalid procedure call or argument", and the
  number is 5 everywhere. Not reported: RESUME.md lists it; the docs repo has the reproducer `bugs/list-error5-automation-text/` with no entry.
  Sample: TBMANLIB_Diagnostic `List.md#3`, an LLVM baseline entry. Reproducer here: `phase3/17a-repro/gen5/`.
- TBMANLIB cCsv#1 and #4 differ under LLVM (`0` for `3`, `1` for `x,y`, `[1]` for `[]`) and use no `GoSub`: unexplained.

## Exe check on win64

(BETA 1005; tblaunch.exe building and running the **win64 exe** through `--arch win64`; `15a-llvm-loop.mjs --out-prefix`.) A baseline's entry is keyed by mode (`exe+win64` against `exe+win32`), so a win32 baseline cannot be passed to `--expect` for win64. The LLVM win64 loop started from an empty baseline, not seeded from win32, so that a sample that dies on win32 and not on win64 shows up; each iteration took 130 to 350 s.

**Totals**
- **Plain exe, win64:** 789 samples, 788 matched, the one finding is win32's (`TBMANLIB_Diagnostic List.md#3`, error 5's text); 1 expected, 0 gone, 0 new, 0 not run.
- **LLVM exe, win64** (loop: 20 iterations, then the final run): 659 ran, 604 matched, 130 left out, 31 batches; 55 expected, 0 gone, 0 new, 0 not run. Mode `exe+llvm+win64`: 64 `dies` (51 with a `_TB_ERROR_HANDLER*` box, 6 timeouts, 7 c0000005 with no box), 55 mismatches, the same one `buildFails` group as win32 (tbRegExp, `StaticRegex.AppendStr`, 42 samples). Win32 for comparison: 62 dies (53 box, 6 timeouts, 3 no box), 53 mismatches.

**Differences from win32** (by sample; the other entries are equal, kind and text)
| sample | win32 | win64 | class (as narrowed in the sections below) |
|---|---|---|---|
| TBMANLIB cLogs#2 | box in `cLogs.MakeLogData`, fault c0000005 | same box, fault **c0000409** | the lost-error defect; only the fault code after the box differs |
| tbFileSysTools File#1, FileSystemObject#1, FileSystemTools#2, #20 | box (File#1, FSO#1) or match | dies, c0000005, **no box** | the win64 LLVM `ByVal` override of an eighth `ByRef` parameter ("The twinBASIC defects behind the LLVM baselines") |
| tsJson index#11 / #12 | #11 dies, #12 matches | #11 matches, #12 dies, box in `JsonParser.Power10` | a batch-composition effect of the lost-error defect, not an arch difference |
| TBMANLIB cToolsStr#1, index#1 | match | "abcdefg" / "Ann" for "abc-def-g" / "A-n-n" | the `For ... Step` defect ("The twinBASIC defects behind the LLVM baselines") |
The three GoSub samples are no-box c0000005 on both archs. The 6 timeouts are the same samples on both (cJson#4, cAes #4 #13 #15 #19, cAesHelper#2). The 42 tbRegExp samples do not build on either arch.

**Note.** Since `--skip-expected` leaves a dying sample out of later runs, a sample that dies on win32 and runs on win64 shows only because this baseline was built from empty.

## build.mjs failure path and the LLVM scan

**build.mjs's failure path.** `--src <dir>` builds a changed copy of the tree (`<target>/` and `shared/Sources`). A throw or a failure to make lanes ends as `build.mjs: stopped: ...`, exit 1, with the folders removed. A failed target prints its `{ERROR}` diagnostic rows (`runs[].rows`, 20 at most), else the JSON (1,500 characters) or `no JSON report: <stdout>`, plus closed dialogs and stderr. Checked: a compile failure (`tblaunch exit 1` plus the TB errors, `2 of 2 failed`, exit 1); a tblaunch that exits non-zero with no JSON; a file that is not an executable (`CreateProcess failed`); a built file that cannot be copied (`not written (EPERM)`). A faulting tblaunch was not tried (it takes the no-JSON path). `runTblaunch` removes its `<PFX>-run-*` folder in a `finally`.

**The scan.** `CacheServer.ScanBytes` wants the phrase `compileroptions` followed by `llvm` on a line that starts with `[` (`IsAttributeLine`: walks back to the line's start, at most 400 bytes, skips blanks). So a phrase in a comment only or in a string literal gives `not-needed`, a real `[CompilerOptions("+llvm")]` gives `started`, and tblaunch's own sources give `not-needed` (`phase3/21a-scan.mjs <exe> [--own] <tree>...`). Regression: compile-check 10 of 10; 90 `tsJson/` run samples, 90 matched.

## Win64-only LLVM differences

(BETA 1005.) Method: `3-run-check --only <page regex> --exe --llvm --arch <a> --no-bisect --run-timeout 40`, plain-exe and compiler-run controls on win64, package-free reproducers with `16a-run.mjs`. **Trap: two LLVM runs at once can kill each other's compiler** (a win64 run beside a win32 one ended `tblaunch run exited 4: the root connection closed (code 1006)... the compiler went away` for all 19 samples; alone it was fine): run LLVM runs one at a time.

The five items resolved as follows.
- **Item 4: cToolsStr#1 and TBMANLIB index#1 ("abcdefg"/"Ann" for "abc-def-g"/"A-n-n")** is the `For ... Step` defect ("The twinBASIC defects behind the LLVM baselines"). It is not a package defect.
- **Items 1 and 2: tbFileSysTools File#1, FileSystemObject#1, FileSystemTools#2 and #20 (no box on win64)** are the `ByVal` override of an eighth `ByRef` parameter of a `Declare` (the same section), in `WideCharToMultiByte`, not in `f.Delete`.

- **Item 3: tsJson index#11 and #12 (the swap) is not an arch difference but a batch-composition effect of the lost-error defect.** With the dying #10 left out, win32 and win64 give the same result (#11 matches, #12 "dies" with the box `unhandled error in JsonParser.Power10`); plain win64 exe: 12 of 12 match. The baselines' swap came from which samples the exclusion loop had already left out. Class: the known lost-error defect (an error not passed to the caller's handler), attribution to a sample off by one at most. Not explained: #12 alone still shows the Power10 box although its statements do not call `Json.Parse`.
- **Item 5: TBMANLIB cLogs#2** is the known lost-error defect; only the fault code differs (win64 `c0000409`, win32 `c0000005`, both after the box). Package-free `phase3/20a-repro/lostbox/` shows its box and `c0000005` on both archs, plain win64 right; why cLogs#2 gets `c0000409` there is not narrowed.

**Controls.** Plain exe on win64 is right for all five items. The compiler run with LLVM on win64 matches the exe result for the lost-error cases (ACCESS_VIOLATION at 0 kills the compiler), is right for cToolsStr#1 (item 4 is an exe-only miscompile like the GoSub one), and dies at FileSystemTools#11 while the exe dies earlier at #1 or #2.

## generic-body-error false clean (r8a)

**Conclusion (a): tblaunch's completion rule fired too early.** The compiler publishes `GenMax.twin` a second time, with the TB5092 error, after every source has already published once. This is what the traces show, on BETA 1007.

**Counts** (`generic-body-error`, tblaunch `compile --json`, BAD = exit 0 with no rows; `phase3/r8a-loop-*.log`, one per row):

| build | arch | lanes | BAD |
|---|---|---|---|
| frozen 1007 build (`out/launcher`) | win32 | 4 | 9 of 40 |
| | win32 | 1 | 4 of 20 |
| | win64 | 4 | 17 of 40 |
| | win64 | 1 | 13 of 20 |
| with the settle (SETTLE_MS 500) | win32 | 4 / 1 | 0 of 40 / 0 of 20 |
| | win64 | 4 / 1 | 0 of 40 / 0 of 20 |
| docs repo `tbbuild --json` (one at a time) | win32 / win64 | - | 0 of 15 / 0 of 15 |

Every false clean is exit 0, counts `[0,0,0,0]`, no message. The load (60 to 84% at 4 lanes) did not make it appear, a single lane has it too.

**What the traces show** (`phase3/r8a-traces/`). The language socket carries three `publishDiagnostics` frames after the compile starts: Startup.twin (empty), GenMax.twin (empty), then GenMax.twin again (the two TB5092 rows). tblaunch's rule ("every source has published since the latest compilationStarted") is met by the second frame. A BAD run read only the first two frames; a GOOD run read the third in the same `recv`. No message follows the third frame, so there is no "last" message to wait for. With the settle the third publish arrives 73 to 196 ms after the second (40 runs).

**The fix** (now in `Session.twin`): after the compile is done, `WebSocket.Run(SETTLE_MS)` runs again until a window of `SETTLE_MS` (500) ms passes with no publish (at most `SETTLE_MAX_ROUNDS`, 20). Cost: 0.5 s on every compile. A window is a heuristic: a file published more than 500 ms after the last would still be missed; 196 ms is the longest gap seen. Later compile-end work is in "A deterministic end of compile (r13a)" and "The settle by the compiler's idleness (contract 25, 2026-12-09)". Not a compiler defect.

## BETA 1007: the 1005 defects re-checked (r9a)

(BETA 1007, tblaunch `out/launcher/tblaunch.exe` sha1 `80726f69`; logs `phase3/r9a-*`.)

**Result: every defect re-checked still reproduces on 1007, unchanged; none is fixed.** Only addresses moved: the fault offsets inside the exes' own modules, and the address-derived step values of the compiler run. `bug_repro verify` on the five docs-repo reproducers: all reproduce (`gosub-llvm-exe-crash`, `llvm64-byval-to-byref-declare-crash`, `llvm-byval-to-byref-sub-codegen`, `list-error5-automation-text`, `llvm-for-step-constant`, each under `bugs/` in the docs repo). The launcher's own reproducers (16a `gosub-basic`, 17a `gen5`, 20a `insertspan`, 22a `wctmb`, 24a `stepx`, 25a `steps` and `steps-ide`, 23a `br` and `brq`) gave the same results as on 1005, with the same module and error code in every fault.

Facts that came out of it:
- **`list-error5`:** on 1007 the "Automation error" text appears in the **32-bit compiler run only**; the 64-bit compiler run gives "Invalid procedure call or argument" (1005's win64 was not tried).
- **Compiler-run step values on win32** (`[5,314]` for `[5,308]`, `1000,691,382,73`) are address-dependent, as 25a's law predicts (the step is the address >> 16).
- **`wctmb` `p8` win64** faults at `ntdll.dll+527c3` on 1007 and 1005 alike, so the notes' "fault at 0" was only how it was first reported.
- **The SubCodegen defect** faults in `ntdll.dll+1adbd` in its own probe and in USER32 in `brq`: two programs, one defect (the same `[LLVM] codegen error` text).
- `bug_repro run llvm-for-step-constant win64` with no `--exe` is TB5114 "too many [RunAfterBuild]": the harness refuses that mode for it; not a result. `bug_repro` refuses a 1005 IDE.

## BETA 1007: run checks (r10a)

(BETA 1007, `out/launcher/tblaunch.exe` sha1 `80726f69`; logs and JSON `phase3/r10a-*`.)

**The corpus grew from 787/789 to 1073 `check_run` samples**: 286 are new against 1005's win32 run, the whole **GdiPlus** section (about 283 samples, 46 batches) plus three others. A GdiPlus sample "new on 1007" was never run on 1005: it is not a regression.

| # | run | samples | ran | matched | expected | gone | new | not run |
|---|---|---|---|---|---|---|---|---|
| 1 | plain exe win32 (`r10a-exe32`) | 1073 | 1073 | 1072 | 0 | 1 | 1 | 0 |
| 2 | plain exe win64 (`r10a-exe64`) | 1073 | 1073 | 1071 | 0 | 1 | 2 | 0 |
| 3 | LLVM exe win32 (`r10a-llvm32`) | 1073 | 700 | 635 | 53 | 0 | 12 | 245 |
| 4 | LLVM exe win64 (`r10a-llvm64`) | 1073 | 699 | 633 | 55 | 0 | 11 | 244 |
| 5 | plain compiler run win32, no expect (`r10a-compile32`) | 1073 | 1073 | 1073 | | | 0 | 0 |

Expected in runs 1 and 2 is 0 because the 1005 baseline's only entry (TBMANLIB_Diagnostic List.md#3) is the gone one. In runs 3 and 4 the 128 / 130 samples left out by `--skip-expected` are the same count as on 1005 (128 win32, 130 win64): **every 1005 LLVM defect still shows, with the same entry (53 + 55 expected, 0 gone)**, including the tbRegExp build failure and the GoSub deaths. Runs 3 and 4 exit 1 only because of the new GdiPlus findings and the 245 / 244 samples they hide.

**Gone (1005 defect no longer shows)**
- `TBMANLIB_Diagnostic/List.md#3` (plain exe, win32 and win64): **gone because the page changed, not twinBASIC** (main session): the docs commit `e8830bf2` (the List.md#3 entry) made the sample print `Err.Number` only, which the exe and the compiler run agree on. The defect itself (the 32-bit compiler run's text) still reproduces on 1007 (r9a). Confirmed by a second run of that page alone: win32 `r10a-rep-gone` (5 samples, 5 matched), win64 `r10a-rep-exe64` (reported gone again). Not gone under LLVM: its entry there is among the 53 / 55 expected.

**New (a sample that fails on 1007; all are in samples 1005 never ran, except the tsJson line)**
All repeated in a second run of the same page(s) (`r10a-rep-llvm32` for the LLVM ones, `r10a-rep-exe64` for the win64 plain ones); not narrowed.
- Plain exe, win32 and win64: `GdiPlus/Metafile.md#2` prints `FF000000`, the page says `FFFF0000`. The compiler run (run 5) matches the page, so it is exe-only.
- Plain exe, win64 only: `GdiPlus/LinearGradientBrush.md#5` prints `0 5 -0`, the page says `0 5 0` (a negative zero; matches on win32).
- LLVM exe, win32 and win64, same eleven each: seven GdiPlus samples die with c0000005 and no box (`ArrowCap.md#2`, `Bitmap.md#12`, `GdiPlusBase.md#5`, `Helpers.md#11`, `Image.md#2`, `Metafile.md#2`, `VBGraphics.md#1`; the first death in each batch, each hiding the rest of its batch: 245 / 244 samples not run), and four mismatches: `Types/GpRect.md#3` prints `2,3,10,20` (page `2,2,10,20`), `Types/GpRectF.md#3` `2,3,4,5` (page `2,2,4,4`), `Types/GpSize.md#1` `3,4` (page `2,4`), `Types/GpSizeF.md#3` `3,4` (page `2,4`). These four match under the plain exe, so they are LLVM-only. The GdiPlus LLVM samples have no exclusion loop yet (`15a-llvm-loop.mjs` would need a baseline for them); only the first death per batch is known.
- LLVM exe, **win32 only**: `tsJson/index.md#12` dies with box `_TB_ERROR_HANDLER: unhandled error in JsonParser.Power10`, c0000005. This is the 1005 win64 pattern (see "Exe check on win64": #11 and #12 swap places): on win32 #11 is the baseline's dying sample and is left out, so #12 is the one that runs second and dies; on win64 it is the other way round and nothing is new. Repeated in `r10a-rep-llvm32`. It is the same defect hit by whichever runs second, not a 1007 change.

**Not done.** No 1007 expect file written (`--write-expect phase3/<name>-1007.expect.json` is the way: the plain-exe baselines would gain Metafile#2 and LinearGradientBrush#5 and lose List#3). No exclusion loop for the 245 / 244 hidden GdiPlus LLVM samples; no narrowing of any new finding, and no check whether Metafile#2 and the GdiPlus c0000005 deaths are the package's or the compiler's. Run 5 matched all 1073, so no page disagrees with the compiler's own debug run.

## The broker in tblaunch (r11a)

tblaunch carries its own copy of the tbbroker private-desktop broker (docs repo commit `2c25f3b4`, `WIP.Broker.md`; the running installed `tbbroker.exe` was never stopped, replaced or sent `stop`). Why: every `CreateDesktop` leaves about two handles in `dwm.exe` for good, and a user who only uses tblaunch from the command line must not need a second executable. Not committed; built into a scratch folder only (`out/launcher/` is untouched).

**Files copied** (`src/launcher/Sources/Broker/`). Each starts with a comment line naming `tbbroker, docs repo 2c25f3b4, scripts/broker/src/Sources/<file>` and what was changed. The classes are renamed with a `Broker` prefix (`BrokerConn`, `BrokerLease`, `BrokerPool`, `BrokerRequest`, `BrokerServer`, `BrokerText`, `BrokerWaiter`, `BrokerByteList`, `BrokerMain`), because `ExeRun` has a Public `Text`. `BrokerServer.VERSION` is `"1.0 tblaunch"` (protocol stays 1). `BrokerMain` differs more: `Sub Main` is `Dispatch(args())`, output goes through `StdIo.Out`/`ErrOut`, and `Start` runs the server as `<copy> broker --serve ...` from `CopyForServing`'s copy of this exe. A later change to tbbroker is carried over file by file.

**The verb** (`Launcher.twin`, `Case "broker"`, usage text): `tblaunch broker [start|status|stop] [--pipe N] [--prefix T] [--max n] [--ports a-b|none] [--log F|none]` and `tblaunch broker --serve [options]`, tbbroker's options, defaults (pipe `\\.\pipe\tbbroker-<USERNAME>`, `tbpool-`, 32, 48000-48199, `%LOCALAPPDATA%\tbbroker\tbbroker.log`) and exit codes (0, 1, 2, 3 `--serve` only, 4). `start` copies tblaunch.exe to `%LOCALAPPDATA%\tbbroker\tblaunch-broker-<size>-<last write time in hex>.exe` (a temp name, then a rename; an existing copy of the same file is reused), and starts `broker --serve` from it with `DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_BREAKAWAY_FROM_JOB`, retried without the breakaway flag on access denied (tbbroker's own logic, which needs no job query; CacheServer's `ProbeJob` was not reused), working folder `%LOCALAPPDATA%\tbbroker`. A running broker therefore never locks `out/launcher/tblaunch.exe`. Old copies are never deleted (a running one cannot be).

**The client** (`BrokerClient.twin`): `TakeLease(tag, slot, desktop, lease, why)` (always `wait: true`), `HoldLease`, `ReleaseLease`. One connection per process, byte-mode pipe, lines of JSON matched by `id`, replies parsed with `BrokerRequest`, `hello` checked for `protocol` 1. The pipe is the default, or `TBLAUNCH_BROKER_PIPE` (tb-broker.mjs reads no variable for a pipe, so this is new; a bare name gets `\\.\pipe\` put in front). If the pipe does not answer, it runs `<this exe> broker start` (with `--pipe <the override>` when one is set, plus the text of `TBLAUNCH_BROKER_OPTIONS`, another new variable, for a private broker's `--prefix`, `--max`, `--log`), waits for it (20 s), connects again. Replies are polled with `PeekNamedPipe` (10 s; a waiting lease 10 min), so a broker that stops answering cannot hang a run; the connection is then dropped for the rest of the process. `TB_BROKER=off`, an unreachable or refusing broker, a failed `OpenDesktop`: the old behaviour (a `CreateDesktopW` of `tblaunch-exe-<pid>-<n>`) with a line in the JSON `notes`: `no broker desktop (<why>); the exe ran on a desktop of its own` (`Session.AddNote` is new and public, for it).

**ExeRun**: the one `CreateDesktop` in tblaunch and tbprobe (`src/`; tbprobe has none). A run takes a lease tagged `tblaunch run --exe <exe name without .exe>`, opens its desktop with `OpenDesktopW` (that handle is the only thing it closes, with `CloseDesktop`; the box closer enumerates through it), starts the exe on it by name, holds the exe's pid while it is still suspended, and releases the lease at the end (and on every early failure). With `--trace`: `exe: broker lease <id>, slot <n>, desktop <name>`, or `exe: own desktop <name>`. To make the trace able to hold that line, `RunCmd` writes the trace file after the exe has run, not before.

**Checks** (`phase3/r11a-tests.mjs a|b|d`, logs `phase3/r11a-*.log`): a run against the user's broker holds a lease `tblaunch run --exe <name>` with the exe's pid and releases it; a self-started broker on a private pipe starts from the copy, answers `1.0 tblaunch`, and `broker status`/`stop` exit 0 then 4; the docs repo's `test/broker.test.mjs` and `tb-broker.mjs` pass 14 of 14 against `tblaunch.exe broker`. **DWM handles** (`dwm.exe`): 2117 at start, still 2117 after 20 broker runs, 2131 (+14) after 5 runs with `TB_BROKER=off`.

**Choices.** The tag uses the exe's name. The lease always waits. The verb's default pipe is tbbroker's (no env variable), so `broker start` and a bare `broker status` talk to the user's broker; only the client reads `TBLAUNCH_BROKER_PIPE`. `broker start` shares `tbbroker.log` with tbbroker by default. `Session.RunBuild`, `CompileCmd` and `spawn` start no desktop of their own, so only `run --exe` leases. Not tested: `broker start` inside a job that refuses breakaway (the fallback path), and a broker lost mid-run.

**Phase 2 harness.** `runTblaunch`/`startTblaunch` already pass `tag:` (a lease from the user's broker), which is right. For a run that must not use the user's broker, set `TBLAUNCH_BROKER_PIPE` and `TBLAUNCH_BROKER_OPTIONS` in `env`. `makeCopy` returns the exe inside `<tmp>/<name>/twinBASIC_IDE_BETA_<n>/`: a caller must remove `<tmp>/<name>`, not the exe's folder (`r11a-tests.mjs` does).

## Broker cleanups, install and regression (r12a)

(BETA 1007; logs `phase3/r12a-*`, `phase2/*-r12a*`.)

**Code (two changes, `src/launcher/Sources/`).**
1. `Broker/BrokerMain.twin`: `Start`, after `CopyForServing` has chosen or made its copy, calls `RemoveOldCopies(keep)`: it `DeleteFileW`s every `%LOCALAPPDATA%\tbbroker\tblaunch-broker-*.exe` but the kept one; a copy a broker is running makes `DeleteFileW` fail, and it is left without a word. Nothing else in the folder is touched. It runs only when a broker is really started. A race is possible in theory (a second tblaunch of another build starting at the same moment could delete a copy the first has made but not yet started); not tested.
2. `ExeRun.twin`: when the client falls back to a desktop of its own, besides the JSON note it writes `tblaunch: no broker (<why>); the exe runs on a desktop of its own` through `StdIo.ErrOut`. Not for `TB_BROKER=off` (the user asked for it; the note stays).

**Checks.** Broker tests on both `tblaunch.exe` and `tblaunch64.exe` passed (lease on the user's broker; self-start; old copies removed while a running copy stays; the fallback line printed exactly once). The phase-2 regression with the installed build was unchanged from B2 (compile-check 10 of 10, ws-check 377 of 377, spawn-matrix 74 clean, kill-check 3 of 3, handshake-check 55 of 55, flake-loop 100 clean, codec PASS, damaged pairs 14 of 14). Compile corpus: 274 pairs, 270 same, 3 explained, 1 unexplained; the 6 pairs fewer than B2's 280 are three `bugs/filed/` reproducers the docs repo retired (`forecolor-invalid-value-stored`, `udt-watch-codegen-error`, `webview2-headers-clone-restarts`). B2's 280 needs `--bug-archs win32,win64`. The unexplained is the intermittent `generic-body-error` false clean (see r8a); two of three runs of the pair alone were clean, and the broker takes no lease in compile mode. Exe checks (46 broker-leased batches each): the same findings as r10a (NEW Metafile#2, LinearGradientBrush#5 on win64; GONE List#3), counts one higher because the corpus gained a sample. **DWM handles** did not rise over the exe runs (2153 after the whole regression against 2170 at its start), in line with r11a. Timing was slower than B2 only with the machine's load (corpus launch to diagnostics median 548 ms against 445; spawn-matrix median 198.5 ms against 137.5, CPU 53% against 41%).

**Not done.** No expect file written; no LLVM; the build-mode corpus was not rerun; no test for `RemoveOldCopies`'s race.

## A deterministic end of compile (r13a)

(BETA 1007; traces `phase3/r13a-traces/`, loops `phase3/r13a-loop.mjs`.)

**No barrier exists; the owner chose tbbuild's mechanism (via the coordinator).** `ide/main.js` has no compile-finished message: `event_compilationStarted` only stores `latestCompileId`, and `event_textDocument_publishDiagnostics` adds count differences to the Problems list. tbbuild's `waitForCompile` (`scripts/lib/tb-ide.mjs`) has none either: the wire's last source published, the page's counts agreeing, then `EARLY_QUIET_MS` = 300 ms of nothing new. The root socket after the third frame carries only push 250 (the licence answer, 0.3 to 1 s later). A scratch build that sent seven language requests (`foldingRange`, `getDecorations`, `getSemanticTokens`, `hover`, `definition`, `signatureHelp`, `custom/setObjectListVisibleRange`, guessed parameters, on a file the compiler had not been told is open) at "done" made the compiler crash with a NATIVE EXCEPTION in all 8 runs (win32, exit 4); which request was not isolated, and no barrier candidate was tested.

**Units: the late publish is about 0.1 ms after "done", not 73 to 196 ms.** The trace clock is in milliseconds; r8a's "73 to 196 ms" is 73 to 196 microseconds. The race is the third frame not yet being in the socket when the second is handled.

**The fix** (`Session.twin`): after "done", `RunStages` keeps reading until `SETTLE_MS` has passed since the compile was done or since the latest publish after it, whichever is later (`WebSocket.Run(SETTLE_MS - quiet)` per round, at most `SETTLE_MAX_ROUNDS` = 20). The window was 300 ms (tbbuild's `EARLY_QUIET_MS`), then **150 ms** (installed, r14a). The trace has `settle late N publish(es) after done, the last X ms after`. Build and run go through `RunStages` too, so one change covers compile, build and run.

**Build had the same race.** Unfixed build, `generic-body-error` (right answer exit 1, TB5092), BAD = exit 0: compile win32 6 of 40 (4 lanes) / 5 of 20 (1 lane), win64 11 of 40 / 10 of 20; build (`--no-register --out`) 2 of 20 win32, 1 of 20 win64 at 4 lanes: an exe built from a project with a TB5092 error, `[LINKER] SUCCESS`. `run` showed no false clean in 80 runs (same code path, covered, not proved immune).

**With the fix:** 0 false cleans in 120 compile runs and 80 build runs at 300 ms (r13a), then **0 in 240 runs at 150 ms** (r14a: compile, build and run, `tblaunch.exe` only, `--arch` for win64). The delay from "done" to the last publish: median 0.09 to 0.2 ms; **largest 1.504 ms** (build win64, 300 ms build) and **0.478 ms** (150 ms build), so the 150 ms window is about 300-fold the largest delay seen. Build's delays are about five times compile's, reason not looked for. Cost: +318 ms (win32) and +289 ms (win64) of median 1-lane compile at 300 ms; the 150 ms cost sits inside the noise of two single runs. The data would allow a window of 5 to 10 ms.

**Regression with the 150 ms build** (BETA 1007): compile-check 10 of 10, flake-loop 100 clean, compile corpus 274 pairs (271 same, 3 explained, 0 unexplained), build-mode corpus 274 pairs (261 same, 13 explained, 0 unexplained, registry guard 40 checks, 0 differences), exe checks the same as r12a. The 13 explained build pairs are B2's: Sample 0, 1a, 1b, VBCCR win32, constantfoldable-declare-crash, runbeforestartupobject-generic-crash, interface-extends-itself, fastcall-delegate-stdcall win64, static-ctor-args win64. The VBCCR win32 pair is explained by tbbuild's extra `[PACKAGE CHECK] VBCCR18 ... is available` line (the `EXPLAINED_BUILD` entry covers it); the build-mode oracle cache `phase2/cmp-corpus-oracle-1007-build-r14a.json` holds the VBCCR entries the old cache lacked (`--skip-oracle` refuses a pair with no cache entry). **DWM handles** did not rise.

**Not done.** `tblaunch64.exe` was not looped for false cleans. No LLVM.

## BETA 1010 re-check, B1

BETA 1010, installed gen3 build (`tblaunch.exe` sha1 `6806eee2`), against a fresh 1010 tbbuild oracle (`phase2/cmp-corpus-oracle-1010.json`; results `phase2/cmp-corpus-results-1010*.json`): **274 pairs, 271 same, 3 explained, 0 unexplained** (samples 64/64, bugs 201 + 3 of 204, crash 6/6). The 3 explained are the known ones: `filed/interface-extends-itself` win32 and win64 (tbbuild exit 0, tblaunch exit 3 at the 60 s timeout) and `filed/static-ctor-args` win64 (tbbuild exit 0, tblaunch the one TB5074 row). The oracle's 274 answers are usable (exit 4 for `generic-array-type-argument-crash`, exit 2 for the five damaged or unreadable files, refused before any IDE starts). 264 pairs carried the expected "not checked against" note; B2 added 1010 to the list. Timing pass (32 samples win32, 28% load): launch to diagnostics median 532 ms, wall 1,169 ms, tbbuild wall 9,454 ms (1007: 445 / 817 ms at 27% load; the gate's added DLL read is 5 to 13 ms; not chased).

## BETA 1010 re-check, B2 and build-mode corpus

BETA 1010; `CHECKED_BETAS` became `"995,997,1005,1007,1010"` (`CompilerVersion.twin`, `phase2/lib.mjs`); `tblaunch.exe` sha1 `2cdf6fb0`, `tblaunch64.exe` `3b1aedfa`. The 1010 floor in `Install.twin`/`DllVersion.twin` stayed.

**Phase 2 checks on 1010** (`phase2/*-1010-rebuilt.log`): compile-check 10 of 10, ws-check 529 of 529 (Sample 6 `compilerVersion 0.15.1010`, `notes []`), spawn-matrix all passed (handshake 148 / 150 ms), kill-check passed, handshake-check 55 of 55, flake-loop 100 clean, codec PASS, folder-check 612 of 612 (registry guard unchanged), damaged pairs 14 of 14. **A stale expectation was corrected, not a tblaunch change:** since the 1010 floor, `Install.twin` passes over any install older than BETA 1010, so a Desktop search with only dummy installs finds none: exit 2, `no twinBASIC install: give --ide, set TB_IDE, or unpack one on the Desktop` (the check had expected the old exit 1 "no such compiler stub").

**Compile corpus** (`--skip-oracle` against `cmp-corpus-oracle-1010.json`): 274 pairs, 271 same, 3 explained, 0 unexplained, the same three as B1, no "not checked against" note anywhere. Launch to diagnostics median 518 ms (18% load).

**Build-mode corpus** (`phase3/corpus-build-1010.{json,log}`, cache `phase2/cmp-corpus-oracle-1010-build.json`, 4 lanes a side, 2,236 s): as run 274 pairs, 262 same, 10 explained, 2 unexplained; **both unexplained were tbbuild-side load flakes, gone on a rerun alone** (`phase3/corpus-build-1010-rerun.*`, 4 of 4 same): `lset-long-codegen-error` win32 (tbbuild logged a registry-tidy warning, "Illegal operation attempted on a registry key that has been marked for deletion", so the message compared differently) and `form-event-error-continues` win64 (tbbuild: `cannot click #buildIcon: its centre is covered by #appOverlay`). Judged total 274 pairs, 264 same, 10 explained, 0 unexplained; no `EXPLAINED_BUILD` entry added. Registry guard: 80 checks, 0 differences. The 10 explained: Sample 0 win32 (size units), Sample 1a win32 and win64, Sample 1b win64, constantfoldable-declare-crash win32 and win64, interface-extends-itself win32 and win64, err-info-live-view win64 (one 512-byte unit), static-ctor-args win64. Timing (17 samples, 19% load): tblaunch build wall median 2,092 ms, tbbuild 10,587 ms.

**Not done.** No LLVM, no run checks, no second full build-mode run.


## BETA 1010: run checks (r17a)

(BETA 1010, `tblaunch.exe` sha1 `2cdf6fb0`; logs and JSON `phase3/r17a-*`.)

The corpus is **1,074 `check_run` samples** in 46 batches, run one at a time.

**Every total is r10a's, with the one extra sample.** Plain compiler run win32: 1074 of 1074 matched. Plain exe win32: 1073 matched, 1 gone, 1 new; win64: 1072 matched, 1 gone, 2 new. LLVM exe win32: 701 ran, 636 matched, 53 expected, 12 new, 128 left out by `--skip-expected`, 245 not run; win64: 700 ran, 634 matched, 55 expected, 11 new, 130 left out, 244 not run. **Nothing is new against r10a and nothing is gone that r10a did not already report.** The tbRegExp build failure and the GoSub deaths are unchanged on 1010. The findings were not narrowed. Run 5 matched all 1,074: no page disagrees with the compiler's debug run.

**1010 expect files** (new files; the existing ones hold 1005's entries and `--write-expect` would replace them): `phase3/exe-win32-1010.expect.json` (`GdiPlus/Metafile.md#2`) and `phase3/exe-win64-1010.expect.json` (`GdiPlus/LinearGradientBrush.md#5`, `Metafile.md#2`), each verified with `--expect` (0 gone, 0 new). The expect file is keyed by mode (`exe+win32`), not by beta. **No 1010 LLVM files:** a written LLVM baseline needs the exclusion loop (`phase3/15a-llvm-loop.mjs --baseline <file> --prefix <p> --out-prefix <o> [--arch win64] --max N --run-timeout 40`), since a plain `--write-expect` run stops at the first death of each batch. It starts from the existing baseline, runs one iteration (130 to 350 s) per dying sample of the largest batch (12 to 20 on 1005; the GdiPlus batches may add more), and ends with an `--expect --skip-expected` run: an hour or more per arch. Not run.

## BETA 1010: the launcher's reproducers re-checked (r18a)

(BETA 1010, `tblaunch.exe` of r16a; logs `phase3/r18a-*`; the r9a Part 2 lists run with `phase3/r18a-run.mjs`. tblaunch refuses a compiler before 1010, so the controls used `scripts/tbrun.mjs --ide <1007>`.)

**Result: every reproducer of r9a Part 2 still reproduces on 1010, with the same fault, module and offset or the same wrong values; nothing is fixed.** The one difference is the address-dependent step values of `steps-ide` on win32 (now `G_5_500 [5,111,217,323,429]`, step 106). The `steps` `addr` array step on win64 is 84 (`addr` 54C260 >> 16): the law holds, only the address moved.

**Transient: "The LLVM cache process has terminated abruptly" (not a 1010 change).** In the first pass five win32 LLVM runs ended in the compiler before any exe (`[LLVM] The LLVM cache process has terminated abruptly.  Restarting the compiler...`, exit 4, root connection closed). Rerun alone, four gave the 1007 result. `pstr1` failed in three runs and then ran right; built through `tbrun`, 1007 and 1010 are identical (the compiler run prints `P_str: n=12`, the exe dies at `ucrtbase.dll+0x5ffd0`). The cause is the compiler's LLVM cache process failing while another run's LLVM builds ran on the machine (see r22a: servers died with the jobs of the runs that started them); no result was taken from the failed runs.

## An LLVM cache lease library (r19a)

`phase2/llvm-cache.mjs` (later `tools/llvm-cache/`, whose README is the contract): `acquireLlvmCache({ install, threads = 4, allowForeign = false, log })` resolves `{ pipe, serverPid, started, release() }`; a tool that builds with LLVM acquires, builds, releases, and the library starts the server when no pipe answers. The first probes (`phase2/llvm-cache-probe.mjs q1|q2|q3|q4`, logs `phase2/llvm-cache-q1..q4.log`) ran on BETA 997's install, pipe v5, `--threads=1 --keepalive=0`.

**Design.** The pipe name is read from the install's `bin\twinBASIC_win64.dll` (else `_win32.dll`) as UTF-16. Fast path: the pipe exists, no listed cache server serving that pipe runs from another install (else `FOREIGN_SERVER`, unless `allowForeign`), register. Slow path: take a start lock, look again, else start `twinBASIC_win64.exe --threads=<n> --keepalive=0 --cache=1` (detached, hidden), wait up to 15 s for the pipe, register, free the lock. A registration that finds the pipe gone is retried (four attempts). A server of another install is foreign only when its image's own install names the same pipe.

**Answers (997, v5; rechecked on v6 in r20a).**
1. **The server counts the registered process, not the connection.** Connection closed after 2 s with the registered pid alive: the server was still there at 45 s. Pid of a child that ended 3.5 s after registering, connection kept open: the server ended 15.1 s after the pid ended. A server that never had a client was still there at 25 s. So `release()` cannot be "close the handle": each lease registers the pid of a holder process of its own (an idle node child that exits at EOF on its stdin, which the kernel delivers when the leasing process dies), and `release()` ends the holder.
2. **Jobs.** In a job with KILL_ON_JOB_CLOSE and no breakaway (as `launchOnDesktop`'s), a server started by Node's detached `spawn` is ended when the job closes (libuv sets no CREATE_BREAKAWAY_FROM_JOB), while one started by `Invoke-CimMethod Win32_Process Create` (outside the job) survives. The library's start works from a tool not in a no-breakaway job; for one that is, the route is the WMI start (not built in the library; built in tblaunch, r21a).
3. **Two concurrent acquires** started exactly one server; the server ended 15.2 s after the second release (the 15 s runs from the last release). A holder killed by pid: the server ended 15.1 s later.
4. **Foreign.** A running 997 server and an install copy with the same pipe name but another image path: `FOREIGN_SERVER`, nothing registered; `allowForeign` registered with the same server.

## BETA 1010: LLVM exe baselines (r18b), stopped

Stopped by the main session. Three attempts of `15a-llvm-loop.mjs` (records in `phase3/r18b-attempt1/` to `attempt3/`, none a baseline) settled with 599 and 448 samples left out against 128 on 1007 (1007's baseline still fits 1010 exactly), so they were polluted: whole package groups were lost in one run to `tblaunch run exited 4: the root connection closed (code 1006) during the build: the compiler went away`, or to "[LLVM] The LLVM cache process has terminated abruptly" (r18a's runs at the same time hit it five times). Every LLVM build started or found a cache server that belonged to the job of whichever run started it. r22a showed that under leases the bursts do not occur.

## The LLVM cache lease on v6, and wired in (r20a)

(BETA 1010, pipe v6, `--keepalive=0`. Library: `tools/llvm-cache/` (README is the contract); checks `phase2/llvm-cache-v6.mjs a|b|d|e|f`, logs `phase2/llvm-cache-v6-*.log`.)

- **The start lock** is `\\.\pipe\tbtools.llvm-cache.start-lock.v<n>` (`startLockName(pipe)`), held as the first instance of a named-pipe server. tblaunch's `CacheServer.twin` took it over in r21a.
- **Answers on v6.** The server counts the registered process, not the connection (connection closed with the process alive: still there at 25 s; process ended with the connection open: server ended 15.06 s later; release of a lease 15.17 s; the compiler of one real `tblaunch build --llvm` registers, and its process ending counts, 15.11 s after the build). With a lease held tblaunch reports `cacheServer.state` `found` (pid null) and a build with `--no-cache-server` (state `off`) starts no server of its own. Without a lease and no server, `Ensure` reports `started`, `inJob` true, `breakaway` false, and that server ends with tblaunch's job. The lock was free at once when its holder was killed by pid. A 1007 compiler (`tbrun --llvm --exe`) and a 1010 compiler (`tblaunch run --exe --llvm`) at once shared one server. A server started by the library in the Node parent outlived the `launchOnDesktop` job of every tblaunch run. **Open:** `--threads` 1 against 4 (two parallel builds of the tiny `phase3/r20a-tree`: 2.4 s either way; too small to say anything).
- **Wired in** (`phase3/r20a-lease.mjs`, `takeCacheLease`; an exit handler releases on any end; a failed acquire is a note on stderr and the tool goes on; `--no-cache-lease` turns it off): `phase3/3-run-check.mjs` holds a lease for the whole run when `--llvm`; `phase3/15a-llvm-loop.mjs` one lease across all its runs; `phase3/r18a-run.mjs` with `--llvm`. `phase2/cmp-corpus.mjs` still has its own server start/wait/kill code; replacing it is an `acquireLlvmCache` before its first build, a `release()` after its last, and deleting that code.
- **Smoke test.** Two `3-run-check.mjs --exe --llvm --no-bisect` runs at once shared one server throughout, which ended about 15 s after both finished; no "terminated abruptly" or "the compiler went away".

## tblaunch on the shared cache lock, with a start that escapes a job (r21a)

(BETA 1010, pipe v6. The contract is `tools/llvm-cache/README.md`; `CacheServer.twin`'s header points at it.)

**`src/launcher/Sources/CacheServer.twin`.**
- **The start lock** is the library's: `\\.\pipe\tbtools.llvm-cache.start-lock.v<n>`, held by `CreateNamedPipeW` (`PIPE_ACCESS_INBOUND | FILE_FLAG_FIRST_PIPE_INSTANCE`, byte mode, reject remote clients, **255 instances**: with a limit of one a Node creator would get `ERROR_PIPE_BUSY`, which libuv does not report as `EADDRINUSE`) for the whole of re-check, start, wait for the pipe and the anchor. A refusal of `ERROR_ACCESS_DENIED` or `ERROR_PIPE_BUSY` retries every 100 ms, up to `LOCK_MS` = 60 s, and ends early when the registration pipe appears; any other error, or the timeout, goes on without the lock. A second creator of the lock pipe against Node's holder gets **error 5 (`ERROR_ACCESS_DENIED`)**; Node's `listen` against tblaunch's holder gets `EADDRINUSE`.
- **The route.** `cacheServer.route`: `breakaway` (in a job that allows it, `CREATE_BREAKAWAY_FROM_JOB`), `plain` (not in a job, or a silent-breakaway one), `wmi` (in a job that allows none: late-bound `GetObject("winmgmts:{impersonationLevel=impersonate}!\\.\root\cimv2:Win32_Process").Create(cmd, Null, Null, pid)`, return 0, `pid` the server's), `wmi-failed` (the old start then runs in the job, `why` says what failed). `cacheServer.lock` (`held`, `failed (error n)`, `timeout after 60 s`, `not needed, a server answered ...`) is in the JSON.

**Checks** (`phase2/llvm-cache-r21a.mjs a|b|c|e`, logs `phase3/r21a-*.log`; both exes, 0 failed): (a) no server, `build --llvm` inside the `launchOnDesktop` job: `route` `wmi`, `state` `started`, the server outlived tblaunch's job and ended 15.2 s after tblaunch ended. (b) A tblaunch build and `acquireLlvmCache` started together: exactly one server in all 25 rounds; the race is only in a window around 2,000 ms. (e) Lock interop with Node as above. **Not testable from the harness:** (c) outside a job: `launchOnDesktop(job: false)` makes no job of its own, but the harness's ancestor job allows no breakaway, so tblaunch still reports `inJob` true and the route is `wmi`. The `breakaway` and `plain` routes were not exercised on this build; their code is the old code. The library has no WMI route.

## BETA 1010: LLVM exe baselines on leases (r22a), stopped

(BETA 1010; stopped during the win32 loop; records in `phase3/r22a-stopped/`, none a baseline.)

- **The leases worked**: one v6 server throughout (the loop found one running and joined it), and in 58 runs no
  "terminated abruptly", no "the compiler went away", no suspect. So r18b's bursts came from servers dying with other
  runs' jobs.
- **GdiPlus never converges under LLVM exe**: the first run found the known seven box-less crashes; every later run
  found two more GdiPlus crashes (25 runs, then a continued loop `r22a-llvm32c-*` to run 33), at moving positions in
  their batch (18, 4, 29), in samples that do almost nothing (`Enumerations/GpSmoothingMode.md#1`, `HatchBrush.md#1`
  and `#2`). Memory or stack corruption surfacing after its cause; the mismatched stdcall that the compiler's own LLVM
  run refuses in `Bitmap.New`, and the LLVM build links silently, would explain it. At the stop: 758 ran, 695 matched,
  74 not run, 62 expected, the baseline holding about 120 GdiPlus ids.
- **Decided with the docs session and the owner** (its brief, `.claude/tooling-review-scratch/llvm-cache/BRIEF-exclusions-for-tblaunch.md`
  in the docs repo): GdiPlus is excluded under `llvm` at `compiler-run` and `exe-run` with `"*"` ("no sample of the
  package can be checked at that stage"), its canary the whole package in its batches. The list is
  `test/example-exclusions.json` in the docs repo, which tblaunch's tools read and never write.
- **Decision**: the loops run again with GdiPlus left out of the LLVM exe runs (r24a).

## BETA 1010: LLVM exe baselines without GdiPlus (r24a)

(BETA 1010; logs `phase3/r24a-llvm32-*`, `r24a-llvm64-*`; `phase3/r24a-strip-gdiplus.mjs` copies a baseline less its GdiPlus entries, `phase3/r24a-compare.mjs` summarises and diffs two baselines.)

- **Left out**: `--only '^(?!Reference/Contributed/GdiPlus/)'` (matched against `fence.rel`). 1074 run samples in 46 batches without it, 791 in 39 with it (283 left out); no GdiPlus sample lies outside `Reference/Contributed/GdiPlus/`.
- **Baselines written**: `phase3/llvm-exe-win32-1010.expect.json` (the r22a stop's baseline less 120 GdiPlus entries) and `phase3/llvm-exe-win64-1010.expect.json` (1007's, which had no GdiPlus entry). One iteration each exposed nothing new. Final runs: win32 662 ran, 609 matched, 129 left out, 53 expected, 0 gone, 0 new, 0 not run, exit 0; win64 661 ran, 606 matched, 130 left out, 55 expected, 0 gone, 0 new, 0 not run, exit 0. No "terminated abruptly", no "the compiler went away", no exit 4. The lease was held throughout, one server (not started by the tool).
- **1010 against 1007** (dies: boxed / box-less / timeouts): win32 1010 63 dies (54 / 3 / 6), 53 mismatches, one build-failure group (tbRegExp `StaticRegex.AppendStr`, 42); 1007 62 dies (53 / 3 / 6). The only difference: **1010 has `tsJson/index.md#12` (dies)**; 1007's win32 had #11 only (the #11 / #12 swap). win64 1010 = 1007 exactly: 64 dies (51 / 7 / 6), 55 mismatches, the same group.

## Bitmap.New: an LLVM call the build accepts and the compiler's run refuses (r25a)

(BETA 1010; GdiPlus 0.9.45.0. Reproducers `phase3/25a-repro/bn-min/`, `bn-exe/`, `bn-ide/`, README `phase3/25a-repro/README-r25a.md`; runner `phase3/r25a-run.sh <log> <tree> <arch> <llvm|plain|idellvm|ideplain> <token>` over `phase3/r25a-run.mjs`; logs `phase3/r25a-*.log`. The folder `25a-repro/` also holds the `steps` trees of "For Step constant: follow-up (25a)".)

- **It is the filed defect, twinbasic/twinbasic#2513** (no longer in the docs repo), not a new one: `Bitmap.New(width, height, format)` (and the `GpSizeF` overload) calls the private `NewImpl2(width, height, 0, format, ByVal 0)`, whose `scan0 As Byte` is ByRef. A numeric literal passed `ByVal` for a scalar `ByRef` parameter of a twinBASIC Sub is a codegen error ("Call parameter type does not match function signature!", the call `x86_stdcallcc void @"#0"(i8 0)`; the `i8` is the Byte). #2513 was narrowed with a `Long` in a module Sub; this adds a **constructor** (`Img.New`) and a `Byte`.
- **Trigger, narrowed** (`bn-exe`/`bn-ide`, win32 and win64): `ByVal <numeric literal>` for a `ByRef` Byte (`i8 0`), Integer (`i16`), Long (`i32`), Double (`double 0.0`) or Object (`ByVal Nothing`: `i32`/`i64`). Not an error: a variable, an `Optional ByRef` left out, a `ByVal` parameter, `ByVal vbNullPtr` for a `ByRef` UDT. On win32 `ByVal vbNullPtr` for a `ByRef Byte` is a codegen error too; on win64 it is a compile error, TB5001 (cannot coerce `LongLong` to `Byte`). Without LLVM every case runs and prints 7 (`bn-exe` plain, win32 and win64). No Declare is involved: the GdiPlus API `Declare`s are not the cause.
- **(1) the compiler's own run** (`run --llvm`, `bn-ide`): the build part prints the errors, `[LINKER] SUCCESS`, then after `[BUILD] Executing` the errors again, and the run ends (tblaunch exit 5) without printing anything, not even the first line of `Main`. Win32 and win64.
- **(2) the build accepts it**: `tblaunch build --llvm` exits 0 and writes the exe; `build` prints only the compile summary, but the build's own console carries the codegen error lines before `[LINKER] SUCCESS` (`run --json` holds them). A lane that reads the console for `[LLVM] codegen error` sees it in an exe run too.
- **(3) the exe goes wrong**: `bn-min` (a class with `Sub New(w)` calling `Impl w, ByVal 0`): the LLVM exe prints `=== start` and faults 0xC0000005 on entering `New`, win32 and win64; a second constructor that passes a variable runs (`Tag = 5`), so only a procedure that contains the call is broken. Without LLVM `Tag = 5`. In `bn-exe` the broken module Functions return garbage (65535) and the class constructor faults at once. The win32 `ByVal vbNullPtr` to `ByRef Byte` case ran `Main` again from its top 27,767 times before 0xC0000005, so a broken procedure can send control anywhere. That fits GdiPlus's later, moving crashes (r22a): every `New Bitmap(w, h[, format])` is broken code, and what follows depends on what the stack held.
- **Side finding, no LLVM, not in BUGS-TO-REPORT.md**: `TakeD ByVal 0#` for a `ByRef Double` parameter in a plain 32-bit build ends the exe with 0xC0000005 at once (`bn-exe` token `dbl`, BETA 1010); win64 not tried; `ByVal 0&` for a Long, `ByVal 0` for an Integer and a Byte are fine. Not narrowed further (RESUME.md names it).
- **The GdiPlus package would be fixed for the LLVM case** by passing a Byte variable (or making `scan0` `ByVal`/`As Any`); the other `ByVal vbNullPtr` sites (`GdiPlusUser.New`, `Metafile`, `Region`, `Graphics`) were not run.
- **The constructor case is not reported** (RESUME.md lists it as a comment for #2513). Reproducer `phase3/25a-repro/bn-min/`.
- **Docs session:** GdiPlus is excluded under `llvm` at `compiler-run` and `exe-run` with `"*"`; this is the reason.

## The docs exclusion list in the run check, and run --exe after a failed compiler run (r26a)

(BETA 1010; installed since.)

- **`run --exe` after a failed compiler run**: `tbrun --exe` dies with 2 before running the exe in that case. tblaunch now runs it: `RunCmd.twin` runs the exe when the code is 2 and `Session.ExeWrittenDespiteFailure()` (the build wrote its file, and `RunFinish` found failure lines in the console). The exit stays 2; `--json` has `run.compilerRun {failed, message}` (a failure line after `[BUILD] Executing`, or the compiler's `[LLVM] codegen error` line) and `run.buildLogFailure` (a failure line before it, in a build that linked), and the `exe` object as usual. `RunFinish` reads every failure line when `rBuilt` is set. Compile errors, a build that wrote no exe, and a compiler crash (4): no exe. A compiler crash (4) with a built exe still skips the exe.
- **Where the LLVM refusal lines sit** (BETA 1010 win32, `llvmLinePositions` in `3-run-check`'s result JSON): in an **exe** batch they are **before `[LINKER] SUCCESS`** (tbRegExp `LLVM compilation error in 'StaticRegex.AppendStr'` 10 times, GdiPlus `[LLVM] codegen error occurred when compiling 'Bitmap.New'...` 3 and 4 times). In a **plain** `run --llvm` batch the build log is `[BUILD] Starting`, `[LINKER] SUCCESS`, `Launch EXE`, `[BUILD] Executing` and the lines come **only after Executing**. The position depends on the mode; a rule on "before `[LINKER] SUCCESS`" fails both at `build` in exe mode and leaves the plain run as `compiler-run`.
- **`3-run-check.mjs`** reads the exclusions with `git show staging:test/example-exclusions.json` (later the harness file, r27a; exit 2 on a read, parse or shape error, or a package with no template) and uses the docs repo's own `applyExclusions` / `exclusionProblems` / `canaryVerdict`. Excluded samples are left out of the batches (a `projname` group whole); the canaries run after the batches (no halving, no retry), each classified `build` / `compiler-run` / `exe-run` (`canaryStageOf`), and print `FINDING  <pkg>: canary passed ...` / `canary failed at ..., before ...` (exit 1). **In an exe batch the compiler run's failure is a note, never a finding, and does not hide the exe's result.** Flags `--no-exclusions`, `--no-canaries`. Excluded samples keep their baseline entry on `--write-expect` (state `excluded`). `15a-llvm-loop.mjs` counts `excluded` apart from `left out` and takes the canaries in the final run only.
- **Results.** tbRegExp under LLVM exe, win32 and win64: 25 of 42 samples match their pages, 17 die with `c0000005` (the same 17 ids on both arches: `MatchCollection/Item#2`, `PatternSyntax#1,#3`, `RegExp/Global#1`, `IsValid#1`, `LastError#1`, `LastErrorNumber#1`, `Pattern#1`, `Replace#1,#2`, `SearchStepLimit#1,#2`, `RegExp/index#1`, `SubMatches/Item#2`, `index#1,#2,#3`). Full LLVM exe runs: win32 53 expected, 0 gone, 0 new, 283 excluded, 687 ran / 634 matched; win64 55 expected, 0 gone, 0 new, 283 excluded, 686 ran / 631 matched; canary `GdiPlus: canary failed at exe-run as expected, 283 samples not run` (about a minute per final run). Baselines: `llvm-exe-win32-1010.expect.json` 116 -> 133 samples, win64 119 -> 136; the tbRegExp build-failure group (42) was replaced by the 17 `dies` entries. `--bisect` mode was not exercised with the new exit mapping.

## Build rule, harness file, per-phase timeouts, contract version 2 (r27a)

(BETA 1010; installed. The spec was `CONTRACT.md` sections 2, 2.2, 2.3, 2.6, 3.1, 5 and the *Version 2* entry.)

**Code.** `Sources/Harness.twin` holds the contract version, the one option table for compile/build/run/`--version`, the file reader and the effective timeouts. The build limit is one clock from `doBuild` sent (`bT0`, `BuildLeftMs`: the push-236 wait, the push settle and a run's Executing wait are `min(their cap, what is left)`). `FinishBuild` collects every LLVM refusal line (`RefusalLines`, with or without `[LLVM] `, any position) into `message` with exit 5, and `RunFinish` no longer turns that 5 into 2; `RunCmd` runs no exe after a refusal. The `load` clock still starts at the root connect. Precedence: option > variable > file > default (`TB_COMPILE_TIMEOUT=4` with `--timeout 9` gives 9; the file's 1.5 loses to the variable). A refusal's message repeats a line once per occurrence (tbRegExp: ten identical lines); the contract says "the lines".

**Callers.** `phase3/3-run-check.mjs` takes `--compiler-run-quiet`, `--compiler-run-timeout`, `--compile-timeout`, `--build-timeout`, and the exclusions from `git show staging:test/harness.json` or `--harness-file <path>` (version must be 1); an exit 5 whose `message` holds a refusal line is stage `build` in `canaryStageOf`. The new default build limit is 15 s, not 120: `corpus-build-mode.mjs` and `folder-check.mjs` pass their old build timeout; `phase2/llvm-cache-r21a.mjs`, `llvm-cache-v6.mjs`, `phase3/1c-a-*.mjs` and `build-check.mjs` still pass `--timeout` for builds that now get 15 s. `phase2/harness-defaults-check.mjs` compares `--version --json` timeouts with a harness file (9 timeouts, equal).

**Regression round** (logs `phase2/*-r27a.log`, `phase3/r27a-*`): compile-check 10 of 10, ws-check 529 of 529, handshake-check 55 of 55, flake-loop 100 clean, folder-check 612 of 612, damaged pairs 14 of 14. Compile corpus 274 pairs, 270 same, 3 explained, 1 different: `bugs/latebound-constant-raise-exception|win32`, exit 3 "no finished compile within 60000 ms" at the first run (tbbuild 0), same alone (exit 0, 4 s): one of the known intermittent never-publishes, not explained. LLVM exe with the draft harness.json's exclusions (GdiPlus 283 and tbRegExp 42 now `build: "*"`, so 325 excluded): win32 53 expected, 0 gone, 0 new; win64 55 expected, 0 gone, 0 new; canaries `GdiPlus: canary failed at build as expected` and `tbRegExp: ... 42 samples not built`. The 17 tbRegExp `dies` entries stay in `llvm-exe-win{32,64}-1010.expect.json`, unused while the exclusion holds; delete them when the owner accepts the exclusion as final.

**Build-mode corpus not judged.** The first two attempts stopped before building (a cache server that is not the run's own was running; tblaunch's LLVM-capable builds start one outside their job, and it ends about 9 minutes after its last client). In the third, the harness ended its own server by pid, the next tblaunch build started a `--keepalive=0` server outside the job (the cache lease of r19a to r21a, unknown to `corpus-build-mode.mjs`, whose last run was r16a), and the harness stopped (`harness failure: ... could not be started again`). It needs to tolerate (or use) a server tblaunch starts, or run tblaunch with `--no-cache-server` for the guarded pairs.

## Native parity steps 0 and 1, contract version 4 (r29a)

(BETA 1010; installed; logs `phase2/*-r29a.log`, `phase3/r29a-*`.)

**Code.** Step 0: new `Sources/Opts.twin` (`Opts.Parse(args, Verb, ByRef LaunchOptions)` with a table of which verb takes which option; `CompileCmd`/`BuildCmd`/`RunCmd` call it and keep what followed their loops: `Harness.Resolve`, `--max-output`, `--cache-threads`, the install). Every refusal text is verbatim. Step 1: `--compiler-options <s>` (compile, build, run), `--llvm` = `--compiler-options +llvm`, both together exit 2 `--llvm and --compiler-options cannot be given together` (tbrun's real wording, from `refuseTogether`; the plan's "are exclusive" was a paraphrase); `--project-id <guid|auto>` (build, run; GUID with or without braces in any case is sent braced in capitals; `auto` = `CoCreateGuid`; else exit 2). `Session`: `SetBuild(DoBuild, OutDir, NoRegister)`, new `SetCompilerOptions(Options, OptionName)` (`oLlvm` = `Opts.HasLlvmWord`: `+llvm` as a word, any case) and `SetProjectId`; `SendMassage` sets both option keys and `project.id` in the answer to push 243. Licence refusal: `LlvmRefusal(Asked)`; build and run refuse when the option string names LLVM (text names `--llvm` or `--compiler-options`; the `--llvm` text is version 3's); **run also refuses** when the project asks (`CacheServer.ScanProject(..., ForRefusal)` now also computes `ProjectAsksLlvm`: `+llvm` as a word in the settings text or in a `[CompilerOptions(...)]` attribute line; `llvm` without `+llvm` does not count; read even with `--no-cache-server`); `compile` is not refused (nothing is built; it takes `--compiler-options` and has no `--llvm`). `Harness.CONTRACT_VERSION` 4; `Launcher.Usage` documents the options. `CONTRACT.md`: 2.1, 2.2, 2.3, 3.1, 6.2, 6.4 (one clause), new 6.5, 7.5 rows removed, Version 4 entry, newest is 4. The main session changed `CacheServer.StartViaWmi` (`Win32_ProcessStartup.ShowWindow = SW_SHOWMINNOACTIVE`) and said it edits CONTRACT 6.4 itself; it is in this build.

**The probe (plan item 3): push 243 reaches the compile of a `[RunAfterBuild]` run; the `loadProjectFromMemory` override is not needed.** `phase3/np1-probe` (a tree; `Debug.Assert Bump()` and a print of the evaluation count). Before any step-1 code, with the v3 exe: `run` plain prints `assert-evaluations=1`, `run --llvm` (options through push 243 only) prints `assert-evaluations=0`; tbrun on the same tree: plain 1, `--llvm` 0, `--compiler-options +optimize` 1. Recorded in CONTRACT 6.5. (Not tested here: test-mode `--tests`, step 4.)

**Checks.** `phase2/np0-cli-table.mjs` (836 cases: 3 verbs x 17 valued options x 9 spellings, 11 flags x 4, structure and order cases, TB_* variables, `--version`; oracle = the contract-3 exe, cached in `phase2/np0-cli-oracle.json`; usage text compared by its first words): the step-0 build had 770 equal, 0 differ (66 cases naming a new option not compared). `phase3/np1-options-check.mjs` Part A: options reach the compiler (both keys, `project.id`), exclusive refusal for build and run, Community refusals (`--llvm` or `+llvm` in any case, `+llvm +optimize`), `compile` not refused, `+llvm_x` not LLVM, run refused for a project whose settings or attribute name `+llvm`, build not, project-id cases. A Community licence never builds (`[BUILD] licence restriction - unable to compile autonomously with this licence.`), so "not refused" is checked as "doBuild was sent and the failure is not our refusal". Regression on the installed build: handshake-check 55 of 55, ws-check 379 of 379, folder-check 606 of 606, compile corpus 268 pairs (265 same, 3 explained; the 6 fewer are the three docs reproducers removed, #2517, #2521 and #2523, on both archs), build-check 6 of 6, 4c-cache-race 5 of 5. **`2a-llvm-check.mjs` cannot pass any more, baseline included**: two of its eight pairs name docs reproducers that were removed, and every pair ends `PROBLEM a cache server was still running after tblaunch --llvm ended` (the r21a cache lease outlives tblaunch by design); `phase2/json-same.mjs --llvm` replaces it.

**The LLVM exe check failed at first: see r30a for the cause** (the exe's output size, not contract 4). Left for later: `--compiler-options ""` (an empty value) is refused like every empty option; the compile verb checks no licence.

## r29a's LLVM regression, and the rest of steps 0 and 1 (r30a)

(BETA 1010; logs `phase3/r30a-*`.)

**The cause: it is not the contract-4 build.** It is a latent fault of `ExeRun.ReadOutput` that the exe's output size sets off, and the contract-3 exe has it too.
- *The contract-3 exe gives the same failures.* Full LLVM exe win32 run with it (`phase3/r30a-3run-llvm-exe-win32-v3.*`): 110 expected, 1 gone, 43 new, and 36 lines `tblaunch: internal error in Main: Unspecified error (error -2147467259)` (the contract-4 build: 110/1/43, then 113/1/26). The new/gone lists without `TBMANLIB_Aes` are identical across builds: 9 non-Aes `dies` (IErrorInfo#5,#6,#7,#9; TBMANLIB_Diagnostic/DiagnosticEngine#6,#8; tsPwGen/PwGenRandom#2,#4; Core/Graphics-Methods#5) and 1 gone (tsJson/index#11) are baseline drift in the exes and the compiler.
- *Where it fails.* In `--only TBMANLIB_Aes --exe --llvm` the exe runs 180 s (the exe-run timeout), is ended, and 5 s later tblaunch ends with the internal error. The only code between is `ExeRun.ReadOutput` (the whole `TBRUN_OUT` file read by `Container.ReadAll`, `Codec.Utf8ToString`, `Split`, a second array, then `JsonField` quoting every line). A sample in the 17-sample projname group (`cAes.md#4` to `#25`; one unit, so the bisect cannot split it) prints without end: the file grew about 0.45 MB/s to **75.9 MB**. 76 MB of UTF-8 becomes 152 MB of text, a line array of about 1.3 million BSTRs, a second array, and a JSON string of the lot, in a 32-bit process with a fragmented heap. `MAX_FILE` is 1 GB, so a file over 1 GB is skipped quietly and one of 100 to 900 MB fails; the size depends on how fast the exe printed in 180 s, which is why the same exe gave 0 and 36 internal errors on two runs. (The process's private bytes at the failure were not measured.)
- *The options are the same.* The answer to push 243 (`phase3/r30a-options-trace.mjs`) is identical in the contract-3 and contract-4 exes: `compiler.debugOptions` = `compiler.buildOptions` = `"+llvm"`, `project.id` unchanged, `project.buildPath` = the `--out` path, `project.dllRegisterAfterBuild` false.

**The fix** (`ExeRun.twin`, `CONTRACT.md` 2.3 and Version 4): `ReadOutput` reads at most 16 MB of the exe's output: the first 8 MB cut after their last line feed and the last 8 MB cut after their first one, a note says how much of the middle was dropped (233,018 lines kept from 16 MB of 70 MB); a file of 16 MB or less is read whole (a normal sample prints under 1 MB). No contract version change (additive: `exe.lines` holds the kept lines, `notes` the sentence).

**Figures after the fix** (installed exe): LLVM exe win32, full: 114 expected, 1 gone, 25 new, 0 internal errors. The 25 new are the 9 drift entries plus **16 `TBMANLIB_Aes/cAes.md#5..#25` "dies: timeout"**: the 17-sample group timing out as one unit (the baseline expects only #4, #13, #15, #19 and cAesHelper#2 to die; the docs' Aes pages now put 17 samples in one projname group). `TBMANLIB_Aes` alone: 0 internal errors, both batches exit 6 (the exe ended at its timeout). Win64: 55 expected, 0 gone, 0 new. Plain compiler run win32 1076 of 1076 matched; win64 1075, the finding being `GdiPlus/LinearGradientBrush.md#5` (`0 5 -0`, the known win64 negative zero; the contract-3 exe prints the same). Plain exe: win32 1 expected, win64 2 expected, 0 gone, 0 new. `np0-cli-table`: 766 equal, 4 differ (the `--version` cases, `"contractVersion":4` for the oracle's 3), 66 naming a new option, both widths. `np1-options-check` (win32) 48 of 48 after three fixes of the check itself: the compiler reads its option string **case-sensitively** (`"+LLVM"` runs the default compiler, 1 evaluation, as with tbrun), while the licence refusal tests `+llvm` case-insensitively as tbrun's `usesLlvm` does; Part A's concurrent case needs the removed reproducer (`--repro <twinproj>`, from `git show f982c2f7^:bugs/filed/concurrent-builds-shared-temp/concurrent-builds-shared-temp.twinproj`).

**Left.** (1) The owner decides on a new LLVM win32 expect file (`3-run-check --llvm --exe --arch win32 --write-expect phase3/llvm-exe-win32-1010.expect.json`; 25 new and 1 gone as above; never edited here). (2) The compile verb checks no licence and `--compiler-options ""` is refused like every empty option. With `--expect` the expected failures are left out by default and `--no-bisect` is the switch for a question that is per tblaunch run (the bisecting full run took 28 minutes, about 70% of it bisecting).

## Package cases, and a file's rows across compiles (contract 19)

(2026-11-14, branch `pkg-case`, BETA 1042.) `run --tests` reads tbrun's package case,
`' CASE <Name>: [win32 | win64] package TBnnnn <file>:<line>` (`Tests.MatchPackageCase`, a port of
`PACKAGE_CASE_RE`; `Tests.UnderPackage`, of `underPackage`). The architecture is kept and not used: tbrun judges a
pinned case on either architecture, and `package_tests.mjs` picks the architecture by `--only`.

- **The finder alone was not enough.** With it, Generics' compile project gave 10 cases and failed the six package ones
  with `got none`: tblaunch's rows had no WinDevLib row at all. The trace showed why: WinDevLib (nested,
  `/<Project>/Packages/Generics/Packages/WinDevLibImpl/Packages/WinDevLib/Sources/`) publishes its three files once,
  around compile 0 (one publish before its `compilationStarted`, two after), and compile 1 publishes only the project's
  and Generics' own files. `CompileDone.NoteStarted` emptied the publishes at the second start, so those rows were
  gone. The page keeps them: in `ide/main.js` `event_textDocument_publishDiagnostics` stores a publish on the file's
  tree node (`cachedDiagnostics`) and `event_compilationStarted` clears nothing. So a later start now only marks every
  file not fresh (`cdPubFresh`); the done rule waits for every source to be fresh, and the rows and counts are every
  file's latest publish. `sourcesPublished` counts the fresh files, as before.
- **Line numbers** are compared as text, without leading zeros (`DigitsText`), on both sides: tbrun compares
  `Number(...)`, which is the same for whole numbers up to 2^53, and prints the number, so `006` prints `6`.
- Checks: `tools/tests-drift-check.mjs` has 30 package-form lines (`PackageCases.twin`) and compares `inPackage` and
  `arch`; `phase3/np4-fixture-package` embeds `Packages/Np4BadPackage`, which reports TB5079 at line 6 on both
  architectures and at line 9 on win64 alone (`#If Win64`), and np4's fixture section runs it whole, by `--only`, as text,
  and against the exact lines on each architecture; its refusals section has a malformed package case.
- **Closed by contract 20 (below): WinReg win64's compile project, row order.** WinReg embeds WinDevLib twice (`/Packages/WinDevLib/` and
  `/Packages/WinReg/Packages/WinDevLib/`), so two files share each base name (`wdAPIComCtl.twin` and two others). tblaunch
  now has tbrun's 16 rows (18.0 had none: every row of the project came with compile 0), but the two copies of a name
  come in the other order, in 3 of 3 runs of tblaunch and 2 of 2 of tbrun: tbrun the nested copy first, tblaunch the
  top-level one. The tie rule is the page's (`addSubNode` on the panel's root goes on `while (name > existing)`, so an
  equal name goes in before the existing one), and tblaunch's session gets the nested copy's publish first, so in the
  IDE the top-level copy's must come first, or the page drops it (a publish for a file not yet in its tree is dropped,
  `if (o)`) and receives it again later. Not found: the IDE's own order of those publishes (the docs repo's wire,
  `c.wire`, would show it). WinReg win32 agrees.
- The build: tBLaunch.json's includes and the scripts' `../../scripts` need the checkout two folders below the docs repo
  (`.claude/launcher-re-<name>`); a Claude Code worktree under `.claude/launcher-re/.claude/worktrees/` builds nothing.

## Files of one base name by full name (contract 20)

(2026-11-14, branch `tie-1042`, BETA 1042, prefix `lr-t42`.) The owner chose one tie rule for both tools: keep the
problems panel's order, but order a run of consecutive files with the same base name by full name. The docs repo has
it on `staging` as `orderSameNamedFiles` (`scripts/lib/tb-ide.mjs`, commit 96104fc5; `WIP.Harness.md`, "Files of one
base name are listed in the order of their full names"), applied to every compile's rows in `compileOutcome`.

- **The port.** `ConsoleText.OrderSameNamedFiles` runs over the finished rows at the end of `Session.BuildRows`, the
  only place rows are made, so `compile`, `build`, `run` and `run --tests`' judging all get it. It is a port of the
  JavaScript, not a change to `BuildRows`' own insertion (the panel's `addSubNode` order, which stays): a row's file is
  read as `ROW_FILE_RE` reads it (`ConsoleText.RowFile`: `^\{[A-Z0-9]+\} (\S.*?) \[\d+,\d+\]: `, with JavaScript's
  `\S`, `.` and `\d`), consecutive rows of one file are a group, a run of groups whose base names are equal (exactly,
  as the docs repo compares them) is sorted by file with `Json.CompareUnits` (UTF-16 code units, as `<` on strings),
  stably (insertion sort), and a row of another shape is a group of its own that ends a run.
- **The test**, `phase2/row-order-check.mjs`: the docs repo's own test cases, WinReg-like runs in both arrival orders,
  row shapes `ROW_FILE_RE` does and does not read (lower-case label, two spaces, tab, NBSP, a line terminator in the
  path, a full-width digit, two positions), names that differ in case only, a name past U+FFFF against one below it
  (code units, not code points), and 400 random cases (88 of the 416 are reordered by the rule). They go to the new
  test verb `tblaunch rowordertest <file>` in one run, and each case's files must be `ROW_FILE_RE`'s and its rows
  `orderSameNamedFiles`' (imported from the docs repo; the regex is read out of the file's text, and a changed
  definition fails the check). **416 of 416 agree**, `tblaunch.exe` and `tblaunch64.exe` (3,080 rows).
- **np4 on WinReg** (`--section packages --only "^WinReg "`, build 20.0 in `build20/launcher/`): win32 and win64
  compile projects **agree** (exit 0, 4 cases each; rows compared in order). **The 19.0 install agrees too now** on
  win64 (`phase3/np4-t42-winreg-19.0.log`): the full-name rule puts `/WinReg/Packages/WinDevLib/...` before
  `/WinReg/Packages/WinReg/Packages/WinDevLib/...`, which is the order tblaunch's session already received, so the
  docs repo's change alone closed today's difference. Contract 20 makes tblaunch's order independent of which publish
  comes first, which the check above shows and WinReg cannot.
- **Generics** win32 and win64 compile projects pass (10 cases each). **tbRegExp**: alone at `--jobs 1`, 6 of 6 checks
  pass (whole runs, 32 cases, and `--only` on both architectures; `phase3/np4-t42-regexp-rerun.log`). In the first run,
  beside a 4-job tbbuild oracle, win32 failed (tblaunch exit 7, 8 of 32 cases, against tbrun 0) and win64 passed on its
  retry: the load failures the contract 19 notes describe, not the rows (unit cases do not depend on them).
- **Not done in the docs repo's rule, noted for its owner:** base names are compared exactly, while the panel's own
  order is by lower-cased base name, so two files whose names differ in case only (`F.twin`, `f.twin`) tie in the
  panel and are not reordered by either tool: their order would still be the arrival order. No project in the
  corpora has such a pair; tblaunch keeps the docs repo's rule as it is.

## BETA 1042 re-check, B1

BETA 1042 (`--ide` explicit); tblaunch 20.0 built before the list change (`build20/launcher/tblaunch.exe`, sha1 `bdde9b45`, not installed), against a fresh 1042 tbbuild oracle: **408 pairs, 405 same, 3 explained, 0 unexplained** (samples 64/64, bugs 335 + 3 of 338, crash 6/6; the corpus grew from 1010's 274 pairs). compile-check 10 of 10. Logs `phase2/cmp-corpus-*1042*`.

- **The oracle caches key their answers by the IDE's path**, so `cmp-corpus-oracle-1042.json` and `-1042-build.json` name `C:\Users\<user>\Desktop\twinBASIC_IDE_BETA_1042\twinBASIC.exe` (the user name scrubbed): a run that reuses them (`--skip-oracle`) needs that key renamed to the real path, or it finds no answers.
- **Oracle under load.** Six pairs failed in tbbuild at 96% load (another session's package tests on the machine): `restart-reverses-file-order` win32, `crash-placeholder-interface` win32, `dim-as-any` win64, `waynesform-window-ignores-code` win64 (exit 2, `the IDE never exposed a debug port`, about 65 s), `date-double-overload` and `interface-extends-itself` win64 (exit 3, `did not settle within 10 s`); each was the same as the other architecture on a rerun alone, and the cache entries were replaced.
- The three explained pairs are the known ones: `filed/interface-extends-itself` win32 and win64 (tbbuild exit 0, tblaunch exit 3, `compilationStarted "00000001"`, nothing published after it) and `filed/static-ctor-args` win64 (tbbuild clean, tblaunch the one TB5074 row). Exit pairs (tblaunch / tbbuild): 0/0 362, 1/1 29, 2/2 10, 4/4 4, 3/0 2, 1/0 1.
- 398 of 408 pairs carry the expected "not checked against" note (the other ten are the damaged pairs, refused before a compiler starts); the crash pairs read the version.
- Timing (32 samples win32, load 63%): launch to diagnostics median 716 ms (1010: 532 ms at 28% load; not read as a slowdown), wall 1,471 ms, tbbuild wall 7,876 ms. compile-check against `spike/headless.mjs`: 10 of 10 agree.
- The first oracle run failed on every pair (tbbuild exit 2, "the IDE wrote no DevToolsActivePort in a minute") with a fixed `--port`: a docs-repo defect, since fixed (see "Fixed ports again").

## np4's text checks and the version notes (step 2 of tie-1042)

`phase3/np4-tests-check.mjs`'s three text checks compare tblaunch's standard error without its two version notes
(`CompilerVersion.NoteFor`: "was not checked against" and "version was not read", naming lib.mjs's `CHECKED_BETAS`); a
fourth check wants exactly one note naming the install's beta when it is not in the list, none when it is. BETA 1042:
4 of 4 before and after the list change.
- **Intermittent, open:** the fixture-package run sometimes notes `publishDiagnostics for ...Broken.twin arrived before
  compilationStarted (kept for the first compile)` (contract 19's early publish), which tbrun never prints, so the check
  fails: 2 of 6 runs on 1042, 1 of 3 on 1052. Under load, `BasicCases.AccessViolation` gave tblaunch `main thread is
  busy` once, the known load failure.
- **Trap:** the docs repo's `repointAtInstall` (`scripts/lib/tb-registry.mjs`) rewrites only `...\twinBASIC.exe` paths in
  the `.twinproj` association, so a `ShellNew` `FileName` naming a deleted lane copy in `%TEMP%` makes every tbrun run print
  "the .twinproj association pointed into the temp folder" and fails the three text checks on tbrun's side. Fix: set it to
  the install's own `projects\_Standard EXE\projectName.twinproj`.

## BETA 1042 re-check, B2 and build-mode corpus

State, 2026-11-14, BETA 1042. `CompilerVersion.CHECKED_BETAS` (`CompilerVersion.twin`), `phase2/lib.mjs` and a
`phase2/ws-check.mjs` case are the only lists of checked betas.

**Results with the build that lists 1042** (20.0): compile-check 10 of 10; ws-check 531 of 531; spawn-matrix, kill-check
all passed; handshake 55 of 55; flake-loop 100 runs 0 timeouts; codec PASS; folder-check 746 of 746 (registry guard
classes 40,756 -> 40,756, vba 13 -> 13, office 2,599 -> 2,599, 0 keys differ); damaged pairs 14 of 14.
**Compile corpus: 408 pairs, 405 same, 3 explained, 0 unexplained**, no "not checked against" note.
The codec harness must stage `src/shared/Sources/Win32.twin` too (the declares moved there in contract 15).

**Build-mode corpus** (`phase3/corpus-build-1042.{json,log}`): 408 pairs, 394 same, 4 explained, 10 unexplained; registry
guard: 96 guarded builds, 0 differences. The 10, rerun alone, none a tblaunch defect (no `EXPLAINED_BUILD` entry added):
1. **TRACE-MODE output in tblaunch's build log (5 pairs):** `activex-control-class-variable` (AX licence lines),
   `constantfoldable-declare-crash`, `static-seh-handler-not-run` (the thread list after a native exception). Since
   contract 17 tblaunch starts the compiler in TRACE-MODE; the IDE turns it on only after a native exception (A/B with
   `--no-compiler-trace`: 13 lines against 3, 12 against 2). **Masked since (the owner, 2026-11-15):** `compareBuild`
   (`phase3/corpus-build-mode.mjs`) leaves out those lines (`withoutTraceLines`), the page's post-crash lines of tbbuild's
   log (`withoutPageLines`) and the ` (liveness rule R<n>)` suffix of an exit-5 message.
2. **`_Standard EXE (+VBCCR)#(experimental)` win64:** tbbuild's log has the IDE page's `[PACKAGE CHECK] VBCCR18` line.
3. **`private-desktop-window-activation-delay`:** tblaunch's run prints `2 made 2.01`, tbbuild's `0.01`; the reproducer
   expects `2 made 2.\d\d`, so tblaunch's run shows the defect and tbbuild's IDE does not.
4. **`declare-dll-stack-not-checked` win32:** same exe and log, but no root push 236 on tblaunch's side: the project's
   `[RunAfterBuild]` code corrupts the stack in the compiler's process, so the compiler never sends it.
5. `Sample 4. MyVBEAddin` win64, one 512-byte unit: the size non-repeatability, same on the rerun.

**Not done:** no LLVM build mode, run checks (r17a's), spike-samples, second build-mode run on 1042.

## Fixed ports again (port-fixed)

The docs repo (`5d4af2a3`) fixed `tbbuild --port N` and `tbrun --port N`: its defaults hook asks
`http://127.0.0.1:<port>/json/version` for the browser, since WebView2 writes `EBWebView\DevToolsActivePort` only for
port 0. So `--tb-port 0` is no longer special in `phase2/cmp-corpus.mjs` and `phase3/corpus-build-mode.mjs` (tbbuild always
gets `--port <tb-port + lane>`, default 9960), nor `--port 0` in `tests/codec/run.mjs` (default 9970). Checked on 1042: plain
and build-mode corpus subsets all same or explained, codec PASS, no 60 s wait. A worktree has no `probe/run*.sock`
captures, so the codec runs there with `--no-fixture` on a copy of the main checkout's `tests/codec/work/`.
`phase3/t42-b2-chain.sh` still says `--tb-port 0`: do not rerun it as it is.

## A build registers nothing by default (contract 21)

The owner's rule (2026-12-07): `build` and `run` pass `Not O.Register` to `Session.SetBuild`, so push 243 is answered with
`project.dllRegisterAfterBuild` false unless `--register` is given; `--no-register` is accepted and changes nothing, the
two together are exit 2. `compile` never calls `SetBuild`. Reason: a build over every install sample without
`--no-register` left HKCU registrations (Samples 4, 5, 9, the ActiveX Control template) pointing at a deleted temp folder.
Checked (BETA 1042, `phase2/register-default-check.mjs`): 6 of 6 on both exes; usage-check and `--self-test` pass. Shows
only that tblaunch leaves the key alone: no ActiveX project was built. Not shown: that the checks building without
`--no-register` (json-same, exit-check, build-check; they build only projects that register nothing) are unchanged.

## BETA 1052 re-check (contract 22)

State, 2026-12-07, BETA 1052 (22.0). The first re-check run under Drover and Warden: `jobs/beta-recheck.job.json`,
`--param beta=1052`, sets `b1` and `b2`; logs in `out/drover/beta-recheck/`, results and oracle caches in
`out/recheck/1052/` (gitignored; the caches are keyed by the install's path). `TB_BETA=<n>` names the install
(`phase2/lib.mjs`) and counts as an explicit choice in every unchecked-BETA refusal, as `--ide` does.

**B1** (before the list change): all 416 oracle answers usable on the first try (1042 needed six reruns under load).
**416 pairs, 413 same, 3 explained, 0 unexplained** (BETA 1052 ships 36 samples), the same three as on every beta since
1005. **B2** (22.0): row-order 416 of 416, compile-check 10 of 10, ws-check 533 of 533, handshake 55 of 55, flake-loop
0 timeouts, codec PASS, folder-check 765 of 765 (its sample count is per BETA now), corpus 416 pairs, 413 same, 3
explained, 0 unexplained; build-mode corpus 402 same, 6 explained, 8 unexplained (registry: 112 guarded builds, 0
differences), np4 text checks 4 of 4 after a port.
- **np4 found a gap, fixed in 22.0:** tbrun's failing compile case adds which path to name or which rows the compiler
  reported (`nearestRows`, docs repo 25e3ed6d); ported as `Tests.NearestRows`.
- **The 8 unexplained, each a cause met on 1042:** the IDE's `[PACKAGE CHECK]` line in tbbuild's log (`_Standard EXE
  (+VBCCR)` win64; Sample 27's `VBA_JSON`), `private-desktop-window-activation-delay`, `declare-dll-stack-not-checked`,
  `declare-fastcall-static-binding-32bit` (its `[RunAfterBuild]` code crashes the compiler's process, so no push 236),
  Sample 1b win32 (512-byte size non-repeatability). No `EXPLAINED_BUILD` entry added.

**Not done:** no LLVM build mode, run checks (r17a's), spike-samples or second build-mode run.

## Is the compiler idle when its compile is over? (r58a, 2026-12-09)

The question (the owner, 2026-12-08): the machine is never quiet, so can the settle window (`SETTLE_MS`, 150 ms of no
publish after done) be replaced by an event, "every compiler thread is waiting"? The protocol has no compile-finished
signal (PROTOCOL-verified.md section 7), and the late publish (a file published again when a generic is instantiated)
is what the window waits for.

**Evidence** (BETA 1052; probe `Sources/ThreadProbe.twin`, off unless `LR_THREADPROBE=1` and `--trace`; loop
`experiments/r58a/settle-loop.mjs`, job `jobs/settle-probe.job.json`; runs `20261209-000030` and, with
`--compiler-options +llvm`, `20261209-001124`; results `out/r58a/`, gitignored). 320 runs of generic-body-error compile
and build, win32 and win64, with and without LLVM, plus a clean LLVM project:
- **The compiler was already idle at done in every run** (46 threads, all state 5) and the late publish had already been
  sent: it sat in tblaunch's socket or in the recv being handled (513 bytes on the language channel). So "all threads
  waiting" alone says nothing; "all waiting **and** nothing unread on any channel" was never true before the last
  publish. No publish came after the 150 ms window.
- Under load tblaunch starved, not the compiler: up to 3.7 s to get through its snapshots with the compiler idle.
- A whole-system thread snapshot costs a median 6 to 10 ms, during which nothing is read.
- **The LLVM cache server plays no part in the settle:** the first "Compiling with LLVM..." progress came after the
  settle ended, in the build phase. A build's end is taken from the compiler's reply and push 236, not from a quiet time.

**Not covered:** one small project per case; no IDE relay (`RelayEvents.twin`, same rule); a compile that publishes
nothing (interface-extends-itself), where an idle rule could end today's wait for the timeout; the cost of a
whole-system query per check against a query of the compiler's threads alone.

## The settle by the compiler's idleness (contract 25, 2026-12-09)

The owner approved the rule r58a found ("The settle rule is approved"):
- **`CompilerIdle.IdleState(pid)`** (`Sources/CompilerIdle.twin`): `IDLE_YES` when every thread is in state 5 or the process
  has ended, `IDLE_NO`, `IDLE_UNKNOWN` when the call fails. Public names of a module are global: `State` clashed with
  `WebSocket.State` (TB5134), hence `IdleState` and `IdleText`.
- **`CompileDone.SettleNow(idle, unread)`**: pure: `SS_IDLE` when done, idle and nothing unread; `SS_QUIET` when Windows
  gave no answer and the 150 ms quiet time (`SETTLE_MS`) has passed; `SS_LIMIT` 10 s after done (`SETTLE_LIMIT_MS`);
  else `SS_WAIT`.
- **The order is the rule's:** the threads first, then the unread bytes (`Tcp.TcpUnread`, `WebSocket.Unread`,
  `Relay.RelayUnread`). After done the session loops check then `Wait` (1 ms while bytes are unread, else 5 ms). A settle
  by the limit or the quiet time adds a note to the result; the relay's log says "by its quiet time" or "by its limit".
- **The oracle** (`experiments/webview-ide/events-check.mjs`) cannot know when a compiler was idle, so it replays the rule
  over the event model's order and requires each done and settle line to say what the rule holds there.

**Checks** (BETA 1052): rule tests pass; `jobs/settle-probe.job.json --set rule`, run `20261209-094042`: 200 runs, **0
false clean, all settled `idle`**, the late publish read at most 20 ms after done; `jobs/webview-ide.job.json --set s4b`,
run `20261209-094106`: 28 of 28; the landing job, run `20261209-094317`: 18 of 19, the one finding
(`VBFlexGrid/ClipboardAndArrays.md:178`, a clipboard sample) the machine's: the window station's clipboard is shared with
every program, and the installed 24.0 failed it the same way minutes later.

**Installed** as 25.0 (the owner's word), with no run under Warden after it (the owner: "I want the machine quiet for
the time being").

**Not done:** the full webview-ide job; the main checkout's install; a compile that publishes nothing still waits for
its compile limit (done never comes, so the settle never starts).

## The compile that never counts as done (r59a, contract 26, 2026-12-09)

**The catch.** `jobs/compile-race.job.json` (`settle-loop.mjs --lr-project diag-load|diag-load-laa --no-probe --expect 1
--timeout 10 --fail-traces`), run `20261209-174654-10944-dd3f` on 25.0's sources: 1,600 compiles, one exit 3: start 1 came
after the first two publishes, and `CompileDone.NoteStarted` took them as stale (a passing run reads start 1 about 3 ms
before the first publish).

**The rule (the owner: "I approve the id 0/id 1 rule as stated").** Id 1 read after id 0 is the same compile: start 1
does not make stale what was published since start 0 (`CompileDone.NoteStarted`, `IdNumber`; the docs repo's
`tb-wire.mjs` has the same). The relay calls the same Sub; `events-check.mjs` replays it. On the rule: run
`20261209-180554-40772-3e52`, 4,000 compiles, no exit 3.

## The unread compiler version (r60a, 2026-12-09; a probe, no contract yet)

**The failure:** about 1 compile in 140 (28 of 4,000, run `20261209-184744-39908-4e77`; 5 of 1,600 in r59a's) ended the
settle with no reply to the debugger `threads` request, so tblaunch exit 2 "the compiler's version was not read". The reply
came by itself 29 to 179 ms after the request, 9 to 140 ms after the settle ended; at the settle's end every compiler
thread was waiting and nothing was unread, so the idle rule cannot see it coming. The reply's frame is a batch frame
(`ea ea ea ff`, 8 bytes longer), used for items queued behind a send in progress: the reply waits in the compiler's send
queue behind the `compilationStarted 1` event and leaves late, with delays spread evenly up to about 120 ms (something runs
about every 100 ms: inference). 24.0's 150 ms settle hid all but the last.

**Read in Ghidra** (BETA 1052 `twinBASIC_win64.dll`, `experiments/r60a/run-ghidra.cmd`): the `threads` handler answers
at once on the thread that read the request; the send is a lock-free list at connection + 0x90 (`FUN_1800a0b10`), and the
send's completion (`FUN_18009fa58`) batches queued items into one frame. Every interleaving tried by hand is correct.
**Not found:** what holds the event's completion, and what runs every 100 ms; not read: the read path, the 0xfffffffe
packets, the 32-bit DLL. The owner: "We're done with Ghidra for this problem".

**Contract 27 (the owner: "Approved, 10s is fine").** The settle waits for the reply when the request was sent:
`CompileDone.SettleNow`'s third argument, `Owed`; Session passes `threadsSent And Not threadsReplied`, and `ThreadsReply`
stops the loop. At the settle's limit the note says the compiler did not answer, and the version gate refuses as before.
The relay does not ask for the version. Run `20261209-192837-50548-cc31`: 4,000 compiles, none failed; the landing job
`20261209-195959-74880-844c`: 19 of 19. Not supported: sending the request again (never needed), or later.

## The compile that publishes nothing (r61a, contract 29, 2026-12-10)

**The question.** The docs repo's `bugs/filed/interface-extends-itself` never finishes its compile: two
`compilationStarted`, no publish, exit 3 at the compile limit. The idle rule (contract 25) cannot end it: run
`20261210-004142-35748-3520` (BETA 1052; `jobs/compile-spin.job.json`), 16 runs on win32 and win64: the compiler is never
idle ("1 of 46 not waiting" at every look), one thread runs for as long as it is left, gaining about a second of CPU a
second, as r34a measured on BETA 1010. CPU time tells it from a healthy compile at once.

**The rule, as the owner approved it** ("build R3 as worded"): contract 29, CONTRACT.md 5.1; `plan/PLAN-liveness.md` R3.
`CompileDone` holds it, pure (`NoteProgress`, `SpinAllowanceMs`, `SpinGainedMs`, `SpinBaseline`; six `Spin_` cases): the CPU
gained since the latest progress event (StartCompiler's reply, a `compilationStarted`, a publish), against 1.0 s plus 1.5 s
for each MB of the project as sent, or 0.5 s once a source has published since the latest start. The wait runs in 100 ms
slices (`Session.CompileWait`, `CPU_CHECK_MS`); `LvFire "R3"`, and the limit's message gains `; the compiler used C ms of
CPU without publishing (liveness rule R3)`. Two points are more lenient than the plan: the MB are those of the project as
sent (`projBytes`), and only a *source's* publish brings the 0.5 s allowance. `setStatusProgress` is not a baseline.
**The run on it** (`20261210-005407-37768-5315`): all 16 spinning runs exit 3 by R3 at 1,078 to 1,110 ms of CPU, about
1.1 s after `compilationStarted` 1 (8 s before); 8 healthy runs no R3 line; landing job `20261210-005500-67692-a821` 19 of 19.

**Not done:** R4 (the load and setup limits in CPU seconds, on the same reader), a project of several MB under the
rule (the plan's 4.87 MB figure is r34b's, from BETA 1010), and the relay (`tblaunch ide`), which has no such rule.

## The ports a browser refuses (contract 30, 2026-12-11)

**The failure.** A full webview-ide run (`out/unsettled-loop/20261210-223351/`) had `s4b-edit32` end at its 60 s limit:
`page loaded: ok=False status=9` (ConnectionAborted) four times, page server port 3659. The page server binds
`127.0.0.1:0`; on this machine the dynamic range is 1024 to 65534 (Windows' default starts at 49152), and 3659 is one of the
Fetch standard's bad ports. Of 2,104 page servers in the kept logs this was the only one on such a port.

**Measured** in headless Chromium 148: 17 of the standard's 19 ports from 1024 up give `net::ERR_UNSAFE_PORT` for pages and
WebSockets; 4190 and 6679 open. The relay's listeners (six per compiler) are at risk as well as the page server; a
compiler's own ports only with `--no-relay`. All 19 are replaced, since a WebView2 version may refuse the other two.

**As built.** `BrowserPorts.BrowserRefusesPort` is the list. `HostState.StartPageServer` ends the process and starts
another; `Relay.Listen` keeps the refused listener until it has a good one. `LR_PORTPROBE=1` counts every other port as
refused (webview-ide job's `s4b-ports32`, `s4b-ports64-norelay`). **The shipped IDE** starts the same page server, so it
should fail the same way: not tested. Runs: landing `20261210-235858-44980-e51c` 19 of 19; webview-ide
`20261211-000220-36568-90a3` 153 of 153.

## The s4b scenarios wait for no silence (2026-12-11)

`experiments/webview-ide/s4b/scenario.js` no longer waits for silence; each wait is for what proves the point
(tblaunch is unchanged):
- **The end of a scenario** is `flush()`: the page sends `threads` on the debugger channel and `custom/setObjectListFilter`
  on the language channel and waits for both answers (a channel's messages come in order). Works with `--no-relay`.
- **The project open** is the page's own state: loaded, not restarting, licence set, no modal box. **The designer drawn**
  is its progress bar hidden and nothing outstanding.
- **Safe Mode compiles nothing:** no `compilationStarted` but id 0 by the compiler's licence answer.
- **A premise that failed under load:** the licence answer comes after the first round's settle in all 25 normal starts,
  but first in 7 of 23 under `system-load` (`20261211-010618-33352-7a95`). The order is observed, not read in the compiler,
  so `safe` checks it on its own first compiler each time.
Runs: `s4b` under load `20261211-010744-10428-0024` 30 of 30; webview-ide `20261211-010836-44484-88aa` 153 of 153.

## The dialogs wait for answers, not for stillness (2026-12-11)

`s5/shoot-lib.js` (shared by the picture scripts; shipped IDE and tblaunch):
- **A dialog** (`dialogStill`) is finished when the host has answered a call made now, no request of the page's is open on
  the fs, debugger and language channels (`requestsAwaitingResponse`), fonts and images are in, two frames are drawn and the
  dialog did not change meanwhile; it throws after 20 s. The root channel is left out: some of the page's requests there
  are never answered (93 in `ck-fus-real`; not looked into). Measured over 52 dialogs, alone (`20261211-020618-31112-b0d4`)
  and under `system-load` (`20261211-020834-13332-4821`): the one later change is `tbps-highlight` leaving Project
  Settings' References row after 2.5 s, an animation `quiet()` stops.
- **A change of the build target** is waited for as the page's own state, then the DEBUG CONSOLE is cleared once. (A Clear
  click on the progress box took the focus from the editor, leaving the toolbar's editing buttons unlit in the docs'
  pictures; inferred.) The script now takes the focus from the editor.
- **The s4b form picture:** `quiet()`'s style put in after the designer was drawn left its hatching a level off in 7 of 48
  pictures under `system-load`; put in before the designer opens, 0 of 48. A page gets that style before what is
  captured is drawn.
Run: webview-ide `20261211-024048-8728-5123`, 153 of 153.

## The shipped IDE is slow under load, not stuck (2026-12-11)

`ck-code-real` failed twice in full runs (`20261210-223929-24268-7dce`: project not open within 10 s;
`20261211-053627-43584-1866`: compile not settled within 10 s). `s5/node-tb.mjs` now keeps a record when that wait fails
(compiles seen, the page's state, a picture, and the same 10 s later).

**Caught at once:** the shipped-IDE units alone under `system-load`, run `20261211-054133-32832-c69b`, 7 of 16 failed, six
in this wait (`ck-gly-real`, `ck-dm-real`, `ck-proj-real`, `ck-cm-real`, `ck-com-real`, `ck-spl-real`). All six had every
connection open, no error and no restart; their compiles started 14.6 to 15.1 s in and took 2 to 165 ms; 10 s later all were
idle with the project compiled. The page did not answer the tool for 3 to 5 s past the limit. This is more load than a full
run makes (16 shipped IDEs start together). The seventh, `ck-code-real`, ended in shoot-lib's `buildConfiguration` (the
editor had not greyed the other branch 20 s after the switch to win64; also seen 2026-12-08, `20261208-210227-39232-6e5d`).
`s5/settings-fusion.js` and `s5/links.js` no longer use fixed waits.

## The shipped IDE under load again, with the docs tool's record (2026-12-11)

The docs repo's `waitForCompile` keeps a record of a wait that meets its limit (`a5c12311` there); `s5/node-tb.mjs` stores it.
Three rounds of the 16 shipped-IDE units under `system-load` (`20261211-063953-36628-6309` and two after): 9 of 48 failed, all
at the `compile` limit, all compiled by the end of their records. The page answers slowly then (the slowest read of its state
0.7 to 8.8 s). One (`ck-s9-real`) had compiled 0.2 s inside its limit and was still given up on.

## How long a healthy compiler takes to reach each limit (2026-12-11)

`experiments/limits/limits-loop.mjs` (`jobs/limits.job.json`): `tblaunch compile --json` of diag-load and Sample 6, win32
and win64, with a harness file that sets the limits to 60 s, so that a slow run shows its time. BETA 1052, 2,480
compiles, every one good. In ms, the stage's default limit beside it:

| | n | | handshake (20 s) | load (20 s) | setup (10 s) | compile (10 s) |
|---|---|---|---|---|---|---|
| alone | 600 | median / p99 / max | 264 / 423 / 703 | 369 / 962 / 1,056 | 20 / 46 / 101 | 58 / 349 / 541 |
| `system-load` | 1,200 | median / p99 / max | 348 / 1,279 / 2,616 | 645 / 1,710 / 4,117 | 27 / 104 / 384 | 76 / 477 / 1,492 |
| `system-load` and 16 shipped IDEs | 680 | max | 17,691 | 4,267 | 1,236 | 7,052 |

"Alone" had another session's job beside it. The IDEs are the webview-ide job's `ck-*-real` units, started with the
compiles in six rounds (`out/limits/ides-*`).
- **No stage reached its limit.** One handshake in 680 took 17.7 s, at the start of a round; the next slowest 6.4 s. Under
  contract 30's 10 s limit that run would have failed. The slowest compile stage, 7.1 s, is the nearest to a 10 s limit.
- **The limits cover a small part of the delay.** With the IDEs a run took up to 69 s as its caller sees it, with 2 to 3 s
  in tblaunch's phases: the rest is before `tblaunch.exe` runs or after it is done. Starting a process is what is slow.
- **A compiler's start needs 0.2 to 0.5 s of CPU time** (400 compiles), however long it takes. So a long handshake is a
  wait, and a rule that lets a stage go on while the compiler gains CPU time (R4) has little to go by there. What the 17.7 s
  run waited for is not known (it was before the trace line).

**The trace line.** `--trace` has `compiler start: CreateProcessW <n> ms, handshake <n> ms, cpu <n> ms` (`Proc.StartCompiler`).

## BETA 1055 re-check (contract 32)

2026-12-11, the owner's word: `jobs/beta-recheck.job.json --param beta=1055`, results in `out/recheck/1055/`. 1055 uses the
LLVM cache server's registration pipe v6, as 1052 does, so the lease is unchanged. The job's `only` parameter (`b1-oracle`,
`b1-compare` take `--only`) reruns chosen pairs.

**B1** (`20261211-213646-32388-f44e`, 92% load): 23 of 414 compares were tbbuild's exit 3 at its 10 s limit against an
answer from tblaunch (the shipped IDE slow under load, see above); rerun alone (`20261211-220515-33356-71d0`) 23 of 23
same. **414 pairs, 412 same, 2 explained, 0 unexplained.** List change: CONTRACT section 1, Version 32, CHANGELOG 32.0;
the job files' default `beta` is 1055.

**B2** (32.0; `20261211-220955-31480-75c8`, 3,789 s): row-order 416 of 416, compile-check 10 of 10, ws-check 535 of 535,
handshake 55 of 55, flake-loop 0 timeouts, codec PASS, corpus 414 pairs 412 same 2 explained 0 unexplained, build-mode
corpus 398 same, 6 explained, 10 unexplained (112 guarded builds, 0 registry differences); landing job
`20261211-232540-29804-8b8a` 18 of 19 (`3-run` 888 of 888, but the 22 contributed-package batches were not run: the docs
tools' package cache `%TEMP%\tb-twinserv` had trees with no `Settings`).
- **folder-check 752 of 753:** `interface-extends-itself` never finishes its compile, and each side ends by the compile
  limit or by R3 with a message of its own.
- **np4 text checks 3 of 4:** the known early-publish note on `fixture-package`.
- **The build-mode 10 unexplained:** the four known since 1042 (`private-desktop-window-activation-delay`,
  `declare-dll-stack-not-checked`, `declare-fastcall-static-binding-32bit`), 512-byte size units (Sample 1b win32,
  `step-key-leaves-step-pending` win64), and four of tbbuild's own: exit 3 at its limit (Sample 8 win64,
  `argument-errors-unspecified-error` win64), a registry warning in its stderr (`udt-method-assign-me-codegen` win32,
  `udt-object-member-let-assignment-codegen` win64).

**Not done:** no LLVM build mode, no run checks.

## Contract 33: `+llvm` in lower case only; children inherit only their handles (2026-12-12)

**The compiler reads `+llvm` in lower case only, in all three places.** `phase3/np1-options-check.mjs` part B, BETA
1055, win32, the machine's Ultimate licence, on `phase3/np1-probe` (1 evaluation of Debug.Assert's condition is the
default compiler, 0 is LLVM): `--compiler-options +LLVM` 1, `+llvm` 0; settings `compiler.debugOptions` `+LLVM` 1, `+llvm`
0; `[CompilerOptions("+LLVM")]` on the Sub 1, `("+llvm")` 0. Until 32, `Opts.HasLlvmWord` and `CacheServer.ScanBytes`
took `+LLVM` as LLVM, as tbrun did, and so refused a Community build that would not have used it. Both now take
`+llvm` in lower case only; the "may use LLVM" scan for the cache server stays case-blind, since an unused server costs
nothing. The docs session changed tbrun's `asksForLlvm` to match (options and settings first, the attribute after this
result).

Part A's new cases: `+LLVM` in the options (run and build), in the settings and in an attribute are not refused on a
Community licence. Run 31 of 32 (the one failure: a `twinBASIC_win64.exe`, probably the cache server, had ended when looked at).

**Handles.** `Proc.StartProcess` gives `CreateProcessW` a `PROC_THREAD_ATTRIBUTE_HANDLE_LIST` of the child's three standard
handles (each once: stderr is NUL's handle outside a compile, and the list refuses a duplicate), so no other inheritable
handle of tblaunch's reaches a compiler, the page server or the settings verb. Landing job 19 of 19
(`20261212-012249-7904-baaf`). No check shows the extra handle is gone; it would take a parent that waits for the end of
tblaunch's output while a compiler still runs.

**About on 32's sources** (see "About on BETA 1055" below): the webview-ide job's `ck-proj-tblaunch-vs-real` failed twice
(`20261212-010736-27472-7da9`, `20261212-015947-45700-eb45`), the 32-bit host's About 20,000 pixels from the shipped IDE's.

## The recents from BETA 1042, and the add-in job requests (2026-12-12)

Both come from the static read of `main.js` from 995 to 1055 (PROTOCOL-client.md section 5).

**The recents.** From BETA 1042 the page keeps its recent projects through `ReadFileDataBase64` with `"GetRecentsList"`,
`"AddRecentsList:<path>"` and `"RemoveRecentsList:<path>"`, which the shipped `bin\twinBASIC_ide_win32_2.dll` answers
(PROTOCOL-client.md section 5). `HostApp.ReadFileDataBase64` now answers the three commands and reads any other argument
as a file. The DLL reads `IDESettings\MaxRecentsHistoryCount` (default 50, negative becomes 0); the list is
`RecentlyOpened\0` to max-1; add calls remove, shifts every slot down and writes slot 0. `IdeSettings.EditRecents` takes the
slot count as a parameter: `HistorySlots` for the commands, the shell's 21 for the host members the page calls up to 1034.
Whether the DLL compares paths without regard to case was not read; `EditRecents` does. Checked on BETA 1055
(`experiments/webview-ide/run-tbide.mjs --eval 10`): the store's 27 entries answered, add and remove taken as commands;
their writes are dropped under `--no-save`, so the writing is not checked.

**The add-in job requests.** Request 30 (`QueueJob`) keeps its opcode and changes layout in BETA 1045 (`request2aX`); 45 and 46
are new (`request2bX`, `request2cX`). `Codec` reads 30 in the new layout when `Codec.SetBeta` says 1045 or later (`tblaunch
ide` sets it from its install's compiler DLL, `HostState.FindInstall`; everything else leaves 0, the older layout, which fits
the probe's 995 captures). A hand-made capture of a 45, a 46 and a 30 decodes every part as written. The 1045 layout of 30
is not checked: only an add-in queues a job.

## About on BETA 1055: the shipped IDE's own versions, not the 32-bit host (2026-12-12)

**The finding.** On BETA 1055 `ck-proj-tblaunch-vs-real`'s About (`20261212-015947-45700-eb45`; probe job
`jobs/about-versions.job.json`, `20261212-021742-47828-300a`, 12 captures per theme per host) differs between the shipped
IDE and the 32-bit host by about 20,000 pixels by up to 48 levels, mostly exactly 1 level in rectangular patches, plus ~490
pixels at the dialog's outer edge. Both hosts ran the same runtime (158.0.4370.61, 64-bit), size and browser arguments. **On
every host, the shipped IDE's included, About's captures come in versions 18,000 to 23,000 pixels apart (up to 32 levels in
dark, 48 in light)**, beside versions a few hundred pixels apart. So the 32-bit host draws About as the others do; a pair
fails whenever its two sides capture versions from the two groups (chance which side).

**The rule that replaced the allowance** (the owner, 2026-12-12: "the new rule be *the* rule, not only for About but for all
pre/post png comparisons"). Over all 630 pairs of 36 captures per theme, with a band 4 px wide along the edges left out,
every difference is exactly 1 level; the band holds the large ones, light 48 at most, dark 32. So: a difference of 1 level
is none (`floor`), the band is held to `max(levels, rimLevels)` with `rimLevels` 48 (`rim` 4), elsewhere 16 levels, and 0.5%
of the pixels beyond the floor. Landed in the docs repo's `scripts/lib/shot-change.mjs` (`81f5b624`, `NOISE_FLOOR`,
`NOISE_RIM`, `NOISE_RIM_LEVELS`); `wv-job.mjs`'s `same` imports it and `s5/shoot-lib.js` has the same code. About's own
allowance (`ABOUT_NOISE`, `known-diffs.json`'s `noise`) is gone. 48 has no margin for About; the docs session put that to
the owner.
**The capture loop, the same on both sides** (the owner, docs `57ff9854`): two captures in a row agree only byte for byte;
when none have by the end of the budget, the later of the last two within the noise rule of each other is taken, and only a
page with no such two fails. `shoot-lib.js` follows it (the noise test against the wanted picture comes after the loop; no
`CAPTURE_LEAST`). Contract 34 gives `tb.page.captureScreenshot`'s `stable` the same fallback.

## The webview-ide job's width (2026-12-12)

Its units take one lane each; after `prepare` and `build`, 85 can start together. The critical path is about 141 s (`build`,
then `ck-sw-tblaunch`, 137 s). Under Warden it got 2 to 6 of the 12 lanes beside other jobs (`20261212-010736-27472-7da9` 809 s;
`20261212-015947-45700-eb45` 455 s, mean 4.0 lanes). A list schedule over that run's unit times: as listed, 3 lanes 609 s, 6
348 s, 12 229 s; longest chain first, 606, 305 and 156 s (unit times were measured at 2 to 6 lanes; 12 IDEs at once are slower
each).

**The file order decides nothing here** (run `20261212-030503-45340-9c21`, job file reordered longest chain first and put back,
153 of 153, 632 s): every shipped-IDE unit still started before any tblaunch unit (`build` ended at 53.9 s, `ck-sw-tblaunch`
started at 166.6 s). From Lanes `spec-0.17.4`'s code: Drover offers ready units in file order, at most twice the job's width
at once (24), and Warden starts a job's first startable unit in the order offered; the design's "then the longest chains
first" (`topics/design-server.md` 4.6) is not built. The shipped-IDE units, offered when `prepare` ends, fill the window ahead
of the tblaunch units offered when `build` ends. Starting the long chains first would take a change in Warden's order within
a job, which is the Lanes session's; it was told, with these figures (2026-12-12, the owner).

## The import dialog's compiler, and the rules (2026-12-12, contract 35)

`importFileByPath` of a `.vbp` starts a compiler of the page's own for `LoadProjectForImport`; the relay used to take it as
the next main compiler. **The page says which one is its main:** `createCompilerInstance(e, t)` passes `e` to the host's
`CreateCompilerInstance` first (`this.isAdditionalCompilerProcess ? false : true`), in `main.js` of every installed beta,
1005 to 1055. `HostApp.CreateCompilerInstance` passes it (missing: the main one) through `HostState.StartCompiler` and
`Relay.RelayStart` to `RevRelayStarted`, which, for an additional compiler, logs `an additional compiler: the rules stay on
compiler pid <n>`, sends the script `compiler` with `additional: true` and returns before anything else; its connections
are decoded as before (`tracked` false). Run `20261212-043823-20172-5af3` (`importproj32`): `events-check` agreed on all
four compilers. The import compiler still runs 10 s after the import and gets no `compilerEnded` (twinbasic/twinbasic#2571).

## VB6 sources in the round (2026-12-13, contract 36)

**The finding.** A project opened from a `.vbp` has only `.bas`/`.cls` sources, and `CompileDone.WalkTree` took only `.twin`
files, so `CheckDone` was false with none (`jobs/bas-sources.job.json` on 35.0, run `20261213-002141-40108-f6ec`:
`projects/bas-only` 8 of 8 exit 3 at the limit). `main.js` of BETA 1055 has two walks of a project's code
(`rootFolder.enumerateContent`) taking a lower-case name ending `.twin`, `.bas`, `.cls` or `.md`, skipping names that start
with `.` and any entry with a `specialItemId`, not going into item 7; no page code waits for a compile's publishes. `.md` is
left out; whether the compiler ever publishes for one is not checked.

**The change** (contract 36): `CompileDone.IsSourceName` takes `.twin`, `.bas` and `.cls` in any case, outside items 1 and 7;
`events-check.mjs` the same, and is never done with no source. After: run `20261213-002327-40752-411c` 24 of 24 as expected,
all settled idle; protocol job `vbp32` (`20261213-002350-14332-b06d`) round done, `events-check` agreed; landing
`20261213-002408-34548-d4f3` 19 of 19. **Forms and user controls** (`s4b-vbpforms32`, run `20261213-145139-38456-845a`):
the import of a `.vbp` with `.frm` and `.ctl` leaves lower-cased `form1.frm.twin` and `usercontrol1.ctl.twin` beside
`.tbform` / `.tbcontrol`, `module1.bas`, `cls1.cls` and an `__import_log.md`; the code is a `.twin`, which the rule already
counts (4 sources, settled, 0 problems). Nothing in the rule changes.

## The rest of the IDE state under --default-settings (2026-12-13, contract 37)

`--settings tbide-test` falls back to `twinBASIC_IDE` for every key it lacks, so a test run read the user's own `Window`
rectangle, `ProjectState` and `RecentlyOpened` list. Under `--default-settings`, `IdeSettings.DefaultSection` now names
`Window`, `ProjectState` and `RecentlyOpened`: `GetS` answers `""` for them (`PlaceWindow` falls to `--size` or 1280x880,
`RecentsText` to an empty list); `SaveS` drops their writes silently; `EditRecents` and `SaveWindow` log one line when they
drop theirs. **The page's own recent lists** (the owner): `PageHook.twin`'s script, added with
`AddScriptToExecuteOnDocumentCreated` before the first navigation, wraps `window.hostAppObject` as the docs repo's `pageHook`
does: `GetRecentsList`, `ReadFileDataBase64("GetRecentsList")` and `GetVB6RecentProjects` answer `window.__tbRecents` and
`window.__tbVb6Recents`, or `""`; the host cannot read a page variable while the page calls it. A script's test for the
host object is `!!window.hostAppObject` (the proxy is `typeof` `"function"`; testing for `"object"` waited 60 s).

**The check:** `experiments/webview-ide/default-state-check.mjs`, the landing job's `default-state-32` and `-64`: three runs
against a GetSetting app of its own (`tblaunch-dscheck-<pid>`, seeded, deleted at the end; `twinBASIC_IDE` is never
written): `reads` sees the seeded state, `default` sees none and leaves the sections as seeded, `writes` has its writes
land. Run `20261213-011147-33100-55bc`: 16 of 16 on each exe; under Lanes 0.18.0 the landing job 21 of 21
(`20261213-011553-34652-8c01`), webview-ide 153 of 153 (`20261213-011909-32152-611d`).

## Liveness R7 (2026-12-13, contract 38)

**The question** (`plan/PLAN-liveness.md` R7 and its finding F1, BETA 1010): how far apart an LLVM build's
`setBuildProgress` events come, and whether the build limit of 10 s is too tight for an LLVM build whose cache
server starts cold (F1: 4.4 s to the first event on an idle machine, 6.4 s with four lanes).

**The measurement.** tblaunch traces each event (`build progress percent10=<n>`). `jobs/llvm-progress.job.json`:
`llvmbuild` (one small module) and `llvmbig` (173 KB), win32 and win64, 20 builds each on up to 4 lanes, under the
`llvm-cache` lease (`experiments/r7-llvm/progress.mjs` reads the traces). BETA 1055, limits 10 s.

| | builds | first event after doBuild, median / max | largest gap, median / max | last event to the end, max | build, median / max |
|---|---|---|---|---|---|
| alone (`20261213-145652-26144-7258`) | 80 | 4 / 20 ms | 42 / 428 ms | 581 ms | 123 / 4240 ms |
| beside `system-load` (`20261213-145809-28204-cd05`, 18 lanes) | 80 | 4 / 164 ms | 47 / 178 ms | 240 ms | 134 / 2657 ms |

Every build gave exit 0. Most builds find their objects in the LLVM cache: about 120 ms, two events. The builds that
compile send 22 to 35, about 110 ms apart, as on BETA 987 (PROTOCOL-verified.md 12). **F1 no longer holds for
tblaunch**: the server is registered before doBuild (`CacheServer.Ensure`), so its start is outside the build's
clock, and no build came near 10 s. The cold start stays a cost of the first build on a machine with no server,
before doBuild.

**On BETA 1055 the early events' `percent10` is -2147483648**, not a percentage: in a 35-event build of `llvmbig`
the first is 0, then a run of -2147483648, then rising percentages (397, 669, 944) and -10. The page divides it by
10 for its progress bar. Neither checked in a wire capture nor against an older beta; R7 reads only the times and
the -10.

**The rule** (`Session.BuildWait`): the build's first wait runs in 100 ms slices; once a progress event has come,
and until the -10 one, 2 s with no event ends the build: exit 5, `liveness` R7. A slice that came back 500 ms late is
not judged. 2 s is 4.7 times the largest gap seen. The build limit stays as the backstop.

**The test aid:** `TBLAUNCH_TEST_END_COMPILER=llvm-stall` suspends the compiler (`NtSuspendProcess`) at its first progress
event. `experiments/r7-llvm/r7-check.mjs` (landing job's `r7-check-32`, `-64`): the stalled build ends by R7 (exit 5), with
`--liveness off` it waits for the limit, a plain LLVM build gives exit 0. A compiler R7 judges stuck is ended with its job
(`tStalled`), else `EndSession` waits its 5 s Shutdown for a suspended compiler. Landing `20261213-150608-30568-af38` 23 of
23 (stall 2065 and 2076 ms after the last event); `llvm-progress` beside `system-load` (`20261213-150908-13424-9b20`) 80 of
80 exit 0, largest gap 255 ms. (**R7's 2 s was widened to 10 s in contract 39**, below.)

## Root requests 11 and 12 (2026-12-13, BETA 1055)

In `main.js` the page sends 11 and 12 only from the menu of a row of its running processes, which exists only for a process the
compiler reports with push 249 (request 42 CreateProcessAndWait starts one). Scenario `procs` starts `ping.exe -n 31 127.0.0.1`
with 42, reads the pid from the row, refuses a compiler's pid, sends 11 then 12 while the row is there, then both to pid 0; a pid
is never sent after its process ended (Windows may have reused it). Run `20261213-205705-36156-b26f`, 3 of 3. Findings
(PROTOCOL-verified.md section 13): 11 answers empty whatever the pid; 12 answers `i32 1` when it ended the process and `i32 0`
for pid 0 (PROTOCOL-client.md's "0 = ok" was wrong); the root channel does not answer in order; push 249's second field is
the name's length.

## Root request 19 (2026-12-13, BETA 1055)

19 SaveFailedResponse answers push 246 SaveFailed. Scenario `savefail` tries every save the page can start: none sends 246
(Ctrl+S's fs 8 answers its failure itself, code 2, GetLastError 5, and the page shows an alert; a build and an F5 save nothing;
`g_pendingSaveProject` is never set, 10 has no call site). 10 gets no answer; 19 with no failure pending gets none and writes
nothing. The box itself stays unexercised: whatever sends 246 is not in the standalone IDE (likely the TBA host, see request
35). Run `20261213-211119-24212-6a4c` passes.

## Root requests 25 and 37 (2026-12-13, BETA 1055)

37 is sent through the language menu's own action, de-de and back to en-gb (the option goes to the run's own settings app);
25 has no sender that runs (`debugMode` is never set), so it is sent raw with 1, then 0. Runs `20261213-212113-22872-0f51`,
`20261213-212240-38284-6743`: 37 answers code 0 at once and the compiler's thread names come back in German, then English;
diagnostics stay English. 25 gets no answer and changes nothing the capture shows (PROTOCOL-verified.md section 13).

## Root request 35 (2026-12-13, BETA 1055)

Read, not sent, as RESUME.md asked for a request with no host path of ours. `main.js` sends 35 only from
`connectInProcess`, which only `inProcessConnect` reaches, a global the shipped shell calls in TBA mode with the
in-process compiler's port and the host's hwnd. tblaunch has neither mode nor window, and a raw 35 would give an
out-of-process compiler a window that is not a TBA host's, with effects nothing here could check. TBA mode on the page
disables the build commands and Restart Compiler and adds a recovery path; it starts no save of its own, which leaves
the TBA host (Access, by the folders it opens) as the likely source of push 246 (PROTOCOL-verified.md 13).

## The webview-ide job: the first picture before the project opened, and a Stop not obeyed (2026-12-13)

Run `20261213-213340-39832-9100`: 148 of 156.
- `ck-proj-tblaunch-vs-real`: tblaunch's dark About was the IDE behind a "Please wait... 100.0%" box: `prepareSample`
  (`s5/shoot-lib.js`) took the first settled round (0 files, 7.4 s, before the page had read its command line:
  `GetCmdLine` and `LoadProjectMetaState` came at 12.0 and 12.8 s) as the project being open. It now waits for the page's
  own state (`projectReady`: tree has entries, `projectLoaded`, licence set, UI not locked, badge OPERATIONAL, no modal), as
  shoot_docs does.
- `ck-set-tblaunch` threw "the program would not end" in `debugReset` (the debug-menus setup's second F5 ran
  `Checks.WaitAWhile`, 60 s of `DoEvents`; then the compiler sent ~125 AddInRequest pushes and nothing for 41 s through three
  `tbDebug_Stop`; where it works the Stop ends it in ~1.8 s). The unit has no `--wire`, so which side lost the Stop is not
  known; after the change run `20261213-214157-29164-a564` passed 156 of 156. The next time it comes, a run of that unit with
  `--wire` shows it (RESUME's Next item 3).

## Root requests 17, 18 and 44 (2026-12-13, BETA 1055)

At the owner's word (44 ends the LLVM cache server every session shares; 17 and 18 start a process). The page sends 17 and 18
only through `root.Shell(command, muted)` and 44 only before a compiler restart.

**44 must not use Warden's `llvm-cache` service:** its holder (`hold.py`) exits 1 when its server goes away, so a 44 would
fail the service for every job on the machine. `wv-job.mjs s4b` has `--cache-lease` instead: a lease through
`tools/llvm-cache` for the run, its server's pid in `<out>/cache-server`. Scenario `llvmstop`: 44 answers code 0 at once and
ends the server within about 340 ms, the lease's holder still registered; with no server, the same answer.

Scenarios `shell` and `shellone` (a fence of 42 `cmd.exe /c exit 7`; the root channel is in order, so what precedes the
fence's lines is the request's; 17's reports come after its file and after the 32 behind it). Runs
`20261213-221527-35656-d5bd`, `20261213-221725-21540-4d9d`: 17 reports its process (249, 248, the console's `[SHELL]` lines,
`CreateProcess failed`), 18 reports nothing; neither is answered (PROTOCOL-verified.md section 13). **Open:** the capture
`shellone32-wire.sock` shows 16 pushes 249 all with 0 in the field `procs32` read as the name's length.

## Liveness R5 and R8, and R7's gap (2026-12-14, BETA 1055, contract 39)

The owner chose from `plan/PLAN-liveness.md`: R5 from StartCompiler's reply on, on the debugger connection tblaunch
already opens, not the plan's early connection (the load and the setup keep their limits, the connection order and
the F2 exception stay as they were); R8a with a fixed cap of 20,000 lines; R8b not built.

**R5.** `Session.twin`, `LvHbStart`, `LvHbProc`, `LvFrozenText`. A `threads` request every 250 ms (seq from 1000).
A sign of life is a frame on the debugger channel (`SMessage`) or 20 ms of CPU time gained by the compiler since the
baseline, which is taken again at the first tick after a frame. 1 s with neither, in a wait that sets `lvHbJudge`
(compile, licence for a build, the build's first wait, the wait for the Executing line, the run), is the verdict:
`lvFrozen`, the loop stopped, and each wait ends as its limit would, with the R5 text added to its message. A tick
500 ms late restarts the clock. The `llvm-stall` hook (R7's test) leaves R5 out of its run (its compiler goes on answering).
Test hooks `freeze-compile`, `freeze-build`, `freeze-run`; `experiments/r5-frozen/r5-check.mjs` in the landing job: the three
end in 1.17 to 1.26 s on win32 and win64; `--liveness off` waits out the limit; a healthy build and a run that sleeps 1.5 s
printing nothing end with no verdict. The check's project needs a second module of 2,000 functions (with one small module the
compile was done before the hook suspended the compiler). The heartbeat's replies move `buildReply.seq`, so
`phase2/json-same.mjs` masks `seq`.

**R8.** `ExeRun.twin`, `CountNewLines`: at each 150 ms step of the exe's wait, the bytes the exe added to its output file (at
most 4 MB a step) are read and their line feeds counted; at 20,000 the job is ended: exit 6, `exe.liveness` `{rule: "R8", ms,
baseline: "exe start", lines}`. The docs do not say what sharing `Open ... For Binary Access Write` asks for without a `Lock`
clause, so the sink tblaunch packs opens the file `Shared` (`Pack.twin`, both sinks) so that the read cannot make the exe's
own `Open` fail. `phase3/5a-exe-check.mjs` cases `flood` (about 4.4 s), `flood-off` (the 10 s limit) and `many` (19,999
lines, exit 0) pass 18 of 18 on both builds.

**R7's gap, 2 s to 10 s** (the owner chose a gap of 10 s). The run check's LLVM baselines failed every VBCCR18 batch.
`experiments/r7-llvm/vbccr-build.mjs` (`jobs/vbccr-build.job.json`, 60 s build limit, `--liveness off`, run
`20261214-012423-38396-f17f`): the 120-sample batch took 7.6 s (win32) and 6.7 s (win64) on its first build and 3.1 to 3.2 s
on the next two, with its largest gap between progress events 2.48 s and 3.49 s on the first; all 12 builds exit 0. So
contract 38's 2 s (from small projects, largest gap 428 ms) ended healthy builds, and the 10 s build limit holds for one such
build at a time but not for four sharing the cache server. Under the default limit (10 s from doBuild) the limit now ends a
stalled LLVM build first, and `BuildWait` no longer judges R7 once the limit has passed. `r7-check` runs its stall case with
`--build-timeout 30` (R7 at 10.05 to 10.09 s) and has a `stall-limit` case; landing `20261214-135448-51608-b694`.

**The run check's baselines for BETA 1055** (`phase3/3-run-check.mjs`):
- `--arch win64` once dropped the hidden fences a win64 sample calls (fixed); the docs repo builds a sample for win64 only
  when its fence says `arch=`.
- `--shard i/n` packs the selection as a whole run does and deals the batches, heaviest first, to the lightest shard;
  excluded samples and canaries are shard 1's. `phase3/merge-expect.mjs` joins the shards' files and refuses two that
  disagree; `tools/run-expect-job.mjs` writes `jobs/run-expect.job.json`. LLVM loops run in batches of 20
  (`15a-llvm-loop.mjs --batch`: a pass finds only the first death in a batch). `--stage-to <dir>` stages and stops.
- Run `20261214-010446-35804-55b8` (38.0): `phase3/exe-win32-1055.expect.json` 21 entries, `exe-win64-1055.expect.json` 10, each
  verified shard by shard but for `ClipboardAndArrays.md#7` (the machine's clipboard).
- Run `20261214-140648-19900-b42f` (39.0, LLVM, 1,344 s): `llvm-exe-win32-1055.expect.json` 154 entries and
  `llvm-exe-win64-1055.expect.json` 25. **2026-12-18:** the docs session gave VBCCR18 a 30 s build limit (`packageTimeouts`,
  docs `03d88ac5`); in every shard where VBCCR18 failed, its first batch, built while the other shards built theirs, went silent
  for 30 s, later batches took 7 to 13 s and the same samples passed when run again. So `run-expect` has `llvm-warm`
  (`phase3/llvm-warm.mjs`), which builds VBCCR18's largest batch once alone before the LLVM shards. Run
  `20261218-012946-36312-9603` (warm-up 8.9 and 8.1 s): win32 167 entries and 2 `buildFails` groups (a VBCCR18 batch silent
  for 30 s, one wnc-form sample at 10 s), win64 37 entries. **A lead, not narrowed:** several LLVM builds at once of a package
  the cache server has not built yet stall (RESUME.md, defects met). Shard 1's GdiPlus canary builds: the exclusion is the
  owner's on purpose.
- The docs tools' package cache is `%LOCALAPPDATA%\tb-twinserv` (docs `ff061109`; 18 of 43 trees lost their files on
  2026-12-17 from `%TEMP%`); 3-run-check reads it through the docs repo's `scripts/lib/twinserv-cache.mjs` and refuses a run
  (exit 2) when a package its batches or canaries embed is missing or incomplete.
- A batch whose errors are all inside an embedded package (Generics on win32: six TB0003 in WinDevLib) is never split, in
  `--exe` either; it is one `buildFails` group, named with the project's own name taken out. `exe-win32-1055.expect.json`'s five
  Generics `dies` entries became that group through `jobs/rebaseline.job.json` (run `20261218-021143-33580-6e0c`).
- Left: `Single.md#4` crashes now and then under LLVM (c0000005 at 0, then passes its rerun), and its batch-mates are then not
  run.

## The LLVM stall of a package's first builds at once, narrowed

2026-12-18, `jobs/llvm-stall.job.json` (`experiments/r7-llvm/stall-narrow.mjs`): VBCCR18's 120-sample batch, win32,
`tblaunch build --llvm` with the docs' `harness.json` and `--package VBCCR18` (its 30 s limit), installed 39.0,
compilers of BETA 1055. The cache server was BETA 1063's both times: the `llvm-cache` service starts the newest
install's server whatever `TB_BETA` says, and it served the 1055 compilers without a fault.

Each case builds copies of the batch whose VBCCR18 carries a salt (a public function returning a fresh GUID at the end
of `Common.bas`), meant to make the package cold for a server that has built it.

- **The salt does not make a build cold** (run `20261218-021405-26652-4db0`): the first build on a fresh server took 6.5 s in
  the build phase and 18.7 s of the server's CPU; every later build, salted or not, 1.2 to 4.2 s and about 0.3 s of CPU (one
  alone 1.3 s, four at once 3.1 to 4.2 s). The server seems to cache by procedure.
- **Several builds at once each do the first work** (`20261218-021642-4148-1653`, `--first 4`): 16.4 to 17.6 s each, 50 s of
  the server's CPU (one alone took 18.7 s), 104 to 143 progress events each, the largest gap 4.5 s. The work is not shared
  between builds that ask for it at once.
- **So it is not a hang here**: every build reported progress and passed. The run-expect failures (silence for 30 s) were not
  reproduced; the duplicated work under up to four LLVM shards on a busy machine is the likely cause (inferred). The warm-up
  (`llvm-warm`, one build alone before the shards) is the remedy, and stays.
- **The first work is the code a build brings** (`20261218-035238-30544-d501`, `llvmbuild`): four first builds at once took
  20 to 130 ms each, 0.1 s of server CPU in all. A fresh server costs nothing by itself; what four first builds repeat is
  compiling VBCCR18's procedures and the VB package parts they use.
- For twinBASIC: an inefficiency more than a defect. The LLVM cache server compiles the same procedures once for
  each build that asks for them at once, so the first builds of a fresh server are about four times the CPU when four
  arrive together.

## BETA 1063 re-check (contract 40)

2026-12-18, the owner's word: `jobs/beta-recheck.job.json --param beta=1063`, results in `out/recheck/1063/` (1059 and 1060
skipped). 1063 uses the LLVM cache server's registration pipe v6 as 1055 does. Lanes 0.21.1. List change `2da82bcb`
(CONTRACT section 1, Version 40, CHANGELOG 40.0).

**B1** (`20261218-153737-31360-36e4`, 93% load): 10 of 414 compares were tbbuild's exit 3 (its limit) against an answer from
tblaunch, as on 1055; rerun (`20261218-160006-45300-aeeb`) 20 of 20 same: **414 pairs, 411 same, 3 explained, 0 unexplained**.
**B2** (40.0; `20261218-160153-18172-9e2a`, 2,186 s): row-order 416 of 416, ws-check 537 of 537, handshake 55 of 55, flake-loop
0 timeouts, corpus 414 pairs 411 same 3 explained 0 unexplained, build-mode corpus 399 same, 6 explained, 9 unexplained
(112 guarded builds, 0 registry differences), np4 text checks 3 of 4 (the known early-publish note), folder-check 767 of 768
(`interface-extends-itself` win32, as on 1055). Landing `20261218-164617-20436-8575` 25 of 26 (`3-run` 1,501 of 1,501;
Generics' batch is a note: its embedded WinDevLib has six TB0003). webview-ide `20261218-165503-10888-a5b5` 156 of 156.
- **`buildReply.seq`, new on 1063:** the `doBuild` reply's `seq` (the compiler's count of messages sent) differs between two
  builds of one project; `folder-check`'s `normRun` now compares `buildReply` without it (`json-same` already did). The field
  is passed through as received.
- **The build-mode 9 unexplained:** the four known since 1042, 512-byte size units (Sample 1b, Sample 6 win32), and the IDE
  page's `[PACKAGE CHECK]` line in tbbuild's log (`VBCCR18 ... is available` on `_Standard EXE (+VBCCR)` win64, whose entry's
  regex still names the old folder "plus VBCCR v1.8"; `VBA_JSON 2.3.1.2` on Sample 27).
- **about-versions** (`20261218-165032-36412-8f5d`): About's border reaches 48 levels, the band's limit, on all three hosts.

**The run checks' baselines for 1063** (installed 40.0; `jobs/run-expect.job.json --param beta=1063`, run
`20261218-170521-29332-45b5`, 1,827 s): the exe files hold the same samples as 1055's; `llvm-exe-win32` 170 entries (106 dies,
64 mismatches) with Generics' group (5), `llvm-exe-win64` 37. The VBCCR18 batch that went silent on 1055 built (three samples
are entries of their own now). `run-expect` and `rebaseline` default to 1063.

**Not done:** no LLVM build mode of the corpus.

## Push 249's second field (2026-12-18, BETA 1063)

Scenario `p249` (unit `p249-32`; runs `20261218-192925-15032-5376`, `20261218-193013-49724-24de`): the field is the name's
length in bytes, the name being the command line as sent; it is 0, with no name, when the child had already ended, whatever
the program (such a child's 249 and 248 come within about 1 ms). Table in PROTOCOL-verified.md section 13, "Push 249
ProcessStarted's name". `probe/applayer.mjs` and `Codec.twin` still call the field `hasName`; renaming it would change what
`tblaunch decode` writes, which is put to the owner first.

## Safe Mode after real crashes (2026-12-18, BETA 1063)

Phase 4's Safe Mode criterion, measured with `projects/crash-compile` (the docs repo's `generic-array-type-argument-crash`,
c0000005 in the compile): scenarios `crashloop`, `crashbuild` of `s4b/scenario.js`, units `s4b-crashloop32`,
`s4b-crashbuild32/64`; runs `20261218-222301-9736-0fea`, `20261218-222401-34892-5d9e`. Opened on win32: 3 compilers crashed,
Safe Mode's compiler asked for 10.5 s and 13.0 s after the start, no compile settled; `--buildAndExit32` 3; `--buildAndExit64` 2.
- **The number of crashes is not fixed.** `autoRestartHistory` (four entries within 60 s) also counts the page's own
  start: two entries as it loads, with no connection made yet. On win32 the page then ended its first compiler itself,
  which emptied the list and left one entry; on win64 it did not, and the two stayed. So 3 crashes there, 2 here.
- **What the host sees** is `CreateCompilerInstance` with its third argument True. On win64 it came twice: the first
  Safe Mode compiler was ended by the page at once, and another started. A person who picks `nocompile` in the
  toolbar's list sends the same call (`s4b-safe32`), with no crash before it: there the page ended the compiler
  itself. A crashed compiler has exited by itself ("its last connection closed, and it has exited"); the last crash
  can read "the page ends it", since the page's taskkill can come first.
- **With `--buildAndExit32/64` the page hangs in Safe Mode.** It sends `doBuild` to Safe Mode's compiler too, which
  does not answer (10 s watched), and the page calls `Exit` only on push BuildCompleted: it stays at "Please wait...
  100.0%". So tblaunch runs for ever, or ends with exit 0 when `--exit-after` is given. The same hang as the filed
  behaviour for a build that fails (the docs repo's `build-and-exit-silent`).
- `events-check.mjs` had no rule for a build whose compiler ended before it answered; it has one now.

## Contract 41: an unattended build ends, and scripts hear of Safe Mode (2026-12-18, BETA 1063)

**Code.** `HostOpts.UnattendedBuild`: `--buildAndExit32/64` with no script. `HostState.StartCompiler` sees Safe Mode (a
main compiler with `noCompile`): an unattended build starts none and ends with exit 8, and a script gets `safeMode`.
`crashed` is not a count of crashes, since the page's count varies: it is whether the page replaced a main compiler it
had not ended (`mainPid` still set), or ended one that had already exited, in the last 60 s. `RelayEvents.BuildEvent`
ends an unattended build whose verdict is not `built` (exit 5). `HostForm.EndUnattended` ends the run on a timer, since
both are called from inside a callback.

**LLVM refusals.** A build with a procedure LLVM refused writes its exe, and the page may call `Exit` for it before or
after the build's answer is read. Both ways give 5: `HostForm`'s exit looks at `BuildLogRule.LogRefusals` too.

**Checks**, units of `jobs/webview-ide.job.json` (run `20261218-223347-53216-5c3d`, 18 of 18): `s4b-ua-built32/64` (exit
0), `-failed32/64` (5), `-llvm32` (5, the exe written; `projects/llvm-refused`, the docs repo's
`udt-method-assign-me-codegen` with `+llvm`), `-safe32/64` (8, no exe). Each must end by itself, not by
`--exit-after`. `s4b-crashloop32` and `s4b-crashbuild32/64` check `crashed: true`, `s4b-safe32/64` `crashed: false`.

**Left as it was:** `--exit-after` gives exit 0 when it ends an unattended build that has not finished.

## Contract 42: the docs tools' two options, and every docs lane (2026-12-18 and 19, BETA 1063)

**Code.** `HostOpts.ParseArgs` takes `--no-save-ide-settings` and `--no-update-recent-files` into `PassOn`, which
`GetCmdLine` gives the page, and the first sets `NoSave`.

**Checks.** `jobs/docs-lanes.job.json` runs the docs repo's IDE and add-in lanes on the shipped IDE and on tblaunch, through a
stand-in `twinBASIC.exe`. plan/PLAN-phase4-lanes.md has each difference and its cause.

**The shipped shell's browser arguments** are `--disable-features=msEnhancedTrackingPreventionEnabled
--disable-web-security` (the `browser` step of `experiments/docs-lanes/lanes-job.mjs`, from its msedgewebview2's command
line). tblaunch gives none, and its page cannot read another origin's answer.

## Contract 43: the shipped shell's browser arguments, and unsaved state read back (2026-12-19, BETA 1063)

**Code.** `HostForm.SHELL_BROWSER_ARGS`, given to the IDE's WebView2 without `--script`. With it the script's page would
get them too, since the two share one browser process. `IdeSettings.unsaved` keeps what `--no-save` did not write, by
section and key, and `GetS` looks there first; the recent projects and the keys of `--default-settings` are as before.

**Checks.** `default-state-check` reads a saved project state back under `--no-save` (kept) and `--default-settings`
(absent). The `browser` units of `jobs/docs-lanes.job.json` check the browser's command line and a cross-origin fetch.

**Three jobs started at once wait for one checkout,** and Drover's 30-minute wait limit ended two of them before they
began: start the next job when the one before it has ended.

## Contract 44: boxes, links, and tblaunch as twinBASIC.exe (2026-12-19, BETA 1063)

**What the shipped IDE does** is in plan/CONTRACT-44-draft.md (removed; in git) (`jobs/drop-in-probe.job.json`).

**Code.** `HostBox` has the boxes; `HostState.MissingForStart` and `NoCompiler` and `HostForm.StartFailed` use it. A
compiler's box goes through `HostFiles.Later`, after the page has its 0. `HostForm.Form_Load` shows a start's box at once:
its message loop can make the WebView2 ready, so `WebView_Ready` does nothing once `failedText` is set. `HostApp.LinkOf`
reads the page's link command, and `ShellExecuteW` runs inside the host call, as the file dialogs do. `HostOpts.IsTheIde`
is the name rule: `Launcher.Main`, `ParseArgs`, `StateGuard`, `LogLine` and `FindInstall` ask it. `StateGuard` takes a
handle of `FILE_TYPE_UNKNOWN` for no standard output. `SaveWindow` waits for `placed`: before, a failed start saved the
form's default rectangle.

**Not boxed:** a mistake in the command line. As a windowed `twinBASIC.exe` it is exit 2 with a message on standard error
only, which a person who started it from an icon does not see.

**Checks.** `experiments/webview-ide/ide-boxes.mjs`, units `s4b-boxes32`, `-boxes64` and `s4b-as-ide` of the webview-ide
job. The docs lanes (`20261219-023821-42116-2df0`, kept in `out/docs-lanes-run5/`) ran the windowed build itself in place of the
stand-in: 803 passed, 8 failed, 7 skipped; the shipped IDE 808, 3 and 7. The 8: B2, B3, B4, B6, B7, C3, and `symbols` and
one of `break-into`, which fail on the shipped IDE as well. B5 is closed. `help-offline` started on neither (the docs
site's build was old). By hand, the owner, 2026-12-19, on the installed 44.0 as the
`twinBASIC.exe` of a copy of the install: it starts from its icon and works, and the links open in the browser.

## Push 236 before the log (2026-12-19, BETA 1063)

**The fault.** Root push 236 (BuildCompleted) comes on the root connection and the build's log on the debugger's, so a busy
machine can read the push first. `BuildCheck` ended the build's wait on it; a `run` then found no success line and gave
exit 2 with "the build started and reported nothing for 10 s" (19 ms after doBuild in `20261219-030351-29376-006a`, `exe-check`
`t32/error`; `t64/many` in `20261219-014313-31372-db95` fits it). A `build` read on for `PUSH_SETTLE_MS` (250 ms), which
hid it but for a later line.

**The fix.** `bLogEnded`: the log has its verdict line (the linker's success, a package's `[BUILD] successful.`, or
`[BUILD] failed`). The push ends the wait only with it; the doBuild reply, which follows the log on its own connection,
ends it as before, and so does the build limit.

**The check.** `TBLAUNCH_TEST_END_COMPILER=early-push` takes the push as read at `[BUILD] Starting...`; the case `early-push` of
`phase3/5a-exe-check.mjs`. Without the fix both architectures failed with the message above.

## Contract 45: the WEBPAGE panel (2026-12-19, BETA 1063)

**What the shipped IDE does,** and the design, are in plan/CONTRACT-45-draft.md (removed; in git) (`jobs/webpage-panel-probe.job.json`). The
shipped panel's site swallows F5: it neither reloads nor reaches the IDE (the owner, by hand, 2026-12-19), so the browser's
own keys are off there. With any other part of the panel focused, F5 reaches the IDE.

**Code.** `WebPanel` keeps what the page asks for and does the work from `HostFiles.Later`; `HostForm`'s control `Panel`
passes it its events. The vendored WebView2 control has `DeferCreation` and `CreateNow`: without them its browser starts with
its window. Positions are the page's exact numbers times the scale, rounded once (the shell rounds twice). A second set of
browser arguments cannot share a profile, so with `WEBVIEW2_USER_DATA_FOLDER` (the docs tools') the panel gets the IDE
page's. `TBLAUNCH_TEST_PANEL_SHOT=fail|never` is the check's: a capture that fails, or gives no result.

**A race in the IDE's page:** when something covers the panel and goes within about 50 ms of the picture's arrival, the page's
timer hides the site though nothing covers it, and it stays hidden until the panel is covered and uncovered again. The
timer is not cancelled on uncovering. Seen under tblaunch only; the code is the shipped page's.

**Checks.** `experiments/webview-ide/web-panel.mjs`, units `s4b-webpanel*`, `s4b-webshots*` and `s4b-webshared*` of the
webview-ide job. The docs lanes on tblaunch: 803 passed, 8 failed, 7 skipped (`20261219-154519-45756-1fec`, kept in
`out/docs-lanes-run7/`), 44.0's counts and lanes, the 8 the same but for `break-into`'s one. `help-offline` still does not start.
By hand, the owner, 2026-12-19, on the installed 45.0: the panel works, and behaves as the shipped IDE's.

## Contract 46: the annoyances (2026-12-19, BETA 1063)

**What the shipped IDE does,** and the design, are in plan/CONTRACT-46-draft.md (removed; in git) (`jobs/annoyances-probe.job.json`).

**Code.** `HostState.ChooseVariant` picks a main compiler's variant from the settings of the project the page announced
(`NextProject`), and `HostForm`'s action `variant` sets the page's two flags to it. `HostApp.ReadProjectSettings` reads a
package with `Container`, and only what that refuses goes to the `settings` verb. `HostDialogs` follows `HostBox.Wanted`.

**The page's restart history.** `autoRestartHistory` gets two entries as the page loads, with no compiler yet. The refusal
used to clear them, leaving one. With the refusal gone Safe Mode came after 2 crashes instead of 3, so the action also sets
the list to one entry. `s4b-crashloop32` now asserts 3. On win64 nothing was refused for LAA, so there the page's LAA flag is
left alone, and with it the history. With no project open the page has no compiler at all (`s4b-start32`).

**What it saves.** The first compiler, its refusal and its end took 0.56 s in `ck-cm-tblaunch` (45.0); they are gone. A user
package's settings take about 1 ms to read (`s4b-packages32`); the one damaged package there, through the verb, took 467 ms.
The docs tools open a project from the menu with the page's `OpenProject` replaced and `--no-update-recent-files`, so
nothing is announced and that open still has its refusal: `troubleshooting-missing`'s test of the missing variant passes.

**Checks.** Units `s4b-variant*`, `s4b-start32`, `s4b-dialog32`, `s4b-packages*`. Dialogs under `--buildAndExit32/64` follow the
same rule and have no check of their own. `s4b-boxes32` and `-64` removed the variant no longer started, and pass with the one
HelloWorld needs removed (`20261219-171852-28900-5fcd`). The docs lanes on tblaunch: 800 passed, 7 skipped
(`20261219-170458-33520-45f1`, kept in `out/docs-lanes-run8/`), where 45.0 had 803 and 7. What differs:

- `projects-import-crash`: the page still said "Please wait... 5%" 3 s after the compiler's restart, the lane's fixed wait.
  Then 6 of 6 passed on both programs (`20261219-174530-38712-9d44`, `out/docs-lanes-run9/`): the load of the full run.
- `break-into`: "the package's file did not open" after a break. It fails by chance: 4 of 14 runs on 46
  (`20261219-175036-19392-d354`), 5 of 14 on the installed 45.0 (`20261219-175036-47180-72ba`), 1 of 6 on the shipped IDE.
  `docs-lanes` has the param `exe` for such a comparison.

## Protocol work that needs no add-in, and small checks (2026-12-19, BETA 1063)

tblaunch is unchanged: 46.0.

**Protocol** (PROTOCOL-verified.md 13 has the findings; jobs/protocol.job.json, units `lbproto32`, `exportv32`, `silent32`,
`ippb32`, `desclose32`, all pass in `20261219-183810-16196-7e51`): liveBackup's frames, 14's `i`, the unanswered requests, a property's
drop-down list, `-7`. `probe/applayer.mjs` decodes liveBackup's ids, codes and ops. `projects/form-ocx` is the form project with five
ActiveX libraries and `ListControl`, a user control that implements `IPerPropertyBrowsing`. Its methods are Subs that raise,
because a class cannot implement a `[PreserveSig]` function (the docs repo's `bugs/preservesig-implements`).

**Can a WebView2 process outlive tblaunch?** No. `experiments/webview-ide/wv-outlive.mjs` starts the installed 46.0 in no job and
watches the processes with its profile on their command line (6 each time): the last was gone 248 ms after tblaunch with
`--exit-after`, 606 ms with its window closed, 1,196 ms with TerminateProcess on tblaunch alone (jobs/small-checks.job.json, units
`wv-*`, `20261219-184221-12564-8eaf`; once each, on a busy machine). The runner's and the WEBPAGE panel's profiles were not tried.

**`exe-check`'s flood cases** wrote a line to a call, each of which opens the output file, so a busy machine did not reach 20,000 in
the 10 s limit. They write 999 lines one by one and the rest 1,000 to a call, and `flood` stops at 30,000 and waits; R8 counts
line feeds, whatever wrote them. 20 of 20 with all 12 lanes in use (`20261219-183810-15268-e24a`), `flood` in 2.2 s (4.4 s before).

**`reset-check`** (the offline job) had failed since contract 39 over `lvHbTimer`, wrongly: `ResetState` calls `LvHbStop`, which clears
it. The tool now follows a Sub named in its `through`, and fails if the reset no longer calls it.

**`3-run-check`** could pass with nothing run: `--only` matching no page, and under `--no-bisect` with no baseline a batch that ended
before its first sample began. They are exit 2 and exit 1 now. `--ids <regex>` picks samples by id; `--only` reads the page's path.

**`Single.md#4` under LLVM** is no longer now and then. `experiments/r7-llvm/sample-repeat.mjs` (units `llvm-*` of the small-checks job) runs the
Data-Types pages again and again:

- Win32 exe, the pages without `Single.md#1`: `#4` ends the exe in 9 of 9 builds, `Overflow` unhandled, c0000005. With `#1` there, `#1`
  dies the same way and `#4` is never reached. In the compiler's own process round 1 ran to the end and 2 to 9 died.
- `#4` alone, and with `Double.md#7` (an overflow LLVM code does not raise, twinbasic/twinbasic#2477): passes, 4 of 4 each. Without
  `Double.md#7` and `Single.md#1` it still dies, 4 of 4. So that overflow is not its cause.
- Narrowed by 3-run-check (unit `llvm-narrow`): 16 samples, `Integer.md#5`, `Long.md#1-4` and `#6`, `LongLong.md#1-5`, `LongPtr.md#1`,
  `Object.md#1` and `#3`, `Single.md#2` and `#4`; the parts it tried run clean. Both samples that die compare `Single` values. That
  something adds up from sample to sample (the x87 stack, say) is a guess, not tested.

## 46.1: the empty code editor, and the pictures without the GPU (2026-12-19, BETA 1063)

**The pictures.** shoot_docs draws its pages with `--disable-gpu` since 2026-12-14 and the runner scripts did not.
`jobs/gpu-probe.job.json` (nine setups, 80 pictures a host, three runs alike): on the shipped IDE 67 differ from the docs files with
the GPU and none without (53 equal, 26 within noise, 1 with no docs file). `wv-job.mjs`'s `run` and `oracle` give it now, through
`LR_BROWSER_ARGS`: WebView2 adds `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` to the arguments the host gives, so tblaunch is unchanged in that.

**The editor.** Under tblaunch three dark tree icons still differed, the same each time (`jobs/icon-raster.job.json`): not the
image, its decoding, the geometry, a stale raster, the window's size, the background or the browser's arguments. The page had 27
compositor layers where the shipped IDE's has 5: the empty code editor showed, and its canvases put the Project Explorer in a layer
of its own, which blends the icons' edges otherwise. The page hides that editor (`hideMonaco`) when it closes a project, and on the
shipped IDE it closes the one a compiler refused for its LAA. Since contract 46 nothing is refused, so `HostForm`'s action `variant`
calls `hideMonaco` once the page has made the editor, unless a file is open. `s4b-variant*` asserts it after a load, a restart and
each Open Project.

**Checks.** webview-ide `20261219-202451-38528-b12b`: of 519 results 333 equal the docs file, 177 are within noise, 6
differ (About, on every host) and 3 have no docs file.

**The release's notices.** `pack-stripped.mjs --banner tools/release-banner.txt`, given by `build.mjs`: 57 files of the stripped pack start
with it, and none of `Packages/`, `Sources/Impexp` or `Sources/Broker` (`--no-banner`, from tBLaunch.json's files outside this repository).

## The control channel's pipe (Phase 6, step 1)

2026-12-19. The probe of plan/PLAN-phase6-channel.md's transport: `experiments/control-pipe/src` (`Control.twin`, the module proposed,
under the runtime's message loop with a form loaded and never shown, as `ide` has it), its driver `control-pipe.mjs`, and
`jobs/control-pipe.job.json`. No WebView2 is in it. tblaunch's sources are unchanged. Runs `20261219-212729-580-4efc` and `20261219-212812-53152-4e47` (all 10 units).

| | win32 and win64 |
|---|---|
| a round trip, 1,000 of them | median 0.1 ms, p99 0.4 to 1.7, most 18 |
| 100 MB each way at once, lines of 1 KB, 64 KB and 1 MB | every line as sent; 56 to 94 MB/s in 1 KB lines, 98 to 166 in longer ones |
| a client that does not read for 3 s while 100 MB wait for it | nothing lost, and the message loop not held up |
| a client that never reads again | the connection ends at the cap |
| a main thread busy for 2 s | the client's 50 MB stay with the client |
| a client that closes, is killed, or goes in the middle of 200 MB | the program ends within 60 ms |
| a second client; a name in use; no client in time; a line over the limit | refused, or ended, as the plan has it |
| 5 MB, then a last line, then the end: 20 times each | the last line always arrived |

- **The pipe is this user's only:** `D:P(A;;GA;;;<SID>)`, read back from Windows as `FA` for that one SID. Another user's attempt was not made.
- **A name in use is error 231** (ERROR_PIPE_BUSY), not 5, when the pipe that has it allows one instance, as ours does. The first
  run's failure, on both.
- **The timer's share.** Windows gives a posted message before a timer, a paint or a key. So the main thread gives the reader its
  blocks back freely for 50 ms, then only from a 15 ms timer. A 10 ms timer then waited 63 to 121 ms at most under data each way,
  and 17 to 40 ms with none.
- **Not explained: one long wait in each program of the first run**, 544 ms (win32) and 615 ms (win64), in different cases. The probe did not
  yet say what the main thread was doing. It has since (its CPU time in the longest gap, and the longest handler), and in two runs no gap
  passed 121 ms and no handler 12 ms. The two programs ran side by side, so a pause of the whole machine is likely, and not shown. Look
  at `gap ... cpu ... longest` if one comes again.

## Contract 47: `ide --control` (Phase 6, step 2)

2026-12-19, BETA 1063. Built as plan/CONTRACT-47-draft.md (removed; in git) has it. `Control.twin` is the probe's module, moved here, and the probe is built
with it (`experiments/control-pipe/src/tBLaunch.json`): its 10 units pass (`20261219-215558-29312-e2f7`).

- **The modules.** `Ide/IdeOps.twin` has what a script and a client both do (`cdp`, `subscribe`, `log`, `window`, `answerDialog`) and
  the events both get, and answers the one there is. `Ide/Runner.twin` keeps the script's, `Ide/IdeControl.twin` has the channel's.
- **The question left open in the draft: yes.** A script put in with `Page.addScriptToEvaluateOnNewDocument` before `load` runs before the
  page's own: the document is `loading`, with no `hostAppObject` yet. On win32, win64 and as `twinBASIC.exe`.
- **Two additions to `Control.twin`.** After a line that is too long the client can still be sent `exiting` (a channel that ended for another
  reason sends nothing). And `CtlConnected` says that a client is there before its message was handled, so that a start that
  fails then still sends `hello` and `exiting`; that path has no check, since no client can be made to connect in that moment.
- **One word more than the draft:** a name that starts with `-` is refused, as `--wire`'s is, since it is an option where the name should be.

**A crashed page is reported late.** After `Page.crash` the renderer process lives on, and WebView2 raises ProcessFailed only once it
has gone: after 1.8 to 9.7 s in 4 of 14 runs, and in the other 10 not within the 11 to 12 s that the probe waited; one job's check waited 30 s in vain
(`jobs/control-crash.job.json`, `20261219-221037-12308-7856`). The browser's crash reporter holding the process is likely, and not shown. tblaunch
ends within 1 ms of the event, for a script as for a client. A client that must know sooner could subscribe to
`Inspector.targetCrashed` (not tried). The check ends the renderer process itself, which WebView2 reports at once.

**Checks** (`experiments/webview-ide/control.mjs`, the set `control` of the webview-ide job, through `tools/tb-control.mjs`): every operation,
event and kind of error, each way a run ends with its exit code, its last line and its children gone, the limits, a name in use, and one
project opened by a script and through the channel (the same events and page text). Not checked: `modelStopped` over the channel, which needs a fault
in the event model. Landing 26 of 26 (`20261219-215558-46740-c822`). The whole webview-ide job 189 of 191 (`20261219-215558-11544-6808`): every
unit from before passed, and the two that failed were the check of the crashed page above. Corrected, the set passes, 11 of 11
(`20261219-221233-4240-01cd`).

## The docs lanes on the control channel (Phase 6, step 3)

2026-12-19, BETA 1063, tblaunch 47.0 as installed, win32 and win64. **The docs repo's `watches` lane passes over the channel, its five tests**
(`jobs/control-lanes.job.json`, `20261219-222625-6708-8b08`): Phase 6's criterion. No port is open, and there is no scratch copy: the docs repo's
runner, test and lane class run as they are. `experiments/docs-lanes/control-hook.mjs` is preloaded, and gives the lane class (`tb-lane.mjs`)
another `launchIde` and `attachIde`, `control-ide.mjs`'s; the rest of `tb-ide.mjs`, `waitForCompile` included, is the docs repo's.

- **What a lane needs of a connection:** `send`, `evaluate`, `on`, `close`, and what `attachIde` adds: `dialogs`, `pageBlocked` and `wire`
  (`watchCompiles`, which reads the page's sockets from the `Network` events). The channel gives all of it, with no change to the contract.
- **What `load` saves:** the script that makes the IDE's settings the defaults is there before the page, so the docs repo's second
  connection, its race for the page and its reload are not needed. The script's marker was there at the first load in all 36 starts.
- **Ten more IDE lanes pass the same way**, on both (`20261219-222650-19176-6372`): `breakpoints`, `debugger`, `export`, `packages`, `code-editor`,
  `console-space`, `object-browser`, `forms`, `hover-values`, `break-into`. The others, and the add-in lanes, were not run over the channel.

## A compiler kept open: the probe behind `serve` (Phase 6, step 4)

2026-12-19, BETA 1063, win32 and win64. `experiments/serve-probe` adds `SessionPart.twin` to a copy of tblaunch's sources, which then
carries out a file of steps (edits, builds and runs, debugger requests) after its first compile, in the same compiler, with no IDE.
tblaunch's own sources are unchanged. `jobs/serve-probe.job.json`, 11 of 11 units (`20261219-225653-26704-35cc`). An edit's rows are
compared with the installed tblaunch's `compile` of the same texts on disk, a run's lines with its `run`.

**It works, so `serve` is worth building.**

| | from the edit to its rows | builds |
|---|---|---|
| `projects/serve1` (three small files) | median about 20 ms; 24 under `system-load`, at most 69 | 6 to 20 ms, the procedure's run included |
| tblaunch's own sources (83 files published), win32 | 121 to 148 ms, at most 176; its open took 1,231 ms | 109 to 165 ms |

- **An edit** is one `didChangeV2` with the whole text, to a file that was never opened or read. All 16 kinds tried gave the right rows:
  an error in another file, a generic's body, an empty file, non-ASCII text, a version lower than the last among them. Nothing is written to disk.
- **An edit that changes nothing** starts a compile and is answered like any other, even with the same text and version.
- **Of several edits of one file at once, only the last is sure of an answer:** two at once gave one reply, the second's. Replies for
  different files come in any order. So the wait is for the last edit of each file, by its id.
- **The rule for done:** those replies, then the settle of contract 25 (every thread of the compiler waiting, then nothing unread). Right
  in 400 of 400 edits under `system-load`, each watched 100 ms longer, and in 3,840 of 3,840 of the long runs, which were not watched.
  No diagnostics came late.
- **A `compilationStarted` must not be waited for, nor counted on:** once it was read 1.3 ms after the rule had said done, its compile's
  diagnostics already read (`20261219-225343-48120-4309`): an idle compiler can hold it, as it can the `threads` reply. So the page's rule, every
  source since the latest start, would have waited for ever there.
- **A build of text never saved** has that text: the exe, run, says so, and so does the compiler's own run. The exe differs from one built from disk in
  about 2,000 bytes, and so do two built from disk.
- **A second run with no edit between keeps the first one's module variables.** An edit, the same text again included, gives fresh ones. So
  `serve` sends a file's text again before a `run` that follows a run with no edit between. Whether the IDE does the same was not looked at.
- **After an unhandled error the main thread stays stopped:** the next `doBuild` is answered only by the line `ERROR: main thread is busy.`, and
  the wait runs to its limit. `terminate {threadId:-1}` ends the run (the variables stay); `terminateMainThreadIfBusy` does not; an edit does
  both. Sending the text again before the run covers this too. `End` leaves nothing behind.
- **The compiler grows, and does not slow down.** 1,920 edits and 40 builds took win32 from 375 to 565 MB and win64 from 2,359 to 2,605; the
  handles and the times stayed level. With tblaunch's sources, 32 edits and 4 builds took it from 437 to 526 MB, about 2.5 MB a step: a
  win32 compiler would reach 2 GB after some 600. So `serve` should report the compiler's memory, or open the project again past a limit.

**Not checked:** a run stopped at its time limit; hours of use (the long runs took under a minute); the large project's rows against a compile from
disk (they were compared with one another and with its open). The rest of what was left then is in the next section.

## A compiler kept open: LLVM, a running procedure, line feeds, a form, a DLL

2026-12-19, BETA 1063, win32 and win64: the five further steps of the probe, the groups `llvm`, `busy`, `lf`, `form` and `dll` of
`experiments/serve-probe/serve-probe.mjs` (`jobs/serve-probe.job.json`, set `more`; the whole job passed,
25 of 25 units, `20261219-231949-51932-75a0`). Every edit's rows, and every build's exit code, message, lines and
exe, are compared with the installed tblaunch 47.0 on the same texts on disk.

- **LLVM builds work in a compiler kept open:** text never saved, after an error, after a build LLVM refused, and ten more in a row. They took 8 to
  240 ms, the procedure's run included. **An attribute that an edit adds** (`[CompilerOptions("+llvm")]`) takes effect with the next build: the
  procedure's `Debug.Assert` condition is no longer evaluated, and is again once the attribute is taken out. Such a build sent no progress
  event, so rule R7 has nothing to go by there. On win64 the exe of one text is 30,208 or 30,720 bytes from one build to the next, from disk too.
- **The `build` verb does wait for a `[RunAfterBuild]` procedure,** against what CONTRACT.md 2.2 said until now: push 236 and the `evaluate` response come only
  after the procedure has ended. A loop of 1.5 s kept `build` for 1.8 s. One that outlives the build limit is cut off there, and the result is exit 0
  with no note (47.0, a loop of 6 s and a limit of 3 s). The `[BUILD] Executing` line comes within 20 ms of `doBuild`, so a build that does
  not wait can end there.
- **An edit ends a procedure that is running,** whichever file it edits, and whether the loop calls `DoEvents`, sleeps or does neither: the compiler
  writes `[EDIT & CONTINUE] not yet supported.  Aborting.`, and the edit's rows come as usual, 33 to 87 ms after it. The next build is right.
- **A second `doBuild` while one runs** gets only `ERROR: main thread is busy.`, and the procedure goes on to its end.
- **`terminate`** sent 300 ms into the loop ends it within 33 ms, in all three kinds. Sent within a millisecond of the Executing line it is answered and
  ends nothing, or leaves the loop with no `DoEvents` stopped as at a breakpoint: it came before the procedure had begun.
- **An edit with bare line feeds is misread.** Rows have the wrong lines (7 for 4), a line continued with `_` is an error, and a build fails with a
  codegen error. From disk the same text is right, since `impexp` gives each such line feed its return as it packs a folder, in `.twin`, `.bas` and `.cls`
  files. With the same done to an edit's text, every row and build is the disk's. A lone carriage return is read as a line end, and needs nothing.
- **A form is edited like any other file,** its `.tbform` too, with or without returns: a new caption and a new text box were in the next build's exe,
  and code that names the text box compiled. The contract's `sources` does not list form files.
- **An ActiveX DLL builds again and again,** its type library with the members of the latest text. Nothing was registered. It differs from the one
  built from disk in the library too, in up to about 190 bytes; what they are was not looked at, nor whether two from disk differ there.

**Not checked:** a procedure stuck in a call that does not return, such as a message box, when an edit comes; `.tbcontrol` files.

## r7-check: a build stopped too late

2026-12-19, BETA 1063. `r7-check`'s `stall-limit` and `stall-off` ended with exit 0 on a full machine, once on win32 (`20261219-202451-13672-a795`) and
once on win64 (`20261219-233438-15700-6ed6`), where the hook `llvm-stall` should have stopped the compiler in its build. `jobs/stall-cause.job.json`:

- **Not the cache:** a build whose code the LLVM cache server had already was stopped in time in 24 of 24 runs, as one of new code was, and so were
  32 of 32 under `system-load` (`20261219-233911-52828-b0a0`, `20261219-234346-45196-f8d2`).
- **tblaunch read the first progress event after the build was over.** A changed copy that takes that event 500 ms late gives the same picture in 20 of
  20 runs (`20261219-234605-12428-9355`): exit 0, about 7.3 s, the file written, and the note that the compiler did not end within 5 s of Shutdown, since
  it was suspended only then. A small build takes about 120 ms, so a pause that long is enough. A larger project is no cure: cached, it is as fast.
- **The check runs such a case again,** at most three times in all, and says so. A compiler stopped in time writes no file, so a rule that does not end
  the build is not taken for this.

That the two failures were this is inferred from their times and exit codes; their JSON was not kept.

`json-same` leaves a run's `buildPush` out of the comparison since the same day: the run ends at its sentinel, and push 236 is read before that or not, in
either build (the difference came both ways round). A build's is still compared.

## Contract 48: `serve`

2026-12-20, BETA 1063, win32 and win64. `tblaunch serve` (CONTRACT.md 2.10) as drafted in plan/CONTRACT-48-draft.md (removed; in git). `jobs/serve.job.json`,
checks in `tests/serve/serve-check.mjs`: 42 of 42 units (`20261220-153305-55972-9c32`), four of them under `system-load`, and the landing job 26 of 26
(`20261220-153305-39036-dc12`), on the same sources.

**How it is built.**

- **A request is taken in the window message that brought it, and carried out in `CmdServe`'s own loop.** Inside the message, no further line would be
  handed over until the request was done (`Control.GotData`), so neither `close` nor `busy` could work. `Take` answers `status` and refuses; the rest waits for
  the loop.
- **`close`, `quit` and the end of the input end a request through `sFail`**, which every wait already obeys. The handshake has a wait of its own, with no
  message loop: with `Proc.WaitPumps` it takes the channel's messages too. Not interrupted: Shutdown (at most 5 s), packing, and a cache server's start.
- **Between two requests the phase is PH_OPEN**: everything is read and nothing is waited for. Only R1's crash line (its colour and its start) counts there,
  since a procedure nobody waits for may print any words.
- **The loaded text of a file comes from the compiler**, by the fs channel's request 1, the first time the file is edited. It still has the loaded text after an
  edit. `edited` is worked out from it, and a file never edited can be sent again.
- **Of several edits of one file only the last is sent**, so each edit sent has an answer.
- **Standard input and output** are Control.twin's second way in. A pipe among them is used with an OVERLAPPED, which a handle of either kind takes. After the
  end of the input the answers still go out, so `mute` does not follow it, as it does for a pipe whose client has gone.

**What the checks found.**

| | |
|---|---|
| the corpus: the samples and the docs repo's bugs/, 206 projects on each architecture, opened one after another, 51 or 52 to a program | every one gives `compile`'s exit, rows, counts and crash files |
| 1,998 edits and 41 runs in one compiler | all right; median 27 ms from the request to the rows, at most 125; win32 grew from 379 to 577 MB, win64 from 2,359 to 2,619 |
| edits of tblaunch's own sources | `compile`'s rows; median 176 to 222 ms from run to run |
| `close`, `quit` and the end of the input, idle and in each phase from the handshake to a run | answered within 36 ms, under load too; nothing left running |
| a crash, a spin, a frozen and a killed compiler, in an open, an edit, a build, a run and between two requests | the state `ended`, and the next `open` works |

Found by them and mended before the first install: the last answer and `exiting` were lost at the end of the input; and a run cut off at its limit, or by R5, had
exit 0, since with no wrapper nothing had said that the procedure had not returned (it is exit 5 now, as `run` gives for a folder); and a compiler frozen while a
file's loaded text was asked for was waited for up to the compile limit (rule R5 judges that wait now).

**After a build that LLVM refused, the compiler does not last.** A refused `run` or `build`, then an edit to right code and a run, again and again in one
compiler: in 91 of 160 rounds something went wrong, on win32 and win64 alike, with a `NATIVE EXCEPTION: ACCESS_VIOLATION` line at address 0 or
`0x200000000` some time later, in the next edit, the next run, or between two. The same texts only edited in, and never built: none in 200 rounds
(`jobs/serve.job.json`, units `refused-*`; `20261220-002109-42712-83db` and the run after it). The probe of step 4 had tried one refusal on each
architecture, and had called it safe. So `serve` ends the compiler after a refusal, always, and says `failed`. Why the compiler does it was not looked at.

**Not checked:** a procedure stuck in a message box; `.tbcontrol` files; a project on a network path.

## A compiler started ahead, for `serve`

2026-12-20, BETA 1063, win32 and win64: step 6 of plan/PLAN-phase6-channel.md. `jobs/serve-ahead.job.json`, a changed copy of 48.0 that starts a spare
compiler of the variant last used after each `open` and takes it for the next one, beside the same program without it, opens in pairs. 12 of 12 units
(`20261220-161409-23360-2694`); the first run (`20261220-161036-41244-1d6c`) ran four units at once in place of eight, so its times are the lower ones. Its
units failed only by the probe's own check of the opens with no gap, which named the wrong spare; its times with no gap are not used.

| medians, ms | an open without | with | saved, pair by pair |
|---|---|---|---|
| small projects and the EXE template, 0.5 s between opens, four units at once | 834 to 906 | 629 to 714 | 162 to 220 |
| the same, eight at once | 1,416 to 1,591 | 963 to 1,188 | 213 to 440 |
| tblaunch's own sources, four at once / eight at once | 1,393 to 1,410 / 2,081 to 2,187 | 1,127 to 1,185 / 1,820 to 2,027 | 206 to 284 / 117 to 392 |
| `serve1` under `system-load` | 1,811 and 1,953 | 1,522 and 1,613 | 201 and 451 |
| small projects and the template, no gap between opens, eight at once | 1,116 to 1,506 | 1,223 to 1,347 | not in pairs: from 159 less to 107 more |

- **What goes is the start, 203 to 237 ms with four at once, down to 10 to 19.** The rest, loading the project and its packages, is 570 to 650 ms and stays.
- **With no gap the spare is not ready**: it is started when the open's answer goes out, and takes its processor time from that same open.
- **The spare waits with 179 MB of private memory on win32 and 2,148 MB on win64** (working set 53 and 60 MB).
- The spare fits only the next project of the same variant (architecture, DEP, large addresses); no other case was tried.

## Contract 49: a project dropped on the IDE's window

2026-12-20, BETA 1063, win32 and win64. `Sources/Ide/FileDrop.twin`, as approved in plan/CONTRACT-49-draft.md (removed; in git).

**What a drop does with nothing done about it** (`jobs/drop-probe.job.json`, `20261220-172640-24532-04da`, on 48.0; DevTools drags of files by path):

- The browser asks for a new window on each dropped file, in their order and within a millisecond, with a `file:///` address: `NewWindowRequested`, which
  tblaunch refused. So the host has the whole path, and needs no file interface of WebView2's. The page stays.
- The code editor takes the drop as well and puts the file's name into the code (Monaco's own drop handling). The Project Explorer, the menu bar and the
  toolbar do nothing with it.
- With the drag events of files kept from the page by a capturing listener on the window, the new windows are asked for just the same, and the code stays.

**How it is built.** The first dropped project is held, and the page's own `openProject()` is called on the next timer tick. It asks the host for a path first
(`HostApp.OpenProject`), which gets the held one, and only then offers to save; so Save, Discard Changes, Cancel and a `.vbp`'s import are the page's. A
page that never asks must not leave the path to a later Open Project, so it is held for 5 s at most. The address is decoded here: the browser
writes each character outside ASCII as its UTF-8 bytes.

**Checked** by `s6/drop-check.js` (units `ck-drop-*` of the webview-ide job): names with letters outside ASCII, spaces, `#` and `%`, an extension in capitals, a
name with none, other files, several at once, a drop on the code, a drag of text as before, the three answers to the question about changes, a later Open
Project, a `.twinpack` and a `.vbp`. The `.twinpack` is a project packed under that name, not a package as a build writes it.

**Not checked:** a drag from Explorer (a private desktop has no mouse); a file on a network share; a page with a project's program running.

### The window that stayed large

Found by the control checks, which failed on it three times in two runs of the webview-ide job. The page sets the window's title each time the window is
maximized or restored, and the host did it with `Me.Caption`. **Setting a maximized form's `Caption` makes the maximized rectangle the one Restore
goes back to** (BETA 1063, win32 and win64; the runtime's doing, not narrowed outside tblaunch), so the window kept the screen's size from then on. A
restore asked for before the title was set came out right, which is why the checks mostly passed. `SetWindowTextW` does not do it.
`jobs/window-toggle.job.json`, 40 times maximized and back (`20261220-180923-1044-6b08`): 48.0 wrong 39 times on each architecture, with the change none.

### The shipped IDE remembers a check's project

`ck-s6-real` took another picture from its second run on: the shipped IDE keeps a project's open folders and tabs in the user's registry
(`ProjectState`, a value for each path), and opened the project with the folders open, so that the script had nothing to click and no row was selected.
`s5/node-tb.mjs` removes its own project's value before and after a run, for a project under `out/` only. Runs before this left about 45 such values.

## Contract 50: `unsubscribe` (2026-12-21, BETA 1063)

Asked for by the docs session, which lets every protocol-event listener of its tools go through one helper that subscribes a name with its first
listener and unsubscribes it with its last, over a DevTools port and the channel alike; approved by the owner on 2026-12-21.

**How it is built.** `unsubscribe {name}` is IdeOps's, so a script has it too (`tb.unsubscribe`), and the channel queues it until the WebView2 is
there, as `subscribe`. It is the WebView2 package's `UnsubscribeDevToolsProtocolEvent`, which does nothing for a name not subscribed, as its
`SubscribeDevToolsProtocolEvent` does nothing for a name subscribed already: so neither is an error. The names `connectControl` subscribes at the
start are not special. The client's `on(f)` returns a remover since the same day (no contract: the client is ours).

**Checked** by the `ops` case of `experiments/webview-ide/control.mjs` (units `control-ops32`, `-ops64`, `control-as-ide`; J-3721): an event comes, stops
once unsubscribed, comes again once subscribed again; a second unsubscribe and a name never subscribed answer null; no name is `badRequest`. That an
unsubscribed event did not come is shown by an event of another kind raised after it, which did: none waits for silence.

**Not checked:** `tb.unsubscribe` from a script (the same operation, reached through the runner's `call`).

## Contract 51: the compile's limit is 20 s (2026-12-21)

The owner moved the docs repo's `test/harness.json` `compile` from 10 to 20 s "across the board" (docs `46349026`, on `staging` from `68b2b3e0`):
compiles ran 1 to 2 s past 10 s on a busy machine. The built-in defaults equal that file's values (2.6), so `Harness.DefaultMs` gives 20 s too, and
`phase2/harness-file-check.mjs`'s `DEFAULTS` with it. The landing job's `rules` unit had `TB_COMPILE_TIMEOUT` 20 since 2026-12-20 for the same
reason; that is the default now, and the override is gone. Nothing else moved: the other phases keep their limits.

## Contract 52: `tb-std.js` on the docs repo's modules, and `want` (2026-12-21)

The plan and the owner's decisions are [plan/PLAN-tb-std-shared.md](../../plan/PLAN-tb-std-shared.md). `runner-bootstrap.js` and `tb-std.js` are
resources in `Resources/RUNNER/` (`8e5b055b`); `tBLaunch.json` copies the docs repo's `shot-caption.mjs`, `shot-change.mjs`, `shot-settle.mjs` and
`png-decode.mjs` there, and `Runner.twin`'s `WithShared` puts their texts in `tb-std.js`'s line `// @SHARED@` as `const SHARED = {...}` (each text
`Fmt.JsonQuote`d, every `<` written `\u003c`). `tb-std.js` imports them once, at the first capture that settles, from blob: URLs in a page and data: URLs in
Node, their relative imports rewritten. `tools/tb-std-source.mjs` makes the same text in Node for `tools/tb-control.mjs`, `s5/node-tb.mjs` and
`wv-job.mjs bootstrap`: it reads a file as `RunnerResource` does and quotes as `JsonQuote` does, upper-case `\u00XX` included, where `JSON.stringify`
writes lower case (the four modules hold no such character today). The names are `Runner.twin`'s `SHARED_MODULES`, read from the source.

Checks: `tools/tb-std-source.test.mjs` (job `offline`, unit `tb-std-source`), 16 of 16: the text; `stable` with the result, log line and error text it
had; `want` equal at once, within its noise at two equal, beyond it to the budget, a `want` that does not decode, one that is no string. Landing J-3999
26 of 26; webview-ide J-3997 105 of 106, the one failure `shots-pipe-tblaunch64` (SignatureHelp; the section below), which runs no `tb-std.js`.

## The relay's split on the language channel (2026-12-21, BETA 1063)

**The fault.** shoot_docs's SignatureHelp failed through the pipe (`ide --control`) under `system-load`, and not over the port or on the shipped IDE:
`jobs/pipe-order.job.json` (code-chapter only, J-4025 serial and J-4028 side by side): pipe 3 of 7 at 32 bits and 2 of 7 at 64, port 0 of 8, shipped 0 of
7. The relay is the same in both tblaunch modes, and the edit (`didChangeV2`), `completion` and `foldingRange` share the language connection, which the
relay streams in order. `experiments/control-pipe/order-probe.mjs` (job `order-probe`: SignatureHelp's step 20 times in one IDE, `--wire` and the page's
own record; with and without the docs client's protocol events) failed 1 in 80, with no events subscribed, so not the events. In it the completion and
its edit reached the compiler in **one read** (the same microsecond in the capture), and the compiler answered the completion first, against the old
text (every symbol, about 1,550 items, in place of 1), then the edit. In every passing try the two arrived 0.2-0.9 ms apart, and the compiler answered
the edit first, then a completion for the new text. Over the 80 tries: read together 11 times, completion first once; read apart 69 times, never.

**The compiler's part, reproduced with no relay** (`experiments/control-pipe/compiler-race.mjs`, job `compiler-race`): `tblaunch ide --no-relay`, and a
raw WebSocket client of ours on the compiler's language channel (the page's address and key, `lspSocket.webSocket.url`, never written) sends the page's
completion for a new version and the `didChangeV2` that makes it, in one write or 20 ms apart, then puts the text back. Six runs (32 and 64 bits, idle
and under load, two starting "apart"), 20 tries a mode each: one write, the completion answered first against the old text 6 times in 120; apart,
never in 120. A run's first pair sent in one write failed in 4 of 4 runs; a first pair sent apart was right. The stock IDE meets it too on a busy
machine: shoot_docs on the shipped IDE failed SignatureHelp once in `pipe-order`'s runs of 2026-12-21. The docs session's WIP.BugHunt.md has the lead
("The IDE's requests to the compiler"); the narrowed condition and these counts were sent to it on 2026-12-22.

**Why the pipe makes it likely.** The page sends the completion, then the edit from a `setTimeout(0)`, under a millisecond apart. The relay reads the
page's connection on the form's loop (`Tcp.twin`, `WSAAsyncSelect`); when the loop is busy for a millisecond, both frames wait in the socket, and one read
takes them. Through the pipe the loop also carries the DevTools calls that type the key, at that moment; over the port the browser carries them.

**The fix** (`5f066804`): on the language channel, a page read that holds the end of a frame and more bytes after it is sent up to that end at once,
and the rest `SPLIT_MS` (10 ms, `USER_TIMER_MINIMUM`) later, from `HostFiles.After "relay-split"` (`HostForm.TimerFired` calls `RelaySplitTick`). Bytes
read while some are held go after them; the page's close sends them first; the compiler's close drops them. `FirstFrameEnd` reads where the first frame
ends from the reader's state before the read, and changes nothing. The wire log and the event model read the bytes as they came, so a wire line keeps
the read's time. It is a heuristic: a read of three frames with the completion second would still send it with its edit. **The cause, the loop's
delay, is the forwarding thread's to remove** (deferred to 2027 by the owner): a thread of the relay's own that reads the page's language connection and
sends at once, written as `Control.twin`'s threads are.

Checked: landing J-4036 26 of 26 (and J-4072 under Drover 0.25.0); `pipe-order` on the build, two runs: SignatureHelp through the pipe 0 of 16 completed
(before, 5 of 14), the shipped IDE 1 of 9; webview-ide J-4055 102 of 106, its two failures (`ck-crash-tblaunch`'s Stop that a program did not obey, and
`shots-pipe-tblaunch64`'s "the IDE never started running the project") passing alone again, 5 of 5 (`20261221-192928-44020-4327`). Start and Stop go on
the debugger and root channels, which the split does not touch.

## The pipe's cost to the page (2026-12-22, BETA 1063, tblaunch 52.1)

`tbdocs-12`'s A/B had each `evaluate` about 2.5 ms dearer through the pipe than over the port. `experiments/control-pipe/cost-probe.mjs` (job
`cost-probe`) times both ways in one `ide --control` IDE that has a port as well (`--remote-debugging-port=0` in the environment), on code-chapter's
project, 200 rounds a unit, idle and under `system-load`, 32 and 64 bits; the job builds the checkout and runs the installed and new builds in turn
(set `installed`: the installed alone). Medians in ms, J-4091 and J-4095 on 52.1:

| | pipe | port |
|---|---|---|
| no page (`unsubscribe` of an unknown name) | 0.16-0.25 | |
| `evaluate "1"` | 0.4-0.75 | the same |
| an expression of 8 KB, no escapes | 1.8-2.3 | 0.5-0.85 |
| 8 KB as page scripts are (a quote pair and a line feed a line) | 2.7 | 0.7 |
| a result of 64 KB | 2.9-3.8 | 1.6-2.1 |

- **The cost is by the byte, not by the call**, and mostly ours: a 64 KB name to `unsubscribe`, which never reaches the page, took 3 to 5.8 ms. The
  parser read each character as `AscW(Mid$(s, i, 1))`, a string made per character, through a call with bounds checks; its escape path appended
  character by character (`AppendUnit`, `ChrW$`), and `WriteQuoted`, which writes `cdp`'s `params` out again, read the same way.
- **The change** (`Json.twin`): the parser and `WriteQuoted` read a byte copy of the string, the string scans inline, bounds checks off for
  `JsonParser` and `WriteQuoted` (every read follows a check against `n`), and the escape path appends the runs between escapes. On the new build
  (`20261222-194145-19440-7411`, idle32, the installed beside it): 8 KB with escapes 1.27 against 0.48 over the port (installed 2.72 against
  0.70); without escapes 0.88 against 0.51 (1.88 against 0.63); a 64 KB name 1.70 (5.75). Results did not change: nothing in them is parsed.
- **Left, by the byte:** parsing 8 KB of escapes about 0.55 ms (`opInEsc`); writing `params` out again and the rest about 0.6; 64 KB in about 1.7
  (`Control.TakeLine` scans each byte in a loop of its own); a 64 KB result 0.8-1.2 ms more than over the port, unexplained (tblaunch only copies it;
  WebView2's `CallDevToolsProtocolMethod`, or the client, not told apart). Passing `params`' own text instead of writing it out again would remove
  the second part.
- **The page's timers are not bunched by the pipe:** a 10 ms `setInterval` in the page, 3 s idle, then with calls without a pause through each way,
  idle and under load: median 10.0, max 11-16 ms, none over 20, in every unit. `tbdocs-12`'s bunching was not that.
- Under load the pipe's slowest calls reach 25-395 ms, the port's 2-50: the form's loop busy with something else.

Checked: landing J-4117 26 of 26; `tests/codec` (beta-recheck's `b2-codec`, J-4135, the owner's yes for tbrun): canonical lines identical, JSON
round trip 602 of 602, indented 602 and 21 edge cases byte-equal, 0 failures.

### `params` as its own text, and the line's scan (2026-12-23, BETA 1064, tblaunch 55.1)

- **`params` is passed through.** `Json.TryParse` takes a `rawKey`: the root object's member of that name, when an object or an array, is checked
  against the grammar by `SkipValue` (the same reads, failures and messages as `ParseValue`, nothing made) and its value has its source text in
  `Raw` and no members. `IdeControl.GotLine` asks for `params`, and `IdeOps.OpsDo` gives `Raw` to WebView2; a script's `params` (Runner) is built
  and written out as before. What WebView2 gets differs from before only in spelling (white space, `\/`, a `\u` escape of a plain character).
- **`Control.TakeLine`** finds the line feed with ntdll's `memchr` (a `CDecl` Declare), not a loop of its own.
- **Measured** (J-4772, idle, the installed 55.0 beside the new build, pipe less port in the same unit, 32 / 64 bits): 8 KB as page scripts are
  1.25 / 1.39 ms to 0.58 / 0.59; 8 KB with no escapes 0.66 / 0.70 to 0.47 / 0.50; a 48 KB name less the bare op 1.92 / 1.84 to 1.31 / 1.51. The
  machine was busy (`eval1` 0.9-1.8 ms, 0.4-0.75 the day before), so only differences within a unit count.
- **What is left of 8 KB in is not the parser's:** an `unsubscribe` of an 8 KB name, parsed in full, costs 0.11-0.14 ms over the bare op, and
  `evalBig` reads the same bytes with less work, yet costs 0.5 ms over the port. The other 0.35 ms is between `CallDevToolsProtocolMethod` and
  its answer, by subtraction; nothing timed it inside.
- **A result's cost is by the byte too, not the pipe's 64 KB buffer:** 48 KB out costs 1.1-1.4 ms over the port, 64 KB 1.3-1.8, with no step at
  the buffer's size. Not told apart further: the package's handler (the text copied into two `Array`s for two `RaiseEventByName`), our copies and
  the two `WideCharToMultiByte`, WebView2's own delivery, the client. A time taken inside tblaunch around the handler and `CtlSend` would split it.
- **`opEcho64`'s 5 ms** (a refusal that quotes 64 KB) is `Fmt.JsonQuote`, which reads and writes each character with a call (`GetMem2`,
  `PutMem2`). Only errors and events with long texts pay it. Left as it is: it differs from `Json.Quote` in a lone surrogate, which it keeps.
- **A lone surrogate in `params`** (the line's `\ud800`) is refused by WebView2: "cdp failed: Class not registered". `Json.Serialize` wrote the
  same escape, so 55.0 should refuse it too; not tried there.

Checked: `control-pipe` J-4778 10 of 10; landing J-4784 26 of 26; the control set 9 of 11, the two `control-limits` units failing "a client
that stops reading" (its 400 MB in 30 s, on a busy machine; seen once before, 2026-12-21) and passing run again (J-4783); `control-ops` with the
new check "a script's text reaches the page as sent", 32 and 64; `tests/codec` (`b2-codec`, J-4789, the owner's yes for tbrun): 0 failures.
tblaunch 55.1.

## BETA 1064 re-check (contract 53)

2026-12-22 and 23, the owner's word: `jobs/beta-recheck.job.json --param beta=1064`, results in `out/recheck/1064/` (1061 skipped, as 1059 and 1060
were). 1064 uses the LLVM cache server's registration pipe v6 as 1063 does; its compiler DLLs also hold a pipe name prefix `\\.\pipe\twinBASIC.`
that 1063's lack, not looked into. Lanes 0.25.0, the machine at 85 to 97% load throughout (other projects' jobs). The corpus is 420 pairs: the docs
repo gained reproducers since 1063.

**B1** (the 52.2 sources against 1064): the first run (J-4160) compared nothing, since a reproducer reached the docs repo as it started
(`addressof-declare-calls-nothing`, 418 oracle answers for 420 pairs), and 13 of tbbuild's answers were exit 3 (its limit). The full pass (J-4203):
**420 pairs, 412 same, 3 explained, 5 unexplained**, the 5 all tbbuild's exit 3 against tblaunch's 0; those five again (J-4229): 5 of 5 same. So
417 same, 3 explained, 0 unexplained. `out/recheck/1064/b1.json` holds the five-pair run, which wrote over the full pass's: the full pass is in
`out/drover/beta-recheck/20261222-215510-11360-de35/b1-compare.log`. **Selecting `b1-compare` with `--only` runs `b1-oracle` too** (its `after`),
the whole oracle again.
**B2** (53.0; J-4244, 5,312 s at two lanes): row-order 416 of 416, ws-check 539 of 539, handshake 55 of 55, flake-loop 0 timeouts, codec PASS, np4
text checks 4 of 4, corpus 420 pairs 417 same 3 explained 0 unexplained, build-mode corpus 404 same, 5 explained, 11 unexplained (112 guarded
builds, 0 registry differences), folder-check 757 of 759 (`interface-extends-itself` win32 as before, and Sample 20 win32, a 512-byte size unit
between folder and file).
- **The build-mode 11 unexplained:** the four known since 1042; 512-byte size units (Sample 1b and Sample 6 win32, `stop-at-error-ends-procedure`
  and `step-key-leaves-step-pending` win64); the `[PACKAGE CHECK]` lines (`_Standard EXE (+VBCCR)` win64, Sample 27); tbbuild's exit 3 (Sample 4 win64).
- **Landing** J-4374: 24 of 26. `json-same` differs only in the "not checked against" note, which the installed 52.2 gives for 1064 and the build
  does not (20 cases; gone at the next install). `3-run` failed on the docs repo's new tbSkiaPackage section alone (117 samples, one batch): the
  package is win64 only and stops a win32 build with `#Error`, and the docs repo builds that template for win64 (`TEMPLATE_ARCH` in its
  `example-batches.mjs`, docs `842bf4a2`). `3-run-check.mjs` now does the same (`execute`); again (J-4398): 1,654 ran, 1,654 matched, 0 findings
  (Generics' batch a note, as before).
- **about-versions** (J-4401): About comes in **one version** on all three hosts, 12 captures a mode, where 1055 and 1063 gave several.
- **webview-ide** J-4402: 104 of 106. The two are `shots-port-tblaunch` and `shots-pipe-tblaunch64`, in shoot_docs's debugging setups: "the IDE
  never started running the project" (`shot-debug.mjs`'s wait) three times, and `Paused_Panels.light` "updated" once. Again (J-4418): the same
  message twice on other pictures, and one IDE of the pipe unit not started ("the program ended before the pipe ... was open", exit 2). **Not
  1064's:** the same two units with `--param beta=1063` under the same load (J-4430) failed alike, once with that message and once with "the
  program did not stop at the breakpoint in Total". Seen once in J-4055 on 1063; five times in two runs here. Whether the night's load or
  something since 52.1 makes it frequent is open (RESUME.md).

**The run checks' baselines for 1064** (installed 53.0; `jobs/run-expect.job.json --param beta=1064`, J-4547, 1,933 s): `exe-win32` 19 entries (1063: 16; gone
`GdiPlus/Metafile.md#2`, new `Metafile.md#4`, `VB/ListBox/index.md#5`, `mouse-keys`, `mouse-navigation`), `exe-win64` 10, the same ten, both verified;
`llvm-exe-win32` 172 (gone `TBMANLIB_Diagnostic/FileHelper.md#4`; new `VBCCR18/TreeView/TvwNode.md#3`, `tbSkiaPackage/Skia.md#1`, `VB/ListBox/index.md#5`;
`tsJson/Json.md#28` and `JsonArray.md#1` changed) with Generics' group (5), `llvm-exe-win64` 38 (new `TvwNode.md#3`; `RichTextBox/DragAndDrop.md#1`
changed). The docs pages changed between the two baselines too, so a difference is not the beta's alone. `llvm64-s2`'s final run exited 1 on a
flaky sample that no file holds: `VBCCR18/LabelW.md#2` under LLVM win64 did not return once (c0000005) and ran when tried again. `run-expect` and
`rebaseline` default to 1064.

**Not done:** no LLVM build mode of the corpus.

## Linked files (contract 54, 2026-12-23, BETA 1064)

BETA 1064 added linked files: a project entry of flag 8 whose content is the path of a file on disk, a leading backslash meaning relative to the
project file's folder. The docs repo's impexp carries them since its `bbded5d0` (`ProjectFormat.FLAG_LINKED`, `Outcome.Linked`; no name of ours clashes):
`export` writes the file's text in its place and a `.links` at the tree's top, `import` links the listed files again, exit 5 when the disk copy
differs from the tree's and exit 4 for a link that cannot be read. `tblaunch export` and `import` are that code, so they have it from this build on.

**Folder mode.** `Impexp.PackTree`, which `Pack.PackFolder` calls, packs a `.links` as a plain file. The docs repo's `packTree` (tbbuild's and tbrun's
staging) ignores `.links` and packs the tree's copies, since a staged copy has no folder a relative link could start from. tblaunch packs in memory,
the same case, so `Pack.DropIncFile` now leaves `.links` out of the root as it leaves `tBLaunch.json` out; `--import` writes that same pack. The
compiler is given a `.twinproj` with links as any other and reads the links itself.

**The check:** `phase2/links-check.mjs`, unit `links` of `jobs/checks.job.json`, on a copy of `projects/serve1` whose `Helper.twin` is linked: import,
export (the same `.links` and text), a clean compile of the project file, errors in `Helper.twin` once the linked file is broken on disk (so the
compiler reads the link, not a copy), import's exit 5, a clean compile of the folder with the link still broken and no source named `.links`, what
`--import` writes (the file itself, no `.links`), and export's exit 4 for a missing linked file. J-4615: 8 of 8.

**The other verbs on a project file with a link (54.1).** `ide`: the docs repo's `projects-linked` lane on the installed 54.0 over the control
channel, 22 of 22 on win32 and win64 (`control-lanes --param only=^projects-linked$`, J-4645), which is also a docs tool giving tblaunch such a
project. `build` and `run`: the exe and the procedure have the text the file on disk has now, not the text the project was made from, and a run of
the folder has the folder's copy (`links-check`'s `run-file`, `build-file`, `folder-run`). A link that names no file: the compile has errors, TB5261
"unable to open file" at line 1 of the linked file and TB5079 where its names are used (`missing-compile`). `serve` (`serve-check.mjs links`, units
`links-32` and `links-64`, set `links`, J-4650): the linked file is one of `sources`; the text `serve` sends again for a fresh run is the file's, since
it asks the compiler for it; an edit is not written to the linked file; a change to the file on disk while the project is open is not in the next
run, and a new `open` has it, as for any file changed on disk; an `open` with the file gone has those compile errors and the compiler goes on.
**Contract 55.** In 54 an `edit` that gave a text for the linked file while it was gone had exit 2, "the compiler could not give the text of
/ServeProbe/Sources/Helper.twin", and the state was `ended`: `SvFileAt` asks the compiler for the loaded text before it sends the first edit of a
file, and the compiler has none. 2 is not among the exits 2.10 lists for `edit`. The owner chose a refusal (2026-12-23): `SvEdit` asks for every
file's loaded text before it sends anything, and when the compiler has none for one (`SvFileAt` with `MayLack`, `svNoText`) the request is
answered with the error `noText`, nothing is sent and the project stays open. `SvReady`'s own use of `SvFileAt` fails as before. Checked: the
serve job J-4727, 43 of 44 (`reset-check` wanted `svNoText` reset in `ResetState`; with it J-4756, the six units run, pass), landing J-4728, 26 of 26.

**Two faults of 54.0, in what tblaunch reads of a project file in process.** `Tests.WalkEntry` took an entry's content as its text, and
`CacheServer.ScanProject` scanned the project file's bytes, and for a linked file both hold only the path. So `tests-list` of the project file gave
no case of a linked file and `run --tests` refused the project (exit 2), and `build` reported `cacheServer.state` `not-needed` for a linked file
with `[CompilerOptions("+llvm")]`, where the folder's build found the server (J-4649, `tests-file` and `llvm-file`). 54.1: `LinkedText.Bytes` gives
a file entry's text, a linked one's from the file its path names (resolved as impexp's private `LinkTarget` does), and both use it; the scan parses
the project file only when its own bytes did not already settle it. J-4656: `links-check` 14 of 14; landing J-4662, 26 of 26.

Checked: landing J-4616 25 of 26, `3-run` alone again J-4621 1,666 of 1,666. In J-4616 one VBCCR18 batch of `3-run` ended with "no answer from the
compiler within 20 s (waiting for LoadProject's reply)", a load that passed the limit once; everything that ran matched.

## Contract 56: a compiler that is not the process started (2026-12-23, BETA 1064)

Asked for by the Linux session (launcher-re 20), whose acceptance runs `tblaunch build ... --stub "wsl.exe ... lhost.py ..."`: the compiler
runs under WSL and the process tblaunch started is `wsl.exe`. Its text is section 8 of `linux/work/s4b2/design-4b2.md` in the worktree
`.claude/launcher-re-s4b2`.

**What 55.1 did,** read from the sources. Three checks asked Windows about the process started (`compilerPid`, `cp.hProcess`): the settle
(`CompilerIdle.IdleState`), R3 and R5 (both through `CompilerCpuMs`). A wrapper that waits for its child is idle and gains no CPU time, so the
settle could end as soon as nothing was unread, with a publish still to come; R3 never fired; and R5 lost its second sign of life, so a busy
compiler with no debugger frame for 1 s counted as frozen. `--liveness off` turned off R3 and R5 and left the settle.

**56.0.** PreInitialize's reply holds the compiler's own pid, in the load stage, before any of the three runs. When it differs from the pid
started, `compilerElsewhere` is set beside the note that was already written: `CompilerIdleNow` then gives `IDLE_UNKNOWN` with Windows not
asked, and `CompilerCpuMs` gives -1. Both were already what the code did when Windows gave no answer: the settle falls back on its quiet time
(`SETTLE_MS`, 150 ms), and `SpinGainedMs` and the heartbeat's timer give no verdict. The settle's note says why. `serve` and `ide` take no
`--stub`.

**The owner's choices** (2026-12-23):
- The fallback for every wrapper. Not built: looking the returned pid up when it is a process in tblaunch's own job (`cmd /c`, a debugger), so
  that those keep the idle settle, R3 and R5. A pid from another system could name an unrelated Windows process, hence the job test it would need.
- The quiet time stays 150 ms "for now". Contract 25 left the quiet time because a wall-clock window says nothing on a busy machine, and a
  compiler behind WSL's forwarding of 127.0.0.1 may publish later than that. The evidence to wait for: the Linux session's comparison of `rows`
  between its two sides on a project with generics.
- R5 gives no verdict, and does not judge by debugger frames alone: a compiler that is busy and silent on that channel for 1 s shows life
  only by its CPU time (5.1: a flood starves the channel), and R5's allowance for lateness (`LV_LAG_MS`) covers tblaunch being late, not a pause
  of the WSL machine. A wrong verdict fails a good build; no verdict only makes a real freeze as slow to report as the stage's limit. To take up
  again once the Linux runs show how the heartbeat behaves under WSL.

**The desktop** (the same message's second point; said in CONTRACT.md 6.1 step 5, nothing changed): `Proc.Launch` names no desktop and tblaunch
does not change its error mode, so the stub, a wrapper and a procedure run inside the compiler are on the desktop tblaunch was started on, and
a box they open is neither read nor closed. A desktop option, as `run --exe` leases one, was the other wish: not built.

**A refused connect is tried again** (the Linux session's second message, at the owner's word: "Let's go with 'tblaunch retries each
channel's connect for longer'"). What it saw on 55.0 and 55.1: 9 of 29 builds that reached a connection ended exit 2 with `<channel>: connect
failed (could not connect to the server (Winsock error 10061))` (root 3, fs 1, language 4, debugger 1), each 2.0 to 2.4 s after the last good
step, its host alive and listening; its probe of a connect from Windows to a port WSL had just opened took 0.5 to 1.3 s in 38 of 40 tries, and
2 were refused after 2.1 and 2.5 s (`linux/work/s4b2/keep/` in the worktree `.claude/launcher-re-s4b2`). tblaunch tried once: the 2 s are
Windows' own, which sends a refused connect again before it reports it. Built: `ConnectChannel` starts a channel's connect; `SClose` of a
channel never opened asks `ConnectAgain`, which, for error 10061, in the load or setup stage, while the program started runs
(`Proc.WaitCompilerExit(cp, 0)`) and under 10 s from the channel's first connect, has a one-shot timer of 100 ms start it again. The stage's
`Wait` runs on, so the limits are untouched. Chosen here, the Linux session having left it to the contract: for every run and not only
behind `--stub` (the root connects before PreInitialize says whether the compiler is elsewhere, and a compiler on this machine listens before
it names a port, so nothing changes for it); a compiler that died is not waited for, since the program started is checked first.

**The cause was another** (the Linux session's correction the same day, from its first runs on 56.0; `linux/work/s4b2/HANDOVER.md` 7.4 and
7.5 in `.claude/launcher-re-s4b2`): the ports that never opened lie in Windows' excluded TCP port ranges (`netsh int ipv4 show
excludedportrange protocol=tcp`, Hyper-V's reservations), 25 of 25, and the 108 that opened lie outside. The compiler under WSL binds a port
Linux picks, and WSL's forwarder cannot listen on an excluded one on the Windows side (inferred). So the forwarder is not late and no retry
opens such a port: 22 of its 66 Linux builds lost a channel, none had a "connected at try" note, and its fix is where its ports are chosen.
The retry did what the contract says and is harmless there. **Seen of ours:** when fs, language or debugger is the refused channel, the 10 s
setup limit ends before the retry's 10 s (4 refusals in 8.5 s), and the limit's message names no channel and no port, where the root's
failure names the channel. On the quiet time: `rows` equal byte for byte on 3 Windows and 3 Linux builds of a project with a generic body
error; two projects only, nothing against 150 ms so far. The owner kept the retry (it still covers a port that opens late).
**56.1:** `RefusedText` adds each channel refused and not open, with its port and count, to the load and setup limits' messages, and the
port goes into the note of a later try and the failure after the last (`ChannelPort`). Its check is the case `limit-root`: a load limit of
5 s from a harness file, against the root port that never opens. Landing J-4995, 28 of 28, the check 9 of 9 on each architecture.

**The check:** `phase2/stub-wrapper-check.mjs`, units `stub-wrapper-32` and `-64` of the landing job, with `cmd /c {stub} --compiler=0` as the
wrapper: a compile of a project with a generic class and one error has the exit and rows of the run without `--stub`, and both notes; with
`{stub} --compiler=0` neither note; `interface-extends-itself` behind the wrapper ends at the compile limit with no `liveness`; a `run` whose
procedure sleeps 1.5 s between two lines ends with exit 0 and both lines. For the connect, `phase2/late-port-stub.mjs` as the wrapper: it
names a root port of its own and listens on it 3 s later (connected at try 2, 3.2 and 3.3 s after the first began, exit and rows as plain),
never (exit 2 after 5 tries in 11.3 and 11.5 s), or ends after its handshake (exit 2 in under 3 s, no further try). J-4838: 8 of 8 on each
architecture. Landing J-4842, 28 of 28. The serve job's `reset-check` then wanted `compilerElsewhere` reset in `ResetState` (J-4853); with
it, serve's set `quick` J-4856, 5 of 5, and the landing job's two `stub-wrapper` and two `smoke` units again, J-4859.
**Not checked:** a frozen compiler behind a wrapper (the test hook suspends the process started, which is the wrapper); a late port of the
fs, language or debugger channel (the compiler names those inside the protocol; the code is the root's); the same under `system-load`; and
WSL, which is the Linux session's to run.

## Contract 57: a visitor to the control pipe is not the client (2026-12-23, BETA 1064)

**The failures.** shoot_docs through the pipe, now and then on a busy machine: "the program ended before the pipe ... was open" (twice in
about 60 pipe units of `pipe-order` on 2026-12-21, once in an ordinary run, J-4418) and once "the control channel closed". It keeps no
exit code and no tblaunch log of them.

**The probe,** `experiments/control-pipe/start-probe.mjs` (`jobs/start-probe.job.json`): many `ide --control` at once, each started as the
docs repo's `tb-ide-control.mjs` starts one (a broker slot's desktop, a TEMP and a profile of its own, no project), each with its exit
code, standard error and `--log` kept; an IDE that greets is told to quit.
- **Plain starts never failed**, on 56.1: 747 of 747 (16 at once, 25 rounds, win32 and win64, each unit holding `system-load`), the slowest
  3.5 s to its pipe and hello. (53 more "failed" by the probe's own fault: it could not empty a profile folder the browser of the round
  before still held. The docs tools catch that error; the probe now does.)
- **A visitor fails a start every time**, on 56.1, 8 of 8: another program that opens the pipe before the client and closes it again, by
  `fs.statSync` of the pipe's path (a stat opens it) or by a connection closed at once. tblaunch took it for its client and ended when it
  left: exit 1, `the control channel ended: the client closed its end`, or `the pipe failed (error 232)` when the visitor had come and gone
  before the reader thread asked for a client. The real client then finds no pipe: "the program ended before the pipe ... was open", the
  failures' text.
- **Not shown:** that the real failures had a visitor, or who it was. The docs session found no stat or existence test of a pipe path in
  its repository (its audit, 2026-12-23); antivirus and other programs on the machine are not ruled out.

**57.0** (`Control.twin`): the reader thread takes a client that leaves before it has sent a byte for a visitor (`ERROR_BROKEN_PIPE` on the
read with nothing received, or `ERROR_NO_DATA` from `ConnectNamedPipe`): `DisconnectNamedPipe`, `WM_CTL_VISITOR` to the main thread,
which counts it, and `WaitClient` again for what is left of the client's 20 s. Each client has a number (`connGen`); `WM_CTL_OPEN` carries
it and is dropped when that client has been replaced; each queued block carries the number of the client it was queued for (`openGen`, at
12 in the block's head) and the writer drops a block that is not for the client the pipe has now, so the hello queued for a visitor never
reaches the client. A failed write on the pipe is that block's alone, where it used to stop the writer for good. `hello` has `visitors`,
and `tools/tb-control.mjs` prints a line on standard error when it is not 0, so that the next occurrence in a docs run is seen.
**What it costs:** a client that dies before it has sent a byte now ends the run only when the 20 s have passed.

**How the hello went to the wrong client before the blocks carried a number:** 1 start in 720 under load greeted with `visitors` 0: the
hello queued for the visitor was written after the client had connected, and the client's own came after it.

**Checks.** The probe, whole, on 57.0 (J-5074): 580 of 580 starts, 280 of them visited (`visit-stat`, `visit-connect`, 20 each on win32
and win64, and 120 each under `system-load`), every visited start's hello with `visitors` 1 or more. `control-pipe` (J-5101, 10 of 10):
its cases "the client closed" and "the client killed" now send a line first, since a client that has sent nothing is a visitor, and two
new cases: the client after two visitors is greeted and answered; a visitor alone ends with "no client in 1500 ms (1 connected and left
without sending a byte)". The webview-ide job's set `control`, J-5093, 11 of 11; serve's set `quick`, J-5097, 5 of 5. Landing J-5081, 27 of
28: `r7-check-32`'s `stall` case ended at its 30 s build limit with no LLVM progress event at all, so R7 had nothing to count from; it
passed run again alone (J-5089), and nothing of the compile or build path uses `Control.twin`.

**The docs session** (`tbdocs-12`, the same day): its `launchIde` in `tb-ide-control.mjs` now says in its failure whether the launcher had
ended and with what exit code (uncommitted there when told). It was also told of linked files (54.0) and of 56.1.

## The pipe that was never open: the client stood still, no visitor (2026-12-24, BETA 1064, tblaunch 57.0)

**What the real failures were.** tblaunch gives its client 20 s to connect, counted from its own start (`CLIENT_MS`). The docs tool's
process stood still for longer than that, in a synchronous copy, between starting tblaunch and its first try at the pipe; tblaunch
ended with "no client in 20000 ms" (exit 1), and the client's next try found no pipe and a program that had ended: "the program ended
before the pipe ... was open". Contract 57's visitor was a way to get the same text, not the cause.

**The measurement.** `experiments/control-pipe/timed-client.mjs`, a client module for the docs tools (`TB_PIPE_CLIENT`) that wraps
`tools/tb-control.mjs`: a line for each start with the time from `controlName` to `connectControl`, the time in it, and every stretch of
250 ms or more in which a 20 ms timer of the process came late; with `TIMED_CLIENT_PROFILE=1` the process's first start is profiled (the
inspector's sampling profiler) and the stacks with the most time are printed. `setups-run.mjs --client <module>` names it, and
`jobs/pipe-order.job.json` has `--param client=` and `--param profile=1`. Run on the job's ten pipe units (`--only build --only 'pipe*'`),
each holding `system-load`:
- `20261224-133819-48020-778d` (30 starts, none failed): the first IDE each shoot_docs started found its process standing still, from the
  moment of the start, for 1.0, 2.6, 2.6, 3.1, 7.2, 8.2, 9.4 and 17.0 s in eight of the ten units; the two later starts of a unit had no
  such wait of their own.
- `20261224-134917-15068-b85c` (30 starts, profiled): **one failed**, `pipe32-r5`: the event loop stood still for 38,251 ms from 528 ms
  after the name, and the docs message says "(the launcher had ended, exit code 1)". Its profile: 36,225 ms in `cpSync` <
  `makeIdeCopy tb-ide-copy.mjs:59` < `copy tb-lane.mjs:180` < `open tb-lane.mjs:326` < `startCodeChapter shoot_docs.mjs:1887`. The same
  stack is the wait of the starts that passed (11.1, 10.3, 7.9, 5.5, 2.8, 0.8 s). It is another setup's copy of the install, made while
  the first `launchIde` awaits its launcher.
- No start of the 60 printed `other program(s) opened the pipe`.

**The old failures fit:** each failed setup took over 20 s to "done" (22.1, 36.4, 46.5 s), and in the two `pipe-order` ones it was the
setup started first. The start probe never failed because it copies nothing.

**The same wait costs other limits:** in the unit with 17.0 s the first IDE's compile missed the docs tool's 20 s limit ("the IDE was
slow, not stuck"), every wait of that process standing still with it.

**Told to `tbdocs-12`** the same day, with the stacks: the copy is its code. Nothing changed in tblaunch.

**Its change, and the run on it** (the same day; uncommitted in the docs working tree then): `makeIdeCopyAsync` and `Lane.copyAsync`,
awaited by `open()` and `openNoProject()`. `20261224-140208-13712-7def`, the same ten units on a busier machine (895 s wall against 359):
no start of 30 failed, and `makeIdeCopy` is in no profile. What still holds the process after a start, by the first starts' profiles:
node's own `spawn` in `startOnDesktop` (10.7, 3.3, 1.9 s: creating the launcher's Python), `stageProject` (`readFileSync` 5.6 s, `cpSync`
2.5 s, `packTree`'s `writeFileSync` 2.5 s), `mkdirSync` in `launchIde` (0.9 s). The longest standstills after a tblaunch had started: 10.7,
8.9, 5.6 and 3.7 s; one of 20.3 s came before its tblaunch was started and cost nothing. Under 20 s, with less margin than the load
allows for. Sent to `tbdocs-12` with the stacks and one proposal: stage every setup's project before the first IDE starts.

## The fold hold: a folding request waits in the relay for its change (2026-12-24, BETA 1064)

**The fault** is the compiler's, and the docs repo's entry (*A folding request that arrives before the breakpoint change that makes its
version is never answered*, lane `folding-before-breakpoint`, docs `6e3a3ce1`): a `textDocument/foldingRange` for a version waits for the change
that makes it, and a change with only breakpoints (`contentChanges: null`, F9 in a file not edited since it opened) never lets it go. The next
change with text answers it with `{code: 123, message: "stale request"}`. The page sends the two in that order when Monaco's folding timer
runs between F9 and the `setTimeout(0)` that sends the change. shoot_docs's `Breakpoint_Glyphs` met it through the pipe (its
`foldingShown` retries).

**Through 57.0's relay it is the same:** `control-lanes --param only=^folding-before-breakpoint$` (BETA 1064), the request sent 20 ms before the
change unanswered 8 of 8 on 32 and 64 bits, in every run.

**The lane's own fault, found on the way:** its client wrote its first frame without waiting for the upgrade's `101`, and through the relay,
which holds a page's bytes until its own connection to the compiler opens and then sends the request and the frame in one write, the
compiler dropped that frame in 4 runs of 15 ("the compiler did not answer a change in 20 s": no `compilationStarted` for it, by the
`--wire` captures in `out/folding-wire2/`). In both failing captures the frame came before the `101` went back; in 5 of the 6 passing ones
after. RFC 6455 4.1: a client waits. The docs worktree `lane-upgrade-wait` gives both lanes one client that waits (`test/ide/compiler-client.mjs`);
with it, 8 runs of 8 had no unanswered change. A run that waited 1.8 s for the relay to read the lane's bytes, with nothing else on any
socket in the capture, was the machine's load (its brake was on), not a lost read: the lane's client and the relay are indistinguishable there.
`control-lanes` takes `--param wire=<folder>` (each IDE's `--wire`) and `--param docs=<tree>` (another docs tree's lanes) for this.

**The split shows in the completion lane:** through 57.0 every completion sent in one write with its edit had the right list (160 of 160 on 32
and 64 bits), so that lane, which asserts the compiler's fault, fails on tblaunch, as it should.

**The change** (`Relay.twin`, `LangFeed` and `LangPump`, replacing `FirstFrameEnd` and `SendHeld`): on the language channel the page's frames
are read before they are sent. The upgrade request goes as it comes; after it, each frame's header and its first `FOLD_PEEK` (2048) payload
bytes are read for the file (`uri`, without `twinbasic:`) and version (`textDocument.version`, else `docVersion`) it names, a didChangeV2's
JSON only. A folding request naming a version above the highest this connection has named of that file is held; the frame after which it
goes is the next didChangeV2 or didClose naming its version, at the split's next tick, or `FOLD_WAIT_MS` (250 ms) after it was held. A file
the connection has named no version of is never held. Every other frame goes as it comes, a long one streamed. The split is the same rule
as before (a frame's end with bytes waiting: the rest after `SPLIT_MS`), now frame by frame. Only `didChangeV2` and `didClose` make versions on
this channel (`main.js`, BETA 1064: the designer's go over the debugger channel, and a save keeps the version). Each hold and its end is a
log line.

**Checked on the build** (`jobs/fold-hold.job.json`: `build`, then the two lanes on 32 and 64 bits): the request sent first answered with its
ranges 8 of 8 on each, and the lane's run 7.7 s against 31 s; the completion lane as on 57.0. The webview-ide job's `pictures` set
(`20261224-180900-56884-4d1a`, built from this checkout): 39 of 40, the one failure `Find_Project.light.png` 10 bytes off the docs file in
`shots-port-tblaunch`, which passed twice more alone (240 of 240 each); `SignatureHelp` and `Breakpoint_Glyphs` unchanged on the port and the
pipe. The landing job 28 of 28. Fifteen docs lanes that type, complete, hover, find, debug and set breakpoints (`fold-hold --param only=...`:
typing-after-open, code-editor, console-completion, completion-row-zero, language, hover-values, hover-description, code-find,
quick-find-keys, debugging, breakpoints, watches, restart-file-order, projects-linked, console-space): 15 of 15 on 32 and 64 bits.

## Root requests 30, 45 and 46 (2026-12-25, BETA 1064, tblaunch 57.1)

At the owner's word. tblaunch is unchanged. The findings are in PROTOCOL-verified.md 13, "30 QueueJob, 45 QueueJob2 and 46 QueueJob3".

**No add-in of our own.** The page sends the three only for an add-in, and the docs repo's add-in lanes already make every kind: a
toolbar button and keyboard shortcuts (`sample10`, `keys`), menus with a before-show event (`menus`), tool-window events with and without
their arguments (`datasheet`), the custom-designer API (`designers`), source commands, hovers, CodeLens and AI conversations against a fake
service on 127.0.0.1 (`integration`). Their runner builds each probe add-in and loads it from a copy of the install with an `APPDATA` of
its own, under the docs repo's rules, so `control-lanes` with a wire folder captures them:

    python -m drover run ../../../jobs/control-lanes.job.json --param suite=addin
      --param "only=^(sample10|keys|menus|designers|integration|datasheet)$" --param "wire=<absolute folder>"

The folder must be absolute: the lanes run in the docs checkout. None of these lanes clears an add-in's saved settings, so the job needs
no `tb-addin-settings`; a lane with `settings` in the docs repo's `test/addin/lanes.mjs` would. Run `20261225-005505-12676-bd26` (J-6257,
6.2 minutes): 20 captures in `out/addin-jobs/run1/`, decoded into its `dec/` with `node probe/decode-app.mjs <capture> --beta 1064
--channel root --full`.

**`decode-app.mjs --beta <n>`** (new): from 1045 request 30 is read as `request2aX`; 45 and 46 are read in their layouts whatever the
beta, since no build before 1045 has them (`probe/applayer.mjs`, `ROOT_OPS_1045`, shapes `job1`, `job2`, `job3`). Without `--beta`, 30
is read in the older layout, as before: the transcripts of `exportv32` and `desclose32` are byte for byte the same with the old decoder
and the new. `tblaunch decode` still has no beta (CONTRACT.md 2.9), so it reads a 1064 capture's 30 wrongly.

**Two of the six lanes failed, and neither is tblaunch's: both still expect BETA 1063.** `integration` asserts `loaded 0.15.1063` and the
add-in says `0.15.1064`. In `designers`, a `.prb` file's context menu on 1064 has **File storage** where the lane expects **Add**; the
four failures after it come from that menu (no "Probe Other" in it, and the open menu's overlay covering the next button). Both lanes are
the docs session's (`tbdocs-12`). The cases that passed before them sent 45 with each of its eight events.

## The reply hold: a compiler message kept from the page until it is released (2026-12-26, tblaunch 58.1)

At the owner's word ("start the relay's per-connection hold queue"). It is what tbIDEAutomation's `IaCompilerFeed` (0.4.0, `IaCompiler.twin`'s
header) needs from the relay: `CanHold`, `FromCompiler`'s handle, `Release`. Until 58.0 the relay held a compiler frame only until it was whole,
and sent each connection's frames in order. The two decisions were the owner's: it is driven and checked by a test verb, not a `--control` op, so
there is no contract change; and a fragmented message is collected only while a hold may take it. **Nothing in tblaunch sets a client yet**, so
`tblaunch ide` sends every byte as 58.0 did: `ForwardServer`'s one `TcpSend` of the batch is unchanged when `holdSet` is false.

**The design** (`Relay.twin`, the header's "The reply hold"; `RelaySetHold`, `RelayRelease`, `RelayHeldCount`; `SendHolding` and the procedures
after it):
- The client is two functions. `MayHold(K, Channel)` is asked at each data message's first frame, so that a fragmented message is collected only
  when it may be held. `Hold(K, Channel, Opcode, Payload, Offset, Length)` gets the message whole and unmasked, and answers 0 or a handle of its
  own. The library's link has no `MayHold` yet: its feed asks the transport `CanHold(channel)`, and the transport has no way to ask the link
  whether a hold is armed. That was put to the tbIDEAutomation session.
- `ForwardServer` notes each frame of a batch as it scans it (`NoteFrame`), and with a client set, `SendHolding` walks those frames after the
  wire log and the Initialize patch, so Hold sees what the page would get. A frame that is not kept stays in the range that goes next. A kept one
  splits the batch around it, and its bytes go into the hold list (`RlPark`).
- A fragmented message is collected frame by frame: its frames as they came in `Cb`, its payload joined in `Cj`, across batches. Control frames
  pass meanwhile. At its last frame Hold is asked. A message Hold declines goes on as it came. So does a collection that passes `HOLD_MAX`, meets
  a frame too long to hold or a frame that is not its continuation, or is open when the compiler's end closes.
- **A release never splits another message.** A release that comes while the page is between a fragmented message's frames (`MidMsg`), or inside
  a long frame streaming through (`SRem`), waits, and goes at that message's end. So does a release asked from inside `Hold`, which goes once the
  batch has been sent (`inForward`). Releases that wait go in the order `RelayRelease` was called.
- When either end closes, what the connection holds is dropped (`DropParks`): from `PageClose`, `UpClose` and `Finish`, and each drop is a log
  line. `RelayRelease` then answers false.
- Not counted by `RelayUnread`: the bytes of a collection have reached the relay whole. The event model gets every message when it comes, held or
  not, as the library's header says.

**Checked** (`jobs/relay-hold.job.json`: `build`, then `tblaunch relayholdtest` on 32 and 64 bits, `20261226-221903-63604-e20b`): 13 of 13
steps on each. The verb (`Sources/Ide/RelayHoldCheck.twin`) runs the relay itself between a stand-in compiler and a stand-in page on one root
connection, and its header lists the steps: messages pass with nothing armed; the middle of three messages in one write is held and comes on
release; a fragmented message is held whole across two writes while a ping passes; a declined one comes as it was sent; a release while the page
is inside another fragmented message waits for its last frame; and a close drops what is held, after which `RelayRelease` answers false. Each
step goes on only when the page has exactly the bytes it should have. The order is checked, and no "nothing came for N ms" wait is used.

**The relay with no client is unchanged:** the fold-hold lanes on the same build (`20261226-221934-36076-ef78`, BETA 1064) gave what 58.0 gave.
The request sent first was answered with its ranges 8 of 8, and every completion sent with its edit got the new text's list, 20 of 20, on 32
and 64 bits. Both lanes assert the compiler's fault, so through tblaunch they fail, as they should (the fold hold's section above).

**The landing job** (`20261226-222341-11724-97e8`): 23 of 28. Two failures were the verb's: `usage-check` wants `relayholdtest --help` to
print its usage, as every verb's does, and it refused the argument; it prints it now. `handshake` wanted its stand-in, as before. `r5-check`'s
`freeze-compile` had the right exit and rule (3, R5) but a compile phase of 3142 ms against its 2500 ms limit, where the day's earlier runs took
1006 to 1258 ms. `compile` never goes through the relay. Rerun on a build with the `--help` fix (`20261226-222739-47572-c779`): `usage-check`
and `r5-check`, 32 and 64 bits, 4 of 4. `relay-hold` on that build (`20261226-222840-76672-1209`): 13 of 13 steps on each.

## The IDE automation library compiled in (2026-12-26, tblaunch 58.2, tbIDEAutomation 0.5.0)

At the owner's word, who chose these three things: the library as a submodule (`modules/tbIDEAutomation`, as PicoLanes is, over a path given at
build time); the tag only once it was pushed (the owner pushed 0.5.0, `5f317ba`, first); and the step limited to compiling the library in, with
no command line and nothing wired, so there is no contract change. The design's "consumed by a path tblaunch is given" holds: the submodule is a
path in this repository.

**What is there.** `tBLaunch.json` includes the library's 13 sources as `Sources/tbIDEAutomation/`. They are the same list as the library's own
unit project, `test/unit/tBLaunch.json`. `Sources/Automation/AutomationLib.twin` names the version tblaunch is written against
(`IA_LIBRARY_WANTED`), and `build.mjs` refuses a build (exit 2) whose included `IaLibrary.twin` says another `IaLibraryVersion`, or whose library
is missing (`tools/ia-library.mjs`, tested in `offline`'s `ia-library`). The install check (rule a) looks at a submodule an include comes from
by the submodule's own path: `git status -- <file inside a submodule>` says nothing, while the submodule's path shows changes in it and a commit
other than the gitlink. `installed.json` records `moduleCommits`. The library's own submodules (`ext/PicoLanes`, and `ext/tbLauncher`, this
repository) are not fetched: Building.md says `--init`, not `--recursive`.

**The clash.** The first build failed with TB5134 on `PageInputs.BuildLanguage`'s parameter `ByteCount`: the library's `IaCodec`, ported from
tblaunch's `Codec`, keeps its public members' names. A public member of a module is global, and the names both define are reported only where a
local or a parameter has one of them. Two modules of tblaunch already define `Parse` and compile. The library's modules and tblaunch's share 45
such names: `IaCodec` with `Codec` (`ByteCount`, `Fail`, `Slice`, `OpName`...), `IaJson` with `Json` (`Parse`, `Quote`, `NewObject`...),
`IaUtf8` and `IaBase64` with `Base64` (`Encode`, `Decode`), and `IaCompilerIdle` with `CompilerIdle` (`IdleState`, `IdleText`). The parameter is
`Bytes` now, and nothing else met one. The library's session was told the names, so that the next local named after one does not break
tblaunch's build.

**Checked:** `relay-hold` on the build with the library (`20261226-224149-93960-6174`): the build on 32 and 64 bits and the windowed exe, and
13 of 13 steps on each. `landing` (`20261226-224221-71456-b84e`): 27 of 28, `handshake` wanting its stand-in as before. `offline`'s
`ia-library`, `install-check` and `tblaunch-json` (`20261226-224041-80964-e7ac`): 3 of 3.

**58.3: the pin at 0.6.0** (`ddd2dc8`, the owner's word, once the owner had pushed it). It is the same 13 sources, so `tBLaunch.json` is
unchanged, and its `Settings` differ only in the version. 0.6.0 closes the clash: each of the library's 95 module members without the Ia prefix
is `[MustBeQualified]`, and its constants are `[MustBeQualified]` `Property Get` members, since the attribute does not apply to a Const. The
library holds this with `tools/check-names.mjs` and a `test/clash` project. `PageInputs`' parameter keeps the name `Bytes`. Checked:
`relay-hold` (`20261226-230021-13264-1034`), the build on 32 and 64 bits and 13 of 13 steps on each; `landing`
(`20261226-230037-25444-7c5d`), 27 of 28, `handshake` wanting its stand-in as before.

## A compiler lost after the exe (2026-12-26, tblaunch 58.4, BETA 1064)

**The fault** (topics/Liveness.md, an open item since an earlier contract under `--stub`, where the host died with code 6 while the
project's `[RunAfterBuild]` procedure ran): a `build` whose compiler goes away after the linker's success line ended with exit 0, no message
and no note. `Session.SClose`, in the build phase, keeps the connection's text in `bCloseText` (it names the compiler's exit code and the last
line of its standard error, `CompilerEnding`) and calls `FinishBuild`; `FinishBuild` found the built file (`rBuilt`) and returned before it
looked at `bCloseText`. A build with a `[RunAfterBuild]` procedure is the likely case: it waits while the procedure runs (push 236 and the
reply come only when it ends), so a procedure that ends the compiler's process meets this path.

**The fix** (the owner's word): the exit stays 0, since the file was written, and `FinishBuild` adds the note "the build wrote <file>, then
<bCloseText>". Additive, as contract 4's note on the exe's cut output was: no contract change.

**The test hook** `TBLAUNCH_TEST_END_COMPILER=lost-after-exe` ends the compiler (`Proc.TestTerminate`) in `BuildOutput` at the build's
Executing line, so the file is written and the procedure has started. `experiments/lost-after-exe/lost-check.mjs`
(`jobs/lost-after-exe.job.json`, on 32 and 64 bits) checks that case and a healthy build: exit 0 both, `built` exists, the one note on
the lost compiler and none on the healthy build. It is in `landing` too.

**Checked:** `lost-after-exe` (`20261226-233545-88120-5624`): 2 of 2 on each of 32 and 64 bits. The note read "the build wrote
<out>\LlvmUnhandledErrorCrash_win32.exe, then the debugger connection closed (code 1006; the compiler exited with code 1; nothing on its
standard error) during the build: the compiler went away"; the hook's TerminateProcess gives code 1. In the next `landing` the root
connection closed first and was named, so the check takes whichever connection is. That `landing` also had `json-same` differ on
`run.stoppedExecution` (58.3 counted 1, 58.4 2: the compiler's events, which this change does not touch) and `3-run` stall on a combination of 75
VBCCR18 samples, each clean alone, while Warden was replaced. On Lanes 0.29.1, `landing` (`20261227-000601-31032-c923`) passed 31 of 31, the
two lost-check units and `json-same` (24 of 24) among them.

## Contract 59: the automation channel (2026-12-27, tblaunch 59.0, tbIDEAutomation 0.14.0, BETA 1064)

**What was decided.** The owner chose the first tbIDEAutomation step in tblaunch: the protocol's lifecycle (hello, configure,
ready, quit, exiting) served from `tblaunch ide`. tbIDEAutomation's session answered four questions, and the owner settled the
rest: the option is `--automation <name>` (SPEC.md section 1's name), beside `--control` and never with it; the transport is the
library's `IaPipeHost`, not tblaunch's `Control.twin`, so that the library's pipe tests cover what runs; `--profile <dir>` is
required, holding the WebView2's user data, with the IDE state read as a fresh install's and never written (`--default-settings`
and `--no-save`); the library's pin moves from 0.6.0 to 0.12.0, which checks configure's members itself (`IaServer.Config`) and
makes `IaPipeHost` the nested pump of native calls. 0.12.0 brings six sources more (`IaConfig`, `IaDialog`, `IaElement`,
`IaInput`, `IaLayout`, `IaMenu`), now in `tBLaunch.json`. The pin then moved on to 0.13.1 (the owner's word), which fixes the
ide view's race below in the library and holds the conformance suite; and then to 0.14.0 (the owner's word), for the rule on
the IDE's processes below. Neither brings a source more.

**How it runs** (`Sources/Ide/IdeAutomation.twin`). `IdeCmd.Start` calls `AutBegin` before any window: a message-only window for
the pipe's wake message, `IaServer` over `IdeWebViewBackend`, `IaPipeHost.Open`. SPEC.md says nothing but the pipe exists before
configure is answered, and there is no message loop before `HostForm.Show`, so `AutBegin` serves the pipe itself, in
`Pump(250)`, which waits on the pipe's read event, until the server is configured, no client came (exit 1), or the client left
(exit 1). Then the window is made, a 250 ms timer pumps between wakes (`IaPipeHost.Pump`'s rule: once a second at least), and
`WM_AUT_WAKE` pumps on each wake. `ready` follows the page's `NavigationComplete`, the step's stand-in for SPEC.md's `ui`
condition. quit is the server's: it writes exiting and calls the backend's `Ended`, which ends the run on a timer. An end of the
IDE's own (the page's Exit, a failure) writes exiting in `HostForm.Quit` through `AutLast`, which then pumps until the pipe has
closed, 2 s at most. Boxes are not shown and file dialogs are cancelled (`HostBox.Wanted`), and links are not opened (SPEC.md's
`shell: "intercept"` default).

**The ide view's race.** The first run of `jobs/automation.job.json` had `ide.get`, sent right after `ready`, answer `ready: false`.
The pipe's thread answers `ide.get` itself, from the ide view the last `Pump` published, and the view was republished only at the
next Pump. `AutPageLoaded` pumped once before `SignalReady` for a run; tbIDEAutomation's session, told, made `IaPipeHost` publish
the view before it queues each line the server writes (0.13.1), and that pump went.

**The conformance suite** (the submodule's `test/conformance`, run by `experiments/automation/conformance.mjs`, which gives it
`TB_DOCS` from `tools/docs-root.mjs`). Its first run against 59.0 passed 8 of 11. One failure was tblaunch's: `ready`'s
`clientSize` was DPI-scaled fractions (1265.33 at 150 %), and the suite wants integers, as configure's `window.clientSize` is
`{w: int, h: int}`; it is rounded now. The other two, and the third once the first passed, were the suite's cleanup: every
assertion held, then `stopIde`'s `rmSync` of the profile threw EPERM, the WebView2's browser processes still holding files a
moment after tblaunch's exit. The next run passed 11 of 11, the race not met. Asked whether the suite should retry the removal
or tblaunch wait for its browser, the owner made it the IDE's guarantee (SPEC.md section 1, tbIDEAutomation 0.14.0): once the
IDE's process has ended, nothing it started runs or holds a file in the profile; the suite removes the profile after quit and
after the client leaves, retrying for 1 s, and fails otherwise.

**The processes ended before tblaunch** (`IdeAutomation.EndDescendants`, from `AutLast`). `HostState.EndAll` has ended the page
server and the compilers by then, so what still descends from tblaunch is the WebView2's: the browser of the page, the WEBPAGE
panel's if one was made, their renderers and helpers. A Toolhelp snapshot, taken again until a pass finds no child more, gives
them by parent pid; a process counts as a child only when it started after its parent, so a parent pid that the system has given
again names nobody. Each is ended by its pid (TerminateProcess) and its handle waited for, 3 s at most: a handle is signalled once
the process has ended and its files are closed. Only with `--automation`: elsewhere `ide` ends as before.

**Not done in this step:** a command-line mistake is tblaunch's usual line on standard error, not an `exiting` line (SPEC.md
section 1); `configure` applies `onDisconnect` only; `ready` does not wait for SPEC.md's `io` condition for a project on the
command line; `wait.idle` holds only `ui`.

**Checked:** `jobs/automation.job.json` on 0.13.1 (`20261227-142241-54732-18d7`), 7 of 7: the build, lifecycle, left, noclient,
inuse and refusals on 32 bits (IDE mode is 32-bit), and the conformance suite, 11 of 11. `landing` on 0.12.0's sources
(`20261227-141026-38992-363f`), 30 of 31: `json-same` differed on `run.stoppedExecution` again (the installed 58.4 counted 1, 59.0
2), now in `run probe json`, where 58.3 against 58.4 differed in `run probe exe json`. Neither change touched `run`: the count
varies from run to run, and `json-same` compares it as if it did not. `landing` on 0.13.1 and the rounded `clientSize`
(`20261227-142526-68024-05d7`): 31 of 31. On 0.14.0 with `EndDescendants`: `jobs/automation.job.json`
(`20261227-143527-35636-8bae`), 7 of 7, the suite's profile checks included; the conformance unit alone three times more
(`20261227-143654-21260-3cff`, `--repeat 3`), no failure; `landing` (`20261227-144043-80752-95b4`), 31 of 31.

## Contract 60: what 59 left of the lifecycle, and the registry tree (2026-12-27, tblaunch 60.0, tbIDEAutomation 0.15.0, BETA 1064)

**What was decided.** tbIDEAutomation 0.15.0's conformance suite ran 27 of 39 cases against 59.0 with none failing: the 12
skipped need the registry, which 59.0 did not serve. The owner asked for what 59.0 had left ("Not done in this step" above),
and agreed to the proposal: an `exiting` line for a command-line mistake; `ready` waiting for SPEC.md's `io` condition with a
project, a project whose compiler cannot be started being a failure before `ready` (exit 3), not a `ready` whose `io` does not
hold; of configure's members, `registry` and `window` now, the rest later, each for its own reason (below).

**The command-line mistake** (`HostOpts.AutomationAsked`, `IdeCmd.CommandLineEnd`, `IdeAutomation.AutCommandLine`).
`ParseArgs` stops at the first mistake, so the `--automation` name is looked for first, over the whole command line: the
first `--automation` followed by a good pipe name. With one, the pipe is made with the server over a backend as for a run,
but no window, and pumped until the client is connected; the server's `Start` has written `hello` then, and `Exiting 2,
"commandLine", message` follows, then the drain. tblaunch exits 2 whether or not a client came within the 20 s: SPEC.md
section 1's 1 is for a client that never came to a good command line. A refusal of a project folder (`IdeTree.TreeBegin`)
goes the same way, since it is the command line's too. A refusal no longer ends at once when it names a good pipe, so the
`refusals` case connects a client to each and reads its lines; `--profile` alone, which names none, still ends at once.

**`ready` and `io`.** The relay already sees the moment: the followed compiler's reply to fs DownloadFolderStructure, the file
tree (`RelayEvents.FsTree`, which CompileDone reads), sent once the project is loaded. FsTree queues `automation-tree`
(`HostFiles.Later`), as the page's load queues `automation-ready`, so that `ready` is written from the message loop either
way. `TryReady` writes it once the page has loaded and, with a project, a tree has come. A tree read again is the file tree
changing, so `wait.idle`'s `io` holds from the latest one (from the page's load with no project); a save, an import or an
export is not seen yet, so `io` claims less than SPEC.md's whole condition. A project needs the relay for this, so a
project with `--automation` refuses `--no-relay`. `HostState.NoCompiler` for a main compiler, before `ready` and with a
project, queues `automation-failed`: the tree cannot come, and the run ends with exit 3. A project the compiler opens but
never sends a tree for (none is known) would leave `ready` waiting; the client's request limits catch that.

**The registry tree.** The library's `IaRegistry` does the protocol: configure's `registry` and `licence` checks, the tree,
`registry.read`, `registry.write`, `registry.changed` (the backend calls `Registry.Serve`, as the stand-in does). tblaunch's
part is where the IDE's state goes: every key the page reads or writes goes through `IdeSettings.GetS` and `SaveS` (no other
call of the GetSetting store is in the sources), so with a tree both use the key the shipped shell's GetSetting does,
`HKEY_CURRENT_USER\Software\VB and VBA Program Settings\twinBASIC_IDE\<section>`, value `<key>`, before `--default-settings`
and `--no-save` are looked at, and `DefaultSection` gives the window, project states and recents to the tree too. A key the
tree lacks reads as absent, a fresh install's. LicenceKey is still read from the real registry: the compiler reads it there
itself, so a tree cannot hold it from the compiler, and `licence: "none"` is not in `applied`. tblaunch gives `IaRegistry`
no `passThrough` of its own, since the spec's licence key would bring the user's whole IDESettings key with it. Two reads stay
outside the tree: the recent lists, which `--default-settings`'s page hook keeps as the page's own (configure's `recents`,
later), and `HostForm`'s read of the system's TextScaleFactor, which is not the IDE's state. Under `onDisconnect: "stay"` the
IDE keeps the tree after the client has gone, and `registry.changed` goes nowhere.

**The window.** `AutPlaceWindow`, after `PlaceWindow` and before the form is shown: `clientSize` in logical pixels times the
monitor's scale, the frame kept as `PlaceWindow` made it (window rectangle minus client rectangle), and `state`. `window` is in
`applied` only without `scale`: tblaunch lays out for the monitor's scale, and does what it can of the rest either way.

**Left for later**, each a step of its own: `licence: "none"` and `firstRun` (the compiler's own registry reads); `clipboard`
(the page copies and pastes through the WebView2, not the library's store, so 0.15.0's `clipboard.private` in every `hello`
overstates what tblaunch does; tbIDEAutomation's session was told on 2026-12-27); `network`, `clock`, `quiet`, `substitutions`
and `forbidden`, `recents`, `exitRequests`, `projectOpens` and `compiler`, each of which needs the page intercepted; `shell`'s
`shell.requested` event (links are intercepted already); `registry.addins`.

**Checked:** `jobs/automation.job.json` (`20261227-154658-75588-1684`), 10 of 10: the new cases `registry` (the IDE placed its
window by the tree's rectangle, 1000x750 pixels), `window` (900x600 asked, 900x600 in `ready`; with `scale`, `applied` empty)
and `project` (`ready` 113 bytes of log after the fs tree's line; `wait.idle` for `io` idle), the five refusals that name a pipe
each with `hello` then `exiting {code 2, why commandLine}`, and the conformance suite 39 of 39, none skipped. `landing`
(`20261227-154953-20668-9256`), 30 of 31: `3-run`'s VBFlexGrid sample (the documentation repository's
`Reference/Contributed/VBFLXGRD18/VBFlexGrid/Editing.md`, its sample 11) raised error 5, most likely at its `.SetFocus` on
the private desktop; it passed run again alone (`20261227-155427-7956-8baa`), and nothing of `run` changed here.

## `ide <folder>`: a file added and one deleted, and a Save As (2026-12-27, after tblaunch 60.0, BETA 1064)

Two cases of `jobs/ide-tree.job.json` (0.12) for what plan/PLAN-ide-tree.md's "Done when" left untested, driven as the page
drives them once its explorer or its dialog has been answered (`experiments/ide-tree/tree.js`):
- **`adddel`**: fs `CreateFileWithContent` of `Sources/Added.twin` (answer code 0, push `FileCreated`), fs `Delete` of
  `Sources/Gen.twin` (code 0, push `ItemDeleted`), then a save. The tree got exactly those two changes ("written back: 1
  written, 1 deleted"), the new file byte for byte as made (CRLF), and the work folder was removed.
- **`saveas`**: an edit saved (written back), a second edit, root `SaveProjectAs` to a file under `--out` (code 0), a second
  save. The tree has the first edit and not the second, the Save As's file was written, and `TreeSaveAs` logged its line.

**A fault it found:** after a Save As the work folder was kept and not named, against CONTRACT.md 2.8 ("removed at the end
when every save was written back; else it is kept, and named on standard error"). `TreeEnd` removed it only while `active`,
which `TreeSaveAs` clears. `IdeTree` now has `begun`, set where TreeBegin succeeds, and `TreeEnd` removes the folder for a
run that began on the tree; a refused run (a second IDE, a run left over) never begins, so it never touches another's folder.
No contract change. Not installed: the next install's CHANGELOG section is to say it.

**Checked:** run `20261227-160835-75144-abea` before the fix (`adddel` passed; `saveas` failed on the work folder alone), and
`20261227-160909-86520-f466` after it, 15 of 15: the eleven earlier cases (`edit-load` under `system-load`), the two new
ones, `prepare` and `build`.

## tbIDEAutomation pinned at 0.17.0 (2026-12-27, after tblaunch 60.1)

0.17.0 (`787eb63`) answers the clipboard question 0.15.0 raised: a backend gets `clipboard.private` only by listing the
token in `IaIdeBackend.Capabilities`. tblaunch's backend lists none (its page copies and pastes through the WebView2), so
`hello` no longer claims a private clipboard, `configure {clipboard: "private"}` is answered unsupported, and the default
is `system`. Nothing of tblaunch changed but `IA_LIBRARY_WANTED`: between 0.15.0 and 0.17.0 the library added only
(`IaIdleExcept`, an optional class beside `IaElementTree`; the role `caret`; `badLine`; `except` on the waits) and no source
file, so `tBLaunch.json` is as it was and tblaunch's `Implements` still hold.

**Checked:** `jobs/automation.job.json` (`20261227-163137-85848-6749`), 10 of 10; the conformance suite 41 tests, 38 passed
and 3 skipped, the private clipboard's cases, which skip by design on an IDE without the token; its new case "an IDE without
clipboard.private refuses it with unsupported" passed. Installed as 60.2 (`9f6a272`).

## Contract 61: the RelayFeed, tbIDEAutomation's compiler link over the relay (2026-12-27, tblaunch 61.0, tbIDEAutomation 0.17.0, BETA 1064)

The design is plan/PLAN-relayfeed.md, which the owner took as it was. `Sources/Automation/RelayFeed.twin` tells the library's
`IaCompilerLink` what the relay sees, under `--automation` only, and `IdeWebViewBackend` serves `compiler.get`,
`test.holdResponse` and `test.releaseResponses` through it.

**One message, once.** The relay's event model sees every compiler message after it was sent, held or not, and the reply hold
gives `Hold` only the messages whose first frame `MayHold` said yes to, before they are sent. So `FromCompiler` is called from
`FeedHold` for those, and from the event path (`FeedFromCompiler`) for the rest; each message `FeedHold` gave is kept per
connection and skipped on the event path when it comes there, matched by its bytes against the oldest kept. Both paths keep a
connection's order, and the held messages are a subsequence of it, so the head is always the next one the event path will see;
two equal messages swapping places change nothing the link sees. A message that is not held reaches the page before the link
raises what it ends, which the library's header allows.

**`EvWanted`.** The relay hands a connection's messages over while `conns(k).Ev`, which followed `RevWants` alone; it is now
`RevWants Or FeedWants`, so the link goes on when the event model stops. Nothing else in the relay changed: the feed's entries
are called beside the event model's, and do nothing without `--automation`.

**Ends.** `CompilerEnded` comes from `RelayEnd` (requested) or, for a compiler that died, from a check every 250 ms, 20 times,
once its last connection closed, as `RelayEvents`' orphan check does for the followed one.

**The tick** is armed at the link's `DueMs`: every 5 ms while a finished compile waits for its settle, as tblaunch's own
CompileDone checks (`IDLE_CHECK_MS`), and only then.

**What the checks found.**
- The library answers requests only after `ready`: a `test.holdResponse` sent after configure took effect as `ready` went
  (2397 ms), after the file tree's answer (2375 ms), so fs `DownloadFolderStructure` could not be held that way. The page's
  requests after `ready`, read from the tap: root `StartCompiler`, `LoadAddins` and `NotifyModalResult`, fs `ReadFileContent`
  (twice), debugger `threads`, `getFontsList` and `stackTrace`. The `hold` case holds fs `ReadFileContent`, asked before
  `ready`, so it is in place before the page's reads without a race.
- tblaunch's own settle counts its rounds from 0 (`compile settled (round 0)`), the protocol's `seq` from 1.
- As proof the relay parked the held message and let it go, `test.releaseResponses` logs `RelayHeldCount` before and after
  (1, then 0 in `hold`).

**Checked:** `jobs/automation.job.json` 0.26, 13 of 13 (`20261227-170939-88692-2fe2`): the new cases `compile` (hello's names;
`compile.started` then `compile.ended` seq 1 with as many rows as tblaunch's own settle counted; `wait.idle` for `compiler`;
`compiler.get` idle, the main pid, win32, lastCompile seq 1; the tap's requests paired with responses), the same under
`system-load` (`compile-load`), and `hold`; every earlier case as before; the conformance suite 38 of 41 with the private
clipboard's 3 skipped, as on 60.2; again 13 of 13 on the sources as committed, with the version at 61.0
(`20261227-172522-85968-cd57`). `jobs/relay-hold.job.json` 3 of 3 (`20261227-170939-7344-b263`). `jobs/webview-ide.job.json`
40 of 105 (`20261227-170940-57360-8b8d`): every `s4b` unit that ran checks the event model against the `--wire` capture and
passed; the 43 failures and the 22 that follow them are files this repository never had (WIP.md, Status).

**Left for later**, each a step of its own: `problems.get`; `compiler.crashed`, `compiler.restarted` and `compiler.safeMode`;
`compiler.restart` and `setTarget`; `compiler.get`'s licence, services text and add-ins. tbIDEAutomation 0.20.0 serves
`problems.get`, `compiler.get`, `compiler.restart` and `setTarget` itself over a backend's `IaCompilerModel`, taking the pid,
the state and lastCompile from the link, and lists `compile.started` and `compile.ended` in `hello` when a link is set: once
the pin moves there, the backend's `compiler.get` becomes an `IaCompilerModel` and those two names leave its capabilities.

## Contract 62: tbIDEAutomation pinned at 0.25.0 (2026-12-27, tblaunch 62.0, BETA 1064)

The plan is plan/PLAN-pin-0.25.md, step 1. The owner made it a contract of its own, first for 0.22.0, then moved it to
0.23.0, and to 0.25.0 (`5bc6c1d`) once the library had answered tblaunch's two asks. Between 0.17.0 and 0.25.0 the
library only adds. It has seven new sources (`IaProject`, `IaEditor`, `IaProblems`, `IaCapture`, `IaBuild`, `IaConsole`,
`IaDebugger`), each a domain the server builds only when the backend implements its model. tblaunch implements none
yet. So `tBLaunch.json` takes the seven, which it needs because `IaServer` names their classes, and
`IA_LIBRARY_WANTED` is 0.25.0. `IdeWebViewBackend.Capabilities` drops `compile.started` and `compile.ended`, which the
server lists itself with a link from 0.20.0; it drops duplicates, so the list did no harm. hello lists the same names.
What a client sees change is the library's:
- `configure` with projectOpens "hold" is answered `unsupported` unless `projectOpens.hold` is served
  (`ide.setProjectOpens` was never served here);
- `ide.get` has `version` (0.24.0).

**The conformance suite and the project.** Up to 0.23.0, `test/conformance/lib/ide.mjs`'s `startIde` unshifted the
project in front of the args template. So a file whose `before()` gives the fixture project started `tblaunch <folder>
ide --automation ...`, which tblaunch refuses as a command line. The pipe was never made, and every case of the file
failed `connect ENOENT` before it could reach its `skipUnless`. tblaunch asked the library's session on 2026-12-27 for
two things: a place for the project, and a way for a backend to serve only part of a model. 0.25.0 answers both:
- the `{project}` placeholder, which `experiments/automation/conformance.mjs` now puts after `ide`;
- `IaWithheld`, for the later steps;
- a file whose IDE cannot be set up skips or fails each case on its own.

**Checked:**
- On 0.22.0, `jobs/automation.job.json` (`20261227-180622-51396-90da`): 12 of 13 units. Conformance: 71 tests, 38
  passed, 3 skipped (the private clipboard's), 30 failed (all of capture, editor, problems and project).
- On 0.23.0 (`20261227-190122-81856-e322`): 12 of 13 units. Conformance: 82 tests, 38 passed, 3 skipped, 41 failed (all
  of build, capture, console, editor, problems and project, each `ENOENT` on the pipe).
- On 0.25.0 (`20261227-193836-68916-9103`): 13 of 13 units, `compile`, `compile-load` and `hold` among them.
  Conformance: 88 tests, 38 passed (the same 38 as on 0.22.0 and 0.23.0, and as on 61.0), 50 skipped, none failed.
  The skips name what tblaunch does not serve: `project.get` and the other project names, `capture.raster` and the
  other capture names, and the private clipboard's.
- `jobs/relay-hold.job.json` on 0.25.0 (`20261227-194223-81484-5fcf`): 3 of 3.

## Contract 63: the compiler model (2026-12-27, after tblaunch 62.0, tbIDEAutomation 0.25.0, BETA 1064)

The plan is plan/PLAN-compiler-model.md (step 2 of plan/PLAN-pin-0.25.md), the owner's word with its four decisions as
recommended. Its facts are plan/PLAN-pin-0.25.md's "Measured for the compiler model" (`jobs/automation-facts.job.json`).
Built in five steps: the rows (`8eec1a0`), the page hook (`b1f2804`), the actions (`bb2a880`), the crash events and
`test.killCompiler` (`d8d814e`), and the contract's text and version 63.0 (CONTRACT.md 2.8, "The compiler model", and
its Version 63). Not installed until the owner says so.

- **Left for later.** What `compiler.crashed`'s `restarts` counts (the plan's open point 2: crashes in a row) is to be
  put to the library's session, whose answer may change SPEC.md's wording. Whether File > Close Project empties the
  rows at the close itself (open point 3) matters for the project model. The problems and compiler cases of the
  conformance suite that need `project.get` skip until the project model is served.

- **The rows from the relay.** `ProblemStore` keeps each file's latest publish of the followed compiler and gives them
  in the panel's order; the library orders files of one base name by full name. On `projects/problems-facts` the 12
  rows, their order and the counts are the facts' exactly, and equal `compile.ended`'s rows as sets.
- **The page's state through a hook.** The services and licence badges and the filters differ from anything tblaunch
  could compute (the panel shows every row before its first resync; the services badge says operational in Safe
  Mode), so a document script observes them and calls `HostApp.AutomationView`. **A read on what a host-object call
  returns stalls the page**: the first build did `hostAppObject.AutomationView(...).catch(...)`, and from then on the
  page's own host calls went unanswered. The page stopped after `GetIDESetting("LICENCEAGREEMENTV3")`, so no compiler
  started and every project unit failed. With the result left alone, nothing stalls. The likeliest reading, not
  proved: a member read on the WebView2 proxy's result goes to the host as a call of its own, with a function as its
  argument.
- **The filters move under a check**: after the first settle the page may load the project's saved state and hide
  hints and infos (seen in one run of `problems` and not in another), so the checks follow the filters problems.get
  reports rather than expect one state.
- **Completion of an action** needs both settles: tblaunch's own (`RelayEvents`) and the link's round. Answered at the
  first alone, `compiler.get` still said compiling; the link ends its rounds in `Tick`, after which `RelayFeed` tells
  the backend. A Safe Mode compiler's start is too early to complete `nocompile`: the page is still loading the project
  into it, and the next request's command was lost; its services badge reading operational comes after the load. And
  a page command can be lost in a modal state, so every target goes through the toolbar's list.
- **A crash has three witnesses, and is told once.** The page starting the next main compiler without ending the last,
  the page ending one already gone, and the relay feed's exit check each can see it first (in the facts the exit check
  comes 0.6 s after the kill and before the page's restart, while at the third crash the Safe Mode compiler starts
  before it), so `HostState.MainLost` takes the first and ignores the rest by pid. `test.killCompiler` ends the process
  alone, not its job, as `facts.mjs`'s outside kill did: ending the job would be the page's own end, and hide the crash.
- **Checked** (each `jobs/automation.job.json`): step 1, 14 of 14 (`20261227-203729-61824-6dce`); step 2, 15 of 15
  (`20261227-210742-40284-172f`); step 3, 17 of 17 (`20261227-212633-48972-8a06`); step 4, 19 of 19
  (`20261227-214234-70904-8af6`), `crash` and `crash-load` going to Safe Mode at the third kill; 63.0, 19 of 19
  (`20261227-221418-79648-5fea`). Conformance each time 88 tests, 38 passed (the same 38), 50 skipped, none failed.

## Contract 64: tbIDEAutomation pinned at 0.31.0 (2026-12-28, tblaunch 64.0, BETA 1064)

The owner's word, on the library's session's message of 0.31.0 (`0703375`, protocol 1.0). Between 0.25.0 and 0.31.0
the library adds six sources (`IaPreferences`, `IaDesigner`, `IaRegex`, `IaSubstitute`, `IaTest`, `IaWeb`), which
`tBLaunch.json` takes because `IaServer` names their classes; `IA_LIBRARY_WANTED` is 0.31.0. tblaunch implements none of
the new models. 0.31.0's one breaking change, `IaProjectModel.CloseProject`'s `IaCloseAnswer`, does not reach tblaunch,
which implements no `IaProjectModel`.

**The holds are the library's.** From 0.29.0 `IaTests` serves `test.holdResponse` and `test.releaseResponses` over the
compiler link whenever the host sets one, and lists them and `test.responseHeld` in hello; the backend never sees them.
So the backend's own handlers (contract 61) went, with the names it listed. What a client sees change is the
library's: a channel the relay cannot hold (formImage, liveBackup) is answered `refused`, where tblaunch answered
`invalidParams`; a count has no upper bound. `hold` checked the line the backend wrote at the release, which went
with it; it now counts the relay's own lines (one message held, one let go). Also the library's: configure refuses a
substitution or forbidden pattern meant as a regular expression that does not compile.

**Checked:**
- `jobs/automation.job.json` before the handlers went (`20261227-234402-84060-518a`): 18 of 19, `hold` failing on the
  missing line only (held 1, released 1, the compile settled).
- After (`20261227-235114-92052-81ec`): 19 of 19. Conformance: 124 tests, 42 passed, 82 skipped, none failed. The four
  new passes are `test.holdResponse`'s checks, `test.killCompiler`, the lifecycle's "the real registry and the user's
  profile are the same after a run" and the waits' "each view read twice between two wait.idle is identical".
  `modal`, `input` and `isolation` skip on what tblaunch does not serve (`project.get`, `options.get` and the rest).
- `jobs/relay-hold.job.json` (`20261227-235701-21304-cee1`): 3 of 3.

## Contract 65: tbIDEAutomation pinned at 0.32.0 (2026-12-28, tblaunch 65.0, BETA 1064)

The owner's word, on the library's session's message of 0.32.0 (`65dd840`, protocol 1.1). Between 0.31.0 and 0.32.0 the
library adds `test.requestPackageList` and `test.openLink` to `IaTestModel` and to its catalogue, and no source. tblaunch
implements no `IaTestModel`, so nothing of its own changes; `IA_LIBRARY_WANTED` is 0.32.0. **A client sees one change:
hello's `protocol` is 1.1**, where 64.0 says 1.0, so the install that carries this is a contract of its own. The
`lifecycle` check's "hello: protocol" moves to 1.1 with it.

**Not served, for later** (the library's message): its add-in case needs `ide --addins <dir>` (a command-line change)
and the console, project and input models; its SVG case needs `capture.vector` and `capture.raster`. The library's own
job makes both folders of `tblaunch build --out` because tblaunch makes only the last; whether `--out` makes the whole
path is a contract question.

**Checked:**
- `jobs/automation.job.json` before the check moved (`20261228-001826-44600-9e31`): 18 of 19, `lifecycle` failing on
  "hello: protocol 1.0" alone (`{"major":1,"minor":1}`).
- After (`20261228-002415-84316-abcd`): 19 of 19. Conformance: 128 tests, 42 passed (the same 42 as on 0.31.0), 86
  skipped, none failed.
- `jobs/relay-hold.job.json` (`20261228-002350-87176-ace1`): 3 of 3.

## Contract 66: `--out` makes the whole path, and `restarts` is the page's count (2026-12-28, after tblaunch 65.0, BETA 1064)

### `--out` makes the whole path

The owner's word (2026-12-28), on the library's session's report that its job makes both folders of `tblaunch build
--out {jobdir}\addins\<arch>` because tblaunch made only the last. `Session.PrepareOut`, which `build`, `run` and
`serve`'s `open` share, now makes the folder with every missing folder above it (`MakeFolder`): `CreateDirectoryW`,
and on `ERROR_PATH_NOT_FOUND` the parent first, then the folder again. It stops at a drive or share root, and a folder
made above one that fails stays. A path that exists, as a folder or as a file, is taken as before; a folder below a
file fails with the error of the last try (3), and the refusal's wording is as before. Not `SHCreateDirectoryExW`,
which `HostFiles.EnsureFolder` uses: it refuses a path over 248 characters and says nothing of which folder failed.
Only a call that failed before now works, so no tool that works today sees a change.

**Checked by** `jobs/build-out.job.json` (`experiments/build-out/out-check.mjs`, on win32 and win64): `deep` (three
missing folders), `existing`, and `blocked` (a folder below a file, exit 2).
- `build-out` 3 of 3 (`20261228-173226-27488-962f`); `lost-after-exe` 3 of 3 (`20261228-173236-4824-e85a`).
- `serve` (`20261228-173248-46396-11d4`): 38 of 44. `ops-32` and `ops-64` failed "open with an out that cannot be made",
  whose `no\such\folder` is now made; the check's folder is now below a file (`tests/serve/serve-check.mjs`).
- `serve` again (`20261228-173626-75788-f560`): 39 of 44, `ops` passing, `big-64`'s "Session.twin, an error" failing
  once. That check compares the rows after an edit with a fresh compile's; it passed in every earlier serve run kept, in
  the run before this one, and in three more tries alone (`20261228-174008-72000-6927`). The log cuts the line at
  3,000 characters, so where the rows differed is not known.
- The four `load-*` units, not run behind those failures, with what they follow: 35 of 35
  (`20261228-174109-61620-3dae`).

### `compiler.crashed`'s `restarts` is the page's count

The owner's word (2026-12-28), on the library's answer (SPEC.md 3.6, "Crashes and health", tbIDEAutomation 0.33.0):
`restarts` is the number of crashes the IDE counts towards Safe Mode, this one included, by the IDE's own rule.

**The page's rule** (BETA 1064, `ide/main.js`, `connectionStateChanged` and `autoRestartHistory`): when all four
connections of the main compiler are down, and not because the page ended it, the page pushes `performance.now()` onto
`autoRestartHistory` and restarts the compiler; when the history holds more than three entries and the fourth from the
end is less than 60 s old, it sets the target to `nocompile`, says "Compiler crash loop detected", empties the history
and restarts in Safe Mode. It also empties the history in `restartCompilerSafely` (its own restart and retarget), in
`closeProjectNow`, and on a socket's error. The history holds one entry from the page's own start (the facts' crash
rounds read 1, 2, 3 before each kill: `automation-facts`, `20261227-200429-19548-09b8`, `crash-32`), so quick crashes reach Safe Mode
at the third, and a crash more than 60 s after the last needs three more within 60 s.

**As built** (`HostState.MainLost`): the times of the lost main compilers the page still counts (`crashAt`); at each one
those 60 s old or more go, this one is added, and `restarts` is how many are left. `StartCompiler` empties the list at
a main start that is not after a crash (the page's own restart or retarget, as `crashRun` was reset before) and at a Safe
Mode start. It follows the page's rule rather than reading the page's history: tblaunch can learn of the crash
(`RelayFeed`'s exit check) before the page has pushed its entry, and at Safe Mode the page has emptied it before it asks
for the next compiler. tblaunch's time of the crash is within a second of the page's, which matters only for a crash
almost exactly 60 s after another. A beta that changes the rule changes the count, and `crash-gap` fails.

**Checked by** the new `crash-gap` unit of `jobs/automation.job.json` (0.27, committed before it ran): one kill, 65 s,
then kills until Safe Mode. `automation` 20 of 20 (`20261228-195103-69628-72ea`): `crash-gap` restarts 1, then 1, 2, 3,
4 after the gap and Safe Mode at the fifth kill, the page's own count agreeing with the rule; `crash` and `crash-load` 1,
2, 3 and Safe Mode at the third, as before. Conformance (tbIDEAutomation 0.33.0) 128 tests, 42 passed, 86 skipped, none
failed.

## Contract 67: `ide --addins <dir>` (2026-12-28, after tblaunch 66.0, BETA 1064)

The owner took `--addins` on 2026-12-28 as a contract change, a plan first; then plan/PLAN-addins.md and its three
decisions as recommended, with the rule that a junction is removed without recursing into it. The plan holds the facts
(`jobs/addins-facts.job.json`: units `install`, `junction`, `no31`, `hook`) and the design; this section says what the
build added to them.

**How the compiler finds its add-ins** (the plan's "Measured", facts 1 to 8): the page sends StartCompiler (40) and
LoadAddins (31) with its `commonFolderRootPath` for every compiler; 40 alone loads none; 31 loads
`<install>\addins\<arch>\`, the install found from the compiler's own path as given, and `<root>addins\<arch>\`, the root
needing its trailing backslash; each 31 adds, the same root twice lists its add-ins twice; a root whose `addins` is a
junction loads through it.

**As built** (`426fdd8`): `Sources/Ide/IdeAddins.twin` makes `%TEMP%\tblaunch-addins-<pid>-<n>\` with the linked install
and a root per folder; the junctions are mount points made with `FSCTL_SET_REPARSE_POINT` (no privilege needed), and
`RemoveTreeSafely` unlinks each reparse point with `RemoveDirectoryW` and never enters it. `HostState.StartCompiler`
starts the stub from the linked install's `bin\` (the page server still from the install's). `PageHook.AddinsHookSource`
makes `RequestStartCompiler` and `RequestLoadAddins` accessors before `main.js` runs; the first getter with the page's
socket there wraps the socket class's `request1`, which turns 31 into one 31 per root, or 32 with none. The
StartCompiler getter is needed because the method in `this.webSocket.request1(RequestLoadAddins, ...)` is found before
the argument's getter runs (the hook unit's run before the last: the first compiler got the page's own 31).
`Session.RemoveTree` got the junction rule too: it read only the attributes' first byte, so it entered a junction as a
folder, which no work folder of `compile`'s held, but a later one might have.

**What building it found.** The automation hook asks the compiler for its add-ins once the services read operational,
and on the first compiler that request went out about 3 ms after 40, before the hook's 31s were answered: the wire had
the right 31s and every report was empty (the `addins` check's first runs, `20261228-210740-71132-0ed6`,
`20261228-211710-31260-f7f5`). The add-ins hook now reports itself once its last 31 (or the 32) is answered; the
compiler answers in order, so its report comes last and is the one the backend keeps.

**Measured while it was built, and not to be relied on by a hook in tblaunch** (the plan's fact 12): a script put in by
CDP's `Page.addScriptToEvaluateOnNewDocument` runs only after `Page.enable`, as the documentation repository's
`tb-defaults.mjs` does, and a start page reloaded that way is not a started IDE. From this the rule in WIP.md: before
working out how to start or drive the IDE, look at the documentation repository's tooling first.

**Checked by** `jobs/automation.job.json` with the new `addins` unit and four more refusals, on `426fdd8`: 21 of 21
(`20261228-212143-11312-7033`). `addins-none`: no add-in listed, `addinsRoot` empty, the wire with no 31 at all, though
the private APPDATA held one. `addins-two`: exactly the two folders' add-ins for the first compiler, after
`compiler.restart` and on win64, each compiler's wire a 31 for root 1 and then root 2 and no other; after quit no
`tblaunch-addins-*` folder and no reparse point in the private TEMP, and the install's 10 add-in DLLs where they were.
Conformance 128 tests, 42 passed, 86 skipped, none failed, as on 66.0: its add-in case skips, since this job builds no
add-in for the suite; it also needs the console and input models. On the 67.0 sources (the contract's text and the
version) again 21 of 21 (`20261228-213645-77492-46c8`), `hello`'s product `twinBASIC IDE in tblaunch 67.0`, conformance
the same.

## Contract 68: a project folder's work folder in the profile (2026-12-28, after tblaunch 67.0, BETA 1064)

The library's session found, in a run against 66.0, that `ide <folder> --automation` kept the folder's work folder in
`%LOCALAPPDATA%\tblaunch\trees\` and told the client the packed file in `ready.project`, where SPEC.md section 1 puts
every piece of file state in `--profile` and a client expects back the folder it gave. The owner took
plan/PLAN-tree-profile.md and its four decisions as recommended the same day.

**As built** (`8c4ea11`): `IdeTree.TreeBegin` first takes the named mutex `Local\tblaunch-tree-<key>` (`CreateMutexW`, not
owned, then `WaitForSingleObject` 0: `WAIT_OBJECT_0` or `WAIT_ABANDONED` own it, anything else is the refusal it gave
before), in every mode, beside the lock file a run without `--automation` keeps. Under `--automation` the work folder
is `<profile>\tblaunch\trees\<key>`, so the lock file, `state.json` and the left-over check are there too. `TreeShown` is
the folder for a tree, `HostOpts.Project` otherwise, and is what `ready` and `ide.get` give; `HostOpts.Project` still
names the packed file for the page and the compiler. `TreeEnd` releases the mutex.

**What building it found.** `IdeTree` removed its work folder, `staged` and `conflict` with the documentation
repository's `FileSys.RemovePath`, which enters any entry with the directory attribute, a junction among them: contract
67's text, which said anything tblaunch removes is removed without following one, was wrong there. They are now removed
with `IdeAddins.RemoveTreeSafely`; `FileSys.RemovePath` is left for the single files of a tree it deletes. `FileSys` is
the documentation repository's code, which this repository does not change or vendor.

**Checked by** the new `tree` unit of `jobs/automation.job.json` (a private `LOCALAPPDATA`), on `8c4ea11`: 22 of 22
(`20261228-215759-72328-f25b`). `ready` and `ide.get` name the folder; the counts are the project's; a second run with
another profile is refused, exit 2, `exiting {why: "commandLine"}`; the work folder in the profile holds
`ProblemsFacts.twinproj` and `state.json`, and the private `LOCALAPPDATA` has no `tblaunch\trees`; a run ended by its pid
(`taskkill /F`) leaves the mutex to the next, which reaches `ready`. Conformance 128 tests, 42 passed, 86 skipped, none
failed. `jobs/ide-tree.job.json` 15 of 15 (`20261228-220349-14384-0d78`): `ide <folder>` without `--automation` as before,
its second-run refusal by the lock file and the mutex both. Not checked: the `--export` half under `--automation`, which
needs a save a client can ask for (the project model). On the 68.0 sources (the contract's text and the version) the
automation job again 22 of 22 (`20261228-220630-2812-7a07`), `hello`'s product `twinBASIC IDE in tblaunch 68.0`,
conformance the same.

## Contract 69: tbIDEAutomation pinned at 0.34.0 (2026-12-28, after tblaunch 68.0, BETA 1064)

The library's answer to contract 67's open point (one `addinsRoot` for several `--addins` folders): 0.34.0 (tag
`0.34.0`, `7f47adb`, protocol 1.2) replaces `IaCompilerModel.AddinsRoot() As String` with `AddinsRoots() As Collection`
and writes `compiler.get`'s `addinsRoots` from it, and `addinsRoot` itself, as the first folder followed by `\<arch>`: the
value 67.0 and 68.0 built. The owner took plan/PLAN-pin-0.34.md and its two decisions as recommended the same day: its
own contract, and the conformance unit given `--addins`.

**As built**: the submodule at `0.34.0` and `IA_LIBRARY_WANTED` with it; `IdeWebViewBackend.IaCompilerModel_AddinsRoots`
gives a new Collection of `HostOpts.AddinsDirs`' Strings (full paths, no trailing separator but a drive's root, in
order: `HostOpts`' `--addins`); `IdeAddins.FirstRoot` went, since the library builds `addinsRoot`. No source was added
to the library, so `tBLaunch.json`'s includes stay. `experiments/automation/conformance.mjs` takes `--addins <dir>`:
it builds the suite's `test/conformance/addin/ConformanceAddin` with the job's tblaunch into `<dir>\win32` and
`<dir>\win64` and hands the suite `--addins <dir>`; `jobs/automation.job.json` (0.28) passes `{jobdir}\addins`.

**Checked by** `jobs/automation.job.json` on the 69.0 sources: 22 of 22 (`20261228-222512-60328-aa81`). `hello` gives
protocol 1.2 and product `twinBASIC IDE in tblaunch 69.0`, the same names; `compiler` and `addins-none` see
`addinsRoots` `[]`; `addins-two` sees `[A, B]` in that order for win32, after `compiler.restart` and for win64.
Conformance 129 tests, 43 passed, 86 skipped, none failed: the new "compiler.get's addinsRoots names the --addins
folder, and addinsRoot its subfolder of the arch" passes; the add-in shortcut case still skips (`console.wait`,
`input.key`). `jobs/relay-hold.job.json` 3 of 3 (`20261228-222513-61500-05bd`).

## Contract 70: the console model (2026-12-28, after tblaunch 69.0, BETA 1064)

The owner chose the console model next, and took plan/PLAN-console-model.md's five decisions as recommended: the lines
from the page, one contract built in steps, the kinds by the page's classes, BETA 1042's second clear undone, and the
library's suite to wait on `ready.project` instead of `project.get`. The library's session made that last change.
The plan's facts were measured by `jobs/console-facts.job.json` (its "Measured").

**Why the page and not the relay.** The relay sees the debugger channel's `output` and `clearDebugConsole`. The page
also writes about forty lines of its own through `debugOutputLine` (the input's echo, the "time taken" line,
`[PROJECT]`, `[COMPILER]`, `[PACKAGES]`). Two of the three clears never reach the wire: the Clear command, and a
project's close. The time a line shows is the page's too. The documentation repository's tooling reads the console from
the page's list for the same reasons (`scripts/lib/tb-ide-console.mjs`).

**As built**: `PageHook.ConsoleHookSource`, a document script under `--automation`, makes `debugConsoleContent` an
accessor on `window` before `main.js` runs. Its setter sets the list's `useCachedItemHeights` false, which is the
documentation repository's `console-cleared-at-open` fix. It also wraps the list's `addItem`, `updateItem` and `clear`,
and the global `resyncDebugPanelOptions`. At the first entry it wraps DAPSocket's `event_stopped*` handlers, all but
`stopped_execution`. It sends `{console: [...]}` batches through `AutomationView`, at most every 100 ms or at once at
5000 ops. A clear's `by` comes from its stack: inside `event_clearDebugConsole` it is `program`, inside
`restartCompiler` it is `projectClose`, and anywhere else `command`. The page's `isClosingProject` is already false by
the time a close clears the console. `IdeWebViewBackend` implements `IaConsoleModel` and feeds `IaServer.Console`.
`Execute` sets the input by `Runtime.evaluate` and presses Enter by `Input.dispatchKeyEvent`, both through
`HostForm.PageCdp`. A `KeyboardEvent` dispatched from script does nothing (fact 6). The run completes at the "time
taken" line after its own echo, or paused at the hook's first stop (protocol 1.3, tbIDEAutomation 0.35.0, the owner's
pick). `console.input` is withheld.

**A flood's cost is the library's.** `Flood 200000` took 35.9 s end to end (`20261228-231919-82036-aa6e`). tblaunch
parses the page's batches in about 0.01 ms a line, and `IaConsole.AddLine` with a `console.*` subscriber takes about
0.1 ms a line. The answer for 200,000 lines took 3.8 s. The check floods 20,000 lines, within the library's own
timeout. The numbers are with the library's session, and whether to batch `AddLine` is the owner's call there.

**Checked by** `jobs/automation.job.json`: its `console` and `console-64` units through `lifecycle-check.mjs`'s
`console` case, and the conformance suite, whose console cases ran against tblaunch for the first time.

## Contract 71: a build of `ide <folder>` beside the folder (2026-12-29, after tblaunch 70.0, BETA 1064)

plan/PLAN-tree-build.md, its three decisions taken by the owner as recommended. The fault was seen before the fix: the
new cases of `jobs/ide-tree.job.json` on 70.0's `IdeTree` (`20261229-001905-21568-5b79`) had `build`, `nopath` and `package` built, exit 0,
and no built file left anywhere.

**As built**: `TreeBuildPath` (`Sources/Ide/TreeBuildPath.twin`) edits the text of the packed `Settings`, and
`IdeTree.BuildBeside` and `OwnBuildPaths` call it at the pack and at each export. It works on the text because a parsed
document written out again would differ from the tree's bytes, and a save with nothing changed would rewrite `Settings`.
A value is put back when it decodes to the one put in, so it is found again after the page has written the settings
out anew (the `setting` and `nopathset` cases). `Remember` now runs before the settings are changed, since an included
`Settings` is compared with its own packed bytes.

**Facts, BETA 1064.** A change of `project.description` or `project.buildPath` through the page's own
`fileHandler_config.saveSettings` is applied with no restart (push 235, SettingsFileChangedHot), and the next build
goes by it. A clean sends no push 236, only `doBuild`'s reply.

**Not looked at**: whether the compiler takes `${SourcePath}` in other letter cases (only the exact spelling is
replaced; any other builds where it did before, and the kept work folder covers it); `project.fusionBuildPath`, which
is changed by the same code and built by no check; what a package's file holds of its build path, since packages are
left alone.

**`console.execute`'s Enter could overtake its text** (70.0's fault, found by `automation`'s `console` failing once,
`20261229-002554-43216-6f0b`: the echo was an empty line, the compiler answered "bad request", and the request had no
answer). The text went in by `Runtime.evaluate` and the Enter by `Input.dispatchKeyEvent`, sent one after the other in the
belief that a DevTools session runs them in order. It does not keep a script and an input event in order. The new case
`consolebusy` of `lifecycle-check.mjs` spins the page's thread 120 ms in each 140: on the old code the first run got no
answer, on both arches (`20261229-003418-40948-96bc`), and with the Enter sent from the evaluate's answer
(`IdeWebViewBackend.CdpResult`) 40 runs of 40 passed on each (`20261229-003514-93092-586b`).

**`problems.setFilters` could be undone by the page's restore** (63.0's fault, found by `automation`'s `problems` failing
once, `20261229-003659-73700-a93c`). The panel shows every row until the page restores the project's saved state, some
0.5 s after the first compile there. Filters asked for in between that matched the panel were answered with nothing
sent, and the restore then set the saved ones. The page hook now reports `restored`, from the page's
`doneLoadingMetaState` for the compiler it has (Safe Mode calls it too). The backend keeps the filters until then, and
its `ui` condition is not held meanwhile, which is what the library's answer waits for. The case `filterslate` starts the
restore 3 s late: on the old code the filters went back (`20261229-004441-19176-20f4`), and now they stay
(`20261229-004534-60740-48f6`). A request that names one filter alone, sent before the restore, takes the other as the
panel shows it then, which is on: the library fills it in.

## Contract 72: the build model (2026-12-29, after tblaunch 71.0, BETA 1064)

plan/PLAN-build-model.md, its decisions and "Measured"; what was built, step by step, is in its "Built so far".

**As built**: `PageHook.ConditionsHookSource` reports the page's `lockUICount` and `licenceIsSet`; `ConsoleHookSource`
reports each `doBuild`, its reply, a run's start and end and the debugger connection's close, in the queue of the console's
lines, so that a build's end cannot overtake its lines. `BuildWatch` (`Sources/Ide/BuildWatch.twin`) makes the builds and the
runs of them, and `IdeWebViewBackend` implements `IaBuildModel`. The verdict is `BuildLogRule`'s, whose one state is
BuildWatch's under `--automation`: `RelayEvents` does not feed it there, and its log has no build verdict of its own.

**Three things that were wrong first**, each found by the new checks:
- The conditions' reports went through `HostFiles.Later`, whose timer comes after every other message, so a request was
  answered from the conditions before a report the host had (`20261229-005841-35196-a83d`). They are taken in the call.
- A lost compiler was looked for as a new `DAPSocket`. The page keeps one and connects it again, so a build whose compiler
  was killed never ended (`20261229-132059-13800-059d`). The WebSocket's `close` tells it.
- The page's "restarting from MEMORY" line, printed before that close, went into the lost build's log. It is left out.

**Checked by** `jobs/automation.job.json`: `conditions`, `build-plain`, `build-errors`, `build-llvm`, `build-rab`,
`build-rab-ends`, `build-rab-stops` and `runs`, four of them on tblaunch64 too. Each variant of `projects/build-facts` has
an IDE of its own, and `tblaunch build` gives the same verdict on those it is asked about. The conformance suite's build and
clean cases, and its four `[RunAfterBuild]` cases, pass with tbIDEAutomation 0.37.0. At 0.36.1 the build case could not:
it did not wait for the licence, and its fixture was an EXE with no `Sub Main`.

**Not looked at**: a DLL that cannot be deregistered, whose box Build and Clean show; a package's build; a build that
registers.

## Contract 73: the project model's reading half (2026-12-29, after tblaunch 72.0, BETA 1064)

plan/PLAN-project-model.md, its decisions and "Measured"; what was built, step by step, is in its "Built so far".

**As built**: `PageHook.ProjectHookSource` reports the page's project state, its opens and its closes, and gives the host
`tblaunchRead` for `project.readFile` and `project.settings`. `ProjectTree` (`Sources/Ide/ProjectTree.twin`) keeps the
compiler's file tree with its pushes 253 to 255 applied, since the tree comes once for each compiler and the relay's copy
went stale at the first file made. `IdeWebViewBackend` implements `IaProjectModel`; the rest of SPEC.md 5.7 is withheld.

**Three things that were wrong first**, each found before the install:
- fs `ReadFileContent`'s reply code 1 was taken for "no such file". It is a file held in the system's ANSI code page, a
  `.bas` or a `.cls` (`20261229-145516-2732-ab45`).
- After a crash with an edit unsaved, two `project.dirtyChanged` came: the page works `projectIsDirty` out anew over several
  turns. The hook keeps its value while the page's `isRestarting` is set.
- `project.saved` was raised at the end of `RelayEvents.SaveAnswered`, which returns early when the command line named no
  project, or when its file cannot be read. So a project opened later in a run started with none raised no
  `project.saved`. Found by reading; it is now raised beside that call, and the case `projectnone` checks it.

**Not checked**: a dropped file's `dragDrop`; File > Open's `menu` with a file chosen, since every host dialog is cancelled
under `--automation`; an ANSI file with characters past ASCII, which is to come as `data`.

## Contract 74: opening, closing and saving a project by request (2026-12-29, after tblaunch 73.0, BETA 1064)

plan/PLAN-project-open.md, its decisions and "Measured" (`jobs/project-open-facts.job.json`); what was built, step by step, is
in its "Built so far".

**As built**: `PageHook.ProjectHookSource` does each request in the page (`tblaunchAct`, `tblaunchGo`, `tblaunchDrop`), and
`IdeWebViewBackend` starts and ends it (`ProjectAct`, `ActReport`). `IdeTree` ends a tree when its project is closed
(`TreeFinish`) and begins another in the same run (`TreeOpen`).

**What the page does that a client must not see**, each measured first:
- It loads a project a second time by itself when the compiler was started with another DEP or large address setting, which
  73.0 told as a close and an open. The host learns the next project's path from the hook now, and starts the right one.
- Closed while its compiler restarts, it can stay locked for good, load the project all the same, or never finish the
  close. So a request waits until the restart is over.
- When the compiler goes away during a save, its callback never comes, and its time-out box comes 20 s later over the next
  compiler, which its OK would restart. The hook stops those timers.
- It says "not found" for a file another process holds open. The file is tried before anything is closed.

**One thing that was wrong first**: a request whose time had run out was dropped and not ended, so the library refused every
later action as `busy` (`20261229-160203-93640-9999`).

**Not checked**: a folder with includes or links opened by request; a project of tblaunch's own size.

## BETA 1067 re-check (contract 75)

2026-12-29 and 30, the owner's word, begun with tblaunch 74.0 as released; contract 75 is installed as 75.0
(`20261230-122644-145892-dbb3`). Results in `out/recheck/1067/`.

**What 1067 changed.** Eight files differ from 1064's install: the two compiler DLLs, `twinBASIC_ide_win32_2.dll`, `main.js`,
`build.js`, and the packages VBRUN, VB and WinNativeCommonCtls. The cache server's pipe is still v6 (step 1: done). `main.js`
gained some statements in the form designer, and one thing that is the host's to do:

**`EnableWindow:<handle>`.** Once a compiler has the project loaded, the page asks it for a window (root request 48,
GetIDEHandle) and gives the host the answer as `ReadFileDataBase64("EnableWindow:<handle>")`. Measured by
`jobs/ide-handle.job.json`: it is the IDE's own main window, in the shipped IDE and under tblaunch, and the shipped host
enables it. With that window disabled from outside, and the compiler restarted, the shipped 1067 has it enabled again, and
tblaunch 74.0 leaves it disabled (`20261229-211124-16600-2048`), since it takes the text for a file's path and answers "".
So under 74.0 a window left disabled when a compiler goes, as by a program's dialog, stays so. That a dialog does leave
it disabled was not tried. **Built, installed as 75.0:** in `HostApp.ReadFileDataBase64`, `EnableWindow:<n>`
enables the window when `<n>` is tblaunch's own form, no other, and answers ""; `48=GetIDEHandle|none` is in `Codec.twin`'s root
names and in `probe/applayer.mjs`. The job then passes 3 of 3 on 1067 (`20261229-213131-34888-e09a`): tblaunch's window is
enabled again after the next compiler's start, as the shipped IDE's is.

**The jobs, on 74.0's sources with `--param beta=1067`:**

| job | result |
|---|---|
| `automation` | 57 of 57 (`20261229-201300-31436-47c2`), and the two load units (`20261229-211742-31204-7d82`) |
| `relay-hold` | 3 of 3 (`20261229-203310-60680-4b03`) |
| `ide-tree` | 26 of 26 (`20261229-203358-24580-5231`) |
| `landing` | 30 of 31 (`20261229-211016-14556-8dcd`): `3-run` has 258 findings, in 253 samples |

**`3-run`'s findings are all of two packages**, VBCCR18 (150) and VBFLXGRD18 (108), nearly all "No such interface supported"
(-2147467262). On 1064 the same check had none that evening (`20261229-200341-39696-0482`). **The shipped 1067 raises the
error too**, with no tblaunch in it: `jobs/beta-controls.job.json` has the shipped IDE run a small staged batch of each
package (`20261229-212710-76608-96ef`). In the shipped 1067 both samples begun of each raised it, and in the shipped 1064 none
did. (Of VBCCR18's batch the probe counted two samples begun on 1067 and one on 1064, which was not looked into.) One sample
by itself runs on both, in the shipped IDE (`20261229-212458-54848-1bfa`) and under tblaunch (`20261229-212542-79268-375b`).
**So it is 1067's and not tblaunch's.**

**Two samples of the package in one project bring it on** (`jobs/beta-bisect.job.json`, `20261229-220441-57060-a739`, with
tblaunch 74.0): VBCCR18's `CheckBoxW.md#2` with `#5`, and VBFLXGRD18's `Enumerations/CellsAndAppearance.md#1` with `#2`. On 1067
one of the two raises the error; each by itself does not, and on 1064 the pair does not. Not every pair does: VBCCR18's
`Animation.md#2` with `CheckBoxW.md#1` ran clean. What the two samples share that matters was not looked into. The job's
`vbflxgrd18` unit counted as failed only for its time limit; the single runs after it show the pair to be the smallest.

**The re-check, `jobs/beta-recheck.job.json --param beta=1067`:**

**`b1` is done** (2026-12-29, the
window command in): of 456 pairs 451 same, 3 explained (as on 1064), 2 unexplained (`20261229-213204-63056-d2cf`, 29
minutes), the 2 `tbbuild`'s exit 3 against tblaunch's 0, at 94% load; those two again, both arches, 4 of 4 same
(`20261229-220117-69304-08f5`). So 453 same, 3 explained, 0 unexplained. The compile check 10 of 10 in both. The full
pass's results are `out/recheck/1067/b1-full.json` and `oracle-full.json`, since the second run wrote over `b1.json`.

**`b2`'s build mode is in parts from job file 0.11** (2026-12-29, the owner): `b2-build-1` to `-8` for the
pairs that cannot register, `b2-build-guarded` for those that can (it alone holds the registry guard), and
`b2-build-merge`, which writes `b2-build.json` and fails if a pair is missing or in two parts. The one unit it replaces,
`b2-build-mode`, kept for its whole run the width it started with, one lane in the run begun on 2026-12-29. To run them
alone: `--only "b2-build-*"`, with `--param only=<regex>` for some of the pairs. Tried on the 72 sample pairs
(`20261230-003626-52276-b872`): each pair in one part, 70 as in the full run, 2 of known kinds differing in the one and not
in the other; the parts took 61 to 128 s, the guarded unit 763 s for its 36 pairs.

**`b2`** (`20261229-221025-70868-dc35`, 8,716 s, 85 to 95% load): row-order 416 of 416, ws-check 541 of 541, handshake 55
of 55, spawn-matrix, kill-check and compile-check passed, flake-loop 0 timeouts, corpus 456 pairs 453 same, 3 explained, 0
unexplained, folder-check 792 of 793 (`interface-extends-itself` win32, as on 1064), np4 text checks 3 of 4 (the known
early-publish note). `codec` tested nothing: this repository has no `probe/run10.sock`, a capture. Build mode 431 same,
6 explained, 19 unexplained, 112 guarded builds with 0 registry differences (`out/recheck/1067/b2-build-full.json`).
- **8 of the 19 are a crash of the win64 compiler seen in that run alone, its cause not known** (ACCESS_VIOLATION at
  `twinBASIC_win64.dll+0047F82B`): `addin-shortcut-ctrl-alt`, `on-property-ignored`, `printtext-colorrgb-ignored`,
  `raiseevent-plain-html-typeerror`, `rootfolder-parent-error`, `toolwindow-no-id`, `layout-loses-addin-toolwindow` and
  `toolwindow-show-suggested-size`. Both sides give exit 5, `tbbuild` with "the build did not start". On 1064 all
  eight build on both sides, both arches (`20261230-003616-188332-de79`), and on 1067 so do win32 and the 12 other win64
  Standard DLLs.
  **It has not come back**, so it is not to be called a fault of 1067's or of those projects. The documentation repository's
  session built the eight on 1067 without it (2026-12-30), and so did `jobs/dll-crash-recheck.job.json`
  (`20261230-155511-184264-704b`, tblaunch 76.0, no `tbbuild`): one alone, and all eight in the guarded phase's own order, after the
  same 18 win64 builds, in an install copy made the same way. The job says FAIL because every build that works differs from the
  crashed one it is compared with. In the run that crashed, the eight were the last eight of the 20 win64 Standard DLLs, from 00:24 to 00:31,
  so it never told these projects from that time. What it had and the recheck did not: tblaunch built from the 75.0 sources, `tbbuild`'s build
  between tblaunch's, an install copy and a cache server some 800 builds and two hours old, and a machine at 85 to 95% load.
- The other 11 are of known kinds: the four known since 1042, 512-byte size units (Sample 1b and Sample 6 win32,
  `step-key-leaves-step-pending` win64), the `[PACKAGE CHECK]` lines (`_Standard EXE (+VBCCR)` win64, Sample 27 both
  arches), and tbbuild's exit 3 (`vb6-attribute-lines-no-effect` win64).

**The checks of the 75.0 sources on 1067, done** (2026-12-30, PicoLanes 0.33.0): `ide-handle` 3 of 3 (`20261230-005808-207660-bb21`),
`relay-hold` 3 of 3 (`20261230-005832-145792-2d80`), `ide-tree` 26 of 26 (`20261230-005846-133488-79cc`), `automation` 59 of 59
(`20261230-010858-60404-76a7`), `landing` 29 of 31 (`20261230-005936-193928-eb9c`). Its two: `3-run`, 253 findings, every one in
VBCCR18 or VBFLXGRD18 (1067's error, above), which passes on 1064 (`20261230-013753-126044-4f87`); and `json-same`, the
"not checked against" note that the installed 74.0 gives for 1067 (24 of 24 the same since the install, `20261230-122709-108252-4078`), 24 of 24 the same on 1064
(`20261230-014124-36024-4532`). `release-check` 4 of 4 on the commit (`20261230-122439-115264-3d05`).

**about-versions** (`20261230-154314-181276-b05c`): About comes in one version on all three hosts, 12 captures a mode, as on
1064. The job's first run (`20261230-154231-147920-c975`) failed for a fault of this repository's and not the beta's:
`wv-job.mjs` still took the documentation repository's `scripts` folder to be two levels above the checkout, where every
other path goes through `tools/docs-root.mjs`; now it does too.

**The run checks' baselines stay 1064's:** 1067's would hold about 250 samples of the two packages failing for its own error
(topics/Betas.md, "Left by BETA 1067").

## Contract 76: a test case by request (2026-12-30, after tblaunch 75.0, BETA 1067)

plan/PLAN-evaluate.md, its decisions, "Measured" and "Built so far". `IdeWebViewBackend` implements the library's
`IaDebuggerModel` for `debugger.evaluate` in the `test` context alone, and withholds the rest of the domain.

- **The page sends the case**, by its own `debugSocket.request`, awaited by `Runtime.evaluate` with `awaitPromise`, so the relay and the
  page's own bookkeeping see a case as they see one the page asked for. There is no limit of tblaunch's: the compiler cannot
  be asked to stop a case, and the library answers the request's `timeout`.
- **A compiler that goes away answers nothing**, so `CompilerGone` ends what it ran: at a crash, at another main compiler's start, and
  at the project's close. It ends a `console.execute` too, which up to 75.0 was never answered then and kept every later
  action `busy`.
- **The library's race** (0.42.0; 0.42.1 has the fix) was found by the `evaluate` check run 24 times under load, not by the 48
  turns of the failing step alone.

## Contract 77: a project held before it opens (2026-12-30, after tblaunch 76.0, BETA 1067)

plan/PLAN-project-hold.md, its decisions, "Measured" and "Built so far". The page's project hook asks the host before each open
(`gate`, `decide`), and `AutomationView`'s own result says whether it is held; `IdeWebViewBackend`'s `ProjectOpening` and
`IaProjectModel_OpeningDecided` are the host's half.

- **Asked, not told**: a flag in the page for `projectOpens` could be behind an `ide.setProjectOpens`. The question costs an open less than
  a millisecond, where `loadProject` asks the host for a setting anyway.
- **The answer can overtake the result** of the call it belongs to: `project.cancel` sent early runs on the next tick. So `decide` takes
  the first of the two for that number, and the other finds nothing to do.
- **While an open is held the page calls `projectClosed`** for a restart, a change of target and a second open. The host's project has no
  path then, so none of them is a close to a client.
- **`ready` for a project that cannot be loaded** never came in 76.0 (`20261230-160452-168616-e9b1`, 60 s): `TryReady` waited for a file
  tree. It rests on `HostOpts.Project`, which `AutNoProject` empties, for a cancel too.
- **The suite's three cases of the hold needed a project file** up to tbIDEAutomation 0.42.1: they started a second IDE on the project
  their file's first IDE has open, and tblaunch refuses a folder that another run has. From 0.42.3 each second IDE has a folder of its own.

## tbIDEAutomation pinned at 0.42.3 (2026-12-30, after tblaunch 77.0, BETA 1067)

`08fc86c`. Its library sources differ from 0.42.1's in the version alone, so tblaunch does the same as before; the suite and the
library's own tools changed. `automation` 62 of 63 (`20261230-193117-136272-3b43`) and its two load units (`20261230-194145-66848-fc9f`),
conformance 146 tests, 75 passed, 71 skipped, none failed, with project folders throughout; `relay-hold` 3 of 3
(`20261230-194135-120092-ee6b`).

**The one that failed was a race of the check's**, `projectopen-64`: `wait.idle` ends at once with `idle: false` while the compiler is
down (SPEC.md section 6), and in a restart there is none between the old one's end and the next one's start. `onProject`'s `settled` now
waits that out by `compiler.get`. The 15 units that use it then passed twice (`20261230-194251-136788-1f8a`,
`20261230-194515-132092-c158`).

## Contract 78: commands, dialog boxes and file pickers (2026-12-30, after tblaunch 77.0, BETA 1067)

plan/PLAN-commands-boxes.md, its decisions, "Measured", "Built so far" and "Step 5, built". `BoxHook` and `CommandHook` are the page's halves,
`PageBoxes` and `IdePickers` the host's, with `IdeWebViewBackend`'s `IaDialogModel` and `IaCommandTable`; tbIDEAutomation 0.43.0 (`4c34408`).

- **A picker's host call does not wait.** Tried first with the wait inside it (`20261230-200003-83436-ee35`): the relay went on, but the WebView2
  delivered no other host call of the page's until that one returned, and the page needs one to load a compiler. So the call answers with a ticket, a timer
  waits for the client, and the page's `promiseCefWrapper` waits for the ticket's answer.
- **The page decides whether a command is enabled**, as it is asked. A copy in the host could be behind: a box takes 135 commands away with no call of
  the page's own setter. That is why the library's command model answers later from 0.43.0 on.
- **`executeIdeCommand` is not used**: it returns the same for a disabled command as for one that ran, and gives a command no arguments. The hook tells the host
  just before it runs the command, so one that throws or holds the page has been answered.
- **The save prompt is tblaunch's own copy** of the page's box, by the page's text and buttons: the Save of the page's `closeProjectSafely` ends nowhere when the save fails.
- **The page's `alert` stopped the page** under `--automation` from 59.0 to 77.0: the browser's own dialog was shown where nobody could close it. The checks of those
  versions ran with `--answer-dialogs` wherever one came up.
- **A race of the check's, not of tblaunch's** (`20261230-205752-131628-4d80`): after a command whose time had run out, the page's answer to the check came about 1 ms before
  tblaunch had taken the command's line, and the next action was `busy`. The check asks again; one more time was enough.

**Checked** on these sources but for the version's number, the changelog and this note: `automation` 72 of 72 (`20261230-205901-1532-64ab`) and its two load units (`20261230-212129-187696-9138`), conformance 146 tests, 75 passed,
71 skipped, none failed; `relay-hold` 3 of 3 (`20261230-212156-192260-4f8e`).

## Contract 79: the debugger's first piece (2026-12-31, after tblaunch 78.0, BETA 1067)

plan/PLAN-debugger.md, its "Measured", decisions and "Built so far". `DebugHook` is the page's half, `PageDebugger` the host's copy, with `IdeWebViewBackend`'s
`IaDebuggerModel`; tbIDEAutomation 0.47.0 (`a008e25`), whose `SetBreakpoint` answers later at this contract's asking.

- **The state goes among the console hook's lines** (`tblaunchOp`), so that a pause is told after the lines printed before it, and is sent at once, not with the 100 ms batch: a client
  waits for it.
- **`wait.idle` straight after a command** needs more than the page's reports, which come after the command's answer. So the host holds the `debugger` condition back from
  a `tbDebug_*` command, or a press on the panel, until the page has told its state after it (`asked`); a disabled command lets it go.
- **The page's `context.atBreakpoint` is not used**: it is 2 at a pause inside a console line's run, and stays 1 after a program that ended by an access violation.
- **The page's `pendingChangeConfirmation` is not used** for an edit under way: a save leaves it set. The hook counts the requests that carry text.
- **A breakpoint set before an edit is answered would be lost** (the documentation repository's `BUGS-TO-REPORT.md`), so the hook waits for the answer first.
- **The page's own count of open variable requests is not used**: a compiler that goes with one open leaves it above 0 for good.
- **The compiler's word on a line is no help**: it takes a breakpoint on a comment. The hook reads the file's text, block comments and all.

## Contract 80: the IDE's elements (2026-12-31, after tblaunch 79.0, BETA 1067)

plan/PLAN-elements.md, its "Measured", decisions and "Built so far". `ElementHook` is the page's half, `PageElements` one reading as the host has it, with
`IdeWebViewBackend`'s `IaElementSource`; tbIDEAutomation 0.50.0 (`29e5616`), whose tree may be read when asked at this contract's asking.

- **No copy of the page is kept.** An edit makes 12,000 to 18,000 changes in 3.5 s, and a copy of the rectangles named another element at 13% of the points with a file open.
- **The page marks a folder's row with its node, and a file's not** (`treeNode`). The first build knew no file of the project tree, which the stand-in page had hidden, being kinder than the page. The
  hook wraps `treeViewItem`'s `render` and notes each row as it is drawn.
- **A handler does not make a button**: 129 "buttons" at first, the panel round the code editor among them. One with nothing in it is a button.
- **Whose a toolbar button is cannot be told**: `createToolbarIcon` brings `id`, `caption`, `threadJobs` and `threadJob`. `threadJobs` is one number for each add-in, but nothing gives its name, and the
  add-ins do not speak in the order in which the compiler lists them.
- **What stands beside a tool window's shadow root is not drawn** (a text `myRoot`), so it is not read.
- **The `--log` file is kept open** (`HostOpts.WriteLog`). It was opened and closed for each line, which cost 7 to 8 ms a line on 2026-12-31, for 79.0 as for this build, where it had been a fraction of one; `console`'s 20,000 lines then ran
  out of its 30 s. Defender's real-time protection, off from 01:44, had come on again at 10:05, and used about a processor's time meanwhile: the likely cause, not proved. Beside 79.0 in one job (`20261231-145854-150820-4673`,
  `jobs/console-control.job.json`): 1.2 s against no end in 40.
- **A run during which the machine slept proves nothing**: `20261231-035535-163184-a5dc` had three units out of time that passed when run again; Windows' log (Kernel-Power 506 and 507) had the machine in standby from 04:06 on, awake for a moment each hour.

## Contract 81: the mouse and the keyboard (2026-12-31, after tblaunch 80.0, BETA 1067)

plan/PLAN-elements.md, its "Measured" (facts 9 to 19) and "Built so far, contract 81". `PageInput` is the host's half (`IdeWebViewBackend`'s `IaInputSink`), `ElementHook`'s `landed`, `dragAt` and
`scroll` the page's; tbIDEAutomation 0.51.0 (`bb96631`).

- **A step is done when its DevTools call is answered**, since the page has been given the event by then. A press takes one call more, for the element it landed on: a listener in the window's capture phase
  notes it at the `pointerdown`, before the page can draw anything anew.
- **A drag needs no interception.** The browser runs a drag that the DevTools mouse began by itself, and nothing is held up. Taken over with `Input.setInterceptDrags`, the drops land too, but the page
  then has a `pointerup` and a `mouseup` after the drop, which a person's drag never gives, and the event that hands over the drag came after the move's answer in 3 of 8 drags.
- **What takes a drop says so at a `dragover`, and a move onto another element gives a `dragenter` alone.** A mouse at rest goes on giving `dragover`; the DevTools mouse does not. So a tab dropped by the
  mouse alone went nowhere (`20261231-152507-47588-37b8`), while a file landed, its last two moves having been over one row. `PageInput` gives a drag's move again until the page has had a `dragover` at the point.
- **The code editor is scrolled by its own call**: the browser's `scrollIntoView` would move the boxes the editor draws its lines in.
- **The library presses a box's button through the sink** once there is one (`dialog.answer`), and no longer by `IaDialogModel.PressButton`.

## Contract 82: a box's handle and the page's own ticks (2026-12-31, after tblaunch 81.0, BETA 1067)

Both met by the library's lane test `addin:references`, the first that clicks in Project Settings over the protocol; tbIDEAutomation 0.52.0 (`0c64a40`).

- **Two hooks counted for themselves.** `BoxHook` numbered the boxes and `ElementHook` the elements, and both went out as handles: `dialog.list` gave Project Settings 4, which was a panel round the whole page. `BoxHook` asks
  `ElementHook` now (`handleOf`). A notification keeps a number of `BoxHook`'s: the page moves a notification from one element to the next, so an element's handle would not be its own.
- **A tick is told by what is drawn in the cell** (`tickIcon2`, `tickIcon2empty`, `tickIconInProgress`), alone in it. The page puts the last in after a press in one of its lists, whatever the tick is to be, so it says `loading` and no `checked`.
- **Made ids were counted from 0 for each element**: `<parent>/checkBox[n]` over thousands of rows made the first reading of the References page, 12,323 elements, 5.8 to 6.1 s of the page's time. With the next free number remembered, 0.4 to 0.5 s
  (`20261231-175456-40364-5b14`, `20261231-175627-89528-54ac`).

## Contract 83: the menus (2026-12-31, after tblaunch 82.0, BETA 1067)

plan/PLAN-menus.md, its "Measured" and decisions. `MenuHook` is the page's half, `PageMenus` the host's copy for `IaMenuModel`, `CommandHook` the captions, `ElementHook` Quick Find; tbIDEAutomation 0.53.0 (`b2dcd62`).

- **The page knows each item it draws** (`currentMenuDescriptor`, `subMenuStack`, an item's `domObject`), so the command and the tick come from there and not from the element, on which contract 80 found nothing.
- **A copy is right here, where it was wrong for the elements**: a menu changes only through four functions of the page's, and the library asks for the menus inside a call that cannot wait.
- **A hidden item must not be listed**: the library takes the first item of a name, and Edit's first `Undo` is the hidden one of the two.
- **An empty icon is no sign of a tick**: `Quick Find...` has one as an unticked toggle has. So `checked` false needs a ticked item beside it, or a command that is a toggle by its name.
- **The captions are read from the text of `main.js`** (the plan's decision 1): 227 names, by one expression over `{name: "...", ..., action: "tb..."}`. The unit `menus` fails when fewer than 200 are found, which is how a BETA that writes it otherwise shows.
- **Escape gives no focus back**: the page returns it only when its menu still has it, and the press on the bar has taken it away by then.
- **One case of the suite fails**: "with a native picker pending" of `modal.test.mjs` (0.53.0) sends `editor.get` without asking whether it is served. With `project.files` in its place it passes (`20261231-192256-188040-4b52`). The library's session was told.

## Contract 84: the editor (2027-01-01, after tblaunch 83.0, BETA 1067)

plan/PLAN-editor.md, its "Measured" and decisions. `EditorHook` is the page's half, `PageEditor` the host's copy of what `IaEditorModel` has to answer within the call; tbIDEAutomation 0.55.0 (`235d761`), built and first checked on 0.54.0.

- **The page's reveal is ended by its own means**: `revealedLineTime = undefined`, which the page does before it inserts code. A cursor set in the open's callback is put back without it and stays with it
  (`20270101-003415-5996-429f`, the case `open`).
- **A version is counted in the hook**: Monaco's alternative id starts again with each model, the page's `ideVersionId` with each compiler. A file closed keeps its last text, by which the next open knows whether it is the same.
- **Where an undo leads is read, not tried**: `model._undoRedoService.getElements(uri)` gives the steps, each with its ids before and after, the closed ones packed (the two ids are the first eight bytes). Trying would send each text on the way to the compiler.
- **The compiler never answers an edit that a later one of the same file has overtaken**, 5 of 27 letters typed into 8,000 lines on 83.0, 7 of 27 on 84.0's sources (`jobs/editor-big.job.json`, `20270101-010306-31048-4677`). The last one is answered.
  `DebugHook` counted the answers from 79.0 on, so `wait.idle`'s `editor` did not hold again; an answer is now for every edit before it. No small file showed it: 20 letters, 20 answers.
- **Typing into that file costs the IDE 0.33 s a letter**, 9.0 s for 27 letters on 83.0 and 9.7 s with this hook beside it: the page sends the whole text and draws the answer's decorations for each.
- **The compiler's formatting of a line is put in the undo group of the edit before it** (`request_custom_applyEdit`, `globalUndoStackGroupId`), and Monaco undoes a group as one, past the version between the two. `editor.undoTo` takes the file's steps out of
  their groups first. The compiler then formats the line again (versions 3, then 5).
- **Three places of 0.54.0's suite failed on an IDE that serves the editor, none for a fault here**, and 0.55.0 has them mended: `modal.test.mjs` takes the first `dialog.closed`, which is the loading box's, still up at
  `ready`, and after `reopen` opens File under that box without `unlocked`; `debugger.test.mjs`'s `startAt` starts a Sub with F5 (`tbDebug_StartOrContinue`), which runs the start-up object, where F6 (`tbDebug_RunOrPreview`) runs the Sub with the cursor.
- **The client knows the project's files before the page does**: `project.opened` comes from the relay's reading of the tree, and an `editor.open` sent at once found no file, once in two runs of the suite (`20270101-013710-35804-2cd0`). `editor.open` and
  `editor.text` wait in the page for its own tree, as `project.readFile` did already; the unit `editorearly` asks in that moment on purpose.
- **Save and Discard Changes both call `closeFileNow` before the box goes, Cancel does not**: that is how `editor.closeTab` knows.

## Contract 85: what the editor draws, and its commands (2027-01-01, after tblaunch 84.0, BETA 1067)

plan/PLAN-editor.md, "Contract 85". Three more requests of `EditorHook`'s, read by `PageEditor`; the hover, the add-ins' widgets and the CodeLens entries in `ElementHook`. Built and checked on tbIDEAutomation 0.55.0 first
(`20270101-114040-21224-6895`), then 0.56.0 (`99990f6`) with the CodeLens entries, so that a failure of its new add-in case, which had run on no IDE, could be told apart. It passed at once (`20270101-114814-36456-3808`).

- **Whose the completion list is, is told by who asked**: the page calls `getLiveDebugIntellisenseMonaco` for the editor and `getLiveDebugIntellisense` for the DEBUG CONSOLE, and the hook notes the last whose answer the page took. The focus, which the plan
  named, would not tell it once a row has been pressed.
- **The compiler counts a signature's parameters from 1** (`activeParam`), SPEC.md from 0.
- **A hover's link has no width**: the IDE's styles make every `<a>` there a block of 0 pixels, its label drawn past it. `element.click` refused it as `zeroSize`. Such a link has the place of its text (a `Range`), for its bounds and for a scroll.
- **The editor's commands go by `editor.trigger`, an add-in's by the command service**: `trigger` hands on one argument, and `{}` when there is none, where an add-in's command is to get each of its own.
- **There are two kinds of CodeLens**: the page draws its own, `addCodeLens`, a box for each line, and an add-in's are Monaco's, side by side with a bar between each two. The page's box does not say whether it has a command, so that is noted as it is made.

## Contract 86: the layout (2027-01-01, after tblaunch 85.0, BETA 1067)

plan/PLAN-layout.md. `LayoutHook` in the page and `PageLayout` in the host, on tbIDEAutomation 0.58.0, whose layout actions can be refused; that was asked of its session for this.

- **A panel is found by the page's own objects, not in the document**: one that was docked and is not in the layout put back is in no document, nor in `hiddenPanel`. The first measurement looked in the document, and lost WATCHES so.
- **`createNewDockGroupFromTwoElements` beside a floating panel replaces the document's body** (`validateDockGroup` of the body finds one group in it). The page never calls it so. `tblaunchLayout` refuses before it calls.
- **The IDE loses a floating tool window that is shown when a layout is used** (`layout-loses-addin-toolwindow` of the documentation repository): `removeAllFloatingPanels` closes its panel first, so its own `onClose` throws, and it is never taken off the
  list. Hidden first, its panel has no size and is passed over. Left as it is, the owner's decision: a test of the library's checks it.
- **The title of a lost tool window is in its `titleElement`** alone, since a header's words move to the next header made.
- **`showToolWindow`'s second argument leaves the flash out**, which would otherwise go on for 1 s after `layout.show` is answered.
- **The Enter sent after `dialog.setField` overtook the text** every time until `PageInput` held the input back (`Hold`, `Release`): the browser keeps no order between a script and an input event, as `console.execute` met in 71.0.
  The unit `layout` saves 21 layouts by it, with the page kept busy.

## Contract 87: the compiler's language service (2027-01-01, after tblaunch 86.0, BETA 1067)

plan/PLAN-language.md. In `EditorHook`, whose wrap of the page's requests counts and orders the edits already.

- **The compiler ends at a completion that lacks the text's version or the caret's place, and at the details of a row with no number** (`jobs/language-facts.job.json`; topics/Betas.md). The first measurement took it down so. The unit `language` records every request the page sends and looks for the three.
- **The character before the caret is not sent for a completion**: with a space or `=` before it the compiler gives a list of one line, the type that fits, as the page gets while a person types; without, the whole list, as by Ctrl+Space. For the signatures it is sent, as the page does.
- **The compiler keeps the details of its latest list alone**, and asking for an older one's ends the latest too. Six lazy completions at once refused four of each other until they went one after another (`inTurn`).
- **A completion sent in the turn of an edit knew the new name in one run of three**, so the wait is for the edit's answer (`quiet`), not for its sending.
- **The count goes to the host by itself, 20 ms after it changed** (`recount`): with the editor's other state it was read twice for every key. Most requests are answered sooner and make no line.
- **What is out when the compiler goes is ended by the host** (`CompilerGone`), since the page never hears of it; the hook forgets it at the next `onConnected`, and begins its next list.
- **A language answer's id is a string, its request's a number**, and the library compares them as JSON, so `test.holdResponse` holds nothing on that channel (0.58.0; its session was told). The unit keeps the answers back in the page instead.
- **The suite's "signature help says whether it is expanded" skips**: its project `ConformanceDemo` has no package, so the `MsgBox` it calls is no name there.

## Contract 88: the small mends (2027-01-01, after tblaunch 87.0, BETA 1067)

plan/PLAN-mends.md. On tbIDEAutomation 0.59.2, in `BoxHook`, `MenuHook` and `ElementHook`. Measured by `jobs/mends-facts.job.json`, whose add-in (`experiments/mends-facts/addin`) the unit `mends` uses too.

- **The page greys a box's button by the class `disabled` alone**, `pointer-events: none`, so a press on it lands on what is behind and `dialog.answer` had nothing to complain of.
- **An add-in's tick is a picture put in place of the entry's own**, noted nowhere in the menu's data. `buildExtensibilityMenu`, which makes the items from the add-in's entries, is wrapped: one item for each entry, in order.
- **A tick under Enabled Libraries shares its cell with the handle**, whose own click handler stops the press. So such a tick's bounds are where it is drawn, not its cell's. Turned off, a library leaves that list.
- **A row that says it is one has its parts listed, the page's own rows do not**: `isRow` tells them apart where the role did before.
- **An inner `role=dialog`, as the Object Browser's content has, is a panel**: the element of role `dialog` is the box, whose handle `dialog.list` gives.
- **A menu that an add-in makes before it has added any entry does not open**: the IDE's fault, `addcustom-first-menu-dead` in the documentation repository. `menu.open` of it is `refused`.

## Contract 89: the clipboard and the links (2027-01-01, after tblaunch 88.0, BETA 1067)

plan/PLAN-outside.md. `OutsideHook` in the page, in its frames and in the web panel. Measured by `jobs/outside-facts.job.json`.

- **The library answers `clipboard.get` and `clipboard.set` itself and tells the backend nothing**, so the page cannot be told of a `clipboard.set`. The page asks the host at each copy and paste instead, by `chrome.webview.hostObjects.sync`, whose call waits for the answer: under 1 ms, in a paste event
  too (`frame-32`). So nothing is held twice, and the order of a set and a paste is the order they came in.
- **A `null` from the page is an empty text in `HostApp`**, not `Null` nor missing: the first build kept "" for a copy without a text. The flag is an argument of its own.
- **A script added for each document runs in frames of another origin too**, but cannot ask the host there. The mode goes to them by a message from the document around them, and to documents made later by a script of its own, added at each `ide.setClipboard`.
- **The station's tests take turns by a mutex** (`experiments/outside-facts/station.py`), since Windows gives every station without a name the same one.
