# Parity: the docs repo's tbbuild / tbrun against tblaunch

Question: could `tbbuild` and `tbrun` take `--engine ide|tblaunch` (IDE stays the default), with the same
arguments and exit codes? This is a reading-based check (docs repo `scripts/tbbuild.mjs`, `tbrun.mjs`,
`lib/tb-build.mjs`, `lib/tb-ide.mjs`, `lib/tb-tests.mjs`, `lib/tb-probe.mjs`, `lib/cli-cases.mjs`; tblaunch
usage text, `Sources/*.twin`, `NOTES.md`, `RESUME.md`), plus three tiny tblaunch runs (BETA 1010, win32, no
LLVM, scratch project `lr-r23a-p1`, removed afterwards: `compile` text, `run` text, `run --json --exe`).
Status words: **same**, **differs** (how), **missing**.

Short answer: the compile / build / run-with-output paths are a mapping job (all but one of the exit codes
and almost every flag has a counterpart). Four things have no counterpart today: `tbrun --tests`,
`--compiler-options <s>`, the names of the files a crashed compiler was parsing (`crashFiles`), and `--keep`
(structurally impossible). Two behaviours differ in a way a caller can see: the BETA floor (1010 against
1007) and the compile-settle rule.

The usage text of tblaunch is authoritative; the "Design: tblaunch run" section of `NOTES.md` is partly
stale (it says `--exe` is refused and that 6 and 7 are unused; `--exe` is implemented, 7 is not).

## 1. tbbuild

Docs call shape: `tbbuild <x.twinproj> [flags]` (a `.twinproj` only). tblaunch: `compile` (no build),
`build` (`--build`/`--llvm`), project may also be a folder.

### Flags

| tbbuild | tblaunch equivalent | status |
|---|---|---|
| `<project.twinproj>` (file; a folder is refused, exit 2) | `<project>` file or folder | same for a file; tblaunch is wider (the layer keeps the docs refusal of a non-`.twinproj`) |
| `--ide <exe>` / `$TB_IDE` / newest on Desktop | `--ide`, `TB_IDE`, newest on Desktop **>= 1010** | differs: tblaunch refuses any compiler older than BETA 1010 (exit 2, no process started); the docs tools accept 1007+ (`MIN_BUILD`). The newest-on-Desktop choice skips < 1010 |
| `--port <n>` (DevTools port) | none | not applicable (no IDE, no DevTools); the layer accepts and ignores it |
| `--arch win32\|win64` | `--arch` | same (the matching compiler stub runs; no "target the IDE remembered") |
| `--timeout <s>` default 180: the compile wait | `--timeout <s>` default 60: the compile wait | same meaning, different default; the layer always passes 180 |
| `--build` | `build` verb | same |
| `--llvm` (implies build; sets `compiler.debugOptions` and `compiler.buildOptions` to `+llvm`; refused on Community/Personal, exit 2) | `build --llvm` (sets both to `+llvm`; refused before doBuild, exit 2) | same; tblaunch also manages the LLVM cache server (`--no-cache-server`, `--cache-threads`) |
| `--json` | `--json` | differs: different shape (see JSON table) |
| `--keep` (leave the IDE running, print `ide-pid`) | none | **missing, structurally**: no IDE exists. The nearest things are `--import` (writes the packed project to its virtual path, kept on disk) and `--trace <file>` |
| `--show` / `--hide` / `TBBUILD_SHOW` | none | not applicable for compile/build (no window); the layer ignores them. (`run --exe` always uses a private desktop; no way to show it) |
| (staging) a build unpacks, pins `project.buildPath` to `%TEMP%\tbbuild\<slot>\out\${ProjectName}_${Architecture}.${FileExtension}` and `project.id` to a slot-keyed id, packs again; the given file is untouched | `--out <dir>` sets `project.buildPath` in memory to `<dir>\${ProjectName}_${Architecture}.${FileExtension}`; the file is never written; `--no-register` turns `project.dllRegisterAfterBuild` off | differs: same file name, no `project.id` pin in tblaunch (not known to matter: the corpus ran 4 tblaunch jobs at once with no clash, but a concurrent-build check with identical ids is not documented), no slot-keyed work folder (the layer picks the `--out`) |
| (ActiveX project) registers unless the project says no | registers unless `--no-register` | same by default; tblaunch adds a way to stop it |
| registry tidy (`startTidy`/`finishTidy`) of the IDE's project state | none needed | not applicable: no IDE writes the registry |
| slot lease (`leaseSlot`): private desktop for the IDE | none for compile/build (no window); `run --exe` leases its own from the broker | same outcome; callers' slots are not needed by the engine |
| `--no-save-ide-settings` etc. (`IDE_FLAGS`) | n/a | n/a |
| `-h` / `--help` | `--help` | the docs tool's own parser and its recorded cases stay as they are; `--engine` is added to the same parser |
| tblaunch-only | `--community`, `--trace`, `--import [--overwrite]`, `--no-cache-server`, `--cache-threads`, `tBLaunch.json` | extra, no docs counterpart |

### Exit codes

| code | tbbuild | tblaunch (`compile`/`build`) | status |
|---|---|---|---|
| 0 | clean | clean | same |
| 1 | project has errors | errors | same (rows identical, text and order, on every pair that has rows; corpus: 271 same, 3 explained, 0 unexplained on 1010) |
| 2 | harness: refused command line, unreadable project file (checked first with `checkProject`), no IDE, IDE did not start, export/pack failure, LLVM refused, a crash of the tool | refused command line, no install, unusable project file (`Container` refuses empty, cut short, bad magic before any compiler), compiler gave no answer, compiler < 1010, LLVM refused, an unhandled error of the tool | same classes; damaged files give 2 on both (the old exit 0 / 3 of tbbuild for these is gone since `checkProject`) |
| 3 | the compile never settled: IDE did not report the project open, or rows disagree with the status bar counts (`unsettled: n rows against e/w/h/i`), or the 5 s stand-still rule | no finished compile within `--timeout` (every source file has published since the latest `compilationStarted`) | **differs** (settle rule, see below) |
| 4 | the compiler crashed (or restarted twice / Safe Mode); message carries `last parsing: <files>` | the compiler crashed (a NATIVE EXCEPTION console line, or the root connection closed) | same code; **differs** in message and in `crashFiles` (missing) |
| 5 | build failed after a clean compile; build log on stdout, failing line on stderr | build failed after a clean compile; message = non-empty log lines between the last `[BUILD] Starting...` and `[BUILD] failed` joined with ` \| `, or the `[BUILD] failed` line; also: licence result never came, or nothing reported in 120 s | same code; tblaunch's message text differs from tbbuild's (tbbuild: the failing line), and a 1010 licence restriction is exit 5 in both |

Differences behind exit 3:

- **`interface-extends-itself`**: tblaunch exit 3 at `--timeout`, tbbuild exit 0 (clean). The compiler never
  publishes anything; tbbuild's rule (status bar still for 5 s) reads that as clean, tblaunch's (every source
  published) reports it honestly. The suggested `--settle-quiet <ms>` opt-in was never built. Left for the
  owner. (One of the compile corpus's 3 explained pairs on 1010; `static-ctor-args` win64, below, is another;
  the third was not looked up for this report.)
- **`static-ctor-args` win64**: tbbuild exit 0 with no row, tblaunch exit 1 with the single TB5074 row; win32
  both exit 1. Measured on 1005: tbbuild gives 0 on win64 on 2 of 2 runs. The cause is unknown on tbbuild's side
  (the IDE page's target switch?); tblaunch's answer is the compiler's.
- **`generic-body-error` win64**: TB5092 appears in 2 of 4 compiles of the same input (compiler flake, both
  engines).
- The two cases tbbuild exits 3 on after the full timeout (`garbage.twinproj`-style files that reach the IDE)
  no longer exist since `checkProject`.

Other differences in the compile output:

| behaviour | tbbuild | tblaunch | status |
|---|---|---|---|
| stdout, text | `target:` line (only when not win32 or remembered target differs), rows, `--- n error(s), ...` (the last line), `built: <file>`, `dialogs: ...` | rows, `--- n error(s), ...`, then `compile done: <ms> ms after the launch, ...` (a timing line), then `built: <file>`; notes on stderr as `tblaunch: note: ...` | differs: the layer drops the `compile done` line and the notes (it prints `target:` itself) |
| `dialogs` (IDE modal boxes the page reports) | array | always `[]` | missing, structurally: there is no IDE page to open a box |
| `openedIn` (target the IDE remembered for the path) | reported | none | not applicable (nothing remembered); the layer sets `openedIn = arch` |
| compiler restarts (the IDE restarts a crashed compiler up to 3 times, so the log has `[IDE] auto-activated TRACE-MODE`, `[IDE] NOTE: compiler performance`, `restarting from MEMORY` lines) | present in `buildLog` | no page, no restart; exit 4 at the first exception | differs (log only; 4 pairs of the build corpus are "explained" for exactly this) |
| `[PACKAGE CHECK] VBCCR18 ... is available` line in the log | present when the package server has a newer VBCCR18 | absent | differs (not repeatable; 2 of 8 pair-runs; explained) |
| `crashFiles` (files the compiler was parsing, from the second crash's thread dump) | filled; `check_examples` (`crashedIn`) and `sweep_attributes` use it to name the crashing sample, `example-batches.mjs` starts its bisect there | `NOTES.md` line ~504: "The crash message has no `last parsing:` file" | **missing**; callers fall back to bisection by halving (`named` empty), which costs more builds |
| build log | console from the build's first line | `buildLog` from `[BUILD] Starting...`; same lines apart from the IDE-page lines above | same apart from the above (build corpus on 1010: 264 same, 10 explained, 0 unexplained) |
| built files | `${ProjectName}_${Architecture}.exe`, size/pe-flags | same name; sizes equal; sha1 differs; Sample 19 win64 and `fastcall-delegate-stdcall` win64 differ by one 512-byte step in some runs on both engines | same (non-repeatable on both) |
| ActiveX registry effects | same | same (guarded registry check, 0 keys differ) | same |

### JSON (`--json`)

| tbbuild | tblaunch | status |
|---|---|---|
| top level: `project, arch, openedIn, errors, warnings, hints, infos, idePid, kept, diagnostics, dialogs, built, buildLog` | `{project, runs:[{run, exit, message, rows, counts:[e,w,h,i], built, buildLog, dialogs:[], notes, cacheServer, buildMs, licenceResult, licenceLocal, compilerVersion, ... }]}` | differs: the layer maps `rows`->`diagnostics`, `counts`->the four numbers, `exit`->the code, `message`; `idePid` and `kept` become `null`/`false`; `openedIn` = arch |
| `message` only on stderr | `message` in the JSON | tblaunch gives more |
| (exit 5) JSON then message on stderr | exit 5 `message`, `failed: true` | same |

Callers' use of tbbuild results (which field each needs): `bug_repro.mjs` `printBuild` reads `arch, diagnostics, errors/warnings/hints/infos, buildLog, built, dialogs, kept, idePid` and the stderr `message` (a reproducer's `expect.message` regex is matched against it, so a crash or build-failure message text that differs is visible there); `check_examples.mjs` / `sweep_attributes.mjs` / `probe_build_twice.mjs` call `compileProject` in process and read `code, message, rows, counts, crashFiles, built, buildLog, run`.

## 2. tbrun

Docs call shape: `tbrun <source-dir> [flags]` (an exported tree only). tblaunch: `run <tree|project>`.

### Flags

| tbrun | tblaunch equivalent | status |
|---|---|---|
| `<source-dir>` (tree with `Settings`; staged, `buildPath` and `project.id` pinned, wrapper added in the staged copy) | `<tree\|project>`; a folder is packed in memory and wrapped in the packed copy only; folder never written | same result; two implementations of the wrapper exist (JS `wrapProbe`, twinBASIC `Pack.twin`). The layer can keep the JS one: stage as now, pass the staged tree with `--no-wrap --sentinel "[tbrun] the probe returned" --expect-sentinel`; tblaunch adds no `TbRun` when the tree has one |
| `--ide`, `--arch` | same | same (floor 1010 differs, see above) |
| `--port`, `--show/--hide` | none | not applicable; ignored |
| `--timeout <s>` default 120: the wait for console output (with `--exe`: how long the exe may run; with `--tests`: per case) | `--timeout` (compile wait, default 60), `--run-timeout <s>` (default 120, after the `Executing` line; with `--exe` also ends the exe) | differs: two options; the layer passes `--timeout 180` (the compile), `--run-timeout <tbrun --timeout>` |
| `--quiet <ms>` default 2500 | `--quiet <ms>` default 2500, counted after the `[BUILD] Executing` line | same |
| `--json` | `--json` | differs: shape (below) |
| `--raw` (keep the console's timestamp column) | none | **missing**: the debugger channel carries no timestamps, tblaunch's capture is already unstamped. `--raw` could only be refused, or accepted and ignored |
| `--keep`, `--no-reap` (keep implies it), `--reap-images` | none | `--keep` **missing, structurally**. Reaping is not in tblaunch: a probe that starts Excel etc. through DCOM leaves a server nobody owns. It is a process-level before/after diff, so the layer can keep `snapshotProcesses`/`reapOrphans` around the spawned tblaunch (same code, both engines) |
| `--llvm` | `--llvm` | same (both options set to `+llvm`; Community/Personal refused with exit 2 by both). tblaunch also runs the cache server |
| `--compiler-options <s>` (arbitrary option string into `compiler.debugOptions` and `compiler.buildOptions`) | none | **missing**. Only `--llvm`. The layer cannot do it either, except by writing the settings into the staged `Settings` file itself (it does stage one: `stageProject` already sets `compiler.debugOptions`/`buildOptions`), then calling tblaunch without `--llvm`. Then the LLVM licence refusal and the cache-server preparation are not triggered by the flag: tblaunch triggers them also when the project's settings name llvm or a source has a `CompilerOptions` attribute with llvm, so this works for `+llvm` strings |
| `--exe` | `--exe` (needs `--out`; private desktop from the broker; kill-on-close job; `TbRun.Out` -> `TBRUN_OUT`; every box closed with OK and recorded; event-log fault record) | same in design; checked in the corpus (exe win32 1,073, win64 1,072 of 1,074 samples on 1010). Differs: tblaunch turns "no output" (3) into 0 with `--exe` while tbrun dies 3 before running the exe |
| (tblaunch only) `--print-sink` | | extra (a `TbRun` that implements `VB.IVBPrint` so `TbRun.Print` does statement layout) |
| `--tests` | none | **missing** |
| `--only <names>` | none | **missing** (part of `--tests`) |

### Exit codes

| code | tbrun | tblaunch `run` | status |
|---|---|---|---|
| 0 | output captured | captured | same |
| 1 | compile errors; diagnostics printed | compile errors; diagnostics are `compile`'s text | same |
| 2 | refused/harness: no IDE, IDE did not start, compile never settled, build failed after a clean compile, probe never ran or stopped at a procedure that failed code generation, `--llvm` on Community, `--exe` with no exe built, `--tests` with no case, crash of the tool | refused or failed, including a failed build and a procedure that failed code generation (`buildFailed`/`lost` checks ported); `--llvm` refused | **differs for "compile never settled"**: tbrun gives 2, tblaunch gives 3 (as tbbuild: "no finished compile within timeout"). The layer maps 3-before-compile to 2 for tbrun if exact parity is wanted (tblaunch's 3 means "no output" after a settled compile; the JSON shows which: `rows`/`counts` absent for the unsettled case) |
| 3 | no output before the timeout, or the probe ran and printed none after its last `Debug.Cls` | no `Executing` line within 5 s, or nothing after the last `Debug.Cls` | same |
| 4 | compiler crashed or restarted twice while compiling | compiler crashed (also after the build succeeded) | same |
| 5 | probe ended before it returned (sentinel missing); output printed all the same | `--expect-sentinel` and the sentinel missing; a run timeout and the output cap also give 5 (told apart by `timedOut`, `truncated`) | same (the layer always passes `--expect-sentinel` when it wrapped); tblaunch adds the cap (16 million characters / 200,000 lines, `--max-output`) that tbrun does not have |
| 6 | `--exe`: non-zero exit, fault, box, or timeout | `--exe`: same four | same |
| 7 | `--tests`: a case failed | not used | **missing** |

### Output and JSON

| behaviour | tbrun | tblaunch | status |
|---|---|---|---|
| text stdout | the captured lines (timestamp column stripped), then for `--exe` the `--- exe: ...` lines | the captured lines, untrimmed, sentinel removed; for `--exe` `--- exe: exit N`, fault, box lines, then the exe's lines (the same format, written to match) | same; a `<`, `>` or `&` in a `Debug.Print` is kept raw by tblaunch since the third step-3 agent; whether the IDE's console DOM does the same was never established (the docs pages all match with tblaunch) |
| JSON | `{exe (path of the built file), arch, lines, returned, licence, exeRun{file,exitCode,timedOut,dialogs,fault,lines}, idePid, reaped}` | `{project, runs:[{... built, buildLog, run:{output, erased, executing, returned, timedOut, truncated, droppedLines, maxOutputLines, clears, stoppedExecution, quietMs, runTimeoutMs}, exe:{file, started, exitCode, timedOut, dialogs, fault, lines}}]}` | differs: `lines`<-`run.output`, `returned`<-`run.returned`, `exe`<-`built`, `exeRun`<-`exe`, `licence`<-`licenceResult`/`licenceLocal` (a number against tbrun's licence object: the layer maps it by name if a caller reads it; no caller in the docs repo reads `licence` apart from tbrun's own print), `idePid` null, `reaped` from the layer. The two probe scripts under `test/package-tests/` read `json.exe` and compute the work folder from `dirname(dirname(exe))`: with tblaunch the layer must give an `--out` whose parent they may delete |
| warnings on stderr (no `[RunAfterBuild]`, no `Debug.Cls`, wrapper not applied) | printed | partly (notes for an unwrapped run) | the layer keeps the JS checks, which run before the engine starts |
| `Debug.Cls` handling | wraps the page's `clearDebugConsole`, keeps what each clear erases (`erased`) | the debugger channel's `clearDebugConsole` event empties the capture; `erased` kept | same (the build log erased by the probe's `Debug.Cls`, the `lost` failure check) |
| the compiler's own `[LINKER]` / `[BUILD]` lines mixed into the console | page text, tags stripped | debugger channel `output` events, tags dropped before `Executing` line, raw after | same results on 1,074 samples |

### `--tests` (the one big hole)

`tbrun --tests` does no build. It (1) finds cases in `Sources/` (`findCases`, pure JS, reusable), (2) compiles,
judges compile cases (`judgeCompiles`, pure JS over the diagnostic rows) and (3) sends, for each `[TestCase]`
Sub, the debugger channel request `evaluate {expression: "Fixture.Sub", isTest: true}` and reads
`body.error` / `body.lineNumber` / `success` / `message`, one at a time, with a per-case timeout; a case that
never returns leaves the compiler's main thread busy ("main thread is busy" on the next request), so the
rest are "not run". tblaunch has the compile and the debugger socket, and sends `evaluate` for other purposes
in its own research (`PROTOCOL-verified.md`: watch/hover/console forms, `runCodeUnderCursor`), but the Twin
program has no `evaluate` request path in `Session.twin` and has never sent `isTest`. Parts (1) and (2) work
unchanged from a compile's `rows`; only (3) is new, and nothing about it needs the IDE page (the IDE itself
never sends `isTest`; the harness does, through the page's `debugSocket`).

## 3. Who calls what (the callers that would be affected)

| caller | calls | features it needs | gaps that hit it |
|---|---|---|---|
| `scripts/check_examples.mjs` (examples.bat; 2,297 samples, ~220 s; `--build`, `--llvm`, `check_run`) | `compileProject` in process, up to N lanes at once, `run:{done(lines), quietMs, timeoutMs}` | compile, rows/counts, `crashFiles`, build, `built`, `buildLog`, `run.captured/erased/timedOut`, `--llvm`, exit 2/3/4/5 meanings, retry of a run that wrote no marker | `crashFiles` (bisection falls back to halving); settle rule (exit 3 only on a hung compile); `dialogs` n/a. `done(lines)` maps to `--sentinel <RUN_DONE>`, `quietMs` to `--quiet`, `timeoutMs` to `--run-timeout` |
| `scripts/sweep_attributes.mjs` | `compileProject` (no build) per batch, bisect on crash, retries on exit 2 once | rows, exit 3 `hung` kind, `crashFiles` to name the crashing probe | `crashFiles`; the settle rule (a hang that tbbuild calls clean would be exit 3 `hung`: only in the tblaunch direction, harmless) |
| `scripts/probe_build_twice.mjs` | `compileProject {build:true, buildTimeout}` twice | `built`, `buildLog`, timeouts | `buildTimeout` has no tblaunch option (fixed 120 s) |
| `scripts/package_tests.mjs` (package-tests.bat) | `tbrun --tests --json --only ... --arch` as a subprocess, per package, 32/64-bit | **`--tests`**, `--only`, `--json` `cases`, `diagnostics`, exit 7 | `--tests`, `--only` (the whole caller) |
| `scripts/bug_repro.mjs` (`compile`, `build`, `run`, `verify`) | `tbbuild --json [--build\|--llvm]`, `tbrun [--llvm] [--exe]` and `tbrun --tests`, with `expect.exit/diagnostics/noDiagnostics/output/absent/message`; maps tbbuild exits through `TBBUILD_EXIT`, tbrun's through `TBRUN_EXIT` (2->2, 3->6, 4->5, 5->7, 6->8, 7->1) | everything above; `message` regexes on crash/build-failure text; `images` (PngDump) via `--exe` + env `BUGREPRO_IMAGES` | `--tests` (mode `test`), message text of exit 4/5, `crashFiles` if any reproducer expects `last parsing`; `--keep` (`bug_repro --keep`) |
| `test/package-tests/xCalendar/probe/probe.mjs`, `TBMANLIB_Dialog/probe/probe.mjs` | `tbrun <tree> --arch --timeout 35 --json`, read `json.exe`, then run the exe themselves on a private desktop | JSON `exe`, `--json`, build only | JSON mapping (`exe`<-`built`), their rm of `dirname(dirname(exe))` |
| `scripts/tbbroker.mjs install` | `tbbuild <tbbroker.twinproj> --build` | build | none (but tblaunch embeds a broker of its own; an install would bootstrap from tbbuild until a tblaunch exists on the machine) |
| `scripts/lib/example-batches.mjs`, `test/*` | comments/probes only (fake lane); `tbbuild` named in text | none | none |
| `scripts/lib/cli-cases.mjs` | recorded command-line cases of `tbbuild.mjs`/`tbrun.mjs` (usage, `--port`, `--timeout`, `--arch`, `--only needs --tests`, `--llvm` vs `--compiler-options`, `--exe` vs `--tests`, no such project, damaged files, no such dir) | none of the engine | the cases stay valid if `--engine` is added to the same parser before any engine start; add cases for `--engine` itself (bad value; `--engine tblaunch` with `--keep`, `--raw`, `--tests`, `--compiler-options` -> refusal or note) |
| `eval/`, `wisdom/`, `indexer/`, `builder/` | no calls found | | none |

## 4. What the IDE gives that tblaunch structurally cannot

- The IDE page itself: modal boxes (`dialogs`), "the IDE never reported the project open", Safe Mode,
  `openedIn`/remembered build target, its restart-and-retry of a crashed compiler (and the `last parsing`
  list it builds from the second crash's dump), its console lines (`[IDE] ...`, `[PACKAGE CHECK] ...`,
  `restarting from MEMORY`), the package-server check, its status-bar counts as a cross-check on the rows.
- `--keep` (a live IDE to look at), `--show` (watch it), `--port` (a DevTools port to attach to).
- Any behaviour that exists only because the IDE page, not the compiler, does it. Before 1010 that included
  the licence check (tblaunch must now fail < 1010 for this reason); on 1010 the compiler checks it, which is
  why parity is possible at all, and why the docs tools' 1007 floor and tblaunch's 1010 floor differ.
- The IDE console DOM as the capture source: tbrun reads `debugConsoleContent.dataNodes` (with timestamps and
  HTML), tblaunch reads the debugger channel's `output` events. Same lines on 1,074 samples; `--raw` has no
  meaning for tblaunch.
- What tblaunch gives that the IDE tools lack: ~0.9 s per compile (518 ms launch to diagnostics) against 7 s
  (14 times); no desktop or DevTools port; a project folder as input; in-memory staging; `--community`;
  an output cap.

## 5. The work it would take, smallest first

### (a) A mapping layer in the docs tools (no tblaunch change)

1. `--engine ide|tblaunch` in the parser of both tools (default `ide`; `TB_ENGINE` env as an alternative); an
   `--engine tblaunch` run with `--keep`, `--raw`, `--tests`, `--only` or `--compiler-options` is refused
   with exit 2 and a usage message until the matching tblaunch work exists; `--port`, `--show`, `--hide`
   are accepted and ignored with a note. Locate the executable (`--tblaunch <exe>` / `TBLAUNCH_EXE`).
   Add `cli-cases` entries. (small)
2. `scripts/lib/tb-build-tblaunch.mjs`: `compileProject` with the same options and result shape
   (`code, message, rows, counts, dialogs=[], openedIn=arch, idePid=null, kept=false, crashFiles=[], built,
   buildLog, run{captured,last,erased,timedOut}`), spawning `tblaunch compile|build|run --json` with
   `--ide`, `--arch`, `--timeout`, `--out`, `--llvm`, `--sentinel`, `--quiet`, `--run-timeout`, mapping the
   JSON by the tables above. `check_examples`, `sweep_attributes`, `probe_build_twice` then switch with one
   argument. Keep the docs refusals (`.twinproj` only; `checkProject`) before the engine starts. (medium)
3. The same for the CLI paths: `tbbuild` prints from the mapped result (drop `compile done`, put
   `target:` in), `tbrun` stages as now (`stageProject` + `wrapProbe`), passes the staged tree with
   `--no-wrap --sentinel ... --expect-sentinel --out`, prints `lines`/`--- exe` as now, keeps the reap code
   around the child. `--compiler-options` for `+llvm`-bearing strings via the staged Settings (already
   written by `stageProject`). (medium)
4. Version floor: with `--engine tblaunch` and an IDE older than 1010 the layer prints tblaunch's own
   refusal (exit 2); no fallback to the IDE engine without the flag. (trivial)
5. Exit-code corrections inside the layer: tbrun's "compile never settled" is 2 (tblaunch's 3 before a
   settled compile, recognised by the JSON having no `counts`); tbrun `--exe` + no output stays 3. (small)
6. `crashFiles`: derive nothing; return `[]` and let the callers bisect (works, costs builds). (none)

### (b) tblaunch changes

1. **`--tests`** (or a `test` verb): after the compile, run each case with the debugger channel's
   `evaluate {expression, isTest:true}`, one at a time, `--run-timeout` each, report per case
   `{name, pass, detail, timedOut}` in `--json` and PASS/FAIL lines; exit 7 on a failed case; "not run"
   after a case that never returns; the case-finding and compile-case judging stay in the docs JS (the
   layer sends the list: `--only`-like `--case Fixture.Sub` repeated, or the layer reads the JSON's `rows`
   and judges compile cases itself). Needs one new request path in `Session.twin` and a check that the
   compiler accepts `isTest` without a build (tbrun does not build). (medium; the largest item)
2. **`--compiler-options <s>`** on `build` and `run` (replaces `--llvm`'s fixed `+llvm`; refused together
   with `--llvm`; the LLVM licence refusal and cache-server preparation when the string has `+llvm`). (small)
3. **`crashFiles`**: the compiler's crash console line carries the exception; the "last parsing" names come
   from the IDE's reading of the thread dump after the second crash. tblaunch ends at the first exception.
   Either wait for the second dump or read the file list from the first (not known to be there). A JSON field
   `crashFiles` would let `check_examples`/`sweep_attributes` skip the halving. (unknown cost: needs a
   protocol probe; the facts are in `NOTES.md` around line 461)
4. **Settle rule parity** (`--settle-quiet <ms>`): optional; only for `interface-extends-itself`-like
   projects; not wanted by default (it would turn a lost publish into a silent clean). (small, owner's call)
5. A `buildTimeout` option (`--build-timeout <s>`, now fixed at 120 s) for `probe_build_twice`. (trivial)
6. JSON fields that save mapping work: a flat `message`/`rows`/`counts` at top level when `--flat-json` or
   a `--tbbuild-json` flag (optional; the layer can do it). (trivial, optional)
7. `--keep`: structurally impossible; `--raw`: no timestamps exist on the wire. Both stay refused with
   `--engine tblaunch`.
8. Update the stale text in `RunCmd.twin`'s header and `NOTES.md` "Design: tblaunch run" (`--exe` is
   implemented) so a reader of the docs repo's table is not misled. (trivial)

### What stays different even when everything above is done

The BETA floor (1010 against 1007), the settle rule on a compile that never publishes (unless `--settle-quiet`
is made the default for the engine), the text of crash and build-failure messages, the IDE-page lines in a
crash log, `dialogs`, `--keep`/`--show`/`--port`/`--raw`, and the two win64 / flaky pairs named above.
These need to be stated in the docs tools' usage under `--engine`.
