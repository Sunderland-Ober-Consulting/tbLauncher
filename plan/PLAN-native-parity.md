# Plan: tblaunch gains natively what tbbuild and tbrun do without an IDE

Status: plan only. Nothing here was built, run or tested; the machine and `out/launcher/` were not touched.
Inputs read: `plan/parity-docs-tools.md`; `src/launcher/Sources/{Launcher,CompileCmd,BuildCmd,RunCmd,Session}.twin`;
`src/launcher/NOTES.md` (corpus sections); `PROTOCOL-verified.md`, `PROTOCOL-client.md`; the docs repo's
`scripts/{tbbuild,tbrun}.mjs`, `scripts/lib/{tb-build,tb-ide,tb-ide-console,tb-tests,tb-run}.mjs`, `WIP.Harness.md`
(test cases section, crash section); the BETA 1010 IDE page script (`ide/main.js` of the install on the Desktop),
read with `spike/tools/peek-mainjs.mjs` (a file reader, no IDE started).

Goal (the user's decision): the docs tools can later use tblaunch as an engine with **no mapping layer**. Each
feature is added to tblaunch under the name tbbuild/tbrun already use, with the same meaning, exit code and wording.
Where the docs tools and tblaunch disagree about what is right, section "Open questions" asks.

## The user's decisions (2026-10-17)

These override the sections below where they disagree.

1. **No `--settle-quiet`.** A compile whose sources never publish stays exit 3 ("never settled"), as now: reading a
   silent, hung compiler as clean is a false clean. tbbuild's 5-second stand-still rule does exactly that on
   `interface-extends-itself`, so the defect is in tbbuild, and the reproducer's `{mode: build, exit: 5, "did not
   start"}` records it: both are docs-side, for the owner. Step 2 shrinks to the exit-code alignment of an unsettled
   `run` (2.3) and its tests; 2.1, 2.2 and 2.4 are dropped.
2. **No `--shape`.** tblaunch's native JSON is the contract, unchanged; the docs tools get a tblaunch backend that
   builds their own result objects and output from it. Step 6 shrinks to exit codes and JSON fields tblaunch lacks
   (e.g. `crashFiles`, a `built` path, the run's `timedOut`), named as tbbuild/tbrun name them where they mean the
   same; no byte-for-byte text of the docs tools.

3. **Timeouts: never longer**; the values and overrides are now the shared ones in the docs repo's
   `test/harness.md` (compile 30 s, build 15 s, ...), which tblaunch's built-in defaults equal (the user,
   2026-10-17), and the options are as in `src/launcher/CONTRACT.md` section 7.2.
7. **`--project-id`: go ahead, opt-in.**
6. **`--tests` takes a project folder and a packed `.twinproj`** (the user, 2026-10-19): the cases are found in the
   sources unpacked in process (impexp's reader, contract 8). tbrun takes only a folder, so the `.twinproj` form is
   an extra; with a folder, everything is as tbrun's. This replaces step 4's "refused in v1".

4. **crashFiles: trace mode always** (the user, 2026-10-20, after the r51a probe): every compile, build and run sends
   trace mode 1 in PreInitialize, and `crashFiles` comes from the `>>>` thread of the dump in the first crash's
   NATIVE EXCEPTION output; no second compiler. On BETA 1010 no `ParsingFileStart` text appears, and the one
   compile-phase crash left (`generic-array-type-argument-crash`) is named in 6 of 6 runs, where tbbuild names none
   (`experiments/r51a/REPORT.md`). Trace mode is first timed on the whole compile corpus and 3-run-check against
   plain; `--compiler-trace` (r51a) becomes an off-switch only if trace mode costs anything. This replaces step 5's
   Design below. **Done on tbLaunch `45b55f2`, checked in `experiments/r51b/`**: trace mode costs 25-30 ms (about 5%)
   of launch to diagnostics on the 32 win32 samples, in both pairs of runs, and nothing visible in 3-run-check's wall
   time, so **`--no-compiler-trace` stays**, public. The exit-4 message is the NATIVE EXCEPTION line alone, plus
   `\nlast parsing: <files>` when the dump names any; `crashFiles` is in every run of `--json` (`[]` when none); a
   build-phase crash gets none. A run-time crash in a test case (`connection-point-null-pointer-crash`,
   `udt-array-element-method-call-crash`) prints the same with and without trace.

8. **Exit-5 message: tblaunch's stays** (the user, 2026-10-20: "It's our internal tool."): the lines before
   `[BUILD] failed` joined with ` | `, as CONTRACT documents; no `failureLines`. Step 6's message bullets are dropped;
   the docs side's tblaunch backend takes what it needs from the native JSON.

Question 5 below is not decided; the main session's recommendations: 4 restart-and-replay only on a
crash; 5 tblaunch's TB5074 is right; 6 a folder and a `.twinproj`; 8 keep tblaunch's messages (the reproducers'
patterns match both forms).

## Corrections to plan/parity-docs-tools.md found while reading

1. **The debugger channel does carry timestamps.** `output {output, color, time, isExecutingHeader}`
   (`PROTOCOL-client.md:259`; `PROTOCOL-verified.md:187`: "each `Debug.Print` is an `output` with a `time`
   (21:22:23.270)"). `--raw` is therefore not "no meaning for tblaunch" (parity report section 2 and 5(b)7).
2. **Both tools set both settings keys.** The brief said `compiler.debugOptions` for an IDE run and
   `compiler.buildOptions` for a build. In fact `tbrun --llvm/--compiler-options` and `tbbuild --llvm` set
   `compiler.debugOptions` **and** `compiler.buildOptions` to the same string (`tbrun.mjs:413,426-428`;
   `tbbuild.mjs:289`). tblaunch's `--llvm` already does the same (`Session.twin:1989-1992`).
3. **tbrun's `--timeout` is not the compile wait.** The compile wait is the fixed `COMPILE_TIMEOUT` of 180 s
   (`tbrun.mjs:511,521`; `tb-ide.mjs:1038`). `--timeout` (default 120) is the console wait, the exe's life and each
   test case's life (`tbrun.mjs:558-562,767,699`).
4. **tbrun refuses LLVM more widely than tbbuild.** tbrun refuses on a Community/Personal licence when *any* LLVM is in
   the run: the options, the project's own settings, or a `[CompilerOptions("...+llvm")]` attribute
   (`usesLlvm`, `tbrun.mjs:440-445,541-545`). tbbuild refuses only for `--llvm` (`tb-build.mjs:160-163`). tblaunch
   refuses only for `--llvm` (`Session.twin:2050-2059`).

## Order, with the reasons for changing it

Proposed by the brief: 1 options and timeouts, 2 `--raw`, 3 `crashFiles`, 4 `--tests`, 5 settle rule.
Proposed here:

| # | feature | size | why here |
|---|---|---|---|
| 0 | one shared option table for compile/build/run | S | the three verbs each carry their own copy of the parse loop (`CompileCmd:31-68`, `BuildCmd:47-95`, `RunCmd:58-122`); 12 new options times three copies is where mistakes come from |
| 1 | `--compiler-options`, timeouts, `--build-timeout`, `--project-id` | M | everything else is tested through it; no dependency |
| 2 | compile completion rule (`--settle-quiet`) and the "never settled" exit and wording | M | **before `--tests`**: it changes how `RunStages` leaves the compile phase, and `--tests` adds a phase after that point. Doing 4 first means reworking 4 |
| 3 | `--raw` | S | independent, small; does not touch session phases |
| 4 | `--tests`, `--only`, exit 7 | L | needs 0, 1 (options reach the compile) and 2 (a stable end of the compile phase) |
| 5 | `crashFiles` | L (unknown) | riskiest: needs a compiler restart inside `Compile`, and one open question about when the dump arrives. Last of the language-level work so that it cannot hold the rest up |
| 6 | result shapes, message wording, the rest of the exit-code table | M | needs the field names of 1-5 to exist; done last so nothing is renamed twice |

Items structurally IDE-only stay out (end of this file).

---

## 0. Shared option table (S)

Facts: each of `CmdCompile`, `CmdBuild`, `CmdRun` has its own `Do While` loop and its own validation of the same
options (`--arch`, `--ide`, `--timeout`, `--trace`, `--out`, ...). `RunCmd.CountOption` (`RunCmd:226-239`) is the only
shared helper. `Launcher.TakeOption` (`Launcher:256-280`) refuses an empty value and a value starting with `-` (as the
docs `parseCli` does).

Design: a module `Opts.twin` holding one record `LaunchOptions` and one function `Opts.Parse(args, verb, ByRef o)`
that knows which verb accepts which option and returns 0 or 2 with the message. The three `Cmd*` functions call it and
then call `Session.Set*` as now. No behaviour change in this step.

Test: the existing Phase 2/3 checks must be byte-identical (`phase2/compile-check.mjs`, `phase3/build-check.mjs`,
`phase3/3-run-check.mjs --list` and one real run) plus a command-line table: for every verb, every option, the
accepted and refused spellings (`--opt v`, `--opt=v`, empty, value starting with a dash, repeated). Oracle: the
current exe. Risk: low (mechanical). The one subtle point is the existing text of each refusal (keep verbatim; the
Phase 2 scripts may match it).

---

## 1. `--compiler-options`, timeouts, `--build-timeout`, `--project-id` (M)

### Facts

- tbbuild: `--timeout` default 180 (`tbbuild.mjs:168`), any positive number, fractions allowed
  (`numberOption(..., above: 0)`). tblaunch: default 60 in all three verbs (`CompileCmd:23`, `BuildCmd:34`,
  `RunCmd:39`); whole seconds 1..999999 (`Install.AllDigits`, `CompileCmd:81-91`).
- tbrun: see correction 3. tblaunch `run`: `--timeout` compile wait, `--run-timeout` (default 120) counted from the
  `[BUILD] Executing` line, also the exe's life (`RunCmd:191`) (`Session.SetRun`, `Session.twin:2134`).
- Build wait: `buildTimeout` of `compileProject` goes to `buildProject({timeout})`, default 120 s
  (`tb-build.mjs:107,185`; `tb-ide.mjs:1479`); `probe_build_twice.mjs:515` passes `buildTimeout: timeout`. tblaunch:
  the constant `BUILD_WAIT_MS = 120000` (`Session.twin:56`), used at `RunBuild` (`:2083`).
- Options: `--llvm` in tblaunch sets both keys to `+llvm` in the answer to root push 243 (`SendMassage`,
  `Session.twin:1948-1998`), replacing the project's value; refused before `doBuild` on a licence that is not
  Professional/Ultimate (`LlvmRefusal` `:1927`, `RunBuild` `:2050-2059`). `CacheServer.ScanProject` decides the cache
  server from the project's own settings and `CompilerOptions` attributes (`Session.twin:283`), only when
  `--llvm` was **not** given (`If oBuild And Not oLlvm`).
- Combination in tbrun: `--llvm` and `--compiler-options` are refused together (`tbrun.mjs:273`); `--llvm` is the
  string `+llvm` (`:413`). tbbuild has no `--compiler-options`; it is not in its usage.
- Project id: tbrun and tbbuild's staging pin `project.id` to `laneProjectId(kind, slot)` and `project.buildPath`
  (`tbrun.mjs:425`, `tbbuild.mjs:288`). tblaunch pins only the build path (`--out`) and never `project.id`. The reason
  the docs pin it is the filed defect `bugs/filed/concurrent-builds-shared-temp` (builds of projects with one id
  share a temp folder). `check_examples` runs N lanes of **copies of one template project**, which have one id. The
  corpus run of 4 tblaunch jobs used 4 different projects, so it did not test this.

### Design

1. `--compiler-options <s>` on `compile`, `build` and `run` (tbrun's name and spelling). `--llvm` becomes the
   shorthand for `--compiler-options +llvm`; the two together are refused with exit 2 (`--llvm and
   --compiler-options are exclusive`, tbrun's wording from `refuseTogether`). `Session.SetBuild(…, Llvm As Boolean)`
   becomes `SetBuild(…, CompilerOptions As String)`; `oLlvm` is derived: the string contains `+llvm` as a word,
   case-insensitive (tbrun uses `/\+llvm\b/i`, `tbrun.mjs:441`).
2. Both keys set to the string in `SendMassage` (replace, as today).
3. **Where the settings are applied matters.** Push 243 is the page's "massage settings" hook; whether the compiler
   uses the massaged settings for the *compile* (needed by `--tests`, where the evaluate of a case is compiled with
   `compiler.debugOptions`) or only for the *build* is not established. The page also passes an override-settings
   JSON to `root.loadProjectFromMemory(base64, path, overrideJsonSettings)` (`main.js` near char 160485:
   `g_CurrentInMemoryProjectOverrideJsonSettings`). **First task of this step: a probe, with `--trace`, that finds out
   which of the two mechanisms makes `Debug.Assert`'s condition evaluate 0 times in a `[RunAfterBuild]` run and in
   a test-mode case** (the discriminating probe is already in `WIP.Harness.md`, "Measuring LLVM": with `+llvm` in
   `debugOptions` the condition is evaluated 0 times, without it once). Use whichever works for both; if only the
   request-2 override works for compile, use it for options and keep push 243 for `--out`/`--no-register`.
4. Licence refusal and cache server follow the **verb's** tool:
   `run` refuses when the string, the project's settings or a source attribute names LLVM (tbrun's `usesLlvm`);
   `build` and `compile` refuse only when the *option string given* names LLVM (tbbuild). The scan already exists
   (`CacheServer.ScanProject`); expose its answer as `Session.ProjectUsesLlvm` and use it for `run` only.
5. `--timeout <s>`: default **180** for compile, build and run (tbbuild's), fractional seconds accepted, `> 0`.
   (The Phase 2/3 scripts that rely on 60 pass an explicit value; grep `--timeout` in `phase2/` and `phase3/` before
   changing, 4 of 6 files checked pass one.)
6. `--build-timeout <s>` on `build` and `run`, default 120, same validation. Message wording, from `tb-ide.mjs`
   `buildProject`: nothing logged: `the build did not start in <n> s`; something logged but no verdict: `the build
   started and reported nothing for <n> s` (today: "reported nothing in 120 s", `Launcher.twin:153`). The IDE-only
   tail ("is a dialog open? A template buildPath ...") is left out; the repro `expect.message` is `did not start`.
7. tbrun's `--timeout` meaning (console wait, exe life, per-case life) is tblaunch's **`--run-timeout`**: the docs
   engine passes `--run-timeout <tbrun's --timeout>`. This is a flag rename with the same meaning, not a mapping of
   behaviour; see question 3.
8. `--project-id <guid|auto>` on `build` and `run`: sets `project.id` in the same place as the options. `auto` = a
   fresh random GUID. Off by default (so existing output is unchanged); the docs engine passes it.

### Test

New `phase3/np1-options-check.mjs`, oracle tbrun/tbbuild on the same input:
- `--llvm` vs `--compiler-options +llvm`: byte-identical `--json` apart from time fields.
- the `Debug.Assert` evaluation-count probe through `run`: `+llvm`, `+optimize`, none, against `tbrun
  --compiler-options` (same exit, same output). Needs a Professional/Ultimate licence (as `phase2/json-same.mjs --llvm` does).
- the refusal: `--community --compiler-options +llvm` exit 2 for `run` and `build`; a project whose own settings
  name llvm: `run` exit 2, `build` exit 0 (tbrun/tbbuild do the same; compare).
- `--build-timeout 2` on `bugs/filed/interface-extends-itself` once step 2 exists.
- two concurrent `build` jobs of copies of one project with and without `--project-id auto`: the filed repro
  `concurrent-builds-shared-temp` is the oracle.

Risk: M. The unknown is item 3 (where options take effect). A fallback exists (write them into the packed
`Settings` of a folder, as `--print-sink` already does), but a `.twinproj` file would then need the request-2
override; test both inputs.

---

## 2. Compile completion rule, and "never settled" (M)

### Facts: what each side calls "the compile is done"

- **tbbuild** (`waitForCompile`, `tb-ide.mjs:1078-1158`): the project must be open in the page (`projectFilePath`),
  then it ends at the first of: a crash in the console; Safe Mode; the status leaving `OPERATIONAL` twice; **the wire
  has seen the compile end and the panel's rows and counts agree with it** ("early", after 300 ms); or **the whole
  sample (status, counts, rows) standing still for 5 s while OPERATIONAL** (`:1153-1154`). At the deadline it returns
  whatever it has. `compileOutcome` (`:1173-1245`) then gives 3 only for "never opened" or "rows do not match the
  counts"; an empty sample is a clean compile.
- **tblaunch** (`RunStages` `Session.twin:473-495`, `TrkCheck` `:1597-1608`): done only when **every source file has
  published diagnostics since the latest `compilationStarted`**; otherwise exit 3 at `--timeout`
  (`NeverSettledMessage` `:538`).
- **`interface-extends-itself`** (`NOTES.md:478-486`, trace): `compilationStarted 00000001` at 757 ms, push 250 at
  1750 ms, then **no frame at all on the language socket for 20 to 60 s**; none of the 4 sources publishes. The
  compiler's compile never finishes (the filed report #2434: "Build never starts"). tbbuild's 5-second stand-still reads
  that as clean (compile exit 0); with `--build` its Build button "does not start" and the repro expects
  `{mode: build, exit: 5, message: "did not start"}` (`bugs/filed/interface-extends-itself/repro.json`). tblaunch
  says exit 3 in both modes. `phase3/corpus-build-mode.mjs:119,173` and `phase2/cmp-corpus.mjs:138-143` carry
  EXPLAINED entries for exactly this.
- **`static-ctor-args` win64**: tbbuild exit 0 with no row on 6 of 6 runs over three builds, `openedIn: win32` on
  the win64 request; tblaunch and `spike/headless.mjs` give the TB5074 row on both architectures with the win64
  stub (`NOTES.md:574-578`). Cause on the IDE side not known. The IDE page switches target by restarting the
  compiler (`setBuildTarget`, `tb-ide.mjs:1295-1308`) and reads the panel; the compiler's answer is TB5074 either way.
  This is **not** a completion-rule difference in tblaunch; it is tbbuild reading an empty panel after a restart.
- `tbrun`: any code 3 from `compileOutcome` becomes exit **2** (`tbrun.mjs:514,528`: `outcome.code === 4 ? 4 : 2`);
  exit 3 is reserved for "no output". tbbuild keeps 3. tblaunch `run` gives 3 for an unsettled compile
  (`Launcher.twin:164-166`).

### Design

1. `--settle-quiet <ms>` (compile, build, run). When given, the compile wait ends as soon as **no frame of any kind
   has arrived on the root, language or debugger channel for `<ms>` since the latest `compilationStarted`**, even if
   sources are unpublished. The diagnostics collected so far are the result (a file that never published has no
   rows), exit 0/1 as for any compile. Default **off** in native use; tbbuild's value is 5000 (`tb-ide.mjs:1154`).
   Implementation in `RunStages` (`:473-495`): run the compile wait in slices of `min(quietMs, remaining)`, record
   `lastFrameTicks` in `SMessage`, stop when the slice brought nothing. The existing `SETTLE_MS` loop (`:499-511`)
   stays for the published case.
2. Report it so no silent clean exists: `--json` gets `settledBy: "published" | "quiet"` and, for "quiet",
   `unpublished: [...]`; text mode prints a note `tblaunch: note: compile ended by --settle-quiet; unpublished: ...`.
3. `run`: an unsettled compile exits **2** (tbrun), with the existing message; `compile` and `build` keep 3
   (tbbuild). Update the usage text (`Launcher.twin:164-166`) and `RunCmd` header.
4. After a quiet-settled hung compile, the build behaves as tbbuild's does: `doBuild` is sent, nothing comes back,
   the wait ends with `the build did not start in <n> s` exit 5 (wording from step 1.6).
5. `static-ctor-args` win64: no tblaunch change. One bounded investigation (S, optional, docs side or here):
   `tbbuild --keep --arch win64` on the project, read the DIAGNOSTICS panel and the status bar by hand, and compare
   with `tblaunch compile --trace`. Outcome decides whether the docs repo records an oracle defect. Not a gate.

### Test

- `interface-extends-itself`, both architectures, `compile` and `build`, with `--settle-quiet 5000`:
  tbbuild/tblaunch pair `same` (exit 0, then exit 5 with the `did not start` text). Without the flag: exit 3 as now.
  This retires the two EXPLAINED entries in `corpus-build-mode.mjs` and the 3/5 pairs in `cmp-corpus.mjs`.
- `flake-loop.mjs` (100 runs) with `--settle-quiet 5000`: no run may end by the quiet rule on a project whose sources
  all publish (the rule must never fire early). Measure the longest silent gap during a normal compile (196 ms seen
  between publishes, `NOTES.md:2036`; the LLVM and package-heavy projects were not measured: include Sample 23 and a
  CEF/WebView2 project).
- `run` on an unsettled compile gives 2 (use `--timeout 3` on `interface-extends-itself`).

Risk: M. A quiet rule can turn any lost publish into a silent clean (the flake that `TrkStarted` and the settle loop
fixed, `NOTES.md:1545-1549`); that is why it is opt-in and reported. The docs engine would pass 5000 because that is
what its oracle does today.

**Should this come before `--tests`? Yes** (see the order table).

---

## 3. `--raw` (S)

### Facts: how the page makes the timestamp

All in the BETA 1010 `ide/main.js`:

- `event_output(e)` (around char 173900) passes `e.body.time` to the console writers for every colour and for the
  uncoloured case; it does not compute a time itself.
- `debugOutputPartial(text, class, isHtml, time)` (around char 14266): `r = text.endsWith("\r\n")`; **one** trailing
  `\r\n` is cut. If a *partial line item is open*, the text is **appended** to that item and gets **no stamp**.
  Otherwise a **new item** is added: `<span class='C'><span class='ts'>STAMP</span>TEXT</span>`, where
  `STAMP = time` if the event had one, else `GetJsTimeStamp()`. If the text ended with `\r\n` the item is closed,
  else it stays open for the next event. A `\r\n` inside the text stays inside the one item.
- `GetJsTimeStamp()` (around char 5081): **local time of the page's process, at arrival**, `HH:MM:SS.mmm`, each part
  zero-padded (milliseconds to three digits).
- `debugOutputLine(text, class, isHtml, time)` (around char 13838) is the IDE's own lines (`[IDE] ...`,
  `Executing '...'...`): closes an open partial item, empty text becomes one space, stamp as above.
- `event_clearDebugConsole` = `clearDebugConsole(); debugOutputPartial("")`: it **opens a new empty item with a stamp**
  (the time of the clear), and the next text of the run **appends to that item**. So the first line printed after a
  `Debug.Cls` carries the **Cls's** stamp, not its own arrival time, and `Debug.Cls` with nothing printed after it
  leaves a stamp-only line.
- tbrun reads the item text and, for `--raw`, joins stamp and text with **one space**
  (`tb-ide-console.mjs`, `text()`: `n.substr(0, i+7) + " " + n.substr(i+7)`), splits on `\n`, drops a `\r`, and trims
  blank lines at both ends (`strip`, `tb-run.mjs:26`); a stamp-only line is not blank, so it stays. Interior lines of
  a multi-line event come out as separate lines **without** a stamp.
- `--raw` changes only what is printed (`tbrun.mjs:565-569`): the checks (`BUILD_FAILED`, `lost`) read the unstamped
  lines. The JSON `lines` field is the stamped set too (`shown`).

### Design

- `run --raw`: the build output capture (`Session.BuildOutput`, `:2414`, which splits events on LF into lines) keeps,
  next to each line, the stamp of the item it belongs to. Model the page's item list exactly: an `open partial item`
  flag; a new stamp only when none is open; `clearDebugConsole` opens an empty item stamped at that moment; `time`
  taken from the event body when present (parse in `DebuggerItem`, `:1499-1503`, which reads only `output` today) and
  otherwise `GetLocalTime` formatted `HH:MM:SS.mmm` at arrival. Note that the timestamped capture must keep the same
  lines the unstamped capture has: add the stamp as a prefix at print time, never store it in the line.
- Output: text mode prints `STAMP<space>text` for the first line of an item and the bare line for interior lines;
  JSON keeps `run.output` unstamped (native shape) and adds `run.raw` (the stamped lines) only under `--raw`.
- Refuse `--raw` on `compile` and `build` (usage error, exit 2), as the docs tools refuse it with `--tests`.

### Test

New `phase3/np3-raw-check.mjs`. Oracle: `tbrun --raw` on the same staged tree. Compare after replacing every
`\d\d:\d\d:\d\d\.\d{3}` by `T`, and separately check that each stamp matches the pattern and that a stamp that came
from an event's `time` equals it. Probes to include (one project, many cases): a plain `Debug.Print`; `Debug.Print "a";`
then `Debug.Print "b"` (continuation, one stamp); a string with an embedded `vbCrLf` (one stamp, interior line bare);
an empty `Debug.Print` (blank line); `Debug.Cls` first (the stamp-only item and its absorption of the first line);
`Debug.Cls` mid-run; output before the `Executing` line (build log lines; the `[IDE]` stamps will differ and should be
compared only if tblaunch is to reproduce them: see risk). Plus the whole `3-run-check` sample set with `--raw`,
stripped, equals the same run without `--raw` (the raw column must never change the checked content).

Risk: S/M. (1) The lines before `Executing` (the build log) have page-made stamps (`GetJsTimeStamp` for `[IDE]`
lines tblaunch cannot see, `time`-less compiler lines); only the probe's own output is guaranteed. Decide: stamp
build-log lines from arrival time and exclude them from the equality test. (2) Whether `time` is present on
non-`Debug.Print` events was not observed; the code covers both.

---

## 4. `--tests`, `--only`, exit 7 (L)

**Built as contract 12 (r46a).** Where this section and tbrun differ, tbrun was followed (CONTRACT.md, Version 12): a case's
limit is `compilerRun`'s (`tbrun --timeout` with `--tests` is that limit; there is no 120 s), the last line says `case`
when there is one case, `--tests` still checks the licence of a run that asks for LLVM, and a `.twinproj` is accepted
(decision 6). Risk 1 is settled: `evaluate {isTest:true}` works right after the compile, with no `threads` request or
breakpoint first. `phase3/np4-tests-check.mjs` is the check; `tools/tests-drift-check.mjs` guards the finder.

### Facts

- tbrun: `--tests` builds nothing; it needs the project to compile (compile errors do not stop it, they mark every
  `[TestCase]` "not run: the project has compile errors") (`tbrun.mjs:533-535,687-729`).
- Case finding happens **before any IDE starts**, in pure JS over `Sources/` (`findCases`, `tb-tests.mjs:59-101`),
  and exits 2 on: a `[TestCase]` that is not on a Sub / not in a `[TestFixture]` Module / a Function / has parameters;
  an unknown `--only` name; no case at all (`tbrun.mjs:369-387`, messages verbatim there).
  The scanner uses the shared `MODIFIERS` list (`twin-declarations.mjs`) and the regexes at `tb-tests.mjs:32-40`.
- Compile cases: a line ending `' CASE <Name>: <TBnnnn[, TBnnnn] | error | none>`; judged only from the compile's rows
  (`judgeCompiles`, `tb-tests.mjs:110-124`) with `ROW_RE = {SEV} <file> [line,col]: TBnnnn ...`, the file reduced to
  its path under `Sources/` in lower case. tblaunch's rows have the same text (corpus: identical text and order).
- Unit cases: the request (`runTest`, `tb-tests.mjs:136-164`), one at a time, on the debugger channel:
  `{"type":"request","command":"evaluate","arguments":{"expression":"<Fixture>.<Sub>","isTest":true}}` (the page's
  `debugSocket.request` adds `seq`). No `frameId`, no `context`, no `threadId`. The reply:
  `{"type":"response","request_seq":N,"command":"evaluate","success":bool,"message":"...","body":{"error":"...","lineNumber":N}}`.
  Judging (verbatim): reply never comes in `--timeout` => FAIL `no answer from the compiler after <n> s`, `timedOut`;
  `success:false` => FAIL with `message` on one line (or `the compiler refused to run it`); `body.error` => FAIL
  `<error on one line> (line <lineNumber>)`, the line only when `> 0`; else PASS. A failed assertion, an unhandled
  error and an access violation are **all just `body.error`** (the access violation is
  `(runtime error -2147467259: NATIVE EXCEPTION: ACCESS_VIOLATION)` with line `-1`); the compiler survives and the
  next case runs (`WIP.Harness.md`, "Running a project's test cases" table).
- A timed-out case leaves the compiler's main thread busy; every further request is refused ("main thread is busy"),
  so the remaining cases are reported `not run: <name> did not return` and not sent (`tbrun.mjs:693-703`).
- Output: `PASS <name>` / `FAIL <name>: <detail>` lines, compile cases first, then unit cases in source order; then
  `diagnostics:` and each row indented by two spaces; exit 7 and stderr `tbrun: N of M case(s) failed.`
  (`tbrun.mjs:710-727`). JSON: `{arch, cases:[{name, pass, detail, timedOut?}], diagnostics, licence, idePid, reaped}`
  (`:712-716`).
- tblaunch today: the debugger channel's `resp` items are looked at only for `threads` and `doBuild`
  (`DebuggerItem`, `Session.twin:1485-1489`); `evaluate` is never sent by `Session`. After the compile the session
  goes to `PH_END` and `EndSession` sends Shutdown (`:569-594`). A `NATIVE EXCEPTION` console line during `PH_COMPILE`
  or `PH_BUILD` arms a 2 s crash timer (`:1508-1514`, `:2468-2487`).
- `PROTOCOL-client.md:257` lists a custom debugger request `terminateMainThreadIfBusy`; it could cancel a stalled
  case, which tbrun says cannot be done. Not used by parity (see risk).

### Design

- CLI: `tblaunch run <tree> --tests [--only <names>]` (tbrun's shape). `--tests` is refused with `--exe` (as tbrun,
  `tbrun.mjs:274`), `--only` without `--tests` is `--only needs --tests` (`:275`). `--tests` skips `[RunAfterBuild]`,
  the build, the sentinel and the cache server. Input: a project folder (tbrun takes only a tree). A packed
  `.twinproj` is refused in v1 (exit 2: `--tests needs a project folder`), see question 6.
- New module `Tests.twin`: `FindCases(files)`, `JudgeCompiles(cases, rows)`, `CaseLine(name, r)`, ported from
  `tb-tests.mjs` including `MODIFIERS`. **Drift guard**: the modifier list is data; generate `Modifiers.twin` from
  `scripts/lib/twin-declarations.mjs` by a script (or copy with a test that compares them), because
  `check_twin_parsers.mjs` guards that list in the docs repo.
- Source text: for a folder, read `Sources/**/*.twin` (the folder reader `Pack.twin` already walks for the probe
  wrapper); names relative to `Sources/` with forward slashes (`tbrun.mjs:352-357`); lone CR counts as a line end
  (`tb-tests.mjs:66-68`).
- `Session`: after the compile (`phase = PH_END` at `:521`) and when `oTests`, enter a new phase `PH_TEST` before
  `EndSession`:
  1. refuse a licence problem as the verb requires (options step);
  2. `SendEvaluate(expression)` = JSON text frame on `chId(ccDebugger)` with a new `seq` (the existing `threads` is 0
     and `doBuild` 1, `:1375,2064`; use 2 upward), correlate on `command = "evaluate"` and `request_seq`;
  3. `DebuggerItem` gets a `resp`/`evaluate` branch storing `success`, `message`, `body.error`, `body.lineNumber`;
  4. wait with `WebSocket.Run(--run-timeout)`; on timeout mark `timedOut`, stop sending, skip the polite Shutdown
     (the job end after `EXIT_WAIT_MS` handles it);
  5. in `PH_TEST` a console line containing `NATIVE EXCEPTION` is **not** a compiler crash (the case reports it
     through `body.error`); only a closed connection is (exit 4).
- Exit: 7 when any case failed; 2 for the pre-compile refusals above and for "a [TestCase] it cannot call"; 4 crash;
  1 never (compile errors do not make exit 1 here, tbrun judges the cases instead). Message `tblaunch: N of M case(s)
  failed.` Use tbrun's wording where the docs match on it (`package_tests.mjs` reads `PASS`/`FAIL` and the JSON).
- JSON native: `run.tests = [{name, pass, detail, timedOut?}]` and `diagnostics`; `engine` shape (step 6) gives
  tbrun's `cases`.

### Test

New `phase3/np4-tests-check.mjs`. Oracle: `tbrun --tests --json` on the same staged tree.
- Every project under `test/package-tests/*` (the real consumers: 26 packages), win32 and win64, whole run and
  `--only` of each case; compare exit code, the `PASS`/`FAIL` lines, details and diagnostics. The contributed
  packages' `expect.json` files already list documented failures, so FAIL lines exist to compare.
- `bugs/*` entries with `mode: test` (their `repro.json` list the expected lines).
- A purpose-built fixture (checked into the check, not the docs repo): pass; failed `AreEqual`; `Inconclusive`;
  `Err.Raise 5`; access violation; assertion under `On Error Resume Next`; a case that never returns (`Do: Loop`)
  followed by two more (expect "no answer" then two "not run"); a name that is not there (`success:false`); compile
  cases `TBnnnn`, `error`, `none` that pass and fail; a project with a compile error (all "not run").
- `--tests` with `--exe`, `--only` without `--tests`, `--only` naming nothing, a project with no case: exit 2 and the
  tbrun message verbatim.
- Case-finder drift: run `FindCases` (via a hidden `tblaunch tests-list <folder> --json`) and `findCases` over **every
  tree in the docs repo** (`test/package-tests/**`, `bugs/**/src`) and compare the lists exactly.

Risk: L, three real unknowns. (1) Does `evaluate {isTest}` need anything the page does between compile and the first
request (breakpoint setup, `threads`)? tbrun sends it raw after the compile, so the compiler should not need it, but
tblaunch's debugger channel has not been used this way; probe it first on one fixture. (2) The access-violation case
may emit a console `output` with colour 16580608; step 5 above handles it, the fixture checks it. (3) A busy
compiler at the end: Shutdown (request 9) may hang; the job kill is the fallback, but a clean exit code of the
compiler is then lost (only a note). Using `terminateMainThreadIfBusy` is an optional later improvement and would
change tbrun's "not run" behaviour, so it is not part of parity.

---

## 5. `crashFiles` (L, unknown)

### Facts: where the file names come from

- tbbuild: the console is searched for `ParsingFileStart, <file>` (`CRASH_JS`, `tb-ide.mjs:894-904`, regex
  `/ParsingFileStart, ([^<\s]+)/` over each console entry, files unique in order of first appearance) and for
  `NATIVE EXCEPTION` entries (the count `n`). `awaitCrashName` polls up to 5 s every 250 ms for the names
  (`tb-ide.mjs:1021-1032`). The message is `the compiler crashed <n>x -- this project takes it down\nlast parsing:
  <files>\n(...)` and `crashFiles` is the array (`compileOutcome`, `:1177-1187`). Callers: `check_examples.mjs:710`
  (`crashedIn(r.crashFiles, ...)`), `sweep_attributes.mjs:415-426`, `example-batches.mjs:394,1103` (bisect starting
  point).
- It is **not a message on the wire the page computes**. `ParsingFileStart, ...` is text the **compiler** writes to
  the debug console (the string is in the compiler, not in `main.js`; `main.js` has no occurrence). The compiler
  writes it only when started in **TRACE-MODE**. The page's first request to the compiler carries the trace flag
  as the first field of root request 22 (`PreInitialize`: `"<trace>,<llvmThreads>,<slowMs>,<keepCache>,<licenceKey>"`,
  `main.js` around char 1038173; tblaunch sends `"0,1,10000,1,<key>"`, `Session.twin:1076`).
- The page switches trace on **in reaction to the first exception**: in `event_output`, an output with colour
  `16580608` is written as an alert, `postError(...)` is called, and `if (!g_TraceMode)` it prints
  `[IDE] auto-activated TRACE-MODE in this session ...` and `[IDE] NOTE: compiler performance will be affected ...`
  and sets `g_TraceMode = true` (`main.js` around char 173868). The page then restarts the compiler
  (`restartCompilerSafely`, "restarting from MEMORY [path]", `main.js` around char 160223) which loads the project
  again, with the trace flag in PreInitialize. The **second** crash therefore carries the dump. Timing measured by the
  docs: second crash 1.6 to 1.9 s after the first idle, up to 3.0 s with four IDEs, a third as late as 6.4 s
  (`tb-ide.mjs:1006-1019`; `plan/facts-harness.md:379`).
- tblaunch: ends at the first exception (`NOTES.md:461,504`); no restart exists; an output with `NATIVE EXCEPTION`
  sets `crashText` and a 2 s timer (`Session.twin:1508-1514`).

So tblaunch **can** get the names natively, but only by doing what the page does: a second compiler.

### Design

- `--compiler-trace` (a different name from `--trace <file>`, which logs socket events): send trace flag `1` in
  PreInitialize. Exposed as an option because it is also the knob for a person who wants the dump on the first crash.
- Default behaviour on a crash **in the compile phase** of `compile`, `build` and `run`: when the compile ends in
  exit 4 and the run was not already in trace mode, end the compiler, start a new one with the trace flag (re-run the
  `Compile` stages, reusing the loaded container bytes), and collect every `output` text for
  `ParsingFileStart, <file>` (the same regex, text not HTML), waiting up to 5 s in 250 ms slices for a name. Report
  `crashFiles` and add `\nlast parsing: a, b` to the message (tbbuild's form). `--no-crash-files` skips the second
  compiler (exit 4 in ~2 s, as now). Cost is paid only by a project that crashes: about 2 to 5 s more.
- A crash in the **build** phase gets no names (tbbuild's `buildProject` has none either, `tb-ide.mjs:1534-1536` region).
- `crashFiles` in JSON on every verb (empty array when none).

### Test

New `phase3/np5-crash-check.mjs`. Oracle: tbbuild (exit 4, `crashFiles`) on `crash-placeholder-interface` and
`populatefrom-no-args` (recoverable from docs history, `RECOVERED` in `phase2/cmp-corpus.mjs`; BETA 1010 still crashes
them? not verified: check first), win32 and win64, 5 repeats each (variance 1.6 to 6.4 s); then a `check_examples`
crash-isolation scenario: a generated batch holding one crashing sample; the named file must equal tbbuild's
`crashedIn` result. Also the time of a crashing run with and without `--no-crash-files`. Also: a project that does
not crash must be unaffected (the whole compile corpus; `compile-check`).

Risk: L. (1) **Unknown whether the second compiler's dump is delivered as `output` events before its connections
close.** The IDE reads it from its console after the restart, which suggests yes, but tblaunch closes connections
at the first close. Probe with `--trace` on the crash fixture with `--compiler-trace` before building the restart
loop. (2) `Session.Compile` assumes one compiler; the restart needs `ResetState` to keep notes and timings; the
compiler job and work folder must be recreated. (3) If (1) fails, the fallback is `--compiler-trace` as the only
way (names on the first crash, performance cost unmeasured): measure its compile time on the 32 samples first.

---

## 6. Result shapes, messages and the remaining exit-code differences (M)

**Closed 2026-10-20 with no change to tblaunch.** Under decisions 2 and 8 step 6 is only the fields tblaunch lacks,
and a survey of every docs-side caller found none: each field a caller reads has an equivalent in CONTRACT 3.2-3.5
(`crashFiles` since 17; `built`, `buildLog`, `run.erased`, `run.timedOut` were already there). The map for a docs-side
tblaunch backend, with the exit-code differences (all documented as intended), is
[native-parity-step6-map.md](native-parity-step6-map.md). The Design and Test below are superseded.

### Facts

- The docs callers read two different objects. `compileProject`'s return value (in process: `check_examples`,
  `sweep_attributes`, `probe_build_twice`): `{code, message, rows, counts, dialogs, openedIn, arch, idePid, kept,
  crashFiles, built, buildLog, run?{captured, last, erased, timedOut}}` (`tb-build.mjs:80-95`). The CLIs print from
  it: tbbuild's `jsonReport` (`tbbuild.mjs:360-376`) is a pure function of that object; only exit 5 prints the JSON
  (log on stdout), and exits 2/3/4 print the message on stderr only (`:345-353`).
- tbrun is not built on `compileProject`: its JSON is `{exe, arch, lines, returned, licence, exeRun, idePid, reaped}`
  (`:644`) and for `--tests` `{arch, cases, diagnostics, licence, idePid, reaped}` (`:714`). `reaped` and the
  process snapshot are docs-side and process-level; they stay in the docs tool around the spawned tblaunch.
- tblaunch's `--json` is `{project, runs:[{run, exit, message, rows, counts, ..., run:{output,...}, exe:{...}}]}`
  (`Session.ResultJson`, `:1816-1873`), consumed by every Phase 2/3 script; it must not change.
- Text: tbbuild prints a `target: <arch>` line when `arch != win32` (or the IDE remembered another), the rows, the
  summary line, then `built:` (`tbbuild.mjs:383-391`); tblaunch prints rows, summary, a `compile done: <ms> ms ...`
  timing line, then `built:` (`Session.ResultText`), notes on stderr as `tblaunch: note: ...`.
- Messages the reproducers match (`bugs/**/repro.json` `expect.message`): `codegen`, `ACCESS_VIOLATION`,
  `did not start`, `compilation \(codegen\) error detected in 'Startup\.Main...'` (and `...Copy'`). tbbuild's exit 5
  message is the **first failing log line** (`log.find(failed)`, `tb-ide.mjs` `buildProject`); tblaunch's is the lines
  before `[BUILD] failed` joined with ` | ` (`Launcher.twin:152`). All five patterns appear in both forms, but not as
  the same string. `did not start` is step 1.6's wording.
- Exit-code differences left after steps 1 to 5: damaged files (2 in both since `checkProject`); `--exe` with no
  output: tbrun dies 3 before running the exe, tblaunch runs the exe (`RunCmd:182-199`), documented as intended;
  the licence restriction is exit 5 in both.

### Design

- `--shape <native|engine|tbbuild|tbrun>` (default `native`) on compile, build, run:
  - `engine`: the `compileProject` object, as JSON, exactly: `code` (= exit), `message`, `rows`, `counts`,
    `dialogs: []`, `openedIn` (= arch), `arch`, `idePid: null`, `kept: false`, `crashFiles`, `built`, `buildLog`,
    and for `run` `run:{captured, last, erased, timedOut}` plus `raw` (step 3) and `tests` (step 4, tbrun's `cases`
    names) and `exe` as tbrun's `exeRun`. The in-process callers then need no code beyond spawning and parsing.
  - `tbbuild`: tbbuild's text and JSON, byte for byte (the `target:` line, no timing line, JSON only at exit 5, the
    message on stderr only).
  - `tbrun`: tbrun's text and JSON for `run` (`lines`, `returned`, `exeRun`, `licence` as tbrun's object or `null`)
    and for `--tests`. `idePid`, `reaped` are `null`.
  - A tool that wants the CLIs can use `tbbuild`/`tbrun` and forward the streams; one that wants objects uses
    `engine`. `native` is untouched.
- Make the exit-5 `message` tbbuild's (the first failure line); keep the joined text as `buildLog`-derived detail in
  native JSON (`failureLines`). Verify what `phase3/corpus-build-mode.mjs` compares before changing (EXPLAINED rules
  match `/build did not start/` and `/no finished compile/`).
- Crash message (exit 4, compile phase): tbbuild's form `the compiler crashed <n>x -- this project takes it down` +
  `last parsing:` when known; no `(read the IDE's DEBUG CONSOLE with --keep ...)` tail (IDE-only).
- `project`: in `tbbuild` shape `project` is the argument as typed (`tbbuild.mjs:362`), not the full path.

### Test

`phase3/np6-shape-check.mjs`: for every pair in the compile corpus and build corpus, run tbbuild/tbrun and tblaunch
with the matching `--shape`, and compare stdout, stderr and exit **textually** (not just exit codes), allowing the
documented EXPLAINED differences (compiler restart lines in a crash's log, VBCCR18 line, size units). For `engine`:
a schema test (key set, types) and `cmp` against `compileProject` run in process through a one-line Node script.

Risk: M. The tbrun shape is the largest; the rule is to produce it from the same fields, never a second code path.

---

## What stays out (structurally IDE-only)

| item | why | what the docs engine does |
|---|---|---|
| `--keep` | there is no IDE to keep | refuse `--engine tblaunch --keep` |
| `--show`, `--hide`, `TBBUILD_SHOW` | no window for compile/build; `run --exe` always uses a private desktop | accept and ignore |
| `--port` | no DevTools port | accept and ignore |
| `dialogs` | the IDE page's modal boxes; `run --exe` already records the exe's own boxes | `[]` |
| `openedIn` | the target the IDE remembered | = `--arch` |
| `idePid`, `kept` | no IDE | `null`, `false` |
| registry tidy (`startTidy`/`finishTidy`) | no IDE writes the registry | not needed |
| IDE-page console lines after a crash (`[IDE] auto-activated TRACE-MODE`, `restarting from MEMORY`, `[PACKAGE CHECK]`), the status-bar flap rule ("restarted 2x"), Safe Mode | produced by the page | stay EXPLAINED differences |
| `--reap`, `--reap-images`, `--no-reap` | a process-level before/after diff around the child | docs side, around the spawned tblaunch |
| the BETA floor (tblaunch 1010, tools 1007) | the licence check moved into the compiler in 1010 | the engine refuses < 1010 with tblaunch's own message |

---

## Regression set to run after each install of a new tblaunch

(All need the machine and the install; to be scheduled when the other agent's LLVM loop has ended. The docs oracles
tbbuild/tbrun are slow; the cached oracle files cover the compile/build corpora.)

1. Phase 2: `smoke.mjs`, `container-check.mjs`, `folder-check.mjs`, `handshake-check.mjs`, `kill-check.mjs`,
   `ws-check.mjs`, `compile-check.mjs` (win32 + win64), `flake-loop.mjs` (100 runs, no timeouts), and
   `cmp-corpus.mjs --skip-oracle --cache phase2/cmp-corpus-oracle-1010.json --sample-archs win32,win64 --bug-archs
   win32,win64` (expected after step 2 with `--settle-quiet 5000`: 274 pairs, `interface-extends-itself` pairs `same`,
   `static-ctor-args|win64` still the one explained difference, 0 unexplained).
2. Compile-only timing: the 32-sample pass (median launch-to-diagnostics must stay about 0.5 s; the quiet rule and
   the option table must not add to it).
3. Phase 3 build mode: `build-check.mjs`, `corpus-build-mode.mjs` (expected after steps 1 to 2: the two
   `interface-extends-itself` EXPLAINED entries retire; 238-pair totals unchanged otherwise), `build-regcheck.mjs`
   (registry guard), `4c-cache-race.mjs`, `phase2/json-same.mjs --llvm` (it replaces the retired `2a-llvm-check.mjs`; run `np1-options-check.mjs` for `--compiler-options +llvm`).
4. Phase 3 run: `3-run-check.mjs` and `23a-run-check.mjs` (exit-code handling at `:526,579` assumes `3` for an
   unsettled run: check against step 2.3's change to 2), `5a-exe-check.mjs`, `4a-flood.mjs`, `7a-traceprint.mjs`,
   `7b-ivbprint.mjs`, `r11a-tests.mjs a|b|d` (broker).
5. New checks, one per step: `np1-options-check`, `np3-raw-check`, `np4-tests-check`, `np5-crash-check`,
   `np6-shape-check` (step 2 is covered by items 1 and 3 above plus the `--timeout 3` unsettled-run case).
6. Command-line table (step 0): every verb x option x spelling, no IDE or compiler needed (runs on the usage and
   refusal paths only).
7. Docs repo side (after the engine switch, not part of tblaunch): `scripts/lib/cli-cases.mjs` cases for `--engine`,
   `bug_repro.mjs verify` (all `repro.json` modes: compile, build, run, test), `package-tests.bat --all-packages`
   against `tbrun --tests` on the IDE engine for the same results, and one `examples.bat` run (2,297 samples) on each
   engine.

## Open questions for the user

1. **Compile completion rule.** Opt-in `--settle-quiet <ms>` with the docs engine passing 5000 (parity with the
   oracle, including `interface-extends-itself` build = exit 5 "did not start"), or keep tblaunch's honest exit 3 and
   change the reproducer's expectation (`bugs/filed/interface-extends-itself/repro.json`) and the callers that treat
   "hung" separately? The plan assumes the first; it is reported in the JSON and as a note either way.
2. **`--shape engine|tbbuild|tbrun`** inside tblaunch: is that the "native, no mapping layer" you want, or should the
   docs tools be refactored so that they build their own text/JSON from tblaunch's native JSON? The plan assumes the
   first, with `native` unchanged.
3. **Flag names.** tbrun's `--timeout` has no tblaunch counterpart of the same meaning (tblaunch: `--run-timeout`).
   Is the rename in the docs adapter acceptable, and may tblaunch's `--timeout` default change from 60 to 180
   (tbbuild's) and accept fractions?
4. **crashFiles.** Restart-and-replay as the default on a compile-phase crash (2 to 5 s extra, only on crashes), or a
   trace-mode compiler always (cost unmeasured)? The plan assumes restart-and-replay.
5. **`static-ctor-args` win64.** Accept that the IDE oracle is wrong there (tblaunch gives the compiler's own
   TB5074), and allow one bounded investigation of tbbuild's win64 panel?
6. **`--tests` input.** Folder only in v1 (as tbrun takes only a tree), or also a packed `.twinproj` (needs reading the
   sources out of the container)?
7. **`--project-id`.** Opt-in flag (the plan) or a random id per build by default? A default changes project-id
   dependent output.
8. **Message wording.** The exit-5 `message` becomes the first failing line (tbbuild's) and the exit-4 message
   tbbuild's form. This changes tblaunch's documented text (`Launcher.twin:152`). Agreed?
