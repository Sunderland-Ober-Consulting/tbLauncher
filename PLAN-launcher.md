# Plan: a twinBASIC-native launcher

**tblaunch** (the name is the user's decision). A plan, written 2026-10-04 on BETA 995;
nothing is built yet.

The evidence is in [plan/](plan/): four fact files that agents compiled from this repo's notes and
captures, from `ide\main.js`, from the install and from the docs repo. Every fact there carries
its source and a tag: CONFIRMED (seen in a capture or log), DOCUMENTED (read in main.js or a
binary's strings) or UNKNOWN. Trust a fact by its tag, and correct it in place when a phase
proves it wrong.

| file | holds |
|---|---|
| [facts-protocol.md](plan/facts-protocol.md) | the process tree, the key and port handshake, the root sequence, compile, build, shutdown, timings, licence; section 10 lists what blocks a headless client |
| [facts-host.md](plan/facts-host.md) | the 60 members of the page's host object, the host-to-page messages, the page server's routes, where settings live |
| [facts-tb.md](plan/facts-tb.md) | what twinBASIC and its packages provide for this, and what has to be written |
| [facts-harness.md](plan/facts-harness.md) | every workaround the docs repo's harness makes for the shipped IDE (W1-W39), where tbbuild's time goes, and what a headless compile must reproduce |

## What it is for

The user's goal (2026-10-04) has three parts:

1. **By default it is twinBASIC's launcher.** It hosts the shipped IDE page, unchanged, in
   WebView2, and manages the compilers, minus the shipped launcher's bugs and annoyances.
2. **It is instrumented and scriptable.** Every compiler message is timed and goes to a file
   and to a live stream, and a control channel lets a tool drive the launcher.
3. **It compiles from the command line without the page.** It plays the page's part itself,
   so a compile costs only the project's load and the compile. The target is under 1 s for
   most projects; tbbuild takes 6.1 s now.

It is written in twinBASIC and built by twinBASIC.

## Rules for every phase

- **It lives here, in launcher-re.** Its source is protocol detail, which the docs repo's
  conditions forbid there (RESUME.md, *The wire in tbbuild*). The same goes for its notes and
  commit messages. The source never goes to the docs repo. A built `tblaunch.exe` may, and the
  docs repo may eventually call it, but where it comes from stays secret (see
  [Decisions](#decisions-the-user-2026-10-04)).
- **The licence passes through untouched.** The headless client reads the key the shipped
  IDE stores (`HKCU\Software\VB and VBA Program Settings\twinBASIC_IDE\IDESettings`, value
  `LicenceKey`) and sends it in the same field the page does. Nothing else touches it. The
  compiler enforces the tiers (no LLVM on Community, built-in packages only on Personal). The
  launcher never edits, makes up or works around a licence, and never writes that key.
- **Tests never use the real install or the user's IDE state.** Tests run on a private copy
  of the install (as `session.mjs` makes one), with the launcher's settings kept apart
  (`--settings`, below). End a process by its pid or through the launcher's job object, never
  with `taskkill /IM`.
- **Every phase has an oracle.** Each phase names the shipped tool it must match and the
  corpus it is compared over. "It seems to work" is not done.
- **Commits** are made at the user's word, as for the rest of launcher-re.

## What decides the design

The tags below are the fact files'.

**The process tree** [CONFIRMED, run10 and run14].

- `twinBASIC.exe` is a 17 KB MSVC stub. It does `LoadLibraryA("bin\twinBASIC_ide_win32.dll")`
  and calls `TWINBASIC_INIT`. That DLL is the shell, and it starts every child the same way:
  stdout to an anonymous pipe, handles inherited, no job object.
- `bin\twinBASIC_win32.exe --ide=<shell pid>` is the page server. It serves `ide\` at
  `http://localhost:<port>/{GUID}/main.htm`.
- `bin\twinBASIC_win32_LAA.exe settings "<pkg>.twinpack"` runs once per user package, one
  after another, at startup, to read the package's settings JSON. That takes 0.47-0.9 s for
  the three in `%APPDATA%\twinBASIC\packages`.
- `bin\twinBASIC_win32_<variant>.exe --compiler=<decimal HWND>` is a compiler.
  - The variant is DEP x LAA for win32, and DEP for win64. The stubs differ only in their PE
    flags.
  - The page always asks for `noDEP_LAA` first. A project whose settings disagree answers
    LoadProject with -4, -5 or -6. The page then has the shell kill that compiler and start
    the right one, which costs about 0.5 s (median).
  - A default project has `largeAddressAware` No, so **every IDE start on a default project
    starts two compilers.**
- The compiler starts `twinBASIC_nativedbg_win32.exe <pid>`. For the first LLVM build it also
  starts `twinBASIC_win64.exe --threads=1 --keepalive=1 --cache=1`.

**The key and port come from the child** [CONFIRMED].

- No command line and no environment variable carries them.
- Each child binds its sockets on 127.0.0.1. A compiler binds six consecutive ports: root, fs,
  debugger, lsp, formImage, liveBackup.
- It then writes a little-endian DWORD port and a 38-character braced GUID key to its stdout.
  The shell reads those 42 bytes and nothing after them.
- **So whoever starts a compiler can connect to it.** The docs repo's *Why it drives the
  WebView rather than the compiler directly* (WIP.Harness.md) is wrong on this point; correct
  it once Phase 1b has a headless compile, in wording the user approves.
- `--compiler=<HWND>` is the same window for every compiler of a run. **Any decimal number
  works, 0 included**: a compile and a build need no window (CONFIRMED, Phase 1b).
- The compiler DLL also parses `--pass=`, `--rootPort=`, `--fsPort=`, `--debugPort=`,
  `--lspPort=`, `--host=`, `--hostPort=`, `--nocompile`, `--cmdLine=` and others. No capture
  uses any of them.

**A compile, as the page does it** [CONFIRMED unless marked]. On the root channel:

1. `22 PreInit` (dpi x 96, trace, llvmThreads, slowMs, keepCache, licence key) returns the
   compiler's pid.
2. `0 Initialize` (flags, 0, a `?`-terminated package list, the language JSON) returns the
   other five ports and a server id.
3. Connect fs, language and debugger. The debugger must be connected before step 6, because a
   compile can take 4 ms.
4. `1 LoadProject` carries the project's **path**. (`2` loads from memory instead: the
   container as base64, plus a path. That would let a client compile an exported tree without
   writing a `.twinproj`.)
   - The compiler pushes 243 (the project's settings JSON). Answer it with `24`, or the load
     stalls.
   - It then pushes one 255 per package it needs, one at a time: four for a default project
     (VBA, VBRUN, VB, AppGlobalClassObject).
   - Answer each with `4` and the whole package file, base64. A built-in package is
     `<install>\packages\<id>\package.twinproj`; VBA and VBRUN have a leading dot in their
     folder names. A user package is `%APPDATA%\twinBASIC\packages\*.twinpack`, identified by
     its `project.id`.
   - The four built-ins are 3.56 MB raw, VB alone 2.84 MB.
5. `3 AllProjectsLoaded` returns the build path. `41` fetches the in-memory project and is
   needed only for restarts.
6. `40 StartCompiler` (`%APPDATA%\twinBASIC\`), then `31`, which loads add-ins. Whether `31`
   is needed for a compile is UNKNOWN.

After that:

- **The compile is done** when every `.twin` file outside References and Packages has
  published diagnostics since the latest `compilationStarted`. No event says so. A project can
  publish nothing at all, so a timeout stays.
- **A build** is `doBuild {projectFullPath, cleanOnly, ignoreOldBuild}` on the debugger
  channel. Success is the console line `[LINKER] SUCCESS created output file '<path>'`.
- **The page never ends a compiler cleanly.** It has the shell run `taskkill /F` on it. Root
  request 9 (Shutdown) or 16 (Terminate), with no body, does end it, with exit 0 in about
  10 ms (CONFIRMED, Phase 1b).

**Where the time goes** [CONFIRMED; the probe inflates these].

| stage | time |
|---|---|
| compiler spawn to root connect | 150-380 ms |
| PreInit, Initialize | under 1 ms each |
| LoadProject | median 0.89 s, of which about 0.45 s is the page base64-encoding and sending 4.7 MB of packages |
| StartCompiler to compile done | median 4.4 ms |
| launcher start to compile done | median 3.3 s |

tbbuild's 6.1 s has 2.8-3.3 s outside any capture, not split further.

**The page's host** [DOCUMENTED, facts-host.md].

- **One host object.** It is an async proxy, `hostAppObject`, with 60 members. Most calls lead
  with a dummy argument, and arity varies.
  - A tB class's IDispatch is strict about arity, so each member takes `Optional` parameters
    for everything the page may pass.
  - No member may reject: an IDE started from a command line closes on one rejected call.
- **Host to page:** ten string messages (window state, focus, activation, URL change,
  screenshot).
- **The page server** serves 26 files with plain GETs. The only dynamic part is `{PASSKEY}` in
  `main.htm`'s base href.
- **IDE state** is in `HKCU\Software\VB and VBA Program Settings\twinBASIC_IDE\` under
  `IDESettings`, `ProjectState`, `RecentlyOpened` and `Window`: settings, project state,
  recents and window state. That is exactly where tB's own `GetSetting` and `SaveSetting` put
  app `twinBASIC_IDE`.

**What twinBASIC provides** [facts-tb.md].

- **Have:**
  - The WebView2 package: host objects (`AddObject`), virtual-host mapping, custom resource
    responses, `ExecuteScript`, web messages, DevTools *calls*, environment options.
  - The console subsystem (`project.isConsoleApplication`).
  - `CreateThread` with `AddressOf`.
  - Delegates with calling conventions, for calls through function pointers.
  - `GetMem*` and `PutMem*`, UTF-8 through `StrConv`, `LongLong`.
  - `project.largeAddressAware` and `project.depAware`.
  - An IDispatch on every class.
- **Must write:**
  - Winsock and a WebSocket client (and a server, for the relay).
  - JSON.
  - Base64 (crypt32 has it).
  - Process creation with pipes and a job object.
  - Writing to stdout.
  - A QPC clock.
  - DevTools *event* receivers and `CapturePreview`. The package declares them as stubs; its
    COM interfaces are MIT-licensed and can be copied.
- **Not documented:** how thread-safe the runtime is.

## Architecture

One source tree, built as two targets:

- **tbprobe** is the minimal target, with no package references. It has only the hook mode:
  it is the probe shell and the six compiler stubs (win32 x DEP x LAA, win64 x DEP). It
  chooses its role by its own file name. It is minimal because a stub runs inside the
  compiler's process, beside the user's code.
- **tblaunch** is everything else, with the VB and WebView2 packages.

The modules both use live once, in `src/shared/`. The build script copies them into each tree
before packing, so the instrumentation is never forked.

| module | target | does |
|---|---|---|
| `Win32` | both | Declares and UDTs for kernel32, user32, ws2_32 and crypt32 |
| `Clock` | both | QPC microseconds, comparable across processes |
| `Records` | both | a private heap; records go to a file and, through a writer thread, to `%TBPROBE_PIPE%`; a flush before exit |
| `Hooks` | tbprobe | probe.c's logic: the IAT patch, the GetProcAddress route to winsock, the hooks, the pending-recv table |
| `Proc` | tblaunch | `CreateProcessW` with a stdout pipe, a kill-on-close job, the 42-byte handshake, the stub choice |
| `Container` | tblaunch | reads a `.twinproj` or `.twinpack` (header `1c a5 0b ea`) far enough to get its settings JSON |
| `WebSocket` | tblaunch | an RFC 6455 client (later a server too), with Winsock events through `WSAAsyncSelect` to a hidden window |
| `Codec` | tblaunch | root and fs binary messages, language and debugger JSON (with the batch form), request ids, replies, pushes |
| `Json`, `Base64` | tblaunch | a minimal parser and serialiser, with numbers in the invariant culture; base64 through crypt32 |
| `Session` | tblaunch | the page's part: handshake, packages, the compile-done rule, diagnostics, build |
| `Host` | tblaunch | the IDE window, the WebView2, `hostAppObject`, the page server |
| `Relay` | tblaunch | sits between the page and the compiler in IDE mode, to log and to inject requests |
| `Control` | tblaunch | JSON lines over a named pipe (or stdio): commands in, events out |

Threads:

- **tblaunch** runs on its main thread, driven by the message loop, apart from the record
  writer's thread. A console run has its own `GetMessage` loop for the hidden window.
- **tbprobe**'s hooks run on the twinBASIC DLLs' threads, because they have to. They are
  written to touch no runtime (Phase 1).

The command line:

```
tblaunch [<project>]                     the IDE, as twinBASIC.exe
tblaunch compile <project> [--json] [--arch win32|win64] [--timeout <s>]
tblaunch build <project> [--llvm] [--json] ...
tblaunch run <tree|project> ...          a [RunAfterBuild] probe's output, as tbrun
tblaunch serve --pipe <name>             headless, driven over the control channel
common:  --ide <install>   (else TB_IDE, else the newest install on the Desktop)
         --log <file>  --stream <pipe>
         --settings <app>   IDE state under another GetSetting app; the licence is still
                            read, never written, from twinBASIC_IDE
         --appdata <dir>    instead of %APPDATA%\twinBASIC (user packages, StartCompiler)
```

`compile`, `build` and `run` exit with tbbuild's and tbrun's codes, so a caller can switch
tools without reading the results differently.

## Phases

Each phase ends on a comparison with a shipped tool. Sizes: S is about a session, M two or
three sessions, L more.

### Phase 0: the skeleton and the build loop (S)

- `src/shared/`, `src/probe/` and `src/launcher/` hold exported trees.
- `build.mjs` builds each target:
  1. Copy `src/shared/` into the target's tree.
  2. Pack the tree with the docs repo's `packTree`.
  3. Build it with `tbbuild --build` and an explicit build path.
  4. Copy the result to `out/`.
- The stub variants are one tree built six times, with `project.largeAddressAware`,
  `project.depAware` and the architecture set for each.
- Correct the notes the fact files found wrong:
  - REPORT.md:84 calls the Initialize frame a "project tree".
  - PROTOCOL-client.md:148 says `40` carries the install root.

**Done when:**

- A console tblaunch prints its arguments through `WriteFile` and exits with the code it was
  given.
- A stub variant's LAA and NX_COMPAT flags match the shipped stub's (compare the two headers'
  flag fields).

### Phase 1: tbprobe, the probe in twinBASIC (M)

Four steps, each run against the IDE through `session.mjs`. `session.mjs` gains an option
naming the folder of probe executables; the default stays the C build's `out\`.

1. **Load and call.**
   - The tB shell loads `bin\twinBASIC_ide_win32.dll` and calls `TWINBASIC_INIT` through a
     Delegate. It does nothing else.
   - This shows that a tB EXE can host the IDE DLL, with two runtimes in one process.
   - **Done when** `session.mjs`'s compile wait succeeds, and the C compiler stubs' capture
     shows the usual handshake.
   - **Done 2026-10-04** (run45 and run46, RESUME.md *Done so far*, commit `269c4bd`).
2. **Pass-through hooks.** The IAT patch and the GetProcAddress route, with every hook
   calling through and nothing more.
   - **The risk is the last error.** A hook must return the thread's last error exactly as
     the real call left it: the IDE reads `WSAGetLastError()` right after an overlapped
     `WSARecv` to see `WSA_IO_PENDING`.
   - tB stores `Err.LastDllError` after every Declare call, in per-thread state. If the
     runtime reaches that state through `TlsGetValue`, which clears the last error on
     success, a hook returns 0 in place of `WSA_IO_PENDING`.
   - So the hook bodies use only Declares, `LongPtr` arithmetic and memory copies: no
     Strings, no objects, no raised errors. Every Declare is called once on the main thread
     before the patch, so none is first resolved on a foreign thread.
   - **Settled 2026-10-04:** the runtime does not clobber it (`experiments/lasterror`,
     facts-tb.md section 1). Calls through Delegates and Declares and a tB function's own
     entry and return keep the last error, on any thread. The hooks call through delegates.
   - **Done when** full `session.mjs` runs of `edit1.mjs` and the debugger scenarios behave
     as under the C probe.
   - **Done 2026-10-05**, with step 3's records (runs 54-61, `src/probe/NOTES.md`, commit
     `293a886`).
   - **If this step cannot be made faithful, stop here.** The C probe stays the capture tool,
     and the work goes on at Phase 2.
3. **Records.**
   - The text log, the `.sock` lines and the live stream, exactly in probe.c's formats.
   - The hot path uses the private heap.
   - **Done when**, on the run10 scenario under both probes:
     - the `decode-app` transcripts are equal apart from times, pids, sockets, ports and keys;
     - `census` finds nothing clobbered or unparsed;
     - the stream and the file hold the same records.
   - **Done 2026-10-05** on a plain load and edit1 (runs 54-57; `src/probe/NOTES.md`). The
     transcripts differ only as two C runs differ from each other.
4. **The six compiler stubs.**
   - **Done when** the DoEvents crash (`scenarios/idle-break.mjs` over `projects/idlebreak`)
     and an LLVM build (`scenarios/llvm-build.mjs`) give the same results under both probes,
     and a win64 compiler is captured. The C probe cannot capture a win64 compiler.
   - **Done 2026-10-05** (runs 62-70, `src/probe/NOTES.md`). The DoEvents crash was already
     met by run60.
     - An LLVM build gives the same transcripts under both probes (runs 62/63 and 68/69).
       Under tbprobe the LLVM cache server is hosted too: it logs, holds no socket and does
       not change the build.
     - tbprobe captures a win64 compiler: run64, with `session.mjs --arch win64`.
     - A project with `largeAddressAware` starts one compiler, `noDEP_LAA`, under both probes
       (run66, run67).
   - **Open:** the first LLVM step is 80-100 ms faster under tbprobe, and the cause is unknown.
     `twinBASIC_win64.exe`, the DEP win64 stub, has not run as a compiler.

Beyond parity, tbprobe's first new capture is whatever Phase 1b leaves unexplained about the
window `--compiler=` names: the messages the compiler sends it, and whether it watches it.

### Phase 1b: the headless spike, in Node (S, alongside Phase 1)

A throwaway script here, `spike/headless.mjs`, using this repo's decoders and Node 24's own
WebSocket (the `ws` package, which can set headers, is there if needed). It works on a private
install copy:

1. Start a compiler and read its 42 bytes.
2. Run the handshake and send the packages.
3. Wait for the compile.
4. Print the diagnostics with the time each stage took.

**The window:** try `--compiler=0` first. If the compiler refuses it or exits, a few lines of
tB from Phase 0 make a hidden window and start the compiler, and print the port and key for
the spike to connect to.

It answers, in this order:

1. What `--compiler=` must be.
2. What is the minimum that works:
   - Is an Initialize with an empty language JSON and only the needed packages accepted?
   - Are fs's folder download, the language socket, `41` and `31` needed?
   - Are raw package bytes accepted where the page sends base64?
   - What is the largest frame accepted?
3. Do `--pass=` and `--rootPort=` fix the key and the ports? A fixed port would let a client
   connect without the pipe.
4. Does one compiler take a second project, and what does a restart cost?
5. Does the compiler check the WebSocket's Origin or User-Agent?
6. What is the timing floor: spawn, handshake, load and compile, per sample?

**Done when** it compiles the install's 32 samples with the same counts and rows as tbbuild,
and its timing table is written down here. Its transcript of each step is the reference that
the tB client is checked against.

**Done 2026-10-04** (BETA 995; `spike/RESUME.md` has the evidence, `spike/transcripts/` the
transcripts). `spike/headless.mjs` gives tbbuild's exit code, counts and rows on all 32
install projects, on diag-load, on the bugs/ reproducers tried (the two crash ones exit 4 on
both), and on win64.

1. `--compiler=` takes any decimal number; 0 works. No window, no dialog.
2. Needed: PreInitialize with the licence key; Initialize with the **full** language JSON (an
   empty one opens a modal box); the packages the project needs; 243 answered with 24;
   LoadProject; AllProjectsLoaded; the language and debugger sockets; StartCompiler. Not
   needed: 41, 31, the fs channel, the user packages, `%APPDATA%\twinBASIC\` (a private common
   folder works). Raw package bytes and a 3.78 MB frame are accepted.
3. `--pass=` and `--rootPort=` are ignored. Only the 42 bytes give the port and key.
4. One compiler per project, as the page does: it kills the compiler before every load. A
   restart costs a new compile, 0.42-0.73 s from the new pid.
5. Neither Origin nor User-Agent is checked.
6. From the pid, medians of 3, at 45-51% machine load (diag-load / Sample 1):

   | stage | ms |
   |---|---|
   | pid to the 42 bytes (true latency, measured with a 1 ms poll) | 142 / 147 |
   | root connect, PreInitialize, Initialize | 8 / 5 |
   | LoadProject, of which the packages take 66-69 ms | 433 / 470 |
   | AllProjectsLoaded, three sockets, the fs tree | 9 / 9 |
   | StartCompiler to compile done | 5 / 6 |
   | **pid to diagnostics** | **0.42-0.73 s**, by load |

   Without the VB package, LoadProject is about 0.1 s in all. A build adds 20-30 ms.

Also established: a build under `--compiler=0` works and the built exe runs, win32 and win64.
Not tried: LLVM, `[RunAfterBuild]`, a debug run, a failing build, licence tiers other than
Ultimate.

### Phase 2: a headless compile in twinBASIC (M)

The modules `Proc`, `Container`, `WebSocket`, `Codec`, `Json`, `Base64` and `Session`, and the
command `tblaunch compile`.

- The stub is chosen from the project's settings, so the right one is started the first time.
  Reading the settings takes milliseconds, so the compiler is started almost at once.
- The codec is tested by replaying recorded frames (run10 and later captures) through it under
  `tbrun`, item by item against `applayer.mjs`'s decode.

**Done when:**

- `tbbuild-wire/cmp-tbbuild.mjs`, extended to run tblaunch as the new side, finds the same
  exit code, counts and rows on:
  - the install's 32 samples;
  - the 44 `.twinproj` under `bugs/`.

  The two crash reproducers must exit 4. `interface-extends-itself` must exit 3, although
  tbbuild reports it clean (the user, 2026-10-05). Its compiler goes silent after it starts
  compiling and never publishes, and tbbuild's 0 only means that nothing changed for 5 s.
- The median time per project is written down. The target is under 1 s.

**Done 2026-10-05** (BETA 995). The steps are in RESUME.md, and the main session reran each
check.
- `phase2/cmp-corpus.mjs` compares tblaunch with tbbuild over 127 pairs: 121 are the same,
  6 differ and all 6 are explained, and none is unexplained.
  - The 32 samples on win32 and win64: 64 of 64 the same.
  - The `bugs/` reproducers: 54 of 60 the same.
  - The crash reproducers, read back out of the docs repo's history: 3 of 3 exit 4.
- The six differences:
  - Four damaged or placeholder project files. tblaunch refuses them at once with exit 2.
    tbbuild reports them clean after 66 s, because its IDE sits behind an invisible message
    box. That is a false green in tbbuild, which the user asked to have fixed in the docs
    repo.
  - `garbage.twinproj`: refused by both, 2 against 3.
  - `interface-extends-itself`: exit 3 against tbbuild's 0, as the done-when above now
    says.
- The times, median: tblaunch 495 ms from its launch to the diagnostics and 961 ms wall,
  against tbbuild's 7.1 s one at a time and 10.4 s four at once. The target is met.

### Phase 3: a headless build and run (M)

- `doBuild` with its failure lines, LLVM (the licence's own answer), and win64.
- `tblaunch run` reads a `[RunAfterBuild]` probe's output from the debugger channel's output
  events instead of the DEBUG CONSOLE's DOM. That this covers everything tbrun captures is to
  be confirmed.
- ~~`serve` keeps a pool of compilers started ahead of time~~: moved to Phase 6 (the user,
  2026-10-05). It needs the control channel's protocol, and a compile already takes about
  0.5 s.
- Milestone: tblaunch builds tblaunch.

**The steps** (the user, 2026-10-05). Phase 3 runs on BETA 997. Step 0 re-checks the spike and
Phase 2 there first, against a fresh tbbuild oracle, as risk 3 asks.

**Step 0 was done on 2026-10-05.**
- 997 changes the protocol's content only.
- The final tblaunch, built with 997, agrees with the 997 oracle on 191 pairs, with 3 explained.
- It takes its compiler version from the debugger channel's `threads` reply, as the page does.

RESUME.md has the evidence.

Then come four steps, one after another, each with its own agent, check and commit:

1. `tblaunch build`: doBuild, its failure lines and exit 5, win32 and win64, against
   `tbbuild --build`. **Done on 2026-10-06.**
   - 1a: `tblaunch build` agreed with tbbuild on six spot pairs, and cmp-corpus ran tblaunch on
     4 lanes.
   - 1b: the build mode over the whole corpus, 204 pairs with 8 explained and none
     unexplained, and no registration in any guarded ActiveX build.
   - It found two twinBASIC reproducibility bugs: builds embed random values and compiler
     memory, and the output depends on the project file's entry order, which the IDE reverses
     on a target switch. They go to the docs repo's BUGS-TO-REPORT.md before step 2 (the user;
     RESUME.md). Done: docs repo `0d7dc78a`.
   - 1c, step 1's leftovers, before step 2 (the user, 2026-10-06): request 24 answered in the
     page's layout, `JSON.stringify(settings, null, "\t")`; `build` on a folder project and
     with `--import`; the compiler ending during a build. **Done on 2026-10-06**: build mode
     230 pairs with 6 explained, compile mode 230 with 3, none unexplained.
2. `--llvm`, against `tbbuild --llvm`.
3. `tblaunch run`, over the docs repo's `check_run` samples, plain, `--exe` and `--llvm`. The
   oracle is the expected output each sample's page states, as `scripts/lib/example-batches.mjs`
   reads it, not tbrun (the user, 2026-10-13: no more tbbuild or tbrun runs for testing without
   asking). The first job is `tblaunch build`'s full 120 s wait on a project with a
   `[RunAfterBuild]` procedure (RESUME.md, step 1c).
4. build.mjs builds tblaunch and tbprobe with tblaunch.
- **The first use** (the user, 2026-10-13): **building the docs repo's Help Add-In in CI**, so
  that CI can offer ready-built add-in DLLs, and later other prebuilt tools.
- **tblaunch is built as both a 32-bit and a 64-bit exe** (the user, 2026-10-13).
  - The other session's `linux/` PE loader (peload) is 64-bit only for now, so on Linux only
    the 64-bit tblaunch can run.
  - Today `build.mjs` has one launcher target, win32. It needs a win64 one beside it, with
    the same checks, and the win64 build must pass the same checks as the win32 one.
  - Its Declares and pointer arithmetic must be correct for 64-bit (`LongPtr`).
  - **What a 64-bit tblaunch can use.** The BETA 1005 install's `bin\` has 64-bit compilers
    (`twinBASIC_win64.exe`, `_win64_noDEP.exe`, `twinBASIC_win64.dll`,
    `twinBASIC_llvm_win64.dll`), but the IDE DLL is 32-bit only (`twinBASIC_ide_win32.dll`,
    `_win32_2.dll`).
    - So a 64-bit tblaunch can run headless mode, which starts the compilers as child
      processes, but not Phase 4's IDE mode, which hosts the IDE DLL in process.
    - **Building a win32 target on Linux.** The page starts the compiler that matches the
      target, and the Help Add-In needs a win32 build, as the IDE is 32-bit.
      - This is settled: peload will load 32-bit too. It started 64-bit only to keep the ABI
        simpler (the user, 2026-10-13).
      - So no 64-bit compiler that emits win32 is needed.
- Eventually: the built `tblaunch.exe` goes into the docs repo as a blob, and its harness
  calls it. Its provenance stays secret ([Decisions](#decisions-the-user-2026-10-04)).

**Done when** it matches tbbuild's `--build`, `--llvm` and `--arch win64` over the corpora
above (steps 1 and 2; later regressions compare with tblaunch's own verified results), and
`tblaunch run` prints what the pages of the docs repo's `check_run` samples say they print. The six ActiveX projects are in
the build comparison with registration off on both sides, and the registry keys they would
write are compared before and after each build (the user, 2026-10-05; RESUME's *Open
decisions* has how).

### Phase 4: the IDE (L)

`Host` is a top-level window with the WebView2.

- **The host object** is `hostAppObject`, added non-deferred, which the members that return
  a value need.
- **No host call may re-enter the WebView2.** UI work that a call causes is posted to the
  message loop.
- **The page server:** start the shipped one, `bin\twinBASIC_win32.exe --ide=<pid>`, and read
  its 42 bytes, as the shell does.
  - Replacing it with `WebResourceRequested` is a later option; the `{PASSKEY}` base href is
    the only rewrite.
  - Virtual-host mapping changes the page's origin and has not been tried with
    `ws://localhost`.
- **The members come in tiers** (facts-host.md):
  1. what the page needs to load, connect and compile;
  2. everyday use: dialogs, recents, window commands;
  3. the rest.

  A member the launcher does not support yet logs the call and answers a neutral value.

**Done when** the docs repo's IDE and add-in lanes (`ide-test.bat`, `addin-test.bat`) pass
with tblaunch in place of `twinBASIC.exe` on a private install copy, and the user has used
it for a day.

**It must also catch Safe Mode** (the user, 2026-10-06). After repeated compiler crashes the
page switches itself to Safe Mode and asks for a compiler with `noCompile` set. That compiler
compiles nothing, so the status and the counts stand still, as they do after a clean compile.
- The host sees that request. When a compile or a build was asked for, on the command line
  or later over the control channel, tblaunch reports it as a failed compile, with an exit
  code of its own and a message that names Safe Mode.
- Headless mode restarts no compiler, so it has nothing to catch, and it reports a crash as
  exit 4.
- RESUME.md, *Start here* item 6, has what is known, and what was read in main.js but not
  tested.

**The annoyances are done** (contract 46, 2026-12-19; plan/CONTRACT-46-draft.md says where each stands).

The annoyances to remove come next. Each becomes a default or an option, and each is checked
against the shipped behaviour first. facts-harness.md has the full list (W1-W39).

- **The second compiler at every start.** When the host knows the project, it starts the
  variant the project's settings need, whatever the page asked for. To verify: the page keeps
  no state that depends on the variant it asked for.
- **The serial `settings` runs at startup.** `ReadProjectSettings` reads the container itself.
  Check it byte for byte against the verb's output for every user package.
- **The focus theft.** `ForceFocus` does nothing under `--no-activate`.
- **The invisible Save dialog** for a project still on the template build path. To confirm
  first: which host call shows it (`SaveProjectAs` is the candidate). Then make it answerable
  over the control channel, and refused rather than shown when no one can see it.
- **The registry writes the harness has to undo.** `--settings` keeps all state under another
  app name.
- **Orphaned compilers and WebView2 processes.** Every child goes in the job.
- **The command line's trailing-space fault.** `GetCmdLine` normalises the line.

### Phase 5: the relay in IDE mode (M)

- `CreateCompilerInstance` returns the relay's port and key.
- The relay connects to the real compiler and passes every frame through. It rewrites the
  ports in the Initialize reply to its own.
- It logs every message, timed, in headless mode's record format.
- It can inject requests on the page's connections by renumbering request ids.

This replaces CDP for watching the page's traffic, and the probe for anything at the message
level.

**Done when** an IDE session's relay log decodes to the same messages as a tbprobe capture of
the same scenario.

### Phase 6: the control channel (M)

**[plan/PLAN-phase6-channel.md](plan/PLAN-phase6-channel.md) has the design (the owner, 2026-12-19) and overrides this list where they
differ:** `ide --control` over a pipe, then `serve` over stdio with one project for each process, the pool last.

- JSON lines over a named pipe, or stdio under `serve`.
- Commands: open, compile, edit, build, run, debug, evaluate in the page, answer a dialog,
  quit.
- Events: compiles, diagnostics, output, process changes.
- A small Node client, here.
- `serve` (moved from Phase 3, the user, 2026-10-05): headless, driven over the channel, with a
  pool of compilers started ahead of time, one per common variant.

With it, a lane can drive the IDE without CDP.

**Done when** one of the docs repo's lanes, rewritten in a scratch copy to use the control
channel, passes.

## Risks, ranked

1. **The tB hooks may not be faithful**: the last error, code entered on foreign threads, the
   runtime's thread-safety. Phase 1 step 2 finds out. If so, the C probe stays. **Settled
   2026-10-05:** Phase 1 is done, and tbprobe's captures match the C probe's on every
   scenario tried.
2. **`--compiler=<HWND>` may need more than a window**: messages the launcher must answer.
   Phase 1b finds out, then tbprobe's capture. **Settled for a compile and a build**: they need
   no window at all. A debug run is untested.
3. **The protocol may change between betas.**
   - IDE mode is safe, because the shipped page speaks it.
   - Headless mode breaks. The compiler prints its version after the handshake
     (`twinBASIC v0.15.995 by TWINBASIC LTD.`).
   - tblaunch checks that version against the betas its spike transcripts cover. A new beta
     reruns the spike before tblaunch is trusted on it.
4. **Requests nobody has seen**: pushes 242 with modal results, 245, 246, 254 and others.
   They are logged and answered with defaults. Headless mode avoids what triggers them
   (add-ins, imports, unsaved projects).
5. **The WebView2 package's limits**: no DevTools events, no `CapturePreview`, re-entrancy of
   synchronous host calls. Copy the interfaces it already declares and call them directly.
6. **twinBASIC defects met while building tblaunch itself.** Each goes to the docs repo's
   BUGS-TO-REPORT.md, narrowed as usual, without naming this project.

## Decisions (the user, 2026-10-04)

1. **The docs repo.** The question was whether the docs repo's harness may ever call
   tblaunch. The answer: "Never. However, we may include `tblaunch.exe` as a blob in the docs
   repo."
   - tblaunch's source, its protocol knowledge and this project stay out of the docs repo for
     good.
   - A built `tblaunch.exe` may be committed there as a binary, and the docs repo's tools may
     eventually call it. (The user clarified this the same day.)
   - **The blob's provenance is secret.** Nothing in the docs repo says where it comes from or
     how it is built, or names this project. Anything there about it describes its command
     line and behaviour only, under RESUME.md's conditions.
2. **IDE mode's default state is shared** with the shipped IDE, so tblaunch behaves like
   `twinBASIC.exe`. `--settings <app>` keeps a test's state apart.
3. **The name stays `tblaunch`.**

## How to work it

- **Delegate the mechanical work to Sonnet agents:** the Win32 declarations, the codec's
  tables (applayer.mjs is the spec), the host members' stubs, the comparison runs. Review what
  comes back against the oracle, not by reading it.
- **Keep the fact files current.** When a phase settles an UNKNOWN, change its tag and its
  source there, and say so in RESUME.md.
- **The docs repo is shared with another session.** tblaunch's build only *reads* the docs
  repo's modules (`packTree`, `tbbuild`, `tbrun`). Every change this plan makes is in
  launcher-re, `session.mjs`'s new option included.

## Next

1. ~~Phase 0.~~ Done 2026-10-04 (RESUME.md, *Done so far*, commit `1bcf3ba`).
2. ~~Then, in parallel: Phase 1 step 1, and Phase 1b.~~ Both done 2026-10-04.
3. ~~Phase 1 steps 2 and 3~~, done 2026-10-05.
4. ~~Phase 1 step 4~~, done 2026-10-05 (runs 62-70).
5. ~~Phase 2, the headless compile in twinBASIC~~, done 2026-10-05.
6. Phase 3, a headless build and run, on BETA 997 after step 0 has re-checked the spike and
   Phase 2 there (the user, 2026-10-05).
