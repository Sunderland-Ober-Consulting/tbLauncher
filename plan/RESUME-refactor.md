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

1. Merging Session's two crash timers. This was left undone on purpose, because the two timers behave differently
   (PLAN-refactor.md section 5).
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
    on both exes; `node tools/reset-check.mjs` (Session, CompileDone and BuildLogRule: 186 variables).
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
