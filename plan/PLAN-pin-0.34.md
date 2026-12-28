# tbIDEAutomation pinned at 0.34.0 (protocol 1.2)

**Taken and built** (2026-12-28): the owner took both decisions as recommended; steps 1 and 2 are built and checked
(src/launcher/NOTES.md, "Contract 69"); step 3 done: installed as 69.0 from `f23060d` (`jobs/install.job.json`,
`20261228-223400-76604-dd70`), tagged `69.0`, its `twinBASIC.exe` in the IDE copies.

A plan, written 2026-12-28, for the owner's word. The library's session told this one on 2026-12-28 that 0.34.0 is on
its origin (tag `0.34.0`, commit `7f47adb`), the answer to the open point contract 67 left: `addinsRoot` is one string,
and `--addins` may be given more than once. The owner chose a list (the library's DESIGN.md decision 27). It is a
contract change (proposed as **contract 69**): `hello` says protocol 1.2 and `compiler.get` gains a member. Nothing is
built yet; the submodule is still at 0.33.0 (`3f08894`), and its tags were fetched to read the change.

## What 0.34.0 changes (`git diff 0.33.0 0.34.0`)

Between 0.33.0 and 0.34.0 the library has two releases, 0.33.1 (GitHub releases of its `.twinpack`, no source) and
0.34.0. Of its sources, three change and none is added, so `tBLaunch.json`'s 32 includes stay:
- `IaProblems.twin`: **`IaCompilerModel.AddinsRoot() As String` is replaced by `AddinsRoots() As Collection`**, the
  `--addins` folders as Strings (full paths, in order, no trailing separator; an empty Collection or Nothing with none).
  `IaCompilerViews` writes `compiler.get`'s new `addinsRoots` from it, and `addinsRoot` as the first folder followed by
  `\` and the compiler's arch, or `""`: the same value tblaunch 67.0 and 68.0 build themselves.
- `IaWire.twin`: `ProtocolMinor` is 2, so `hello`'s `protocol` is `{major: 1, minor: 2}`.
- `IaLibrary.twin`: the version, 0.34.0.

Its conformance suite gains two checks that skip for an IDE speaking 1.1: `addin.test.mjs`'s "compiler.get's
addinsRoots names the --addins folder, and addinsRoot its subfolder of the arch", which runs only when the suite is
given `--addins` (`run.mjs --addins <dir>`, `TBIA_ADDINS`), and `problems.test.mjs`'s `addinsRoots` `[]` without
`--addins`. Its `lifecycle.test.mjs` user-state case runs again when another twinBASIC program ran beside it.

## What tblaunch changes

1. **The pin**: the submodule at `0.34.0`; `IA_LIBRARY_WANTED` (`Sources/Automation/AutomationLib.twin`) `0.34.0`;
   `topics/Building.md`'s list of pins. `build.mjs` refuses a build where the two disagree (`tools/ia-library.mjs`).
2. **The backend** (`IdeWebViewBackend` in `Sources/Ide/IdeAutomation.twin`): `IaCompilerModel_AddinsRoot` goes, and
   `IaCompilerModel_AddinsRoots` returns a new Collection of `HostOpts.AddinsDirs`' Strings (already full paths, in
   order, no trailing separator: contract 67), empty without `--addins`. `IdeAddins.FirstRoot` goes with it, since the
   library now builds `addinsRoot`.
3. **What a client sees**: `hello`'s `protocol` is 1.2, where 68.0 says 1.1; `compiler.get` has `addinsRoots`;
   `addinsRoot` is unchanged. `hello` lists the same names. Nothing else.

## The checks

- **`experiments/automation/lifecycle-check.mjs`**: `lifecycle`'s "hello: protocol" moves to 1.2 (as it moved to 1.1 at
  65); `compiler` checks `addinsRoots` is `[]`; `addins-none` the same; `addins-two` that it is `[A, B]` in that order,
  for win32 and win64, after `compiler.restart` too.
- **The conformance unit given `--addins`** (decision 2): `experiments/automation/conformance.mjs` builds the suite's
  `test/conformance/addin/ConformanceAddin` with the job's tblaunch into `<jobdir>\addins\win32` and `\win64` (as the
  library's own conformance job does, and as `addins-facts`' `hook` unit did) and passes `--addins <jobdir>\addins` to
  `run.mjs`. The `addinsRoots` case then runs and is to pass; the shortcut case still skips, for `console.wait` and
  `input.key`, which tblaunch does not serve yet. Without `--addins` the new case skips and the count stays.
- `jobs/automation.job.json` whole (22 units), and `jobs/relay-hold.job.json`, as at each pin move.
- Expected: conformance 128 tests, 42 passed on 68.0; with the pin and `--addins`, 129 tests (the new case) and 43
  passed, none failed. The problems case's `[]` assertion sits in a case that passes already, so it adds no count.

## Decisions for the owner

1. **Its own contract, 69, installed as 69.0**, as 65 was for protocol 1.1: a client sees `hello`'s protocol change and
   a new `compiler.get` member. Recommended: yes.
2. **The conformance unit builds ConformanceAddin and gives the suite `--addins`**, so that the library's add-in checks
   run against tblaunch as they will once the console and input models are built. It adds two `tblaunch build` runs
   (win32 and win64) to the unit, a few seconds each. Recommended: yes.

## Steps, once taken

1. The pin, `IA_LIBRARY_WANTED`, the backend's `AddinsRoots`, the checks, `Building.md`'s pin list; the automation and
   relay-hold jobs. One commit, with the gitlink.
2. CONTRACT.md 2.8 (`hello`'s protocol 1.2, `compiler.get`'s `addinsRoots`; section 8's open point on `addinsRoot`
   answered), Version 69, CHANGELOG.md, NOTES.md, the version; the jobs again on 69.0's sources. One commit.
3. The install, the `69.0` tag and the IDE copies' `twinBASIC.exe`, at the owner's word.
