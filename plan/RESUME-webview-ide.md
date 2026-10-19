# Resume: webview-ide (tblaunch hosts the IDE page)

The hand-over of the fifth webview-ide session, written 2026-10-19 at about half its context. It landed 11.0 (installed
by launcher-re 21), did all of stage 4b (the relay's live event model), reviewed the refactor session's Tcp.twin
changes (R10), and proved stage 5's pixel identity with probe 5. Start a new session from this file.

## Read first

1. **The repo's standing rules:** RESUME.md "Start here".
   - Limits are seconds.
   - Use Sonnet agents for exploratory or mechanical work, with the half-context rule, and mind the cost.
   - **Never write files with a heredoc** (use Write or Edit; a scratch file plus a splice is fine).
   - End processes by pid, never by image name.
   - Nothing is pushed; the user pushes.
   - Commits get a one-line message and no Co-Authored-By trailer.
   - RESUME.md, CONTRACT.md and `src/launcher/` outside `Sources/Ide/`, `Sources/Tcp.twin`, `Sources/WireDecode.twin`
     and `Packages/WebView2Package/` belong to **launcher-re 21** (the tbLaunch session). Ask it, or the user, before
     changing them. **It asked to be told before any change to `Session.twin`, `CompileDone.twin` or
     `BuildLogRule.twin`** (calls are fine): its step 4 agent (`run --tests`, provisionally contract 12) edits them.
2. **The plan:** [PLAN-webview-ide.md](PLAN-webview-ide.md).
   - Section 0: the answer in brief. Section 12: the long-term goal, the user's decisions, the stages (12.6).
   - Sections 13-19: stage 2 (vendored package), stage 1, stage 3 (`Tcp.twin`, probe 4), the second-client
     measurement (17), stage 4a (18), launcher-re 21's review (19).
   - **Section 20:** stage 4b, the live event model: what it does, the oracle, every scenario and its checks.
   - **Section 21:** stage 5's design (the runner) and probe 5.
3. **The contract:** `src/launcher/CONTRACT.md` 2.8 (`ide`, the relay), 2.9 (`decode`), Version 11.

## State (2026-10-19, end of session)

- **Branch `webview-ide`**, worktree `.claude/launcher-re-webview`, tip `d369d56`, on main `26ba7e8` (the refactor
  session's R10, WebSocket on Tcp, over 11.0 = `dbcf78a`). Nothing is pushed.
- **11.0 is installed** (contract 11) from `dbcf78a`, in the main worktree `.claude/launcher-re/out/launcher/`.
- **On the branch over main: stage 4b** (plan 20), `src/launcher/Sources/Ide/` only: `Relay.twin` hooks and a new
  `RelayEvents.twin`. No contract change, no version moved.
  - Every whole root, fs, debugger and language message is decoded per connection (page messages over 64 KB only
    counted); `CompileDone` and `BuildLogRule` are fed (calls only); `ev <pid> ...` lines go to tbide.log: compile
    rounds done and settled, console lines, doBuild and the build's verdict, the compiler version, pushes.
  - Only output of `color` 15395562 is HTML; the rest is shown as text (launcher-re 21 will fix `Session.BuildOutput`
    to match, itself).
  - Exercised and checked: builds (built, failed), edits and typing bursts (rounds), F5, a native exception, a
    compiler that ends (the page restarts one), Safe Mode (never a compile done), the form designer.
  - DAP `seq` measured; **injection deferred** until a consumer names it (plan 20).
- **Checks on `d369d56`** (build `experiments/webview-ide/out/s4b-build5`, logs in `experiments/webview-ide/s4b-tests/`):
  `s4b-suite.sh` 22 relay runs 0 failures and both form pairs byte-identical; smoke and `--self-test` 20/20 both;
  ide-refusals 13+3 both; harness-defaults; compile-check 10/10; json-same 24/24 against 11.0; probe 4 21/21 both;
  3-run-check 1137/1137.
- **launcher-re 21's answers** (end of session):
  1. **4b lands on main without an install** and without 11.1: it is reviewing `d369d56`, and if clean asks the user
     to fast-forward main to it. The `ev` lines go into the next install's CHANGELOG, **12.0** (its `run --tests`);
     this session sent it the wording, so CHANGELOG.md is not edited here. **Pending:** its review; answer it if it
     asks for changes. (This branch has RESUME commits after `d369d56`; rebase onto main once main has moved.)
  2. **Stage 5 is contract 13**, after 12. Draft the CONTRACT text as before (a draft file in the shared notes, plus
     the Version 13 entry); launcher-re 21 reviews it with the code.
- **Probe 5** (plan 21): `docs/IDE/Images/Links.png` taken through `tblaunch ide` (Node and CDP as the stand-in) is
  **byte-identical to the docs file**, at the first capture, through both exes. Stage 5's main risk is gone.

## The user's decisions

- (2026-10-18) Option A, then the rest of the long-term plan. The verb is `tblaunch ide [<project>]`; `--ide` stays the
  install's `twinBASIC.exe`. The script runner lives **inside tblaunch**; Node is only a stand-in. The WebView2 package
  is **vendored** and modified. Test scripts are **JavaScript in a hidden second WebView2**, with a `tb` host object.
  Stripped packs keep licence files. tblaunch has a version `<contract>.<n>` and a changelog. `tblaunch decode` exists.
- (2026-10-19) **Event-reactive test suites wait for stage 5's runner.** `run-tbide.mjs` and `s4b-suite.sh` stay on
  fixed `--exit-after` timers (a run's work is 3-4 s of its 12-25 s).

## Next

1. **launcher-re 21's review of `d369d56`** (stage 4b): answer it; once main is fast-forwarded, rebase this branch.
2. **Stage 5: the runner, contract 13** (plan 21's design; a CONTRACT draft and a Version 13 entry for launcher-re 21):
   - `tblaunch ide [<project>] --script <file.js> [--out <dir>]`; with `--script`, the IDE's WebView2 gets
     `--force-device-scale-factor=1 --disable-lcd-text`.
   - A second, never-shown WebView2 on the form runs a bootstrap page that defines `tb`. No host object and no blocking
     call: the runner posts `{id, op, ...}`, the host answers with `PostWebMessageAsJson({id, result | error})`, and
     relay events arrive as messages too. Ops: `cdp(method, params)` on the IDE page (the vendored package's
     `CallDevToolsProtocolMethod` and its events), `capture(clip)`, `readFile`/`writeFile` (the script's folder and
     `--out` only), `log`, `exit`. `tb.waitFor("settled")` and the like are JavaScript over the events.
   - The first script: `Links.png`, ported from `probe5-links.mjs` (it carries copies of shoot_docs's helpers:
     PAGE_DEFAULTS, fixPageSize, QUIET_CSS, snapOut, the capture loop). Then the `glyphs` setup's icons, then
     `IDE/Menu/Images/Menu_File.png` (a cut-out). Each must be byte-identical to the docs file.
   - Adding a second WebView2 to `HostForm.tbform`, or creating one at run time, is the first unknown: probe it.
3. **Stage 6: screenshot efficiency.** Measure project switching in one session first; then the compiler pool and
   settle detection.
4. **Stage 7: the testing extras** (assertions on the wire, fault injection, record and replay; injection lands here or
   in stage 5 when one of them needs it).
5. Small leftovers from 4b: fs pushes (FileCreated, ItemDeleted) do not update the kept tree.

## How to build and run

- **Build:** `node build.mjs launcher --tblaunch ../launcher-re/out/launcher/tblaunch.exe --out
  experiments/webview-ide/out/<dir>` (writes `<dir>/launcher/tblaunch.exe` and `tblaunch64.exe`).
  - Always use `--out`. **Never build into `out/launcher/`**: installing is launcher-re 21's, at the user's word.
  - Build with the **installed** tblaunch, in the main worktree `.claude/launcher-re/out/launcher/` (11.0; a stale exe
    once caused two wrong findings, plan 10).
  - `node build.mjs --check-install` says whether an install would be accepted, and writes nothing.
- **Versions:** `<contract>.<n>`; every install needs committed sources, a moved version in `Harness.twin` and
  `Settings`, and a CHANGELOG heading naming it (CONTRACT section 9).
- **`tblaunch ide` runs only on a private desktop** when a tool or a test starts it, and always with `--no-save` or
  `--settings` (enforced for tools). Never run it from a shell.
- **Run:** `node experiments/webview-ide/run-tbide.mjs <run> [--secs N] [--window-shot <s>] [--close-at <s>]
  [--real-dialogs] [--eval <s> <js>] [--tblaunch <exe>] [-- <ide args, e.g. --size 1280x880 --wire <abs file>
  "<abs project>">]`. Each run gets a private APPDATA, TEMP and profile under `experiments/webview-ide/out/<run>/`
  (git-ignored) and writes `tbide.log`, `shot.png`, `stdout.txt`, `stderr.txt`; the `--eval` value is in run-tbide's
  own output (keep it: `> out/<run>.out`).
- **Page scripts for `--eval`** (`experiments/webview-ide/`): `edit-round.js`, `edit-burst.js` (edits in Clean.twin),
  `console-after.js` (`sed s/__COMMAND__/tbDebug_StartOrContinue/` for F5, `tbBuild_Start` for a build; returns the
  page's console), `open-file.js` (`sed s/__FILE__/<name>/`), `safe-mode.js`, `dap-seq.js`.
- **Scenario projects** (pack with `tblaunch pack <folder> <file>`; pack does not overwrite): `diag-proj` (2 errors,
  a failing build), `run-proj` (Debug.Print lines), `crash-proj` (an access violation), `exit-proj` (the compiler's
  process ends), `repro-r1/proj-form/src` (a form). HelloWorld is `experiments/webview-ide/out/hello/HelloWorld.twinproj`.
- **The event model's checks:** `node experiments/webview-ide/events-check.mjs <tbide.log> <wire capture> [<run.out
  with console-after.js's value>]`; all scenarios at once: `bash experiments/webview-ide/s4b-suite.sh <build folder>
  <tag> <log folder>` (about 7 minutes; alone on the machine).
- **Probe 5:** `node experiments/webview-ide/probe5-links.mjs <run> --tblaunch <exe>` (exit 0 when byte-identical).
- **The wire log:** `--wire <abs file>`; read it with `tblaunch decode <file> [--channel <c>] [--full]`.
- **The checks** launcher-re 21 asks for, one at a time, nothing else on the machine:
  - `LR_TBLAUNCH=<exe> node phase2/smoke.mjs` and `<exe> --self-test`, both exes;
  - `node phase2/harness-defaults-check.mjs --tblaunch <exe>`; `node phase2/compile-check.mjs --tblaunch <exe>`;
  - `node phase2/json-same.mjs --old <installed> --new <exe>`;
  - `node experiments/webview-ide/ide-refusals.mjs <exe>`, both exes (13 cases and 3 help lines);
  - probe 4: `<installed> build experiments/webview-ide/probe4 --json [--arch win64]`, then
    `node experiments/webview-ide/run-probe4.mjs <run> win32|win64` (21 checks);
  - `LR_PREFIX=lr-wv node phase3/3-run-check.mjs --arch win32 --tblaunch <exe>` (about 5 minutes; background);
  - for relay changes: `s4b-suite.sh`.

## Lessons (keep)

- **`WebView.Create` fires before `Form_Load`.** Parse options in whichever comes first (`HostOpts.Parse` is
  idempotent).
- **tB globals:** two module-level public names that are the same clash (TB5134), and tB may report it at an
  unrelated place. Names are case-insensitive. Prefix every public name of a shared module (`Tcp*`, `Relay*`, `Rev*`,
  `CmdDecode`). Avoid private names that equal another module's public one, and keywords.
- **`Dim x As T = expr` inside a loop:** not trusted to re-run on each pass; declare at the top and assign in the loop.
- **`Launcher.Main` must not `ExitProcess` for `ide`.** It returns, and the runtime's loop runs the form.
- **The log keeps out the licence key and `PUBLISHER`; the wire log keeps out both keys.**
- **On a private desktop, a modal dialog in a host call blocks that call.** Tests pass `--answer-dialogs`.
- **The compiler and extra clients** (plan 17): never open a connection of the relay's own.
- **The page:** its Monaco models are `inmemory://` (find an editor by its text); a DOM `.click()` does nothing on
  IDE controls, a dispatched mousedown/up/click/dblclick sequence opens a tree item; `executeIdeCommand(<id>)` runs any
  command (`Object.keys(ideCommands)`); the console is `debugConsoleContent.dataNodes` (a virtual list); the
  debugger socket is `debugSocket` (`webSocket.sendObject`, `request(cmd, args, cb)`), the language one `lspSocket`.
- **Wait for settled, not done:** while someone types, a round is done after the first keystroke. In Safe Mode no
  compile is ever done.
- **Decoding every page message cost 180 ms of start** (package uploads): page messages over 64 KB are not decoded.
- **Shell pitfalls:** don't `cd` in Bash commands (the cwd persists; use absolute paths or `git -C`); sed loses
  backslashes in JS regexes and `\r` handling is unreliable (use Edit); the Bash tool turns `\n` written in a command
  into a line break; many repo files are CRLF (Edit keeps them).
- **Stopping a background Git-bash script (TaskStop) leaves its children running.** End them by pid, top-down.
- **Known races, not regressions:** json-same's `buildPush` in "run probe no-wrap json"; compile-check's reference
  exiting 4 now and then; 3-run-check's `FileSystemTools.md#17` "Permission denied" when another tblaunch run shares
  the machine (other sessions run tests too). Rerun once before calling a difference real.

## Not done in `tblaunch ide` (plan section 11)

- the web panel's second WebView2; resizing from the top edge; `Window` persistence outside `--size`;
- add-ins not exercised; the compiler variant not started ahead of time;
- never run on the user's desktop on purpose. The user can try it from a console: `tblaunch ide "<project>"`.
- **Open for the user:** the released exes contain the WebView2 package (MIT); a release may want its licence notice
  beside the exes.

## Others

- **launcher-re 21** (`local_b78034dc-9e31-4e6b-aa9d-904748eab4f3`): the tbLaunch session, which started this one.
  It edits CONTRACT.md, reviews, installs tblaunch and moves main.
- **tblaunch-refactor-design** (`local_fec3eca4-b3a6-40bb-88e1-d1b43aad73e3`): the refactor session (R7-R10 on main;
  it moved WebSocket.twin onto Tcp.twin, reviewed here).
- **Shared notes:** `%USERPROFILE%\AppData\Roaming\Claude\side-session-notes\local_b78034dc-9e31-4e6b-aa9d-904748eab4f3\`
  (`refactor-session.md`, `refactor-R10-tcp.diff`, the study's `webview-ide-A/B/C-*.md`).
- **The docs repo** (read only from here): `D:\OCP\wc\twinBASIC-documentation`, `scripts/shoot_docs.mjs` and
  `scripts/lib/` (tb-ide, tb-cdp, tb-operate, tb-click, png). Plan 21 summarises what its pictures need.
