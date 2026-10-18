# Resume: the tblaunch refactor session (2026-10-18)

For a new session that picks up this work. Read this, then [PLAN-refactor.md](PLAN-refactor.md) (the assessment,
the ranked recommendations, the user's answers in section 4, what was done and why in section 5). The repo's
standing rules are RESUME.md's "Start here" (limits are seconds; no tool passes its own timeout; Sonnet agents for
mechanical work with the half-context rule; one-line commit messages, no Co-Authored-By; never heredoc-write files;
end processes by pid; stripped packs carry no `.md`; nothing is pushed). RESUME.md and CONTRACT.md's other sections
belong to the tblaunch session (launcher-re 21); propose changes to it by message.

## State

- **On `main` (33cf581): R1-R8.** The user fast-forwarded main to refactor's R8 and had it installed: tblaunch
  32d450f3, tblaunch64 2cb88915, stripped ab67bc7f, in both `out/launcher/` (main's checkout `.claude/launcher-re`
  and tbLaunch's); post-install checks `experiments/refactor/install-*.log` (commit a8bb851 here, cherry-picked onto
  tbLaunch as 7a212c7 by launcher-re 21). The tbbroker in `%LOCALAPPDATA%\tbbroker\` is reinstalled from docs
  f453d1ec and restarted (broker.test 14/14).
- **Branch `refactor`** = main 33cf581 + a8bb851 (the install logs) + **P1** (the tblaunch half of the shared packer,
  the commit after a8bb851). P1 is NOT on main and does NOT build until its docs half is on docs staging, because
  `tBLaunch.json` includes `scripts/impexp/src/Sources/ImpexpSource.twin` from the docs checkout (which is on
  staging). PLAN-refactor.md section 5, "P1", has what it is and every check (all pass against the installed
  32d450f3; faster: VB package pack 53.8 to 44.2 ms).
- **Docs half of P1: commit 79320105 on docs branch `impexp-source`** (worktree
  `D:\OCP\wc\twinBASIC-documentation\.claude\worktrees\impexp-source`, with a `node_modules` junction), on staging
  247813ca. tbdocs-10 has read it and is content. Parity 23/23 with `IMPEXP_EXE`, `--self-test` 20/20.
- **tbLaunch (launcher-re 21) is ahead of main**: Stage 1 of webview-ide, contract 9, r43a (a tblaunch version
  `<contract>.<n>` and `src/launcher/CHANGELOG.md`; build.mjs refuses an install without a version bump and a
  changelog section). It will likely reach main before P1: expect one rebase of refactor (no shared files).

## Next, in this order

1. **Land P1, back to back** (a build from launcher-re main breaks between the two):
   a. ask the user's leave to fast-forward docs staging to `impexp-source` (79320105; rebase it first if staging
      moved, then check the parity with `IMPEXP_EXE` again); fast-forward in the docs main checkout
      (`git merge --ff-only impexp-source`), remove the worktree's junction alone (`cmd /c rmdir`), the worktree and
      the branch; tell tbdocs-10;
   b. rebase refactor onto main (onto tbLaunch's work if it has landed), build into `experiments/refactor/out-<n>`,
      and check that the packed project equals the tested `out-p1` one but for what the rebase brought; then the user
      fast-forwards main. A drop of a8bb851 when main already has its cherry-pick 7a212c7.
2. **Install P1** only after launcher-re 21 says r43a has landed, and only at the user's word: version bump (9.1 if
   9.0 is the last), a `CHANGELOG.md` section ("internal: tblaunch's project packer is impexp's; packing a folder
   is about 20% faster (the VB package 54 to 44 ms)"), then the post-install checks as in a8bb851.
3. **R9** (asked by webview-ide, agreed by launcher-re 21, owner: this session): move Session's compile-done rule
   (TrkStarted, TrkPublished, TrkCheck, the settle window SETTLE_MS / SETTLE_MAX_ROUNDS, the build-line parsing
   Session still holds; ConsoleText.twin has part) into a module of its own that Session calls, so tblaunch ide's
   relay (webview-ide stage 4) uses the same rule. Shown unchanged with json-same, compile-check, folder-check,
   3-run-check plain win32. Record: plan/PLAN-webview-ide.md section 15 (branch webview-ide).
4. Later: WebSocket.twin onto webview-ide's shared `Sources/Tcp.twin`, once that is on main.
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
