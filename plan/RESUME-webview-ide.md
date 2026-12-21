# Resume: webview-ide (tblaunch hosts the IDE page)

What a session needs to run or change `tblaunch ide`'s checks and pictures. **Only what looks forward belongs here: git has the history.** The work is built and
installed (contracts 9 to 49); the current state, the owner's waiting items and the jobs are in [RESUME.md](../RESUME.md), the design and its evidence in
[PLAN-webview-ide.md](PLAN-webview-ide.md) (its section numbers are cited: never renumber), the contract in `src/launcher/CONTRACT.md` 2.8 (`ide`, the relay, `tb`)
and 2.9 (`decode`).

## Read first

- **The repo's standing rules:** RESUME.md. In short: limits are seconds; Sonnet agents for exploratory or mechanical work, with the half-context rule; **never write a
  file with a heredoc** (use Write or Edit; a scratch file plus a splice is fine, `python - <<EOF` scripts that write files included); end processes by pid, never by
  image name; nothing is pushed, the owner pushes; commits get a one-line message and no `Co-Authored-By` trailer; commit by path, never `-a`.
- **Ownership.** RESUME.md, CONTRACT.md and `src/launcher/` outside `Sources/Ide/`, `Sources/Tcp.twin`, `Sources/WireDecode.twin` and `Packages/WebView2Package/` belong
  to the tbLaunch session ("launcher-re 21"): ask it, or the owner, before changing them. **It is told before any change to `Session.twin`, `CompileDone.twin` or
  `BuildLogRule.twin`** (calls are fine). The ide usage text is `Resources/HELP/usage.md`'s ide section (`ide --help` prints only it), not `Launcher.twin`.
- **The IDE state rule:** `tblaunch ide` runs only on a private desktop when a tool or test starts it, and always with `--no-save` or `--settings <app>` (enforced for
  tools). **Never run it from a shell on the owner's desktop.** The owner can try it from a console: `tblaunch ide "<project>"`.

## The owner's decisions in force

- Option A, then the rest of the long-term plan. The verb is `tblaunch ide [<project>]`; `--ide` stays the install's `twinBASIC.exe`. **The script runner lives inside
  tblaunch** (Node is a stand-in for the oracle only). The WebView2 package is **vendored** and modified; stripped packs keep licence files. Test scripts are JavaScript in a
  hidden second WebView2 with a `tb` object built as messages, no host object (plan 21).
- **Conveniences in `tb`: add, remove nothing; layered namespaces (`tb.page`, `tb.ide`), no top-level aliases**; rarer helpers wait until a script uses them (plan 26).
- **Checks run in parallel**, never "alone on the machine": walltime counts. A project that crashes the compiler is simulated (plan 23).
- **There never was a "second project wedge"** (plan 23): switch projects the page's way; do not retest a bare `root.loadProject`.
- `tb.window` maximizes the real window, not only the page's buttons (the page hears of it as from a user).
- A compiler started ahead of time is wanted, later, not now (plan 24); for `serve` it is not built either (RESUME.md, NOTES.md "A compiler started ahead, for `serve`").
- The capture loop (plan 24) went to the docs repo's shoot_docs (tbdocs-10); shoot_docs now runs on tblaunch itself (RESUME.md, "shoot_docs on tblaunch").

## Open

1. **Stage 7, the testing extras** (plan 12.3): assertions on the wire, fault injection, record and replay. Not built. **Injecting a request into the page's connection** (plan
   15) is built when one of them, or a script command, names a consumer; each injectable request needs its table of pushes first. The DAP `seq` is measured (plan 20); root
   and fs ids were not looked at.
2. Not exercised by a check: the relay's orphan paths (a compiler alive with no connection, a reopened connection) and `modelStopped`; a compiler crash while relayed beyond plan
   20's scenarios.
3. fs pushes (FileCreated, ItemDeleted) do not update the relay's kept tree (a file added in the page is not waited for until the page downloads the tree again).
4. **SVG shots:** shoot_docs's `--svg` is not ported (`s5/shoot-lib.js` takes PNG only); `--json` for a script run is not built.
5. A deterministic picture of About and IDE Options would need the compositor's settling, not the page's (plan 27); the status bar's 24 or 25 px is forced for community only
   (plan 28).
6. **Not done in `tblaunch ide`:** the web panel's second WebView2 (RESUME.md has the current state of the panel); resizing a frameless window from its top edge; `Window`
   persistence outside `--size`; add-ins.
7. **For the owner:** the released exes contain the WebView2 package (MIT); a release may want its licence notice beside the exes. Whether Wayne's blessing of the releases covers
   a host of the IDE page (plan 6, 8).
8. **A check of `hostAppObject.<name>` against the install's `main.js` with every BETA** (plan 6): a new beta can add members, and no member may throw.

## How to build and run

- **Build:** `node build.mjs [launcher] [--out <dir>]` with the installed tblaunch (RESUME.md has the rule: `build.mjs` compiles with the newest install on the Desktop).
  **Always use `--out`; never build into `out/launcher/`** (installing is the owner's word, `jobs/install.job.json`). Versions are `<contract>.<n>`; every install needs
  committed sources, a moved version in `Harness.twin` and `Settings`, and a CHANGELOG heading naming it (CONTRACT section 9).
- **The check set** is the Drover job `jobs/webview-ide.job.json`, whose steps are `experiments/webview-ide/wv-job.mjs`'s (RESUME.md's job table: sets `win32`, `s4b`, `control`,
  `pictures`). `LR_WV_OUT=<folder> TB_BETA=<n> node experiments/webview-ide/wv-job.mjs <step> ...` runs one step; `prepare` empties `LR_WV_OUT`; a picture that never settled leaves
  its last captures in `<LR_WV_OUT>-kept/<date-time>-<name>/`. `known-diffs.json` lists the differences between two hosts' pictures that its `same` step lets pass, each with its
  reason. `bash experiments/webview-ide/s5/checks.sh <build folder> <log folder>` stays for a run by hand (smoke, self-test, ide-refusals on both exes, harness-defaults,
  compile-check, json-same, 3-run-check, s4b-suite, then every runner script on both exes and each against the shipped IDE). **Probe 4** (`run-probe4.mjs`) only when `Tcp.twin` changes.
  **Never run two check sets at once** (plan 23).
- **Run a script:** `node experiments/webview-ide/run-tbide.mjs <run> --secs <limit> --tblaunch <exe> -- --size 1280x880 --script <abs .js> --out <abs dir> [--read <abs dir>]
  [<abs project>]` (forward slashes in the paths: a `\\$var` in bash loses its backslash; pass paths to node as separate arguments, since Git-bash rewrites path-like
  arguments and environment values). The `script:` lines are in its output and `out/<run>/tbide.log`. Without a script: `--secs N`, `--window-shot <s>`, `--close-at <s>`,
  `--real-dialogs`, `--eval <s> <js>`, `-- <ide args>`.
- **The oracle:** `node experiments/webview-ide/s5/node-tb.mjs <script.js> --out <dir> [--read <dir>] [--project <file>]` runs the same script against the shipped IDE.
  `node experiments/webview-ide/s5/png-diff.mjs <a> <b> [--mark <dir>]` compares two folders of PNGs.
- **Edit the bootstrap:** edit `s5/runner-bootstrap.js` or `s5/tb-std.js`, then `python -I experiments/webview-ide/s5/splice-bootstrap.py <runner-bootstrap.js> src/launcher/Sources/Ide/Runner.twin`.
- **A docs project for a script:** `node experiments/webview-ide/s5/stage-sample.mjs <work> [--setup sample|code|sample<n>|helpdemo|settings-<variant>|code-chapter|debugging|projects|
  projects-refs|codelens]` prints `<work>\project.twinproj` (stage one per run: the IDE may write beside it).
- **Switching projects in a script** (`s6/switch.js`): stage each project, pass the first on the command line and the others' folders with `--read` (library folders too: a script
  reads only under its folder, `--out` and `--read`); `tb.answerDialog(<path with backslashes>)`, a real click on File > Open Project, `tb.waitFor('settled', {since})`. Or
  `s6/switch-lib.js` (`closeProject`, `openProject(folder)`, `leaveSafeMode(arch)`), as `setups.js` and `crash.js` do.
- **A crashing compiler, simulated:** remove `out/<run>`, start `node experiments/webview-ide/s6/crash-inject.mjs <run>` in the background, then the run; the script logs
  `inject: crash on` before Open Project and `inject: crash off` after.
- **Page scripts for `--eval`** (`experiments/webview-ide/`): `edit-round.js`, `edit-burst.js`, `console-after.js`, `open-file.js`, `safe-mode.js`, `dap-seq.js`. **Scenario projects**
  (pack with `tblaunch pack <folder> <file>`; pack does not overwrite): `diag-proj`, `run-proj`, `crash-proj`, `exit-proj`, `repro-r1/proj-form/src`.
- **The event model's checks:** `events-check.mjs`, `s4b-suite.sh` (plan 20, 24); the timing race finder `s10/burst-stress.sh` (plan 25).

## Lessons (keep)

- **`WebView.Create` fires before `Form_Load`.** Parse options in whichever comes first (`HostOpts.Parse` is idempotent).
- **tB globals:** module-level public names are global, and two that are the same clash (TB5134), reported anywhere. Prefix every public name of a module (`Tcp*`, `Relay*`,
  `Rev*`, `Run*`). Avoid private names that equal another module's public one (`Finish`, `Resolve`, `Send`, `Member` and `Refuse` exist), parameters named after a module
  (`Json`), and keywords.
- **`Dim x As T = expr` inside a loop:** not trusted to re-run on each pass; declare at the top and assign in the loop.
- **`Launcher.Main` must not `ExitProcess` for `ide`.** It returns, and the runtime's loop runs the form.
- **The log keeps out the licence key and `PUBLISHER`; the wire log keeps out both keys.**
- **On a private desktop, a modal dialog in a host call blocks that call.** Tests pass `--answer-dialogs`; a script answers a native dialog it needs with `tb.answerDialog`
  (Open Project), and the page's own modals (the "Save now?" question) with `closeModal`.
- **A program run with F5 runs in the compiler process:** its console is the compiler's (`s6/console-probe`; the shipped IDE gives a hidden one, `tblaunch ide` does through
  `Proc.StartChild`'s `HiddenConsole`; stderr stays NUL where the IDE's is a pipe).
- **A project that crashes the compiler:** Safe Mode after 3 crashes outlives Close Project; set the target back before the next project (plan 23). The `tbide.log` lines are
  `<t>   compiler <stub> pid <n> port` (three spaces); a small project compiles in about 10 ms.
- **Never open a connection of the relay's own** to a compiler (plan 17).
- **The page:** its Monaco models are `inmemory://`; a DOM `.click()` does nothing on IDE controls, CDP input does; `executeIdeCommand(<id>)` runs any command; the console is
  `debugConsoleContent.dataNodes`; a CDP client must not enable the Debugger domain (about 90 `debugger;` statements).
- **A host message posted before the page has loaded is lost** (`WINDOW-MAXIMIZED` from `tb.window` at 0.38 s). **A WebView2 on a form that is never shown** reports `visible` and
  its timers run at full speed.
- **Wait for settled, not done.** In Safe Mode no compile is ever done.
- **A still page's in-process captures are byte-stable from the first** (plan 24): wait on the DOM before the capture, never rest after it. The one exception is a shadow pixel of
  two submenus, below the DOM. About and IDE Options wobble by 1-3 levels while still, and a dialog at a fractional position holds a 1-pixel sliver of the page behind it
  (plan 27); neither is the host's, and `checks.sh` counts the first.
- **A dialog quiet for 500 ms is not filled in under load** (plan 27): wait for its content (`settingsShot`'s `ready`), and read the IDE's `main.js` for what it writes while it
  waits ("..." in `.referencesListColSymbolInner`).
- **The relay's rules time a message by its batch's arrival** (`Relay.RelayEventTicks`), never by when the event model reads it (plan 25).
- **Known races, not regressions:** json-same's `buildPush` in "run probe no-wrap json" (and once `stoppedExecution` 1 against 2 in "run probe json"); compile-check's reference
  exiting 4 now and then; 3-run-check's `FileSystemTools.md#17` "Permission denied" or "Folder already exists" when another tblaunch run shares the machine. Rerun once before
  calling a difference real.
- **Shell pitfalls:** don't `cd` in Bash commands (the cwd persists); Git-bash `sed -i` drops a file's CRs and loses backslashes in JS regexes; a checkout makes the `.sh` scripts
  CRLF, which bash cannot run (make them LF again, never commit that change); many repo files are CRLF; a Windows path into a bash variable with forward slashes needs
  `sed 's#\\#/#g'`. **Never edit a script while a run of it is going** (bash reads a script by offset), and never run two copies of a check that use one fixed folder
  (ide-refusals) or one `%TEMP%` prefix (phase2's `lr-p2`: give each its `LR_PREFIX`). Stopping a background Git-bash script (TaskStop) leaves its children running: end them
  by pid, top-down.

## Others

- **launcher-re 21** (`local_b78034dc-9e31-4e6b-aa9d-904748eab4f3`): the tbLaunch session; it edits CONTRACT.md, reviews, installs tblaunch and moves main.
- **tblaunch-refactor-design** (`local_fec3eca4-b3a6-40bb-88e1-d1b43aad73e3`): the refactor session.
- **The docs repo** (read only from here): `D:\OCP\wc\twinBASIC-documentation`, `scripts/shoot_docs.mjs` and `scripts/lib/`.
- **Shared notes:** `%USERPROFILE%\AppData\Roaming\Claude\side-session-notes\local_b78034dc-9e31-4e6b-aa9d-904748eab4f3\` (`webview-ide-runner-contract-draft.md`,
  `webview-ide-shoot-survey.md`, `webview-ide-setups-survey.md`, `webview-ide-tb-api-draft.md`, `refactor-session.md`, the study's `webview-ide-A/B/C-*.md`).
