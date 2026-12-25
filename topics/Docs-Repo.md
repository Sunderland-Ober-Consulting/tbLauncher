# tblaunch and the twinBASIC documentation repository

The twinBASIC documentation repository (public) and tblaunch share code both ways. Its session is the docs session; each
side tells the other before changing what the other uses.

## What tblaunch takes from it

- **`impexp` and `broker`:** tblaunch compiles the documentation repository's `scripts/impexp` and `scripts/broker` modules,
  listed in `src/launcher/tBLaunch.json` by relative paths that assume this checkout sits inside the documentation
  repository's `.claude/`. A module renamed or added there, a public name tblaunch also has, or a change to the members of
  `ImpexpSource` or `BrokerHost`, is done with the tblaunch session.
- **The screenshot modules:** tblaunch copies four shared modules (`shot-change`, `shot-settle`, `png-decode`,
  `shot-caption`) into `src/launcher/Resources/RUNNER/`, and its script runner's `tb-std.js` carries them built in. **The
  documentation repository is canonical for them**: a change there reaches tblaunch at its next install. The four may import
  only one another. A change to `tb-std.js`'s own surface is a contract change.
- **The test scripts** under `experiments/`, `phase2/`, `phase3/`, `tests/` and `tools/` load its `scripts/lib/` modules
  and read its `test/` and `bugs/filed/` folders, from the same place: two levels above the checkout.
- **The screenshot rules are the documentation repository's** (the owner: "the rules must be the same for tbdocs'
  shooter"): its noise rule and its capture loop.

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
