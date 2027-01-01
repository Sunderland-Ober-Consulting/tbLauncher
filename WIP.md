# tbLauncher: working notes

tbLauncher is `tblaunch`, a launcher for twinBASIC written in twinBASIC. It compiles, builds and runs a project with no IDE
(`compile`, `build`, `run`), keeps a compiler open for edits (`serve`), and hosts the IDE's page itself (`ide`), with a relay
that decodes the traffic between the page and the compiler, a script runner and a control channel. This repository holds its
sources, its contract, and the notes on the protocol between the twinBASIC IDE and its compiler that it is built on.

## Which file to open

This file is the contract: what every session follows before it touches anything. The notes that only one kind of work
needs are in `topics/`, and **none of them is loaded automatically**: open the one for the work at hand. `CLAUDE.md` is
not committed: it holds the one line `@WIP.md`, so that Claude Code reads this file.

| About to | Read first |
|---|---|
| use tblaunch, or change its command line, its JSON, an exit code or a phase | [src/launcher/CONTRACT.md](src/launcher/CONTRACT.md) --- the contract, its `## Versions` newest first |
| build or install tblaunch, change its version, or make a release | [topics/Building.md](topics/Building.md) |
| run a job, or change a job file | [topics/Lanes.md](topics/Lanes.md) |
| work on the protocol between the IDE and the compiler | [topics/Protocol.md](topics/Protocol.md) |
| change what tblaunch shares with the twinBASIC documentation repository | [topics/Docs-Repo.md](topics/Docs-Repo.md) |
| a new twinBASIC BETA has been installed | [topics/Betas.md](topics/Betas.md) |
| change how tblaunch ends a stuck stage, or how it reads Safe Mode | [topics/Liveness.md](topics/Liveness.md) |
| find why a step was taken | [src/launcher/NOTES.md](src/launcher/NOTES.md) --- the evidence and design of each step, newest at the end; find a section by its heading |

The rule that decides where a new note belongs: **this file holds what every session must follow.** A rule only one kind
of work needs goes in the topic that work opens first. The reason for a rule, and a measurement that still decides
something, go in a topic or in NOTES.md. History goes nowhere: git keeps it. What a version changed goes in
[src/launcher/CHANGELOG.md](src/launcher/CHANGELOG.md).

## Status

- **tblaunch 88.0, contract 88**, installed in `out/launcher/` from `29f5079` (2027-01-01; tagged `88.0`, as every version
  from 57.1 is; `jobs/install.job.json`, `20270101-192838-56312-e8cc`, compiled with BETA 1067), with tbIDEAutomation 0.59.2 (`7385d62`) compiled in, its windowed `twinBASIC.exe`
  copied into the owner's IDE copies (`twinBASIC_IDE_BETA_1063_tblaunch`, `..._1064_tblaunch`). Checked against
  twinBASIC BETAs up to 1067; 1010 is the oldest it accepts. `out/launcher/tblaunch-1.exe` is a stray 57.1 copy of
  unknown origin, left alone.
- **Contract 58 is `ide <folder>`**, the IDE on an exported project folder, each save written back
  ([plan/PLAN-ide-tree.md](plan/PLAN-ide-tree.md): the decisions, "Measured", and the design; CONTRACT.md section 2.8;
  `Sources/Ide/IdeTree.twin`). `jobs/ide-tree.job.json` (0.12) passed 15 of 15 (`20261227-160909-86520-f466`), with a
  file added and one deleted and a Save As among its cases; the Save As case found the work folder kept after a Save
  As, fixed in 60.1 (`IdeTree`'s `begun`; NOTES.md, "`ide <folder>`: a file added and one deleted, and a Save As").
  `jobs/ide-tree-facts.job.json` holds the measurements it rests on.
- **The automation channel, `ide --automation <name> --profile <dir>`** (contract 59, completed in 60; CONTRACT.md 2.8,
  "The automation channel"; `Sources/Ide/IdeAutomation.twin`; NOTES.md, "Contract 59" and "Contract 60"): tbIDEAutomation's
  protocol served by the library over tblaunch's WebView backend. It serves the lifecycle (`hello`, `configure`, `ready`,
  `quit`, `exiting`, with `exiting {why: "commandLine"}` for a mistake in a command line that names a good pipe), `ready`
  after the project's file tree when a project is given (exit 3 when its compiler cannot start), configure's
  `onDisconnect`, `registry` (the IDE's settings in the client's tree, through `IdeSettings`) and `window` (not `scale`),
  and `wait.idle` for `ui` and `io`. On 60.0 `jobs/automation.job.json` passed 10 of 10 (`20261227-154658-75588-1684`),
  the library's conformance suite 39 of 39 with none skipped; `landing` 30 of 31, its `3-run` passing run again alone (a
  docs sample's `.SetFocus` on the private desktop, NOTES.md "Contract 60").
- **Contract 61 is the compiler link, installed as 61.0** (CONTRACT.md 2.8, "The compiler link";
  `Sources/Automation/RelayFeed.twin`; NOTES.md, "Contract 61"; plan/PLAN-relayfeed.md): under `--automation` the library's
  `IaCompilerLink` is told what passes through the relay, so `compile.started`/`compile.ended`, the tap and `wait.idle`'s
  `compiler` condition are served, and the backend serves `compiler.get`, `test.holdResponse` and `test.releaseResponses`.
  `jobs/automation.job.json` 0.26 passed 13 of 13 (`20261227-172522-85968-cd57`) with the new `compile`, `compile-load` and
  `hold`, conformance 38 of 41 as before; `relay-hold` 3 of 3; `webview-ide` 40 of 105 (`20261227-170940-57360-8b8d`),
  its event model checked against the wire in every `s4b` unit that ran.
- **`jobs/webview-ide.job.json` cannot run whole here**: 43 of its 105 units fail at once, and 22 follow them, for files
  this repository never had (found 2026-12-27): its `pack` fixtures (`experiments/webview-ide/crash-proj`, `exit-proj`,
  `diag-proj`, `repro-r1/proj-form/src`, and others) and the `--script` files of its `ck-*` units
  (`experiments/webview-ide/s6/bootstrap-dump.js`, `console-probe.js`, `drop-check.js`, and others), which stayed in the
  private repository. To bring them over or retire those units is the owner's word. Not run since `3be2e5f` (2026-12-30), where
  `wv-job.mjs` finds the documentation repository's `scripts` folder outside its `.claude/` too; that fault is not in that run's logs.
- **Contract 62 is tbIDEAutomation pinned at 0.25.0, installed as 62.0** (plan/PLAN-pin-0.25.md, step 1; NOTES.md,
  "Contract 62"). The library's seven new domains (project and explorer, editor and language, problems and compiler,
  capture, build and run, console, debugger) are compiled in, and none of their models is implemented yet. hello lists
  the same names. `configure {projectOpens: "hold"}` is answered unsupported, and `ide.get` has `version`.
  `jobs/automation.job.json` passed 13 of 13 (`20261227-193836-68916-9103`), conformance 88 tests with 38 passed (the same
  38 as on 61.0), 50 skipped and none failed; `relay-hold` 3 of 3. The library answered tblaunch's two asks in 0.25.0:
  `IaWithheld` lets a backend serve part of a model, and the suite's args template takes `{project}`
  (`experiments/automation/conformance.mjs`). The compiler model, its step 2, is being built (next bullet), on facts
  `jobs/automation-facts.job.json` measured (`20261227-200429-19548-09b8`, `20261227-201723-84912-5ea1`; the plan's
  "Measured for the compiler model"). The pin has moved on since (0.31.0 in 64, 0.32.0 in 65, 0.33.0 in 66, 0.34.0 in 69, 0.35.0 in 70, 0.37.0 in 72, 0.38.0 in 73 to 75, 0.42.1 in 76 and 77, 0.43.0 in 78, 0.47.0 in 79, 0.50.0 in 80, 0.51.0 in 81, 0.52.0 in 82, 0.53.0 in 83, 0.55.0 in 84, 0.56.0 in 85, 0.58.0 in 86 and 87, 0.59.2 in 88).
- **Contract 63 is the compiler model, installed as 63.0** (CONTRACT.md 2.8, "The compiler model";
  plan/PLAN-compiler-model.md, "Built so far"; NOTES.md, "Contract 63"). The owner took the plan and its four decisions
  as recommended (2026-12-27). Five steps: step 1 `8eec1a0` (`problems.get` from `ProblemStore`, the panel's rows from
  the relay; `compiler.get` from `IaCompilerModel`), step 2 `b1f2804` (a page hook for the services and licence badges,
  the filters and the add-ins; `compiler.services`, `compiler.licence`), step 3 `bb2a880` (`problems.setFilters`,
  `compiler.restart`, `compiler.setTarget`), step 4 `d8d814e` (`compiler.crashed`, `compiler.restarted`,
  `compiler.safeMode`, `test.killCompiler`), step 5 the contract's text and the version. **The services rule changed**:
  `compiler.get`'s services are the page's badge, `operational` in Safe Mode. On 63.0 `jobs/automation.job.json` passed
  19 of 19 (`20261227-221418-79648-5fea`), `crash` and `crash-load` reaching Safe Mode at the third kill; conformance 88
  tests, 38 passed, 50 skipped, none failed. Installed by `jobs/install.job.json` (`20261227-221916-92612-2d6c`). What
  `restarts` counts (open point 2) is answered and built in 66.0 (below, "Contract 66").
- **Contract 64 is tbIDEAutomation pinned at 0.31.0, installed as 64.0** (NOTES.md, "Contract 64"; CONTRACT.md's
  Version 64). The library's six new sources are compiled in, and none of their models is implemented. From 0.29.0 the
  library serves `test.holdResponse` and `test.releaseResponses` itself, so the backend's handlers went. `hello` lists the
  same names. On 64.0 `jobs/automation.job.json` passed 19 of 19 (`20261228-000154-31216-8544`), conformance 124 tests,
  42 passed, 82 skipped, none failed; `relay-hold` 3 of 3. Installed by `jobs/install.job.json`
  (`20261228-001717-58884-6aa1`).
- **Contract 65 is tbIDEAutomation pinned at 0.32.0, installed as 65.0** (NOTES.md, "Contract 65"; CONTRACT.md's
  Version 65): `hello` gives protocol 1.1 and the same names. On 65.0 `jobs/automation.job.json` passed 19 of 19
  (`20261228-121115-66336-9ac6`), conformance 128 tests, 42 passed, 86 skipped, none failed. Installed by
  `jobs/install.job.json` (`20261228-121656-28480-6ebd`).
- **Contract 66, installed as 66.0** (NOTES.md, "Contract 66"; CONTRACT.md's Version 66), the owner's two decisions
  of 2026-12-28 and tbIDEAutomation pinned at 0.33.0: `build`, `run` and `serve`'s `open` make every missing folder of
  `--out` (`Session.PrepareOut`; `jobs/build-out.job.json`); `compiler.crashed`'s `restarts` is the crashes the page
  counts towards Safe Mode (SPEC.md 3.6), by the page's rule in `main.js` (each crash counts for 60 s), where 63.0 to
  65.0 counted crashes in a row. On 66.0 `jobs/automation.job.json` (0.27, with the new `crash-gap`) passed 20 of 20
  (`20261228-195811-41392-237d`), conformance 128 tests, 42 passed, 86 skipped, none failed. Installed by
  `jobs/install.job.json` (`20261228-200337-59924-7c38`).
- **Contract 67 is `ide --addins <dir>`, installed as 67.0** (plan/PLAN-addins.md; CONTRACT.md 2.8, "The add-ins";
  NOTES.md, "Contract 67"; `Sources/Ide/IdeAddins.twin`). Under `--automation` the compilers load only the `--addins`
  folders' add-ins (`win32\` or `win64\` by arch), and none without it, where 59 to 66 loaded the install's and the
  user's: a linked install of junctions in `%TEMP%\tblaunch-addins-<pid>-<n>\`, its compilers started from its `bin\`, and
  a page hook that sends LoadAddins for each folder's root. **Junctions are removed without recursing into them** (the
  owner, 2026-12-28), `Session.RemoveTree` included. Measured by `jobs/addins-facts.job.json`; on `426fdd8`
  `jobs/automation.job.json` passed 21 of 21 (`20261228-212143-11312-7033`), and on the 67.0 sources again
  (`20261228-213645-77492-46c8`), conformance as on 66.0. Installed by `jobs/install.job.json`
  (`20261228-214709-92288-fd88`). `addinsRoot` for several folders is answered by tbIDEAutomation 0.34.0 (protocol
  1.2, on its origin, tag `0.34.0`, `7f47adb`): `compiler.get`'s `addinsRoots`, the backend's
  `IaCompilerModel.AddinsRoots() As Collection` in place of `AddinsRoot`; contract 69 (below).
- **Contract 68: a project folder's work folder in `--profile`, installed as 68.0** (plan/PLAN-tree-profile.md;
  CONTRACT.md 2.8, "With `--automation`" and "The tree's lock"; NOTES.md, "Contract 68"). Under `--automation`,
  `ide <folder>`'s work folder is `<profile>\tblaunch\trees\<key>`, and `ready`/`ide.get` name the folder given; every
  run on a folder holds the mutex `Local\tblaunch-tree-<key>`; the tree's work folders are removed without following a
  junction (67.0 used `FileSys.RemovePath`, which follows one). On `8c4ea11` `jobs/automation.job.json` passed 22 of 22
  (`20261228-215759-72328-f25b`) and `jobs/ide-tree.job.json` 15 of 15 (`20261228-220349-14384-0d78`); on the 68.0
  sources the automation job again 22 of 22 (`20261228-220630-2812-7a07`). Installed by `jobs/install.job.json`
  (`20261228-221308-10480-c310`).
- **Contract 69 is tbIDEAutomation pinned at 0.34.0, installed as 69.0** (plan/PLAN-pin-0.34.md, its two
  decisions taken by the owner on 2026-12-28; CONTRACT.md's Version 69; NOTES.md, "Contract 69"): `hello` gives protocol
  1.2, `compiler.get` has `addinsRoots` (the `--addins` folders, `[]` without). The conformance unit builds the suite's
  ConformanceAddin and gives it `--addins`. On the 69.0 sources `jobs/automation.job.json` (0.28) passed 22 of 22
  (`20261228-222512-60328-aa81`), conformance 129 tests, 43 passed, 86 skipped, none failed; `relay-hold` 3 of 3
  (`20261228-222513-61500-05bd`). Installed by `jobs/install.job.json` (`20261228-223400-76604-dd70`).
- **Contract 70 is the console model, installed as 70.0** (plan/PLAN-console-model.md, its five decisions taken by the
  owner as recommended on 2026-12-28; CONTRACT.md 2.8, "The console model"; NOTES.md, "Contract 70";
  `PageHook.ConsoleHookSource`). SPEC.md 5.11 from the page's DEBUG CONSOLE, as `jobs/console-facts.job.json` measured it
  on BETA 1064: the lines in batches with their kind and time, `console.appended`, the clears' `by`, `console.clear`,
  `console.setTimestamps`, and `console.execute` answering at the run's end or its first pause (protocol 1.3,
  tbIDEAutomation 0.35.0, the owner's pick). BETA 1042's second clear at open is undone. `console.input` is withheld.
  On the 70.0 sources `jobs/automation.job.json` (with the new `console` and `console-64`) passed 24 of 24
  (`20261228-233832-6800-edd3`): conformance had 130 tests, 48 passed, 82 skipped, none failed, the library's five
  console cases that tblaunch serves among the passes. A flood of 200,000 lines took 35.9 s, most of it in the library's
  `AddLine`. Its session has made `AddLine` cheaper in 0.35.1 (in our pin from 0.36.1), and named the backend's `State()`, which
  `Publish` runs on every line, as the rest.
- **Contract 71 is where a build of `ide <folder>` goes, installed as 71.0** (plan/PLAN-tree-build.md, its three decisions
  taken by the owner on 2026-12-29; CONTRACT.md 2.8, "A build goes beside the folder"; NOTES.md, "Contract 71";
  `Sources/Ide/TreeBuildPath.twin`): in a run that writes back, `${SourcePath}` in the build paths is the folder's parent,
  where 70.0 built into the work folder and removed the exe with it. A work folder that still holds a build is kept.
  Two automation races are fixed with it: `console.execute`'s Enter could overtake its text (70.0), and the page's restore
  could undo `problems.setFilters` (63.0). On the 71.0 sources `jobs/ide-tree.job.json` passed 26 of 26
  (`20261229-004618-20136-4b49`) and `jobs/automation.job.json`, with the new `consolebusy` and `filterslate`, 27 of 27
  (`20261229-004710-21364-5b02`), conformance as on 70.0.
- **Contract 72 is the build model, installed as 72.0** (plan/PLAN-build-model.md, its six decisions taken by the owner as
  recommended on 2026-12-29; CONTRACT.md 2.8, "The build model"; NOTES.md, "Contract 72"; `Sources/Ide/BuildWatch.twin`,
  `PageHook`'s conditions and console hooks): `build.start`, `build.get`, `build.started`, `build.ended`, `run.started`,
  `run.ended`, and `wait.idle` for `licence` and `unlocked`. The verdict is `tblaunch build`'s. `compiler.get`'s `addins`
  is emptied for a new compiler. On the 72.0 sources `jobs/automation.job.json` passed 49 of 49
  (`20261229-134848-74720-f589`), conformance 137 tests, 57 passed, 80 skipped, none failed; `relay-hold` 3 of 3, `ide-tree`
  26 of 26, `landing` 31 of 31. The suite runs in 11 parts beside each other (`conformance.mjs --part`). Not checked: a DLL
  that cannot be deregistered, a package's build, a build that registers.
- **Contract 73 is the project model's reading half, installed as 73.0** (plan/PLAN-project-model.md, its four decisions
  taken by the owner as recommended on 2026-12-29; CONTRACT.md 2.8, "The project model"; NOTES.md, "Contract 73";
  `Sources/Ide/ProjectTree.twin`, `PageHook`'s project hook): `project.get`, `project.files`, `project.readFile`,
  `project.settings` and the five `project.*` events, the rest of SPEC.md 5.7 withheld. `ide.get`'s `project` is the one
  open, and `problems.get` is emptied at a close. On the 73.0 sources all 53 units of `jobs/automation.job.json` passed over
  three runs (the plan's "Built so far", Step 5), conformance 137 tests, 65 passed, 72 skipped, none failed; `landing` 31 of
  31, `ide-tree` 26 of 26, `relay-hold` 3 of 3, `release-check` 4 of 4 (`20261229-153917-93692-f89d`). Not checked: a
  dropped file, File > Open with a file chosen, an ANSI file with characters past ASCII.
- **Contract 74 is opening, closing and saving a project by request, installed as 74.0** (plan/PLAN-project-open.md, its six
  decisions taken by the owner as recommended on 2026-12-29; CONTRACT.md 2.8, "The project model"; NOTES.md, "Contract 74";
  `PageHook`'s project hook, `IdeWebViewBackend`'s `ProjectAct`, `IdeTree`'s `TreeOpen` and `TreeFinish`): `project.open` of a
  file or a folder, `project.close`, `project.saveAll`; `--export` under `--automation` with no folder; a folder let go when its
  project is closed. It mends 73.0's doubled open events. Every job passed on the 74.0 sources (the plan's "Built so far"),
  conformance 137 tests, 66 passed, 71 skipped, none failed; `release-check` 4 of 4 (`20261229-201049-88896-2a16`). Not
  checked: a folder with includes or links opened by request, a project of tblaunch's own size.
- **Contract 75 is BETA 1067 checked, installed as 75.0** (NOTES.md, "BETA 1067 re-check"; CONTRACT.md's Version 75;
  `HostApp.twin`'s `EnableOwnWindow`): the page's host command `EnableWindow:`, with which 1067's page enables the IDE's
  window for each new compiler. On the 75.0 sources, on 1067: `automation` 59 of 59, `ide-tree` 26 of 26, `relay-hold` and
  `ide-handle` 3 of 3, `landing` 29 of 31 (`3-run`, for 1067's own error; `json-same`, 24 of 24 since the install),
  `release-check` 4 of 4 (`20261230-122439-115264-3d05`).
- **Contract 76 is a test case by request, installed as 76.0** (plan/PLAN-evaluate.md, its two decisions taken by the owner as
  recommended on 2026-12-30; CONTRACT.md 2.8, "Test cases by request"; NOTES.md, "Contract 76"; `IdeWebViewBackend`'s debugger
  model): `debugger.evaluate` in the `test` context, the rest of the debugger domain withheld; `compiler.get`'s add-ins have
  `root` when one `--addins` folder is given; protocol 1.4. A `console.execute` whose compiler goes away is ended, where up to
  75.0 it kept every later action `busy`. On the 76.0 sources, on BETA 1067: `automation` 61 of 61
  (`20261230-144100-13988-93be`), conformance 146 tests, 72 passed, 74 skipped, none failed; `ide-tree` 26 of 26,
  `relay-hold` 3 of 3, `landing` 30 of 31 (`3-run`, 1067's own error), `release-check` 4 of 4
  (`20261230-150725-164948-9e95`). Not checked: a case sent while a build runs, a project of tblaunch's own size.
- **Contract 77 is a project held before it opens, installed as 77.0** (plan/PLAN-project-hold.md, its four decisions taken by the
  owner as recommended on 2026-12-30; CONTRACT.md 2.8, "The hold of opens"; NOTES.md, "Contract 77"; `PageHook`'s project hook,
  `IdeWebViewBackend`'s `ProjectOpening`): `projectOpens: "hold"`, `ide.setProjectOpens`, `project.proceed`, `project.cancel`; and
  `ready` with project null when the command line's cannot be loaded, which 76.0 never sent. On the 77.0 sources, on BETA 1067:
  every unit of `automation` (`20261230-160636-71228-db7d`, `20261230-162031-200896-a202`), conformance 146 tests, 75 passed, 71 skipped,
  none failed; `ide-tree` 26 of 26, `relay-hold` 3 of 3, `landing` 30 of 31 (`3-run`, 1067's own error), `release-check` 4 of 4
  (`20261230-184319-65924-59b7`). Not checked: an open from File > Open or by a drop, a sample or template opened during a hold.
- **Contract 78 is the IDE's boxes, file pickers and commands, installed as 78.0** (plan/PLAN-commands-boxes.md, its five decisions taken by the
  owner as recommended on 2026-12-30; CONTRACT.md 2.8, "The dialog domain", "The commands" and "The save prompt"; NOTES.md, "Contract 78"; `BoxHook.twin`,
  `CommandHook.twin`, `PageBoxes.twin`, `IdePickers.twin`): `dialog.*` but `setField`, `notification.*`, `command.*`. A file picker waits 60 s for the client, and
  `project.close` and `project.open` over unsaved changes show the save prompt. On BETA 1067 every job passed but for 1067's own error in `landing` (30 of 31): the plan's
  "Step 6, done"; conformance 146 tests, 75 passed, 71 skipped, none failed. Not checked: a page that cannot answer for its commands, a command that needs a person's gesture, the Save As
  that the save prompt brings up for a project with no file.
- **Contract 79 is the debugger's first piece, installed as 79.0** (its sources `ef96778`; plan/PLAN-debugger.md, its four decisions taken by the owner as recommended on 2026-12-31;
  CONTRACT.md 2.8, "The debugger"; NOTES.md, "Contract 79"; `DebugHook.twin`, `PageDebugger.twin`): `debugger.get`, `debugger.changed`, `debugger.stopped`, the error panel and its press, the breakpoints, and `wait.idle` for `debugger` and
  `editor`; tbIDEAutomation 0.47.0, protocol 1.6. Every job passed on BETA 1067 but for 1067's own error in `landing` (30 of 31): the plan's "Step 6, done"; conformance 150 tests, 76 passed, 74 skipped, none
  failed. A breakpoint in a `.bas` or `.cls` file and the library's `ide:assert` were checked after it ("Next", 3).
- **Contract 80 is the IDE's elements, installed as 80.0** (plan/PLAN-elements.md, its five decisions taken by the owner as recommended on 2026-12-31; CONTRACT.md 2.8, "The elements"; NOTES.md, "Contract 80";
  `ElementHook.twin`, `PageElements.twin`): `element.find`, `describe`, `tree`, `items`, `bounds`, `hitTest`, `wait` and `element.destroyed`, the page read for each request; tbIDEAutomation 0.50.0, protocol 1.9. `--log` keeps its file open. Every job passed on
  BETA 1067 but for 1067's own error in `landing` (30 of 31, `20261231-150121-193280-2a42`): `automation` 89 of 89 (`20261231-150532-123632-4c7b`), conformance 152 tests, 79 passed, 73 skipped, none failed; `ide-tree` 26 of 26, `relay-hold` and `ide-handle` 3 of 3, `release-check`
  4 of 4 (`20261231-145955-75720-c939`). Not checked: an add-in's button with one add-in loaded, whose id has the add-in's name; a list drawn on a canvas or by an add-in's virtual list view; `dropTarget`.
- **Contract 81 is the mouse and the keyboard, installed as 81.0** (its sources `83fa870`; plan/PLAN-elements.md, "Built so far, contract 81"; CONTRACT.md 2.8, "The input"; NOTES.md, "Contract 81";
  `PageInput.twin`, `ElementHook.twin`): `input.*`, `element.click`, `hover` and `scrollIntoView`, and `dropTarget` in a drag; tbIDEAutomation 0.51.0, protocol 1.10. `dialog.answer` with a button is a press of the mouse from it on.
  Every job on `83fa870`, on BETA 1067: `automation` 92 of 92 (`20261231-162315-89208-e55c`, its load units `20261231-165646-11916-4713`), conformance 155 tests, 82 passed, 73 skipped, none failed; `ide-tree` 26 of 26
    (`20261231-155316-96164-c711`, its `edit-load` `20261231-170505-72112-cc0d`), `relay-hold` and `ide-handle` 3 of 3, `release-check` 4 of 4 (`20261231-155134-94360-9af7`), `landing` 30 of 31 (`20261231-161231-100976-88de`; `3-run`,
    1067's own error, the samples 80.0's). On BETA 1064 the units `input*` and `element*` (`20261231-161115-138896-d39a`).
- **Contract 82 is two mends, installed as 82.0** (its sources `c7760de`; CONTRACT.md's Version 82; NOTES.md, "Contract 82"): the handle of one of the page's boxes is its element's, and a tick the page draws
  itself is a `checkBox`; the first reading of a page of thousands of elements takes 0.5 s where it took 6; tbIDEAutomation 0.52.0, protocol 1.11. Every job on `c7760de`, on BETA 1067: `automation` 92 of 92
  (`20261231-180329-171792-fcda`, its load units `20261231-185939-200992-8d66`), `ide-tree` 26 of 26 (`20261231-175956-127812-a2f9`, `20261231-183135-136196-bba9`), `relay-hold` and `ide-handle` 3 of 3, `release-check` 4 of 4
  (`20261231-175740-47124-6b16`), `landing` 30 of 31 (`20261231-181940-115124-db34`; `3-run`, 1067's own error, the samples 81.0's). The library's suite of 0.53.0 passed on it (`jobs/suite-next.job.json`,
  `20261231-181146-140204-4367`: 157 tests, 83 passed, 74 skipped, none failed), its case for a dialog's handle among them, which 81.0 fails.
- **Contract 83 is the menus, installed as 83.0** (its sources `68f8866`; plan/PLAN-menus.md; CONTRACT.md 2.8, "The menus"; NOTES.md, "Contract 83"; `MenuHook.twin`, `PageMenus.twin`): `menu.*`, the commands' names
  from the menus as `caption`, and Quick Find among the elements; tbIDEAutomation 0.53.0, protocol 1.11. Every job on `68f8866`, on BETA 1067: `automation` 95 of 97 (`20261231-192620-78732-300b`, its load units `20261231-203648-117640-ee87`), conformance 157 tests, 83 passed, 73 skipped, 1 failed; `ide-tree` 26 of 26
  (`20261231-192509-124500-87ee`, `20261231-200104-101388-526a`), `relay-hold` and `ide-handle` 3 of 3, `release-check` 4 of 4 (`20261231-192417-128404-9928`), `landing` 30 of 31 (`20261231-193542-160500-5b8c`; `3-run`, 1067's own error, the samples 82.0's).
  On BETA 1064 the units `menu*`, `quickfind`, `element*` and `commands` (`20261231-192548-73184-fc3f`). **The two that failed are no fault of 83.0's:** the suite's native picker case asked for `editor.get`, which 0.53.1 mends: that suite passes on 83.0 whole
  (`20261231-195847-84820-9e30`: 157 tests, 84 passed, 73 skipped, none failed); and `projectmodel` counted its own edit's event, mended in the check (`4c88d7f`), and run again on both arches after it (`20261231-195909-160856-642b`, `20261231-201235-205952-6a4c`, `20261231-203723-17108-2f26`).
- **Contract 84 is the editor's first part, installed as 84.0** (plan/PLAN-editor.md, its seven decisions taken by the owner as recommended on 2027-01-01; CONTRACT.md 2.8, "The editor"; NOTES.md, "Contract 84"; `EditorHook.twin`, `PageEditor.twin`):
  `editor.*` but what is drawn and the editor's commands, the box a tree's row is edited in, `readOnly` on the editor, and `wait.idle`'s `editor`, which could hang from 79.0 on; tbIDEAutomation 0.55.0, protocol 1.13. Every job on `a16a6d1`'s sources, on BETA 1067:
  `automation` 107 of 107, conformance 160 tests, 102 passed, 58 skipped, none failed; `ide-tree` 26 of 26, `relay-hold` and `ide-handle` 3 of 3, `landing` 30 of 31 (`3-run`, 1067's own error, the samples 83.0's); `release-check` 4 of 4
  (`20270101-112453-45800-1f2a`). The runs, and what is not checked, are in the plan, "Built so far".
- **Contract 85 is what the editor draws, and its commands, installed as 85.0** (plan/PLAN-editor.md, "Built so far, contract 85"; CONTRACT.md 2.8, "The editor" and "The elements"; NOTES.md, "Contract 85"): `editor.widgets`, `editor.decorations`,
  `editor.command`; a hover's links, the add-ins' widgets and the CodeLens entries among the elements; tbIDEAutomation 0.56.0, protocol 1.14. On these sources, on BETA 1067: `automation` 111 of 111 (`20270101-115658-34912-8fb4`, its load units `20270101-121340-18136-c58e`; `lifecycle`, whose check had the old protocol number, `20270101-121538-26312-6674`), conformance 162 tests, 106 passed, 56 skipped, none failed;
  `ide-tree` 26 of 26 (`20270101-120637-31304-0052`, `20270101-121459-41264-3e8d`), `relay-hold` (`20270101-115619-49928-00db`) and `ide-handle` (`20270101-115632-46956-10d0`) 3 of 3, `landing` 30 of 31 (`20270101-120714-52340-7c91`; `3-run`, 1067's own error, its 253 samples 84.0's).
  On BETA 1064 the units `editor*`, `element*`, `quickfind` and `rowbox` (`20270101-120507-39812-d407`). `release-check` 4 of 4 (`20270101-122116-27640-e8e8`).
- **Contract 86 is the layout, installed as 86.0** (plan/PLAN-layout.md, its five decisions taken by the owner as recommended on 2027-01-01; CONTRACT.md 2.8, "The layout"; NOTES.md, "Contract 86"; `LayoutHook.twin`, `PageLayout.twin`): `layout.*`, `toolWindow.*`, and
  `dialog.setField` for a box with one text; tbIDEAutomation 0.58.0, protocol 1.15. Every job passed on its sources, on BETA 1067, but for 1067's own error in `landing` (30 of 31); conformance 163 tests, 106 passed, 57 skipped, none failed. The runs, and what is not checked, are in the plan, "Built so far".
- **Contract 87 is the compiler's language service, installed as 87.0** (plan/PLAN-language.md, its four decisions taken by the owner as recommended on 2027-01-01; CONTRACT.md 2.8, "The language service"; NOTES.md, "Contract 87"; `EditorHook.twin`): `language.hover`, `definition`, `completion`, `signatureHelp`
  and `pending`, of any code file, open or not; still tbIDEAutomation 0.58.0. Every job passed on its sources, on BETA 1067, but for 1067's own error in `landing` (30 of 31); conformance 163 tests, 108 passed, 55 skipped, none failed. `release-check` 4 of 4 (`20270101-180819-22176-715c`). The runs, and what is not checked, are in the plan, "Built so far".
- **Contract 88 is the small mends with protocol 1.16, installed as 88.0** (plan/PLAN-mends.md, its five decisions taken by the owner as recommended on 2027-01-01; CONTRACT.md 2.8, "The elements", "The dialog domain" and "The menus"; NOTES.md, "Contract 88"; `BoxHook`, `MenuHook`, `ElementHook`): greyed buttons, an add-in's ticks, Enabled Libraries' ticks,
  what an element says of itself, `tooltip`, and the Object Browser's lists; tbIDEAutomation 0.59.2. Every job passed on its sources, on BETA 1067, but for 1067's own error in `landing` (30 of 31); conformance 165 tests, 111 passed, 54 skipped, none failed. `release-check` 4 of 4 (`20270101-192545-29768-1ebf`). The runs, and what is not checked, are in the plan, "Built so far".
- **Contract 89 is the clipboard and the links, built and not installed** (plan/PLAN-outside.md, its five decisions taken by the owner as recommended on 2027-01-01; CONTRACT.md 2.8, "The clipboard and the links"; NOTES.md, "Contract 89"; `OutsideHook.twin`): `clipboard.*`, private by default, `ide.setClipboard`, `shell.requested`, `ide.setShell` and `test.openLink`.
  Every job passed on its sources, on BETA 1067, but for 1067's own error in `landing` (30 of 31); conformance 165 tests, 114 passed, 51 skipped, none failed. The runs, and what is not checked, are in the plan, "Built so far". Left: the commit, `release-check` on it, the install and the tag.
- **The clipboard, answered by tbIDEAutomation 0.17.0** (tag `0.17.0`, on its origin; its session, 2026-12-27, on the
  owner's word, who chose both ways out): a backend gets `clipboard.private` only by listing the token in
  `IaIdeBackend.Capabilities`; without it the default is `system`, `configure {clipboard: "private"}` and
  `ide.setClipboard` are answered unsupported, and `clipboard.get`/`set` are served only if the backend serves them. The
  conformance suite's new case "an IDE without clipboard.private refuses it with unsupported" applies to tblaunch, which
  lists no such token until contract 89. **60.2 is built with 0.17.0** (`automation` 10 of 10, conformance 38 of 41 with the private
  clipboard's 3 skipped, `20261227-163137-85848-6749`; NOTES.md, "tbIDEAutomation pinned at 0.17.0").
  0.16.0 also brought `badLine` for a line that is not a JSON object or is over 64 MB, id null as invalidParams, menu
  paths free of case and `&`, `wait.idle`/`wait.change`'s `except` (`IaIdleExcept`), and SPEC.md decision 22. From contract 89
  tblaunch routes the page's copy and paste through `IaServer.Clipboard` and lists the token.
- **The relay's reply hold** (58.1; `Relay.twin`'s header, "The reply hold"): it keeps a whole compiler message from the
  page until it is released. From 61 its client is the RelayFeed under `--automation`; without it `ide` sends every byte
  as before. `tblaunch relayholdtest` checks it (`jobs/relay-hold.job.json`).
- **A `build` whose compiler goes away after the exe was written** is exit 0 with a note naming the lost compiler's exit
  code (58.4; NOTES.md, "A compiler lost after the exe"; `jobs/lost-after-exe.job.json`).
- **The release is the install's own project**, no longer a comment-stripped pack (`0f357aa`; topics/Building.md,
  "Releasing").
- **Lanes is PicoLanes, the submodule `modules/PicoLanes` at `spec-0.34.3`** (`56ea88d`, the owner, 2026-12-31; before,
  `spec-0.34.2`, `6e82cf0`), on PicoLanes' GitHub. Windows' error dialogs are off in every run from it on. A unit that names no wall limit is
  ended after 2 hours from 0.33.0 on. It adds no field of the job file and
  changes no service, so the job files declare `broker-hold-4` and `lease-v6-t2-2` as before. From 0.29.3
  Drover and Warden need Python 3.12 (this machine's is 3.14). `landing` builds `handshake`'s stand-in itself, with the
  tblaunch it built ([topics/Lanes.md](topics/Lanes.md)). On 0.34.3 every job file passes `tools/check-jobs.mjs`.
- **This repository was made from a private one** whose history it keeps as one commit per tblaunch version (from 1.0),
  with a commit before 1.0 and one after 57.1. Each version's commit carries the test scripts its job files run, as they
  were at that version, so every job file here has its scripts but `webview-ide`, which lacks some fixtures and scripts
  (above). The private repository keeps the protocol probe, its
  captures and the runs' results, and is to be archived.
- **The jobs run in any checkout that knows where the documentation repository is** (`docs.path`, or a checkout in its
  `.claude/`), with Lanes (PicoLanes) as the submodule `modules/PicoLanes` ([topics/Lanes.md](topics/Lanes.md)). With the documentation
  repository found through `tools/docs-root.mjs`: in its `.claude/`, `landing` passed 28 of 28; outside it, `serve` passed
  44 of 44 and `landing` 29 of 29, now that it builds `handshake`'s stand-in itself.
- **tblaunch does not build from this repository alone, and is not to be vendored** (the owner, 2026-12-27):
  `src/launcher/tBLaunch.json` takes `impexp`, `broker` and the screenshot modules from the twinBASIC documentation
  repository, and `build.mjs` loads its Node launcher modules too ([topics/Docs-Repo.md](topics/Docs-Repo.md), "Where it
  is" and "Moving here").

## Where things live

| path | holds |
|---|---|
| `src/launcher/` | tblaunch: `Sources/`, `Settings`, `tBLaunch.json`, the embedded `Packages/`, `Resources/`, and `CONTRACT.md`, `CHANGELOG.md`, `NOTES.md`, `LICENCE.md` |
| `src/shared/` | sources tblaunch shares with other twinBASIC projects (`Win32.twin`, `DllVersion.twin`) |
| `build.mjs` | builds tblaunch with tblaunch itself ([topics/Building.md](topics/Building.md)) |
| `bootstrap/` | the tblaunch pair a fresh checkout builds its first install with, and its `MANIFEST.md` |
| `jobs/` | the job files every check, probe and install runs from ([topics/Lanes.md](topics/Lanes.md)) |
| `modules/PicoLanes` | Lanes (Drover, Warden and the shared services) at its pin, a submodule ([topics/Lanes.md](topics/Lanes.md)) |
| `modules/tbIDEAutomation` | the IDE automation library at its pin, a submodule compiled into tblaunch ([topics/Building.md](topics/Building.md)) |
| `experiments/`, `phase2/`, `phase3/`, `probe/`, `lanes-scratch/`, `linux/`, `spike/` | the scripts the job files run, and their fixtures, at the paths the private repository gave them |
| `tools/` | the Node tools of the build, the install and the release: `install-check.mjs`, `tb-control.mjs` (a client of the control channel), `check-jobs.mjs`, and their tests |
| `tests/` | `codec` (tblaunch's JSON codec, run through twinBASIC), `rules`, `serve` (the checks of `tblaunch serve`) |
| `projects/` | small twinBASIC projects the checks build |
| `PROTOCOL-client.md`, `PROTOCOL-verified.md`, `REPORT.md` | the protocol as the IDE's code sends it, as captures confirmed it, and the transport ([topics/Protocol.md](topics/Protocol.md)) |
| `PLAN-launcher.md`, `plan/` | the plan's phases, the plans of each part, and the fact files the plans rest on |
| `topics/` | the notes for one kind of work each |

## Rules every session follows

**This repository is public.**
- No path under a user's home folder: write `%USERPROFILE%` or `$HOME`. No user name, no email address but the commit's.
- **Never print, write or commit a twinBASIC licence key.** A capture of the IDE's traffic holds one, so no capture is
  committed here; tblaunch's own `--wire` capture masks it, and still stays out.
- No twinBASIC binary (the IDE's, the compiler's, their DLLs) and nothing decompiled from one. The twinBASIC packages
  embedded in `src/launcher/Packages/` are those tblaunch's published releases carry. The one program committed is
  tblaunch's own bootstrap pair (`bootstrap/`, [topics/Building.md](topics/Building.md)).

**The machine and time**
- **"This machine won't ever be quiet. We have to make our code work on a busy machine."** (the owner). No check is judged
  by a run on a quiet machine, and a wait that means "nothing happened for N ms" is replaced by the event that proves the
  state; a wall limit only catches a hang.
- **Limits are seconds.** A compiler not done in seconds is wedged. Never a longer limit to make a check pass.
- **Never busy-wait:** in code, wait on events or on a timer of at least 100 ms; in tool calls, no `sleep` and no status loops.
- **Every test runs from a job file** under Lanes ([topics/Lanes.md](topics/Lanes.md)), never as a bare command; a test
  with no job file gets one, committed, before it runs.

**Starting twinBASIC**
- **Before working out how to start or drive the IDE or its compiler, look at how the documentation repository's
  tooling does it** (the owner, 2026-12-28): `scripts/lib/tb-ide.mjs`, `tb-session.mjs`, `tb-defaults.mjs` and their
  neighbours. It is not perfect, but it has a long history and mostly does its job; its kinks are mostly worked out
  (as `Page.enable` before a new-document script, and opening a project by the page's own `openProject()`, were).
- Only through the job files and the tools here: a private desktop and a job. **Never run `tblaunch ide` from a shell**
  except on a private desktop and with `--no-save` or `--settings <app>`: it opens a window and writes the user's IDE state.
- End a process by its pid, never by image name.
- **A raw client of the compiler waits for the upgrade's `101` before its first frame**: the compiler drops a frame that
  comes in one read with the upgrade request now and then.
- `tbbuild` and `tbrun` (the documentation repository's harness) run only with the owner's yes.

**Contracts and versions**
- A change to the command line, the JSON, an exit code or a phase is put to the owner first, and gets its contract number
  when it lands ([topics/Building.md](topics/Building.md) has the version rules).
- `CONTRACT.md` and `CHANGELOG.md` are edited only by the tblaunch session; others propose changes by message.
- An install, a release and a change of a baseline are the owner's word each time. **Every installed version is tagged**
  `<contract>.<n>` on its commit, by the session that installs it ([topics/Building.md](topics/Building.md), "Versions").

**Removing files**
- **A junction is removed without recursing into it** (the owner, 2026-12-28): every walk that removes a folder checks
  each entry for `FILE_ATTRIBUTE_REPARSE_POINT` first, and removes one as the link it is (`RemoveDirectoryW` on the link;
  in Node, `rmdirSync` on it after `lstatSync(...).isSymbolicLink()`), never entering it. tblaunch's walks are
  `IdeAddins.RemoveTreeSafely` and `Session.RemoveTree`; the documentation repository's `FileSys.RemovePath` enters
  junctions, so tblaunch does not use it on a folder that could hold one. A shared step that empties a folder with a
  recursive remove (as `wv-job.mjs prepare` does) is not used for one that may hold junctions
  (`experiments/addins-facts/prepare.mjs` is the safe one).

**Commits and files**
- Commit at the owner's word: a one-line message, no `Co-Authored-By` or other trailer, one step each, explicit paths only.
- Write files with the file tools, never a heredoc or `sed -i`.
- **Citations name a heading, a member or a name, as of a commit or beta, never a line number**; only captures, logs and
  dumps are cited by line.
- **Every write to the remote is the owner's** (the owner, 2026-12-27): no session pushes a branch or a tag, or publishes;
  a session says what is ready to go up, and the owner pushes it.

## Next

**Where to resume (2027-01-01, after 88.0).** In this order:
1. **88.0 is installed, tagged, pushed and released**, the release's `.twinproj` the install's bytes (run `53180784257`). **Contract 89, the clipboard and the links, is built, checked and not installed**; the owner has taken the five decisions of [plan/PLAN-outside.md](plan/PLAN-outside.md). **Next: its `release-check`, install and tag at the owner's word, then contract 90, the network** (the plan's "Steps", 5), whose facts are measured (`jobs/outside-facts.job.json`).
   The library's session has not been told of decisions 2 and 5, of which its protocol says nothing.
   `git status -sb` says whether `main` is ahead; what is ahead of 88.0's release changes nothing in `src/launcher/`.
2. **BETA 1067's check is done** (NOTES.md, "BETA 1067 re-check"), and the documentation repository's session was told of its error in two packages;
   the run checks' baselines stay 1064's until a beta without it ([topics/Betas.md](topics/Betas.md), "Left by BETA 1067").
3. **The editor is done** but for `editor.setHiddenRanges`, which no test found asks for, **and for one rule that came after 88.0, a small mend at the owner's word**: a breakpoint set or cleared is an edit to `wait.idle`'s `editor`, which does not hold from the key, command or request on until the compiler has acknowledged it, the
   time before the change is sent included (tbIDEAutomation `767735f`, its DESIGN.md decision 62, the owner's of 2027-01-01; no new version, protocol 1.16). 88.0 does not do it: `DebugHook`'s `wrapLanguage` counts a `didChangeV2` only with `contentChanges !== null` (read), and the page sends a key's change from a `setTimeout(0)` (that session's reading).
   Seen by that session in one run of the ported `ide:breakpoints` on 88.0: F9, a wait for `editor`, a save and a restart, and the breakpoint was back. Its port waits by `language.pending` meanwhile, and nothing waits on this. `editor.changed` and `editor.editAcknowledged` stay about the text alone. The suite has no case for it.
   The library's session was sent word on 2027-01-01 that its add-in CodeLens case passes, and what 85.0 answers where SPEC.md leaves it open.
4. **After them, the owner's to pick.** What each opens of the documentation's lane tests is in [plan/BRIEF-ui.md](plan/BRIEF-ui.md), "What the waiting tests need":
   - the rest of the debugger: the variables, the watches, the hover, the memory pane and the `repl` context (plan/PLAN-debugger.md, "Related, and not in this plan");

   "Waiting on the owner", below, has the smaller candidates. Each goes as contracts 78 to 85 did: the facts measured by a job, a plan in `plan/` with its decisions put to the owner, then the build, the texts, every job, the
   install and the release, each at the owner's word.

**What the library's versions ask of the parts to come.** SPEC.md 4, 5.4, 5.8 and 5.13 and
DESIGN.md 35 to 60 have the owner's decisions, which go before [plan/BRIEF-ui.md](plan/BRIEF-ui.md) where they differ:
- **Our pin is 0.59.2** (`7385d62`, protocol 1.16; the owner, 2027-01-01), in 88.0. For the designer, once served, it asks `IaControl.Locked`, and a control array's index in `IaControl.Name` (`Command2(0)`);
- **0.57.0 brought `configure`'s `networkAllow`** (protocol 1.15), origins let through under `network` "off" and "record". It is for the network, once served: a backend asks `IaServer.Config.LetsThrough(url)` before it fails a request;
- from 0.51.0 `capture.text` needs a colour on at least one run, once it is served. Of 0.48.0 tblaunch does not give a Save As picker's `fileName` yet, nor was the default button that Tab moves looked at;
- from 0.49.0, once `explorer.get` is served, each row of its file view has `linked` and `missing` in its data (the page's `isLinked` and `isError`), and
  `Changed "explorer.get"` is called when either changes;

**Two messages that the owner has been asked about, and that are not sent:** to the documentation repository's session, that a layout loses a docked tool window only when it is docked at the outermost level, where its BUGS-TO-REPORT.md says always (plan/PLAN-layout.md, "Built so far"); and to the library's, that its three cases which had run on no real IDE pass on 88.0
(plan/PLAN-mends.md, "Built so far"). To the PicoLanes session it could be said that both of our clients work on its new broker (topics/Lanes.md, "The pin").

**Waiting on others:** nothing. PicoLanes 0.35.0 to 0.43.0 are out and not taken; the pin moves at the owner's word ([topics/Lanes.md](topics/Lanes.md), "The pin", has what each brings).
A message to another session goes to its name as `ListAgents` gives it (`tbIDEAutomation-10` on 2027-01-01): the address in an older message of its may have gone stale.

**Seen now and then, no fault of tblaunch's found:**
- `automation`'s `pickers`, "a queued answer: taken at once, saved with the extension added", failed once (`20261231-002652-21720-d9f8`) and in none of 24 repeats; its line says from then on which
  part of it did not hold (`r`, `there`, `thereLater`);
- the conformance suite's "quit answers, exiting is the last line" found the profile still held 1.1 s after the exit code (EPERM;
  `20261229-010133-24296-be5e`), once in the runs whose logs are kept;
- `landing`'s `3-run` fails on 1067 for 253 samples, the same ones from 84.0 to 88.0's sources: compare the ids in the `FAIL` lines of its log with the last run's (88.0's, `20270101-191327-20952-91fa`), not the count alone. Besides them, 5 more findings, all of VBFLXGRD18's `CheckBoxes.md#5`, in 2 runs under load (`20261229-211016-14556-8dcd`,
  `20261230-144558-147132-0268`), and none in the run after;
- typed fast, the DEBUG CONSOLE now and then shows no list though the compiler gave a signature, 2 of 20 on 86.0 and on 87.0's sources alike (`jobs/debugger-control.job.json`, `20270101-171940-17912-78fe`); `editordrawn` types again then;
- `automation`'s `debugger` on BETA 1064, "continued: the break takes effect in the program's own code", failed once (`20270101-170316-36672-4329`) and in none of 8 repeats, nor of 8 with 86.0;
- `run.stoppedExecution` in `json-same` (NOTES.md, "A compiler lost after the exe" and "Contract 59").

**Two units of `jobs/offline.job.json` fail, neither for a change here** (`20261230-003603-197504-fff1`): `rebaseline` reads commit
`1f84335`, which this repository does not have, and `tb-std-source` expects a message of `captureScreenshot`'s that the
documentation repository has since reworded. The other eight pass (`--exclude rebaseline --exclude tb-std-source`).

**Decided by the owner (2026-12-30), for later:**
- **A tblaunch core without the IDE mode**, so without tbIDEAutomation compiled in, **waits until `impexp` has moved here and the
   broker to PicoLanes** (item 4 below). Judged from the 74.0 sources, nothing built: outside `Sources/Ide` and
   `Sources/Automation` only `Launcher.twin` uses them, in three calls (`HostOpts.IsTheIde`, `IdeCmd.Start`,
   `RelayHoldCheck`), so a second target of `build.mjs` that stages the sources without those folders would do it, as a
   contract of its own, with one more build of each arch to check.

**Waiting on the owner:**
- **The other candidates:** the console model's `console.input` (plan/PLAN-console-model.md,
  "Left"), and the backend's `State()` made cheap for a flood's cost (the pin it needs, 0.35.1 or later, is in).

1. **`ide <folder>`, what is not covered yet** ([plan/PLAN-ide-tree.md](plan/PLAN-ide-tree.md), "Done when"):
   - a box for a person when the folder is not written back: today standard error only, which a person who started
     `twinBASIC.exe` does not see;
   - the owner's own tree: `git status` empty after a save with nothing changed.
2. **The IDE automation API (tbIDEAutomation).** The library is the repository `tbIDEAutomation` (on this machine beside
   this one; spec/SPEC.md, spec/DESIGN.md section 12, decision 20 of 2026-12-26). tbLauncher is to carry its front end and
   every backend: the WebView backend (tblaunch's IDE mode), a scripted backend, and maybe a twinBASIC.exe one, picked by
   `--backend <name>`. Its session (tbIDEAutomation) has this session's answers: the layout (`Sources/Automation/` for
   the front end and the feeds, `Sources/Backends/WebView/` and `Sources/Backends/Scripted/`), what the relay can give
   its `IaCompilerFeed`, and a review of the feed and threading contract, all taken into its `IaCompiler.twin` header.
   **Done:** the library compiled in (58.2), its version checked by `build.mjs` ([topics/Building.md](topics/Building.md));
   the lifecycle (59.0); what 59.0 left, with configure's `registry` and `window` (60.0) (Status, "The automation channel");
   the RelayFeed (61.0; Status, "Contract 61"); the pin at 0.25.0 (62.0; Status, "Contract 62"); the compiler model
   (63.0; Status, "Contract 63"); the console model but `console.input` (70.0; Status, "Contract 70");
   the build model (72.0; Status, "Contract 72"); the dialog domain and the commands (78.0; Status, "Contract 78"); the debugger's state, stops, error panel and breakpoints (79.0; Status, "Contract 79"); the elements but the three actions that press or scroll (80.0; Status, "Contract 80"), and those with the input (81.0; Status, "Contract 81"); the menus (83.0; Status, "Contract 83"); the editor (84.0 and 85.0; Status, "Contract 84" and "Contract 85"), the layout (86.0; Status, "Contract 86") and the compiler's language service (87.0; Status, "Contract 87").
   `ide --addins <dir>` is contract 67, installed as 67.0 (Status, "Contract 67"). The library's add-in shortcut case
   waited on `input.key` alone, served from 81.0. A project folder's work folder in
   `--profile` and `ready.project` the folder are contract 68, installed as 68.0 (Status, "Contract 68"). The library's
   session recommends (2026-12-28, its `out/next-domain.md`): build next, now that the console is served, then a
   read-only project, then the editor and the UI; the order is the owner's.
   **Left by 70** (plan/PLAN-console-model.md, "Built so far", "Left"): `console.input`; a run with "Debugger: Console
   Log Time Taken" off, which has no "time taken" line (from 79.0 the program's end answers it: `RunGone`, not tried with the setting off); and a flood's cost. tbIDEAutomation 0.35.1 (tagged 2026-12-28) makes `AddLine` cheaper, and the
   backend's `State()`, which the pipe's `Publish` runs on every line, is to be made cheap with it.
   **Left by 67 and 68** (plan/PLAN-addins.md, "Open points"; plan/PLAN-tree-profile.md, "Related, and not in this
   plan"): `addins[].file`, empty until names can be paired with the DLLs loaded; the `--export` half of the `tree` check,
   which needs a save a client can ask for (the project model); and two things a run under `--automation` keeps outside
   `--profile`, each a plan of its own if wanted: the page's common folder (`%APPDATA%\twinBASIC`, made and read for user
   packages, themes and locale) and the add-ins' work folder in `%TEMP%` (kept out of the profile on purpose).
   **Left, each a step at the owner's word** (NOTES.md, "Contract 60" and "Contract 61", "Left for later"):
   - the library's models, in plan/PLAN-pin-0.25.md's order, each serving what it can and withholding the rest
     (`IaWithheld`). The compiler model is done (63.0; Status, "Contract 63"), and the console model but its input (70.0;
     Status, "Contract 70"), the build model (72.0; Status, "Contract 72"), the project model's reading half, its open, close
     and save, and the hold of opens (73.0, 74.0, 77.0), and of the debugger model `debugger.evaluate` in the `test` context (76.0), and the dialog domain but its fields, with the commands (78.0), and the debugger's state, stops, error panel and breakpoints (79.0). Then the rest of the project
     model and of the debugger's, the editor's and capture's;
   - configure's other members: `licence: "none"` and `firstRun` (the compiler reads the real registry itself);
     `network` (contract 90),
     `clock`, `quiet`, `substitutions`/`forbidden`, `recents`, `exitRequests`, `compiler`, each needing
     the page intercepted; `registry.addins`;
   - `io` beyond the file tree: a save, an import or an export;
   - a `ScriptedFeed` that replays `--wire` captures; the `--backend` form, which is a contract change;
   - **The control pipe's retirement**, in three steps the owner agreed to: (1) tbLauncher gave up the jobs that ran
     `shoot_docs --pipe-launcher` (`5779c10`); (2) the documentation repository's tools drop `--pipe-launcher`,
     `tb-ide-control.mjs` and `tblaunch-install.mjs` (its session's work); (3) `--control` goes once tblaunch's own tests
     and probes drive the IDE over the protocol or are retired. Until then every other `ide --control` job and probe
     stays, and so does `tools/tb-control.mjs`'s `--control` client.
3. **GitHub releases built in CI on a tag push**, going forward only (the owner, 2026-12-27): a Python tool that does
   what `build.mjs`'s staging does from the tag's blobs alone (`tBLaunch.json`'s includes, the submodule at its gitlink,
   the docs files from GitHub at a recorded commit) and packs the `.twinproj` with the docs repository's `impexp.py`.
   **Done, and working:** a build packs the same bytes as its commit (`tools/stage-eol.mjs`); `tools/repack.py`, the
   docs commit in `includes.lock.json`, `.github/workflows/release.yml` (a tag push, or a manual run for a tag), and
   `jobs/release-check.job.json` to run before a tag ([topics/Building.md](topics/Building.md), "Releasing"). Released
   so far: `63.0.1` (`b1c7836`, by a manual run: its tag came in the push that first added the workflow, and started
   none) and `63.0.2` (`90af72f`, by its tag push), each `tblaunch-63.0.twinproj`, 3,351,759 bytes, the size of the
   build release-check compiled; then `64.0`, `65.0` and `66.0` by their tag pushes, 66.0's at a re-run (the first
   failed on a 503 from GitHub while 65.0's ran beside it). Every tag pushed from now on is released the same way. From
   2026-12-28 the runs go one at a time, `repack.py` retries a 503 or 429, and the actions run on Node 24 (Building.md,
   "Releasing", "Runs go one at a time"). **Checked on GitHub** by `67.0` and `68.0`'s tag pushes (runs `52383012995`,
   `52386934189`): both passed, no Node 20 warning or annotation, each release's `.twinproj` the install's bytes. The
   one-at-a-time group and the retry were not needed in them.
4. **What tblaunch takes from the documentation repository moves here when tbdocs moves to the launcher**, and tbdocs
   then takes tbLauncher as a submodule; until then nothing is vendored. The broker goes to PicoLanes, which the owner
   coordinates. What moves is listed in [topics/Docs-Repo.md](topics/Docs-Repo.md), "Moving here". **What tblaunch
   lacks before tbdocs can move** is [plan/facts-tbdocs-needs.md](plan/facts-tbdocs-needs.md) (60.2): without the IDE,
   a runtime error's file and line, `--beside` and the reaping of COM servers; with it, every protocol domain past the
   lifecycle, the registry and, from 61, the compile events (its gap 1); the element tree and input next.
5. Open from the private repository's notes, each in its topic: the pipe's cost to the page and the relay's
   forwarding thread, deferred to 2027 ([topics/Protocol.md](topics/Protocol.md)); `tblaunch decode` reading a capture's
   request 30 in its pre-1045 layout, a contract change ([topics/Protocol.md](topics/Protocol.md)).
