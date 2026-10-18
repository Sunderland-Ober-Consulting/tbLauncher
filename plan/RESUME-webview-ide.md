# Resume: webview-ide (tblaunch hosts the IDE page)

The hand-over of the session that did the webview-ide study and built tbide, written 2026-10-18 at about half
its context. Start a new session from this file.

## Read first

1. **The repo's standing rules:** RESUME.md "Start here", lines 34-125.
   - Limits are seconds.
   - Use Sonnet agents for exploratory or mechanical work, with the half-context rule, and mind the cost.
   - Never write files with a heredoc.
   - End processes by pid, never by image name.
   - Nothing is pushed; the user pushes.
   - Commits get a one-line message and no Co-Authored-By trailer.
   - RESUME.md, CONTRACT.md and `src/launcher/` belong to **launcher-re 21** (the tbLaunch session). Ask it,
     or the user, before changing them.
2. **The plan:** [PLAN-webview-ide.md](PLAN-webview-ide.md).
   - Section 0: the answer in brief.
   - Section 11: tbide as built, what was verified, what is not done.
   - Section 12: the long-term goal, the user's decisions and the stages.
3. **Supporting facts:** [facts-host.md](facts-host.md) has the page's 60 host members, the tiers and
   where the IDE's state lives. PLAN-launcher.md Phases 4-6 are the older plan this one extends.

## State

- **The branch is `webview-ide`** (worktree `.claude/launcher-re-webview`).
  - Main was fast-forwarded to its `30dcc60`, at the user's word.
  - `82afbc3` (12.5: JavaScript chosen) is one commit ahead of main and not on main yet. The user had not
    said whether to land it now.
  - launcher-re 21 does the fast-forwards. If the branch is behind main, rebase it onto main first.
- **tbide** (`src/ide`) is option A, built. It shows the shipped IDE page in a WebView2 window of its own,
  using:
  - its own `hostAppObject` (60 members);
  - the shipped page server (`bin\twinBASIC_win32.exe --ide=<pid>`);
  - its own compiler starts, in kill-on-close jobs;
  - a frameless frame, real dialogs and window persistence;
  - IDE state shared with the shipped IDE by default, or kept apart with `--settings <app>` and
    `--no-save`. The licence key is never written.
- **Verified on private desktops:**
  - it opens and compiles HelloWorld (the -5 compiler swap, the package uploads, the licence answer);
  - closing goes through the page;
  - external CDP attaches;
  - real dialogs appear;
  - **page captures are pixel-identical to the shipped IDE's**;
  - launch to `licenceIsSet`: shipped 2.73-3.29 s, tbide 2.71-2.82 s.
- **The user's decisions, 2026-10-18:**
  - option A, then the rest of the long-term plan;
  - the verb is `tblaunch ide [<project>]`. `--ide` stays the install's `twinBASIC.exe`;
  - the script runner lives **inside tblaunch**, so tblaunch is a stand-alone UI test machine needing
    nothing but tB; Node is only a stand-in;
  - the **WebView2 package is vendored** and modified for CDP events, `CapturePreview` and
    `WindowCloseRequested`;
  - test scripts are **JavaScript in a hidden second WebView2**, with a `tb` host object. twinBASIC scripts
    and a line format are "later or never".

## How to build and run

- **Build:**
  `node build.mjs ide --tblaunch ../launcher-re-tbLaunch/out/launcher/tblaunch.exe` writes
  `out/ide/tbide.exe`.
  - Use the **installed** tblaunch: contract 8, `cb0a0de2`, in the tbLaunch worktree. The main checkout's
    `out/launcher/` copy is updated once its 3-run-check passes.
  - A stale exe caused two wrong findings once (plan section 10).
  - The `ide` target builds only when named. tbide includes tblaunch's `Install` and `Base64` and the shared
    `Win32` and `DllVersion` through `src/ide/tBLaunch.json`.
- **Run** on a tbbroker desktop, never on the user's:
  `node experiments/webview-ide/run-tbide.mjs <run> [--secs N] [--window-shot <s>] [--close-at <s>]
  [--real-dialogs] [--eval <s> <js>] [-- <tbide args, e.g. --size 1280x880 "<abs project path>">]`.
  - Each run gets a private APPDATA, TEMP and profile under `experiments/webview-ide/out/<run>/`, which is
    git-ignored.
  - Each run uses `--settings tbide-test --no-save`.
  - Each run writes `tbide.log` and `shot.png`.
  - Give the project as an **absolute** path: tbide's working folder is its own.
- **Compare with the shipped IDE:**
  `node experiments/webview-ide/compare-start.mjs <run> <project> [--rounds N]`.
  - It copies the project under %TEMP%, because the docs repo's registry tidy only sweeps there.
  - It wraps the run in `startTidy`/`finishTidy`.
- **The probes** are `experiments/webview-ide/probe1`, `probe2` and `probe1c`, with `run-probe*.mjs`:
  WebView2 on a private desktop, in-process capture cost, and the console subsystem.

## Lessons (keep)

- **`WebView.Create` fires before `Form_Load`.** Options must be parsed in whichever comes first (HostOpts.Parse
  is idempotent). Before the fix, `--udf` was ignored.
- **A public name in tbide can collide with names in the included modules.** `Install`'s parameter `IdeExe`
  collided once, so tbide's is `IdePath`. tB names are case-insensitive: the `RECENTS` constant clashed
  with `Recents()`.
- **Frameless frame:** after `DefSubclassProc`, give back the top, plus one pixel on the left and on the right.
  That makes the client size the shipped window's, which the pixel-identical captures need.
- **Twips are 15 per logical pixel at any DPI.** `Screen.TwipsPerPixelX` is DPI-aware: 10 at 144 dpi.
- **The log keeps out the licence key and `PUBLISHER`** (a name and an obfuscated password).
- **On a private desktop a modal dialog in a host call blocks that call.** Tests pass `--answer-dialogs`.
- **The Bash tool turns `\n` and `\r` written inside a command into real line breaks.**
  - Use the Edit or Write tools for code containing them.
  - In node `-e`, use `String.fromCharCode(10)` or `parseInt`.
  - Apostrophes inside single-quoted bash scripts break them.
- **The window to target** on a desktop is the process's largest visible window. It also owns a 70x70 input
  overlay.

## Next (plan section 12.6)

1. **Stage 1: `tblaunch ide`.** Move tbide into `src/launcher`, after the refactor, which has now landed
   (contract 8: `LaunchCmd.twin`; Session split into `ConsoleText` and `PageInputs`).
   - Add the WebView2 and WinNativeForms references and check the stripped packs.
   - Show the form from `Sub Main` and let the form's loop run.
   - Fold `src/ide/Sources/Children.twin` into `Proc`, by giving Proc an argument string.
   - Build tblaunch64 too.
   - Agree the split with **launcher-re 21** first: it edits CONTRACT.md and `src/launcher`, and the verb
     needs a CONTRACT section and the user's word.
   - **Asked 2026-10-18** (the second webview-ide session).
     - The proposal: tbide's modules go to `src/launcher/Sources/Ide/`.
     - Three small edits in launcher-re 21's files: the `ide` case in `Launcher.Main`, an argument string
       for `Proc.Launch`, and the package references.
     - CONTRACT.md: webview-ide drafts the section, and launcher-re 21 edits and commits it.
     - **Agreed** (six conditions: Proc's --stub and ChildErr unchanged, measurements, the tests, CONTRACT drafted, rebase onto main first, nothing installed). Built and tested: plan section 14.
   - The vendored package moves from `experiments/webview-ide/probe3/Packages/WebView2Package` to
     `src/launcher/Packages/WebView2Package`, as an `[IMPORTED]` reference (plan section 13).
2. **Stage 2: DONE as a probe** (two commits: the export unchanged, then the changes and probe 3; plan
   section 13).
   - CDP events, `CapturePreview` and `WindowCloseRequested` all work, win32 and win64.
   - The captures are byte-identical to CDP's.
3. **Stages 3-7:** the event-driven core; the relay and its event model; the JS runner and its command set
   (first scripts: docs pictures, each pixel-identical to shoot_docs's); screenshot efficiency (measure
   project switching in one session first); the testing extras.

## Not done in tbide (plan section 11)

- the web panel's second WebView2;
- resizing from the top edge;
- `Window` persistence not exercised;
- Safe Mode, the Run and debug path, and add-ins not exercised;
- the compiler variant not started ahead of time;
- no contract page;
- never run on the user's desktop. The user can try `out\ide\tbide.exe "<project>"`.

## Others

- **launcher-re 21:** the tbLaunch session; CONTRACT.md's editor; does the fast-forwards of main.
- **tblaunch-refactor-design:** the refactor session; finished with contract 8.
- **Shared notes:** `%USERPROFILE%\AppData\Roaming\Claude\side-session-notes\local_b78034dc-9e31-4e6b-aa9d-904748eab4f3\`.
  - `webview-ide-handover.md`: for the sibling sessions.
  - `webview-ide-A/B/C-*.md`: the study's cited research notes.
