# What tbdocs needs from tblaunch before it moves onto it

The owner's plan (2026-12-27; topics/Docs-Repo.md, "Moving here"): tbdocs, the twinBASIC documentation repository's
tooling, moves from its own scripts onto tblaunch, and then the code tblaunch takes from there moves here. This file is
what tblaunch lacks for that, as of **tblaunch 60.2** (tbIDEAutomation 0.17.0) and the documentation repository at
`446e8213`, read from both repositories' sources and notes. Nothing was run to make it. "Unsure" marks what reading did not
settle.

**No script of tbdocs runs tblaunch today.** They share code (`impexp`, `broker`, the screenshot modules, `llvm-cache`),
`test/harness.json` and `test/harness.md` (one settings contract for both), the TWINSERV cache, the same-name row order,
and `check_impexp_parity.mjs` with `IMPEXP_EXE` set to `tblaunch.exe`. tbdocs' protocol client, `scripts/lib/tb-automation.mjs`
(its WIP.md, "The IDE automation protocol"), is not written yet; every tool of it drives the IDE over CDP.

## 1. Without the IDE: compile, build, run, tests

What `tbbuild` (`lib/tb-build.mjs`'s `compileProject`) and `tbrun` (`lib/tb-run.mjs`, `tb-probe.mjs`, `tb-tests.mjs`) give
their callers (`check_examples`, `package_tests`, `bug_repro`, `errors`, `sweep_attributes`, `probe_build_twice`,
`sample-host`). **tblaunch covers nearly all of it**, by design (CONTRACT.md 7.5, "Native parity with tbbuild and
tbrun"): diagnostic rows in tbbuild's order, exit codes 0 to 5, `crashFiles`, `--build`/`--llvm`/`--out`, LLVM refusal
as exit 5, `--project-id auto`, `--arch`, DLL and OCX builds without registration, the DEBUG CONSOLE with `Debug.Cls`
and erased lines, the probe wrapper and sentinel, `--exe` on a private desktop with `TBRUN_OUT`, its exit code, its fault
and its boxes, `--tests` with every `' CASE` form and the package cases, `--compiler-options`, the licence's LLVM rules,
the phases and `TB_*` limits and `packageTimeouts`, and the LLVM cache server. The JSON differs on purpose: the owner
chose no `--shape`, so tbdocs builds its own objects from tblaunch's (CONTRACT.md 7.5).

**Gaps**, each a contract change but the last:

| need | tbdocs where | tblaunch now |
|---|---|---|
| a runtime error's file and line | `captureRun`'s `stopped {header, error, file, line}`, tbrun's exit-5 message | rule R2 gives the event and its `text` (`liveness`), no file or line |
| files copied beside the exe | `tbrun --beside` (tbKMode's DLL stand-ins) | none |
| orphan COM servers ended after a run | `tbrun --no-reap` / `--reap-images` (Excel and the like), JSON `reaped` | none |
| per-phase timing lines | `TB_TIMINGS` (`lib/tb-timings.mjs`), lines appended to a file | the same figures in each result (`phases`, `marks`, `stageMarks`), not as lines |
| several projects in one warm compiler | `IdeSession` (`check_examples` without `--fresh`) | `serve` keeps one project for edits; each `open` starts a compiler |
| the environment reaching the compiler and the exe | `environment.mjs`, `PACKAGE_TEST_PORT`, `BUGREPRO_IMAGES` | inherited, as `ExeRun` sets `TBRUN_OUT`; the contract does not say so (a sentence, no change) |

Unsure: what happens to a MsgBox shown by a `[RunAfterBuild]` run in the compiler (tbrun reads the IDE's boxes; tblaunch's
`dialogs` is always `[]`).

**Not tblaunch's:** `check_examples`' batching, canaries, build-twice and bisection; the TWINSERV cache's filling;
`package_tests`' `expect.json` and its server; Drover. Not comparable: `bug_repro`'s `cli` mode (the compiler's own verbs),
`vb6run` (VB6), `build_speed` (the site), `run_gates` (starts no twinBASIC). Not planned, IDE-only (CONTRACT.md 7.5):
`--keep`, `--show`, `--hide`, `--port`, `dialogs` read from a page.

## 2. Driving the IDE: screenshots, the IDE and add-in tests

tbIDEAutomation's `spec/REQUIREMENTS.md` lists every way tbdocs operates or reads the IDE, and its DESIGN.md section 11,
"Completeness against REQUIREMENTS.md", maps each to a call: **the protocol covers it all, and every gap is tblaunch's
backend.** tblaunch 60.2's `IdeWebViewBackend` serves the lifecycle (`hello`, `configure`, `ready`, `quit`, `exiting`),
`subscribe`, `ide.get`, configure's `onDisconnect`, `registry` and `window` (without `scale`), `registry.*`, and
`wait.idle` for `ui` and `io`; `IaIdeBackend_Handle` answers every other method `unsupported`. `dialog.*` is listed and
its list always empty.

For some domains the library does the work and the backend only describes the IDE to it ("lib helper" below):
`IaElementTree`, `IaInputSink`, `IaCommandTable` and `IaMenuModel`, `IaLayoutModel`, `IaDialogModel` with
`IaServer.NativeCall`, `IaCompilerLink` with `IaSettle`, the private clipboard. The rest is the backend's alone.

**The gaps, by how many of tbdocs' tools each blocks:**

1. **Compile events and diagnostics** (`compile.started`/`ended`, `problems.get`, `compiler.get`, `compiler.crashed`,
   `safeMode`, waits on `compiler`): every tool waits for a settled compile. Lib helper (`IaCompilerLink`, `IaSettle`), and
   the relay has the events: what is missing is **the RelayFeed** joining them (WIP.md, Next 2).
2. **The element tree and input** (`IaElementTree`, `IaInputSink`): every click, menu, hit-test and rectangle; with them
   come `element.find`/`bounds`/`wait`, `menu.open`/`invoke` and the dialogs' buttons. Lib helpers.
3. **`command.execute`** (`IaCommandTable`): `executeIdeCommand` is in nearly every tool. Lib helper.
4. **Console, build and run** (`console.*`, `build.*`, `run.*`): `tbrun` and `tbbuild` on the IDE, the building and
   troubleshooting kits. Backend only.
5. **The project** (`project.get`/`open`/`close`/`readFile`/`saveAll`, `explorer.*`): the starting and projects kits;
   opening at launch is served. Backend only.
6. **Capture** (`capture.raster`/`text`/`vector`/`window`, with configure's `window.scale`, `quiet`, `substitutions` and
   `clock`): all of `shoot_docs`. Backend only, **the largest piece**; the vector capture's SVG is tbSkiaSVGInterop's.
7. **Dialogs and notifications** (`IaDialogModel`, the pickers through `NativeCall`/`dialog.queueAnswer`): the kits,
   `shoot_docs`' `inDialog`. Native boxes are suppressed today but not reported as dialogs.
8. **configure's other members** (`recents`, `network`, `firstRun`, `licence: "none"`, `shell`/`shell.requested`,
   `exitRequests`, `projectOpens`, `options.reset`) and `window.titleChanged`, `ide.internalError`, `notification.shown`:
   the projects and building kits, `shot-first-run`, `shot-open`.
9. **Editor, debugger, language, layout, options, theme, keymap, designer, add-ins' `toolWindow.*`/`web.*`/
   `registry.addins`**: single screenshot modules and tests.

Unsure: whether `ide.get` fills `responsive` and `locked`; whether `TB_ADDIN_TEST` reaches the IDE through tblaunch.

**The script runner** (`ide --script`) covers most of this today, over CDP: `tb.evaluate`, the relay's events
(`compiler`, `compilerEnded`, `done`/`settled` without rows, `console`, `build`, `safeMode`), `tb.answerDialog`,
`tb.page`, `tb.ide`, the rendering flags. It excludes `--automation` (CONTRACT.md 2.8). A port of tbdocs onto it would not
survive the IDE's move off WebView2, which is why the protocol exists (tbdocs' WIP.md, "The IDE automation protocol").

## 3. An order

1. **Section 1 first**: `tbbuild` and `tbrun` can move onto tblaunch with tbdocs mapping the JSON; the runtime error's
   file and line, `--beside` and the reaping are three small contract steps, put to the owner each. The rest of section 1
   is tbdocs' own.
2. **Then section 2 in the order of its list**: the RelayFeed (1) unblocks every waiting tool at once; the element tree
   and input (2) and commands (3) are lib helpers, so mostly a description of the page's state; capture (6) is the long
   one. tbdocs ports a tool once what it uses is served, comparing each run with its CDP run (its WIP.md).

Each step of either is the owner's word, and section 2's are tblaunch's backend work only: no change to the protocol is
needed for any of them.
