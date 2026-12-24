# Native parity step 6: the docs tools' fields against tblaunch's `--json` (2026-10-20, contract 17)

Outcome of step 6 under the user's decisions 2 (no `--shape`) and 8 (tblaunch's exit-5 message stays): **tblaunch needs no new field.**
Every field a docs-side caller reads has an equivalent in tblaunch's native JSON (CONTRACT 3.2 to 3.5). This file is the map a tblaunch
backend in the docs repo builds its objects from. Each reader is named by its script and function, as of the docs repo's commit `760f90d3` (2026-10-20).

## Fields a caller reads

| docs field | read by | tblaunch | note |
|---|---|---|---|
| `code` | check_examples.mjs buildCanary, buildStaged; sweep_attributes.mjs buildOnce; probe_build_twice.mjs buildTwinBasic | `runs[i].exit` | |
| `message` | check_examples.mjs buildCanary, buildStaged; sweep_attributes.mjs buildOnce; probe_build_twice.mjs buildTwinBasic | `message` | `null` when none, where the docs give `""`; exit 5's text is tblaunch's (decision 8) |
| `rows` | check_examples.mjs buildStaged; sweep_attributes.mjs buildOnce; probe_build_twice.mjs buildTwinBasic | `rows` | |
| `counts` | tbbuild.mjs main code | `counts` | |
| `crashFiles` | check_examples.mjs buildStaged; sweep_attributes.mjs buildOnce | `crashFiles` | from the trace-mode dump, not `ParsingFileStart` |
| `built` | probe_build_twice.mjs buildTwinBasic; bug_repro.mjs printBuild | `built` | |
| `buildLog` | check_examples.mjs buildCanary; probe_build_twice.mjs buildTwinBasic; bug_repro.mjs printBuild | `buildLog` | for a run tblaunch stops at the Executing line; the docs keep the whole capture on a run's exit 5 |
| `run.captured` | check_examples.mjs runProblem, recordRun, buildCanary | `run.output` | |
| `run.erased` | check_examples.mjs buildCanary | `run.erased` | |
| `run.timedOut` | check_examples.mjs runProblem | `run.timedOut` | |
| tbbuild `errors`, `warnings`, `hints`, `infos` | bug_repro.mjs printBuild | `counts[0..3]` | |
| tbbuild `diagnostics` | bug_repro.mjs printBuild, mismatches | `rows` | |
| tbrun `--tests` `cases[{name,pass,detail,timedOut?}]` | package_tests.mjs tbrunCases | `run.tests[...]` (CONTRACT 3.4) | `detail` "not run: the project has compile errors" is the same string |
| tbrun `--tests` `diagnostics` | package_tests.mjs tbrunCases | `rows` | |

## Fields no caller reads

`run.last`, `run.ended`, `run.limitMs`, `arch` (the caller knows its `--arch`), tbbuild `project` (tblaunch gives the full path),
`llvmCache` (tblaunch `cacheServer`), tbrun `exe` (`built`), `lines` (`run.output` or `run.raw`), `returned` (`run.returned`), `licence`
(`licenceResult`, a number), `exeRun` (`exe`, which adds `started`; `dialogs` as `[{title,text}]`).

## IDE-only (plan, "What stays out")

`openedIn`, `dialogs` (tblaunch: always `[]`), `idePid`, `kept`, `how`, `opened`, `retried`, tbrun `reaped`.

## Exit codes that differ, all documented as intended

1. `compile` and `build` give tbbuild's 0 to 5 (CONTRACT 2.1).
2. `run` follows tbrun: a non-LLVM build failure or a compile that never settles is 2, where `compileProject` gives 5 and 3 (CONTRACT 2.3).
3. `run` exit 3 (no output) becomes 0 once `--exe` has run, and `--exe` with no output runs the exe where tbrun stops at 3 (CONTRACT 2.3).
4. Exit 5's message is tblaunch's (decision 8).
5. Damaged files (2, 6) and the licence restriction (5) are the same in both.

## Not looked at

check_examples ends a run's wait on its own `done` predicate (check_examples.mjs runWait); tblaunch ends a run on its sentinel or the
quiet period (CONTRACT 2.3). Whether a backend needs a way to pass a custom end condition.
