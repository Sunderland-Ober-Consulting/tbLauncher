# Resume: webview-ide (tblaunch hosts the IDE page)

The hand-over of the webview-ide sessions, last written 2026-10-19 (night, the eighth). The sixth built stage 5's
runner (`tblaunch ide --script`) and took the docs repo's no-project pictures through it; the seventh took the
pictures that need a project (`glyphs`), the menus with a submenu, a `before` and an `after` through it, added
`tb.require`, and began stage 6: one IDE switches projects in about 2 s (File > Close Project, File > Open Project
with `tb.answerDialog`); the eighth shot three setups in one IDE, handled a project that crashes the compiler (Safe
Mode, then Close Project and the target set back), made the check set parallel (7-10 minutes), rebased on contract
12 (main `d86316e`), gave the IDE's compilers the shipped IDE's hidden console (approved by launcher-re 21), and
stopped the relay settling a dead compiler's round; the ninth measured the capture loop (every picture final at its
first capture; one shadow pixel wobbles below the DOM), shortened it (glyphs 165 s to 15 s), and ran s4b-suite alone
after the parallel set: **the whole check set passes, all 552 pictures byte-identical** (`s8-tests2`). The tenth (2026-10-20) ported s4b-suite to the runner's events and made launcher-re 21's stage 5
review fixes (`s9-tests`: all pass, 195 s). The eleventh (2026-10-20, after contract 13 landed) found why s4b-suite's
burst failed now and then and fixed it (plan 25: the settle timed by the batches' arrivals), surveyed the shoot_docs
setups left, built `tb.page`/`tb.ide` (plan 26, the user's design) and rebased the branch on contract 14. The twelfth
(2026-10-20) ran the check set on the rebased build (`s12-tests`, passes) and ported the survey's tier 1 but sample6
(plan 27: code, sample9, project, splash, settings-symbols, settings-fusion, 23 pictures, all in checks.sh; check set
`s13-tests3` passes), and stopped at sample6, which needs shoot_docs's annotation. Start a new session from this
file; the work to take up is Next item 0: the user's word on annotation, then the next setups.

## Read first

1. **The repo's standing rules:** RESUME.md "Start here".
   - Limits are seconds.
   - Use Sonnet agents for exploratory or mechanical work, with the half-context rule, and mind the cost.
   - **Never write files with a heredoc** (use Write or Edit; a scratch file plus a splice is fine). That includes
     `python - <<EOF` scripts that write files: put the script in a scratch file.
   - End processes by pid, never by image name.
   - Nothing is pushed; the user pushes.
   - Commits get a one-line message and no Co-Authored-By trailer.
   - RESUME.md, CONTRACT.md and `src/launcher/` outside `Sources/Ide/`, `Sources/Tcp.twin`, `Sources/WireDecode.twin`
     and `Packages/WebView2Package/` belong to **launcher-re 21** (the tbLaunch session). Ask it, or the user, before
     changing them. **It asked to be told before any change to `Session.twin`, `CompileDone.twin` or
     `BuildLogRule.twin`** (calls are fine). `Launcher.twin`'s usage text is its: the `--script` lines are proposed
     in the draft, not written.
2. **The plan:** [PLAN-webview-ide.md](PLAN-webview-ide.md).
   - Section 0: the answer in brief. Section 12: the long-term goal, the user's decisions, the stages (12.6).
   - Sections 13-20: stages 1-4b. **Section 21:** stage 5's design and probe 5. **Section 22: stage 5 as built**,
     the checks, the no-project pictures and the oracle; its last part, the pictures that need a project, the other
     menus and `tb.require`. **Section 23: stage 6's first step**, one IDE and many projects. **Section 27:** shoot_docs's setups, first batch.
3. **The contract:** `src/launcher/CONTRACT.md` 2.8 (`ide`, the relay), 2.9 (`decode`), Version 11. **The runner's
   contract is a draft** (version N: the next after launcher-re 21's 12, 13 or 14 as it lands beside the refactor
   session's usage-help rewrite): `webview-ide-runner-contract-draft.md` in the shared notes.

## State (2026-10-20, the twelfth session; the items below are older unless dated)

- **(2026-10-20, the thirteenth session)** Annotation skipped (user's word). **Plan 28: projects-start
  (`2b3c83f`), projects-refs (`73a913f`), community (`1b8990a`), codelens (`cef9f16`), fix `3ca5dd9`**, each in
  checks.sh; build `out/s14-build1`, check set `s14-tests3`. Its 3-run-check failure was the collision below, not the
  branch. Community's status bar laid out 24 or 25 px per run (the shipped IDE too): **fixed by the user's word,
  `8bc3d41`**, community.js forces the badges to 25 px and logs their own height. Seven tblaunch and three shipped-IDE
  probe runs (`s5/statusbar-probe.js`) all gave 25, so the 24 px case comes after community's restart.
  - **(2026-10-20) The setups are paused by the user's word.** Ask what comes next. Still waiting: annotation
    (sample6), sample's and settings' plain shots, tier 3.
  - **launcher-re 21 reviewed the src part** (`webview-ide-src-for-15.diff` in the shared notes): LAND, no blockers.
    It writes the CONTRACT bullets and CHANGELOG 16.0 lines itself (Added tb.page/tb.ide, Fixed the settle). It asked
    whether the re-entered EventsAfterSend ever logged: never, in 63 logs, so it stays as is with its log line.
  - **The refactor's Win32 move (refactor `374dfeb..961eb51`) is reviewed: OK.** No name clashes. Trial rebase:
    branch `wv-on15-trial`, worktree `.claude/wv15` (a short path: the scratchpad's is too long for git). One
    conflict, `RelayEvents.StartTimer` (keep `If Ms < 1` and use `SetTimer`). Build `on15-build2`, check set
    `wv15/experiments/webview-ide/on15-tests2`: all pass but community's flake (3-run-check and ck-np-tblaunch64
    rerun alone: pass). **Order:** the refactor lands as 15, this branch rebases onto main (the same conflict), runs
    the check set, and sends the tip to launcher-re 21, which lands it as 16. Remove `.claude/wv15` and
    `wv-on15-trial` then.
  - **Done: rebased on main `f79b759` (contract 15, tblaunch 15.0 installed)**, with the same conflict. The old tip
    is kept as `webview-ide-pre16`. Build `out/s16-build1`, check set `s16-tests1`: all pass. Probe 4 passes 21/21
    on win32 and win64. The pictures differ only by the known causes (wobble, the splash's corner, community's
    status bar), plus two that passed when rerun alone: the settings-symbols oracle, and codelens on tblaunch,
    where `CheckScale` printed `">"`. **Landed as contract 16** (main `9edf45b`, tblaunch 16.0 installed; the branch
    is all on main). CONTRACT 2.8's tb.page/tb.ide bullets were reviewed: `click`'s options are flat
    (`{button, count, ctrl, shift, alt, meta}`, not `modifiers`), and smaller gaps were sent to launcher-re 21.
    Build with 16.0 from here.
  - **Contract 17 is on main (`5ee7476`, tblaunch 17.0 installed):** the compiler starts in TRACE-MODE by default for
    compile/build/run (`--no-compiler-trace`). launcher-re 21 expects no change to `tblaunch ide`'s compiler.
    **Done (2026-10-20, the fourteenth session):** rebased on main `5ee7476` (clean; checks.sh came out CRLF again,
    made LF, not committed), build `out/s17-build1` with 17.0, check set `s17-tests1` (269 s): all pass, nothing
    moved. 619 of 622 picture comparisons byte-identical; the 3 others the known causes (Panel Layouts' shadow
    pixel twice on tblaunch64, the splash's corner once). Reported to launcher-re 21. The setups stay paused: ask
    the user what comes next.

- **Branch `webview-ide`**, worktree `.claude/launcher-re-webview`, **rebased on main `d86316e`** (contract 12,
  2026-10-19 night; clean, no source overlap). Nothing is pushed. Over main: stage 5 (`a620189` .. `6385aaf`,
  `tb.require`), stage 6 (`4c35a8d` `tb.answerDialog`, `7ff2224` setups.js, `8d37e3f` the crash remedy, `4123139` the
  parallel checks), `d88cea7` (console probe), **`60acfde` (the IDE's compilers get a hidden console: `Proc.StartChild`'s
  `HiddenConsole`; reviewed and approved by launcher-re 21, to land with stage 5)**, **`422a601` (relay events: a
  round whose compiler's connections all closed does not settle)**, `be250f2` (checks.sh prefixes, the console probe,
  the injector's trigger, make-slow.mjs), and plan and RESUME commits. The old tip before the rebase was `0663415`.
  `webview-ide-before-rebase` (`e38c701`) is still the user's to delete.
- **The worktree was found on a detached HEAD** (2026-10-20: "checkout: moving from webview-ide to 7679d04", not
  this session's doing, likely a review checking out the commit): four commits went on it, and `webview-ide` was set
  to the rebased tip. Check `git branch --show-current` before committing.
- **After the rebase the `.sh` files are CRLF in the working tree; they were made LF again and must not be committed
  that way** (`git status` shows them modified): commit by path, never `-a`.
- **14.0 is installed** (contract 14, 2026-10-20 night: tblaunch.exe d48af183, tblaunch64.exe 866b61f4; 13.0 before, with
  stage 5), in the main worktree `.claude/launcher-re/out/launcher/`; build with it. Stage 4b is in 12.0.
- **Builds:** `out/s10-build1` (main `f0c1104`, 13.0), **`s10-build3` (+ the settle fix, plan 25: the current
  one; check set `s10-tests3`)**; `s10-build2` was the first try, worse.
- **Stage 4b and its review** (plan 20, its last part): launcher-re 21 reviewed `d369d56`; the fixes are `19a35e1`
  (send before the event model; handlers that stop the model, never the relay; the followed compiler ends when it
  dies; the console line buffer scanned once and capped), `2ae660d` and `0672eec` (a dying compiler is checked by its
  process; kept publishes latest per file; Relay re-asks `RevWants`). launcher-re 21 reviewed `19a35e1`: **"land"**.
  `wv-4b-fix` (`0672eec`) was sent to it with its checks (logs `experiments/webview-ide/fix-tests2/`, all passing):
  **landed on main** (fast-forward to `0672eec`, no install).
  "Two compilers at once?" answered by `experiments/webview-ide/compiler-overlap.mjs`: never, in 225 starts.
- **Stage 5, the runner** (plan 22; `Sources/Ide/` and the vendored package only, no version moved):
  - `tblaunch ide [<project>] --script <file.js> [--out <dir>] [--read <dir>]...`; exit code the script's (`tb.exit`,
    0 on return, 1 on a throw or a syntax error, 3 when `--exit-after` comes first); `--shot` refused with it.
  - `RunnerForm` (never shown, loaded only with `--script`) holds a second WebView2 in the IDE's environment; its
    page is the bootstrap (`Runner.RunBootstrapHtml`, generated: **edit `experiments/webview-ide/s5/runner-bootstrap.js`,
    then `python -I experiments/webview-ide/s5/splice-bootstrap.py <that js> src/launcher/Sources/Ide/Runner.twin`**).
  - `tb`: `cdp`, `evaluate`, `subscribe`, `readFile`, `writeFile`, `log`, `sleep`, `window`, `exit`, `require` (a
    library, loaded as the script is: errors name its file and line), `answerDialog` (the host's next native dialog
    answers the path given instead of showing; stage 6), and over the events `waitFor`, `events`, `seq`, `on`,
    `poll`; `script`, `out`, `readDirs`. The relay's events: `compiler`,
    `compilerEnded` (`why`), `done`, `settled`, `console`, `build`, `ev`, and `cdp`.
  - The vendored package gained `DevToolsProtocolResult` (the CDP method's HRESULT).
- **Results:** `s5/links.js` gives `Links.png` byte-identical to the docs file (6.4 s, both exes); `s5/events.js`
  checks the relay's events on diag-proj in 4.1 s; `s5/no-project.js` takes 18 pictures (Links, the menu bar, seven
  drop-downs, dark and light) and **all 18 are byte-identical to the shipped IDE's** (`s5/node-tb.mjs`, the oracle),
  both exes. Only 5 equal the docs files: the docs files are from BETA 1005, older than both (plan 22).
- **Results with a project** (plan 22, its last part): `s5/stage-sample.mjs --setup sample|code-chapter|debugging`
  stages a docs project as shoot_docs does (tblaunch's `export` and `pack`); `s5/glyphs.js` (the 14 icons, 28
  pictures), `s5/submenus.js` (7 no-project menus with a submenu, 14), `s5/code-menus.js` (Edit and View with the code
  focused, 4: `before`), `s5/debug-menus.js` (Debug paused at a breakpoint, Run running, then `debugReset`, 4: `before`
  and `after`). **All 50 byte-identical to the shipped IDE's** (`node-tb.mjs --project`); every one that differs from
  its docs file differs by 1 to 3 levels. The helpers are shoot_docs's, in `s5/shoot-lib.js`.
- **Checks on `9f00e49`** (build `experiments/webview-ide/out/s5-build8`, logs `experiments/webview-ide/s5-tests2/`,
  `bash experiments/webview-ide/s5/checks.sh <build> <logs>`, then sequential, about 45 minutes; the earlier run on `10f7ae5` is in
  `s5-tests/`): smoke and `--self-test` 20/20 both exes, ide-refusals 18+3 both, harness-defaults, compile-check,
  json-same 24/24, 3-run-check 1137/1137, s4b-suite 0 failures, links both exes, events; equal to the shipped IDE's
  on both exes: no-project 18/18, submenus 14/14, glyphs 28/28, code-menus 4/4, debug-menus 4/4. (The scripts' exit
  codes are the counts that differ from the docs files: 13, 2, 27, 1, 2.)
- **Stage 6, project switching** (plan 23, `5096af5`; build `experiments/webview-ide/out/s6-build1`): `s6/switch.js`
  opens A, Close Project, Open Project B, Open Project A again with B open: each switch about 2 s from the click to
  the next project's settled, every picture byte-identical to a fresh IDE's (28 glyphs before and after, B's 4
  menus). `s6/close-project.js` records Close Project (the page sends the compiler nothing and ends it with
  `taskkill`); `s6/modified-switch.js` shows the "Save now?" question with a changed project, the page's own modal.
  **`s6-build1` has not been through the full check set** (ide-refusals 18+3 and links pass, both exes).
- **Stage 6, several setups in one IDE** (plan 23, `9918519`, `915a3e4`; no source change, build `s6-build1`):
  `s6/setups.js` shoots glyphs (sample), code-menus (code chapter) and debug-menus (debugging) in one IDE, each switch
  settled about 1 s after the click; **all 36 pictures byte-identical to the fresh IDEs' and the shipped IDE's**
  (runs `set1`, `set2`). 193-194 s against 198.6 s for the three cold runs: the capture loop is the cost (150 s).
- **A project that crashes the compiler** (the owner's note; plan 23): the page restarts it twice, then goes to Safe
  Mode (`nocompile`, no `settled` ever), and **keeps Safe Mode across Close Project**. `s6/switch-lib.js`:
  `openProject` waits for settled or Safe Mode; `leaveSafeMode(arch)` closes the dialogs, the project, and sets the
  target back. `setups.js` uses it (a setup in Safe Mode is left out, exit +100). Simulated (the owner's choice):
  `s6/crash-inject.mjs <run>` ends each compiler at `compilationStarted` between the script's `inject: crash on` /
  `off` lines. `s6/crash.js` (`cr3`): Safe Mode 2.7 s after the click, left in 0.4 s, the next setup's 4 pictures
  byte-identical.
- **`s5/checks.sh` runs in parallel** (the owner: no check needs the machine alone, and walltime counts): `J` at once
  (default 8), the longest first, the comparisons after; it now also runs `switch.js`, `setups.js` and `crash.js`
  (with the injector) on both exes. **The whole set on `s6-build1`: 406 s** (logs `experiments/webview-ide/s6-tests`,
  `b6b8a16`): smoke, self-test, ide-refusals both exes, harness-defaults, compile-check, json-same 24/24, 3-run-check
  1137/1137, s4b-suite 0 failures, events, links both; equal to the shipped IDE's: no-project 18/18, glyphs 28/28,
  code-menus 4/4, debug-menus 4/4, submenus **13/14** (`Menu_Window_PanelLayouts`, one picture per exe, 1 pixel by 1
  level at its right edge after the loop's 7 captures: a slow-settling picture, the shipped IDE too needed 4-5
  captures to reach it; a capture-loop matter, Next 1); switch.js, setups.js and crash.js every phase equal to the
  fresh runs and the shipped IDE's. Under load a run takes about as long as alone (glyphs 162 s), crash.js reaches
  Safe Mode in 3-6 s.
- **The capture loop** (plan 24, `d6b9897`; JS only, no build): `s6/settle-lib.js` (a hook, `lib.setCapture`) found
  every picture final at its first capture, alone and under load, with no DOM change while taken (194 shots), but one
  pixel by one level in the Panel Layouts and Keyboard Shortcuts submenus' shadow corner, which wobbles below the
  DOM. shoot-lib's `capture` now takes captures back to back until two agree; only a picture within that wobble of
  its docs file (`nearPng`, `decodePng`) gets the old gap ladder, up to 5.5 s (`docsCapture` is the old loop).
  glyphs 165 s to 15 s, setups 223 s to 37 s, switch 353 s to 33 s. The page-side "quiet" signal is not needed.
- **s4b-suite passes alone** (`s8-s4b`, 22/22): its `s7-tests3` failures were its fixed timers under load, not
  `422a601`. `checks.sh` runs it alone after the parallel set.
- **The check set on `s7-build3`** (logs `experiments/webview-ide/s8-tests2`, 504 s: the parallel part 161 s,
  s4b-suite alone 343 s): everything passes (smoke, self-test, ide-refusals both exes, harness-defaults,
  compile-check, json-same 24/24, 3-run-check 1137/1137, s4b-suite 0 failures, events, links, the console probe), and
  **552 of 552 picture comparisons are byte-identical** (344 against the shipped IDE's, 208 against the fresh IDEs').
  `s7-build3` is the branch's sources (the commits since are JS, plan and logs).

## The user's decisions

- (2026-10-18) Option A, then the rest of the long-term plan. The verb is `tblaunch ide [<project>]`; `--ide` stays the
  install's `twinBASIC.exe`. The script runner lives **inside tblaunch**; Node is only a stand-in. The WebView2 package
  is **vendored** and modified. Test scripts are **JavaScript in a hidden second WebView2**, with a `tb` host object
  (built as messages, no host object: plan 21). Stripped packs keep licence files. tblaunch has a version
  `<contract>.<n>` and a changelog. `tblaunch decode` exists.
- (2026-10-19) **Event-reactive test suites wait for stage 5's runner.** `run-tbide.mjs` and `s4b-suite.sh` stay on
  fixed `--exit-after` timers. Now that the runner exists, porting them is open (ask before).
- (2026-10-19) `tb.window` maximizes the real window (the user asked whether it only swaps the page's buttons: no, it
  is the form's real state, and the page hears of it as from a user; the user was content).
- (2026-10-19) **Checks run in parallel**, never "alone on the machine": walltime counts. A project that crashes the
  compiler is simulated (the owner's choice); its remedy is to close the project and go on with the next.
- (2026-10-19) **There never was a "second project wedge"**: the IDE opens other projects every day. Switch projects
  the page's way (File > Close Project, File > Open Project); do not retest old broken experiments (a bare
  `root.loadProject`). The docs repo's side goes to tbdocs-10 (`local_f4f997dd-7497-4906-98fe-0cc88572c995`).

- (2026-10-20) **s4b-suite is ported to the runner's events** (done, plan 24). A compiler started ahead of time is
  wanted, later. The capture loop goes to shoot_docs (tbdocs-10, with the deferred BETA 1010 retake). launcher-re 21
  reviews stage 5 (the user asked whether another session could: it is the one that asked for it).
- (2026-10-20, later) The burst race first, then **conveniences in `tb`: add, remove nothing; layered namespaces
  (`tb.page`, `tb.ide`), no top-level aliases**; the rarer helpers wait until a script uses them.
- (2026-10-20, the thirteenth session) **Annotation is skipped for now**: sample6 waits. Port the tier-2 setups that
  need neither annotation nor compositing (projects-start, projects-refs, community, codelens, then sample's and
  settings' plain shots), one per commit. (Asked: port shot-annotate as is, or load the docs repo's file, or skip.)

## Next

0. **First on resumption: ask the user about annotation** (plan 27). The first batch is done: `s12-tests` passed on
   `s12-build1`; code (`e02e44f`), sample9 (`200fd95`), project (`d6a6e82`), splash (`d7b8203`), settings-symbols
   (`dbc63e9`, the wait fixed in `da39a71`/`d9f01a3`), settings-fusion (`16504bf`), each `s5/<setup>.js` in checks.sh;
   build **`out/s13-build2`** (the branch's sources), check set **`s13-tests3`: all pass, 586 of 594 pictures
   byte-identical**, the other 8 the raster wobble (1-3 levels, the shipped IDE too: About, IDE Options, the splash
   light, Panel Layouts) or what shows behind a dialog's edge (the splash's corner). **Stopped at sample6**: 2 of its 3
   pictures are shoot_docs's `annotatedPanelShot`s. Porting annotation (lib/shot-annotate.mjs) or compositing is the
   user's decision; without it, tier 2's setups that need neither come next (survey: sample's non-annotated shots,
   community, projects-start, projects-refs, codelens...), one per commit as below.
   - `checks.sh`'s comparisons now say how many differing pictures are within 3 levels (plan 27): read that before
     calling a difference real.
   - Not done: the user name is scrubbed as the folder after `\Users\` (a script cannot read os.userInfo).
   - The instructions the batch followed, for the next batch:
   2. **Port the first shoot_docs setups to the runner, on `tb.page`/`tb.ide`** (Next 4, first batch). Take them in
      the ranked order of `webview-ide-setups-survey.md` in the shared notes: tier 1 first (`code`, `sample9`,
      `splash`, the `project` dialogs, `settings-symbols`, `settings-fusion`, `sample6`), **one setup per commit**.
      For each:
      - Stage its project as shoot_docs does (a `--setup` in `s5/stage-sample.mjs`).
      - Write `s5/<setup>.js`, which takes its pictures dark and light (shoot-lib's `menuShot`/`shootAll` pattern).
      - Run it on both exes (`run-tbide.mjs`) and against the shipped IDE (`s5/node-tb.mjs`). Require byte-identical
        pictures against the shipped IDE's; the docs files are BETA 1005's and may differ by 1-3 levels.
      - Add it to `s5/checks.sh`, its comparisons beside the others'.

      What a setup needs and tb-std lacks (panels, editor text, the console) goes into `tb-std.js`, layered (`tb.page`
      or `tb.ide`, no top-level aliases), then re-splice. **Stop and report at the first setup that needs shoot_docs's
      annotation or compositing**: porting those is a decision for the user. Done for the batch: each setup in
      checks.sh, a full check set passing, a plan section, and RESUME updated.
   - **`tb.page` and `tb.ide` are built** (plan 26; the draft `webview-ide-tb-api-draft.md`, approved by the user):
     `s5/tb-std.js`, spliced into the bootstrap at `// @TB-STD@` and run by node-tb.mjs too; links.js, events.js,
     s6/switch.js on it, shoot-lib and switch-lib wrap it; check set `s11-tests2` passes (build `out/s11-build1`).
     **Edit `tb-std.js`, then re-splice** (`splice-bootstrap.py`, as for the bootstrap). launcher-re 21 reviews the
     settle fix (plan 25) and this, and words CONTRACT 2.8 for them; the setups need not wait for it.
   - **Rebased on main `374dfeb` (contract 14, 2026-10-20 night; clean)**, at launcher-re 21's word: refactor's help
     rewrite, `--json`'s exit/failed, ConsoleStore out of Session, `Clock.twin` (NowTicks, TicksToUs; Proc forwards
     to it). The branch's Relay and RelayEvents now call `Clock` directly. **tblaunch 14.0 is installed**; build with
     it: `out/s12-build1` (check set `s12-tests` passes), then `out/s13-build2` (plan 27's tb-std: `tb.page.text`,
     `tb.ide.dialogs`' x/y; `s13-tests3` passes).
   - **To land:** 3be3c0c (HostOpts header), the settle fix and the Clock calls (Relay.twin, RelayEvents.twin), and
     f0ec8c8's src part (Runner.twin, generated; 16553f9 before the rebase; re-spliced by plan 27's tb-std) are not on main: send launcher-re 21 the src part when it should land
     (it asked: "send me the src part when you want it landed"), with the check set's logs.
   - **The ide usage text is now `Resources/HELP/usage.md`'s ide section** (`ide --help` prints only it); a change to
     it goes there, not into Launcher.twin or IdeCmd.
   - Reviews of this branch use `git show`/`git diff`, not a checkout here.
   - **The settle fix (plan 25) is on the branch, not on main**: `Sources/Ide/Relay.twin` and `RelayEvents.twin`
     only (`CompileDone` unchanged). launcher-re 21 reviews it before it lands, with or before the conveniences.
   - The shoot_docs setups left, ranked: `webview-ide-setups-survey.md` in the shared notes (Next 4).
1. **Later, by the owner's word (2026-10-20):** a compiler started ahead of time (plan 24: about 333 ms a switch,
   0.7 s at the start); wanted, not now. Not exercised by a check yet: the relay's orphan paths and `modelStopped`.
2. **SVG shots:** shoot_docs's `--svg` is not ported (`s5/shoot-lib.js` takes PNG only); with Next 4.
3. **The refactor landed in contract 14** (main `374dfeb`): `Sources/Clock.twin` holds NowTicks and TicksToUs (the
   branch's relay code calls it); its `tests/rules/` (`node tests/rules/run.mjs`, 26 cases) can serve as the rules'
   reference.
   - **Coming from the refactor session (2026-10-20, advance notice, nothing edited yet):** tblaunch's own Win32
     declares move into `src/shared/Sources/Win32.twin` as `Public Declare` under the APIs' real names (160 declares,
     22 files, Ide/ included; struct pointers `ByVal As LongPtr` with VarPtr). Tcp.twin's Winsock declares move too
     (Tcp.twin:274 calls `Win32.connect`). Answered: no conflict; it removes probe 4's SetTimer/KillTimer lines
     (`probe4/Sources/ProbeTimer.twin`) in its commit; it sends the Tcp.twin and Ide/ diffs for review. **When they
     come:** review them against this branch too (its RelayEvents.twin has `RevSetTimer`/`RevKillTimer`, Relay.twin
     and HostOpts.twin differ from main: expect a conflict, rebase this branch onto it), build, run probe 4
     (`run-probe4.mjs`, Tcp.twin changed) and the check set.
4. **More shoot_docs setups on the runner, one at a time** (plan 12.6, stage 6's last part): the survey,
   `webview-ide-shoot-survey.md` in the shared notes, has their code; `s5/stage-sample.mjs` knows `sample`,
   `code-chapter` and `debugging`; the helpers are in `s5/shoot-lib.js`.
5. **Stage 7: the testing extras** (assertions on the wire, fault injection, record and replay).
6. Small: fs pushes (FileCreated, ItemDeleted) do not update the relay's kept tree (from 4b).
7. **The docs repo's side is done by tbdocs-10** (`local_f4f997dd-7497-4906-98fe-0cc88572c995`): the wedge claim
   corrected (docs `7e70b4e9`, then `5fbe7846`: a bare `root.loadProject` does not switch, it does not hang; on
   staging, not pushed; one project per IDE stays the harness's design, for isolation; a study of one IDE per lane in
   tbbuild, tbrun and examples.bat is proposed there). The docs pictures predate BETA 1010 (13 of 18 no-project, 27 of
   28 glyphs, 2 of 14 submenus, Menu_Edit dark, both Menu_Run differ by 1 to 3 levels); known there, a retake of all
   setups at the user's word.

## How to build and run

- **Build:** `node build.mjs launcher --tblaunch ../launcher-re/out/launcher/tblaunch.exe --out
  experiments/webview-ide/out/<dir>` (writes `<dir>/launcher/tblaunch.exe` and `tblaunch64.exe`; 4 s).
  - Always use `--out`. **Never build into `out/launcher/`**: installing is launcher-re 21's, at the user's word.
  - Build with the **installed** tblaunch, in the main worktree `.claude/launcher-re/out/launcher/`.
- **Versions:** `<contract>.<n>`; every install needs committed sources, a moved version in `Harness.twin` and
  `Settings`, and a CHANGELOG heading naming it (CONTRACT section 9).
- **`tblaunch ide` runs only on a private desktop** when a tool or a test starts it, and always with `--no-save` or
  `--settings` (enforced for tools). Never run it from a shell.
- **Run a script:** `node experiments/webview-ide/run-tbide.mjs <run> --secs <limit> --tblaunch <exe> -- --size
  1280x880 --script <abs .js> --out <abs dir> [--read <abs dir>] [<abs project>]` (forward slashes in the paths: a
  `\\$var` in bash loses its backslash). The `script:` lines are in its output and `out/<run>/tbide.log`.
- **The oracle:** `node experiments/webview-ide/s5/node-tb.mjs <script.js> --out <dir> [--read <dir>] [--project
  <file>]` runs the same script against the shipped IDE (`waitFor('settled')` is the docs repo's `waitForCompile`).
  `node experiments/webview-ide/s5/png-diff.mjs <a> <b> [--mark <dir>]`.
- **A docs project for a script:** `node experiments/webview-ide/s5/stage-sample.mjs <work> [--setup
  sample|code|sample<n>|helpdemo|settings-<variant>|code-chapter|debugging]` prints `<work>\project.twinproj` (stage one per run: the IDE may write beside it).
- **Switching projects in a script** (`s6/switch.js`): stage each project with `stage-sample.mjs`, pass the first on
  the command line and the others' folders with `--read`; library folders too (`--read <s5>`: a script reads only
  under its folder, `--out` and `--read`). `tb.answerDialog(<path with backslashes>)`, then a real click on File >
  Open Project, then `tb.waitFor('settled', {since})`. Or `s6/switch-lib.js` (`(await tb.require('switch-lib.js'))(lib)`:
  `closeProject`, `openProject(folder)`, `leaveSafeMode(arch)`), as `setups.js` and `crash.js` do.
- **A crashing compiler, simulated:** remove `out/<run>` first, start `node experiments/webview-ide/s6/crash-inject.mjs
  <run>` in the background, then the run; the script logs `inject: crash on` before Open Project and `inject: crash
  off` after.
- **Run (no script):** `node experiments/webview-ide/run-tbide.mjs <run> [--secs N] [--window-shot <s>] [--close-at
  <s>] [--real-dialogs] [--eval <s> <js>] [--tblaunch <exe>] [-- <ide args>]`.
- **Page scripts for `--eval`** (`experiments/webview-ide/`): `edit-round.js`, `edit-burst.js`, `console-after.js`,
  `open-file.js`, `safe-mode.js`, `dap-seq.js`.
- **Scenario projects** (pack with `tblaunch pack <folder> <file>`; pack does not overwrite): `diag-proj`, `run-proj`,
  `crash-proj`, `exit-proj`, `repro-r1/proj-form/src`; packed ones under `experiments/webview-ide/out/diag/` etc.
- **The event model's checks:** `events-check.mjs`, `s4b-suite.sh` (plan 20).
- **The check set:** `bash experiments/webview-ide/s5/checks.sh <build folder> <log folder>` (smoke, self-test and
  ide-refusals both exes, harness-defaults, compile-check, json-same, 3-run-check, s4b-suite, then the runner's
  scripts on both exes, stage 6's, and each against the shipped IDE; in parallel, `J` at once, about 200 s with s4b-suite inside, `s9-tests`). Probe 4
  (`run-probe4.mjs`) only when `Tcp.twin` changes.

## Lessons (keep)

- **Never run two check sets at once** (two worktrees included): they share `%TEMP%`'s `lr-wv-run-ide` IDE copy and
  `tbbuild-tmp-N`. A collision left a copy without its marker, and 3-run-check refused it ("not an IDE copy this
  module made") until the copy was removed. The oracles failed under the doubled load too. The runs within one set
  in parallel are fine.

- **`WebView.Create` fires before `Form_Load`.** Parse options in whichever comes first (`HostOpts.Parse` is
  idempotent).
- **tB globals:** module-level public names are global, and two that are the same clash (TB5134), reported anywhere.
  Prefix every public name of a module (`Tcp*`, `Relay*`, `Rev*`, `Run*`). Avoid private names that equal another
  module's public one (`Finish`, `Resolve`, `Send`, `Member` and `Refuse` exist), parameters named after a module
  (`Json`), and keywords.
- **`Dim x As T = expr` inside a loop:** not trusted to re-run on each pass; declare at the top and assign in the loop.
- **`Launcher.Main` must not `ExitProcess` for `ide`.** It returns, and the runtime's loop runs the form.
- **The log keeps out the licence key and `PUBLISHER`; the wire log keeps out both keys.**
- **On a private desktop, a modal dialog in a host call blocks that call.** Tests pass `--answer-dialogs`; a
  script answers a native dialog it needs with `tb.answerDialog` (Open Project), and the page's own modals (the
  "Save now?" question) with `closeModal`.
- **Switch projects the page's way:** File > Close Project, File > Open Project (`openProject()`, which calls
  `closeProjectSafely` first). A bare `root.loadProject` with a project open is no switch. A CDP client must not
  enable the Debugger domain: the page has about 90 `debugger;` statements.
- **Never edit a script while a run of it is going** (bash reads a script by offset as it runs); never run two
  copies of a check that use one fixed folder (ide-refusals) or one %TEMP% prefix (phase2's `lr-p2`: give each its
  `LR_PREFIX`) at once.
- **A program run with F5 runs in the compiler process**: its console is the compiler's (`s6/console-probe`; the
  shipped IDE gives a hidden one, tblaunch ide does from `60acfde`; stderr stays NUL where the IDE's is a pipe).
- **A simulated crash must land mid-compile**: a small project is done 17 ms after its fourth connection; the
  crashing project is `s6/make-slow.mjs`'s (8000 procedures), and the injector ends a compiler at its fourth relay
  connection. The relay once reported a dead compiler's round settled (fixed, `422a601`).
- **A project that crashes the compiler:** the page goes to Safe Mode after 3 crashes, and Safe Mode outlives Close
  Project: set the target back (the toolbar list's `change`) before the next project. The relay's crash count is a
  lower bound (the page's taskkill of the dead compiler can reach it first). The tbide.log lines are `<t>   compiler
  <stub> pid <n> port` (three spaces); a small project compiles in about 10 ms.
- **The compiler and extra clients** (plan 17): never open a connection of the relay's own.
- **The page:** its Monaco models are `inmemory://`; a DOM `.click()` does nothing on IDE controls; CDP input does;
  `executeIdeCommand(<id>)` runs any command; the console is `debugConsoleContent.dataNodes`.
- **A host message posted before the page has loaded is lost** (`WINDOW-MAXIMIZED` from `tb.window` at 0.38 s).
- **A WebView2 on a form that is never shown** reports `visible` and its timers run at full speed.
- **Wait for settled, not done.** In Safe Mode no compile is ever done.
- **Shell pitfalls:** don't `cd` in Bash commands (the cwd persists); Git-bash `sed -i` drops a file's CRs (fix with a
  Python CRLF pass, or use Edit); a checkout makes the `.sh` scripts CRLF, which bash cannot run (make them LF
  again, and never commit that change); sed loses backslashes in JS regexes; many repo files are CRLF.
- **Stopping a background Git-bash script (TaskStop) leaves its children running.** End them by pid, top-down.
- **Code from `new Function(...)` reports lines 2 too far** (the constructor's own two lines); a script element with
  the wrapper on the file's first line keeps them (the script and `tb.require` load so).
- **A Windows path into a bash variable with forward slashes:** `sed 's#\\#/#g'` (in checks.sh's `stage`); `tr '\\' /`
  warns, and a `s/\\/\//g` typed inline lost its quoting once and passed an empty project.
- **A still page's in-process captures are byte-stable from the first** (plan 24): wait on the DOM before the
  capture, never rest after it. The one exception is a shadow pixel of two submenus, below the DOM.
- **The raster wobble** (plan 27): About and IDE Options move by 1-3 levels while still, with no change in the page
  (no DOM, shadow DOM, image or canvas change), in the shipped IDE too; and a dialog at a fractional position holds
  a 1-pixel sliver of the page behind it. Neither is the host's; checks.sh counts the first.
- **A dialog quiet for 500 ms is not filled in under load** (plan 27): wait for its content (settingsShot's
  `ready`), and read the IDE's main.js for what it writes while it waits ("..." in `.referencesListColSymbolInner`).
- **Git-bash rewrites path-like arguments and environment values** (`a,D:/x;...` became a mangled Windows path
  list): pass paths to node as separate arguments.
- **The relay's rules time a message by its batch's arrival** (`Relay.RelayEventTicks`), never by when the event
  model reads it: under load the model can be 180 ms behind within one batch (plan 25). `s10/burst-stress.sh` finds
  a timing race the check set meets once in a few runs.
- **Known races, not regressions:** json-same's `buildPush` in "run probe no-wrap json" (and once, `s10-tests`,
  `stoppedExecution` 1 against 2 in "run probe json"); compile-check's reference
  exiting 4 now and then; 3-run-check's `FileSystemTools.md#17` "Permission denied" when another tblaunch run shares
  the machine. Rerun once before calling a difference real.

## Not done in `tblaunch ide` (plan section 11)

- the web panel's second WebView2; resizing from the top edge; `Window` persistence outside `--size`;
- add-ins not exercised; the compiler variant not started ahead of time;
- never run on the user's desktop on purpose. The user can try it from a console: `tblaunch ide "<project>"`.
- **Open for the user:** the released exes contain the WebView2 package (MIT); a release may want its licence notice
  beside the exes.

## Others

- **The previous webview-ide session** ([Study: tblaunch hosting the IDE pane via WebView2](#local_07a537a5-1581-4720-b703-5f5bb27ff7a6),
  `local_07a537a5-1581-4720-b703-5f5bb27ff7a6`): sessions one to eleven of this work, ending 2026-10-20 night with the
  settle fix, `tb.page`/`tb.ide` and the rebase on 14. Its transcript has the reasoning behind plan 25 and 26.
- **launcher-re 21** (`local_b78034dc-9e31-4e6b-aa9d-904748eab4f3`): the tbLaunch session, which started this one.
  It edits CONTRACT.md, reviews, installs tblaunch and moves main.
- **tblaunch-refactor-design** (`local_fec3eca4-b3a6-40bb-88e1-d1b43aad73e3`): the refactor session (R7-R10 on main).
- **Shared notes:** `%USERPROFILE%\AppData\Roaming\Claude\side-session-notes\local_b78034dc-9e31-4e6b-aa9d-904748eab4f3\`
  (`webview-ide-runner-contract-draft.md`, `webview-ide-shoot-survey.md`, `refactor-session.md`, the study's
  `webview-ide-A/B/C-*.md`).
- **The docs repo** (read only from here): `D:\OCP\wc\twinBASIC-documentation`, `scripts/shoot_docs.mjs` and
  `scripts/lib/`.
