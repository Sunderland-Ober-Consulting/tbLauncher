# Native parity step 6: the docs tools' fields against tblaunch's `--json` (2026-10-20, contract 17)

Outcome of step 6 under the user's decisions 2 (no `--shape`) and 8 (tblaunch's exit-5 message stays): **tblaunch
needs no new field.** Every field a docs-side caller reads has an equivalent in tblaunch's native JSON (CONTRACT 3.2 to
3.5), so step 6 is closed with no change to tblaunch. This file is the map a tblaunch backend in the docs repo builds its
objects from. Read-only survey of `scripts/lib/tb-build.mjs` (`compileProject`), `scripts/tbbuild.mjs`,
`scripts/tbrun.mjs` and their callers, against CONTRACT 3.2 and `Session.ResultJson`; line numbers are the docs repo's
on 2026-10-20.

## Fields a caller reads

| docs field | read by | tblaunch | note |
|---|---|---|---|
| `code` | check_examples.mjs:786,821,825-834; sweep_attributes.mjs:429-442; probe_build_twice.mjs:527 | `runs[i].exit` | |
| `message` | check_examples.mjs:791,793,834; sweep_attributes.mjs:431; probe_build_twice.mjs:528 | `message` | `null` when none, where the docs give `""`; exit 5's text is tblaunch's (decision 8) |
| `rows` | check_examples.mjs:839,842; sweep_attributes.mjs:443; probe_build_twice.mjs:528 | `rows` | |
| `counts` | tbbuild.mjs:421 | `counts` | |
| `crashFiles` | check_examples.mjs:825; sweep_attributes.mjs:436 | `crashFiles` | since 17; from the trace-mode dump, not `ParsingFileStart` |
| `built` | probe_build_twice.mjs:527-532; bug_repro.mjs:1156 | `built` | |
| `buildLog` | check_examples.mjs:790; probe_build_twice.mjs:528; bug_repro.mjs:1155 | `buildLog` | contents differ slightly: for a run tblaunch stops at the Executing line, the docs keep the whole capture on a run's exit 5 |
| `run.captured` | check_examples.mjs:731,746,786 | `run.output` | |
| `run.erased` | check_examples.mjs:790 | `run.erased` | |
| `run.timedOut` | check_examples.mjs:735 | `run.timedOut` | |
| tbbuild `errors`, `warnings`, `hints`, `infos` | bug_repro.mjs:1153 | `counts[0..3]` | |
| tbbuild `diagnostics` | bug_repro.mjs:1152,1286 | `rows` | |
| tbrun `--tests` `cases[{name,pass,detail,timedOut?}]` | package_tests.mjs:346,353-354 | `run.tests[...]` (CONTRACT 3.4) | `detail` "not run: the project has compile errors" is the same string (Session.twin) |
| tbrun `--tests` `diagnostics` | package_tests.mjs:347 | `rows` | |

## Fields no caller reads

`run.last`, `run.ended`, `run.limitMs`, `arch` (the caller knows its `--arch`), tbbuild `project` (tblaunch gives the
full path), `llvmCache` (tblaunch `cacheServer`), tbrun `exe` (`built`), `lines` (`run.output` or `run.raw`), `returned`
(`run.returned`), `licence` (`licenceResult`, a number), `exeRun` (`exe`, which adds `started`; `dialogs` as
`[{title,text}]`). Nothing to add for any of them.

## IDE-only (plan, "What stays out")

`openedIn`, `dialogs` (tblaunch: always `[]`), `idePid`, `kept`, `how`, `opened`, `retried`, tbrun `reaped`.

## Exit codes that differ, all documented as intended

1. `compile` and `build` give tbbuild's 0 to 5 (CONTRACT 2.1).
2. `run` follows tbrun: a non-LLVM build failure or a compile that never settles is 2, where `compileProject` gives 5
   and 3 (CONTRACT 2.3).
3. `run` exit 3 (no output) becomes 0 once `--exe` has run, and `--exe` with no output runs the exe where tbrun stops
   at 3 (CONTRACT 2.3).
4. Exit 5's message is tblaunch's (decision 8).
5. Damaged files (2, 6) and the licence restriction (5) are the same in both.

## Not a field, for the backend's author

check_examples ends a run's wait on its own `done` predicate (check_examples.mjs:712-716); tblaunch ends a run on its
sentinel or the quiet period (CONTRACT 2.3). Whether a backend needs a way to pass a custom end condition was not
looked at.
