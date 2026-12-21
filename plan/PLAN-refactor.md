# tblaunch: design decisions of the refactor, and impexp's commands

The refactor (branch `refactor`, from contract 6) is **done and landed** (contracts 8 to 17): R1 to R10, P1, the help rewrite, A, B, C
and the Win32 declares move are on main. What follows is what stays true of it: the design facts and decisions in force, the traps
found, and what was left open. How each step was done is git's; how to show a step unchanged is in
[RESUME-refactor.md](RESUME-refactor.md).

## 1. The design as it now stands

- **Leaf modules are cohesive and small**: `WebSocket` (frames, upgrade, close handshake, timers, `Run`), `Tcp` (the sockets under it),
  `Codec`, `Proc`, `Container`/`Pack`, `Install`, `Harness` (limits and the harness file, table-driven, matching the contract's
  precedence rule), `Opts` (one option table), `CompilerVersion`, `CacheServer`, `ExeRun`, `Guard`, `Trace`.
- **One thread, one message loop, one wait per stage.** Every stage is a `WebSocket.Run(limit)` whose handlers stop it. Nothing polls
  except the run's 100 ms slices (`RunClockCheck`: `WM_TIMER` starves under a flood).
- **Errors cannot reach a box.** Every handler and timer procedure has its own handler (`sFail` or `Guard.Die`); `EmergencyCleanup`
  puts the compiler and the work folder away.
- **The command line is pinned** by `phase2/np0-cli-table.mjs` (verb x option x spelling refusal cases against an oracle build, no
  compiler started).
- **`LaunchCmd.twin` is the one driver of `compile`, `build` and `run`.** Every module's options are set in one `Configure`;
  `Session.ResultJson(project, exitCode, extra)` takes the verb's fields, never a splice. `exit` in `--json` is the process's final
  code (CONTRACT 3.2); `failed` is written once (`ExitCode >= 2`); a comment above `Session.Compile` gives the exit code's
  precedence (steps 1 to 7). No single "verdict" function for the exit code: the order is right and covered, and rewriting it risks
  the codes the docs tools rely on.
- **Modules split out of Session**, each a function of what it is fed: `ConsoleText` (how the page reads text; tbbuild's rules for a
  log line), `PageInputs` (licence key, package list, language JSON; `ReadFileBytes`), `CompileDone` (the compile-done rule: the fs
  tree, `compilationStarted` ids, the latest diagnostics, `CheckDone`, the settle window), `BuildLogRule` (tbbuild's rule on a
  build's console, fed one trimmed line at a time), `ConsoleStore` (the console: lines trimmed and raw, `--raw` stamps, the Executing
  line, the output cap), `PackSource` (Pack's side of `ImpexpSource`). They wait, trace and mark nothing: Session keeps its waits,
  traces, marks and the build/run state, and passing that state around would not be simpler.
- **Build sub-stages are named** (`BS_LICENCE`, `BS_REPLY`, `BS_PUSH`, `BS_RUN`, `BS_RAB_OUTPUT`); the waits are one `Wait(limitMs)`.
- **One crash timer** (`crashTimer`, `StartCrashTimer`, `StopCrashTimer`, `CrashTimerProc`), which branches on the phase it fires in:
  in the load, setup or compile it fails the run with exit 4; in the build it only sets `bCrashed` and ends the wait, and the log
  decides. The two never overlap. `ResetState` kills a running crash or liveness timer (a second `Session.Compile` would see the
  first one's fire).
- **State reset.** Session's build and run state (45 variables) is reset by `ResetBuildRun` (called by `ResetState`); everything else
  was reset already, or is an option, an array whose count is reset, or an input `Compile` assigns before use. **`tools/reset-check.mjs`
  fails when a variable is neither reset nor of a listed kind** (it checks Session, CompileDone, BuildLogRule and ConsoleStore). A
  new module-level variable must satisfy it.
- **`WebSocket.twin` is on `Tcp.twin`.** Tcp is webview-ide's file: tell that session before changing it, and send it the diff. Tcp
  has `TcpAbort` (close now, the queue dropped, no drain: closesocket's behaviour; `TcpClose`'s drain would change what the compiler
  sees), `TcpEndCause`/`TcpEndError` (`TCP_END_*`; ws-check pins "could not connect to the server (Winsock error 10061)", and an
  asynchronous send failure is "sending failed"), `TcpSetSendBufferBytes`, `TcpSendBlockedCount` and a 128 KB `RECV_CHUNK`. Two
  differences remain, both in a connection's end: Tcp delivers the peer's end through a posted message, one message later than
  FD_CLOSE handling did, and a send to a connection whose end is posted but not yet delivered is dropped, so that the OnClose, not
  the send, says what happened.
- **All tblaunch's own Win32 declares are `Public Declare PtrSafe` in `src/shared/Sources/Win32.twin`** under the API's real name, in
  one `' ---- <lib> ----` section per library. Struct parameters are `ByVal ... As LongPtr` and callers pass `VarPtr`.
  `Clock.twin` keeps two Private Declares because `tests/rules` compiles it without Win32.twin. Left alone: the impexp and broker
  modules, ChildErr's Delegates and `R_*` pointers, the Declares inside Pack.twin's generated TbRun text. Win32.twin is also compiled
  by tbprobe (`src/probe/tBLaunch.json`) and webview-ide's probe 4, and listed in `linux/tblaunch-api`: grep each for a public
  name a new declare would add.
- **Modules other programs compile.** tbide (`src/ide/`, branch webview-ide) compiles `Install`, `Base64`, `Win32` and `DllVersion`
  unchanged, and its relay calls `CompileDone` and `BuildLogRule`: change no public member of those without saying so here first.

## 2. Merges deliberately not made

- `Fmt.JsonQuote` and `Json.Quote` differ (`Json.Quote` escapes a lone surrogate as JSON.stringify does; `Fmt.JsonQuote` writes it as
  it is): merging them would change the output of `spawn` and `read-settings` for such a name.
- `PageInputs.ReadFileBytes` and `Container.ReadAll` differ in their messages for an empty or huge file.
- `BoolText` (Launcher, WsCheck) and `ElapsedMs` (Proc, Session) are four lines each; sharing them only adds a dependency.
- A general JSON writer object: the output is pinned byte for byte by callers that compare text.
- Typed state records for Session (`CompileState`, `BuildState`, ...): `ResetBuildRun` plus `reset-check` gives the same guarantee in
  about 60 lines in place of ~700 renamed references.
- `Opts.ParseTestVerb` is the one argument loop of `spawn`, `read-settings` and `pack`; it keeps the loops' quirks (an empty argument
  fills no place, each refusal is made where the loop reaches its argument, `read-settings` refuses an option before it reads a file).

## 3. impexp's commands in tblaunch (CONTRACT 2.7)

- **tblaunch compiles the docs repo's twinBASIC edition of impexp, unchanged** (way A, the owner, 2026-10-18), through
  `src/launcher/tBLaunch.json` (`../../../../scripts/impexp/src/Sources/<file>`; this repo sits in the docs repo's `.claude/`).
  No copy exists; a change to impexp reaches tblaunch at its next build. The docs session made the two changes it needed (docs
  `1b7930e3`: `Program.twin` holds `Sub Main` and `Arguments`; impexp's `Json` module is `JsonMember`), and WIP.md says tblaunch
  compiles those files by name. **A rename, a new module or a public name tblaunch also has breaks tblaunch's build: the docs
  session tells the tblaunch session first**, and a new public tblaunch member must not clash with impexp's or the broker's names
  (grep them first). In VB a private variable whose name differs from a public member only in case is the same name (CompileDone's
  are `cd*`, BuildLogRule's `bl*`).
- **No `impexp` sub-verb and no name rule: `tblaunch foo bar` is `impexp foo bar`** (the owner). impexp's verbs are tblaunch's
  top-level verbs; the first argument that is not an option decides, and the whole command line goes to impexp. tblaunch's test verb
  `settings` became `read-settings`. The docs repo's `check_impexp_parity.mjs` takes `tblaunch.exe` itself as `IMPEXP_EXE`; its
  `--help` and `bogus` commands are the two that stay tblaunch's. impexp's exit codes 0 to 6 are impexp's (its 2 is also a
  command-line mistake).
- **`Pack.PackFolder` calls impexp's `Impexp.PackTree(src As ImpexpSource, folderName, out)`** through `PackSource.twin`
  (Implements `ImpexpSource`; members `SourceListNames`, `SourceKindOf`, `SourceReadAll`): includes, `TbRun.twin`, the wrap and the
  sink Settings, depth 64, 1 GiB and long paths. Settings is read once before `ScanWrap`, so an unreadable Settings is still the
  failure reported. The packer's folds use `TextKit.LowerAscii` (U+212A as toLowerCase gives it).
- **The broker is shared sources too:** the docs repo's `scripts/broker/src/Sources/` holds the `Broker*` modules; `Sub Main` is in
  `Program.twin`; what differs between the programs is in `BrokerHost` (`PROGRAM_NAME`, `VERSION_SUFFIX`, `SERVE_ARGS`, `ServerExe`,
  `WriteOut`, `WriteErr`; tblaunch's adds `Dispatch`, `CopyForServing`, `RemoveOldCopies`). The shared entry is
  `BrokerMain.RunArgs(argv)`. tblaunch includes the nine modules through `tBLaunch.json` at their old project paths.
- A docs change that tblaunch compiles is built and tested in a docs worktree with `tBLaunch.json`'s includes pointed at it, and
  committed with them pointed back at `../../../../scripts/...`. The docs repo's own checks: impexp `--self-test` of a built
  impexp.twinproj and `IMPEXP_EXE=<exe> node scripts/check_impexp_parity.mjs`; the broker: broker.test with `TBBROKER_EXE`.

## 4. Open

- impexp's export still folds with `LCase$` (duplicate names, stale files), which differs from Node for U+212A; minor, left as it is
  (the docs session).
- An intermittent false clean was seen once (`bugs/filed/static-ctor-args` win32, exit 0 in place of 1, folder side, under
  folder-check's 4 lanes); 20 repeats on contracts 7 and 8 gave 1 every time (`experiments/refactor/static-ctor-args-repeat.log`).
  The known "generic-body-error false clean" family.
- Candidates, the owner's to choose: launcher-re 21's two notes on C (each added line is trimmed twice, in `TakeOutput`'s Executing
  test and Session's loop; the Trace line's IIf evaluates `PlainText` on both branches).
