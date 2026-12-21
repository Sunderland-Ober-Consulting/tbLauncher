# Plan: a twinBASIC-native launcher

**tblaunch** (the name is the user's decision). The plan was written 2026-10-04 on BETA 995. Phases 0 to 3 are built, `tblaunch ide`
is Phases 4 and 5 as built, and `ide --control` and `serve` are Phase 6 as built. **What is left is at the end, under
[Open](#open).** The history of each phase is git's; RESUME.md says where things stand and CONTRACT.md is the contract.

The evidence is in [plan/](plan/): four fact files that agents compiled from this repo's notes and captures, from `ide\main.js`, from
the install and from the docs repo. Every fact there carries its source and a tag: CONFIRMED (seen in a capture or log), DOCUMENTED
(read in main.js or a binary's strings) or UNKNOWN. Trust a fact by its tag, and correct it in place when a phase proves it wrong.

| file | holds |
|---|---|
| [facts-protocol.md](plan/facts-protocol.md) | the process tree, the key and port handshake, the root sequence, compile, build, shutdown, timings, licence; section 10 lists what blocks a headless client |
| [facts-host.md](plan/facts-host.md) | the 60 members of the page's host object, the host-to-page messages, the page server's routes, where settings live |
| [facts-tb.md](plan/facts-tb.md) | what twinBASIC and its packages provide for this, and what has to be written |
| [facts-harness.md](plan/facts-harness.md) | every workaround the docs repo's harness makes for the shipped IDE (W1-W39), where tbbuild's time goes, and what a headless compile must reproduce |

## What it is for

The user's goal (2026-10-04) has three parts:

1. **By default it is twinBASIC's launcher.** It hosts the shipped IDE page, unchanged, in WebView2, and manages the compilers, minus
   the shipped launcher's bugs and annoyances.
2. **It is instrumented and scriptable.** Every compiler message is timed and goes to a file and to a live stream, and a control
   channel lets a tool drive the launcher.
3. **It compiles from the command line without the page.** It plays the page's part itself, so a compile costs only the project's
   load and the compile. The target was under 1 s for most projects (tbbuild took 6.1 s); Phase 2 met it.

It is written in twinBASIC and built by twinBASIC.

## Rules for every phase

- **It lives here, in launcher-re.** Its source is protocol detail, which the docs repo's conditions forbid there (RESUME.md, *The
  wire in tbbuild*). The same goes for its notes and commit messages. The source never goes to the docs repo. A built `tblaunch.exe`
  may, and the docs repo may eventually call it, but where it comes from stays secret (see [Decisions](#decisions-the-user-2026-10-04)).
- **The licence passes through untouched.** The headless client reads the key the shipped IDE stores
  (`HKCU\Software\VB and VBA Program Settings\twinBASIC_IDE\IDESettings`, value `LicenceKey`) and sends it in the same field the page
  does. Nothing else touches it. The compiler enforces the tiers (no LLVM on Community, built-in packages only on Personal). The
  launcher never edits, makes up or works around a licence, and never writes that key.
- **Tests never use the real install or the user's IDE state.** Tests run on a private copy of the install (as `session.mjs` makes
  one), with the launcher's settings kept apart (`--settings`, below). End a process by its pid or through the launcher's job object,
  never with `taskkill /IM`.
- **Every phase has an oracle.** Each phase names the shipped tool it must match and the corpus it is compared over. "It seems to
  work" is not done.
- **Commits** are made at the user's word, as for the rest of launcher-re.
- **No more tbbuild or tbrun runs for testing without asking** (the user, 2026-10-13).

## What decides the design

The tags below are the fact files'.

**The process tree** [CONFIRMED, run10 and run14].

- `twinBASIC.exe` is a 17 KB MSVC stub. It does `LoadLibraryA("bin\twinBASIC_ide_win32.dll")` and calls `TWINBASIC_INIT`. That DLL
  is the shell, and it starts every child the same way: stdout to an anonymous pipe, handles inherited, no job object.
- `bin\twinBASIC_win32.exe --ide=<shell pid>` is the page server. It serves `ide\` at `http://localhost:<port>/{GUID}/main.htm`.
- `bin\twinBASIC_win32_LAA.exe settings "<pkg>.twinpack"` runs once per user package, one after another, at startup, to read the
  package's settings JSON. That takes 0.47-0.9 s for the three in `%APPDATA%\twinBASIC\packages`.
- `bin\twinBASIC_win32_<variant>.exe --compiler=<decimal HWND>` is a compiler.
  - The variant is DEP x LAA for win32, and DEP for win64. The stubs differ only in their PE flags.
  - The page always asks for `noDEP_LAA` first. A project whose settings disagree answers LoadProject with -4, -5 or -6. The page
    then has the shell kill that compiler and start the right one, which costs about 0.5 s (median).
  - A default project has `largeAddressAware` No, so **every IDE start on a default project starts two compilers.**
- The compiler starts `twinBASIC_nativedbg_win32.exe <pid>`. For the first LLVM build it also starts
  `twinBASIC_win64.exe --threads=1 --keepalive=1 --cache=1`.

**The key and port come from the child** [CONFIRMED].

- No command line and no environment variable carries them.
- Each child binds its sockets on 127.0.0.1. A compiler binds six consecutive ports: root, fs, debugger, lsp, formImage, liveBackup.
- It then writes a little-endian DWORD port and a 38-character braced GUID key to its stdout. The shell reads those 42 bytes and
  nothing after them.
- **So whoever starts a compiler can connect to it.** The docs repo's *Why it drives the WebView rather than the compiler directly*
  (WIP.Harness.md) is wrong on this point; correct it in wording the user approves.
- `--compiler=<HWND>` is the same window for every compiler of a run. **Any decimal number works, 0 included**: a compile and a build
  need no window (CONFIRMED).
- The compiler DLL also parses `--pass=`, `--rootPort=`, `--fsPort=`, `--debugPort=`, `--lspPort=`, `--host=`, `--hostPort=`,
  `--nocompile`, `--cmdLine=` and others. `--pass=` and `--rootPort=` are ignored; only the 42 bytes give the port and key.

**A compile, as the page does it** [CONFIRMED unless marked]. On the root channel:

1. `22 PreInit` (dpi x 96, trace, llvmThreads, slowMs, keepCache, licence key) returns the compiler's pid.
2. `0 Initialize` (flags, 0, a `?`-terminated package list, the language JSON) returns the other five ports and a server id.
3. Connect fs, language and debugger. The debugger must be connected before step 6, because a compile can take 4 ms.
4. `1 LoadProject` carries the project's **path**. (`2` loads from memory instead: the container as base64, plus a path. That would
   let a client compile an exported tree without writing a `.twinproj`.)
   - The compiler pushes 243 (the project's settings JSON). Answer it with `24`, or the load stalls.
   - It then pushes one 255 per package it needs, one at a time: four for a default project (VBA, VBRUN, VB, AppGlobalClassObject).
   - Answer each with `4` and the whole package file, base64. A built-in package is `<install>\packages\<id>\package.twinproj`; VBA
     and VBRUN have a leading dot in their folder names. A user package is `%APPDATA%\twinBASIC\packages\*.twinpack`, identified by
     its `project.id`.
   - The four built-ins are 3.56 MB raw, VB alone 2.84 MB.
5. `3 AllProjectsLoaded` returns the build path. `41` fetches the in-memory project and is needed only for restarts.
6. `40 StartCompiler` (`%APPDATA%\twinBASIC\`), then `31`, which loads add-ins.

After that:

- **The compile is done** when every `.twin` file outside References and Packages has published diagnostics since the latest
  `compilationStarted`. No event says so. A project can publish nothing at all, so a timeout stays.
- **A build** is `doBuild {projectFullPath, cleanOnly, ignoreOldBuild}` on the debugger channel. Success is the console line
  `[LINKER] SUCCESS created output file '<path>'`.
- **The page never ends a compiler cleanly.** It has the shell run `taskkill /F` on it. Root request 9 (Shutdown) or 16 (Terminate),
  with no body, does end it, with exit 0 in about 10 ms (CONFIRMED).

**The headless floor** (Phase 1b's measurements, BETA 995, medians of 3 at 45-51% machine load, diag-load / Sample 1; evidence is in
`spike/RESUME.md` and `spike/transcripts/`). Headless needs: PreInitialize with the licence key; Initialize with the **full**
language JSON (an empty one opens a modal box); the packages the project needs; 243 answered with 24; LoadProject;
AllProjectsLoaded; the language and debugger sockets; StartCompiler. Not needed: 41, 31, the fs channel, the user packages,
`%APPDATA%\twinBASIC\` (a private common folder works). Raw package bytes and a 3.78 MB frame are accepted. One compiler per
project, as the page does: it kills the compiler before every load, and a restart costs a new compile, 0.42-0.73 s from the new
pid. Neither Origin nor User-Agent is checked.

| stage | ms |
|---|---|
| pid to the 42 bytes (a 1 ms poll) | 142 / 147 |
| root connect, PreInitialize, Initialize | 8 / 5 |
| LoadProject, of which the packages take 66-69 ms | 433 / 470 |
| AllProjectsLoaded, three sockets, the fs tree | 9 / 9 |
| StartCompiler to compile done | 5 / 6 |
| **pid to diagnostics** | **0.42-0.73 s**, by load |

Without the VB package, LoadProject is about 0.1 s in all. A build adds 20-30 ms. Phase 2's tblaunch: 495 ms median from launch to
diagnostics and 961 ms wall, against tbbuild's 7.1 s one at a time and 10.4 s four at once.

**The page's host** [DOCUMENTED, facts-host.md].

- **One host object.** It is an async proxy, `hostAppObject`, with 60 members. Most calls lead with a dummy argument, and arity
  varies.
  - A tB class's IDispatch is strict about arity, so each member takes `Optional` parameters for everything the page may pass.
  - No member may reject: an IDE started from a command line closes on one rejected call.
- **Host to page:** ten string messages (window state, focus, activation, URL change, screenshot).
- **The page server** serves 26 files with plain GETs. The only dynamic part is `{PASSKEY}` in `main.htm`'s base href.
- **IDE state** is in `HKCU\Software\VB and VBA Program Settings\twinBASIC_IDE\` under `IDESettings`, `ProjectState`,
  `RecentlyOpened` and `Window`: settings, project state, recents and window state. That is exactly where tB's own `GetSetting` and
  `SaveSetting` put app `twinBASIC_IDE`.

**What twinBASIC provides** [facts-tb.md].

- **Have:** the WebView2 package (host objects, virtual-host mapping, custom resource responses, `ExecuteScript`, web messages,
  DevTools *calls*, environment options); the console subsystem; `CreateThread` with `AddressOf`; delegates with calling
  conventions; `GetMem*`/`PutMem*`, UTF-8 through `StrConv`, `LongLong`; `project.largeAddressAware` and `project.depAware`; an
  IDispatch on every class.
- **Had to write:** Winsock and a WebSocket client (and a server, for the relay), JSON, base64 (crypt32 has it), process creation with
  pipes and a job object, stdout, a QPC clock, DevTools *event* receivers and `CapturePreview` (the package declares them as stubs;
  its COM interfaces are MIT-licensed and can be copied).
- **Not documented:** how thread-safe the runtime is.

## Architecture

One source tree, built as two targets:

- **tbprobe** is the minimal target, with no package references. It has only the hook mode: it is the probe shell and the six
  compiler stubs (win32 x DEP x LAA, win64 x DEP). It chooses its role by its own file name. It is minimal because a stub runs inside
  the compiler's process, beside the user's code.
- **tblaunch** is everything else, with the VB and WebView2 packages. It is built as both a 32-bit and a 64-bit exe (the user,
  2026-10-13). The `linux/` PE loader (peload) was 64-bit only at first, and the user settled that it will load 32-bit too, so no
  64-bit compiler that emits win32 is needed. A 64-bit tblaunch runs headless mode, which starts the compilers as child processes,
  but not IDE mode: the BETA 1005 install's IDE DLL is 32-bit only (`twinBASIC_ide_win32.dll`, `_win32_2.dll`). Its Declares and
  pointer arithmetic use `LongPtr`, and the win64 build passes the same checks as the win32 one.

The modules both use live once, in `src/shared/`. The build script copies them into each tree before packing, so the instrumentation
is never forked.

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

- **tblaunch** runs on its main thread, driven by the message loop, apart from the record writer's thread. A console run has its own
  `GetMessage` loop for the hidden window.
- **tbprobe**'s hooks run on the twinBASIC DLLs' threads, because they have to. They touch no runtime: only Declares, `LongPtr`
  arithmetic and memory copies, no Strings, objects or raised errors. The hooks call through delegates, and a hook returns the
  thread's last error exactly as the real call left it, because the IDE reads `WSAGetLastError()` right after an overlapped `WSARecv`
  to see `WSA_IO_PENDING`. The runtime does not clobber it (`experiments/lasterror`, facts-tb.md section 1).

The command line (CONTRACT.md is the exact contract):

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

`compile`, `build` and `run` exit with tbbuild's and tbrun's codes, so a caller can switch tools without reading the results
differently.

## Phases

Each phase ended on a comparison with a shipped tool. The line for each says what was built and where its contract or evidence is.

### Phase 0: the skeleton and the build loop: done

`src/shared/`, `src/probe/` and `src/launcher/` hold exported trees; `build.mjs` copies `src/shared/`, packs with the docs repo's
`packTree`, builds with `tbbuild --build` and copies to `out/`. The six stub variants are one tree built six times.

### Phase 1: tbprobe, the probe in twinBASIC: done

Built as `src/probe/` (its evidence is `src/probe/NOTES.md`, runs 54-70). tbprobe's captures match the C probe's on every scenario
tried: a plain load, edit1, the DoEvents crash, an LLVM build (the LLVM cache server is hosted too, logging and holding no socket),
a win64 compiler capture (`session.mjs --arch win64`), and a `largeAddressAware` project (one compiler, `noDEP_LAA`).

- **Open:** the first LLVM step is 80-100 ms faster under tbprobe, and the cause is unknown. `twinBASIC_win64.exe`, the DEP win64
  stub, has not run as a compiler.
- Beyond parity, tbprobe's first new capture is whatever is still unexplained about the window `--compiler=` names: the messages the
  compiler sends it, and whether it watches it.

### Phase 1b: the headless spike, in Node: done

`spike/headless.mjs` gave tbbuild's exit code, counts and rows on all 32 install projects, diag-load, the bugs/ reproducers tried
(the two crash ones exit 4 on both), and win64. Its results are in [What decides the design](#what-decides-the-design), *The headless
floor*; `spike/RESUME.md` and `spike/transcripts/` are the evidence, and its transcript of each step is the reference the tB client is
checked against. A build under `--compiler=0` works and the built exe runs, win32 and win64. Not tried: LLVM, `[RunAfterBuild]`, a
debug run, a failing build, licence tiers other than Ultimate.

### Phase 2: a headless compile in twinBASIC: done

`tblaunch compile`, with the modules `Proc`, `Container`, `WebSocket`, `Codec`, `Json`, `Base64` and `Session`. The stub is chosen from
the project's settings, so the right one is started the first time. The codec is tested by replaying recorded frames through it under
`tbrun`, item by item against `applayer.mjs`'s decode. `phase2/cmp-corpus.mjs` compares it with tbbuild.

- **`interface-extends-itself` must exit 3**, although tbbuild reports it clean (the user, 2026-10-05). Its compiler goes silent
  after it starts compiling and never publishes, and tbbuild's 0 only means that nothing changed for 5 s.
- Damaged or placeholder project files are refused at once with exit 2. tbbuild reports them clean after 66 s, because its IDE sits
  behind an invisible message box: a false green in tbbuild, which the user asked to have fixed in the docs repo. `garbage.twinproj`
  is refused by both, 2 against 3.

### Phase 3: a headless build and run: done

`tblaunch build` (doBuild, its failure lines and exit 5, win32, win64, `--llvm`, a folder project, `--import`, the compiler ending
during a build), and `tblaunch run`, which reads a `[RunAfterBuild]` probe's output from the debugger channel's output events. The
checks are `phase2/` and `phase3/`; the contract is CONTRACT.md. The six ActiveX projects are built with registration off on both
sides, and the registry keys they would write are compared before and after each build (the user, 2026-10-05).

- **The `run` oracle** is the expected output each `check_run` sample's page states, as `scripts/lib/example-batches.mjs` reads it,
  not tbrun (the user, 2026-10-13).
- **The first use** (the user, 2026-10-13): **building the docs repo's Help Add-In in CI**, so that CI can offer ready-built add-in
  DLLs, and later other prebuilt tools.
- **The compiler's version** comes from the debugger channel's `threads` reply, as the page does.
- Two twinBASIC reproducibility bugs found by the build comparison (builds embed random values and compiler memory; the output
  depends on the project file's entry order, which the IDE reverses on a target switch) are in the docs repo's BUGS-TO-REPORT.md.
- Eventually: the built `tblaunch.exe` goes into the docs repo as a blob, and its harness calls it. Its provenance stays secret
  ([Decisions](#decisions-the-user-2026-10-04)).

### Phase 4: the IDE: built as `tblaunch ide`

`Host` is a top-level window with the WebView2. The design is [plan/PLAN-webview-ide.md](plan/PLAN-webview-ide.md).

- **The host object** is `hostAppObject`, added non-deferred, which the members that return a value need.
- **No host call may re-enter the WebView2.** UI work that a call causes is posted to the message loop.
- **The page server** is the shipped one, `bin\twinBASIC_win32.exe --ide=<pid>`, its 42 bytes read as the shell does. Replacing it
  with `WebResourceRequested` is a later option (`{PASSKEY}` in the base href is the only rewrite); virtual-host mapping changes the
  page's origin and has not been tried with `ws://localhost`.
- **The members come in tiers** (facts-host.md): what the page needs to load, connect and compile; everyday use (dialogs, recents,
  window commands); the rest. A member the launcher does not support yet logs the call and answers a neutral value.

**Done when** the docs repo's IDE and add-in lanes (`ide-test.bat`, `addin-test.bat`) pass with tblaunch in place of `twinBASIC.exe`
on a private install copy, and the user has used it for a day. Neither is done: [plan/PLAN-phase4-lanes.md](plan/PLAN-phase4-lanes.md)
is the plan for the lanes.

**It must also catch Safe Mode** (the user, 2026-10-06). After repeated compiler crashes the page switches itself to Safe Mode and
asks for a compiler with `noCompile` set. That compiler compiles nothing, so the status and the counts stand still, as they do after a
clean compile.
- The host sees that request. When a compile or a build was asked for, on the command line or over the control channel, tblaunch
  reports it as a failed compile, with an exit code of its own and a message that names Safe Mode (the exit codes: CONTRACT.md;
  NOTES.md, "Safe Mode").
- Headless mode restarts no compiler, so it has nothing to catch, and it reports a crash as exit 4.
- RESUME.md, *Start here* item 6, has what is known, and what was read in main.js but not tested.

**The annoyances are done** (contract 46, 2026-12-19; plan/CONTRACT-46-draft.md (removed; in git) says where each stands). They were: the second
compiler at every start, the serial `settings` runs at startup, the focus theft, the invisible Save dialog for a project still on the
template build path, the registry writes the harness has to undo (`--settings` keeps all state under another app name), orphaned
compilers and WebView2 processes (every child goes in the job), and the command line's trailing-space fault. facts-harness.md has
the full list (W1-W39).

### Phase 5: the relay in IDE mode: built

`CreateCompilerInstance` returns the relay's port and key. The relay connects to the real compiler and passes every frame through,
rewriting the ports in the Initialize reply to its own. It logs every message, timed, in headless mode's record format, and can inject
requests on the page's connections by renumbering request ids. It replaces CDP for watching the page's traffic, and the probe for
anything at the message level.

**Done when** an IDE session's relay log decodes to the same messages as a tbprobe capture of the same scenario.

### Phase 6: the control channel: built as `ide --control` and `serve`

[plan/PLAN-phase6-channel.md](plan/PLAN-phase6-channel.md) has the design (the owner, 2026-12-19): `ide --control` over a pipe, then
`serve` over stdio with one project for each process, the pool last. JSON lines; commands: open, compile, edit, build, run, debug,
evaluate in the page, answer a dialog, quit; events: compiles, diagnostics, output, process changes; a small Node client, here. With
it, a lane can drive the IDE without CDP.

**`serve`'s pool** (moved here from Phase 3, the user, 2026-10-05): a pool of compilers started ahead of time, one per common
variant. Not built; a compile already takes about 0.5 s.

**Done when** one of the docs repo's lanes, rewritten in a scratch copy to use the control channel, passes.

## Risks, ranked

1. **The tB hooks may not be faithful.** Settled 2026-10-05: tbprobe's captures match the C probe's on every scenario tried.
2. **`--compiler=<HWND>` may need more than a window.** Settled for a compile and a build: they need no window at all. A debug run is
   untested.
3. **The protocol may change between betas.**
   - IDE mode is safe, because the shipped page speaks it.
   - Headless mode breaks. The compiler prints its version after the handshake (`twinBASIC v0.15.995 by TWINBASIC LTD.`).
   - tblaunch checks that version against the betas its spike transcripts cover. A new beta reruns the spike before tblaunch is
     trusted on it.
4. **Requests nobody has seen**: pushes 242 with modal results, 245, 246, 254 and others. They are logged and answered with
   defaults. Headless mode avoids what triggers them (add-ins, imports, unsaved projects).
5. **The WebView2 package's limits**: no DevTools events, no `CapturePreview`, re-entrancy of synchronous host calls. Copy the
   interfaces it already declares and call them directly.
6. **twinBASIC defects met while building tblaunch itself.** Each goes to the docs repo's BUGS-TO-REPORT.md, narrowed as usual,
   without naming this project.

## Decisions (the user, 2026-10-04)

1. **The docs repo.** The question was whether the docs repo's harness may ever call tblaunch. The answer: "Never. However, we may
   include `tblaunch.exe` as a blob in the docs repo."
   - tblaunch's source, its protocol knowledge and this project stay out of the docs repo for good.
   - A built `tblaunch.exe` may be committed there as a binary, and the docs repo's tools may eventually call it.
   - **The blob's provenance is secret.** Nothing in the docs repo says where it comes from or how it is built, or names this
     project. Anything there about it describes its command line and behaviour only, under RESUME.md's conditions.
2. **IDE mode's default state is shared** with the shipped IDE, so tblaunch behaves like `twinBASIC.exe`. `--settings <app>` keeps a
   test's state apart.
3. **The name stays `tblaunch`.**

## How to work it

- **Delegate the mechanical work to Sonnet agents:** the Win32 declarations, the codec's tables (applayer.mjs is the spec), the host
  members' stubs, the comparison runs. Review what comes back against the oracle, not by reading it.
- **Keep the fact files current.** When a phase settles an UNKNOWN, change its tag and its source there, and say so in RESUME.md.
- **The docs repo is shared with another session.** tblaunch's build only *reads* the docs repo's modules (`packTree`, `tbbuild`,
  `tbrun`). Every change this plan makes is in launcher-re.

## Open

- Phase 4's done-when: the docs repo's IDE and add-in lanes with tblaunch, and the user's day of use.
- `--ahead`: not built.
- Phase 6's pool and done-when (a lane rewritten to use the control channel).
- Phase 1's open items (the 80-100 ms LLVM difference; the DEP win64 stub as a compiler).
- The blob in the docs repo and its provenance rule; correcting WIP.Harness.md's *Why it drives the WebView rather than the compiler
  directly*, in wording the user approves.
