# A new twinBASIC BETA

tblaunch is checked against BETAs up to 1064 (1059, 1060 and 1061 skipped and unchecked); 1010 is the oldest it accepts.
The re-check of a new beta needs the owner's yes, since it runs `tbbuild`. NOTES.md's "BETA 1064 re-check" is the model.

1. Check that the LLVM cache server's registration pipe is still the version tblaunch's lease expects (v6: the UTF-16 name
   in the compiler DLLs). The lease depends on it.
2. A fresh `tbbuild` oracle, and the old build against the new compiler; redo the pairs where `tbbuild` ran out of time
   under load.
3. The beta in both `CHECKED_BETAS` (`CompilerVersion.twin`, and the checks' own list), a check case, and the job files'
   default `beta`: a new contract.
4. The second half of the re-check, then the landing job.
5. The About picture against the noise rule's limits: About's border reached exactly 48 levels on 1055 and 1063, the band's
   limit, with no margin. If a beta goes past it, About fails on every host; the documentation repository decides a wider
   band.

## BETA 1067, in hand (from 2026-12-29, on the owner's word)

Begun with tblaunch 74.0 as released. It moves to NOTES.md, "BETA 1067 re-check", when it is done.

**What 1067 changed.** Eight files differ from 1064's install: the two compiler DLLs, `twinBASIC_ide_win32_2.dll`, `main.js`,
`build.js`, and the packages VBRUN, VB and WinNativeCommonCtls. The cache server's pipe is still v6 (step 1: done). `main.js`
gained some statements in the form designer, and one thing that is the host's to do:

**`EnableWindow:<handle>`.** Once a compiler has the project loaded, the page asks it for a window (root request 48,
GetIDEHandle) and gives the host the answer as `ReadFileDataBase64("EnableWindow:<handle>")`. Measured by
`jobs/ide-handle.job.json`: it is the IDE's own main window, in the shipped IDE and under tblaunch, and the shipped host
enables it. With that window disabled from outside, and the compiler restarted, the shipped 1067 has it enabled again, and
tblaunch 74.0 leaves it disabled (`20261229-211124-16600-2048`), since it takes the text for a file's path and answers "".
So under 74.0 a window left disabled when a compiler goes, as by a program's dialog, stays so. That a dialog does leave
it disabled was not tried. **Built, not committed and not installed:** in `HostApp.ReadFileDataBase64`, `EnableWindow:<n>`
enables the window when `<n>` is tblaunch's own form, no other, and answers ""; `48=GetIDEHandle|none` is in `Codec.twin`'s root
names and in `probe/applayer.mjs`. The job then passes 3 of 3 on 1067 (`20261229-213131-34888-e09a`): tblaunch's window is
enabled again after the next compiler's start, as the shipped IDE's is.

**The jobs, on 74.0's sources with `--param beta=1067`:**

| job | result |
|---|---|
| `automation` | 57 of 57 (`20261229-201300-31436-47c2`), and the two load units (`20261229-211742-31204-7d82`) |
| `relay-hold` | 3 of 3 (`20261229-203310-60680-4b03`) |
| `ide-tree` | 26 of 26 (`20261229-203358-24580-5231`) |
| `landing` | 30 of 31 (`20261229-211016-14556-8dcd`): `3-run` has 258 findings, in 253 samples |

**`3-run`'s findings are all of two packages**, VBCCR18 (150) and VBFLXGRD18 (108), nearly all "No such interface supported"
(-2147467262). On 1064 the same check had none that evening (`20261229-200341-39696-0482`). **The shipped 1067 raises the
error too**, with no tblaunch in it: `jobs/beta-controls.job.json` has the shipped IDE run a small staged batch of each
package (`20261229-212710-76608-96ef`). In the shipped 1067 both samples begun of each raised it, and in the shipped 1064 none
did. (Of VBCCR18's batch the probe counted two samples begun on 1067 and one on 1064, which was not looked into.) One sample
by itself runs on both, in the shipped IDE (`20261229-212458-54848-1bfa`) and under tblaunch (`20261229-212542-79268-375b`).
**So it is 1067's and not tblaunch's.**

**Two samples of the package in one project bring it on** (`jobs/beta-bisect.job.json`, `20261229-220441-57060-a739`, with
tblaunch 74.0): VBCCR18's `CheckBoxW.md#2` with `#5`, and VBFLXGRD18's `Enumerations/CellsAndAppearance.md#1` with `#2`. On 1067
one of the two raises the error; each by itself does not, and on 1064 the pair does not. Not every pair does: VBCCR18's
`Animation.md#2` with `CheckBoxW.md#1` ran clean. What the two samples share that matters was not looked into. The job's
`vbflxgrd18` unit counted as failed only for its time limit; the single runs after it show the pair to be the smallest.

**Left:**
1. Contract 75 (5 below), which has the window command: installed as 75.0.
2. `jobs/beta-recheck.job.json --param beta=1067 --set b2`, **done** on 2026-12-29 and 30 on the 75.0 sources (below). **`b1` is done** (2026-12-29, the
   window command in): of 456 pairs 451 same, 3 explained (as on 1064), 2 unexplained (`20261229-213204-63056-d2cf`, 29
   minutes), the 2 `tbbuild`'s exit 3 against tblaunch's 0, at 94% load; those two again, both arches, 4 of 4 same
   (`20261229-220117-69304-08f5`). So 453 same, 3 explained, 0 unexplained. The compile check 10 of 10 in both. The full
   pass's results are `out/recheck/1067/b1-full.json` and `oracle-full.json`, since the second run wrote over `b1.json`.
   **`b2`'s build mode is in parts from job file 0.11** (2026-12-29, the owner): `b2-build-1` to `-8` for the
   pairs that cannot register, `b2-build-guarded` for those that can (it alone holds the registry guard), and
   `b2-build-merge`, which writes `b2-build.json` and fails if a pair is missing or in two parts. The one unit it replaces,
   `b2-build-mode`, kept for its whole run the width it started with, one lane in the run begun on 2026-12-29. To run them
   alone: `--only "b2-build-*"`, with `--param only=<regex>` for some of the pairs. Tried on the 72 sample pairs
   (`20261230-003626-52276-b872`): each pair in one part, 70 as in the full run, 2 of known kinds differing in the one and not
   in the other; the parts took 61 to 128 s, the guarded unit 763 s for its 36 pairs.
   **`b2`** (`20261229-221025-70868-dc35`, 8,716 s, 85 to 95% load): row-order 416 of 416, ws-check 541 of 541, handshake 55
   of 55, spawn-matrix, kill-check and compile-check passed, flake-loop 0 timeouts, corpus 456 pairs 453 same, 3 explained, 0
   unexplained, folder-check 792 of 793 (`interface-extends-itself` win32, as on 1064), np4 text checks 3 of 4 (the known
   early-publish note). `codec` tested nothing: this repository has no `probe/run10.sock`, a capture. Build mode 431 same,
   6 explained, 19 unexplained, 112 guarded builds with 0 registry differences (`out/recheck/1067/b2-build-full.json`).
   - **8 of the 19 are 1067's own: its win64 compiler crashes building a Standard DLL** (ACCESS_VIOLATION at
     `twinBASIC_win64.dll+0047F82B`): `addin-shortcut-ctrl-alt`, `on-property-ignored`, `printtext-colorrgb-ignored`,
     `raiseevent-plain-html-typeerror`, `rootfolder-parent-error`, `toolwindow-no-id`, `layout-loses-addin-toolwindow` and
     `toolwindow-show-suggested-size`. Both sides give exit 5, `tbbuild` with "the build did not start". On 1064 all
     eight build on both sides, both arches (`20261230-003616-188332-de79`), and on 1067 so do win32 and the 12 other win64
     Standard DLLs. What the eight share was not looked into.
   - The other 11 are of known kinds: the four known since 1042, 512-byte size units (Sample 1b and Sample 6 win32,
     `step-key-leaves-step-pending` win64), the `[PACKAGE CHECK]` lines (`_Standard EXE (+VBCCR)` win64, Sample 27 both
     arches), and tbbuild's exit 3 (`vb6-attribute-lines-no-effect` win64).
3. Telling the documentation repository's session of the error in the two packages (the pairs above are small reproducers)
   and of the win64 DLL build crash (2 above).
   Until 1067's defect is gone or known to the check, `landing`'s `3-run` fails on 1067, now the job's default.
4. **The checks of the 75.0 sources on 1067, done** (2026-12-30, PicoLanes 0.33.0): `ide-handle` 3 of 3 (`20261230-005808-207660-bb21`),
   `relay-hold` 3 of 3 (`20261230-005832-145792-2d80`), `ide-tree` 26 of 26 (`20261230-005846-133488-79cc`), `automation` 59 of 59
   (`20261230-010858-60404-76a7`), `landing` 29 of 31 (`20261230-005936-193928-eb9c`). Its two: `3-run`, 253 findings, every one in
   VBCCR18 or VBFLXGRD18 (1067's error, above), which passes on 1064 (`20261230-013753-126044-4f87`); and `json-same`, the
   "not checked against" note that the installed 74.0 gives for 1067 (24 of 24 the same since the install, `20261230-122709-108252-4078`), 24 of 24 the same on 1064
   (`20261230-014124-36024-4532`). `release-check` 4 of 4 on the commit (`20261230-122439-115264-3d05`).
5. **Contract 75, tblaunch 75.0, installed from `32cc799` on 2026-12-30 (`20261230-122644-145892-dbb3`):** the beta in
   both `CHECKED_BETAS`, the check case, the window command, and the job files' default `beta` 1067. `run-expect` and
   `rebaseline` stay at 1064 until 1067 has baselines (step 3 above). Then the baselines, and the About picture (step 5).

## Facts that wait

Facts that wait for a reason to look: BETA 1064's compiler DLLs hold a pipe name prefix `\\.\pipe\twinBASIC.` that 1063's
lack. What makes a name from it was not looked into.

**Safe Mode's checks need a project that crashes the compiler** (`projects/crash-compile`, from the documentation
repository's `generic-array-type-argument-crash`). When a beta fixes that defect, those checks need another project
([Liveness.md](Liveness.md)).
