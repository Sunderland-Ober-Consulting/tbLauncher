# The compiler model (step 2 of plan/PLAN-pin-0.25.md)

A plan, written 2026-12-27. The owner took it, and its four decisions as recommended, the same day. **Steps 1 to 3 are
built and committed** (`8eec1a0`, `b1f2804`, `bb2a880`), step 4 too (`d8d814e`; "Built so far", below), and **step 5
lands contract 63** as tblaunch 63.0 (CONTRACT.md 2.8, "The compiler model"; CHANGELOG.md). Nothing of it is installed: `out/launcher/` is still 62.0. It rests on plan/PLAN-pin-0.25.md,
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
- `RestartCompiler`: `tbCompiler_Restart` (`restartCompilerSafely`, which never counts toward Safe Mode: measured).
- `SetTarget`: every target by the toolbar's list (`buildConfigSelector`'s value and its `onchange`, as
  `tbBuild_SwitchToWin32`/`Win64` and the page's own crash loop set it), since a command can be lost in a modal state
  such as Safe Mode's box (as built: the first build sent `tbBuild_SwitchToWin32` and it was lost). A target already in
  force completes at once with the running compiler's pid.
- **Completion, as built.** One action at a time. A restart or a change of target to win32 or win64 completes when
  both have come: tblaunch's own settle of a main compiler other than the one running when it was asked (`RelayEvents`'
  `Settle` calls `IdeAutomation.AutSettled`), and the link's end of a round of it since the request
  (`IaCompilerLink.MainPid`, `Compiling`, `LastEndedMs`, checked after each of the link's ticks: `RelayFeed`'s `TickProc`
  calls `IdeAutomation.AutLinkTicked`). So the client has its `compile.ended` first and `compiler.get` says idle. Where
  a Safe Mode compiler is wanted (`nocompile`, or a restart in Safe Mode) it completes when the page hook's services
  badge first reads operational for that compiler (`HostState`'s Safe Mode start calls `IdeAutomation.AutSafeMode`,
  then `PageView` calls `SafeLoaded`): its start is too early, since the page is still loading the project into it, and
  a request sent then was lost (as built).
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
2. `compiler.crashed`'s `restarts`: SPEC.md did not say what it counts. The plan's reading (crashes in a row) was put to
   the library's session; **answered 2026-12-28** (the owner's word, SPEC.md 3.6, "Crashes and health", tbIDEAutomation
   0.33.0): the crashes the IDE counts towards Safe Mode, this one included, by the IDE's own rule (on BETA 1064 crashes
   within 60 s). Quick crashes give the same 1, 2, 3; a crash more than 60 s after the last gives 1, where tblaunch 63.0
   to 65.0 give the next number. **Built in contract 66**, by the page's rule rather than read from the page's history
   (NOTES.md, "`compiler.crashed`'s `restarts` is the page's count", which says why), checked by `crash-gap`.
3. File > Close Project and Open Project empty the panel; the store empties at the next main compiler's start, which a
   project change brings. Whether the rows go at the close itself was not measured
   then; **they do** (2026-12-29, plan/PLAN-project-model.md, "Measured", 4).

## Built so far

Each step's commit, its check, and what building it found. The source is `src/launcher/Sources/`.

- **Step 1** (`8eec1a0`): `Automation/ProblemStore.twin` (fed from `RelayEvents.Published` for the followed compiler,
  emptied by `HostState.StartCompiler`'s `PsMainStarted` unless into Safe Mode); `IdeWebViewBackend` (in
  `Ide/IdeAutomation.twin`) implements `IaCompilerModel` and `IaWithheld`; its own `CompilerGet` went. Check: the
  `problems` unit of `jobs/automation.job.json`; automation 14 of 14 (`20261227-203729-61824-6dce`).
- **Step 2** (`b1f2804`): `PageHook.AutomationHookSource`, added by `HostForm.WebView_Ready` under `--automation`;
  `HostApp.AutomationView` (section H, tblaunch's own) hands each line to `IdeAutomation.AutPageView` through
  `HostFiles.Later`; `IdeWebViewBackend.PageView` keeps it and raises `ServicesChanged`, `LicenceChanged`,
  `Changed "problems.get"` and `Changed "compiler.get"`. Check: the `compiler` unit; automation 15 of 15
  (`20261227-210742-40284-172f`). **Found:** the hook's first build called `.catch()` on what the host method returned,
  and from then on the page's own host calls were not answered: it stalled after `GetIDESetting("LICENCEAGREEMENTV3")`
  and never started a compiler. The hook now does nothing with the call's result, and uses the page's own
  `window.hostAppObject` (whose `typeof` can be `function`), waiting for the next change until the page has it. On a
  failure `lifecycle-check.mjs` prints the IDE log's last 40 lines, which is how this was found.
- **Step 3** (`bb2a880`): `IaCompilerModel_SetProblemFilters`, `_RestartCompiler`, `_SetTarget`, with `PageCommand`
  and `HostForm`'s `automation-script` (`WebView.ExecuteScript` from the message loop); `Withheld` returns Nothing.
  Check: `problems` (setFilters three ways), `restart` and `target` units; automation 17 of 17
  (`20261227-212633-48972-8a06`), conformance 38 passed, 50 skipped, none failed. **Found:** the completion rules above
  ("Completion, as built").
- **Step 4** (`d8d814e`): `HostState.MainLost` reports a main compiler gone without the page ending it, once per pid, from
  whichever sees it first: the page starting the next (`StartCompiler` with `mainPid <> 0`), the page ending one already
  gone (`EndCompiler`), or `RelayFeed`'s `GoneTick` (in the facts the exit check sees it 0.6 s after the kill, before
  the page's restart; at the third crash the Safe Mode compiler starts first). `StartCompiler` works out
  `compiler.restarted`'s why (`start`, `crash` after a lost one, `target` when arch or Safe Mode differs, else
  `request`) and raises `compiler.safeMode` for a Safe Mode start whose why is `crash`. `restarts` counts the crashes in
  a row, reset by a start that is not after a crash. `IdeAutomation.AutCompilerCrashed`, `AutCompilerRestarted`,
  `AutCompilerSafeMode` emit them; the backend lists them and `test.killCompiler`, which `HostState.KillMain` serves by
  `TerminateProcess` of the process alone (its job, relay and `mainPid` stay, as an outside kill leaves them). Check:
  the new `crash` and `crash-load` units, and `restart` and `target` checking the why; automation 19 of 19
  (`20261227-214234-70904-8af6`), conformance 88 tests, 38 passed, 50 skipped, none failed. Safe Mode came at the third
  kill in both, `restarts` 1, 2, 3. Open point 2 stands: the reading (crashes in a row) is still to be put to the
  library's session.

## Step 4, as it was planned

What is there to build on, by name:
- `HostState.StartCompiler`'s `IsMain` block: it sees each main compiler start; `mainPid <> 0` at a main start means the
  page lost the last one (it sets `lastLostMs`); `EndCompiler` (the page's `taskkill`) sets `mainPid = 0`; `mainArch`
  and `mainSafe` are the last one's; the Safe Mode branch computes `crashed` and calls `IdeAutomation.AutSafeMode`.
- `IdeAutomation`'s module entries (`AutSettled`, `AutSafeMode`, `AutLinkTicked`, `AutPageView`, `AutChanged`) and the
  backend's `Server` (`IaServer.Emit` for an event).

The events, from `HostState.StartCompiler` (through new `IdeAutomation` entries), each emitted with `IaServer.Emit`
and listed in `IdeWebViewBackend.Capabilities`:
- `compiler.crashed {pid, file: null, restarts}` at a main start that finds `mainPid <> 0` (the last one lost), with the
  lost one's pid, before `compiler.restarted`. In the facts the page starts the next compiler before tblaunch's own
  exit check of the dead one (`RelayFeed`'s `GoneTick`, every 250 ms), so the start is where tblaunch first knows.
  `restarts`: crashes in a row since a compiler not started after a crash (open point 2).
- `compiler.restarted {pid, arch, why}` at every main start: `start` for the first, `crash` after a lost one, `target`
  when arch or Safe Mode differs from the last one's, else `request`.
- `compiler.safeMode {}` in the Safe Mode branch when `crashed` is true.

`test.killCompiler {}` (SPEC.md 5.17, an action): served in `IdeWebViewBackend`'s `Handle` and listed. It ends the main
compiler's process as a crash does, so not through `HostState.EndCompiler` (which marks it ended by the page and would
hide the crash): a new `HostState` member that terminates the process by its pid and leaves `mainPid` as it is. It
answers `{pid}` once the process has ended; `compilerDown` with no main compiler running.

The checks to add to `experiments/automation/lifecycle-check.mjs` and `jobs/automation.job.json`:
- `crash` and `crash-load` (holding `system-load`): `test.killCompiler` until `compiler.safeMode`: each kill gives
  `compiler.crashed` with its pid, then `compiler.restarted` with `why: "crash"`; Safe Mode at the page's count (the
  third kill in the facts, since the page's first connection counts once); `compiler.get` then `safeMode`.
- `restart`: each `compiler.restarted` has `why: "request"`; `target`: `why: "target"`; the first compiler's
  `compiler.restarted` after subscribing early is `why: "start"` (subscribe before ready catches it).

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
5. **Contract 63.** CONTRACT.md 2.8 ("The automation channel": what is served, the services rule, the events,
   `test.killCompiler`), CHANGELOG, the NOTES.md section "Contract 63" completed, the version (topics/Building.md has
   the rules), WIP.md. Then the install and its tag, each the owner's word.

Steps 1 to 4 are done (above, "Built so far"); step 5 is the commit of tblaunch 63.0.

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
