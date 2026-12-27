# The compiler model (step 2 of plan/PLAN-pin-0.25.md)

A plan, written 2026-12-27. The owner took it, and its four decisions as recommended, the same day; step 1 is being
built. It rests on plan/PLAN-pin-0.25.md,
"Measured for the compiler model" (`jobs/automation-facts.job.json`, BETA 1064), and on tbIDEAutomation 0.25.0's
`IaProblems.twin` (`IaCompilerModel`, `IaCompilerViews`) and SPEC.md sections 3.6 and 5.9. It is a contract change
(proposed as **contract 63**): `ide --automation` serves more names, `compiler.get` fills members it left empty, and
its services rule changes.

## What a client gets

Under `--automation`, beside what 62 serves:

- `problems.get`: the Problems panel's rows in its order, the four counters, the filters, the compile's seq.
- `problems.setFilters {hints?, infos?}`, answered once the panel shows them.
- `compiler.get` with `services`, `licence`, `addins` and `addinsRoot` filled (62 gives their empty values).
- `compiler.restart {}` and `compiler.setTarget {target}`, each `{pid}` once the new compiler has compiled the project
  (for `nocompile`, once the Safe Mode compiler has started).
- The events `compiler.licence`, `compiler.services`, `compiler.crashed`, `compiler.restarted`, `compiler.safeMode`.
- `test.killCompiler {}` (SPEC.md section 5.17): `{pid}`, the main compiler ended as a crash ends it (decision 3).

`IaWithheld` is not needed for this model: every name of `IaCompilerViews` is served. The library serves
`compiler.get`'s pid, compiling state and lastCompile from the link (61) as now.

## Where each part comes from

Three sources, chosen so that tblaunch says what the page shows, and learns it from an event, never by asking the page
on a timer.

**1. The relay: the rows and counts.** The panel's rows are the latest `textDocument/publishDiagnostics` of each file
the page has a node for, in `compile`'s order (contract 19 and 20). tblaunch already builds exactly these for `compile`
(`Session.BuildRows`, `ConsoleText.OrderSameNamedFiles`), and `RelayEvents.Published` already decodes every publish of
the followed compiler. A new module, `Sources/Automation/ProblemStore.twin` (public names `Ps*`), keeps each file's
latest publish:
- fed from `RelayEvents.Published` for the followed (main) compiler only, under `--automation` only;
- a file counts once the fs tree names it (`CompileDone.IsKnownFile`), as the panel's node does;
- emptied when a new main compiler that is not a Safe Mode one starts: the page's `restartCompiler` clears the panel
  then, except into `nocompile`, when it keeps the dead compiler's rows;
- its rows in the panel's order: files by lower-cased base name (`Json.CompareUnits` of `LCase$`), a file whose name is
  held already going in before it, each file's diagnostics in the compiler's order. The library then orders files of
  one base name by full name (`IaCompilerViews.Ordered`), as `compile` does;
- a row's `file` is the publish's URI without `twinbasic:` (`/<project>/Sources/Zulu.twin`), as the link's
  `compile.ended` rows are; its severity is the LSP's, which is the panel's (measured).
`ProblemCounts` counts every row by severity, whatever the filters; `Problems` leaves out the severities the panel
hides (part 2). `ProblemsSeq` is the link's seq of its latest `compile.ended` (`IaCompilerLink.LastCompile`'s seq), 0
before any. Each publish that changes a file's rows, and each emptying, calls `IaServer.Changed "problems.get"`.

**2. The page, through a hook: the badges, the filters, the add-ins.** These are the page's own state, and two of them
(the filters before the first resync, the services badge in Safe Mode) differ from anything tblaunch could compute.
Under `--automation` only, `HostForm` adds one more document script (beside `PageHook`'s and `FileDrop`'s), from a new
`PageHook.AutomationHookSource`. In `main.htm`, once the page's connection manager has made the badges, it:
- observes `compilerStatusOuter` and `compilerLicenceOuter` (text, `title`, `class`) and the four counters' `class`
  (`statusUnselected`), as `experiments/automation-facts/facts.js` does;
- on each change, sends one JSON line to the host by a new host method, `HostApp.AutomationView`: `{services: {text,
  tooltip, state}, licence: {set, edition}, filters: {hints, infos}}`, `state` read from the classes (`servicesOK`
  operational, `servicesPARTIAL` limited, neither unavailable), `set` the page's `licenceIsSet`, `edition` the badge's
  text when set ("ULTIMATE EDITION"), else null; `hints` and `infos` true unless the counter is `statusUnselected`
  (which the page sets together with the panel's hide flags: before the first resync neither is set, and the panel
  shows everything, as measured);
- once a compiler's services first read operational, asks the add-ins (`root.getAddinsList`, root request 32) and
  sends `{addins: [names], root: commonFolderRootPath}` the same way (decision 2).
The host method stores what it is given, on the form's thread, and the backend calls `IaServer.Compiler`'s
`ServicesChanged` and `LicenceChanged` when those change, and `Changed "problems.get"` when the filters do. It reads
nothing of the licence but the badge: the key never passes (decision 1). `Services` and `LicenceSet` answer the latest
stored; before the hook's first message, services is unavailable with empty text, and the licence not set.
`AddinsRoot` is `commonFolderRootPath` and `addins\<arch>` below it, the folder root request 31 names (open point 1);
each add-in is `{name, file: "", loaded: true}`, since request 32 gives names alone.

**3. The page's commands: the actions.** The backend runs a command with `WebView.ExecuteScript
"executeIdeCommand('<id>')"` from the form's loop (`HostFiles.Later`, as `HostForm`'s `open-dropped` runs
`openProject`), and completes the request on an event tblaunch already sees:
- `SetProblemFilters`: `tbProblems_TurnShowHintsOn`/`Off` and `tbProblems_TurnShowInfosOn`/`Off`, each only where it
  changes something. The library answers once `ShowsHints` and `ShowsInfos` say so (the hook's next message) and the
  ui condition has held 100 ms.
- `RestartCompiler`: `tbCompiler_Restart` (`restartCompilerSafely`, which never counts toward Safe Mode: measured). The
  op completes, with the new pid, at the first settle of a main compiler other than the one running when it was asked
  (`RelayEvents`' settle tells `IdeAutomation`, a new `AutSettled`).
- `SetTarget`: `win32` and `win64` by `tbBuild_SwitchToWin32`/`Win64`, `nocompile` by the toolbar's list
  (`buildConfigSelector`'s value and its `onchange`, as `tb.ide.setTarget` does). It completes as a restart does, and
  `nocompile` at the Safe Mode compiler's start (`HostState`'s `safeMode`). A target already in force completes at once
  with the running compiler's pid.
- Each fails with `noProject` when no project is open, and `compilerDown` (with `{state}`) if the page goes to Safe Mode
  before the new compiler settles. The request's own `timeout` is the only limit.

**The events from `HostState` and the link.** `HostState.StartCompiler` and `EndCompiler`, and `RelayFeed`'s
`EndCompiler` (a compiler that exited by itself), already know each start, each end the page asked for and each crash:
- `compiler.restarted {pid, arch, why}` at each main compiler's start: `start` for the first, `crash` when the main
  compiler before it was lost, `target` when its arch or Safe Mode differs from the one before, else `request`;
- `compiler.crashed {pid, file: null, restarts}` when the main compiler exits with no end the page asked for;
  `restarts` is the count of crashes in a row since the last compiler that was not started after a crash (open point 2);
- `compiler.safeMode {}` when a Safe Mode compiler starts after a crash (`safeMode` with `crashed` true), not for
  `nocompile` asked on purpose, which SPEC.md does not count as giving up.
The backend lists the three in `Capabilities` and emits them with `IaServer.Emit`.

**`test.killCompiler`** ends the main compiler's process from the backend (`HostState`, by its pid, through its job),
as an outside kill did in the facts: the page sees a crash, restarts, and goes to Safe Mode at its usual count. It
answers `{pid}` of the compiler it ended; with none running, `compilerDown`.

## Decisions (the owner, 2026-12-27: each as recommended)

1. **The licence from the page's badge**, not from the compiler's push 250 in the relay. The badge is what the page
   shows, handles an expired key as the page does, and never carries the key; push 250 comes earlier but holds the key
   in its payload. Recommended: the badge.
2. **The add-ins asked once per compiler by the hook.** Request 32 is a query the page sends only when its Add-ins menu
   opens, so asking it adds one request to the traffic, which the tap shows. The other way is to report no add-ins
   until the page asks. Recommended: ask once per compiler, after its services read operational.
3. **`test.killCompiler` in this step.** It is what the crash events are checked with, here and in the library's suite,
   without a process outside the run. Recommended: yes.
4. **The services rule changes**: from contract 63, `compiler.get`'s services are the page's badge, which says
   operational in Safe Mode once the compiler's four connections are open, where 62 says unavailable.

## Open points, measured as the step is built

1. `addinsRoot`: whether the compiler loads add-ins from `addins\<arch>` under the folder request 31 names, or from that
   folder itself. A unit added to `automation-facts` that lists the folder settles it.
2. `compiler.crashed`'s `restarts`: SPEC.md does not say what it counts. The plan's reading (crashes in a row) is put to
   the library's session; its answer decides, and may change SPEC.md's wording.
3. File > Close Project and Open Project empty the panel; the store empties at the next main compiler's start, which a
   project change brings. Not measured: whether the rows go at the close itself. It matters for the project model.

## The work, in steps

Each step builds, keeps `automation` passing, and is committed at the owner's word; contract 63 lands with the last.

1. **The store and the rows.** `ProblemStore`, fed from `RelayEvents`; `IdeWebViewBackend` implements `IaCompilerModel`
   with `Problems`, `ProblemCounts`, `ProblemsSeq`, and the rest as today (services and licence as 62 has them, filters
   both shown). `CompilerGet` and its case in `Handle` go: the library serves `compiler.get` from the model.
2. **The page hook.** `PageHook.AutomationHookSource`, `HostApp.AutomationView`, the stored view, `Services`,
   `LicenceSet`, the filters, the add-ins; `LicenceChanged`, `ServicesChanged`, `Changed "problems.get"`.
3. **The actions.** `SetProblemFilters`, `RestartCompiler`, `SetTarget`, and `RelayEvents`' settle told to
   `IdeAutomation`.
4. **The events and `test.killCompiler`.** `compiler.restarted`, `compiler.crashed`, `compiler.safeMode`, listed and
   raised; `test.killCompiler` served.
5. **Contract 63.** CONTRACT.md 2.8 ("The automation channel": what is served, the services rule, the events),
   CHANGELOG, a NOTES.md section, the version, WIP.md.

## How it is checked

From job files only. New cases in `experiments/automation/lifecycle-check.mjs`, each a unit of `jobs/automation.job.json`
on `projects/problems-facts` (the rows and counts the facts measured):
- `problems`: `problems.get`'s rows in the order `alpha.twin`, `Other.twin`, `Startup.twin`, `Zulu.twin`, with the
  positions and codes of the facts, counts 7, 3, 1, 1; `problems.setFilters` both ways, the rows following (10 rows
  with hints and infos off, 12 with both on); `problems.get`'s version growing with each change.
- `compiler`: `compiler.get` after ready: services operational with the page's tooltip, the licence set with an
  edition on a machine with a key (the edition's text only is written, never the key), the add-ins' names.
- `restart`: `compiler.restart` three times: each `{pid}` a new compiler's, `compiler.restarted` with `why: "request"`,
  `compile.ended` before each answer, no `compiler.safeMode`.
- `target`: `compiler.setTarget` win64, nocompile, win32: arch win64 then win32, `why: "target"`, state `safeMode` after
  `nocompile` with no `compiler.safeMode` event, and the rows kept through it.
- `crash` and `crash-load` (holding `system-load`): `test.killCompiler` until Safe Mode: `compiler.crashed` each time,
  `compiler.restarted` with `why: "crash"`, and `compiler.safeMode` at the page's count (the third crash in the facts).
- `conformance`: the whole suite with none failed; the problems and compiler cases that need `project.get` skip until
  the project model (the library's `--files problems` narrows a run).
`relay-hold` 3 of 3, and `automation-facts` again (its scripts do not use the pipe, so nothing in them changes).

## Done when

tblaunch 63.0 built, `automation` with no unit failed and the new units passing, conformance with none failed, and
installed and tagged at the owner's word.
