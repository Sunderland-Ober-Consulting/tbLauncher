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

- **Paused here (2026-10-18, at the user's word), at `e1361c2` plus this note; the tree is clean, no check running.**
  launcher-re 21 reviewed stage 3 and 4a and sent ten fixes before landing (its message of 2026-10-18; no redesign).
  None is started. In order:
  1. `Relay.UpData`: return when `PageGone`. `Tcp` ids get a generation per slot (bumped in `ReleaseSlot`), so that a
     stale id names nothing; a `TcpIndexOf(Id)` gives callers an array index.
  2. The Initialize patch: record the connection that sent the Initialize, patch only on it, and set `InitId` to -1
     after the patch.
  3. Versions: `CONTRACT_VERSION` 11, `TBLAUNCH_VERSION` "11.0", `Settings` 11.0. CONTRACT.md (launcher-re 21 asked
     for this edit): "The newest is 11", a `### Version 11` entry saying who asked for each change, 2.8's edits, a
     new 2.9, `decode` in section 2's verb overview and in section 4 (streams), and 2.8's "eight cases" count. Fix
     the draft's numbers. Check the experiments and the docs repo's check_cli for contractVersion 10 or tblaunch's
     usage text (the usage change alters every refusal's stderr).
  4. `Tcp.EndClosing`: after `shutdown(SD_SEND)`, keep the socket until recv gives 0 or FD_CLOSE comes (reads
     discarded), at most about 2 s, then close it, so that no RST drops the last frames.
  5. `MAX_SOCK` 64 -> 256, one exported constant (`TCP_MAX_SOCK`), used by Relay in place of `MAX_TCP`.
  6. `Relay.ForwardServer`: with no upgrade reply after 64 KB, pass the bytes through raw, with no frame parsing.
  7. The licence key in a fragmented PreInitialize: keep `Redact`, `Commas` and the message's position across
     continuation frames (message state apart from frame state), so the key is never written.
  8. `On Error` in every Relay handler: an error closes both ends of that connection.
  9. `HostOpts`: `--wire` with a value that is empty or starts with `-` is exit 2. The contract says the wire file
     is overwritten, resolved against the current directory, and made when the first compiler starts.
  10. Contract text: the relay listens on 127.0.0.1 on ephemeral ports; if it cannot listen, the page gets the
      compiler's own port (logged); a channel whose listener fails bypasses the relay; the socket limit.
  - Probe 4's `ProbeNet` indexes arrays by Tcp id: change it for fix 1 and rerun probe 4.
  - Then: wait for launcher-re 21's word that refactor (R9a, R9b) has landed, rebase onto that main, rerun the checks,
    ide-refusals and probe 4, and send launcher-re 21 the tip. It reviews the fix commits and installs 11.0 at the
    user's word.

- **Update, fourth session (2026-10-18, late):** stage 4a is built and checked (plan 17 and 18).
  - Plan 17: a compiler takes more clients on a channel, but root, fs and debugger pushes go to the newest
    connection only, and language pushes are sent N times. So the relay opens no connection of its own.
  - Plan 18: `Sources/Ide/Relay.twin` (the relay, on by default, `--no-relay`, `--wire <file>`) and, asked for by the
    user, `tblaunch decode <capture>` (`Sources/WireDecode.twin`). CHANGELOG has an `11.0 (contract 11)` section.
  - `plan/CONTRACT-relay-draft.md` is for the tblaunch session: 2.8 changes, a new 2.9 `decode`, and a proposed
    contract 11 (version 11.0).
  - **Rebased onto main `01271f7`** (tblaunch 10.0, contract 10 `run --raw`, installed). The branch adds stage 3 and
    stage 4a; nothing of them is pushed or installed. `TBLAUNCH_VERSION`, `Settings` and `CONTRACT_VERSION` are main's
    (10.0, 10): the CONTRACT edit sets 11.0 and 11. Checks on the rebased build: `s4-tests-rebased/`.
  - **R9 is done on `refactor`** (R9a 556aab3 `CompileDone.twin`, R9b 8c6bb58 `BuildLogRule.twin`), not on main yet.
    The refactor session's API for 4b: `CompileDone`: `ClearRule`, then `ReadTree <fs 0 tree's "entries">`,
    `NoteStarted <compileId JSON>`, `NotePublished <uri>, <params>`; `CheckDone()` is True once, when the compile is
    done; settle with `SettleQuietMs()` against `SETTLE_MS` (at most `SETTLE_MAX_ROUNDS` waits); accessors `IsDone`,
    `PubCount/PubUri/PubDoc/FindPub`, `IsKnownFile`, `SourceCount/SourceUri`, `StartCount/StartId`, `PendingText`.
    `BuildLogRule`: `ClearLog`, then `FeedLine <trimmed console line>` per line; results `LogStarted`,
    `LogBuiltFile`, `LogFailure` ("" once a file is built), `LogCrashLine`, `LogRefusals`, `IsCrashLine`, and
    `START_TEXT`, `OK_PREFIX`, `PKG_PREFIX`. Neither waits, traces nor sends.

- **Update, third session (2026-10-18, later):** the branch is rebased onto main `a4f0c88` (stage 1, contract 9,
  9.0 installed). On top of it are the 9.1 `ide --help` fix and stage 3 (`Sources/Tcp.twin`, probe 4). See "Next"
  and plan 15 and 16. The notes below are from the second session.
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
- **Refusals:** `node experiments/webview-ide/ide-refusals.mjs <tblaunch.exe>`, 11 cases and 3 help lines.
- **The relay's log:** add `--wire <abs file>` after `--` in run-tbide; read it with `tblaunch decode <file>` or
  `node probe/decode-app.mjs <file>`. `node experiments/webview-ide/decode-check.mjs <tblaunch.exe> <capture>...`
  compares the two.
- **Second clients:** `node experiments/webview-ide/second-client.mjs <run>` (plan 17).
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
- **3-run-check and 23a-run-check use per-run temp names** since main `c9d7c29` (`lr-3b-<pid>`), so two runs no
  longer share an install copy and `LR_PREFIX` is not needed. Before that:
- **Never run two 3-run-checks at once on this machine, from any session.** Every 3-run-check uses one fixed install
  copy, `%TEMP%\lr-3b-run-ide` (`phase2/lib.mjs` makeCopy). Mine at 22:21 broke the refactor session's run with
  EPERM. Ask the other sessions, or wait, before starting one.
- **Known races, not regressions:**
  - json-same's `buildPush` in "run probe no-wrap json";
  - 3-run-check's `FileSystemTools.md#17` "Permission denied" under %TEMP%, when another tblaunch run shares the
    machine.
- **The window to target** on a desktop is the process's largest visible window.

## Next (plan section 12.6)

1. **Stage 1 landed** (main `a4f0c88`, 9.0 installed). The 9.0 changelog was right except for one thing: it
   pointed to `tblaunch ide --help`, which `ide` refused.
   - Fixed as 9.1 in commit "tblaunch 9.1: tblaunch ide --help ...", which comes before stage 3 on this branch so
     that it can be installed alone. All checks were green on that commit alone (plan 16).
   - **Waiting:** launcher-re 21's successor installs it, at the user's word.
2. **Stage 3 is built** (plan 15 and 16): `src/launcher/Sources/Tcp.twin`, a shared module, as launcher-re 21 asked.
   - Probe 4 passed 20/20 on win32 and win64. tblaunch's checks were green with `Tcp.twin` in.
   - `TcpSetYield` answers the `WM_TIMER` starvation that probe 4 measured.
   - It lands with stage 4, not alone.
   - Still owed to others, named in plan 15:
     - moving `WebSocket.twin` onto `Tcp.twin` (a later refactor step);
     - extracting Session's compile-done rule into a shared module. **Agreed as refactor step R9**, after the Pack
       change lands on main.
       - Scope: `TrkStarted`, `TrkPublished` and `TrkCheck`, the settle window, and Session's build-line parsing.
       - They go into a module of their own (`CompileDone.twin` or similar), which Session calls. `ConsoleText`
         keeps what it has.
       - It is shown unchanged with json-same, compile-check, folder-check and 3-run-check plain win32.
       - The next refactor session does it, from `plan/RESUME-refactor.md`. Stage 4 calls that module.
       - The WebSocket-onto-`Tcp.twin` step is noted there too, to take up once `Tcp.twin` is on main.
       - **Later the same evening, R9a is built:** `src/launcher/Sources/CompileDone.twin`.
         - It has `ReadTree`, `NoteStarted`, `NotePublished`, `CheckDone`, `SettleQuietMs` (with `SETTLE_MS` and
           `SETTLE_MAX_ROUNDS`), `PendingText` and read-only accessors.
         - It passed json-same 22/22, compile-check 10/10, the liveness demo and folder-check.
         - It goes on `refactor`, then onto main at the user's word.
         - R9b, `BuildLogRule.twin`, comes next: tbbuild's build-console verdict, fed one line at a time.
         - Stage 4 uses both.
3. **Stage 4: the relay and its event model.** **4a is built** (plan 18): the relay, `--wire` in tbprobe's capture
   format, and `tblaunch decode`. The measurement is done (plan 17: inject into the page's connections, never a
   connection of the relay's own).
   - **Next, 4b:** the live event model. Feed the relay's whole frames to `Codec` (a `CodecDecoder` per connection),
     and track compile done with `CompileDone` (R9a, on `refactor`; wait for it on main). Log the events. The oracle
     is a tbprobe capture of the same scenario, compared with `tblaunch decode`.
   - Then injection (ids from `0x7FFF0000`, replies removed from held server frames); check DAP `seq` first.
   - Not exercised through the relay yet: F5, a form designer (formImage), Safe Mode, a compiler crash.
   - Waiting on the tblaunch session (or the user): `plan/CONTRACT-relay-draft.md` (contract 11, after its 10).
   - The earlier plan, for reference:
   - It is a frame-aware pass-through on `Tcp.twin`, with `TcpSetYield` on.
   - It patches the Initialize reply's ports in place.
   - It injects scripts' requests with ids of its own, and drops their replies (plan 15).
   - Measure first: whether a compiler takes a second client on a channel.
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
