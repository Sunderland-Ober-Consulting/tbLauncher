# Contract 44: `ide` for a person, and as `twinBASIC.exe`

**Approved as proposed (the owner, 2026-12-19), and built** (CONTRACT.md 2.8; NOTES.md, "Contract 44"). It closes A1, A4, B1, B5 and the `Shell` gap of
[PLAN-phase4-lanes.md](PLAN-phase4-lanes.md). The owner accepted C3 the same day.

## What the shipped IDE does

Measured on BETA 1063 by `jobs/drop-in-probe.job.json` (runs `20261219-021235-36900-ba5f`, the page, and
`20261219-021318-38212-8eab`, the rest), but for the rows marked *lane*, which the docs repo's `troubleshooting-missing`
lane asserts and the shipped IDE passed.

| Missing | Box | Then |
|---|---|---|
| `bin\twinBASIC_win32.exe` and its variants (*lane*) | titled `twinBASIC IDE`: `ERROR: failed to load the twinBASIC EXE:`, `    \bin\twinBASIC_win32.exe`, an empty line, `The file could not be found.  See https://twinbasic.com/missing`, an empty line, `The application will now exit.` | the process ends after OK |
| the win32 variant the page asks for (*lane*) | the same with the variant's name, ending `Please close the IDE, and restore any missing files.` | the page goes quiet, with no retry |
| `bin\twinBASIC_win64_noDEP.exe` | as the row above | `CreateCompilerInstance` answers 0 once OK is pressed |
| `bin\twinBASIC_win64.dll` | as above, with `the twinBASIC DLL:` and `\bin\twinBASIC_win64.dll` | the same |
| `bin\twinBASIC_win32.dll` (*lane*) | titled `shutdown`, naming no file: a defect of the shell | the process ends |
| `ide\main.htm` | none: the window opens on the page server's address, and the browser's title for it is `localhost` | the window stays |

While a compiler's box is open the page still runs script.

**`hostAppObject.Shell(command, show)`** starts the program and answers at once: `true` after 4 and 16 ms, with the
program still running 6 s. The program is a child of the IDE, and its console window is hidden for show 0 and visible
for 1. A program that does not exist gives `false`, with no box.

**What the page sends through it** (every call in BETA 1063's `main.js`): the `taskkill` of its compiler, and
`cmd.exe /c start "link" "<url>"` for the Help menu's links, the licence purchase and the VIP supporters' websites. The
page ignores the answer. Explorer (the project's and the build's folder) and the editor's web search go through
`root.Shell`, the compiler's own, and so need nothing here.

## What tblaunch does today

- No `bin\twinBASIC_win32.exe`: `no such file: ...` in the log, exit 1. No `bin\twinBASIC_win32.dll`: `the page server
  ended with exit code -353758958 before its handshake`, exit 1, which names no file. No variant: `compiler failed: no
  such file: ...` in the log, and the page goes quiet. A person without a console sees none of it.
- From the code, not run: with `--buildAndExit32/64` and no script, a compiler that cannot start leaves the page
  waiting for ever, since contract 41 ends only a failed build and Safe Mode.
- `Shell` logs a link as `not run`.

## The proposal

**1. A box for a start or a compiler that failed.** Without `--script`, `--answer-dialogs` and `--buildAndExit32/64`,
which have nobody to press OK; the log has the same message always.
- A file of the install that is missing: the shipped box, word for word, for an EXE and a DLL.
  `bin\twinBASIC_win32.dll` gets the DLL's box under its own name, not the shell's defect. The files are looked for
  before the page server starts.
- Any other failed start (no install, the page server, the WebView2) and a compiler the version gate refuses: the same
  title, with the message the log has. The exit codes are unchanged.
- A compiler's box is shown after `CreateCompilerInstance` has answered 0, from the message loop, since a host call must
  not re-enter the WebView2. The shipped IDE answers after OK; the page does nothing in between either way.
- `ide\main.htm` missing: as the shipped IDE, nothing.

**2. `--buildAndExit32/64` with no script ends with exit 1** when its compiler cannot start, with one line on standard
error, as contract 41's two cases do.

**3. `Shell` opens links.** `cmd.exe /c start "link" "<url>"` with an `http` or `https` URL opens it in the default
browser, through `ShellExecuteW` and with no `cmd.exe`, and answers `true`, or `false` when Windows refuses. With
`--script`, or `TB_ADDIN_TEST=1` in the environment, it is logged as `open <url>` and not opened, so that no test opens
a browser. Any other command is logged and not run, as now, and answers `false`.

**4. A file named `twinBASIC.exe` is the IDE** (in any case). Its command line is `ide`'s without the verb, and without
`--ide` the install is its own folder. `TB_IDE` and the Desktop are not looked at.
- **It writes nothing to standard output** (B1). `--log` still works, and the message of a run that failed still goes to
  standard error.
- **The state rule** (`StateGuard`) stays, except that no standard output at all, as from Explorer, counts as a person.
  A file, a pipe or the NUL device is still a tool.
- **No console window.** `tblaunch.exe` is a console program, so a copy of it renamed opens a console beside the IDE
  when it is started from its icon. `build.mjs` therefore also builds the same sources as a windowed program,
  `out/launcher/twinBASIC.exe`. It is never put into an install by a tool: a person copies it, and keeps the shipped one.

**Not in it:** the WEBPAGE panel's second WebView2, which needs a design of its own, and `--debug` (B6).

## Decided (the owner, 2026-12-19)

1. **What `Shell` may run.** Links only, as above: it is all the page sends. The shipped IDE runs any command.
2. **The console.** A windowed build of its own, not the one console program hiding its console at the start, which would
   show it for a moment.

## Checks

- `jobs/docs-lanes.job.json` with the windowed build in the install's copy, in place of the stand-in. Expected to pass
  then: `troubleshooting-missing`'s control and missing variant (B5). Still failing, as the shell's own: B2, B3, B4, B6
  and B7.
- New units of `jobs/webview-ide.job.json`: each box, `--buildAndExit32` with no compiler, `Shell`'s link under
  `TB_ADDIN_TEST`, the refused command, and the name with and without `--ide`.
- `ide-refusals`, the landing job, and by hand: the start from the icon, and one link opened. Those two are the owner's.
