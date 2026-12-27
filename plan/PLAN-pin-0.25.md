# Moving the tbIDEAutomation pin from 0.17.0 to 0.25.0

A plan, written 2026-12-27. It was first written for 0.22.0. The owner took step 1 as contract 62, then moved the pin to
0.23.0 and, once the library had answered both asks below, to 0.25.0. Step 1 is built as tblaunch 62.0; the later steps
are not built. tblaunch 61.0 was pinned at the library's tag `0.17.0` (`787eb63`). `0.25.0` (`5bc6c1d`) is the newest
tag on its origin. This file says what the versions between them change for tblaunch, and splits the move into steps,
each a step of its own at the owner's word.

## What 0.18.0 to 0.25.0 change

Read from `git diff 0.17.0 0.25.0` in the library, at `src/tbIDEAutomation/`. 0.24.0 and 0.25.0 are below the list.

- **Six new sources**, each a domain served over a model the backend implements beside `IaIdeBackend`:
  - `IaProject.twin` (0.18.0): `IaProjectModel`, for `project.*` and `explorer.*`, `ide.setProjectOpens` and
    projectOpens "hold". It also holds `IaOperation`, which the other models use for their long actions.
  - `IaEditor.twin` (0.18.0): `IaEditorModel`, for `editor.*` and `language.*` (decision 26: an editor text's version
    is the file's own).
  - `IaProblems.twin` (0.20.0): `IaCompilerModel`, for `problems.get`, `problems.setFilters`, `compiler.get`,
    `compiler.restart`, `compiler.setTarget`, `compiler.licence` and `compiler.services`.
  - `IaCapture.twin` (0.22.0): `IaCaptureModel`, for `capture.raster` and `capture.text`, plus `capture.vector`,
    `capture.window` and a transparent background when the backend lists those tokens.
  - `IaBuild.twin` (0.23.0): `IaBuildModel`, for `build.start`, `build.get`, and the events `build.started`,
    `build.ended`, `run.started` and `run.ended`, which the backend raises through `IaServer.Builds`. The library
    refuses `build.start` itself when the UI is locked, the licence is pending, or (with `IaCompilerModel`) the
    compiler is down.
  - `IaConsole.twin` (0.23.0): `IaConsoleModel`, for `console.*`. The library keeps the lines; the backend adds,
    appends and clears them through `IaServer.Console`.
- **`IaServer`** builds each domain only when the backend implements its model (`TypeOf mBackend Is ...`).
  - It lists every one of the domain's names in hello, whatever the backend can actually do (`AddServed` over each
    domain's `Methods()`).
  - With a compiler link set, it now lists `compile.started` and `compile.ended` itself.
  - Names the backend also lists are dropped as duplicates, so our list does no harm.
  - `configure` with projectOpens "hold" is now answered `unsupported` unless `projectOpens.hold` is served. Under
    0.17.0 configure took the member, and our backend left it out of `applied`.
- **`IaCompiler.twin`**: only its header changes. A hold takes effect once the server runs the request, which is
  after `ready`. That is what 61.0's `hold` case already does: it holds fs `ReadFileContent`.
- **`IaBackend.twin`** (only its header), **`IaLibrary.twin`** (the version) and the library's `Settings`.
- **Not in the library's code:** `compiler.crashed`, `compiler.restarted` and `compiler.safeMode` are in
  `IaCatalogue.twin` and SPEC.md section 5.9, but nothing in the library raises them. They are the backend's to raise
  and list.
- **0.24.0** adds `IaDebugger.twin`: `IaDebuggerModel`, for `debugger.*` (the panels, watches, breakpoints,
  `setValue`, `evaluate`, hover, the error panel, the memory pane). The library now gives `ide.get` a `version`, the
  count of the ide view's changes, so tblaunch's `ide.get` gains that member.
- **0.25.0** answers both asks below: `IaWithheld` (`IaBackend.twin`), and the suite's `{project}` placeholder. A
  file whose IDE cannot be set up now skips or fails each case on its own, instead of failing all of them.

## What tblaunch has for each model

- **IaCompilerModel.** The relay sees every `textDocument/publishDiagnostics`, and the link's rounds already end on
  them (PROTOCOL-verified.md section 7: one per source file, with per-file counts). `HostState` knows the main
  compiler's pid, its arch and Safe Mode. Four things were not known; `jobs/automation-facts.job.json` measured them
  (below, "Measured for the compiler model").
- **IaProjectModel.** `project.get`, `project.files` and `project.readFile` could be read from the relay's fs traffic
  (`DownloadFolderStructure`, `ReadFileContent`) and root `LoadProject`'s reply. Open, close, save, import, export and
  the explorer need the page intercepted (WIP.md, Next 2: "`io` beyond the file tree").
- **IaEditorModel.** Everything in it is the page's Monaco: it needs the page hooked (`PageHook.twin`) for every
  member.
- **IaCaptureModel.** `capture.raster` could come from the WebView2's own capture, or from the screenshot modules
  tblaunch takes from the documentation repository. `capture.text` reads text from the element tree, which tblaunch
  does not serve.
- **IaBuildModel.** The relay sees a build's requests and the debugger channel's `compilationStarted` and
  `setBuildProgress`, and `--buildAndExit32/64` already knows a build's end and the exe it wrote. Starting a build "as
  its Build button would" needs the page asked, which `ide --control` and the runner already do. The run events need
  the program's start and end, which tblaunch sees as a child of the compiler.
- **IaConsoleModel.** The debugger channel's `output` and `clearDebugConsole` events are the console's lines and
  clears, all in the relay. `console.execute`, the timestamps toggle and the input box are the page's.

## Measured for the compiler model

`jobs/automation-facts.job.json` (0.11, BETA 1064, tblaunch built from 62.0's sources): every unit passed in
`20261227-200429-19548-09b8`, and `problems-32` and `status-32` again in `20261227-201723-84912-5ea1`, with the panel's
hide flags, the add-ins and the licence push added (the first run's add-ins call lacked `awaitPromise`). The scripts are
`experiments/automation-facts/facts.mjs` and `facts.js`; the project is `projects/problems-facts` (diag-load's three
files and `alpha.twin` and `Zulu.twin`, 12 problems in 4 files). Where a fact names the page's code it is BETA 1064's
`ide/main.js`, by member name.

- **The rows' order** is `compile`'s (CONTRACT.md 2.1, contract 20): files by lower-cased base name (`alpha.twin`,
  `Other.twin`, `Startup.twin`, `Zulu.twin`, where code units would put `alpha` last), each file's rows in the compiler's
  order (at one position, `Startup.twin`'s hint TB0003 before its info TB0016). The panel's severities are the LSP's, as
  `IaProblem`'s are: 1 error, 2 warning, 3 info, 4 hint. The four counters (`statusErrorsDiv` and the others) count every
  problem whatever the filters (7, 3, 1, 1 in all seven filter states), as `IaProblemCounts` says, and agree with the
  relay's `settled` (12 problems, 4 files). The rows survive `tbCompiler_Restart`.
- **The filters** are the page's global `problemsPanelOptions` (`showErrors`, `showWarnings`, `showHints`, `showInfos`;
  hints and infos off by default). The commands `tbProblems_TurnShowHintsOn`/`Off` and `tbProblems_TurnShowInfosOn`/`Off`
  (and `Toggle`) set it and call `resyncProblemsPanelOptions`, which sets the panel's `hideGroup1` to `hideGroup4`
  (`showHints` hides severity 4, `showInfos` severity 3) and the counters' `statusUnselected` class. **Until the first
  resync the panel hides nothing**: right after the first settle all four severities were shown while the options said
  hints and infos off. So `ShowsHints` and `ShowsInfos` read the panel's flags, not the options. The options are saved in
  the project's meta state (`saveProjectMetaState`, every 5 s, member `problemsPanelOptions`), which reaches tblaunch as
  `SaveProjectMetaState` and `IdeSettings`' `ProjectState`, and `restoreProjectState` applies them when a project
  loads. The meta state loads some time after the first settle: in the first run it had not (`projectMetaStateLoaded`
  false, nothing saved), in the second it had and held the four flags. A restart keeps the filters.
- **The licence** is the badge `compilerLicence`: "tB Licence: NOT READY" until the compiler's push 250
  (`KeyValidationResult`, PROTOCOL-client.md: `i32` result, then the key), then "ULTIMATE EDITION" and the like, with the
  page's `licenceIsSet` and `g_LicenceKeyResult` (result 2 here). The push came 0.5 to 5 s after the first settle. A
  compiler ended before it sends it never does: restarted every 1.5 s, the badge stayed NOT READY for 9.7 s. A restart
  does not reset the badge. So `LicenceSet` and `LicenceChanged` come best from push 250 in the relay, its result decoded
  and the key never logged; without a key the page sets COMMUNITY only on a debugger path.
- **The services badge** is `compilerStatus` ("tB Services: OPERATIONAL", "LIMITED" or "UNAVAILABLE", the page's
  localized `{%GeneralStatus...}`), classed `servicesOK`, `servicesPARTIAL` or neither, with the tooltip
  `compilerStatusOuter.title`: four lines `COMPILER`, `FS`, `LSP`, `DEBUGGER`, each "OPERATIONAL", "Not initialized",
  "Connecting", "Disconnecting", "Disconnected" or "Error occured" (`connectionStateChanged`, `getConnectionState`). At
  the start it goes UNAVAILABLE, LIMITED as each connection opens, then OPERATIONAL with all four, and through a restart
  LIMITED, UNAVAILABLE, LIMITED, OPERATIONAL again. **A Safe Mode compiler's badge is OPERATIONAL** once its four
  connections are open, where tblaunch's `Services` answers unavailable in Safe Mode today: step 2 takes the page's word.
- **The add-ins** are root request 32 (`AddinsStateList`, `root.getAddinsList`): `[{name}]` and nothing more, five names
  here (ICO Editor, Hex Editor, GlobalSearchAddIn AddIn, Diff Compare, Data Explorer). The folder is the page's
  `commonFolderRootPath` (the private `%APPDATA%\twinBASIC\` under the runner) and `addins\<arch>` below it, which root
  request 31 sends. Nothing gives an add-in's file or why one did not load: `IaAddinInfo`'s `File` stays empty, each
  listed add-in is `Loaded`, and none has an error.
- **A restart** is the command `tbCompiler_Restart` (`restartCompilerSafely`): the page ends the compiler (the relay's
  `compilerEnded` "the page ends it"), empties `autoRestartHistory`, and starts a new one; the events are
  `compilerEnded`, `compiler`, `done`, `settled`, 1.4 to 1.7 s from the command to the settle (to 2.7 s under
  `system-load`). Five in a row, 8 s in all, gave no Safe Mode, with and without load. `RestartCompiler` completes on the
  new compiler's first `settled`.
- **A change of target** is the command `tbBuild_SwitchToWin64` or `tbBuild_SwitchToWin32`, or the toolbar's list
  (`buildConfigSelector`'s value and a `change` event, `tb.ide.setTarget`); each gives the same events as a restart, with
  the other arch's stub (`twinBASIC_win64_noDEP`), 1.4 to 1.7 s to the settle. `nocompile` gives `compilerEnded`,
  `safeMode` (crashed false) and the Safe Mode compiler's `compiler`, in 361 ms and with no settle; from `nocompile`
  back to win32 settles as any change does. `SetTarget "nocompile"` completes on the `compiler` event after `safeMode`.
- **A crash** (the compiler ended from outside, by its pid): `compilerEnded` "its last connection closed, and it has
  exited" 0.6 s later, then the page's own restart (`compiler`, `done`, `settled`, 1.8 to 2 s from the kill).
  `autoRestartHistory` holds one entry from the page's first connection and gains one each crash; at four within 60 s
  the page goes to Safe Mode, so here at the third crash: the relay's `safeMode` (crashed true) came before the dead
  compiler's `compilerEnded`, and the page then asked to end that dead pid. After Safe Mode the history is empty. These
  are the events step 2 raises as `compiler.crashed`, `compiler.restarted` and `compiler.safeMode`.

## Two things asked of the library, both answered in 0.25.0

Sent to tbIDEAutomation's session on 2026-12-27, at the owner's word. Its answers, in 0.25.0:

- **Ask 1:** a backend implements `IaWithheld` beside `IaIdeBackend`. Its `Withheld()` returns the method and event
  names of the library's domains it does not serve yet. Each is left out of hello, a request for it is `unsupported`
  naming it, and no such event is sent. The server's own names (configure, subscribe, quit, `ide.get`, `wait.*`, the
  private clipboard's, the tap's) cannot be withheld.
- **Ask 2:** the args template may hold `{project}`. tblaunch's (`experiments/automation/conformance.mjs`) is
  `["ide", "{project}", "--automation", "{pipe}", "--profile", "{profile}"]`, and the argument is dropped when a case
  gives no project.

The asks as sent:

1. **A backend that serves part of a model.** Every model lists all of its names in hello. A backend that implements
   `IaCompilerModel` but cannot restart its compiler still lists `compiler.restart`, answers it `unsupported`, and its
   conformance case runs and fails. `IaCaptureModel` already narrows by tokens the backend lists. The same for the
   other models would let tblaunch grow each model one step at a time: the console's lines from the relay before
   `console.execute`, say. The alternative is a step that serves a whole model at once.
2. **Where the suite puts the project.** `test/conformance/lib/ide.mjs`'s `startIde` puts the project in front of the
   whole command line (`args.unshift(project)`). For tblaunch that gives `tblaunch <project> ide --automation ...`,
   where `ide <project> --automation ...` is wanted. A `{project}` placeholder in the args template would do. This
   matters only once tblaunch lists `project.get` and `project.files`: every problems, project and editor case skips
   without them.

## Steps

### Step 1: the pin alone (no model implemented)

**Contract 62** (the owner, 2026-12-27; built as tblaunch 62.0). hello's capabilities stay as they are, and hello does
not report the library's version. What a client can see change: projectOpens "hold" in configure is answered
`unsupported` instead of being left out of `applied` (`ide.setProjectOpens` was not served before and is not now), and
`ide.get` has `version`.

The changes:
- `modules/tbIDEAutomation` checked out at `0.25.0`. `AutomationLib.IA_LIBRARY_WANTED` set to `"0.25.0"`. Commit both
  with the gitlink.
- `src/launcher/tBLaunch.json`: add `IaProject.twin`, `IaEditor.twin`, `IaProblems.twin`, `IaCapture.twin`,
  `IaBuild.twin`, `IaConsole.twin` and `IaDebugger.twin` under `Sources/tbIDEAutomation/`. They are needed even with
  no model implemented, because `IaServer` names their classes.
- `IdeWebViewBackend.Capabilities`: drop `compile.started` and `compile.ended`, which are the library's with a link
  from 0.20.0. Keep `compiler.get` and the three test names.
- `experiments/automation/conformance.mjs`: `{project}` after `ide` in the args template.
- topics/Building.md, "The IDE automation library": "19 sources" becomes 26, and the tag list gains 0.25.0.
- CONTRACT.md 2.8, "The automation channel": the library's version, projectOpens "hold" and `ide.get`'s version. Add a
  CHANGELOG section and a NOTES.md section.

How it is checked, from job files only:
- `automation`: every unit passes, `compile`, `compile-load` and `hold` included. In the conformance suite, the same 38
  cases pass as on 61.0, the private clipboard's skip, and every case of the new domains skips, since tblaunch
  implements none of their models. Before 0.25.0 those cases failed instead: on 0.22.0
  (`20261227-180622-51396-90da`) 30 of them, on 0.23.0 (`20261227-190122-81856-e322`) 41, each `connect ENOENT` on the
  pipe, because the suite started `tblaunch <folder> ide ...`.
- `relay-hold` 3 of 3.
- `build.mjs` refuses a submodule at another tag (`tools/ia-library.test.mjs` already covers this).

### Step 2: the compiler model (a contract of its own)

Its facts are measured ("Measured for the compiler model", above). The step:

- `IdeWebViewBackend` implements `IaCompilerModel`. Its `CompilerGet` goes, because the library serves
  `compiler.get` from the model and takes the pid, the compiling state and lastCompile from the link.
  - `Services` takes the page's badge: its text, its state from the classes, and its tooltip. That changes today's
    rule, which answers unavailable in Safe Mode, where the page says operational.
  - The rows and counts come from a store that `RelayFeed` fills from `publishDiagnostics`, each file's latest publish
    as `compile`'s rows are (contract 19), in `compile`'s order. The filters are read from the panel's hide flags and
    set through the `tbProblems_TurnShow*` commands.
  - The licence comes from push 250 in the relay, the key never logged; the add-ins from root request 32's answer, as
    names alone.
  - The backend calls `IaServer.Changed "problems.get"` when the rows or the filters change.
- `compiler.crashed`, `compiler.restarted` and `compiler.safeMode` are raised from what `HostState` and the relay
  already see (a main compiler ended by itself, started, Safe Mode), and listed by the backend.
- `compiler.restart` is `tbCompiler_Restart`, and `compiler.setTarget` the toolbar's list, each completed on the new
  compiler's first `settled` (for `nocompile`, its `compiler` event). Whatever a step cannot serve yet, the backend
  withholds through `IaWithheld`.

How it is checked: new cases in `lifecycle-check.mjs` (problems against a project with known errors, from
`projects/`, and the crash and Safe Mode events), compared with the wire as `webview-ide`'s `s4b` units were. The
library's problems cases skip until the project model serves `project.get` and `project.files`.

### Later, each its own step and contract

- **The console model**, its lines from the relay's `output` and `clearDebugConsole`, with `console.execute` and the
  input box withheld until they are reached through the page.
- **The build model**: `build.started`/`build.ended` and the run events from what the relay and `HostState` see,
  `build.start` through the page.
- **The project model**: read-only first (`project.get`, `project.files`, `project.readFile` from the relay, the rest
  withheld). Then the page's open, save, import and export, which is WIP.md's "`io` beyond the file tree". This step
  makes the library's problems and project cases run.
- **The editor model**, over the page's Monaco.
- **The debugger model**, over the relay's debugger channel and the page's panels.
- **The capture model**: `capture.raster` first. `capture.text` waits for an element tree.

## Done when

Step 1: tblaunch built against 0.25.0, `automation` with no case failed, and installed and tagged at the owner's word.
The later steps each have their own "done when" when they are planned in full.
