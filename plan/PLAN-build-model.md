# The build model (plan/PLAN-pin-0.25.md, "Later": the build model)

Written 2026-12-28, after 70.0; its six decisions taken by the owner on 2026-12-29. tbIDEAutomation's session recommends the build model next (its
`out/next-domain.md`): with the compiler and the console it unblocks the documentation's `tbbuild`, `probe_build_twice`,
`tbrun` and `bug_repro`. Written against tbIDEAutomation 0.35.0 (`IaBuild.twin`, `test/conformance/build.test.mjs`) and
BETA 1064's `main.js`, read in place in the owner's IDE copy and not copied here. Step 1 is measured ("Measured") and
steps 2 to 4 are built ("Built so far").

## What a client gets

SPEC.md 5.10: `build.start {kind: "build" | "clean"}`, `build.get`, and the events `build.started`, `build.ended`,
`run.started` and `run.ended`. The library keeps the last result, answers `build.get`, and answers `build.start` once the
backend calls `IaServer.Builds.Started`. The backend implements `IaBuildModel` (`StartBuild kind, op`) and calls
`Started`, `Ended`, `RunStarted` and `RunEnded` for every build and run, those the page starts itself included.

## What tblaunch lacks for `build.start` to be taken at all

The library refuses `build.start` before the backend sees it unless the conditions `unlocked` and `licence` hold
(`IaBuilds.Begin`). `IdeWebViewBackend`'s `IaIdeBackend_IdleSince` answers both `iaHeldNever` today, so every
`build.start` would be answered `uiLocked`. Both have to be served first, and `wait.idle` for them comes with it:

- **`licence`**: held from the time the page hook reports the licence set (`licSet`, contract 63). It goes back to not
  held when the page resets `licenceIsSet`, on each connection to a compiler.
- **`unlocked`**: held while the page's `lockUICount` is 0. The page raises it for a modal dialog, its "Compiling..." and
  loading progress boxes among them, and for an open menu, and shows `#appOverlay` meanwhile. `lockUICount` is a `var`
  of main.js, so an accessor put on `window` before main.js runs sees each change, as `debugConsoleContent`'s does
  (contract 70).

These two are what the documentation's `pressBuild` waits for (`scripts/lib/tb-ide.mjs`).

## Starting a build

`StartBuild` runs the page's command, `tbBuild_Start` or `tbBuild_Clean`, through `PageCommand`, as the toolbar's button
does. Three things the page does then, read in main.js:

- `executeIdeCommand(name)` with one argument does not check the command's context (`projectLoaded && !projectIsTBA`),
  so the backend checks for a project itself (`noProject`).
- `DAPSocket.build` with no `projectFilePath` shows "You must first save the project" and sends nothing. No build
  starts, so the operation is failed `refused` when that box is what followed.
- `tbBuild_Start` with the licence not set waits up to 5 s and then prints "[BUILD] failed due to licence error". The
  `licence` condition keeps a client's build out of that path; the Build button can still take it.

A second build while one runs, or while the program runs, is failed `refused`: the compiler answers a second `doBuild`
only with `ERROR: main thread is busy.` (NOTES.md, the serve measurements).

## Where the start, the end and the log come from: the page's debugger socket

The relay already follows a build (`RelayEvents.BuildRequested`, `BuildAnswered`, `BuildLogRule`). But the console's lines
reach the library from the page hook, in batches at most every 100 ms, so an end taken from the relay could reach the
client before the build's own lines. So the hook reports the build too, in the same queue as the lines:

- `DAPSocket.request` wrapped on its prototype: a `doBuild` pushes `{b: "build" | "clean"}`, and its callback pushes
  `{e: success}`. The lines between are in the page's order, on one socket.
- The backend gives each line between the two to the result's log, and to **`BuildLogRule`, unchanged**, which decides
  the output and the failure as `tblaunch build` does. The rule is a module with one state, fed by the relay today, so it
  needs a second state, or the relay stops feeding it under `--automation`.

| `build.ended` | from |
|---|---|
| `ok` | `BuildLogRule`: a file written, and no LLVM refusal. For a clean, the reply's `success` |
| `output` | `LogBuiltFile`, an exe linked in spite of a refusal included; null for a clean or a failure |
| `refusal` | `LogRefusals` (the LLVM refusal lines), or the licence line above; null for any other failure, in `log` |
| `log` | the console's lines from `[BUILD] Starting...` (for a clean, `[BUILD-CLEAN] ...`) to the end |
| `phases` (`build.get`) | decision 3 |

**A project with a `[RunAfterBuild]` procedure is the exception.** Its `doBuild` is answered, and push 236
(BuildCompleted) comes, only once the procedure has ended, and the reply is the run's: `success` false and "(time taken:
...)" (Measured, 3). So its build's end has to be read from the run, after the line `[BUILD] Executing '...'`. Decision 1.

**A compiler that goes away during a build** ends it with `ok` false, or `ok` true when the exe was already written, as
58.4 decided for `tblaunch build`. An open `build.start` not yet said to start is failed `compilerDown`.

## The run events

`run.started` and `run.ended`, by `what`:

- `runAfterBuild`: as above.
- `debug`: F5 from idle sends `continue`, and F6 in code (`tbDebug_RunOrPreview`) sends `runCodeUnderCursor`; the page's
  `started_execution` and `stopped_execution` **with a body** are the run's start and end. A bodiless pair comes inside
  every run and is not one (PROTOCOL-verified.md, "Run control"). `doBuild` also gives a `started_execution`, which is
  not a run.
- `preview`: the form designer's preview (`tbFormDesigner_LaunchPreview`, `onClickedPreview`). Nothing about its start
  and end on the wire has been measured.

The program of a `runAfterBuild` or `debug` run runs in the compiler's process, so there is no pid of its own and no exit
code: `pid` and `exitCode` are left out, as the spec allows.

## Facts to measure first (`jobs/build-facts.job.json`)

A project of its own (`projects/build-facts`), on a private desktop, win32 and win64, after `console-facts`' pattern.

1. The hook: `DAPSocket.request` wrapped sees every `doBuild` (the command, the button, an add-in's
   `currentProjectBuild`) and its reply, in order with the lines.
2. The whole sequence, with times, for: a build, a second build, a clean, a build with an error in code that is called and
   one in code that is not, an exe that cannot be written (held open), and an LLVM build (its `setBuildProgress` events
   and what they do to `lockUICount`).
3. The same with `[RunAfterBuild]`: which of the reply, push 236, `stopped_execution` and the `evaluate` reply comes, and
   in what order; with a procedure that prints, one that calls `Debug.Cls`, one that raises an error, one that prints
   nothing and never ends, and one that LLVM refuses after `Executing`. **Above all, whether the refusal's line comes
   before the run's `continued` event** (decision 1).
4. `lockUICount` through an accessor: its changes at open, in a build, with a menu and with a dialog; and whether it is
   back at 0 after each, since `restartCompiler` sets it itself.
5. **Where the output goes, and the Save dialog.** With `ide <folder>` under `--automation` the project is packed into the
   profile's work folder (contract 68), so `${SourcePath}\Build\` may be there and not beside the folder given. The
   documentation's `tbrun.mjs` and `tb-project.mjs` say that the default template opens a native Save dialog, which
   nobody sees; its `building-hklm` test and `shoot_docs` build with that same template in a folder of their own and get
   the file. When the dialog comes, and what tblaunch does with it then, is measured, with a project that names no
   `project.buildPath` too, as the conformance suite's fixture does. The suite's build case needs an output that exists.
6. A `debug` run by F5 and by the console: which `started_execution` and `stopped_execution` have a body, so that a
   `console.execute` is or is not a `debug` run (decision 2).
7. A form's preview, if it can be started without the editor model.

## Measured (BETA 1064, `jobs/build-facts.job.json`)

Run on `2420196`, `20261229-000537-76620-8600`, 16 of 16; and the `llvm` units again on `28627e3`, with two runs LLVM does
not refuse added, `20261229-000851-87024-e306`, 4 of 4; and the `llvm2` units on `37a7969`,
`20261229-001214-50308-cb79`, 4 of 4. win32 and win64 gave the same sequences, but for the order
of `terminate`'s reply and `continued_at_error`. The hook (`experiments/build-facts/hook.js`) is in the page from its
start, as a document script (`TBLAUNCH_TEST_PAGE_SCRIPT`). Times are the page's, on a busy machine.

1. **The hook sees every build.** An accessor for `debugSocket` on `window` wraps DAPSocket's prototype when the first
   socket is made, and the wrap holds after `tbCompiler_Restart`. The command and the toolbar's button each gave one
   `doBuild` and one reply, in order with the lines. An add-in's `currentProjectBuild` was not run: main.js has it call
   the same command.
2. **A plain build:** `started_execution`, `[BUILD] Starting...`, `[LINKER] SUCCESS ...`, the Launch EXE line, the reply
   (`success` true), `stopped_execution`. Both execution events have a body here, though a build is no run.
   - A clean: `[BUILD] Starting...`, `[BUILD-CLEAN] build cleanup completed.`, the reply (`success` true).
   - An error in code that is called, with a diagnostic or of code generation alone: `[LINKER] compilation (codegen)
     error detected in ...`, `[LINKER] FAILED due to compilation errors`, `[BUILD] failed`, `success` false. In code that
     is not called, the build succeeds, **a diagnostic's error included**.
   - An exe held open: `[LINKER] FAILED to create output file '...' (error code 32)`, `LOCKED BY:` and a line for each
     process, `[BUILD] failed`, `success` false.
   - LLVM: `setBuildProgress` 0% raises the "Compiling..." box (`lockUICount` 1), and -1% takes it down. **A build LLVM
     refuses is answered `success` true**, with its exe linked: only the refusal lines tell.
3. **`[RunAfterBuild]`:** ..., SUCCESS, `[BUILD] Executing '...'`, `continued`, the procedure's lines, then the reply,
   `stopped_execution`, and push 236 on the relay.
   - The reply is `success` false in every case: "(time taken: ...)" at a plain end or after a stop at an error, "aborted"
     for one stopped while it ran, "(compile error: codegen error; ...)" when LLVM refused.
   - An unhandled error gives `stopped_at_error`, and the reply comes only once the run is stopped.
   - A procedure that prints nothing and never ends: nothing at all after `continued` (and the `thread` event with it)
     for the 4 s watched. A second `doBuild` meanwhile gets the line `ERROR: main thread is busy.` and no reply.
   - **A refusal's line comes after `continued`, and before the procedure's first line**, in all 8 cases: the
     compiler compiles all that the procedure reaches before it starts, so code reached a second into it is refused as
     early as code reached at once (0 to 10 ms after `continued`).
   - After **LLVM's** refusal the procedure does not run: -1%, the refusal's line again, and the reply. After a **code
     generation** error without LLVM it does run, and stops there (`stopped_at_breakpoint`).
   - **With `+llvm` in the settings, `setBuildProgress` -1% after `continued` says that the run's compile is done**: it came
     in every such run, after the first refusal line or, with none, before the procedure's first line, and for the
     endless procedure too, 0.1 s after `continued`. Without LLVM no event says it (the reply to the page's `threads`
     does not: it came before LLVM's refusal), and none with LLVM asked for by an attribute alone, whose refusal is
     printed once and answered at once, before the procedure's first line.
   - **LLVM's other refusal, `codegen error occurred when compiling '...'`, could not be had on 1064**: the known way to it
     (twinbasic/twinbasic#2513, `ByVal 0` for a ByRef Byte) builds and runs now. So whether its line comes before -1% is
     not known.
   - `tbDebug_Stop` on the endless procedure compiled by LLVM ends it with `NATIVE EXCEPTION: ACCESS_VIOLATION`, on win32
     and win64, where the plain one is "aborted". The IDE went on to its end with no Safe Mode.
4. **The conditions.** `lockUICount` was 0 after every step: the menu and the dialog raise it to 1 and put it back, a
   restart sets it to 1 and at once 0, then the loading box raises it. The loading box replaces itself, so the count
   touches 0 for a moment within a load: `unlocked` is to be judged once the page's turn is over. `licenceIsSet` goes
   false in each new connection and true about half a second later, **mostly after the settle and after the last unlock** (by up
   to 0.4 s), so a build asked for at the settle would meet the licence not set.
5. **Where the output goes.** With the default `project.buildPath`, and with none, the exe is
   `Build\BuildFacts_<arch>.exe` beside the project file, and **no Save dialog came**, in tblaunch. The shipped IDE was not
   tried. On `ide <folder>` it is `<work folder>\Build\`, not beside the folder given. That work folder is removed at the
   end of a run that writes back (`IdeTree`, by its code; not run here), **and the exe with it**. Decision 6.
6. **F5, F6 and a console line look the same on the wire:** `started_execution` with a body, `continued`, the lines, the
   reply with "(time taken: ...)", `stopped_execution` with a body. Only the request tells them apart: `continue`,
   `runCodeUnderCursor`, `evaluate`. So decision 2 is made on the request, not on the events.
7. A form's preview was not measured (decision 5).

**The relay's own `build` event is wrong for two of these** (the script's and the control channel's, CONTRACT.md 2.8): a
clean is reported `failed` with no detail, and a `[RunAfterBuild]` build gets no verdict, its reply being taken for no
answer to `doBuild`. The build model does not use it.

## What the documentation's tools do (read at its `79ad2c465`)

| | the tools |
|---|---|
| a `[RunAfterBuild]` build's end | `test/harness.md`: the build's lines are those up to `[BUILD] Executing`, the run's those after it, but **an LLVM refusal is always a build failure, wherever it is printed** (the owner). So `buildProject` waits past Executing for the run's compile: to a refusal, the run's first other output, or 8 s of quiet (`compilerRunQuiet`). `captureRun` (`tbrun`) starts the run's clock at Executing |
| a console line | a run of its own: `consoleRun` waits for one more "time taken" line, never for a debug run |
| F5 and F6 | the page's command, then `context.codeExecuting` true, then false; or the "time taken" line |
| times | `tb-timings.mjs` records the press to `[BUILD] Starting...`, Starting to the linker's SUCCESS, SUCCESS to Executing, and the run. Nothing records LLVM's part |
| registration | left as the project says: `stageProject`'s callers set `project.buildPath` and `project.id` (and `+llvm`). Only `vb6-import` turns `project.dllRegisterAfterBuild` off. `building-hklm` and `shoot_docs` need the registration to happen, and undo it themselves (Clean, `regsvr32 /u`, a journal for a killed run) |
| a form's preview | `shoot_docs` alone: it presses PREVIEW, finds the form's window on the desktop, and ends it with `tbDebug_Stop` once `codeExecuting` is true |

### The measurements against the documentation's tools (read at its `b99a47de7`, 2026-12-29)

- **They agree** on the conditions (`pressBuild`), on LLVM compiling the run's code after Executing, and on a refusal
  failing the build wherever it is (`linkedLog`). **The Save dialog**: its `WIP.Harness.md` says too that the default path
  opens none and that the compiler makes `Build\` itself. The comments of `tb-project.mjs` and `tbrun.mjs`, the timeout text
  of `tb-ide.mjs`, and `WIP.ExamplesBuild.md` still say that it opens one.
- **A code generation error without LLVM, after Executing**, is no failed build in `buildProject` (any line there means
  "ran") nor in `failureStage` (`compiler-run`), while `tbrun` exits 2 on it. `build.ended` says `ok` true, as
  `BuildLogRule` does, with the line in the run's part of the console. When the `[RunAfterBuild]` Sub itself has the
  error, nothing of it runs (WIP.Harness.md); measured here is only an error in what it calls.
- **A box opened while "Compiling..." is up** is closed in its place, and "Compiling..." stays for good
  (`bugs/llvm-build-box-closes-other`, BETA 1010): `unlocked` would then never hold again. So nothing of tblaunch's
  opens a box of the page during a build, and step 2's check has this case.
- **A DLL that cannot be deregistered** makes Build and Clean show a box, and Clean's "Delete It And Continue" builds
  instead (`bugs/clean-hklm-delete-builds`). What `doBuild`'s reply does meanwhile is not known: a case for step 3.
- **A Debug.Cls erases the refusal's line from the console**, so the tools keep what each clear erases (`keepClears`). The
  hook takes each line as it is added, so the model needs nothing for it.
- **`End` in a procedure compiled by LLVM restarts the compiler** (`bugs/llvm-end-restarts-compiler`): a run's end by the
  compiler going away. The access violation on stopping an LLVM run is not among its bug reports.

## Decisions

All six taken by the owner as recommended (2026-12-29).

1. **When does a build with a `[RunAfterBuild]` procedure end?** The owner's rule makes a plain end at Executing wrong:
   `build.ended` would say `ok` for a build that LLVM refuses a line later.
   (a) At the run's `continued` event: **ruled out by the measurement**, since the refusal comes after it.
   (b) **Recommended:** at the first of an LLVM refusal, the procedure's first output (a `Debug.Cls` included), a pause,
   and the run's end: `buildProject`'s rule without its quiet time. A procedure that prints nothing and never ends holds
   `build.ended` until it is stopped, where `buildProject` gives up after 8 s of quiet. `setBuildProgress` -1% would end
   that hold under `+llvm`, but is left out: LLVM's other refusal could come after it (Measured, 3).
   Either way `run.started` follows `build.ended`, and a refusal gives `ok` false with `output` still naming the exe, if
   one was linked, as `buildProject` does. **The rule is SPEC.md 5.10's from tbIDEAutomation 0.36.1** (its decision 30, the
   owner, 2026-12-29; protocol still 1.3), with two points more: a refused build raises no `run.*` event, and
   `build.ended`'s `log` leaves out the procedure's lines. The pin is at 0.36.1 ("Built so far").
2. **Is a `console.execute` a `debug` run?** Recommended: no. The tools treat a console line apart from Start, and the
   library's stand-in raises `run.started` and `run.ended` for a Start and neither for a Sub run from the console
   (`test/standin/Sources/Debugger.twin`, `StartFromConsole`, `Finish`). F5 and F6 are `debug` runs.
3. **`phases`.** The compiler reports none. Recommended: the tools' own split, `start` (the request to `[BUILD]
   Starting...`) and `build` (from there to the linker's SUCCESS line or the failure), so that their timings can come from
   `build.get`. No `llvm` phase: no tool reads one.
4. **Registration.** Recommended: as the project says, and so stated in CONTRACT.md. Turning it off under
   `--automation` would break `building-hklm` and `shoot_docs`' Building and Office setups. An ActiveX build then writes
   to the user's registry, outside `--profile`, and the client undoes it, as the tools do today.
5. **`preview`**: raise no `preview` run until the editor and designer models, saying so in CONTRACT.md (recommended). The
   one tool that previews reads the window and not an event. Or measure it now (fact 7).

6. **Where a build of `ide <folder>` goes** (Measured, 5): a fix of its own before the build model,
   [PLAN-tree-build.md](PLAN-tree-build.md), since the default `project.buildPath` lands in the hidden work folder and is
   removed with it.

## Steps

1. `jobs/build-facts.job.json` and its results in this plan, under "Measured": done.
2. The `licence` and `unlocked` conditions, checked through `wait.idle`: done ("Built so far").
3. The hook's build ops, `IaBuildModel`, `build.started` and `build.ended`: done ("Built so far").
4. The run events: done ("Built so far").
5. CONTRACT.md 2.8, "The build model", the contract number and the version: written, contract 72 and 72.0. The install
   waits for the owner's word.

## Built so far

**Step 2** (2026-12-29, on 71.0's contract; its text comes with step 5). `PageHook.ConditionsHookSource` puts accessors for
`lockUICount` and `licenceIsSet` on `window` and reports `{held: {unlocked, licence}}` once the page's turn is over (a
microtask), so the loading box replacing itself is never reported as unlocked. `IdeAutomation` keeps the time each has held
since (`HeldReport`).
- **The report is taken inside the host call** (`HostApp.AutomationView`), not through `HostFiles.Later` as the badges
  are: Later's timer comes after every other message, and in the first run (`20261229-005841-35196-a83d`) requests were
  answered from the conditions before a report the host already had.
- **A new main compiler ends `licence`** (`MainStarted`): the page's flag stays set from the last compiler until the new
  one's sockets are open.
- **A box opened over "Compiling..."** leaves the page locked for good on BETA 1064 too, and `unlocked` pending with it.
- The units `conditions` and `conditions-64`; the whole job passed 39 of 39 (`20261229-011251-42288-fda4`), conformance
  130 tests, 48 passed, 82 skipped, none failed, as on 71.0.

**The pin at tbIDEAutomation 0.36.1** (`e95d9ba`, 2026-12-29): no new source and no change of an interface tblaunch
implements, so `IA_LIBRARY_WANTED` alone moved with it. Its `IaBuild.twin` and SPEC.md 5.10 say decisions 1 and 2 as the
owner took them. 0.36.0's designer cases are skipped (no `editor.open`). `jobs/automation.job.json` passed 39 of 39
(`20261229-011859-71708-7a6e`): conformance 132 tests, 48 passed, 84 skipped, none failed. `Flood 20000` took 2.4 s with
the two console units alone (`20261229-012104-82640-0100`), and 13.9 s in the whole job, where runs on 0.35.0 took 3.4 to
14.1 s: the machine's load decides it, and 0.35.1's gain was not measured apart.

**Step 3** (2026-12-29). The console hook reports each `doBuild`, its reply and the debugger connection's close in the
queue of the console's lines; `Sources/Ide/BuildWatch.twin` makes the builds of them, and `IdeWebViewBackend` implements
`IaBuildModel`.
- **A build starts at its line `[BUILD] Starting...`**, not at its request: a busy compiler prints `ERROR: main thread is
  busy.` and never answers. That line is not taken for a procedure's output.
- **`BuildLogRule` is unchanged and has one user at a time**: under `--automation` `RelayEvents` no longer feeds it, so its
  log has no verdict of the relay's there.
- **A lost compiler is told by the debugger WebSocket's `close`**, after all that came on it. The page keeps one DAPSocket
  and connects it again for each compiler, so no new object is made.
- **A build LLVM refused in the exe** ends at `[BUILD] Executing` when it has a procedure: nothing after can change it.
- `phases` are `start` and `build`, or `start` and `clean`.
- **The checks**: `build-plain`, `build-errors`, `build-llvm`, `build-rab`, `build-rab-ends`, and two of them on
  tblaunch64, each with `tblaunch build`'s verdict on the same project. On `20261229-132308-48420-eef2` 44 of 46 units
  passed. `compile-load` had shared `compile`'s folder, and passed with its own (`20261229-132525-58280-a4bb`).
  **`conformance-2` fails** (both runs): the suite's build and clean are answered `licencePending`, since
  `build.test.mjs` waits for `compiler` alone and the licence comes up to 0.4 s after the settle (Measured, 4). Put to the
  library's session (2026-12-29); until its tag, those two cases have not passed on tblaunch. `relay-hold` 3 of 3
  (`20261229-132459-50404-68f9`), `ide-tree` 26 of 26 (`20261229-132652-71640-44fe`).
- **Not checked:** a DLL that cannot be deregistered (it needs a registration in HKLM), and a package's build.

**Step 4** (2026-12-29). `run.started` and `run.ended`, nothing withheld now but `console.input`.
- **`runAfterBuild`**: started right after `build.ended`, unless the build was refused; ended at `doBuild`'s reply, or
  with the compiler. From `run.ended` on a new `build.start` is taken.
- **`debug`** is told by the request, as decision 2 has it: a `continue` or `runCodeUnderCursor` sent while nothing
  executes. It starts at the next `started_execution` with a body and ends at the `stopped_execution` with one after the
  request's answer, which comes only as the run ends (PROTOCOL-verified.md, "Run control"). A break and a continue stay
  within the run. A `build.start` meanwhile is `refused`.
- **No `pid` and no `exitCode`**: the program runs in the compiler's process. No event for `console.execute`, nor for a
  form's preview (decision 5).
- **The checks**: `runs`, `runs-64` and `build-rab-stops` (a procedure stopped at an error, and one whose code does not
  compile), and the order of the events in `build-rab` and `build-rab-ends`. The whole job passed 48 of 49
  (`20261229-133102-45076-8acf`), conformance 132 tests, 51 passed, 80 skipped, 1 failed.
- **The failure is the suite's fixture**: the licence came in time in that run, the clean passed, and the build ended
  `ok` false with `[COMPILER] subroutine Main() not found.`: ConformanceDemo is a Standard EXE with no `Sub Main`. Put to
  the library's session with the licence's wait (2026-12-29).

**Step 5** (2026-12-29). Contract 72, tblaunch 72.0. On those sources `jobs/automation.job.json` passed 48 of 49 on BETA 1064
(`20261229-134544-77852-42a3`), the suite's build case failing for its fixture. On the final sources,
with the pin below and built with BETA 1064, `relay-hold` passed 3 of 3 (`20261229-135103-32720-d7fb`), `ide-tree` 26 of 26
(`20261229-135109-82604-e99b`) and `landing` 31 of 31 (`20261229-135154-90984-b59a`).
- **BETA 1067 came to the Desktop during a run** (13:36, `20261229-133531-74808-af2a`), and what names no install takes the
  newest. The automation checks and the conformance suite now name TB_BETA's, and `build.mjs` has `--beta <n>`, which
  that job gives. So do `relay-hold`, `ide-tree` and `landing` now;
  `install` and `release-check` as well.
- **`compiler.get`'s `addins`** went on giving the last compiler's after a restart, until the new one reported (from 63.0).
  `MainStarted` empties it.
- **The pin at tbIDEAutomation 0.37.0** (`cf315e5`; its sources differ from 0.36.1's in the version alone) fixes both
  faults of `build.test.mjs` and adds `afterbuild.test.mjs`, four `[RunAfterBuild]` cases, which hold the
  `llvm-cache` service. **On it `jobs/automation.job.json` passed 49 of 49** on BETA 1064
  (`20261229-134848-74720-f589`): conformance 137 tests, 57 passed, 80 skipped, none failed.

## How it is checked

- New units `build` and `build-64` in `jobs/automation.job.json`, through `lifecycle-check.mjs`: a build whose `output`
  exists and whose `log` equals `console.lines` between the same two lines; a clean; a failed build; a held exe; an LLVM
  build; a `[RunAfterBuild]` project's events in order; a second `build.start` refused; the compiler killed during a build
  (`test.killCompiler`); `build.start` with a dialog up answered `uiLocked`.
- The same projects through `tblaunch build`: the same verdict and the same output.
- The conformance suite's `build.test.mjs`: every case but the editor one (it needs `editor.*`) passes, and no case that
  passed on 70.0 fails.
- `relay-hold` 3 of 3, and `landing`, since `BuildLogRule` is shared with `build`.

## Done when

hello lists section 5.10's names; the units above pass in a run of the whole job; CONTRACT.md 2.8 has "The build model";
installed, tagged, and the library's session told so it can run its suite.
