# Phase 4: the docs repo's lanes on tblaunch

PLAN-launcher.md's Phase 4 is done when the docs repo's IDE and add-in lanes (`ide-test.bat`, `addin-test.bat`) pass
with tblaunch in place of `twinBASIC.exe` on a private install copy, and the owner has used it for a day. This is the
list of what stands between.

**Read first, then run** (2026-12-18 and 19): BETA 1063, the docs repo at `b5fed8a3`. The A and B gaps were read from the
code, the C gaps found by running every lane on contract 42; contract 43 closed C1 and C2.

## `help-offline` passes on both programs

Run `20261220-160121-48488-c846` (218 s; outputs in `out/docs-lanes/`), on the sources of 48.0 and the docs repo at `88345de1`, whose
`b8064191` mends the lane: 98 of 98 tests on the shipped IDE and on tblaunch. **So every lane meets the criterion.** A run just
before it (`20261220-155310-42484-f365`, `out/docs-lanes-run11/`) failed 20 tests on the shipped IDE and 7 on tblaunch, and does not count:
the docs session's `addin-test` ran its `help` lanes at the same time, on the same settings key.

## `help-offline`, after a build of the docs site

Run `20261219-150651-26936-441d` (92 s; outputs in `out/docs-lanes-run6/`), on the sources of 44.0: the lane starts now, and
fails the same way on both programs before its first test. The help add-in, with the help archive in it, does not compile
within the lane's 30 s ("its files not listed", no compile seen). The archive is 86.1 MB; the limit was set when it was
about 60 MB and took 8 to 10 s. **So nothing tells the two programs apart here yet**, and the limit and the archive are the
docs session's. Whether the compile is only slow or never ends is not known.

## Every lane on contract 46

Run `20261219-170458-33520-45f1` (2,379 s; outputs in `out/docs-lanes-run8/`): tblaunch passed 800 tests and skipped 7, where
45.0 passed 803. The difference is chance: NOTES.md, "Contract 46". The criterion is met as before, but for `help-offline`.

## Every lane on contract 44

Run `20261219-023821-42116-2df0` (1,492 s; outputs in `out/docs-lanes-run5/`), with tblaunch's windowed build as the copy's
`twinBASIC.exe` and no stand-in: tblaunch passed 803 tests, failed 8 and skipped 7; the shipped IDE 808, 3 and 7. The 8:
B2, B3, B4, B6, B7, C3, `symbols` and one of `break-into` (both programs fail those two). **So the criterion is met**, but
for `help-offline`, which did not start on either.

## Every lane on contract 43

Run `20261219-004546-36020-bcb7` (2,471 s; outputs in `out/docs-lanes-run4/`): tblaunch passed 798 tests, failed 11 and
skipped 7; the shipped IDE 805, 4 and 7. `integration`, `projects-import-crash` and `forms` pass whole. The 11: the seven
of the shipped shell itself (B2 to B7), C3, `symbols` (both fail it) and two of `break-into` (chance: two on the shipped
IDE as well). `help-offline` did not start on either, as before.

## Every lane on contract 42

`jobs/docs-lanes.job.json`: every lane on both programs (`20261218-233616-6668-e564`, 2,423 s), then the lanes that
differed three times over with the `browser` probe (`20261219-001755-7156-e9dd`, 1,099 s). The outputs are kept in
`out/docs-lanes-run2/` and `out/docs-lanes-run3/`.

| | Passed | Failed | Skipped |
|---|---|---|---|
| Shipped IDE | 807 | 2 | 7 |
| tblaunch | 783 | 26 | 7 |

The counts leave out `help-offline`, which stopped before its tests on both (the docs repo's built site was older than
its sources: `build.bat` there first). The 26:

| Lane | Tests | What it is |
|---|---|---|
| `integration` | 13 | **C1**, a gap: 4 runs of 4 |
| `projects-import-crash` | 2 | **C2**, very likely a gap: 4 runs of 4 |
| `datasheet` | 1 | **C3**: 4 runs of 4 |
| `troubleshooting-missing` | 4 | B3, B4 and B5 |
| `troubleshooting` | 2 | B6, and B7 |
| `build-and-exit-silent` | 1 | B2 |
| `symbols` | 1 | fails on the shipped IDE too: it expects an older beta's interface |
| `break-into` | 1 | chance: 2 runs of 3 failed on each program when repeated |
| `forms` | 1 | not settled: an IDE defect that shows now and then, in five tries. It failed in 2 runs of 4 here and in 0 of 4 on the shipped IDE, so it shows less often on tblaunch |

- **C1 (closed, contract 43): the browser's arguments.** The shipped program starts its WebView2 with
  `--disable-features=msEnhancedTrackingPreventionEnabled --disable-web-security`; tblaunch gave neither. So the page
  could not read an answer from another origin ("Failed to fetch"), which the IDE's AI conversations need. A `--script`
  run still gives neither: the script's page shares the IDE's browser process.
- **C2 (closed, contract 43): the project's state after a crash.** With the state not written, `LoadProjectMetaState`
  gave "" after the compiler's restart. The shipped IDE still saves ProjectState under `--no-save-ide-settings`, and so finds it again.
  What is not written is now kept in memory for the run.
- **C3: the window's side border.** The test takes `screenX` to equal `clientX`; here it is 7 more, since tblaunch's
  window keeps its left, right and bottom borders so that they resize it (`HostFrame`). Nothing is wrong in the page.
- **Add-ins load and work**, the help add-in's window, WebView2 and settings included, and so do the docs repo's page
  hook, the DevTools tests and the damaged projects' native boxes. `starting` passes whole since contract 42.

## How a lane starts the IDE

- The runner takes `--ide <install>\twinBASIC.exe`, and each lane copies that install's folder (`makeIdeCopy`, all but
  `projects` and `addins`), then starts the copy's `twinBASIC.exe` (`Lane.open`, `openNoProject`, or `launchOnDesktop`).
- The command line is `twinBASIC.exe --no-update-recent-files --no-save-ide-settings [<project>]`.
- The environment has `APPDATA`, `TEMP` and `TMP` of the lane's own, `TB_ADDIN_TEST=1`,
  `WEBVIEW2_USER_DATA_FOLDER` and `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` (`--remote-debugging-port=0`).
- The lane attaches over CDP through the profile's `DevToolsActivePort`, and a hook wraps `window.hostAppObject`.

**So no change in the docs repo is needed to try it:** an install folder under `%TEMP%`, named
`twinBASIC_IDE_BETA_1063`, whose `twinBASIC.exe` is ours, is passed as `--ide`. It needs `projects` too, which
`exportSample` and `includeProjects` read from it.

## Gaps that stop every lane

| # | Gap | Why | What closes it |
|---|---|---|---|
| A1 | tblaunch needs the verb `ide` | the lanes start `twinBASIC.exe` with no verb | a shim for the first runs; later, at the owner's word, tblaunch acting as `ide` when its file is named `twinBASIC.exe` |
| A2 (closed, contract 42) | `--no-save-ide-settings` and `--no-update-recent-files` are refused (exit 2) | `HostOpts.ParseArgs` refuses an unknown option | accept both and pass them on: the page parses them itself (`main2.js`, `g_DontSaveIdeSettings`, `g_DontUpdateRecentFiles`) |
| A3 (closed, contract 42) | `StateGuard` refuses the start | standard output is no console, and neither `--no-save` nor `--settings` is given | the shim adds `--no-save`; built in, `--no-save-ide-settings` could count as it |
| A4 | the install must be the copy's own | without `--ide`, tblaunch takes `TB_IDE` or the Desktop's newest | the shim passes its own folder's path; built in, the folder of an exe named `twinBASIC.exe` |

A1 and A4 built in would be a new contract. **The shim needs none.** It waits for
tblaunch, gives back its exit code, and drops its log (B1). The pid the lane holds is then the shim's: the job and
`taskkill /T` still end everything, and `code-editor`'s "the IDE has closed" test needs the shim to end when tblaunch does.

## Gaps that fail particular tests

| # | Lane and test | Gap | Kind |
|---|---|---|---|
| B1 | `build-and-exit-silent`, the unused error | asserts an empty stdout; tblaunch writes its log there | the shim drops it; built in, a way to turn the log off |
| B2 | `build-and-exit-silent`, the reached error | asserts that the shipped IDE **hangs** and prints nothing; contract 41 ends it with exit 5 and a message | ours is better on purpose: an expected difference, never to be copied |
| B3 | `troubleshooting-missing`, `twinBASIC_ide_win32.dll` | asserts a box about the shipped shell's own DLL; tblaunch does not use that file and starts | expected difference |
| B4 | `troubleshooting-missing`, `twinBASIC_win32.dll` | asserts the box "shutdown", a defect of the shell; tblaunch shows no native box for a missing file | expected difference in text. A person without a console sees nothing but a window that closes: worth a box of our own |
| B5 | `troubleshooting-missing`, the control and the missing variant | assert a native box that names the file and gives the link; tblaunch logs `compiler failed` and answers port 0 | **a real gap**: a person gets no message |
| B6 | `troubleshooting`, the connection that cannot be made | starts with `--debug`, which tblaunch refuses. The flag is not the page's: the string is in the shell's DLL, and the page turns port 8075 into 9015. Inferred: the shell answers 8075 under `--debug` | developer mode; expected difference, or one line if the owner wants it |
| B7 | `troubleshooting`, a linked package's missing file | asserts the box "shutdown", which the docs repo has as a defect of the shell (`missing-linked-package-restart-box`); tblaunch shows none | expected difference |

B2 to B4, B6 and B7 are tests of the shipped shell, not of
the IDE's page, so **the criterion is (the owner, 2026-12-18): every test passes but the ones that test the shell itself**.

## A person, not a lane

- **A damaged project's box:** it comes from the `settings` verb, which tblaunch runs for at most 10 s
  (`ReadProjectSettings`). A person may not answer within that: the box then goes by itself.

## Not a lane's gap, but a drop-in's

Found on the way. No lane sees these, because the lanes replace `Shell` in the page:

- `hostAppObject.Shell` runs nothing but the `taskkill` of our own compiler: a command the page sends through it is
  logged as "not run".
- The WEBPAGE panel's second WebView2: hosted since contract 45.

Both matter for the criterion's other half, the owner's day of use.

## Steps proposed

**C3 is accepted as an expected difference, and tblaunch is to act as `ide` when its file is named `twinBASIC.exe`** (the
owner, 2026-12-19).

1. Contract 44, [CONTRACT-44-draft.md](CONTRACT-44-draft.md): built, which closes A1, A4, B1, B5 and `Shell`'s links.
2. The WEBPAGE panel: [CONTRACT-45-draft.md](CONTRACT-45-draft.md), built; every lane on it as on contract 44.
3. `help-offline` on both: passes (above).
4. The owner's day of use, with `Shell` and the WEBPAGE panel (above) first.

The add-in lanes bring the add-in that root requests 30, 45 and 46 wait for: once one loads, those can be captured
with `--wire`, if the owner asks.
