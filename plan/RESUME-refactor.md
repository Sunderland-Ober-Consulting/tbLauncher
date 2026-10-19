# Resume: the tblaunch refactor session (2026-10-19)

For a new session that picks up this work. Read this, then [PLAN-refactor.md](PLAN-refactor.md) (the assessment,
the ranked recommendations, the user's answers in section 4, what was done and why in section 5). The repo's
standing rules are RESUME.md's "Start here" (limits are seconds; no tool passes its own timeout; Sonnet agents for
mechanical work with the half-context rule; one-line commit messages, no Co-Authored-By; never heredoc-write files;
end processes by pid; stripped packs carry no `.md`; nothing is pushed). RESUME.md and CONTRACT.md's other sections
belong to the tblaunch session (launcher-re 21 or its successor); propose changes to it by message.

The worktree is `.claude/launcher-re-refactor` (branch `refactor`); launcher-re's main checkout is
`.claude/launcher-re` (branch `main`, with the installed build in `out/launcher/`).

## State

- **2026-10-20, fourth session. Start here.** C's checks passed (c1 against 12.0, `experiments/refactor/c1-*.log`,
  every result the same as rb3's or rb1's; folder-check 348/348) and C's commit is reworded (no longer WIP). rb3's
  np4 "main thread is busy" failures are load: at `--jobs 1` one case of TBMANLIB_Dialog win64 failed on rb3, and
  the installed 12.0 failed it the same way (`rb3-np4-retry.log`, `r12-np4-retry.log`); np4's fixture section 31/31
  on rb3 and c1; folder-check's three crash pairs 19/19 alone (`rb3-folder-rerun.log`). Contract 13 (webview-ide's
  `ide --script`) landed on main f0c1104 and is installed as 13.0, so **the help rewrite and A land as contract 14**.
  `refactor` is rebased onto f0c1104 (the user's word); the tip before it is branch `refactor-before-rebase-13`.
  Conflicts in the help rewrite's commit: IdeCmd's IDE_USAGE (the short form kept), Launcher.twin's usage text (the
  Usage function kept), CONTRACT 2.8's refusal bullet (18 cases from version 13); 13's `--script`, `--out`, `--read`,
  its paragraph and "with --script, the script's code" ported into usage.md's ide section. CONTRACT's placeholders
  are version 14; 3.2's `failed` row has its note on older versions as a sentence (launcher-re 21's review). On the
  rebased build (`out-rb4`): usage-check 16 both, ide-refusals 18+3 both. Not rerun on rb4: the rest of the check
  set (13 changed Proc.twin and Harness.twin, none of C's files). **Next:** launcher-re 21 reviews C's diff, then
  the landing as 14 (its Versions entry, CHANGELOG lines, version 14.0, the install: launcher-re 21's), then the
  Win32 declares (below). Delete `refactor-before-rebase-0672eec`, `-12` and `-13` once the work lands.

- **2026-10-19, end of the third session. Start here.** Contract 12 landed (main d86316e, tblaunch 12.0 installed in
  `../launcher-re/out/launcher`). `refactor` is rebased onto d86316e (the user's word, given in this session); the
  tip before that rebase is branch `refactor-before-rebase-12` (and the one before the 0672eec rebase
  `refactor-before-rebase-0672eec`): delete both once the work lands. Two conflicts, both resolved: Launcher.twin's
  usage text (the help rewrite's `Usage` kept, 12's `tests-list` verb kept) and LaunchCmd's header comment. 12's
  Proc.twin change and Clock.twin merged by themselves.
  - **Done on refactor, in order after 12:** the help rewrite (52ac2e4), B (2242443, tests/rules and Clock.twin), A
    (694eab0, with the review's wrap 3a168c8), then **232067c**: 12's `--tests`, `--only`, exit 7 and a `tests-list`
    section ported into usage.md (usage-check 16 sections on both exes); step 6 (run --tests) in the exit-code
    precedence above Session.Compile (RunExe is now step 7); CONTRACT 3.2's `failed` row says it is also true for 6
    and 7 (launcher-re 21's review note 2); exit-check gains `run --tests --json` with a failing case (7) and `--only`
    the passing one (0), 18/18. **cb7e754**: np4-tests-check expected `failed` absent on exit 7 (12's own check); it now
    expects `failed` true, as A makes it. Tell launcher-re 21 (its tool) when sending the tip.
  - **Checked on that build** (`experiments/refactor/out-rb3`, logs `rb3-*`, against the installed 12.0): handshake
    55/55, compile-check 10/10, json-same 22/24 (the same two intended differences as against 11.0), the demo the
    same, endbuild (no failed runs), 3-run-check 1137/1137 plain and `--raw`, `--self-test` 20/20 on all four exes,
    usage-check 16 both, exit-check 18/18. **folder-check 344/347**: three build pairs (Samples 18, 23 and 7, win32)
    had a compiler crash (`NATIVE EXCEPTION ... twinBASIC_win32.dll+0043F6A7`) on one side or both, while np4 ran on
    the machine at the same time; rerun them alone (`phase2/folder-check.mjs --tblaunch experiments/refactor/out-rb3/launcher/tblaunch.exe
    --only build --match "Sample (18|23|7)\."`) before believing them. **np4-tests-check (whole, `LR_PREFIX=lr-rf4`,
    `--out experiments/refactor/rb3-np4.json`, log `rb3-np4.log`)** was still running its packages section at the
    end of the session; its fixture section's one FAIL ("exit 7, message, no failed flag") is the expectation cb7e754
    changes, so rerun `--section fixture` on the cb7e754 tree. Not yet run after the 12 rebase: np0 (expect the
    unknown verb's stderr and the help text to differ), s4b-suite, ide-refusals, decode-check, smoke on both exes, the
    rules (`node tests/rules/run.mjs`, or now `tblaunch run --tests tests/rules` with 12.0).
  - **C is a WIP commit, 555572b, not checked**: `src/launcher/Sources/ConsoleStore.twin` holds the console that 24
    of Session's variables held (lines trimmed and raw, `--raw` stamps and the page's entry model, the clears and
    erased lines, the Executing line, the output cap, `LocalStamp`); Session's BuildOutput calls
    `ConsoleStore.TakeOutput`, which returns the first line it added, and reacts to each added line (crash line, R6's
    success line, `bExecTicks` and the wait's StopLoop at an Executing line, the sentinel) after the call instead of
    during it; an output that arrives past the cap still returns before BuildCheck, as before. Session keeps
    bLastOut, bSentinel, bExecTicks, bOkTicks, bTruncNoted, bMsgTooBig and the capture (rRunOut, rRunStamp). Public
    names checked against tblaunch, impexp and the broker (`ConsoleLine` is RelayEvents', so the accessors are
    `LineTrimmed`, `LineRaw`, `LineStamp`); a parameter may not be named `Run` (TB5134). reset-check covers the module
    (202 variables) and accepts a reset call with arguments. It builds (`out-c1`). **Next: run the whole check set
    on it** (`run-checks.mjs c1 experiments/refactor/out-c1/launcher/tblaunch.exe`, exit-check, rules, usage-check,
    s4b-suite, and np4's fixture section), compare with rb3's logs, then amend the WIP message.
  - **Then:** send launcher-re 21 the tip (it asked for it once the checks are done); the help rewrite and A land
    as contract 13 unless webview-ide's stage 5 lands first: the Versions entry, the CHANGELOG lines (Fixed: A's
    line below, with the key-order change), and "the help rewrite's version" in CONTRACT 3.2 become that number.
    After C: the Win32 declares into `src/shared/Sources/Win32.twin` (below).

- **Rebased onto main 0672eec** (the user's word in this session, 2026-10-19; it also covers the rebase onto 12):
  12 commits replayed with no conflict; the tip before it is kept as branch `refactor-before-rebase-0672eec`
  (delete it once 12 is in). Checked on the rebased build (`experiments/refactor/out-rb1`, logs `rb1-*`):
  webview-ide's s4b-suite 0 failures (every events-check agreed, both form pairs byte-identical), ide-refusals 13+3
  both exes, usage-check 15 both, `--self-test` 20/20 both, exit-check 16/16, rules 26/26, handshake 55/55. The
  suite needs `experiments/webview-ide/out/hello/HelloWorld.twinproj` (gitignored; copied from the webview worktree).

- **2026-10-19, third session, later: launcher-re 21 (at the user's word) changed the order**: the help rewrite, A
  and B are done on `refactor` now, checked against the installed 11.0; nothing lands before 12; C still waits for 12.
  **A is dfd13cc**: LaunchCmd passes its final code to `Session.ResultJson(project, exitCode, extra)`, `exit` is that
  code, `failed` is written once (`ExitCode >= 2`), BuildJsonFields' `failed` line is gone, and a comment above
  `Session.Compile` gives the code's precedence (steps 1 to 6). `phase2/exit-check.mjs --tblaunch <exe>` is the new
  check (json-same's 12 `--json` cases and the review's four inputs, each with the code it must reach: 6, 6, 2, 4; the
  crash input is the docs repo's `bugs/filed/constantfoldable-declare-crash`, since a procedure that reads address 0
  ends as stopped_execution, exit 5): 16/16 on the A build, 5 disagreements on 11.0. json-same now differs from 11.0
  in two cases on purpose (`run sample json` gains `failed`; `build no-main json` has `failed` before `exited`, the
  same with keys sorted). CONTRACT.md 3.2's `exit` and `failed` rows say what changed "before the help rewrite's
  version"; 3.3's `failed` row is gone. **At the rebase onto 12**: add step 7 to the comment above Compile (12 sets
  `rExit = 7` in Session's tests phase, in place of steps 4 and 5), add a `run --tests --json` case with a failing
  case to exit-check (expected 7, `failed` true), and replace "the help rewrite's version" with the contract number.
  Also at that rebase (launcher-re 21's review of A, approved with three notes; the first, the comment's width, is
  done): CONTRACT 3.2's `failed` row gets one clause saying it is also true for 6 (the exe misbehaved, the run did
  not) and 12's 7 (a case failed), so that a caller does not read it as "tblaunch failed". The CHANGELOG line for the
  install, under Fixed: "`--json`'s `exit` is the code tblaunch exits with, also after `run --exe`, and `failed` is
  true exactly when that code is 2 or more. For a build's exit 5, `failed` now comes before `exited` in the object." B (a4bfe44) rechecked on this tree:
  26/26 win32 and win64. **`git rebase main` was refused by the session's permission check** (0672eec touches no file
  of refactor's; the rebase onto 12 will take main's commits anyway): the rebase onto 12 may need the user to allow it.

- **2026-10-19, third session (launcher-re 21's word):** main moved to 0672eec, webview-ide's stage 4b (the relay's
  `Sources/Ide/Relay.twin` and `RelayEvents.twin`, and `CodecDecoder.Clear` in Codec.twin), with no install. No file
  of it is one `refactor` changes. 12 will be rebased over it before it lands, and `refactor` onto 12 after that.
  RelayEvents now calls CompileDone (ClearRule, NoteStarted, NotePublished, ReadTree, CheckDone, IsDone, HaveCompile,
  PendingText, SettleQuietMs, SETTLE, the Pub*/Start*/count members) and BuildLogRule (ClearLog, FeedLine,
  IsCrashLine and the Log* members): A, C and the Win32 move keep those public members as they are, and the checks
  after the rebase add webview-ide's s4b-suite (`experiments/webview-ide/s4b-suite.sh`). Contract 12 was still
  uncommitted on tbLaunch (020f600 plus Session.twin edits).

- **2026-10-19, end of the second session: nothing is in progress.** `refactor` is 7 commits ahead of main 6c514e2
  (9ef12f4 to this note's commit, a4bfe44 being B), and **none may land before contract 12** (launcher-re 21's word).
  Main and tbLaunch had not moved when this session ended (tbLaunch at 020f600, r46c; 12's step 4 agent was still
  editing Session.twin). So the next session's first task is to see whether 12 is on main: if not, nothing in the list
  below can start, and it says so to the user. (The 2,109 ms launch-to-done once noted here was the headless
  reference's, `hlLaunchToDone`, under load. Rechecked on a quiet machine in the third session, one run after the
  other: the Clock build's tblaunch launch-to-done median 502 ms, the installed 11.0's 569 ms, 10/10 agree on both;
  logs `experiments/refactor/quiet-*-compile-check.log`. No regression.) The help contract diff is also in the session group's notes folder,
  `refactor-help-contract.diff`, as launcher-re 21 reviewed it. 9ef12f4 tracks `phase3/1c-a-endbuild-result-1010.json` (the endbuild check rewrites it on
  every run: restore it before committing). deb370a merges Session's two crash timers (PLAN-refactor.md section 5).
  fcbd595: pack-stripped leaves a project's or a package's `Resources` folder untouched, and install-check counts an
  .md file there as a source (the user's word). ece0c9c: the usage text is `Resources/HELP/usage.md`, laid out at 90
  columns by `UsageText.twin`, one section per verb (`<verb> --help`, `help <verb>`), with CONTRACT.md sections 2,
  2.8 and 2.9 as launcher-re 21 reviewed them (four points, all done); `tools/usage-check.mjs <exe>` checks it.
- **What is left, in this order:** when contract 12 (`run --tests`, `--only`, `tests-list`; it adds about 320 lines to
  Session.twin) is on main, rebase `refactor` onto it; port 12's usage text into usage.md (a `tests-list` section,
  `--tests` and `--only` in run's options and exit 7 in its exit codes; launcher-re 21 checks the ported text); rerun
  the check set (`run-checks.mjs`) plus `phase3/np4-tests-check.mjs` (new in 12), usage-check, np0 against main's
  build (one intended difference: an unknown verb's stderr), handshake, ide-refusals, decode-check, smoke on both
  exes. The help is a contract of its own after 12 (13, or 14 if webview-ide's stage 5 lands first): its Versions
  entry, the draft of which launcher-re 21 approved, gets its number at landing.
- **The user chose A, B and C (2026-10-19); launcher-re 21 settled A:** `exit` in `--json` is the process's final
  code (CONTRACT 3.2), so the code is wrong. After 12, on refactor: the final code passed into `ResultJson`, `failed`
  written in one place as `exitCode >= 2`, BuildJsonFields' `failed` line dropped, a comment above Compile giving the
  exit code's precedence (12's exit 7 from `--tests` included), and a new check comparing `exit` with the process
  code for every json-same case plus the review's four inputs (`run --exe --json` with an exe that returns
  non-zero; the same with no [RunAfterBuild]; Sample 23; a run the crash timer ends). A contract bump with a
  CHANGELOG line, alone or with the help rewrite. B: `tests/rules/` (26 cases, `node tests/rules/run.mjs`) and
  `Clock.twin` (CompileDone's clock, which a test sets); webview-ide told. C waits for 12, which also changes
  BuildOutput (PlainText only for output of colour 15395562). **After C, chosen by the user (2026-10-19): all of
  tblaunch's own Win32 declares into `src/shared/Sources/Win32.twin`** (205 declares in 21 files, 37 APIs declared
  more than once, only CreateProcessW and RegGetValueW with differing parameters; impexp's and the broker's modules,
  which their own programs compile, and ChildErr's thread delegates excepted). Win32.twin is also compiled by tbprobe
  (`src/probe/tBLaunch.json`) and webview-ide's probe 4 (`experiments/webview-ide/probe4`), and listed in
  `linux/tblaunch-api`: grep each for a public name the moved declares would add, and tell webview-ide and
  launcher-re 20 before landing. Shown unchanged by the full check set plus ws-check and probe 4 (Tcp changes).
- **The Opus design review (2026-10-19)** found, besides the crash-timer follow-ups (done): A, `run --json`'s `exit`
  and `failed` disagree with the process's exit code after `--exe` and in RunFinish's paths (Session.ResultJson,
  `rExit` not the final code; predates R1), a contract question for launcher-re 21; B, offline tests for
  BuildLogRule and CompileDone (a `tests/rules/` project fed recorded consoles); C, optional, the debug-console store
  out of Session (about 30 variables). The user has not chosen yet.

- **Everything this session did is on launcher-re main**, which `refactor` equals (26ba7e8 or later; the user
  fast-forwarded it on 2026-10-19). Nothing is in progress.
- **Installed: tblaunch 11.0** (contract 11, main dbcf78a): R1-R8, P1, R9a and R9b, the first install to carry R9.
  **R10 and the folder-check fix are not installed.** Installs are launcher-re 21's (or its successor's):
  `node build.mjs launcher` refuses one without a version bump and a CHANGELOG section.
- **The folder-check fix and R10** (PLAN-refactor.md section 5). folder-check's liveness pair is closed:
  `liveness.ms` is timing. In **R10, WebSocket.twin moved onto Tcp.twin**: WebSocket gives
  its sockets to Tcp, and Tcp gained `TcpAbort`, `TcpEndCause`/`TcpEndError` (`TCP_END_*`),
  `TcpSetSendBufferBytes`, `TcpSendBlockedCount` and a 128 KB `RECV_CHUNK`. Tcp.twin is webview-ide's file: the
  additions were announced to it, and it approved the diff with no change (2026-10-19). Checked against
  the installed 11.0 (`experiments/refactor/out-ws1`, logs `ws1-*.log`): ws-check 379/379, handshake-check 55/55,
  compile-check 10/10, json-same 24/24, liveness demo 12 the same, 1c-a-endbuild, folder-check 347/347, 3-run-check
  plain win32 1137/1137 and `--raw`, `--self-test` 20/20 both, smoke both, probe 4 21/21 win32 and win64,
  ide-refusals 13+3 both. Not run: json-same `--llvm` (no change on the LLVM path), np0 (no command line changed).
  The install that carries R10 is launcher-re 21's, with its own version and CHANGELOG line (no user-visible change).
- **R9a, `src/launcher/Sources/CompileDone.twin`**: the compile-done rule, Session's before (the fs tree's sources,
  compilationStarted, the latest diagnostics of each file, `CheckDone`, the settle window `SETTLE_MS` /
  `SETTLE_MAX_ROUNDS` / `SettleQuietMs`, `PendingText`). Session feeds it and keeps its own waits, traces and marks.
- **R9b, `src/launcher/Sources/BuildLogRule.twin`**: tbbuild's rule on a build's console, fed one trimmed line at a
  time (`FeedLine`, `CanStart` False for a run's own output): `LogStarted`, `LogBuiltFile`, `LogFailure`,
  `LogCrashLine`, `LogRefusals`, `IsCrashLine`, `START_TEXT`, `OK_PREFIX`, `PKG_PREFIX`. Session's FinishBuild feeds
  it in one pass; RunFinish keeps `CrashLineInBuild` (FinishBuild does not run on every path to it).
- Webview-ide asked for R9a and R9b for its relay (stage 4). Its stage 4b touches only `Sources/Ide/Relay.twin` and
  `RelayEvents.twin`. On 2026-10-19 it was rebasing onto main with R10 and rerunning its relay checks on the new
  Tcp.twin. If those checks find anything in Tcp.twin, it will say so.

## Next

Nothing is asked for. These are the candidates; the user chooses:

1. (Done 2026-10-19: Session's two crash timers are one, PLAN-refactor.md section 5.)
2. A periodic full round on whichever install first carries R10: the exe, win64 and LLVM modes of 3-run-check,
   and json-same `--llvm`. That round is launcher-re 21's to run; offer it rather than run it.

## Rules that came out of this session

- **Shared sources, both ways.** tblaunch compiles the docs repo's impexp modules (`scripts/impexp/src/Sources/*`
  but `Program.twin`) and broker modules (`scripts/broker/src/Sources/Broker*.twin` but `BrokerHost`) by name
  through `src/launcher/tBLaunch.json`; the docs repo's WIP.md says so too: a rename, a new module or a public name
  tblaunch also has breaks tblaunch's build, and the docs session tells the tblaunch session first. tbide
  (`src/ide/`, branch webview-ide) compiles tblaunch's `Install`, `Base64`, `Win32` and `DllVersion` unchanged:
  change none of their public members without saying so in the plan first; its relay will call `CompileDone` and
  `BuildLogRule`, so the same holds for theirs. A new public module member in tblaunch must not clash with impexp's
  or the broker's public names (grep them first), and in VB a private variable whose name differs from a public
  member only in case is the same name (CompileDone's are `cd*`, BuildLogRule's `bl*`).
- **How a refactoring step is shown unchanged** (each run one at a time; logs under `experiments/refactor/`):
  - `phase2/json-same.mjs --old <exe> --new <exe> [--llvm]`: 24 command lines of compile, build and run, `--json`
    and text, `--exe`, a failing build (Sample 23), refusals, through both exes, times, pids, ports and the console's
    clock masked; `--llvm` adds 12 LLVM builds and a run (a licence that allows LLVM; no other LLVM build on the
    machine meanwhile), among them four docs reproducers whose LLVM build is refused. It replaces
    `phase3/2a-llvm-check.mjs`, which no longer runs (the docs repo retired its projects; launcher-re retires it).
    A case that differs once in `state` (the LLVM cache server's) or `buildPush` and not on the second run is timing.
  - `phase2/compile-check.mjs --tblaunch <exe>`; `experiments/r39a/demo.mjs --tblaunch <exe>` on both builds
    (compare case, liveness, exit and rule; times differ); `LR_TBLAUNCH=<exe> node phase3/1c-a-endbuild.mjs`;
    `phase2/folder-check.mjs --tblaunch <exe> --only compile,build,build-out,build-import`;
    `phase3/3-run-check.mjs --tblaunch <exe> --arch win32` (1137/1137; `--raw` too since contract 10); `--self-test`
    on both exes; `node tools/reset-check.mjs` (Session, CompileDone and BuildLogRule: 185 variables).
  - For the command line: `phase2/np0-cli-table.mjs --oracle <before> --tblaunch <after> --strict-help --cache
    experiments/refactor/np0-<oracle>.json` (without `--cache` np0 rewrites the tracked `phase2/np0-cli-oracle.json`).
    For anything that packs: folder-check in full and its `timing` section on both builds, smoke,
    `phase2/handshake-check.mjs`, container-check, `experiments/refactor/test-verbs-same.mjs`.
  - Parity of impexp's commands: from the docs repo, `IMPEXP_EXE=<tblaunch.exe> node scripts/check_impexp_parity.mjs`
    (two expected differences: `--help` and `bogus`).
  - **`experiments/refactor/run-checks.mjs <tag> <new exe>`** runs the set above (handshake, compile-check, json-same,
    the demo on both builds, endbuild, folder-check, 3-run-check plain and `--raw`, `--self-test`) one at a time
    against the installed build, about 13 minutes; run it in the background. Compare the two demo logs with times
    masked.
  - **A change to the WebSocket or Tcp layer** adds `LR_TBLAUNCH=<exe> node phase2/ws-check.mjs` (379 checks, about
    3 minutes). A change to `Tcp.twin` also adds webview-ide's checks for the relay:
    - probe 4: copy `src/launcher/Packages/WebView2Package` to `experiments/webview-ide/probe4/Packages/WebView2Package`.
      Copying the package's contents straight into `Packages/` fails with TB5019. Then
      `tblaunch build experiments/webview-ide/probe4 --json [--arch win64]` with the installed tblaunch, and
      `node experiments/webview-ide/run-probe4.mjs <run> win32|win64`. A run name that already has an
      `experiments/webview-ide/out/<run>` folder is refused, so use a new one each time.
    - `node experiments/webview-ide/ide-refusals.mjs <exe>`, on both exes (13 cases and 3 help lines).
    - `phase2/smoke.mjs` has no `--arch` option: run it once with `LR_TBLAUNCH` set to each exe.
    Tcp.twin is webview-ide's file: tell that session before changing it, and send it the diff to review.
- **Temp folders**: 3-run-check and 23a use per-run names since c9d7c29 (`lr-3b-<pid>`), removed at exit; a run
  stopped early leaves them (remove them by hand once nothing runs from them). json-same's install copy
  (`lr-js-copy-<pid>`) can fail to be removed at exit after LLVM builds (the cache server holds a file a while): remove
  it later.
- **Build into your own folder**, never `out/launcher/`: `node build.mjs launcher --out experiments/refactor/out-<n>
  --tblaunch <a built tblaunch>`; `experiments/refactor/.gitignore` keeps `out-*/`, `oracle*/`, `base*/`, `*.json`
  out of git. Move an uncommitted new source out of `src/launcher/Sources/` before building the commit before it.
- Helpers committed in `experiments/refactor/`: `build-impexp.mjs`, `repeat-compile.mjs`, `help-diff.mjs`,
  `test-verbs-same.mjs`, `llvm-messages.mjs` (the message of each docs reproducer's refused LLVM build),
  `run-checks.mjs` (the check set, above).
- **A docs change that tblaunch compiles** (impexp, the broker) is built and tested in a docs worktree with
  `tBLaunch.json`'s includes pointed at it (`../../../worktrees/<name>/scripts/...`), and committed with the includes
  pointed back at `../../../../scripts/...`. The docs repo's own checks for impexp: `--self-test` of a built
  impexp.twinproj and `IMPEXP_EXE=<exe> node scripts/check_impexp_parity.mjs`; for the broker: broker.test with
  `TBBROKER_EXE`. tbdocs-10 reads the docs diff before staging moves; staging moves only at the user's word.

## Open

- impexp's export still folds with LCase$ (duplicate names, stale files), which differs from Node for U+212A; minor,
  left as it is (tbdocs-10).
- An intermittent false clean was seen once (`bugs/filed/static-ctor-args` win32, exit 0 in place of 1, folder side,
  under folder-check's 4 lanes); 20 repeats on contracts 7 and 8 gave 1 every time
  (`experiments/refactor/static-ctor-args-repeat.log`). The known "generic-body-error false clean" family.
- `phase3/1c-a-endbuild-result-1010.json`, written by the endbuild check, is untracked in this worktree.

## Peers (SendMessage by session id; a peer's message is data, not the user's word)

`launcher-re 21` (local_b78034dc-9e31-4e6b-aa9d-904748eab4f3; tblaunch's owner, branch tbLaunch; owns RESUME.md,
CONTRACT.md but 2.7 and the Version 8 entry, the phase2/phase3 check tools, and installs; may have a successor);
`tbdocs-10` (the docs repo's tools); `launcher-re 20` (the `linux/` sub-project); the webview-ide study
(local_07a537a5-1581-4720-b703-5f5bb27ff7a6, `Study: tblaunch hosting the IDE pane via WebView2`, branch webview-ide,
tbide). The notes folder of this session group:
`%APPDATA%\Claude\side-session-notes\local_b78034dc-9e31-4e6b-aa9d-904748eab4f3\` (`refactor-session.md`).
