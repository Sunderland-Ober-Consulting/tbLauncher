# Resume: webview-ide (tblaunch hosts the IDE page)

The hand-over of the second webview-ide session, written 2026-10-18 at about half its context. It did stage 2 (the
vendored WebView2 package) and stage 1 (`tblaunch ide`). Start a new session from this file.

## Read first

1. **The repo's standing rules:** RESUME.md "Start here".
   - Limits are seconds.
   - Use Sonnet agents for exploratory or mechanical work, with the half-context rule, and mind the cost.
   - Never write files with a heredoc.
   - End processes by pid, never by image name.
   - Nothing is pushed; the user pushes.
   - Commits get a one-line message and no Co-Authored-By trailer.
   - RESUME.md, CONTRACT.md and `src/launcher/` outside `Sources/Ide/` and `Packages/WebView2Package/` belong to
     **launcher-re 21** (the tbLaunch session). Ask it, or the user, before changing them.
2. **The plan:** [PLAN-webview-ide.md](PLAN-webview-ide.md).
   - Section 0: the answer in brief.
   - Section 12: the long-term goal, the user's decisions and the stages (12.6).
   - **Section 13: stage 2**, the vendored package and probe 3.
   - **Section 14: stage 1**, `tblaunch ide`: the split, the review, the state rule, the desktop incident and
     its hardening, the measurements and the tests.
3. **The CONTRACT draft:** [CONTRACT-ide-draft.md](CONTRACT-ide-draft.md), section 2.8 and the Version 9 entry.
   launcher-re 21 folds it into CONTRACT.md.
4. **Supporting facts:** [facts-host.md](facts-host.md) has the page's 60 host members.

## State (2026-10-18, end of session)

- **Branch `webview-ide`**, worktree `.claude/launcher-re-webview` (its tip is this note's own commit).
  - It is rebased onto main `33cf581` (refactor R7 and R8).
  - Nothing is pushed or installed.
- **Stage 1 is done and approved.**
  - `tblaunch ide` is tbide moved into `src/launcher/Sources/Ide/`.
  - `Proc` has `StartChild`, `RunCapture` and `EndChild`; `Children.twin` is gone.
  - It references the vendored `Packages/WebView2Package` and WinNativeForms.
  - `src/ide` and the `ide` build target are gone.
  - launcher-re 21 reviewed and approved it.
- **Hardening after the desktop incident** (plan 14). launcher-re 21's `tblaunch ide --bogus-only-check` from a
  shell opened the IDE on the user's desktop.
  - Only `--buildAndExit32/64` go to the page; any other `-` argument is exit 2.
  - A tool (standard output not a console) must pass `--no-save` or `--settings`, else exit 2.
  - Both checks run before anything starts (`IdeCmd.Start`, `HostOpts.StateGuard`).
  - `ide-refusals.mjs` checks 8 cases: 8/8 refused.
- **Tests on the final build** (`out/s1-build5`; logs in `experiments/webview-ide/s1-tests-rebased/`):
  - smoke, win32 and win64;
  - compile-check 10/10;
  - harness-defaults-check equal; `--self-test` 20/20;
  - 3-run-check plain win32 1137/1137;
  - `ide` with HelloWorld: the shot and exit 0.
  - json-same against the installed `32d450f3`: 21/22. The odd one is a `buildPush` race in shared code, the same
    in 5/5 runs alone.
- **Waiting on launcher-re 21**, who was sent tip `9ab133f`. The commits after it touch only plan/RESUME files.
  - It puts contract 9 (CONTRACT 2.8 from the draft, `CONTRACT_VERSION` 9) on its tbLaunch branch, on top of the tip.
  - It also adds the version `9.0` and `src/launcher/CHANGELOG.md` (run r43a). Stage 1 is in the 9.0 section.
  - Then the user fast-forwards main, and launcher-re 21 builds and installs, at the user's word.
  - If main moves first, rebase onto it and tell launcher-re 21 the new tip.
- **`pack-stripped`** (the user's word): `--drop-md` keeps `LICENCE.md`/`LICENSE.md`, and `--keep-md <pattern>`
  keeps others. So the vendored package's MIT notice stays in the stripped packs.
- **Measured cost of stage 1:**
  - `tblaunch.exe` grows from 1.53 to 2.48 MB, `tblaunch64.exe` from 2.34 to 3.69 MB.
  - The stripped packs grow from 677 to 945 KB.
  - Start-up is +6 ms per process, which launcher-re 21 accepted.
  - A plain run loads no WebView2 DLL.
- **Open for the user:** the released exes now contain the WebView2 package (MIT). A release may want its licence
  notice beside the exes.

## The user's decisions (all 2026-10-18)

- Option A, then the rest of the long-term plan.
- The verb is `tblaunch ide [<project>]`. `--ide` stays the install's `twinBASIC.exe`.
- The script runner lives **inside tblaunch**. Node is only a stand-in.
- The WebView2 package is **vendored** and modified.
- Test scripts are **JavaScript in a hidden second WebView2**, with a `tb` host object.
- Stripped packs keep licence files.
- tblaunch gets a version `<contract>.<n>` and a changelog; build.mjs enforces them on install.

## How to build and run

- **Build:** `node build.mjs launcher --tblaunch ../launcher-re-tbLaunch/out/launcher/tblaunch.exe --out
  experiments/webview-ide/out/<dir>`.
  - It writes `tblaunch.exe` and `tblaunch64.exe` into `<dir>/launcher/`.
  - Always use `--out`. **Never build into `out/launcher/`**: installing is launcher-re 21's, at the user's word.
  - Use the **installed** tblaunch to build with. A stale exe caused two wrong findings once (plan section 10).
- **Versions and the changelog** (launcher-re 21's r43a):
  - tblaunch's version is `<contract>.<n>`; 9.0 is shown on the first line of `--help`.
  - `src/launcher/CHANGELOG.md` is the changelog.
  - An install needs committed sources, a bumped version and a changelog heading naming it. **Any later change of
    this session's to `src/launcher` that is to be installed needs a version bump and a changelog line.**
- **`tblaunch ide` runs only on a private desktop** when a tool or a test starts it, and always with `--no-save` or
  `--settings` (enforced for tools). Never run it from a shell.
- **Run:** `node experiments/webview-ide/run-tbide.mjs <run> [--secs N] [--window-shot <s>] [--close-at <s>]
  [--real-dialogs] [--eval <s> <js>] [--tblaunch <exe>] [-- <ide args, e.g. --size 1280x880 "<abs project>">]`.
  - Each run gets a private APPDATA, TEMP and profile under `experiments/webview-ide/out/<run>/`, which is
    git-ignored.
  - It passes `--settings tbide-test --no-save` and writes `tbide.log`, `shot.png`, `stdout.txt` and `stderr.txt`.
  - Give the project as an absolute path. HelloWorld is at `experiments/webview-ide/out/hello/HelloWorld.twinproj`.
- **Refusals:** `node experiments/webview-ide/ide-refusals.mjs <tblaunch.exe>`, 8 cases.
- **Compare with the shipped IDE:** `node experiments/webview-ide/compare-start.mjs <run> <project> [--rounds N]
  [--tblaunch <exe>]`.
- **The checks** launcher-re 21 asks for before a merge, one at a time:
  - `LR_TBLAUNCH=<exe> node phase2/smoke.mjs`, for win32 and win64;
  - `node phase2/compile-check.mjs --tblaunch <exe>`;
  - `node phase2/harness-defaults-check.mjs --tblaunch <exe>`;
  - `<exe> --self-test`;
  - `node phase2/json-same.mjs --old <installed> --new <exe>`;
  - `node phase3/3-run-check.mjs --arch win32 --tblaunch <exe>`.

  The whole set takes about 4 minutes.
- **Probes:**
  - `probe1`, `probe2` and `probe1c`, with `run-probe*.mjs`: WebView2 on a private desktop, the capture cost, the
    console subsystem.
  - `probe3` (`run-probe3.mjs`): the vendored package. To rebuild it, first copy
    `src/launcher/Packages/WebView2Package` into `probe3/Packages/`.

## Lessons (keep)

- **`WebView.Create` fires before `Form_Load`.** Options must be parsed in whichever comes first (`HostOpts.Parse`
  is idempotent). `IdeCmd.Start` now parses before the form exists.
- **tB globals:** two module-level public names that are the same clash (TB5134). tB may report it at an unrelated
  parameter of that name. `HostState.BinDir` against `Install.BinDir` was reported in `CacheServer`. A parameter
  or local that shadows one global is fine. Names are case-insensitive.
- **`Launcher.Main` must not `ExitProcess` for `ide`.** It returns, and the runtime's loop runs the form.
- **Frameless frame:** after `DefSubclassProc`, give back the top, plus one pixel on the left and on the right.
- **Twips are 15 per logical pixel at any DPI.** `Screen.TwipsPerPixelX` is DPI-aware.
- **The log keeps out the licence key and `PUBLISHER`.**
- **On a private desktop, a modal dialog in a host call blocks that call.** Tests pass `--answer-dialogs`.
- **Shell pitfalls:**
  - The Bash tool turns `\n` written inside a command into a real line break.
  - Many repo files are CRLF, so a node `replace` of a multi-line LF string silently matches nothing. Use the Edit
    tool, or check the result.
  - sed with backslash paths mangles them; use forward slashes.
- **Stopping a background Git-bash script (TaskStop) leaves its children running.** Find them by command line and
  end them by pid, top-down. Better: run long suites as separate steps.
- **MAX_PATH:** `tblaunch export` of the package fails under the long scratchpad path. Its longest file is
  `ICoreWebView2AddScriptToExecuteOnDocumentCreatedCompletedHandler.twin`. Export into a short folder.
- **Known races, not regressions:**
  - json-same's `buildPush` in "run probe no-wrap json";
  - 3-run-check's `FileSystemTools.md#17` "Permission denied" under %TEMP%, when another tblaunch run shares the
    machine.
- **The window to target** on a desktop is the process's largest visible window.

## Next (plan section 12.6)

1. **See stage 1 land.** When launcher-re 21 reports contract 9 on tbLaunch and the user fast-forwards main, rebase
   if needed, and check that `src/launcher/CHANGELOG.md` 9.0 describes `tblaunch ide` correctly.
2. **Stage 3: the event-driven core.** tblaunch's sockets and timers must be usable from the form's loop in
   `ide` mode, with no blocking waits: no `WebSocket.Run` or Session-style loops inside WebView2 callbacks.
   - This touches `WebSocket`, `Session` and the timers, which are launcher-re 21's files.
   - Agree a split with launcher-re 21 first, as for stage 1: propose the files, the edits and the tests.
   - **Proposed (plan section 15), sent to launcher-re 21 for its answer.** IDE mode needs neither `Session` nor
     `WebSocket`: the page speaks the protocol. Stage 3 is a new `Sources/Ide/Tcp.twin`, with no edits to
     launcher-re 21's files, checked by probe 4.
   - The relay forwards the page's and the compiler's frames byte for byte. It patches the Initialize reply's ports
     in place.
   - At the user's word, the relay can also inject requests that scripts send to the compiler, using ids of its
     own, and drop their replies.
   - For stage 4, two open asks: extract Session's compile-done rule into a shared module, and remove the handshake
     wait.
3. **Stage 4: the relay and its event model**, with headless mode's record format. Its oracle is a tbprobe capture
   of the same scenario.
4. **Stage 5: the JS runner** in a hidden second WebView2 with a `tb` host object.
   - The first scripts are docs pictures, each pixel-identical to shoot_docs's.
   - The runner must pass `--no-save`/`--settings` or refuse to start.
   - Use the vendored package's CDP events and `CapturePreview` (plan 13).
5. **Stage 6: screenshot efficiency.** Measure project switching in one session first. Then the compiler pool and
   settle detection.
6. **Stage 7: the testing extras.**

## Not done in `tblaunch ide` (plan section 11)

- the web panel's second WebView2;
- resizing from the top edge;
- `Window` persistence not exercised outside `--size`;
- Safe Mode, the Run and debug path, and add-ins not exercised;
- the compiler variant not started ahead of time;
- never run on the user's desktop on purpose. The user can try it from a console:
  `tblaunch ide "<project>"`. It uses the shipped IDE's state.

## Others

- **launcher-re 21** (`local_b78034dc-9e31-4e6b-aa9d-904748eab4f3`): the tbLaunch session. It edits CONTRACT.md,
  installs tblaunch and does the fast-forwards of main.
- **tblaunch-refactor-design** (`local_fec3eca4-b3a6-40bb-88e1-d1b43aad73e3`): the refactor session. It landed R7
  (the broker from the docs repo; `BrokerHost`) and R8.
- **Shared notes:** `%USERPROFILE%\AppData\Roaming\Claude\side-session-notes\local_b78034dc-9e31-4e6b-aa9d-904748eab4f3\`.
  - `webview-ide-handover.md`: the first session's note for siblings.
  - `webview-ide-contract-draft.md`: now only a pointer to `plan/CONTRACT-ide-draft.md`.
  - `webview-ide-A/B/C-*.md`: the study's research notes.
