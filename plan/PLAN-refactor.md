# tblaunch: design assessment, factoring plan, and impexp's commands

Branch `refactor`, cut from `main` at `d88ebae` (contract 6 installed). Three goals, from the user: (1) factor
repeated code without changing behaviour; (2) assess the design and rank recommendations; (3) give tblaunch
impexp's commands, with the least duplicated code. Contract 7 (`--stub`, the compiler's stderr, phase marks) is
being built in parallel on `tbLaunch` (r40a, "launcher-re 21"); it edits `BuildCmd`, `CompileCmd`, `Launcher`,
`Opts`, `Proc`, `RunCmd` and `Session`, so the factoring of those files waits until contract 7 is on `main`.

## 1. Assessment

### What is sound

- **The leaf modules are cohesive and small**: `WebSocket` (the transport and the one `GetMessage` loop), `Codec`
  (frames), `Proc` (job, pipe, handshake), `Container`/`Pack` (the project format), `Install`, `Harness` (limits
  and the harness file), `Opts` (one option table), `CompilerVersion`, `CacheServer`, `ExeRun`, `Guard`, `Trace`.
  Each says in its header what it does and which reference it follows.
- **One thread, one message loop, one wait per stage.** Every stage is a `WebSocket.Run(limit)` whose handlers stop
  it when the stage's condition holds. Nothing polls except the run's 100 ms slices, and that is explained
  (`RunClockCheck`: `WM_TIMER` starves under a flood).
- **Errors cannot reach a box.** Every handler and timer procedure has its own handler (`sFail` or `Guard.Die`), and
  `EmergencyCleanup` puts the compiler and the work folder away.
- **The command line is pinned by a test.** `phase2/np0-cli-table.mjs` runs 836 refusal-path cases of verb x option x
  spelling against an oracle build, with no compiler started. Any factoring of option handling is checked by it.
- `Harness` is table-driven and matches the contract's precedence rule exactly.

### What is weak, ranked by what it costs

1. **`Session.twin` is 3,112 lines and about 150 module-level variables** with prefixes standing in for structure
   (`o*` options, `r*` results, `b*` build, `lv*` liveness, `ch*` channels, `tk`/`pub*` the compile tracker). It holds
   seven concerns: the page's inputs (licence, package list, language file: lines 648-890), the work folder, the
   load/setup/compile protocol, the compile-done tracker and the diagnostics rows, the build state machine and its
   log judgement, the run's capture and its judgement, liveness, and the text and JSON of the result.
2. **`ResetState` resets only part of that state.** None of the build and run variables (`bReplied`, `bPushed`,
   `bLineCount`, `bRaw`, `rBuilt`, `bExecSeen`, `bTruncated`, `rLlvmRefused`, `rBuildLog`, ...) is reset, nor the
   language and package totals. It works because a process does one `Compile`. Anything that
   compiles twice in one process (a retry, a test runner, contract 7.5's `--tests` if it ever needs a second
   compile) would read the first run's state.
3. **Configuration is scattered over module globals set in an order nobody checks.** A verb sets `Trace.Enable`,
   `Container.SetImport`, `Session.SetCommunity`, `SetBuild`, `SetCompilerOptions`, `SetProjectId`, `Pack.SetExe`,
   `Pack.SetSink`, `Session.SetRun` (which itself calls `Pack.SetWrap`) and `CacheServer.SetOptions`, "before
   Compile, after SetBuild". What `Pack` packs depends on globals three modules set.
4. **The three verbs are mostly one function written three times.** `CmdCompile`, `CmdBuild` and `CmdRun` each copy
   `LaunchOptions` into a dozen locals, resolve the harness, resolve and check the install (the same two messages
   appear in five places), normalise `--out` (twice), enable and flush the trace, call the setters and print. The
   JSON of `build` and `run` is made by **cutting `}]}` off the compile's JSON and appending fields**
   (`If Right$(j, 3) = "}]}" Then ...`): when `ResultJson`'s tail changes (contract 7 adds a `compiler` object),
   the build and run fields are dropped without a word.
5. **The build's sub-stages are magic numbers.** `bStage` is 0 to 4; the comment beside it names 0 to 2. Ten waits
   are written out as `inRun = True / WebSocket.Run / inRun = False / If rFailed Then Exit Sub` with trace lines
   around them.
6. **The exit code is decided in many places**: `sFail` (first failure wins), direct `rExit =` in `RunStages`,
   `RunBuild`, `FinishBuild`, `RunFinish` (which maps 5 to 2 for `run`, except an LLVM refusal) and the version gate
   in `Compile`, then `CmdRun` adjusts it again for `--exe`. The precedence (crash, LLVM refusal, version gate, log
   failure, `--exe`'s 6) is correct and documented in CONTRACT.md, but no one place in the code states it.
7. **Two crash watchers do the same thing**: `crashTimer`/`CrashTimerProc`/`crashText` for the compile and
   `bCrashTimer`/`BuildCrashTimerProc`/`CrashLineInBuild` for the build, beside liveness's `lvTimer`.
8. **Small helpers exist two or three times**: a whole-file reader (`Session.SReadFile`, `Container.ReadAll`,
   `Pack.ReadFileInto`), JSON quoting (`Fmt.JsonQuote`, `Json.Quote`, `BrokerText.Quote`), `BoolText` (twice) and
   `BoolJson`, `ElapsedMs` (twice); JSON arrays are written with `If i > 0 Then b.Append ","` eleven times.
9. **The documentation has drifted from the code.** `--help` and CONTRACT.md sections 2.1-2.3 and 2.6 still give
   contract 4's defaults (compile 30 s, build 15 s, compilerRun 60 s, exeRun 60 s, load 120, setup 30, licence 60);
   the code's are 10 s since version 5 (`Harness.DefaultMs`), which section 5 and the Versions list say correctly.
   `RunCmd.twin`'s header says `--exe` is refused and exit 6 unused; `BuildCmd.twin`'s that the compiler starts the
   cache server.
10. **`Broker/*` is a renamed copy of the docs repo's `scripts/broker/` (docs `2c25f3b4`)** with nothing that notices
    when the two drift.

### Recommendations, by value

| # | Change | Value | Risk | When |
|---|---|---|---|---|
| R1 | One driver for `compile`, `build` and `run` (`LaunchCmd`): parse, harness, install, trace, one `Session.Configure(O, Verb)` in place of the ten setters, one result printer; the JSON built whole by Session with the build and run fields per verb, never spliced | high: removes ~150 lines, the splice (4) and the hidden ordering (3) | low: np0-cli-table and the JSON checks cover it | after contract 7 |
| R2 | Session's state in Types (`CompileState`, `BuildState`, `RunState`, `LvState`, `Totals`), reset by assigning a blank one | high: fixes (2) for good | medium: every reference changes; mechanical | after contract 7 |
| R3 | Correct the stale defaults in `--help`, CONTRACT.md 2.1-2.3 and 2.6, and the stale module headers | high for readers, no code | none (help text only) | after contract 7 (it edits `Usage`) |
| R4 | Split Session along its seams, as moves: `PageInputs` (licence, packages, language), `BuildLog` (the log judgement: `FinishBuild`'s rules, `IsFailureLine`, `RefusalLines`, `LinesBeforeFailure`; pure functions of the lines), `Diagnostics` (the tracker and the rows), `Report` (the text and JSON) | medium: Session becomes the protocol and the stages; the judgement can be tested without a compiler | low if done as moves | after R2 |
| R5 | Named build sub-stages; one `RunStage(limitMs, label)` for the ten waits; one crash watcher | medium | low | with R4 |
| R6 | Shared helpers: one file reader, one JSON quote, `BoolJson`, `ElapsedMs`, a comma helper on `JsonBuf` | low-medium | low; messages kept verbatim | after contract 7 (every duplicate has one copy in a file it edits) |
| R7 | A drift check for the broker copy, as for impexp below | low-medium | none | any time |
| R8 | The test verbs' (`spawn`, `settings`, `pack`) argument loops on the same parser | low | low | last, if at all |

Not recommended: a general JSON writer object (the output is pinned byte for byte by callers that compare text, and
the gain over R1 and R6 is small); a single "verdict" function for the exit code (6) -- the order is right and
covered; rewriting it risks the exit codes the docs tools rely on. A comment that states the order in one place is
enough, and goes in with R4.

## 2. Plan for goal 1 (factoring)

Every step: build into this worktree's own folder (`node build.mjs launcher --out experiments/refactor/out`), never
`out/launcher/`; then, one run at a time, with `LR_TBLAUNCH` naming the new build:

- `node phase2/np0-cli-table.mjs --oracle <the main build> --tblaunch <new> --strict-help` (every refusal text and
  the usage, byte for byte; R3 is the one step run without `--strict-help`);
- `phase2/smoke.mjs`, `phase2/compile-check.mjs`, `phase2/container-check.mjs`, `phase2/harness-defaults-check.mjs`;
- for a step that touches build or run: `phase3/build-check.mjs` and a run check on a few pages
  (`3-run-check --only`), and a comparison of `compile`, `build` and `run --json` from the old and the new build on
  the same projects, equal but for times, pids and ports (a small script, `phase2/json-same.mjs`, if none fits).

Order: goal 3 first (new files, and two lines of `Launcher.Main`); then, once contract 7 is on `main` and this
branch is rebased on it: R1, R3, R2, R4 with R5, R6. One commit per step.

## 3. Goal 3: impexp's commands in tblaunch

### Decision: share the twinBASIC edition's sources; do not write a fourth edition

impexp is defined by three editions kept in step by hand (`scripts/impexp.mjs`, the reference; `impexp.py`;
`scripts/impexp/`, a twinBASIC program), and the docs repo's rule is that a change to what impexp does is made in
all three in one commit. tblaunch's own container code does less than impexp: `Container` only finds Settings, and
`Pack` only packs (byte for byte as `impexp import` does, which `container-check` shows). Export, the printing
commands, the refusals and their messages, the stale-file scan, the exit codes and the self-test would all have to
be written again, and a fourth edition in another repository would drift. The twinBASIC edition is already a
twinBASIC implementation of exactly that, checked against the reference by `check_impexp_parity.mjs`. So tblaunch
compiles **those sources**, unchanged.

Two names clash, and nothing else does (checked: tblaunch has no `Entry`, `Outcome`, `ByteBuilder`, `FileSys`,
`TextKit`, `ProjectFormat`, `Impexp` or `SelfTest`):

- `Module Json`: tblaunch has one (its parser and writer); impexp's holds one function, `TopLevelString`, called
  once from `Impexp.ProjectNameIn`;
- `Sub Main`: impexp's `MainModule` holds the program's `Main` beside `Run`, `Usage`, `WriteOut` and `WriteErr`,
  which `SelfTest` calls; tblaunch's startup is `Launcher.Main`.

How the files reach tblaunch, two ways:

- **A (recommended): include them from the docs repo**, through `src/launcher/tBLaunch.json`, as `Win32.twin` is
  included from `src/shared` today (`../../../../scripts/impexp/src/Sources/<file>`; this repo sits in the docs
  repo's `.claude/`, which `build.mjs` already relies on). No copy exists; a change to impexp reaches tblaunch at its
  next build. It needs two changes inside the docs repo's twinBASIC edition, with no change to what impexp does:
  `Sub Main` and `Arguments` move from `MainModule.twin` into a file of their own (`Program.twin`), and impexp's
  `Json` module gets a name of its own (`ImpexpJson`, or `TopLevelString` moves into `TextKit`). That is the docs
  session's to make (or the user's word to me); `check_impexp_parity` with `IMPEXP_EXE` shows it unchanged.
- **B: vendor a copy** under `src/launcher/Sources/Impexp/`, with exactly those two edits made in the copy, a
  `VENDORED.md` naming the docs commit, and `tools/impexp-vendor-check.mjs`, which fails when the copy and the docs
  repo's files differ in anything but the two edits. No change in the docs repo; one copy to keep in step.

Either way tblaunch's `Pack` stays as it is: it packs a folder for `compile` in one streaming pass with tblaunch's
own additions (the run wrapper, `TbRun`, `tBLaunch.json`'s includes, `--print-sink`'s Settings), and
`container-check` keeps it equal to impexp. Rebasing it on impexp's tree code would remove the last duplicate, but
impexp builds the whole tree in memory and keeps `BuildTree` private; that is a later step, measured first.

### The command line (as proposed; the user chose otherwise, section 4)

- **`tblaunch impexp <impexp's arguments>`** is impexp: `export`, `import`, `settings`, `licence`, `changelog`,
  `readme`, `--overwrite`, `--self-test`, `--help`; the same output on the same streams, the same files, the same
  exit codes 0 to 6 (impexp's, not tblaunch's: its 2 is also a command-line mistake). `MainModule.Run` is called with
  the arguments after `impexp`. It starts no compiler and needs no install.
- **Run under the name `impexp`** (the exe's file name without its extension, in any case), tblaunch is impexp: a
  copy of `tblaunch.exe` named `impexp.exe` is a drop-in fourth edition. This is what lets the docs repo's own
  `check_impexp_parity.mjs` compare it unchanged (`IMPEXP_EXE=<copy>\impexp.exe`), and lets a user who wants only
  impexp keep one exe.
- No top-level `export`/`import` verbs: `tblaunch settings` already exists with another meaning, and `compile
  --import` with a nearby one; one spelling, `tblaunch impexp ...`, avoids both.

### Steps

1. Build tblaunch with the impexp sources (A or B), the `impexp` verb and the name rule in `Launcher.Main`, the usage
   line; nothing else changes.
2. Show it: `check_impexp_parity.mjs` with `IMPEXP_EXE` naming a copy `impexp.exe` of the new `tblaunch.exe` (the
   built-in tests, then every command of its sequence: exit code, output and files equal to `impexp.mjs`'s), for
   `tblaunch.exe` and `tblaunch64.exe`; `tblaunch impexp --self-test`; and np0-cli-table, smoke and
   container-check, to show the rest unchanged.
3. CONTRACT.md: a section 2.7 for the verb and the name rule, and a Versions entry. **The version number**: the next
   free one when it lands on `main` -- 8 if contract 7 is first, which it is planned to be; I rebase on it and take 8.

## 4. The user's answers (2026-10-18), and what was done

1. **Way A.** The docs session applied the split unchanged as docs `1b7930e3` (`Program.twin` holds `Sub Main` and
   `Arguments`; `Json` is `JsonMember`), with a WIP.md line that tblaunch compiles those files by name.
2. **No `impexp` sub-verb and no name rule: `tblaunch foo bar` is `impexp foo bar`.** impexp's verbs are tblaunch's
   top-level verbs (CONTRACT 2.7, version 8); the first argument that is not an option decides, and the whole command
   line goes to impexp. tblaunch's test verb `settings` became `read-settings`. The docs repo's
   `check_impexp_parity.mjs` then takes `tblaunch.exe` itself as `IMPEXP_EXE`; its `--help` and `bogus` commands are
   the two that stay tblaunch's.
3. **R3: yes**, a correction (after contract 7, with the rebase). CONTRACT.md 2.1-2.3 and 2.6 are corrected by the
   tblaunch session (launcher-re 21) after its R2 fix; this branch corrects only `--help` (`Launcher.Usage`), after it.

Shown for version 8 (logs in `experiments/refactor/`): parity of `tblaunch.exe` and `tblaunch64.exe` (20 built-in
tests and 19 of 21 commands equal to impexp.mjs and impexp.py, the other two tblaunch's own); the split edition on
its own, parity clean; np0-cli-table against contract 6, 766 equal and the 4 differences `--version`'s number;
smoke, container-check (50 of 50, 23 of 23), harness-defaults-check, compile-check 10 of 10, handshake-check 55 of
55; folder-check 627 of 628. The one failure is contract 6's as well (`--only compile`, 144 of 145 on both builds):
`bugs/generic-array-type-argument-crash` win32 exits 4 from its folder and its file alike, and the two differ only in
`liveness`. It is not this change's; it belongs to the liveness work (contract 6), and is open.

## 5. Progress of goal 1

- **R1 done** (after the rebase onto contract 7): `LaunchCmd.twin` is the one driver of `compile`, `build` and `run`, in
  place of `CompileCmd`, `BuildCmd` and `RunCmd`; every module's options are set in one `Configure`, and
  `Session.ResultJson(project, extra)` takes the verb's fields in place of the `}]}` splice. Shown unchanged against the
  contract 8 build before it (`experiments/refactor/base8`): np0-cli-table `--strict-help` 770 of 770 equal (the usage
  text included); `phase2/json-same.mjs` (new: the same command lines through two exes, times, pids and ports
  masked) 22 of 22 cases of compile, build and run, `--json` and text, `--exe`, refusals. json-same is known to see a
  difference: contract 7 against 8 differs in `contractVersion` and nothing else.
- **R2 done, more simply than planned** (on main 0513274): of Session's 168 module variables only the build's and the
  run's state (45) was never reset; everything else was reset already, or is an option, an array whose count is
  reset, or an input `Compile` assigns before use. `ResetBuildRun` (called by `ResetState`) resets that group, and
  `tools/reset-check.mjs` fails when a variable is neither reset nor of a listed kind (it lists 51 gaps in the old
  Session, none in the new). That gives the guarantee the Types would have given, in about 60 lines in place of ~700
  renamed references. Shown unchanged: json-same 22 of 22 against the tip before it.
- **R5 done in part**: the build's sub-stages are named (`BS_LICENCE`, `BS_REPLY`, `BS_PUSH`, `BS_RUN`,
  `BS_RAB_OUTPUT` in place of 0 to 4), the ten `inRun = True / WebSocket.Run / inRun = False` waits are one
  `Wait(limitMs)`, and two comments that gave old limits are corrected. **Not done here: one crash watcher** (done later, below). The two timers
  differ in what they do (the compile's fails the run with exit 4, the build's only ends the build's wait and the log
  decides), so merging them would rework crash paths for little gain. Shown unchanged against R2: json-same 22 of 22;
  `experiments/r39a/demo.mjs` (R1 in compile and build, R2 end and error, R6, each with liveness on and off) gives the
  same exit, rule and message on both builds; `phase3/1c-a-endbuild.mjs` 13 runs as expected; 3-run-check plain win32
  1137 of 1137.
- **R4 done, as moves**: the 22 procedures of Session that read no module state left it (Session 3,315 lines to
  2,843). `ConsoleText.twin`: how the page reads text (`PlainText`, `JsTrim`, `CleanText`, `SeverityLabel`,
  `LineAndColumn`, `UriBaseName`, `CountOf`) and tbbuild's rules for a log line (`IsFailureLine`,
  `IsLlvmRefusalLine`); `PageInputs.twin`: the licence key, the package list and the language JSON, the last two now
  returning their results through arguments in place of writing Session's variables. Renamed on the way:
  `sStarts`/`sSame` to `StartsWith`/`SameText`, `BaseName` to `UriBaseName` (impexp's `FileSys` has a public
  `BaseName`), `SReadFile` to `PageInputs.ReadFileBytes`. Every call left in Session names the module. Session keeps
  the protocol, the stages, the compile tracker, the build and run state and the result; splitting those further
  would mean passing that state around, which is not simpler. Shown unchanged against R5: json-same 22 of 22,
  compile-check 10 of 10, the liveness demo's 12 outcomes the same, 3-run-check plain win32 1137 of 1137.
- **Order agreed with launcher-re 21 (2026-10-18)**: its R2 fix (contract 7, `Session.twin` around `lvStopEvent`)
  lands on main first; this branch rebases onto it; R2, R4 and R5 (all of Session) come after that rebase.
- **R6 closed with nothing to merge**: `Fmt.JsonQuote` and `Json.Quote` are not the same (`Json.Quote` escapes a lone
  surrogate as JSON.stringify does; `Fmt.JsonQuote` writes it as it is), so merging them would change the output of
  `spawn` and `read-settings` for such a name; `PageInputs.ReadFileBytes` and `Container.ReadAll` differ in their
  messages for an empty or huge file; `BoolText` (Launcher, WsCheck) and `ElapsedMs` (Proc, Session) are four lines
  each, and sharing them would only add a dependency between modules.
- **R7 done, as shared sources rather than a drift check** (the user's choice, 2026-10-18): the docs repo's
  `scripts/broker/src/Sources/` took tblaunch's `Broker*` names, `Sub Main` moved to `Program.twin`, and what differs
  between the two programs went into a module each has its own of, `BrokerHost` (`PROGRAM_NAME`, `VERSION_SUFFIX`,
  `SERVE_ARGS`, `ServerExe`, `WriteOut`, `WriteErr`; tblaunch's adds `Dispatch`, `CopyForServing`, `RemoveOldCopies`).
  The shared entry is `BrokerMain.RunArgs(argv)` (not `Command`, which would hide VBA's). Docs `078c491a` and
  `f453d1ec` (on staging). tblaunch deleted `Sources/Broker/*` and includes the nine modules through `tBLaunch.json`
  at their old project paths. Shown unchanged against the installed contract 8: the 13 command lines of `broker`
  (`experiments/refactor/r7-broker-cli.log`, and start, status with version `1.0 tblaunch`, stop on a private pipe)
  on win32 and win64, np0 strict 770 equal and 0 differ, json-same 22 of 22, compile-check 10 of 10, smoke,
  handshake-check 55 of 55. tbbroker the same against its HEAD build: broker.test 14 of 14 and the same command lines.
- **R8 done**: `Opts.ParseTestVerb(args, Names, Values, Places, Count, TooMany)` is the loop of `spawn`,
  `read-settings` and `pack` once (help, the options with a value through `Launcher.TakeOption`, unknown option, then
  the first empty place of Places; Count 0 takes any number and keeps none). It keeps the loops' quirks: an empty
  argument fills no place (`pack "" a b` packs a into b), each refusal is made where the loop reaches its argument,
  `read-settings` refuses an option before it reads a file. Not smaller (79 lines in, 59 out): the gain is that the
  three verbs read their arguments one way. Shown unchanged against R7: `experiments/refactor/test-verbs-same.mjs`
  (new: 56 command lines of the three verbs through both exes, win32 and win64, 0 differ), folder-check pack, refuse
  and settings 230 of 230, container-check, handshake-check 55 of 55, smoke, np0 strict 770 equal and 0 differ
  against the installed contract 8.
- **P1, the shared packer** (the user's word, 2026-10-18: "do the full sharing in two steps"). An agent found about
  520 lines of Pack.twin duplicating impexp's twinBASIC edition, nearly all of it the folder packer. Step 1 (docs
  79320105, branch impexp-source, read by tbdocs-10): `Impexp.PackTree(src As ImpexpSource, folderName, out)`, the
  counterpart of Node's packFiles, with `ImpexpSource.twin` (a class: the disk below a folder; ListNames, KindOf,
  ReadAll, paths relative with /); ToCrlf copies runs, SortOrdinal is a merge sort, ByteBuilder.Reserve does not
  overflow (the VB package: impexp import 146 ms to 72 ms wall, tblaunch pack 75 ms); and the packer's folds use
  TextKit.LowerAscii (U+212A as toLowerCase gives it), which tbdocs-10's new parity case needed. Step 2 (this
  branch): Pack.PackFolder calls PackTree through `PackSource.twin` (Implements ImpexpSource), whose members are
  Pack's SourceListNames, SourceKindOf and SourceReadAll: includes, TbRun.twin, the wrap and the sink Settings, depth
  64, 1 GiB and long paths with their texts. Gone: PackDir, PackFile, the output buffer, SortIndex, CategoryFor,
  IsCodeFile, LoneLf, ProjectName (401 lines out, 139 in). Settings is read once before ScanWrap, as ProjectName did,
  so an unreadable Settings is still the failure reported. Shown unchanged against the installed 32d450f3
  (experiments/refactor/p1-*.log): test-verbs-same 56/56, smoke, container-check, handshake-check 55/55, json-same
  22/22, compile-check 10/10, np0 0 differ, folder-check 627 of 628 (the one, compile
  bugs/generic-array-type-argument-crash win32 folder/file liveness, is the open item of RESUME-refactor.md, seen
  before this change), 3-run-check plain win32 1136 of 1137 (FileSystemTools.md:846 raised error 70 on its temp file;
  the page again: 28 of 28). Faster: folder-check timing, pack of the VB package median 53.8 ms (installed) to 44.2 ms,
  launch to diagnostics of a folder 475 to 463 ms.
- **R9a, the compile-done rule in a module of its own** (asked by webview-ide for its relay, stage 4, agreed by
  launcher-re 21; PLAN-webview-ide.md section 15): `CompileDone.twin` holds the rule's state and decisions, which were
  Session's: the fs tree's sources and files (`ReadTree`, from `WalkTree`), the compilationStarted ids
  (`NoteStarted`, the flake's "a start after done does not undo it"), the latest diagnostics of each file
  (`NotePublished`, the late publishes), `CheckDone` (true once, when every source has published), the settle window
  (`SETTLE_MS`, `SETTLE_MAX_ROUNDS`, `SettleQuietMs`) and `PendingText` (the never-settled message's details), with
  read-only accessors for BuildRows and the JSON. It waits, traces and marks nothing: Session keeps its trace lines
  (the same text), its marks, its waits and `settling`, and calls it from `TrkStarted`, `TrkPublished` and `TrkCheck`.
  Its private variables carry a `cd` prefix, because a name differing only in case from a public accessor is the
  same name. `tools/reset-check.mjs` checks both modules (CompileDone's `ClearRule`, which ResetState must call):
  168 variables, as before. Shown unchanged against P1's build (`out-p1b`; experiments/refactor/r9-*.log): json-same
  22/22, compile-check 10/10, the liveness demo's 12 outcomes the same, folder-check compile 144 of 145 (the known
  liveness pair), 3-run-check plain win32 1137 of 1137. After the rebase onto main a4f0c88 (tblaunch 9.0, which carries
  P1): json-same 22/22 against the installed 9.0 (e229b045).
- **R9b, the build-log rule in a module of its own** (the rest of R9: the relay's live model wants "build lines and the
  build's outcome"): `BuildLogRule.twin` is tbbuild's rule on a build's console, fed one trimmed line at a time
  (`FeedLine`), so that a client with no console store can use it: `LogStarted`, `LogBuiltFile` (the linker's
  SUCCESS line, or a TWINPACK line then "[BUILD] successful."), `LogFailure` (the first failure line, the lines
  before a bare "[BUILD] failed", or the first crash line when the log never started; "" once a file is built),
  `LogCrashLine`, `LogRefusals` (contract 2.2), `IsCrashLine`, and the constants `START_TEXT`, `OK_PREFIX`,
  `PKG_PREFIX`. FinishBuild feeds it every stored line in one pass (it read the console three times), keeping the log
  from the first start line on; a run's own output lines are fed with `CanStart` False, because Session found the
  start in `bLines`, where those lines are blank. The lines before a failure are kept only until a file is built, so
  a run's output is not copied. Gone from Session: LinesBeforeFailure, RefusalLines, OK_PREFIX, PKG_PREFIX; RunFinish
  keeps CrashLineInBuild (FinishBuild does not run on every path to it), through `IsCrashLine`. reset-check: 178
  variables. Shown unchanged against R9a (`out-r9m`; experiments/refactor/r9b-*.log): json-same 22/22, and its new cases: Sample 23 (no Sub Main, the bare "[BUILD] failed" path) 2/2 and --llvm 12/12 (a link, a run, and four docs reproducers whose LLVM build is refused, each giving its refusal line as the message, experiments/refactor/llvm-messages.mjs; json-same now masks the console clock in crash lines); the liveness demo 12 the same; phase3/1c-a-endbuild every run as expected; folder-check build, build-out, build-import 203 of 203; 3-run-check plain win32 1137 of 1137. phase3/2a-llvm-check.mjs no longer ran (the docs repo retired projects it builds, r9b-llvm.log) and was retired; `phase2/json-same.mjs --llvm` replaces it.
- **folder-check's liveness pair closed** (2026-10-19): `bugs/generic-array-type-argument-crash` win32 is the one
  compile pair that crashes, so the one whose runs have a `liveness` field, and the two sides differed only in its
  `ms` (R1's 250 ms of quiet, polled every 50 ms: 251 to 313 in six runs, both sides). folder-check now compares
  `liveness` without `ms` (rule, baseline, event and text still compared): compile 144/144, build 248/248 on the R9
  build (`experiments/refactor/lp-folder.log`).
- **R10, WebSocket.twin on Tcp.twin** (agreed with launcher-re 21, 2026-10-18; after webview-ide's Tcp.twin reached
  main, dbcf78a): WebSocket keeps its frames, upgrade, close handshake, timers (on its own window), `Run` and its
  public surface, and gives its sockets to Tcp: `TcpConnect` with three handlers (`TOpen`, `TData`, `TClose`, each
  guarded into `Guard.Die "the window procedure (WebSocket.twin)"`, as WndProc's socket events were), `TcpSend` from
  its frame queue, `TcpAbort` where it called closesocket. Its Winsock declares, `OnSocketEvent`, `OnRead`, the recv
  buffer and the send loop are gone; `ResolveHost` is `CheckHost` (the same refusal text, before a slot is taken).
  What Tcp gained, so that nothing WebSocket does changes (webview-ide's file; it approved the diff with no change, 2026-10-19):
  `TcpAbort` (close now, the queue dropped, no drain: closesocket's behaviour; TcpClose's drain would change what
  the compiler sees), `TcpEndCause`/`TcpEndError` with `TCP_END_*` (ws-check pins "could not connect to the server
  (Winsock error 10061)", and an asynchronous send failure is "sending failed", not "ended without a Close frame"),
  `TcpSetSendBufferBytes` and `TcpSendBlockedCount` (ws-check's `pause` case), and `RECV_CHUNK` 128 KB, WebSocket's,
  so one FD_READ reads what it read before. Two differences remain, both in a connection's end: Tcp delivers the
  peer's end through a posted message, one message later than WebSocket's FD_CLOSE handling did, and a send to a
  connection whose end is posted but not yet delivered is dropped (Flush, as the socket took it whose peer had
  closed), so that the OnClose, not the send, says what happened. Trace lines: the `wsN event FD_*` and `recv 0`
  lines are Tcp's own `tcpN` lines now. Shown unchanged against the installed 11.0 (`out-ws1`;
  experiments/refactor/ws1-*.log): ws-check 379/379, handshake-check 55/55, compile-check 10/10, json-same 24/24, the
  liveness demo 12 the same, 1c-a-endbuild 13 runs as expected, folder-check 347/347, 3-run-check plain win32
  1137/1137 and `--raw` (0 runs differ), `--self-test` 20/20 on both exes, smoke on both exes; and for Tcp's own
  users, webview-ide's probe 4 (built from this Tcp.twin) 21/21 win32 and win64 and ide-refusals 13+3 on both exes.
- **R5's crash watcher, done after all** (the user, 2026-10-19; section 1 item 7): Session's two crash timers are one,
  `crashTimer` with `StartCrashTimer`, `StopCrashTimer` and `CrashTimerProc`, which branches on the phase it fires in:
  in the load, setup or compile it fails the run with exit 4 (the compile's `CrashTimerProc` before); in the build it
  only sets `bCrashed` and ends the wait, and the log decides (`BuildCrashTimerProc` before, gone with `bCrashTimer`
  and `StartBuildCrashTimer`; the build's console arms it through `BuildCrashLine`, which keeps the trace line). The
  two never overlap: the compile's end stops the timer, and no message is read between that and `phase = PH_BUILD`
  (an Opus review checked every path, 2026-10-19). With it: ResetState kills a running crash or liveness timer (a
  second `Session.Compile` would otherwise see the first one's fire), FinishBuild stops the crash timer as it stops
  liveness's, CrashTimerProc ignores a message of a timer already stopped, and Guard.twin's header names the
  procedures the system calls. One text changed, on standard error after an internal error only: the build's
  `Guard.Die` now says "the crash timer procedure". reset-check: 185 variables. Shown unchanged against the installed
  11.0 (`out-ct`, `experiments/refactor/ct-*.log`): handshake 55/55, compile-check 10/10, json-same 24/24, the
  liveness demo's 12 outcomes the same with numbers masked, 1c-a-endbuild as expected, folder-check 347/347,
  3-run-check plain win32 1137/1137 and `--raw` 0 differ, `--self-test` 20/20 on all four exes; and after the
  review's follow-ups (`out-ct2`, `ct2-*.log`) json-same 24/24, the demo the same, endbuild, folder-check and
  `--self-test` again.
- **Modules other programs compile** (launcher-re 21, 2026-10-18): tbide, the IDE host on branch `webview-ide`
  (`src/ide/`), compiles `Install`, `Base64`, `Win32` and `DllVersion` unchanged through its `tBLaunch.json`. No
  step here renames, splits or changes the public members of those four; one that has to says so here first, so
  webview-ide can follow when it rebases. (None of R2 to R6 needs to: R6's file reader lives in `Container`.)
- **folder-check fails on contract 7 itself** (it does not mask `compiler` and `phases`); told to launcher-re 21, whose
  file it is. One intermittent false clean (`bugs/filed/static-ctor-args` win32, exit 0 once) did not repeat in 20 runs
  on contract 7 or 8 (`experiments/refactor/static-ctor-args-repeat.log`).
