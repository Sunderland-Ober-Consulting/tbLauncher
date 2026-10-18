# Draft for CONTRACT.md: `tblaunch ide` (version 9)

From webview-ide, for launcher-re 21 to edit and commit at the user's word. The code is on branch `webview-ide`, in the
commit "webview-ide stage 1: tblaunch ide". `contractVersion` is still 8 there: the bump is left to the CONTRACT edit.
Reviewed by launcher-re 21 (2026-10-18): approved for merge after R7 lands and the branch is rebased. Its point (c), the
state rule for automated use, is in section 2.8 below.

---

### 2.8 `ide [<project>]` (version 9)

`tblaunch ide [<project>] [--ide <twinBASIC.exe>] [--settings <app>] [--no-save] [--udf <dir>] [--log <file>]
[--answer-dialogs] [--exit-after <s>] [--shot <png>] [--size <w>x<h>] [--buildAndExit32 | --buildAndExit64]`

**It opens a window on the desktop it runs on.**
- Run from a shell, it opens the IDE on the user's own desktop.
- Tests and tools start it only on a private desktop: the docs repo's `launchOnDesktop`, or a broker lease.
- They pass `--no-save` or `--settings <app>` (the IDE state, below).
- On 2026-10-18 a test ran `tblaunch ide --bogus-only-check` from a shell. The unknown option was then handed on
  to the page, as `twinBASIC.exe` does, and the IDE opened on the user's desktop. Hence the refusal below.

**What it does.** It shows the install's own IDE page in a window of tblaunch's, as the install's `twinBASIC.exe`
shows it.
- The window is a WebView2. The page gets a `hostAppObject` of tblaunch's, the 60 members the page calls
  (plan/facts-host.md).
- The page is served by the install's page server, `bin\twinBASIC_win32.exe --ide=<tblaunch's pid>`.
- The compilers the page asks for are `bin\<variant>.exe [--nocompile] --compiler=<the window's handle>`, the variant
  as the page names it.
- The page talks to its compilers directly: tblaunch only starts them, and ends one when the page asks
  (`Shell("taskkill /PID n /F")`, honoured for a compiler of tblaunch's only).
- `--ide` is the install's `twinBASIC.exe`, as for every verb: it is not this verb.
- `<project>` is handed to the page as `twinBASIC.exe` hands its argument (`GetCmdLine`), so it opens at the start.
- So are `--buildAndExit32` and `--buildAndExit64`, the page's own options.
- **Any other argument that starts with `-` is refused**: exit 2, the message and the usage on standard error,
  nothing on standard output.
- The command line is checked before any window, page server or WebView2 exists, so a refusal shows nothing.
  `experiments/webview-ide/ide-refusals.mjs` checks eight cases: seven bad command lines and the guard below.

**The IDE state.**
- By default `tblaunch ide` reads and writes the shipped IDE's own state (`twinBASIC_IDE`), by design, for a person
  using it in place of `twinBASIC.exe`.
- **Every automated use must pass `--no-save` or `--settings <app>`**, so that the user's IDE options are never
  written. That covers tests, the screenshot runner and any tool. It is the docs repo's IDE_FLAGS rule for every tool.
- **It is enforced.** When standard output is not a console (a file or a pipe: a tool is starting it) and neither
  option is given, `ide` is refused with exit 2, before anything starts. A person at a console may use the shipped
  IDE's state.
- The repository's own runners pass both (`experiments/webview-ide/run-tbide.mjs` and `compare-start.mjs`:
  `--settings tbide-test --no-save`).

| Option | Meaning |
|---|---|
| `--settings <app>` | The IDE state is read from the GetSetting app `<app>` first, then from the shipped IDE's `twinBASIC_IDE`, and written only to `<app>`. Without it, the state is the shipped IDE's, read and written. The licence key is read from `twinBASIC_IDE` and never written |
| `--no-save` | No IDE state is written |
| `--udf <dir>` | The WebView2 profile. Default `%LOCALAPPDATA%\tblaunch\ide` |
| `--log <file>` | The log (standard output) is also appended to the file. The licence key and the `PUBLISHER` entry are never in it |
| `--answer-dialogs` | The page's alert, confirm and prompt boxes are accepted and logged, not shown. The host's own file dialogs are not shown either |
| `--exit-after <s>` | Ends the run after that many seconds, exit 0 |
| `--shot <png>` | With `--exit-after`: the page is captured to the file first (CDP `Page.captureScreenshot`, in process) |
| `--size <w>x<h>` | The window's outer size in logical pixels. Without it, the window takes the rectangle and state the IDE saved (the `Window` key), else 1280x880, and saves them at the end |

**Its children** are started as the compiler is (6.1): each in a job of its own with
`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, suspended until it is in the job, stdout on an overlapped named pipe, and the
42-byte handshake read for the page server and the compilers. The differences from 6.1:
- stdin and stderr are the NUL device (ChildErr follows the one compiler of `compile`, `build` and `run`);
- there is no `--stub`;
- the version gate (`DllVersion.Gate`) is applied to each compiler the page asks for, not to the page server.

A compiler the gate refuses, or that gives no handshake, is answered with port 0: the page then stops, as the shipped
shell's page does. Every child ends with tblaunch, however tblaunch ends. Source: `Proc.StartChild`,
`Proc.RunCapture`, `Proc.EndChild`; `Sources/Ide/`.

**How it ends.** Closing the window asks the page (`WINDOW-CLOSE`). The page saves or asks, then calls `Exit`, and
tblaunch ends with its children.

**Streams.** The log goes to standard output, a line per event with milliseconds since the start. Nothing is promised
about its lines. There is no `--json`.

**Exit codes:**
- 0: the page called `Exit`, or `--exit-after` ran out;
- 1: it could not start (no install, the page server, the WebView2);
- 2: a mistake in the command line, found before anything starts.

**Needs** the WebView2 runtime (Evergreen), which the IDE itself needs.

### Version 9 (2026-10-18)

The `ide` verb, asked for by the owner (plan/PLAN-webview-ide.md section 12: tblaunch as a stand-alone UI test machine
for the IDE). Changes from version 8:

- **`tblaunch ide`** (section 2.8). In version 8, `ide` is an unknown command (exit 2).
- **tblaunch carries two packages:**
  - a vendored copy of the install's WebView2 package (MIT), with its own project id and added CDP events,
    `CapturePreview` and `WindowCloseRequested`;
  - the WinNativeForms package.
- **Start-up costs about 6 ms more** (`echo`: win32 29 to 35 ms, win64 25 to 31 ms, medians of 30). A run that is not
  `ide` also loads `advapi32.dll` and `comctl32.dll`, and no WebView2 DLL.
- **Size:** `tblaunch.exe` grows from 1.53 to 2.48 MB, `tblaunch64.exe` from 2.34 to 3.69 MB, and the stripped packs
  from 677 to 945 KB.
- `contractVersion` is 9. Nothing else changes: `compile`, `build`, `run`, `broker`, impexp's commands and their output
  are version 8's.

---

## Two points for the editor

- **The package's licence: settled by the user (2026-10-18).**
  - `pack-stripped --drop-md` now keeps licence files (`LICENCE.md` and `LICENSE.md`, in any folder).
  - `--keep-md <pattern>` keeps other `.md` files.
  - Commit "pack-stripped --drop-md keeps licence files", with 2 new tests; 38/38 pass.
  - The stripped pack then holds `Packages/WebView2Package/LICENCE.md` and is 945 KB.
  - Still to decide: the released exes contain the package too, so a release may want the notice beside them.
- **What the tests compare.** The compile-check median you named, `hlLaunchToDone` 1254 ms, is the headless
  reference's (spike/headless.mjs), which tblaunch does not touch. The tblaunch figures to compare are
  `tbStartToDone` 848, `tbLaunchToDone` 841 and `tbWall` 1564 ms (r42a). The new build's numbers are in the review
  message.
