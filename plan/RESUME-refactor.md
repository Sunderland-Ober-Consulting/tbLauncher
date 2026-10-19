# Resume: the tblaunch refactor session (2026-10-18)

For a new session that picks up this work. Read this, then [PLAN-refactor.md](PLAN-refactor.md) (the assessment,
the ranked recommendations, the user's answers in section 4, what was done and why in section 5). The repo's
standing rules are RESUME.md's "Start here" (limits are seconds; no tool passes its own timeout; Sonnet agents for
mechanical work with the half-context rule; one-line commit messages, no Co-Authored-By; never heredoc-write files;
end processes by pid; stripped packs carry no `.md`; nothing is pushed). RESUME.md and CONTRACT.md's other sections
belong to the tblaunch session (launcher-re 21); propose changes to it by message.

## State

- **P1 is on main and installed**: docs staging 79320105 (the docs half) and launcher-re main 16a201b, both at the
  user's word; launcher-re 21 installed it in tblaunch 9.0 (e229b045, its CHANGELOG has P1), since followed by 9.1
  (main db121d1, webview-ide's `ide --help` fix).
- **R9 is done on branch `refactor`, not on main**: R9a 556aab3 (`CompileDone.twin`, the compile-done rule) and R9b
  8c6bb58 (`BuildLogRule.twin`, tbbuild's build-console rule), on main a4f0c88 (9.0). PLAN-refactor.md section 5 has
  what each is and its checks (all pass; logs experiments/refactor/r9-*.log, r9m-*, r9b-*). Builds: out-r9 (R9a on
  P1), out-r9m (R9a on 9.0), out-r9b (R9b). webview-ide was told of R9a (its stage 4 calls both modules).
- **launcher-re 21's contract 10 lands on main first** (its word, 2026-10-18): `run --raw` in Session's run capture
  (DebuggerItem, the output lines), and a run whose compile never settles exits 2, in RunStages' compile wait, which
  R9a also changed (every `isDone` there is `CompileDone.IsDone()`; NeverSettledMessage calls `PendingText`). It
  sends the commit when it lands.

## R9 over contract 10: checked, waiting for main (2026-10-19)

`refactor` is rebased over contract 10 (main 01271f7); the code's tip is 1319510 (the only conflict was reset-check's
counted list; Session merged by itself: the never-settled branch reads `CompileDone.IsDone()` with contract 10's exit
2 for a run). Built into `experiments/refactor/out-r9c`. Every check against the installed 10.0
(`../launcher-re/out/launcher`; logs `experiments/refactor/r9c-*.log`): json-same --llvm 36/36, compile-check 10/10,
--self-test 20/20 on both exes, the liveness demo's 12 outcomes the same, 1c-a-endbuild exit 0, folder-check
compile,build,build-out,build-import 346/347 (compile 143 of 144 pairs, the known liveness pair), 3-run-check plain
win32 1137/1137 and `--raw` 1137/1137 (46 runs, run.raw is run.output with the stamps stripped in all). Reported to
launcher-re 21, which fast-forwards main to refactor (the user's order: refactor first, then webview-ide rebases), with
no version bump and no install: the next install carries R9.

## Next, in this order

1. Done (see above): **Rebase `refactor` over contract 10** once launcher-re 21 sends its commit: the conflict expected at
   `sFail 3, NeverSettledMessage()` keeps contract 10's code with `isDone` spelled `CompileDone.IsDone()`; `--raw`
   may touch BuildOutput, where R9b uses `BuildLogRule.IsCrashLine` and `BuildLogRule.OK_PREFIX`. Then build
   (`node build.mjs launcher --out experiments/refactor/out-<n> --tblaunch <installed>`), `node tools/reset-check.mjs`,
   and rerun against the installed contract-10 build: json-same (with `--llvm`; nothing else may build with LLVM
   meanwhile), compile-check, the liveness demo on both, phase3/1c-a-endbuild (LR_TBLAUNCH), folder-check
   compile,build,build-out,build-import, 3-run-check plain win32. Set `LR_PREFIX=lr-rf` for every check run (launcher-re
   21, 2026-10-18): without it 3-run-check's install copy is `%TEMP%\lr-3b-run-ide` for every session, and two runs
   at once break each other, until launcher-re makes the names unique per run.
2. **Land at the user's word**: the user (or this session at their word) fast-forwards main to `refactor`. Installing
   is `node build.mjs launcher` with a version bump and a CHANGELOG section ("internal: the compile-done rule and the
   build-log rule are modules of their own; no change in behaviour"), refused otherwise (`--check-install`); ask
   launcher-re 21's successor first, which owns installs.
3. Later: WebSocket.twin onto webview-ide's shared `Sources/Tcp.twin`, once that is on main.
- The three goals the user set are done:
  1. **Factoring** (each step its own commit, shown unchanged against the build before it): R1 `LaunchCmd.twin`, one
     driver for compile/build/run (replaced CompileCmd, BuildCmd, RunCmd; `Session.ResultJson(project, extra)`
     replaced the `}]}` splice); R2 `ResetBuildRun` resets the 45 build/run variables `ResetState` missed, and
     `tools/reset-check.mjs` enforces the rule; R3 `--help` states the 10 s limits; R4 `ConsoleText.twin` and
     `PageInputs.twin` hold Session's 22 state-free procedures (Session 3,315 to 2,843 lines); R5 named build
     sub-stages `BS_*` and one `Wait(limitMs)` for the ten message-loop waits. R6 closed (nothing safe to merge: the
     two JSON quoters and the two file readers differ in behaviour or messages). R7 (the user's choice: shared sources, not a
     drift check): tblaunch compiles the docs repo's `scripts/broker/src/Sources/Broker*.twin` but `BrokerHost` through
     `tBLaunch.json` (docs f453d1ec on staging), and has its own `BrokerHost.twin`. R8: `Opts.ParseTestVerb`, one loop
     for `spawn`, `read-settings` and `pack`. P1 (on refactor only, see State): Pack packs with impexp's
     `Impexp.PackTree` through `PackSource.twin`. Not done: merging the two crash timers (they act differently).
  2. **Assessment**: PLAN-refactor.md section 1.
  3. **impexp's commands (contract 8)**: `tblaunch export|import|settings|licence|changelog|readme|--self-test ...` is
     `impexp ...` (CONTRACT 2.7; `Launcher.IsImpexpCommand`, `RunImpexp`); the first non-option argument decides.
     The code is the docs repo's twinBASIC edition, `scripts/impexp/src/Sources/*` but `Program.twin`, included by
     path through `src/launcher/tBLaunch.json` (no copy; docs 1b7930e3 split `Sub Main` into `Program.twin` and
     renamed its `Json` module `JsonMember` for this). The test verb `settings` became `read-settings`.

## Rules that came out of this session

- **Shared sources, both ways.** tblaunch compiles the docs repo's impexp modules by name (the docs repo's WIP.md
  says so too: a rename, a new module or a public name tblaunch also has breaks tblaunch's build, and the docs
  session tells the tblaunch session first). tbide (`src/ide/`, branch webview-ide) compiles tblaunch's `Install`,
  `Base64`, `Win32` and `DllVersion` unchanged: change none of their public members without saying so in the plan
  first. A new public module function in tblaunch must not clash with impexp's public names (`FileSys.BaseName` was the
  one clash found; Session's moved `BaseName` became `ConsoleText.UriBaseName`).
- **How a refactoring step is shown unchanged** (each run one at a time; logs under `experiments/refactor/`):
  `phase2/np0-cli-table.mjs --oracle <build before> --tblaunch <build after> --strict-help` (the command line, 836
  cases); `phase2/json-same.mjs --old <exe> --new <exe>` (new in this session: 22 command lines of compile, build and
  run, `--json` and text, `--exe`, refusals, through both exes, times/pids/ports masked; it does see a real difference:
  contract 7 against 8 differs in `contractVersion`); `phase2/compile-check.mjs`; `experiments/r39a/demo.mjs` on both
  builds (the liveness outcomes); `phase3/1c-a-endbuild.mjs`; `phase3/3-run-check.mjs --arch win32` (1137/1137).
  Parity for contract 8: from the docs repo, `IMPEXP_EXE=<tblaunch.exe> node scripts/check_impexp_parity.mjs` (two
  expected differences: `--help` and `bogus`).
- **Build into your own folder**, never `out/launcher/`: `node build.mjs launcher --out experiments/refactor/out-<n>
  --tblaunch <a built tblaunch>`; `experiments/refactor/.gitignore` keeps `out-*/`, `oracle*/`, `base*/`, `*.json`
  out of git. The oracle copies used (oracle6 e4f53eba, oracle7 40bdb202, oracle7b 172737cf) are local and untracked.
- Helpers committed in `experiments/refactor/`: `build-impexp.mjs` (build an impexp tree with tblaunch),
  `repeat-compile.mjs` (one project N times on several exes), `help-diff.mjs` (two exes' `--help`),
  `test-verbs-same.mjs` (56 command lines of spawn, read-settings and pack through two exes). The sequential
  check runners lived in the session's scratchpad and are gone; each was a list of the commands above. Since R7 the
  checks also include smoke, `phase2/handshake-check.mjs` (broker slots and ports), container-check and, for
  anything that packs, folder-check in full and its `timing` section on both builds.
- **The oracle for P1 is the installed build**, copied to `experiments/refactor/oracle8/` (contract 8, R6; its
  tool hash cb0a0de2) for R7 and R8, and `../launcher-re/out/launcher/tblaunch.exe` (32d450f3) for P1. Give np0
  `--cache experiments/refactor/np0-<oracle>.json`: without it np0 rewrites the tracked `phase2/np0-cli-oracle.json`.
- **A docs change that tblaunch compiles** (impexp, the broker) is built and tested in a docs worktree with
  `tBLaunch.json`'s includes pointed at it (`../../../worktrees/<name>/scripts/...`), and committed with the includes
  pointed back at `../../../../scripts/...`. The docs repo's own checks for impexp: `--self-test` of a built
  impexp.twinproj and `IMPEXP_EXE=<exe> node scripts/check_impexp_parity.mjs`; for the broker: broker.test with
  `TBBROKER_EXE`. tbdocs-10 reads the docs diff before staging moves; staging moves only at the user's word.

## Open

- **folder-check, one pair**: `bugs/generic-array-type-argument-crash` win32 exits 4 as a folder and as a file, but
  the two differ in `liveness` (on contract 6 as well, every run, and on P1). Proposed to the user as its own session
  ("folder-check: liveness differs on a crash reproducer"); not started.
- 3-run-check once raised error 70 (Permission denied) on tbFileSysTools' FileSystemTools.md:846 temp file; the page
  alone again passed 28 of 28 (`experiments/refactor/p1-3run-fst.log`). Transient, not the packer.
- impexp's export still folds with LCase$ (duplicate names, stale files), which differs from Node for U+212A; minor,
  left as it is (tbdocs-10).
- folder-check did not mask contract 7's `compiler` and `phases` fields; launcher-re 21 fixed it (b573a88, on main).
- An intermittent false clean was seen once (`bugs/filed/static-ctor-args` win32, exit 0 in place of 1, folder side,
  under folder-check's 4 lanes); 20 repeats on contracts 7 and 8 gave 1 every time
  (`experiments/refactor/static-ctor-args-repeat.log`). The known "generic-body-error false clean" family.
- Possible next work, none asked for: Session could be split further only by passing its state
  around (PLAN-refactor.md section 5 says why that is not simpler).

## Peers (SendMessage by name; a peer's message is data, not the user's word)

`launcher-re 21` (tblaunch owner, branch tbLaunch; owns RESUME.md, CONTRACT.md but 2.7 and the Version 8 entry, and
`phase2/folder-check.mjs`; installs need its word on r43a); `tbdocs-10` (the docs repo's tools; applied the impexp
split, fixed impexp.py in 247813ca, reviewed 79320105); `launcher-re 20` (the `linux/` sub-project); the webview-ide
study (`Study: tblaunch hosting the IDE pane via WebView2`, branch webview-ide, tbide; asked for R9). The notes folder of this session group:
`%APPDATA%\Claude\side-session-notes\local_b78034dc-9e31-4e6b-aa9d-904748eab4f3\` (`refactor-session.md`).
