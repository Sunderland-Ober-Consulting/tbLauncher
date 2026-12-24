# Plan: tblaunch gains natively what tbbuild and tbrun do without an IDE

Status: **steps 0 to 6 are built or closed** (the contract is `src/launcher/CONTRACT.md`; the history is git's). What is left is the
docs-side backend (the owner's, in the docs repo), the regression set below, and one open question (5). Inputs: `plan/parity-docs-tools.md`
(what still differs between the docs tools and tblaunch, and who calls what) and `plan/native-parity-step6-map.md` (the fields a docs-side
backend builds its objects from).

Goal (the user's decision): the docs tools can use tblaunch as an engine with **no mapping layer**. Each feature is added to tblaunch under
the name tbbuild/tbrun already use, with the same meaning and exit code, unless a decision below says otherwise.

## The user's decisions (2026-10-17 to 2026-10-20)

These cite each other by number (CONTRACT.md and the code cite 2, 4, 6 and 8).

1. **No `--settle-quiet`.** A compile whose sources never publish stays exit 3 ("never settled"): reading a silent, hung compiler as clean
   is a false clean. tbbuild's 5-second stand-still rule does exactly that on `interface-extends-itself`, so the defect is in tbbuild, and
   the reproducer's `{mode: build, exit: 5, "did not start"}` records it: both are docs-side, for the owner. An unsettled `run` exits 2,
   as tbrun's does (CONTRACT 2.3).
2. **No `--shape`.** tblaunch's native JSON is the contract, unchanged; the docs tools get a tblaunch backend that builds their own result
   objects and output from it. No byte-for-byte text of the docs tools.
3. **Timeouts: never longer.** The values and overrides are the shared ones in the docs repo's `test/harness.md` (compile 30 s, build
   15 s, ...), which tblaunch's built-in defaults equal (2026-10-17); the options are as in `src/launcher/CONTRACT.md` section 7.2.
4. **crashFiles: trace mode always** (2026-10-20, after the r51a probe). Every compile, build and run sends trace mode 1 in PreInitialize,
   and `crashFiles` comes from the `>>>` thread of the dump in the first crash's NATIVE EXCEPTION output; no second compiler. On BETA 1010
   no `ParsingFileStart` text appears, and the one compile-phase crash left (`generic-array-type-argument-crash`) is named in 6 of 6 runs,
   where tbbuild names none (`experiments/r51a/REPORT.md`). **Evidence for the default** (`experiments/r51b/`, tbLaunch `45b55f2`): trace
   mode costs 25-30 ms (about 5%) of launch to diagnostics on the 32 win32 samples, in both pairs of runs, and nothing visible in
   3-run-check's wall time, so **`--no-compiler-trace` stays**, public. The exit-4 message is the NATIVE EXCEPTION line alone, plus
   `\nlast parsing: <files>` when the dump names any; `crashFiles` is in every run of `--json` (`[]` when none); a build-phase crash gets
   none. A run-time crash in a test case (`connection-point-null-pointer-crash`, `udt-array-element-method-call-crash`) prints the same
   with and without trace.
5. **Not decided: `static-ctor-args` win64.** See Open.
6. **`--tests` takes a project folder and a packed `.twinproj`** (2026-10-19): the cases are found in the sources unpacked in process
   (impexp's reader, contract 8). tbrun takes only a folder, so the `.twinproj` form is an extra; with a folder, everything is as tbrun's.
7. **`--project-id`: opt-in** (`<guid|auto>`, on `build` and `run`; off by default so existing output is unchanged). The docs pin
   `project.id` to a lane's id because of the filed defect `bugs/filed/concurrent-builds-shared-temp` (builds of projects with one id share
   a temp folder); `check_examples` runs N lanes of copies of one template project, which have one id. The corpus run of 4 tblaunch jobs
   used 4 different projects, so it did not test this.
8. **Exit-5 message: tblaunch's stays** (2026-10-20: "It's our internal tool."): the lines before `[BUILD] failed` joined with ` | `, as
   CONTRACT documents; no `failureLines`. The docs side's tblaunch backend takes what it needs from the native JSON. The reproducers'
   `expect.message` patterns (`codegen`, `ACCESS_VIOLATION`, `did not start`, `compilation \(codegen\) error detected in ...`) match both
   forms.

## Facts the built steps rest on

- **Both tools set both settings keys.** `tbrun --llvm/--compiler-options` and `tbbuild --llvm` set `compiler.debugOptions` **and**
  `compiler.buildOptions` to the same string (`tbrun.mjs`, `compilerOptions` and the settings it stages; `tbbuild.mjs`, the settings it stages); tblaunch does the same. `--llvm` is
  `--compiler-options +llvm`, and the two together are exit 2. LLVM counts as on when the string has `+llvm` as a word, any case.
- **tbrun's `--timeout` is not the compile wait.** The compile wait is the fixed 180 s of tbrun's `COMPILE_TIMEOUT`; `--timeout`
  (default 120) is the console wait, the exe's life and each test case's life. tblaunch's `--run-timeout` has that meaning, so the docs
  engine passes `--run-timeout <tbrun's --timeout>`.
- **LLVM refusal on Community/Personal is wider in tbrun**: it refuses when *any* LLVM is in the run (the options, the project's own
  settings, a `[CompilerOptions("...+llvm")]` attribute: `usesLlvm` in `tbrun.mjs`); tbbuild and tblaunch's `build`/`compile`
  refuse only for the option given. tblaunch's `run` follows tbrun.
- **The debugger channel carries timestamps** (`output {output, color, time, isExecutingHeader}`), so `--raw` has a meaning. The page's
  model (BETA 1010 `ide/main.js`): a new console item gets its stamp from the event's `time`, else the page's local arrival time
  (`HH:MM:SS.mmm`); text arriving while a partial line item is open appends to it with no stamp; one trailing `\r\n` closes an item;
  `clearDebugConsole` opens an empty stamped item that absorbs the next text. tbrun's `--raw` joins stamp and text with one space; interior
  lines of a multi-line event are bare; the checks (`BUILD_FAILED`, `lost`) read the unstamped lines. Stamps on lines before `Executing`
  (the build log) are page-made and not reproduced.
- **A case of `--tests`** is `evaluate {expression: "<Fixture>.<Sub>", isTest: true}` on the debugger channel, no frameId or threadId, and
  works right after the compile with no `threads` request or breakpoint first. A failed assertion, an unhandled error and an access
  violation are all just `body.error`; the compiler survives and the next case runs. A case that never returns leaves the compiler's main
  thread busy ("main thread is busy"), so the rest are `not run: <name> did not return` and not sent. A case's limit is tbrun's
  `compilerRun` limit. `terminateMainThreadIfBusy` (a custom debugger request) could cancel a stalled case, which tbrun says cannot be
  done: not used, since it would change tbrun's "not run" behaviour. `tools/tests-drift-check.mjs` guards the case finder against the
  docs repo's `findCases`.
- **The IDE reaches `crashFiles` by a second crash.** The page switches trace on after the first exception and restarts the compiler; the
  second crash carries the dump (1.6-1.9 s later, up to 3.0 s with four IDEs, a third as late as 6.4 s). Decision 4 is why tblaunch needs
  no restart.
- **The IDE and tblaunch differ on `interface-extends-itself`**: `compilationStarted` then no frame at all on the language socket for 20
  to 60 s, none of the 4 sources publishes (filed report #2434). tbbuild reads that as clean; tblaunch says exit 3 in both modes.
  `phase3/corpus-build-mode.mjs` and `phase2/cmp-corpus.mjs` carry EXPLAINED entries for exactly this.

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

## Regression set to run after each install of a new tblaunch

(All need the machine and the install. The docs oracles tbbuild/tbrun are slow; the cached oracle files cover the compile/build corpora.
No tbbuild or tbrun runs for testing without asking, the user, 2026-10-13.)

1. Phase 2: `smoke.mjs`, `container-check.mjs`, `folder-check.mjs`, `handshake-check.mjs`, `kill-check.mjs`, `ws-check.mjs`,
   `compile-check.mjs` (win32 + win64), `flake-loop.mjs` (100 runs, no timeouts), and `cmp-corpus.mjs --skip-oracle --cache
   phase2/cmp-corpus-oracle-1010.json --sample-archs win32,win64 --bug-archs win32,win64` (expected: `interface-extends-itself` stays
   the EXPLAINED exit 3, `static-ctor-args|win64` the other explained difference, 0 unexplained).
2. Compile-only timing: the 32-sample pass (median launch-to-diagnostics about 0.5 s; the option table and trace mode must not add to it
   beyond the 25-30 ms measured).
3. Phase 3 build mode: `build-check.mjs`, `corpus-build-mode.mjs`, `build-regcheck.mjs` (registry guard), `4c-cache-race.mjs`,
   `phase2/json-same.mjs --llvm`.
4. Phase 3 run: `3-run-check.mjs`, `23a-run-check.mjs` (an unsettled run is exit 2 since contract 10), `5a-exe-check.mjs`, `4a-flood.mjs`,
   `7a-traceprint.mjs`, `7b-ivbprint.mjs`, `r11a-tests.mjs a|b|d` (broker).
5. The parity checks: `np1-options-check`, `np3-raw-check`, `np4-tests-check` (over every project under `test/package-tests/*`, win32 and
   win64, and the `bugs/*` entries with `mode: test`), `np5-crash-check`.
6. Command-line table: `phase2/np0-cli-table.mjs`, every verb x option x spelling, no IDE or compiler needed.
7. Docs repo side (after an engine switch, not part of tblaunch): `scripts/lib/cli-cases.mjs` cases for `--engine`, `bug_repro.mjs verify`
   (all `repro.json` modes), `package-tests.bat --all-packages` against `tbrun --tests` on the IDE engine for the same results, and one
   `examples.bat` run on each engine.

## Open

- **Question 5: `static-ctor-args` win64.** tbbuild gives exit 0 with no row on 6 of 6 runs over three builds, `openedIn: win32` on the
  win64 request; tblaunch and `spike/headless.mjs` give the compiler's own TB5074 row on both architectures. The cause on the IDE side is
  not known (the IDE page switches target by restarting the compiler and reads the panel). Recommendation: accept that the IDE oracle is
  wrong there; one bounded optional investigation (`tbbuild --keep --arch win64`, read the DIAGNOSTICS panel by hand, compare with
  `tblaunch compile --trace`). Not a gate; the owner's call.
- **The docs-side backend** (the owner's, in the docs repo): `--engine ide|tblaunch` in both tools, built from
  [native-parity-step6-map.md](native-parity-step6-map.md). Whether a backend needs a way to pass a custom end condition for a run
  (`check_examples` ends a run on its own `done` predicate; tblaunch on its sentinel or the quiet period) was not looked at.
