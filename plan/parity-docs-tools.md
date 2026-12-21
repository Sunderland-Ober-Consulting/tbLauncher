# Parity: the docs repo's tbbuild / tbrun against tblaunch

What still differs, and who in the docs repo calls what, for a docs-side `--engine ide|tblaunch` (IDE stays the default). Every tblaunch
feature the docs tools lacked is built (`--compiler-options`, timeouts, `--build-timeout`, `--project-id`, `--raw`, `--tests`/`--only`/exit
7, `crashFiles`; plan/PLAN-native-parity.md, CONTRACT.md); the owner's decisions there override this file. The usage text and CONTRACT.md are
authoritative for tblaunch. Written against BETA 1010; its figures are from then.

## What differs, and what a backend does about it

| difference | tbbuild / tbrun | tblaunch | the backend |
|---|---|---|---|
| BETA floor | 1007+ (`MIN_BUILD`) | 1010 (exit 2, no process started; the newest-on-Desktop choice skips < 1010) | prints tblaunch's own refusal; no fallback to the IDE engine without the flag |
| call shape | `tbbuild <x.twinproj>` (a file only; a folder is exit 2); `tbrun <source-dir>` (an exported tree) | `compile`/`build`/`run`, a file or a folder | keeps the docs refusals before the engine starts |
| `--keep`, `--show`/`--hide`, `--port`, `dialogs`, `openedIn`, `idePid`, `kept` | IDE | none, structurally | refuse `--keep`; ignore the rest; see PLAN-native-parity.md, "What stays out" |
| `--timeout` | tbbuild 180: the compile wait. tbrun: the console wait / exe life / case life | the compile wait; `--run-timeout` is tbrun's meaning | pass `--run-timeout <tbrun's --timeout>` |
| stdout of `compile`/`build` | `target:` line (not win32), rows, summary, `built:` | rows, summary, a `compile done: <ms> ms ...` line, `built:`; notes on stderr as `tblaunch: note: ...` | drops the timing line and the notes, prints `target:` itself |
| `--json` | `project, arch, openedIn, errors, warnings, hints, infos, idePid, kept, diagnostics, dialogs, built, buildLog`; exit 5 prints JSON, exits 2/3/4 print the message on stderr only | `{project, runs:[{run, exit, message, rows, counts:[e,w,h,i], built, buildLog, run:{...}, exe:{...}}]}` | builds its own objects from the map in native-parity-step6-map.md |
| tbrun `--json` | `{exe, arch, lines, returned, licence, exeRun, idePid, reaped}` | `run.output`, `run.returned`, `built`, `exe`, `licenceResult` (a number) | `reaped` stays docs-side (`snapshotProcesses`/`reapOrphans` around the child); two probe scripts under `test/package-tests/` read `json.exe` and delete `dirname(dirname(exe))`, so the backend gives an `--out` whose parent they may delete |
| staging | a build unpacks, pins `project.buildPath` and `project.id` to a slot, packs again | `--out <dir>` sets `project.buildPath` in memory; `--project-id` opt-in; the file is never written; `--no-register` | passes `--out` and `--project-id auto`; tbrun's staged tree goes with `--no-wrap --sentinel "[tbrun] the probe returned" --expect-sentinel` (the JS `wrapProbe` stays; tblaunch adds no `TbRun` when the tree has one) |
| compiler restarts in a crash's log | `[IDE] auto-activated TRACE-MODE`, `restarting from MEMORY` lines in `buildLog` | no page, no restart; exit 4 at the first exception | EXPLAINED (4 pairs of the build corpus) |
| `[PACKAGE CHECK] VBCCR18 ... is available` log line | present when the package server has a newer VBCCR18 | absent | EXPLAINED (not repeatable, 2 of 8 pair-runs) |
| `--exe` with no output | tbrun dies 3 before running the exe | runs the exe; exit 3 (no output) becomes 0 once the exe ran | documented as intended |
| the capture source | the IDE console DOM (timestamps, HTML) | the debugger channel's `output` events | same lines on 1,074 samples; a `<`, `>` or `&` in a `Debug.Print` is kept raw by tblaunch, and whether the IDE's DOM does the same was never established (the docs pages all match with tblaunch) |
| output cap | none | 16 million characters / 200,000 lines (`--max-output`) | `timedOut` and `truncated` tell exit 5's causes apart |

Exit codes: `compile` and `build` give tbbuild's 0 to 5 (corpus on 1010: 271 same, 3 explained, 0 unexplained for compile; build log 264
same, 10 explained, 0 unexplained). `run` follows tbrun (CONTRACT 2.3). Unexplained-by-design differences: see the list under Known
differences.

## Known differences, with what is known of their cause

- **`interface-extends-itself`**: tblaunch exit 3 at `--timeout`, tbbuild exit 0 (clean). The compiler never publishes anything; tbbuild's
  5 s stand-still rule reads that as clean. The owner's decision is that tblaunch's answer stays and the defect is tbbuild's.
- **`static-ctor-args` win64**: tbbuild exit 0 with no row, tblaunch exit 1 with the single TB5074 row; win32 both exit 1. Cause on
  tbbuild's side unknown (plan/PLAN-native-parity.md, Open, question 5).
- **`generic-body-error` win64**: TB5092 appears in 2 of 4 compiles of the same input (a compiler flake, both engines).
- **Built files**: same name, equal sizes, sha1 differs; Sample 19 win64 and `fastcall-delegate-stdcall` win64 differ by one 512-byte step in
  some runs on both engines (non-repeatable). Builds embed random values and compiler memory (BUGS-TO-REPORT.md in the docs repo).

## Who calls what in the docs repo (the callers a switch affects)

| caller | calls | needs |
|---|---|---|
| `scripts/check_examples.mjs` (examples.bat; 2,297 samples, about 220 s) | `compileProject` in process, up to N lanes, `run:{done(lines), quietMs, timeoutMs}` | compile, rows/counts, `crashFiles`, build, `built`, `buildLog`, `run.captured/erased/timedOut`, `--llvm`, a retry of a run that wrote no marker. `done(lines)` is `--sentinel <RUN_DONE>`, `quietMs` is `--quiet`, `timeoutMs` is `--run-timeout` |
| `scripts/sweep_attributes.mjs` | `compileProject` (no build) per batch, bisect on crash, one retry on exit 2 | rows, exit 3 as `hung`, `crashFiles` |
| `scripts/probe_build_twice.mjs` | `compileProject {build:true, buildTimeout}` twice | `built`, `buildLog`, `--build-timeout` |
| `scripts/package_tests.mjs` (package-tests.bat) | `tbrun --tests --json --only ... --arch` as a subprocess, per package, 32/64-bit | `--tests`, `--only`, `cases`, `diagnostics`, exit 7 |
| `scripts/bug_repro.mjs` (`compile`, `build`, `run`, `verify`) | `tbbuild --json [--build\|--llvm]`, `tbrun [--llvm] [--exe]`, `tbrun --tests`; maps tbbuild exits through `TBBUILD_EXIT`, tbrun's through `TBRUN_EXIT` (2->2, 3->6, 4->5, 5->7, 6->8, 7->1) | everything above; `expect.message` regexes on crash and build-failure text; `images` through `--exe` and `BUGREPRO_IMAGES`; `--keep` has no tblaunch counterpart |
| `test/package-tests/xCalendar/probe/probe.mjs`, `TBMANLIB_Dialog/probe/probe.mjs` | `tbrun <tree> --arch --timeout 35 --json`, read `json.exe`, run the exe on a private desktop | JSON `exe` (= `built`), build only |
| `scripts/tbbroker.mjs install` | `tbbuild <tbbroker.twinproj> --build` | none; an install bootstraps from tbbuild until a tblaunch exists on the machine |
| `scripts/lib/cli-cases.mjs` | recorded command-line cases of both tools | stay valid if `--engine` joins the same parser before any engine start; add cases for `--engine` itself (bad value; `--keep`, `--raw`, `--tests`, `--compiler-options` refusals or notes) |

## The docs-side work, smallest first (not built; the owner's)

1. `--engine ide|tblaunch` in the parser of both tools (default `ide`; `TB_ENGINE` as an alternative); `--tblaunch <exe>` / `TBLAUNCH_EXE`
   locates the executable; `--keep` is refused with exit 2; `--port`, `--show`, `--hide` are accepted and ignored with a note; `cli-cases`
   entries. (small)
2. `scripts/lib/tb-build-tblaunch.mjs`: `compileProject` with the same options and result shape (`code, message, rows, counts, dialogs=[],
   openedIn=arch, idePid=null, kept=false, crashFiles, built, buildLog, run{captured,last,erased,timedOut}`), spawning `tblaunch
   compile|build|run --json` and mapping by the tables above. `check_examples`, `sweep_attributes` and `probe_build_twice` then switch with
   one argument. (medium)
3. The CLI paths: `tbbuild` prints from the mapped result; `tbrun` stages as now (`stageProject` + `wrapProbe`), passes the staged tree
   with `--no-wrap --sentinel ... --expect-sentinel --out`, keeps the reap code around the child. (medium)
4. The differences above stated in the docs tools' usage under `--engine`.
