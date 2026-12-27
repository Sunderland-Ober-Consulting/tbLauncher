# tblaunch and the twinBASIC documentation repository

The twinBASIC documentation repository (public) and tblaunch share code both ways. Its session is the docs session; each
side tells the other before changing what the other uses.

## Where it is

**`tools/docs-root.mjs` says where the documentation repository is**, for every script here: `TB_DOCS`, else the first
line of `docs.path` in the checkout's root (not committed: a path, absolute or relative to the checkout), else the folder
two levels above the checkout (a checkout in the documentation repository's `.claude/` needs nothing set). A script loads
the repository's modules with `docsImport("scripts/lib/<name>.mjs")` and names its files with `docsPath(...)`; nothing
counts `..` out of the checkout. `requireDocs()` refuses a place that is not the repository, naming where it came from.

- **`src/launcher/tBLaunch.json` keeps its relative names** (`../../../../scripts/impexp/...`): tblaunch reads the file
  itself (CONTRACT.md), and a name in another form would be a contract change. `tools/tblaunch-json.mjs`, which `build.mjs`
  and the checks read it with, moves a name that goes through the folder two levels above the checkout to the
  documentation repository (`reroot`), so a checkout elsewhere builds too. `tblaunch build src/launcher` by hand works only
  in a checkout inside the documentation repository.
- **The documentation repository finds the installed tblaunch** by looking in each folder directly under its own
  `.claude/` (its `scripts/lib/tblaunch-install.mjs`): an install made in a checkout elsewhere is not found by its tools.

## What tblaunch takes from it

- **`impexp` and `broker`:** tblaunch compiles the documentation repository's `scripts/impexp` and `scripts/broker` modules,
  listed in `src/launcher/tBLaunch.json`. A module renamed or added there, a public name tblaunch also has, or a change to
  the members of `ImpexpSource` or `BrokerHost`, is done with the tblaunch session.
- **The screenshot modules:** tblaunch copies four shared modules (`shot-change`, `shot-settle`, `png-decode`,
  `shot-caption`) into `src/launcher/Resources/RUNNER/`, and its script runner's `tb-std.js` carries them built in. **The
  documentation repository is canonical for them**: a change there reaches tblaunch at its next install. The four may import
  only one another. A change to `tb-std.js`'s own surface is a contract change.
- **The test scripts** under `experiments/`, `phase2/`, `phase3/`, `tests/`, `tools/` and `lanes-scratch/` load its
  `scripts/lib/` modules (and its `node_modules/ws`), read its `test/`, `bugs/filed/` and `docs/` folders, and run its
  `tbbuild` and `tbrun` where a check compares with them; `3-run` (in `landing`) checks its pages' samples.
- **The screenshot rules are the documentation repository's** (the owner: "the rules must be the same for tbdocs'
  shooter"): its noise rule and its capture loop.

## Moving here

**Nothing is vendored** (the owner, 2026-12-27). tbdocs is to move from its own scripts to tblaunch; once tblaunch is ready
for it, what tblaunch takes from the documentation repository moves into this repository, and tbdocs takes tbLauncher as a
submodule. **The broker belongs in PicoLanes**, a move the owner coordinates. What tblaunch's build takes from there today
(the documentation repository at `3cbefcba`):
- **tblaunch's sources** (`src/launcher/tBLaunch.json`): `scripts/impexp/src/Sources/` (11 files), `scripts/broker/src/Sources/`
  (9), and `scripts/lib/`'s `shot-caption.mjs`, `shot-change.mjs`, `shot-settle.mjs` and `png-decode.mjs`.
- **`build.mjs` and `phase2/lib.mjs`**, by `docsImport`: `scripts/lib/`'s `tb-ide.mjs` (the private desktop, through
  `tb_windows.py`, which needs Python), `tb-ide-copy.mjs`, `tb-install.mjs` and `tb-project.mjs`, and what they import:
  `scripts/impexp.mjs`, `lib/cli.mjs`, `lib/repo-paths.mjs`, and `scripts/lib/`'s `harness-settings.mjs` (which reads the
  repository's `test/harness.json`), `tb-broker.mjs`, `tb-cdp.mjs`, `tb-click.mjs`, `tb-defaults.mjs`, `tb-ide-console.mjs`,
  `tb-input.mjs`, `tb-timings.mjs`, `tb-wait-record.mjs` and `tb-wire.mjs`.
- The test scripts load more of `scripts/lib/` ("What tblaunch takes from it", above).
The documentation repository is MIT-licensed ("Copyright (c) 2022 twinbasic"): its notice goes with whatever moves.

## What it takes from tblaunch

- Its tools load tblaunch's installed `tblaunch64.exe` with `tools/tb-control.mjs`, a client of the control channel: tell the
  docs session before changing either, and hold a change while it says a run of its uses them.
- Its lanes run on `tblaunch ide`, and the published pictures may be taken on tblaunch, as long as they match the shipped
  IDE's.

## The documentation repository's conditions

Its repository is public, its tools, notes and commit messages included. A change made there by this session follows its
`WIP.md`, and:

- Nothing there says where `tblaunch.exe` comes from; it may be committed there as a binary one day, described by its
  command line and behaviour only.
- No protocol detail in its prose: no channel, message or method names, opcodes or frame formats; describe behaviour. (A
  `BUGS-TO-REPORT.md` entry names the messages a developer needs.)
- Its `scripts/lib/tb-wire.mjs` stays a minimal, uncommented decoder.
- **A suspected defect of twinBASIC found here goes there**: a lead in its `WIP.BugHunt.md`, or, once narrowed, an entry in
  its `BUGS-TO-REPORT.md` with a reproducer under `bugs/`. This repository keeps no list of its own.
