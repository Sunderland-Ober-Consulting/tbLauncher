# Phase 4: the docs repo's lanes on tblaunch

PLAN-launcher.md's Phase 4 is done when the docs repo's IDE and add-in lanes (`ide-test.bat`, `addin-test.bat`) pass
with tblaunch in place of `twinBASIC.exe` on a private install copy, and the owner has used it for a day. This is the
list of what stands between.

**Read first, then run** (2026-12-18): tblaunch 41.0, BETA 1063, the docs repo at `b5fed8a3`. The gap tables were read
from the code; "The first run" says what five lanes showed. The other lanes have not run on tblaunch yet.

## The first run

`jobs/docs-lanes.job.json`, run `20261218-231729-26516-5f07` (J-1571, 639 s): five lanes on the shipped IDE and on
tblaunch, through the stand-in (`experiments/docs-lanes/twinBASIC.cs`).

| Lane | Tests | Shipped | tblaunch |
|---|---|---|---|
| `export` | 9 | pass | pass |
| `debugger` | 8 | pass | pass |
| `starting` | 48 | pass | 45 pass, 3 fail |
| `sample10` | 7 | pass | pass |
| `help` | 97 | 96 pass, 1 skipped | 96 pass, 1 skipped |

- **The three failures are one gap, A2.** Each is about `--no-save-ide-settings`: the page has to see the flag
  (`g_DontSaveIdeSettings`), and the stand-in turned it into `--no-save`, which the page does not hear of. So a stand-in
  cannot close A2: tblaunch has to pass the flag on.
- **Add-ins load and work on tblaunch**, the help add-in's own window, its WebView2 and its settings included, and the
  docs repo's page hook works through the relay. The damaged projects' native boxes work too.
- The lanes took as long on tblaunch as on the shipped IDE (`starting` 367 s and 373 s, `help` 100 s and 101 s).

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
| A2 | `--no-save-ide-settings` and `--no-update-recent-files` are refused (exit 2) | `HostOpts.ParseArgs` refuses an unknown option | accept both and pass them on: the page parses them itself (`main2.js`, `g_DontSaveIdeSettings`, `g_DontUpdateRecentFiles`) |
| A3 | `StateGuard` refuses the start | standard output is no console, and neither `--no-save` nor `--settings` is given | the shim adds `--no-save`; built in, `--no-save-ide-settings` could count as it |
| A4 | the install must be the copy's own | without `--ide`, tblaunch takes `TB_IDE` or the Desktop's newest | the shim passes its own folder's path; built in, the folder of an exe named `twinBASIC.exe` |

A2 to A4 built in change the command line, so they are a new contract. **The shim needs none.** It waits for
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

No reason was found in the code why any other test should fail. B2 to B4 and B6 are tests of the shipped shell, not of
the IDE's page, so **the criterion is (the owner, 2026-12-18): every test passes but the ones that test the shell itself**.

## To run: what reading cannot settle

- **The windows of `detach` and `widgets`**, as `help`'s, belong to the compiler's process, owned by the host's window.
- **A damaged project's box and a person:** it comes from the `settings` verb, which tblaunch runs for at most 10 s
  (`ReadProjectSettings`). `starting` answers within that. A person may not: the box then goes by itself.
- **`troubleshooting`'s DevTools tests** find the window by its title and process. `OpenDevTools` is implemented.
- **Timing:** each lane's waits are the docs repo's, set for the shipped IDE.

## Not a lane's gap, but a drop-in's

Found on the way. No lane sees these, because the lanes replace `Shell` in the page:

- `hostAppObject.Shell` runs nothing but the `taskkill` of our own compiler: a command the page sends through it is
  logged as "not run".
- The WEBPAGE panel's second WebView2 is not hosted (nine members answer nothing).

Both matter for the criterion's other half, the owner's day of use.

## Steps proposed

1. A2 in tblaunch: `ide` takes `--no-save-ide-settings` and `--no-update-recent-files` and passes both to the page, and
   `--no-save-ide-settings` counts as `--no-save` too. A new contract, so the owner's word first.
2. All the lanes on both, with the stand-in passing the flags on (`--param ide=. --param addin=.`).
3. The failures sorted into gaps, expected differences and the shipped IDE's own, and this list brought up to date.
4. The owner decides on the rest of the built-in form (A1, A3, A4, B1) and the missing-file boxes (B4, B5).

The add-in lanes bring the add-in that root requests 30, 45 and 46 wait for: once one loads, those can be captured
with `--wire`, if the owner asks.
