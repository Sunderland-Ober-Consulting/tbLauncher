# tblaunch: the contract

What other tools may rely on when they drive a twinBASIC compiler through `tblaunch`: the docs
repo's tools (which may use tblaunch as an engine) and the `linux/` sub-project. Every statement
is checkable against the code named beside it. Where this file and the code disagree, the code is
right and this file is wrong: say so to the tblaunch session (section 9).

Related contracts, not repeated here:

- the docs repo's `test/harness.md`: the settings the docs tools and tblaunch share
  (`test/harness.json`'s format, the modes and stages, the exclusions, the timeouts and their
  values, the overrides);
- `tools/llvm-cache/README.md` (this repo): the LLVM cache server (its pipe, registration, start
  lock, start route).

Section 7 lists what is agreed and not yet built. Everything outside section 7 is built in
`out/launcher/tblaunch.exe`; the Versions section at the end says which contract version that is.

## 1. What tblaunch is

`tblaunch.exe` is a command-line program written in twinBASIC (32-bit `tblaunch.exe`, 64-bit
`tblaunch64.exe`; same code). It starts a twinBASIC compiler process without the IDE, plays the
IDE page's part over the compiler's WebSockets, and reports what the IDE's problems panel, Build
button and DEBUG CONSOLE would show. It needs no IDE window, no browser and no DevTools port.

**Supported builds: BETA 1010 and later.** Before 1010 the IDE page checked the licence; from 1010
the compiler does. The gate has no switch:

| Where | What it reads | Result |
|---|---|---|
| before any process starts (`Proc.Launch`, via `DllVersion.Gate`) | the ASCII constant `{"compilerVersion":"0.15.NNNN"` in `<install>\bin\twinBASIC_win64.dll` (for a `twinBASIC_win64*` stub) or `twinBASIC_win32.dll` (all others) | a version below 1010, or none read, is refused: exit 2, no process started |
| after the compile (`CompilerVersion.Refusal`, same rule) | the version in the name of the compiler's thread, from the reply to the debugger channel's `threads` request (`COMPILER [Win32] v0.15.1010`) | a clean compile or one with errors becomes exit 2; a crash or harness failure keeps its code and the refusal becomes a note |

A beta not in the checked list (995, 997, 1005, 1007, 1010, 1042, 1052, 1055, 1063, 1064, 1067; `CompilerVersion.CHECKED_BETAS`) is
used, with a note: "which this tblaunch was not checked against". Notes never change an exit code.

**Where it finds an install** (`Install.ResolveIde`, first that applies):

1. `--ide <twinBASIC.exe>`;
2. the `TB_IDE` environment variable;
3. the highest-numbered folder `<Desktop>\twinBASIC_IDE_BETA_<n>` that holds a `twinBASIC.exe`,
   `<n>` being digits only and at least 1010. `<Desktop>` is `%USERPROFILE%\Desktop`.

With none: exit 2, "no twinBASIC install". The stubs are read from `<install>\bin`, the
packages from `<install>\packages`, the language file from `<install>\locale\en-gb.lang`. No
install path is written down in the program.

## 2. Command line

```
tblaunch <verb> [arguments] [options]
tblaunch --help | -h | help
tblaunch help <verb>
tblaunch <verb> --help
tblaunch --version [--json] [--harness <file> [--package <name>]] [--liveness on|off] [per-phase timeout options]
```

`tblaunch --version` prints the contract version (section 2.6, the integer in the Versions section's
newest entry) alone on one line of standard output, exit 0. With `--json` it prints
`{"contractVersion":N,"version":"N.n","timeouts":{...},"liveness":true}` instead, `version` being tblaunch's own
version (from version 9: below), `timeouts` being the effective timeouts of section 5 in
seconds (the built-in defaults when no `--harness`, variable or option is given) and `liveness` whether the liveness
rules of section 5.1 are on (`--liveness`, `TB_LIVENESS`; from version 6). `contractVersion` and `timeouts` are at
the top level of every `--json` object (section 3.1), so a caller written against one version can tell
which it is talking to and refuse, or take the older behaviour, when it differs. A version 1 build
prints no version (`--version` is an unknown verb there: exit 2). Source: `Harness.twin`.

**The verbs:** `compile`, `build` and `run` (2.1 to 2.3), `broker` (2.4), the test and diagnostic verbs (2.5),
impexp's commands (2.7), `ide` (2.8, from version 9) and `decode` (2.9, from version 11). `ide` and `decode` parse
their own command lines: an option of theirs takes its value from the next argument only. `serve` (2.10, from version 48) keeps a project open for a tool.

**tblaunch's version** (from version 9) is `<contract>.<n>`, a string: the contract version, a dot, and the number
of the install within that contract (9.0 the first install of contract 9). It is for people: a caller decides by
`contractVersion`, never by `version`. It is `TBLAUNCH_VERSION` in `Harness.twin`, the first line of `--help`
(`tblaunch 9.0 (contract 9): ...`, before the `usage:` line), `version` in `--version --json`, and the exe's file
version (`<contract>.<n>.0.0`, the project's `versionMajor` and `versionMinor` in `Settings`, no auto-increment).
`CHANGELOG.md` beside this file says what each version changed for users; `tblaunch changelog <project>` prints it.

Rules for every verb:

- An option is `--name value` or `--name=value`. A value that starts with `-` must use the `=`
  form. An empty value is refused. A repeated option: the last one is used.
- An unknown option, a second project argument, or a missing project is exit 2 with a message on
  standard error starting `tblaunch: `. Nothing is printed on standard output then.
- **The usage text** is the resource `Resources/HELP/usage.md`, laid out by `UsageText.twin` in lines of at most
  90 characters: one section per verb, and an overview. Every printing of a section or the overview starts with the
  line naming tblaunch's version (below), then a `usage: tblaunch` line. `tools/usage-check.mjs <exe>` checks every
  section. The text is for people: a caller must not parse it.
- `--help` or `-h` anywhere after a verb prints **that verb's section** to standard output, exit 0. `echo` and
  `versiontest` take `--help` as an argument of theirs. `tblaunch help <verb>` prints any verb's section (`help
  --version` too); `help` with a name that has none is exit 2, `tblaunch: no help for <name>; tblaunch --help lists
  the verbs` on standard error. `tblaunch --help`, `-h` and `help` alone print the overview.
- No verb: exit 2, and on standard error `tblaunch: no command given`, then the overview, which starts with the
  version line as on standard output. An unknown verb: exit 2, and on standard error `tblaunch: unknown command
  <verb>` and `tblaunch --help lists the verbs`.
- An error nothing handles ends the run with exit 2 and the message on standard error, never in a
  box (`Guard.twin`); the compiler and the work folder are put away first.
- `<project>` is a packed `.twinproj` file, or an exported project folder (the folder that holds
  `Settings`). A folder is packed in memory as `impexp import` packs it and loaded as if it were
  the file `<parent of the folder>\<folder name>.twinproj`; the folder is never written.
  A `tBLaunch.json` in the folder, `{"include":[[input, path-in-project], ...]}`, names extra
  files to pack (inputs relative to the JSON; the JSON itself is not packed). Any refusal of it
  is exit 2 before a compiler starts. A `.links` in the folder, the list `tblaunch export` writes of a
  project's linked files (2.7), is not packed either, and it is not read: the folder's own copies of
  those files are packed as ordinary files, also in what `--import` writes (from version 54).
  `compile`, `build`, `run` and `ide` all take a folder (a tree); `ide` writes each save back into it (2.8, from
  version 58), the others never write to it.

### 2.1 `compile <project>`

Compiles with no IDE. Source: `LaunchCmd.twin`, `Session.twin`.

| Option | Value | Default | Meaning |
|---|---|---|---|
| `--arch` | `win32` \| `win64` | `win32` | selects the compiler stub (see 6.1) |
| `--ide` | path | see 1 | the install's `twinBASIC.exe` |
| `--json` | none | off | one line of JSON in place of the text (section 3) |
| `--community` | none | off | PreInitialize is sent an empty licence key (section 6.2) |
| `--no-compiler-trace` | none | off | version 17. PreInitialize's first field is 0 in place of 1: the compiler starts without TRACE-MODE, as up to version 16. Diagnostics come about 25 to 30 ms (about 5%) sooner on a small project, and a crash gives no `crashFiles` (section 6.1, step 7). `build` and `run` take it too |
| `--compile-timeout` | seconds, decimals allowed | 20 | the compile wait (section 5, stage `compile`). `--timeout` is an alias. This and the other per-phase options, the variables and `--harness` are section 2.6 |
| `--compiler-options` | string | none | sets `compiler.debugOptions` and `compiler.buildOptions` to the string, replacing the project's values (section 6.5). tbrun's option and spelling. `compile` takes it though it builds nothing, and checks no licence |
| `--harness` | file | none | reads the shared harness file (section 2.6) |
| `--package` | name | none | version 18. The package the project's samples or tests are of, named as the harness file names it: its entry in the file's `packageTimeouts` applies (section 2.6). Needs `--harness`. `build`, `run` and `--version` take it too |
| `--liveness` | `on` \| `off` | `on` | the liveness rules of section 5.1 (`TB_LIVENESS`; section 2.6). `off`: every phase waits as in version 5. `build` and `run` take it too |
| `--stub` | command line | none | starts this command line in place of `"<stub>" --compiler=0` (section 6.6), e.g. a debugger or a host around the stub. Version 7 |
| `--child-stderr` | file | none | writes all of the started process's standard error to the file (section 6.1, step 4). Version 7 |
| `--trace` | file | none | writes every socket event with its time; a test aid; neither key is in it |
| `--import` | none | off | with a folder: writes the packed project to `<parent>\<folder name>.twinproj` before any compiler starts. An identical file there is left; a different one is exit 2 unless `--overwrite` |
| `--overwrite` | none | off | needs `--import`, else exit 2. With a `.twinproj`, `--import` and `--overwrite` write nothing |

The rows and counts are the problems panel's: each file's latest diagnostics, from whichever compile published them
(version 19). A later `compilationStarted` does not forget a file's rows: the page keeps them on the file's node, and an
embedded package that the compiler loads from its cache publishes once, at load, and not for the next compile.
The rows are in the panel's order (files by lower-cased base name, each file's rows in the compiler's order), except
that a run of consecutive files with the same base name is in the order of their full names (the row's path,
`/<project>/...`, compared code unit by code unit), each file's rows together and in order (version 20): the panel puts a file whose name
it already holds before it, so their order would be the order their publishes arrived, which differs between the IDE
and tblaunch. It is the docs repo's rule (`orderSameNamedFiles`, `scripts/lib/tb-ide.mjs`), which `tbrun` and
`tbbuild` apply to every compile's rows, read the same way: a row's file is the text between its `{LABEL} ` and the
first ` [line,column]: ` after it, base names are compared exactly, and a row of another shape stays where it is and
ends a run. Source: `ConsoleText.OrderSameNamedFiles`.

Text output on standard output: the diagnostic rows, one per line; then
`--- E error(s), W warning(s), H hint(s), I info`; then
`compile done: X ms after the launch, Y ms after the start`. On standard error: the failure
message as `tblaunch: <message>`, then each note as `tblaunch: note: <note>`.

Exit codes (tbbuild's):

| Code | Meaning |
|---|---|
| 0 | compiled, no errors (warnings allowed) |
| 1 | the project has errors |
| 2 | harness failure or refusal: bad command line, no install, unusable project, version gate, the compiler gave no answer (load stage 20 s, setup stage 10 s), a connection failed |
| 3 | the compile never settled within `--compile-timeout`, or the compiler used its CPU allowance with no progress of the compile (from version 29, with liveness on: rule R3 of section 5.1) |
| 4 | the compiler crashed (a `NATIVE EXCEPTION` line on the debugger channel, or its connections closed; with liveness on, 250 ms after the crash line and its output, rule R1 of section 5.1) |

**A connection that closes** during the load, the setup or the compile (exit 4), or during a build (the build's message
when its log holds no failure line), is named with the compiler's ending (version 7): `the <channel> connection closed
(code <close code>; <ending>)`, `<ending>` being `the compiler exited with code <C>` (the exit code as an unsigned
number, and `(0x<hex>)` after it when its top bit is set, as for an NTSTATUS), or `the compiler had not exited 1 s later`,
then `; the last line of its standard error: <line>` (the tail's last line that is not blank, trimmed), `; nothing on its
standard error` or `; no line that is not blank on its standard error`. tblaunch waits up to 1 s for the process to end
and up to 200 ms for its standard error to be read. E.g. `the compiler crashed: 0001 19:26:14.857 NATIVE EXCEPTION:
ACCESS_VIOLATION ... (the root connection closed (code 1006; the compiler exited with code 999; nothing on its standard
error))`. The compiler of BETA 1010 writes nothing on standard error, crashing or not (it exits with 999 after a crash).

**The message of a crash** (version 17): `the compiler crashed: ` and the `NATIVE EXCEPTION` line alone (the first line of
the output text, at most 160 characters; the dump of every thread that trace mode adds to the text is not in it), then the
suffixes above (`(liveness rule R1)`, or the closed connection), then, when `crashFiles` is not empty, a line feed and
`last parsing: <a>, <b>` (tbbuild's form). Before version 17 the message ended at the exception line and its suffixes.

### 2.2 `build <project>`

Compiles as `compile` does and, when there are no errors (a warning does not stop it), builds as
the IDE's Build button does. Source: `LaunchCmd.twin`, `Session.RunBuild`, `Session.FinishBuild`.
It takes every `compile` option, and:

| Option | Value | Default | Meaning |
|---|---|---|---|
| `--out` | folder | the project's settings | sets `project.buildPath` to `<folder>\${ProjectName}_${Architecture}.${FileExtension}` in the settings the compiler hands over (root push 243, answered with request 24). The folder is created when missing, with every missing folder above it (from version 66; before, its parent had to exist). The project file is never written. A package keeps this path in the settings of its built file, as the IDE keeps its own build path there |
| `--register` | none | off | the build registers an ActiveX project as its settings say (`project.dllRegisterAfterBuild`). **Without it, `build` and `run` set `project.dllRegisterAfterBuild` false the same way, so no build registers anything** (version 21; before it, only with `--no-register`) |
| `--no-register` | none | on | the default since version 21: accepted, and changes nothing. Given together with `--register`: exit 2, `--register and --no-register cannot be given together`, before anything starts |
| `--llvm` | none | off | shorthand for `--compiler-options +llvm`. Given together with `--compiler-options`: exit 2, `--llvm and --compiler-options cannot be given together` (tbrun's wording), before anything starts |
| `--compiler-options` | string | none | as for `compile` (above), and the options decide LLVM: **LLVM is on when the string has `+llvm` as a word, in lower case** (the character after it is not a letter, a digit or `_`), as the compiler reads it: `+LLVM` builds with the default compiler (version 33; before it, in any case, as tbrun's `/\+llvm\b/i`). Then the build is refused with exit 2 before `doBuild` unless the licence is Professional or Ultimate (`licenceResult` 4 or 2); the licence is never changed. The message names the option given, `--llvm` or `--compiler-options`. `build` refuses only for the option string; `run` also for the project (section 2.3) |
| `--project-id` | `<guid>` \| `auto` | none | sets `project.id` to a GUID in the same answer (section 6.5), so that builds of copies of one project made at the same time each have an id of their own (the filed defect `concurrent-builds-shared-temp`). A GUID is taken with or without braces, in any case, and sent braced in capitals; `auto` is a new random one (`CoCreateGuid`) for each process. Anything else: exit 2, `--project-id is a GUID such as {...}, or auto, not <value>`. Without it the project keeps its own id. Not on `compile` (an unknown option there) |
| `--no-cache-server` | none | off | leave the LLVM cache server to the compiler (section 6.4) |
| `--cache-threads` | number | 1 | the cache server's `--threads` |
| `--build-timeout` | seconds, decimals allowed | 10 | the whole build, from `doBuild` sent (section 5, stage `build`; section 2.6) |

The build is asked for only after the licence result is known (section 5, stage `licence`).
`build` waits for a `[RunAfterBuild]` procedure to end, up to the build limit; a procedure still running then is cut off, with
exit 0 and no note. (`compile` has no `--llvm`: it is an unknown option there.)

Text output: `compile`'s, then `built: <file>`; for exit 5 also the build log, one line each.
`built` is the path of the `[LINKER] SUCCESS created output file '<path>'` line, or for a package
the file of `[BUILD] Creating TWINPACK file '<path>'` once `[BUILD] successful.` follows.

Exit codes: `compile`'s, and:

| Code | Meaning |
|---|---|
| 5 | the build failed after a clean compile, or never started. `message` is: **each distinct LLVM refusal line of the console, once, in the order of its first occurrence, joined with ` \| `** (below; this wins over the rest, and a build that wrote its exe is exit 5 all the same); else the non-empty log lines between the last `[BUILD] Starting...` and the `[BUILD] failed` line, joined with ` \| `, or the first failure line when there are none; or "the compiler had not answered the licence key's validation after 10 s, so no build was asked for"; or "the build started and reported nothing for 10 s" / "the build did not start in 10 s" (the limits in their seconds, section 5) |

**An LLVM refusal anywhere fails the build** (the owner and the docs session, 2026-10-17; the docs repo's
`test/harness.md` makes it the `build` stage). A console line of the form
`LLVM compilation error in '<Proc>': ...` or `codegen error occurred when compiling '<Proc>': ...`, with or
without a `[LLVM] ` prefix, is a refusal wherever it is printed: before or after `[BUILD] Executing`, with a
linked exe or not. `build` and `run` (with or without `--exe`) then give exit 5 and `failed` true, with the
lines in `message`; `run --exe` does not run the exe after it ("that exe is presumed to be useless"; a note
says so). The one exception to exit 5 is a compiler crash (exit 4).

Any other failure line is one that starts `[LINKER] ` or `[BUILD] ` and then a word `FAILED`, `ERROR` or
`failed`; or `[LINKER] compilation (codegen) error`; or contains `NATIVE EXCEPTION:`
(`ConsoleText.IsFailureLine`). A build that has written its file is exit 0 even when such a line is in its log
(for `run`, `run.buildLogFailure` and `run.compilerRun`, section 3.4).

### 2.3 `run <project>`

Builds as `build` does, then waits for the project's `[RunAfterBuild]` procedure and reports what
it wrote to the DEBUG CONSOLE (`Debug.Cls` empties the capture). Source: `LaunchCmd.twin`,
`Session.RunWait`, `Session.RunFinish`, `ExeRun.twin`. It takes every `build` option, and the
**LLVM licence refusal is wider than `build`'s, as tbrun's `usesLlvm` is wider than tbbuild's**: besides the
option string, `run` is refused (exit 2, before `doBuild`, on a licence that is not Professional or Ultimate,
the message `... so a run of a project that asks for LLVM would run with the default compiler ...`) when the
project asks for LLVM itself: `+llvm` as a word, in lower case (version 33), in its settings text, or in the argument of a
`[CompilerOptions("...")]` attribute line of its sources (`CacheServer.ScanProject`, `ProjectAsksLlvm`; read
even with `--no-cache-server`). A settings text or an attribute that holds `llvm` without `+llvm` does not count.
`build` and `compile` do not refuse for the project. It also takes:

| Option | Value | Default | Meaning |
|---|---|---|---|
| `--compiler-run-timeout` | seconds, decimals allowed | 10 | the longest wait for the procedure, counted from its `[BUILD] Executing '...'` line (stage `compilerRun`) |
| `--compiler-run-quiet` | seconds, decimals allowed (0 allowed) | 8 | the capture is complete after this long with no output (stage `compilerRunQuiet`) |
| `--exe-run-timeout` | seconds, decimals allowed | 10 | with `--exe`, the longest life of the exe (stage `exeRun`) |
| `--run-timeout` | seconds | | an alias of `--compiler-run-timeout` and `--exe-run-timeout` both. `--quiet <ms>` of version 1 is gone: it is an unknown option (exit 2) |
| `--max-output` | lines, 1 to 2000000 | 200000 | the most lines kept (and 16 million characters); past it the run ends as a timeout does, `truncated` and `droppedLines` say so, exit 5 |
| `--sentinel` | line | `[tbrun] the probe returned` | the line the project prints when its procedure returns |
| `--no-wrap` | none | off | do not add tbrun's wrapper to the packed copy of a folder |
| `--raw` | none | off | (version 10) keep the console's timestamp column, as `tbrun --raw` does; `compile` and `build` refuse it (unknown option, exit 2). See below |
| `--expect-sentinel` | none | off | a missing sentinel is exit 5 |
| `--exe` | none | off | also run the exe the build wrote (below). Refused with `--tests` |
| `--tests` | none | off | (version 12) judge the project's own test cases and build nothing, as `tbrun --tests` does; see below. `compile` and `build` refuse it (unknown option, exit 2) |
| `--only` | names | none | (version 12) with `--tests`, judge only these cases: a comma-separated list of `Fixture.Sub` and compile case names, each trimmed and matched exactly. Without `--tests`: exit 2, `--only needs --tests` |
| `--print-sink` | none | off | needs `--exe`, else exit 2. Adds a predeclared class `TbRun` that implements `VB.IVBPrint` (so `TbRun.Print` does the statements layout; `Out`, `Cls` and `tbrun_InIDE` as well) and sets `overrideSymbol *VB` on the VB reference in the packed copy of `Settings` |

**`--raw`** changes what is printed and never what is checked, as tbrun's. The page's console is a list of
entries, each a stamp and a text. tblaunch models the page's rules: an entry stays open until a text that ends with
CR LF; the text that arrives while an entry is open is appended to it and gets no stamp. The page tells its open
entry by the entry's index, so the console's first entry (index 0) is never open: the empty entry that `Debug.Cls`
adds is that entry and takes no text, and the first line printed after a `Debug.Cls` has a stamp of its own. (If a
line is left open by `Debug.Print x;` when `Debug.Cls` runs, the page keeps appending to that entry, which the clear
removed: the text up to the next CR LF is lost in the page, and so in tbrun, with or without `--raw`. tblaunch keeps
the line; that is a difference in the capture itself, not in `--raw`.) The stamp is the `time` of the output event
when it has one, else the local time at arrival, `HH:MM:SS.mmm` with zero padding. In text mode the first line of an entry is `STAMP`, a space and the line
(`STAMP ` alone for an empty line), and the other lines of the entry (a `vbCrLf` inside the text) are bare. The lines
of the capture, `run.output` and every check on them (the sentinel, the failure lines) are the same with and without
`--raw`; with `--json`, `run.raw` (section 3.4) holds the printed lines. A line of the build log that is in the
capture (a project that does not start with `Debug.Cls`) is stamped from its event's `time` or its arrival; the
`--exe` lines are never stamped.

A project folder is wrapped as tbrun wraps a probe, in the packed copy only; the wrapper prints
the sentinel when the probe's Sub returns, and a missing sentinel is then exit 5. A packed
file is not rewritten; with `--no-wrap`, a `--sentinel`, or a file, the sentinel is expected only
with `--expect-sentinel`.

The wait ends at the first of: the sentinel line, the procedure's stop event (`stopped_execution`,
`stopped_at_error`, `stopped_at_breakpoint` of the debugger's thread after the Executing line; rule R2 of section 5.1,
liveness on only),
`--compiler-run-quiet` seconds with no output
(counted from the Executing line or the last output), `--compiler-run-timeout` seconds after the
Executing line, the `--max-output` cap, a crash. A stop event changes no exit code: a wrapped run with no sentinel is
exit 5 as before, an unwrapped one exit 0. The Executing line is waited for up to 2 s after the build's
`[LINKER] SUCCESS` line (rule R6; with `--liveness off`, 5 s after the build's own waits), and that wait counts against
the build limit (section 5); without one the result is exit 3.

**`--exe`** runs the exe the build wrote, after the compiler's own run. The exe is started
suspended on a private desktop (leased from the broker, section 6.3), in a job that kills it with
this process, with the environment variable `TBRUN_OUT` naming a temporary file that the `TbRun`
module (added to a project folder) appends UTF-8 lines to; `Debug.Print` writes nothing in an
exe. The error mode is cleared around `CreateProcess` so that Windows Error Reporting records a
fault. The process is waited for in 150 ms steps; between steps each visible dialog (`#32770`) of
the desktop is read (title, text of its static children) and closed (`BM_CLICK` on OK, else the
first button, else `WM_CLOSE`). When the exe has ended, the Application log is asked for the
`Application Error` record (event 1000) for it; an NTSTATUS exit code with no record yet is asked
again up to six times at 250 ms. At `--exe-run-timeout` the job is terminated (no exit code, no
fault). The exe runs after a build that compiled with exit 0, 3 or 5, and after exit 2 when the
build wrote its exe and the failure is the compiler's own run's (`run.compilerRun`) or a non-LLVM
failure line in the build log before the Executing line (`run.buildLogFailure`). **It does not run
after an LLVM refusal** (section 2.2: exit 5, `exe` null, a note). Exit 3 becomes 0 once the exe
has run. A build that wrote no `.exe` is exit 2.

**The exe's output is capped when it is read** (r30a): an output file of more than 16 MB is read as its first 8 MB
and its last 8 MB, each cut at a line end, and a note says how much of the middle was dropped. An exe that prints
without end (the `TBMANLIB_Aes` samples under LLVM write about 80 MB in the 180 s they are allowed) otherwise took
this 32-bit process's address space with the bytes, the text and the split lines, and ended it with `internal error
in Main`. `exe.lines` holds the kept lines only.

Text output on standard output: the capture, one line each (nothing for exit 1, whose output is
`compile`'s); with `--exe` then `--- exe: exit N` (or `still running after --exe-run-timeout, ended`),
`--- exe: exception 0x... in <module> at offset 0x...` for a fault, one `--- exe: a box, closed:
<title>: <text>` for each box, then the lines the exe wrote. On standard error: the exe note, the
failure message, the notes, as for `compile`.

Exit codes (tbrun's where they apply):

| Code | Meaning |
|---|---|
| 0 | the output was captured |
| 1 | the project has compile errors |
| 2 | refused or failed: a compile that never settled (version 10; tbrun's code, where `compile` and `build` give 3), a failed build (an LLVM refusal is 5), a failure line of the compiler's own run other than an LLVM refusal, `--exe` with no exe; the version gate |
| 3 | no output: the procedure did not start, or printed nothing after its last `Debug.Cls` (becomes 0 with `--exe` once the exe has run) |
| 4 | the compiler crashed |
| 5 | the procedure ended before it returned (a missing expected sentinel), the capture was truncated, or the build failed with an LLVM refusal anywhere in the console (section 2.2; any other failed build is 2) |
| 6 | `--exe` only: the exe exited with a code other than 0, faulted, opened a box, or was still running at `--exe-run-timeout`. Given only when the run itself gave 0 |
| 7 | `--tests` only (version 12): a case failed; every case's line is printed all the same. The compile having errors is not exit 1 there |

**`--tests`** (version 12) is `tbrun --tests` under the same names, lines and exit code (docs repo: `scripts/tbrun.mjs`,
`scripts/lib/tb-tests.mjs`; where this file and that code disagree, that code is right). It builds nothing: no
`[RunAfterBuild]` procedure, no wrapper, no sentinel, no exe and no `--out` folder. Source:
`Tests.twin`, `Session.RunTests`.

- **The cases are found before any compiler starts**, in the text of the sources, so a project with none costs nothing.
  `<project>` is a project folder (its `Sources` folder, every `.twin` file in it and below, read from disk as `tbrun`
  reads a tree; `tBLaunch.json` includes are not read) or a packed `.twinproj` (a linked file's text from the file it names, from 54.1; its `Sources` read in process with
  impexp's reader, never unpacked to disk; tbrun takes only a folder). Either way the files are taken in the order of
  their paths with `\` as separator (a plain code-unit sort) and a file is named by its path under `Sources` with `/`:
  `Tests/Probe.twin`. A line ends at CR LF, LF or a lone CR.
  - A **unit case** is a parameterless `Sub` after a `[TestCase]` attribute inside a `Module` after a `[TestFixture]`
    attribute. An attribute is `[Name]` or `[Name(args)]`, any number before a declaration, on its own lines or the
    declaration's, with an argument of `False` switching it off; modifiers before `Module`, `Sub` or `Function` are
    the docs repo's `twin-declarations.mjs` `MODIFIERS`, which `Tests.MODIFIERS` repeats word for word
    (`tools/tests-drift-check.mjs` compares them and the finder). The case is named `Fixture.Sub`.
  - A **compile case** is a line that ends in a comment `' CASE <Name>: <what>`, `<what>` being `none`, `error` or
    `TBnnnn[, TBnnnn...]` in any case. It passes when the compile's diagnostics on that line (the rows of `rows`, matched
    on the file under `Sources` in lower case and the line) hold each code named, an error of any code (`error`), or no row
    at all (`none`). The detail of a failure is `expected <what> on <file> line <n>, got <codes or none>`. Since version
    22, when nothing was on that line and the case wanted a row, tbrun's hint follows: `; <code> is on that line of
    <path>: name the file by its path under Sources` for a row on that line of a file of the same name in another
    folder, else `; the compiler reported <code> <path>:<line>, ...` with the first four rows of the case's own half
    (the project's sources, or a package's) and ` and <n> more`, or nothing when that half has none.
  - A **package case** (version 19) is a compile case that names a row of an embedded package, for a package that does
    not compile: a line that ends in a comment `' CASE <Name>: [win32 | win64] package TBnnnn <file>:<line>`, the
    keywords and the code in any case, one code, `<file>` of letters, digits, `_`, `.`, `/` and `-`. It passes when a
    row at `<line>` (a number: `006` is 6) of a file whose path after the first `/Packages/<folder>/Sources/` in it is
    `<file>`, in lower case, holds the code: in any embedded package, at any depth (Generics' WinDevLib is
    `/<Project>/Packages/Generics/Packages/WinDevLibImpl/Packages/WinDevLib/Sources/wdGDIP.twin`, `wdGDIP.twin`). A row
    of the project's own sources never matches one. Its detail is the compile case's, with `<file>` as written. `win32`
    or `win64` says which architecture the case holds for, and changes nothing here: tbrun and tblaunch judge it on
    either, and the caller runs it on that one by `--only` (the docs repo's `package_tests.mjs`). A line that does not
    have the form (two codes, no line, a file with a `\` or a `:`) is no case and no refusal. `tests-list` gives a package
    case `"inPackage":true`, and `"arch"` when it names one, as `findCases` does.
  - **Refusals (exit 2, a message on standard error, before a compiler starts; the install is looked for first, as in
    tbrun):** `tblaunch: --exe and --tests cannot be given together`; `tblaunch: --only needs --tests`; for a `[TestCase]`
    that is not on a Sub, is not in a `[TestFixture]` Module, is a Function or takes arguments,
    `tblaunch: --tests:` and, one to a line indented by two spaces, `<file> line <n>: [TestCase] Sub <name> takes
    arguments` (and the other three: `is not on a Sub`, `Sub <name> is not in a [TestFixture] Module`, `<name> is a
    Function, not a Sub`); for a name `--only` does not know, `tblaunch: --tests --only: no such case: <names, ", ">`;
    for none at all, `tblaunch: --tests: Sources/ holds no [TestCase] Sub in a [TestFixture] Module, and no line ending in a
    ' CASE <Name>: <codes> comment`; for a folder without `Settings`, `tblaunch: no Settings file in <folder>`. (tbrun's
    messages start `tbrun`; the rest is verbatim.)
- **The run.** The compile is as `compile`'s. If it ends with exit 0 or 1 (errors are not the end) the compile cases are
  judged from its rows, then each unit case is one request on the debugger channel,
  `{"type":"request","command":"evaluate","arguments":{"expression":"<Fixture>.<Sub>","isTest":true}}` with `seq` 2 and up,
  one at a time, answered by a `response` whose `request_seq` names it. In the compiler's test mode a failed assertion, an
  unhandled error and an access violation each end the case and come back as `body.error` (with `body.lineNumber`), and
  the compiler goes on to the next case. Nothing else is sent first (no `threads`, no breakpoint).
  - A project with compile errors runs no unit case: each is `FAIL <name>: not run: the project has compile errors`.
  - **Judging** (verbatim from tbrun): `success` false is `FAIL` with `message` on one line (or `the compiler refused to run
    it`); `body.error` is `FAIL` with the error on one line and ` (line <n>)` when `body.lineNumber` is above 0; else `PASS`.
    A run of white space with a line feed in it becomes one space.
  - **A case that does not answer** within `compilerRun`'s limit (`--compiler-run-timeout`, `--run-timeout`, the variable
    `TB_COMPILER_RUN_TIMEOUT`, the harness file; default 10 s; tbrun's `--timeout` with `--tests` is the same limit) is
    `FAIL <name>: no answer from the compiler after <s> s` (`timedOut` true in `--json`). The compiler's main thread is busy
    with it and refuses every request, so each later unit case is `FAIL <name>: not run: <that name> did not return` and
    nothing more is sent, and no Shutdown is asked for (the compiler is ended with its job).
  - **A `NATIVE EXCEPTION` line in the console is not a crash while the cases run** (it is a case's access violation, which
    the compiler answers); a connection that closes is (exit 4), as is a crash found during the compile.
  - LLVM: `--llvm` and `--compiler-options` apply to the compile as for `run`; a project that asks for LLVM, or an option string with
    `+llvm`, is refused on a licence that is not Professional or Ultimate as `run` refuses it (the wait for the licence result
    comes after the compile). The cases are compiled with LLVM when it is in play, so the LLVM cache lease (6.4) is taken
    as for `run`, once the compile has no errors and before the first case is sent; it is a server outside this process's
    job, never one the compiler starts inside it.
- **Output.** Standard output: `PASS <name>` or `FAIL <name>: <detail>` for each case, compile cases first (in the order of
  the files and lines), then the unit cases in source order; then, when the compile has diagnostics, `diagnostics:` and each
  row indented by two spaces. Standard error: `tblaunch: <failed> of <total> case(s) failed.` (`case` when the total is 1)
  with exit 7, then the notes. Exit 0 when every case passed. Exit 2, 3 (never: an unsettled compile is 2), 4 are the
  compile's and the connection's. `--json` is the run object (3.2) with the build fields left out and, in place of the
  capture, `"run":{"tests":[{"name","pass","detail"[,"timedOut":true]}]}`; the diagnostics are `rows`. The `licence` phase
  and `compilerRun` (the first request sent to the last answer; absent with no unit case) are in `phases`, and the mark `tests done`
  is in `marks`.
- `--out`, `--register`, `--no-register`, `--raw`, `--max-output`, `--sentinel`, `--no-wrap` and `--expect-sentinel` are accepted and have
  no effect with `--tests` (tbrun has no such option; `--out` makes no folder). `--no-cache-server` and `--cache-threads`
  apply as for `run` (6.4).

### 2.4 `broker`

`tblaunch broker [start|status|stop] [--pipe <name>] [--prefix <text>] [--max <n>] [--ports <a-b>|none] [--log <file>|none]`
and `tblaunch broker --serve ...`. The private-desktop broker, the same program as `tbbroker.exe`;
its protocol is the docs repo's `WIP.Broker.md`. `start` (the default) starts it from a copy of
this exe under `%LOCALAPPDATA%\tbbroker`, with no window and out of the job when the job allows;
`status` prints its state as one line of JSON; `stop` ends it. `--serve` runs it in this process.

| Option | Default |
|---|---|
| `--pipe` | `\\.\pipe\tbbroker-<user name>` |
| `--prefix` | `tbpool-` |
| `--max` | 32 (at most 256) |
| `--ports` | `48000-48199`, or `none` |
| `--log` | `%LOCALAPPDATA%\tbbroker\tbbroker.log`, or `none` |

Exit codes: 0 done, 1 failed, 2 a mistake in the command line, 3 `--serve` and another broker
serves the pipe, 4 `status` or `stop` and no broker runs.

### 2.5 Test and diagnostic verbs

Named only; their output is not a contract.

| Verb | One line |
|---|---|
| `spawn <project> [--arch] [--ide] [--hold <ms>]` | starts the stub, prints `{"stub","pid","port","ms"}` (CreateProcess to the 42 handshake bytes), ends it. Exit 0, 1 could not start or gave no handshake in 20 s, 2 refused (version gate included) |
| `read-settings <file-or-folder>...` | prints each project's `Settings` as JSON lines `{"file","dep","laa","settings"}` or `{"file","error"}`; exit 2 if any failed. Named `settings` before version 8 |
| `pack <folder> <file>` | writes the container `compile` would load; the file must not exist; prints `{"bytes","ms"}` |
| `tests-list <project>` | version 12: prints what the case finder of `run --tests` sees in a project folder or a packed project, as one line of JSON: `{"tests":[{"fixture","name","file","line"}],"compiles":[{"name","file","line","codes":[...],"anyError"}],"problems":[...]}`, before `--only`. Starts no compiler. Exit 0, 2 the project cannot be read (a folder needs a `Settings` file). `tools/tests-drift-check.mjs` compares it with the docs repo's `findCases` over every test tree |
| `echo [<arg>...] [--exit <n>]` | prints its arguments; exits with `--exit` |
| `wstest <ws-url> ...` | exercises the WebSocket client against an echo server; exit 0, 1, 2, 3 |
| `wsexit <project> ...` | starts the compiler, sends request 9 (Shutdown), prints the times; exit 0 if the compiler exited with 0 |
| `errtest <main\|raise\|wndproc\|timer\|timer-bare\|compile>` | exercises the handling of an unhandled error in the named place |
| `versiontest <thread name>...` | exercises the reading of a version from a compiler thread name |
| `relayholdtest` | 58.1: checks the relay's reply hold (`Sources/Ide/Relay.twin`'s header) between a stand-in compiler and a stand-in page; prints `{"relayholdtest":"pass"\|"fail","steps","why"}` last. Starts no compiler. Exit 0 every step passed, 1 one did not, 2 an argument was given |
| `rowordertest <file>` | version 20: the file is a JSON array of cases, each an array of rows; prints one line per case, `{"files","rows"}`: the file each row names (null for a row of another shape) and the rows in the order section 2.1 gives them. Starts no compiler. `phase2/row-order-check.mjs` compares it with the docs repo's own functions |

### 2.6 Shared harness settings and per-phase options

Applies to `compile`, `build`, `run` and `--version` through one option table, `Harness.TakeOption`. The settings are those of the docs repo's
`test/harness.json`, whose format, stages and values are `test/harness.md`; tblaunch reads the timeouts.

- **`--harness <file>`** reads the file, of version 1 or 2 (version 18; up to version 17, 1 only).
  tblaunch refuses it (exit 2, before a compiler starts) when it has no `version`, a `version` greater
  than 2 (the newest this tblaunch reads) or that is not a whole number from 1, a top-level key other
  than `version`, `exclusions`, `timeouts` and (version 2) `packageTimeouts`, a key of `timeouts`
  other than the nine below and `projectOpen`, a timeout that is not a number in range, or a
  `packageTimeouts` that the next item refuses. `exclusions` (its inside is not read) and
  `projectOpen` are known and ignored: they are the documentation tools'. Without `--harness` the
  built-in defaults apply; they are kept equal to the file's (`phase2/harness-defaults-check.mjs`
  compares them with the file on the docs repo's `staging`, checks that tblaunch takes that file, and
  exits 1 on a difference).
- **`packageTimeouts`** (file version 2, tblaunch version 18) gives a package limits of its own: an
  object keyed by package, named as `exclusions` names it (a contributed package's TWINSERV name, or
  a sample template's name), each entry a non-empty object of some of the five phases that have an
  option (`compile`, `build`, `compilerRun`, `compilerRunQuiet`, `exeRun`), each a number of seconds
  greater than 0 (at least 0.001, at most 999999; `compilerRunQuiet` too). Every entry is checked,
  and any other key, an empty entry, a value out of range, or the key in a file of version 1, is
  exit 2. **`--package <name>`** says which entry applies: the one whose key is the name, compared
  exactly (case too); a name with no entry applies none, and is not refused. `--package` without
  `--harness` is exit 2 (`tblaunch: --package needs --harness ...`). tblaunch does not decide what a
  run's package is: the caller that runs a package's samples or tests passes it (the docs repo's
  `test/harness.md`, "Per-package timeouts"; `phase3/3-run-check.mjs` passes each batch's).
- **Per-phase options and variables**, in seconds, decimals allowed (`0.25`; at least 0.001, at most
  999999; `compilerRunQuiet` may be 0). The value of a phase is, in this order of precedence: its
  option, its variable, the `--package`'s entry in the file's `packageTimeouts`, the file's `timeouts`
  entry, the built-in default. An empty variable is unset.

  | Phase | Option | Variable | Default |
  |---|---|---|---|
  | `handshake`, `load`, `setup`, `licence` | none | none | 20, 20, 10, 10 |
  | `compile` | `--compile-timeout` | `TB_COMPILE_TIMEOUT` | 20 (10 before version 51) |
  | `build` | `--build-timeout` | `TB_BUILD_TIMEOUT` | 10 |
  | `compilerRun` | `--compiler-run-timeout` | `TB_COMPILER_RUN_TIMEOUT` | 10 |
  | `compilerRunQuiet` | `--compiler-run-quiet` | `TB_COMPILER_RUN_QUIET` | 8 |
  | `exeRun` | `--exe-run-timeout` | `TB_EXE_RUN_TIMEOUT` | 10 |

  `--timeout` is an alias of `--compile-timeout`; `--run-timeout` is an alias of `--compiler-run-timeout`
  and `--exe-run-timeout` both. A repeated option, or an alias and its option: the last one is used.
  An option or variable that is not a number in range is exit 2.
- The effective values are in `--version --json` and in every `--json` object's `timeouts` (3.1).
- **`--liveness on|off`** (version 6), variable `TB_LIVENESS`: the option wins over the variable, the default is `on`,
  an empty variable is unset. Exactly `on` or `off`, in lower case; anything else is exit 2 (`tblaunch: --liveness is
  on or off, not <value>`, or `TB_LIVENESS is ...`). The harness file has no key for it. The effective value is
  `liveness` in `--version --json`.

### 2.7 impexp's commands (version 8)

`tblaunch export`, `import`, `settings`, `licence`, `changelog`, `readme` and `--self-test` are impexp's: **`tblaunch
<arguments>` is `impexp <arguments>`**, with the same output on the same streams, the same files and the same exit
codes as the docs repo's `scripts/impexp.mjs`. The code is the docs repo's twinBASIC edition, `scripts/impexp/src/Sources`,
compiled into tblaunch from there (`src/launcher/tBLaunch.json` includes every module but `Program`, which holds
impexp's own `Sub Main`); it is not a copy, so a change to impexp reaches tblaunch at its next build. Source:
`Launcher.IsImpexpCommand`, `Launcher.RunImpexp`, impexp's `MainModule.Run`.

- **Which command lines are impexp's**: the first argument that is not an option (one that is a single character or
  does not start with `-`, as impexp tells them apart) is one of the six verbs; or there is no such argument and
  `--self-test` is given. Then the whole command line goes to impexp, `--help`, `-h`, `--overwrite` and any
  unknown option included: `tblaunch export p.twinproj f --help` prints impexp's usage, `tblaunch export p f --bogus`
  is impexp's refusal. Every other command line is tblaunch's own: `tblaunch --help` prints tblaunch's usage, and
  `tblaunch bogus` is tblaunch's unknown command.
- **The commands**, as impexp's `--help` gives them: `export <project> <folder> [--overwrite]` unpacks a `.twinproj` or
  `.twinpack` into a folder; `import <project> <folder> [--overwrite]` packs a folder into one; `settings`, `licence`,
  `changelog` and `readme <project>` print the project's `Settings`, `LICENCE.md`, `CHANGELOG.md` and `README.md` as
  stored; `--self-test` runs impexp's built-in tests. They start no compiler and need no install.
- **Linked files** (from version 54; twinBASIC BETA 1064): a project entry that holds the path of a file on disk, a
  leading backslash meaning relative to the folder of the project file. `export` writes the linked file's text in its
  place and a `.links` at the top of the folder, a line for each: its path in the project, a tab, the stored path.
  `import` makes each file `.links` names a link again, with that path, and does not pack `.links`.
- **Exit codes are impexp's**: 0 done; 1 failed for another reason; 2 a mistake in the command line; 3 refused, a file
  exists and `--overwrite` is not set; 4 the project, the folder, the document or a linked file does not exist; 5 the project is
  damaged or not one, the folder has no `Settings`, or a linked file differs from the folder's copy of it (line
  endings aside); 6 done, with a warning (the folder holds files the project does
  not, or the project holds a name twice). An error impexp does not handle is `  ERROR: <description>` on standard
  error and exit 1, as in impexp.
- **Shown the same** by the docs repo's `scripts/check_impexp_parity.mjs` with `IMPEXP_EXE` naming `tblaunch.exe` or
  `tblaunch64.exe`: the built-in tests and every command of its sequence give the same exit code, output and files as
  `impexp.mjs` and `impexp.py`, except its two command lines that are not impexp's in tblaunch, `--help` and `bogus
  sample.twinpack` (tblaunch's usage and unknown command).
- `tblaunch compile --import` (2.1) is unrelated: it writes the packed copy of a project folder before a compile.

### 2.8 `ide [<project>]` (version 9; the relay from version 11; the runner from version 13; the control channel from version 47; the automation channel from version 59, its registry, window and io from version 60, its add-ins from version 67, a project folder's work folder in its profile from version 68)

`tblaunch ide [<project>] [--ide <twinBASIC.exe>] [--settings <app>] [--no-save] [--default-settings] [--udf <dir>] [--log <file>]
[--answer-dialogs] [--exit-after <s>] [--shot <png>] [--size <w>x<h>] [--no-relay] [--wire <file>]
[--script <file.js> [--out <dir>] [--read <dir>]...] [--control <name> | --automation <name> --profile <dir> [--addins <dir>]...]
[--buildAndExit32 | --buildAndExit64] [--no-save-ide-settings] [--no-update-recent-files]`

**It opens a window on the desktop it runs on.** Run from a shell, it opens the IDE on the user's own desktop. Tests
and tools start it only on a private desktop (the docs repo's `launchOnDesktop`, or a broker lease), and pass
`--no-save` or `--settings <app>` (the IDE state, below).

**What it does.** It shows the install's own IDE page in a window of tblaunch's, as the install's `twinBASIC.exe`
shows it.
- The window is a WebView2. The page gets a `hostAppObject` of tblaunch's, the 60 members the page calls
  (`plan/facts-host.md`).
- The page is served by the install's page server, `bin\twinBASIC_win32.exe --ide=<tblaunch's pid>`.
- The compilers the page asks for are `bin\<variant>.exe [--nocompile] --compiler=<the window's handle>`, the variant
  as the page names it, but for the project's own (below).
- **The project's own variant** (version 46). The page asks for a large-address-aware win32 compiler first, whatever
  the project is, and one without `project.largeAddressAware` refuses it, so that the shipped IDE starts two compilers. When
  tblaunch knows which project the page is about to load, it reads the project's settings and starts the variant they
  need, as `compile` does (6.1), and sets the page's two flags for it (`liveDEPOption`, `liveLAAOption`). It leaves the
  page's restart history as the refusal did, so Safe Mode comes after as many crashes as before. And it hides the page's
  empty code editor, as the page itself does when it closes the refused project (46.1).
  - It knows from the page's `AddRecentsList`, from its own Open Project dialog, and for the first compiler from the
    command line. Each counts for the next main compiler only.
  - The page's own choice stands when it asks for something else than it was last given (its retry after a refusal), for
    a `.vbp`, for a file that cannot be read, and for a compiler beside the main one.
- **User packages** (version 46): tblaunch reads their settings itself (`ReadProjectSettings`), where the shipped IDE
  starts a compiler program for each. A package it cannot read goes to the compiler's `settings` verb, as before.
- **The page talks to its compilers through tblaunch's relay** (from version 11; version 10 and before: directly).
  `CreateCompilerInstance` answers the relay's root port, and the key is the compiler's own. Each connection the
  page makes gets one of its own to the compiler, and every byte passes both ways unchanged, the WebSocket upgrade
  included. The one change: in the reply to root `RequestInitialize`, on the connection that sent it and once, the
  five ports (fs, debugger, language, formImage, liveBackup) are rewritten to relay listeners of the same channels,
  so that every connection the page makes goes through the relay. The relay opens no connection of its own: a
  compiler sends root, fs and debugger pushes to its newest connection only, and each language push once per
  connection (`plan/PLAN-webview-ide.md` section 17). Source: `Sources/Ide/Relay.twin` on `Sources/Tcp.twin`.
  - The relay listens on `127.0.0.1` only, on ports the system picks, never one a browser refuses (below).
  - If it cannot listen for a compiler's root channel, the page gets the compiler's own port and talks to it
    directly. If a channel's listener fails, that channel's port is left as the compiler sent it, and the page talks
    to that channel directly. Both are logged.
  - tblaunch has at most 256 sockets open (`Tcp.TCP_MAX_SOCK`): each relay takes six listeners, and each page
    connection two sockets. A connection over the limit is refused, and logged.
  - Nothing goes to the page after its end of a connection has closed; an error in the relay's handling of a
    connection closes both of its ends (logged); a server stream with no WebSocket upgrade reply in its first 64 KB
    passes through unread.
- **No port a browser refuses** (version 30). A browser opens neither a page nor a WebSocket on some ports (the Fetch
  standard's "bad ports"; from 1024 up: 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665 to
  6669, 6679, 6697 and 10080), and the system can give one of them when its dynamic range starts low. A page server on
  such a port is ended and another started; a relay listener is replaced. With `--no-relay` so is a compiler whose
  root port is one; its other five ports go to the page unseen, and are not checked. Each is tried up to 8 times:
  then a page server is a failed start (exit 1), a listener one that could not listen (above), a compiler one that
  gave no handshake. Each replacement is logged. Source: `Sources/Ide/BrowserPorts.twin`.
- tblaunch ends a compiler when the page asks (`Shell("taskkill /PID n /F")`, honoured for a compiler of tblaunch's
  only), and closes its relay's listeners then.
- **The page's links** (version 44): `Shell('cmd.exe /c start "link" "<url>"')` with an `http` or `https` URL opens it
  in the default browser (`ShellExecuteW`, no `cmd.exe`) and answers True, or False when Windows refuses. A URL with a
  quote, a space or a control character is not taken. With `--script`, or with `TB_ADDIN_TEST=1` in the environment,
  the log says `open <url>`, the answer is True, and nothing is opened. Any other command is logged, not run, and
  answered False. Under `--automation` the client is told, and the setting `shell` decides (version 89, below).
- **A dropped file** (version 49): a `.twinproj`, `.vbp` or `.twinpack` file (the extension in any case) dropped on the IDE's
  page opens as File > Open Project opens it, with that file as the one chosen and no dialog, so the page asks first
  when the open project has unsaved changes. Of several files the first project opens. Any other file is ignored; the log names each.
  The page does not see a drag of files, so the code editor does not put the file's name into the code; a drag inside the
  page is not touched. The WEBPAGE panel's site is not part of this. Source: `Sources/Ide/FileDrop.twin`.
- **The IDE's window is enabled for each new compiler** (version 75). From BETA 1067 the page sends the host
  `ReadFileDataBase64("EnableWindow:<handle>")` once a compiler has loaded the project, and `ide` enables its own main window,
  as the shipped host does. A handle of any other window is left alone. Checked by `jobs/ide-handle.job.json`.
- **Message boxes** (version 44), titled `twinBASIC IDE`, for a person: none with `--script`, `--answer-dialogs` or
  `--buildAndExit32/64`. Source: `Sources/Ide/HostBox.twin`.
  - A file of the install is missing: `ERROR: failed to load the twinBASIC EXE:` (or `DLL:`), the file's path in the
    install and `The file could not be found.  See https://twinbasic.com/missing`, as the shipped IDE says it. For
    `bin\twinBASIC_win32.exe` and `bin\twinBASIC_win32.dll`, looked for before the page server starts, tblaunch ends
    after OK, exit 1. For a compiler the page asks for, its variant or its DLL, the IDE stays open with no compiler.
  - Any other failed start (no install, the page server, the WebView2) and any other compiler that cannot be started,
    the version gate's refusal included: a box with the message the log has.
- **The WEBPAGE panel** (version 45): the site in it is shown by a second WebView2 of the same window, which follows the
  page's panel. Source: `Sources/Ide/WebPanel.twin`.
  - It is made when the panel is first shown. While the panel stays closed there is no second browser, and no site is
    visited (the shipped IDE loads the saved address at every start). Closing the panel hides it.
  - A site gets no host object, no web messages and no browser shortcut keys, and runs with web security on (the shipped
    IDE turns it off there).
  - Its profile is `%LOCALAPPDATA%\tblaunch\webpanel`, or `webpanel` in `--udf`'s folder. With
    `WEBVIEW2_USER_DATA_FOLDER` set, both WebView2s share that folder, and the panel's then has the IDE page's browser
    arguments.
  - Its failing is logged, and ends neither the IDE nor a script's run; the next address makes another.
- **As `twinBASIC.exe`** (version 44): a tblaunch whose file has that name, in any case, is `ide`. Its command line
  has no verb, and without `--ide` the install is the folder it lies in; `TB_IDE` and the Desktop are not looked at.
  It writes no log to standard output (`--log` works), and `--help` and standard error are as ever. No other verb can
  be reached. `build.mjs` builds it as a windowed program, `out/launcher/twinBASIC.exe`, 32-bit as the shipped one: the
  console program renamed works too, and opens a console when it is started from its icon. No tool puts it into an
  install: a person does, and keeps the shipped file.
- `--ide` is the install's `twinBASIC.exe`, as for every verb.
- `<project>` is passed to the page as `twinBASIC.exe` passes its argument (`GetCmdLine`), so it opens at the start.
  So are `--buildAndExit32` and `--buildAndExit64`, the page's own options, and from version 42
  `--no-save-ide-settings` and `--no-update-recent-files`. `--reset-ide-settings`, the page's too, is refused.
- **A `<project>` that is a folder** (version 58) is a tree: an exported project folder, the one that holds `Settings`, as
  `compile` takes one (section 2). It is opened as a project of tblaunch's own, and each save is written back into the
  folder. Source: `Sources/Ide/IdeTree.twin`; the plan and its measurements: `plan/PLAN-ide-tree.md`.
  - **The work folder** is `%LOCALAPPDATA%\tblaunch\trees\<key>`, `<key>` the first 16 hex digits of the SHA-1 of the
    folder's full path in lower case; from version 68, under `--automation`, `<profile>\tblaunch\trees\<key>` (below).
    It holds `<folder name>.twinproj`, which the page opens (the compiler's variant, the log and every other use of
    `<project>` follow it), `state.json`, and `lock`, held open without sharing for the run. The folder is removed at
    the end when every save was written back and, from version 71, it holds no build; else it is kept, and named on
    standard error. From version 68 it is
    removed without following a junction, as the other work folders are.
  - **The tree's lock** (version 68): every run on a folder also holds the named mutex `Local\tblaunch-tree-<key>` for
    the run, taken before anything else, so that two runs on one folder exclude each other whatever their work folders
    (a run under `--automation` and one without, or two with different profiles). The system releases it when the run
    ends; one left by a run that was killed is taken by the next as free.
  - **Packed** as `compile` packs the folder (`tBLaunch.json`'s includes at their paths), and then the folder's
    `.links` applied as `tblaunch import` applies it: each file it names is a link again, to the file it names, by its
    full path (a path with a leading backslash is against the folder's parent, where its project file would lie). A
    link whose file cannot be read, or differs from the folder's copy, is refused. `--no-update-recent-files` is given
    to the page, so no recent entry names the work folder.
  - **A build goes beside the folder** (version 71; plan/PLAN-tree-build.md) in a run that writes back: `${SourcePath}` in
    `project.buildPath` and `project.fusionBuildPath` is the folder's parent, as it is for `tblaunch build <folder>`,
    where before it was the work folder, which is removed at the end. A folder whose `Settings` have no
    `project.buildPath` builds to `<parent>\Build\${ProjectName}_${Architecture}.${FileExtension}`.
    - The packed settings have the parent's full path in `${SourcePath}`'s place, so Project Settings shows it. The
      folder's own `Settings` never get it: each export has the folder's own text again, byte for byte. A value
      changed in the IDE is written as it is; `${SourcePath}` typed there means the work folder until the next run.
    - A Save As writes the packed settings as they are, the full path among them.
    - Not changed: a package (`Package TWINPACK`), since its file carries its settings; `project.exportPath`, whose
      folder the IDE empties; `Settings` that are a linked file; and a run that does not write back.
    - **A work folder that still holds a built file** (`.exe`, `.dll`, `.ocx`, `.twinpack` or `.tlb`, outside `staged` and
      `conflict`) at the end of a run that writes back is kept, and standard error names the file. The exit code is
      the same.
  - **Written back** after each save (fs `SaveProject` answered with code 1: the file is whole then) and once more at the
    end: the project is exported as `tblaunch export` exports it into `<work>\staged`, and
    - a file is written only when its bytes differ from the folder's, the folder's taken through CRLF in `.twin`,
      `.bas` and `.cls` files as import takes them; with LF endings when the folder's file had only those; a new file
      as exported;
    - a file is deleted only when it was packed from the folder and the project no longer has it;
    - `.links` is rewritten only when the set of linked files changed, each line that stays kept as it was;
    - an included file, `tBLaunch.json`, and anything never packed are never written. An included file the IDE changed
      is named on standard error with the path of its changed copy, and the run ends with 9 in place of 0.
    - A linked file's text is written to the file it links to by the compiler (the IDE's own save), and its copy in
      the folder from the export.
  - **Something else changed the folder**: before anything is written, every file to be written or deleted is checked
    against what tblaunch last read or wrote there. If one differs, nothing is written, the export is kept in
    `<work>\conflict`, no later save of the run is written, standard error says which files, and the run ends with 9 in
    place of 0. A failed export is the same, without the conflict folder.
  - **Refused**, exit 2 with the reason on standard error and no usage line, before any window: a folder another
    `tblaunch ide` has open (`another tblaunch ide has the project folder ... open`); a work folder that holds a
    `conflict`, or whose `state.json` says the last save was not written back (a run that ended between the two), naming
    the work folder; a folder that cannot be packed (no `Settings`, an include or a link refused), with the reason. With
    the usage line, as a mistake in the command line: a folder with `--no-relay` (the relay sees each save) or with
    `--buildAndExit32/64` (`build <folder>` builds it), and `--export` with no folder (from version 74, but with
    `--automation`).
  - **With `--script` or `--control`** the folder is written only with `--export`: without it, each save is exported
    into `<work>\staged` only, so that a test does not write into a checkout.
  - **With `--automation`** (from version 68; plan/PLAN-tree-profile.md) the work folder is in the profile,
    `<profile>\tblaunch\trees\<key>`, and nothing of the tree is written outside the profile and the folder itself, but
    for a build in a run with `--export`, which goes beside the folder (above, from version 71). The
    left-over check looks there only: a run whose profile is new does not see an earlier run's unexported save. The
    folder is written back only with `--export`, as with `--script`; without it the work folder stays, with
    `staged\`, for the client. `ready`'s and `ide.get`'s `project` name the folder given (its full path, no trailing
    separator), not the packed file. A refusal of the folder is `exiting {code: 2, why: "commandLine"}` to a client of a
    good pipe, as for any mistake.
    From version 74 the following of a folder ends when its project is closed, before the client is told: the last
    save is exported, the locks are let go, so that another run may take the folder, and the work folder is removed or
    kept as at a run's end. A run can open several folders, one after another; one not written back makes its exit 9.
  - A Save As (root `SaveProjectAs`) ends the following: the saves made until then are written back, the later ones are
    not. A save of another project that the IDE opened changes nothing.
  - Checked by `experiments/ide-tree/tree.mjs` (`jobs/ide-tree.job.json`): a save with nothing changed, an edit (CRLF,
    LF, under load, 32 and 64 bits), a link, an include, a change from outside, a second IDE, a run left over, a file
    added and one deleted in the IDE, a Save As, and from version 71 where a build goes.
- **`--buildAndExit32/64` without `--script` ends when the build cannot succeed** (version 41). The page calls `Exit`
  only after a build that worked, and otherwise waits for ever. tblaunch ends the run then, with one line on standard
  error that starts `tblaunch ide: `:
  - exit 5 when the compiler has answered the build and no exe was written, or LLVM refused a procedure (section 2.2;
    with an exe written or not): `the build failed: <why>`, or `the build did not start`. It is read from the relay's
    events, so with `--no-relay` such a run goes on as before version 41;
  - exit 8 when the page asks for a Safe Mode compiler (`CreateCompilerInstance` with `noCompile`), which it does after
    repeated compiler crashes: `the compiler crashed repeatedly and the IDE went to Safe Mode: nothing was built`. That
    compiler is not started. With `--no-relay` too.
  - exit 1 (version 44) when the compiler cannot be started: `the compiler could not be started: <why>`.
  - Exit 0 is still the page's: the exe was written. An error in code that nothing calls does not stop the IDE's build.
  - Without `--buildAndExit32/64` nothing ends the IDE: in Safe Mode it stays open, as the shipped one does.
- `--help` or `-h` prints `ide`'s section of the usage text (section 2) to standard output, exit 0, and starts
  nothing (from version 9.1 to 13: the whole usage text).
- **Any other argument that starts with `-` is refused**: exit 2, the message and `usage: tblaunch ide [<project>]
  [<options>]; tblaunch ide --help lists them` on standard error, nothing on standard output. The command line is
  checked before any window, page server or WebView2 exists (`IdeCmd.Start`), so a refusal shows nothing.
  `experiments/webview-ide/ide-refusals.mjs` checks 33 cases (from version 58; 29 from version 47, 20 from version 42, 18 from version 13, 13 in version 11, eight in version 9) and three
  `--help` lines, which must print `ide`'s section.

**The IDE state.**
- By default `tblaunch ide` reads and writes the shipped IDE's own state (`twinBASIC_IDE`), by design, for a person
  using it in place of `twinBASIC.exe`.
- **Every automated use must pass `--no-save` or `--settings <app>`**, so that the user's IDE options are never
  written: tests, the screenshot runner and any tool (the docs repo's IDE_FLAGS rule for every tool). Every write of
  IDE state, the window's position included, goes through `IdeSettings.SaveS`, which `--no-save` turns off.
- **It is enforced** (`HostOpts.StateGuard`): when standard output is not a console (a file or a pipe: a tool is
  starting it) and neither option is given, `ide` is refused with exit 2 before anything starts. A person at a
  console may use the shipped IDE's state. As `twinBASIC.exe` (version 44) so may one with no standard output at all,
  as a start from Explorer has it; a file, a pipe and the NUL device are a tool's.
- This repository's runners pass both (`experiments/webview-ide/run-tbide.mjs` and `compare-start.mjs`:
  `--settings tbide-test --no-save`). `run-tbide.mjs` also passes `--default-settings` (version 23): without it the
  IDE read the user's own options, while the docs repo's tools give the shipped IDE that `run-tbide`'s pictures are
  compared with a fresh install's. From version 37 it also leaves out the user's window, project states and recent
  projects, which `--settings tbide-test` read from `twinBASIC_IDE` before.

**The runner (`--script`, version 13).** `--script <file.js>` runs a test script that drives the page, and ends the
run with the script's own exit code. It is how tests and the screenshot tools use `tblaunch ide`, with no remote
debugging port and no Node. Source: `Sources/Ide/Runner.twin`, `RunnerForm`.
- The script is JavaScript. It runs in a second WebView2 that is never shown (on a form of its own, in the same
  WebView2 environment as the IDE's), on a bootstrap page that gives it `tb`. It starts once that page and the IDE's
  WebView2 are ready; the IDE's page may still be loading. Its text is the body of an async function of `tb`.
- There is no host object and no blocking call. Each `tb` method posts a message and returns a promise that the host's
  answer settles; nothing waits inside a WebView2 callback.
- `tb.cdp(method, params)` calls a DevTools protocol method on the IDE's page (in process: the WebView2's
  `CallDevToolsProtocolMethod`) and gives the protocol's result; a protocol error rejects with its message.
  `tb.subscribe(name)` passes that protocol event of the page to the script (its domain must be enabled), and
  `tb.unsubscribe(name)` no longer does (a name not subscribed is no error).
  `tb.evaluate(expression, {awaitPromise})` is `Runtime.evaluate` by value.
- `tb.readFile(path, "utf8" | "base64")` reads a file under the script's folder, `--out` or a `--read` folder; a
  relative path is against the script's folder. `tb.writeFile(path, data, "utf8" | "base64")` makes or replaces a
  file, and its folders, under `--out` only; a relative path is against `--out`. Any other path is refused (the
  promise rejects). `--out` is the script's folder's `out` by default.
- `tb.require(path)` loads a library (a path as `tb.readFile` takes it) whose text is the body of a function of `tb`,
  and gives its return value; an error in it, a syntax error included, names the library's file, line and column.
- `tb.answerDialog(path)` answers the host's next native dialog (open, save, choose folder) with `path` instead of
  showing it (`""` is cancelled; a multi-select open dialog takes `"<folder>?<name1>?<name2>"`). Answers queue in the
  order given, one per dialog, across the kinds of dialog, and each is logged. It is how a script opens another
  project with File > Open Project. With no answer queued, the dialog is cancelled and logged (version 46; shown before).
- `tb.log(text)` writes a `script:` line to the log. `tb.sleep(ms)` waits on a host timer. `tb.window(state)` makes
  the IDE window `maximized`, `normal` or `minimized`, as a user would (the page hears of it as it does from the
  window's buttons). `tb.exit(code)` ends the run with that code, given to `ExitProcess` as it is (a 32-bit integer).
- `tb.script` is the script's path, `tb.out` the `--out` folder, `tb.readDirs` the `--read` folders in order.
- An error the script throws, a syntax error included, is logged with the script's file, line and column.
- **The relay's events** reach the script as messages `{event, pid, ...}`:
  - `compiler` (a compiler's relay started; the events follow it from then on). From version 35, a compiler the
    page starts beside its main one (the import dialog's) has `additional: true`: its `ev` lines come as for any
    compiler, but the events do not follow it. It gets no `compilerEnded`, `done`, `settled`, `console` or `build`,
    and the events stay on the main compiler;
  - `compilerEnded` with `why` (the page ended it; its last connection closed and it has exited; its connections
    all closed and it still ran after 5 s; or, from version 28, it has exited and a new compiler starts, some of its
    connections still open);
  - `done` and `settled` with `round` (0 for the project's first compile, then one more each compile), `problems` and
    `files` (the problems panel's count); `settled` has `byLimit: true` when the settle's limit ended it, and
    `byQuiet: true` when its quiet time did, Windows having given no answer about the compiler's threads (section 5,
    stage `settle`; before version 25 the settle was the quiet time, and `byLimit` its round limit). A round whose
    compiler ends first gets `compilerEnded` and no `settled`;
  - `console` with `text` (each console line), `build` with `verdict` (`built`, `failed`, `refused`, `notStarted`)
    and `detail`, `ev` with `text` (each `ev` line of the log);
  - `safeMode` with `crashed` (version 41): the page has asked for a Safe Mode compiler, which compiles nothing, and
    `pid` is that compiler's. It comes just before that compiler's `compiler` event, with `--no-relay` too. `crashed` is
    true when the page lost a compiler it had not ended itself in the 60 s before, and false when the target was picked
    by hand. The page can ask twice in a row, ending the first. The script decides what it means: no exit code changes;
  - `modelStopped` with `where` and `error`: the event model stopped on an error of its own; no relay event follows
    it, and `tb.waitFor` on a relay event fails (rejects) from then on;
  - and `cdp` with `name` and `params` (a subscribed protocol event).
- `tb.waitFor(kind, {since, timeout, test})` (since: an index into the events, by default from now on; no timeout
  waits for ever), `tb.events(since)`, `tb.seq()`, `tb.on(f)` (f is called with each event from now on; it returns
  a function that stops it) and `tb.poll(check, {timeout, interval})` are the bootstrap's JavaScript over them.
- **`tb.page` (version 16)** is helpers for a browser page, any page: JavaScript over `tb.cdp`, `tb.evaluate` and
  `tb.poll`, with nothing of twinBASIC in them. Members: `setViewport({width, height, scale})` (`scale` 1 when not
  given), `rect(selector)` (`{x, y, width, height}`, or null for no match or a zero size),
  `waitForSelector(selector, {timeout, interval})`, `snap(rect)` (a rectangle rounded out to device pixels),
  `click(x, y, {button, count, ctrl, shift, alt, meta})` and `click(selector, {...the same})` (the centre of the
  selector's element; it throws when nothing shown matches), `mouseMove(x, y)`, `parkMouse()`,
  `key(name, {ctrl, shift, alt, meta})`, `type(text)`, `frames(n)` (resolves after n animation frames),
  `addStyle(css, {id})` (into the document and every shadow root, once for each id), `quiet()` (no animation,
  transition or caret), `text()` (the page's visible text, shadow roots and shown text boxes included) and
  `captureScreenshot(path, {clip, selector, snap, format, stable, want})` or `captureScreenshot({clip, ...})` (base64;
  writes `path` under `--out` when given; it throws when `selector` matches nothing shown; `stable` captures until two
  captures in a row are equal; when none are by the end of 5.5 s it takes the later of the last two that are within a
  capture's noise of each other, and logs a line saying so, and it throws only when no two were even within noise,
  version 34). `want` (version 52) is a picture's PNG as base64, and implies `stable`: the captures stop at one equal
  to it, which is returned as it was given, or at two in a row that are equal and within its noise; otherwise they go
  on, further apart once two agree, to the end of 5.5 s, and settle as with no picture wanted. A `want` that is no PNG
  tblaunch decodes is within the noise of nothing; one that is not a string throws. A capture's noise is the docs
  repo's rule (`scripts/lib/shot-change.mjs`, `withinNoise`): a pixel's difference is its largest channel's, seen over
  black and over white; a difference of 1 level is none; in a band 4 pixels wide along the picture's edges no pixel
  more than 48 levels apart, elsewhere none more than 16; and no more than 0.5% of the pixels apart by more than 1
  level. How the capture settles is the docs repo's `settleCapture` (`scripts/lib/shot-settle.mjs`). **The code is the
  docs repo's own** (version 52): tblaunch carries its `shot-change.mjs`, `shot-settle.mjs`, `png-decode.mjs` and
  `shot-caption.mjs` as they were when it was built, and imports them at the first capture that settles.
- **`tb.ide` (version 16)** is helpers for the twinBASIC IDE's page. Its names are contract; what each does follows the
  IDE build the script runs against, since it uses the page's own globals and classes. Members: `command(id)`,
  `theme()` and `theme('dark' | 'light')`, `menu(name, item, {close})` (`close` true when not given),
  `menuItems({sub})`, `closeMenus()`, `dialogs()` (each
  dialog's `title`, `text`, `x`, `y`, `width` and `height`, the top one last), `waitDialog(title, {timeout})`,
  `closeDialog(caption)`, `resetUi()`, `settled({since, timeout})` (`tb.waitFor('settled', ...)`; it checks the target
  every 100 ms and rejects once the target is `nocompile`, Safe Mode), `problems()`, `target()`, `setTarget(name)`, `projectName()`, `openProject(path, {timeout})`,
  `closeProject({timeout})`, `editorTabs()`, `closeTabs({keep, discard})`, `openFile(file, {line, column})` and
  `revealed({timeout})`.
- `tb.page` and `tb.ide` only add to `tb`: no member of an earlier version is removed or changed, and no helper has a
  top-level alias on `tb`.
- **The browser's arguments** (version 43): without `--script` the IDE's WebView2 gets the shipped shell's,
  `--disable-features=msEnhancedTrackingPreventionEnabled --disable-web-security`, so its page can read answers from
  other origins that send no CORS header, as the IDE's AI conversations do. So can whatever an add-in loads into the
  page. With `--script` it does not get them, since the script's page shares its browser process.
- With `--script` the IDE's WebView2 (and the runner's) gets the browser arguments `--force-device-scale-factor=1
  --disable-lcd-text`, so that the page's pixels are the same on every machine, as the docs repo's `shoot_docs.mjs`
  starts the shipped IDE. The pictures are byte-identical to the shipped IDE's
  (`experiments/webview-ide/s5/no-project.js`, 18 pictures, both exes, against `s5/node-tb.mjs` on `twinBASIC.exe`).
- **The script is trusted code, not sandboxed.** `tb.readFile` and `tb.writeFile` are confined to the three folders
  (a junction or symbolic link inside a folder is followed: the check is on the path, after `.` and `..` are
  resolved), but the script is page JavaScript with the web platform's reach (fetch, navigation, workers), and
  `tb.cdp` and `tb.evaluate` drive the IDE's page with all of its host powers (files, processes, the compiler). Run
  only scripts you would run as a program.

**The control channel (`--control <name>`, version 47).** A tool operates the IDE over the named pipe `\\.\pipe\<name>`, with no
remote debugging port. The tool starts tblaunch, then connects. Source: `Sources/Control.twin`, `Sources/Ide/IdeControl.twin`,
and `Sources/Ide/IdeOps.twin`, which the runner shares.

- **The pipe** is made before any window exists, for the user who runs tblaunch only, with one client, once. Whoever holds it can
  do all that the IDE can: files, processes, the compiler.
- **Lines.** Each way, one JSON object a line, UTF-8, ended by a line feed. A request is `{"id", "op", ...}`, `id` a string or a
  number. Its answer is `{"id", "result"}`, or `{"id", "error", "code"}`, `error` a text for people and `code` one of `badRequest`,
  `noSuchOp`, `failed`. Answers may come in another order than their requests. A request with no `id` is carried out and not
  answered. Unknown members are ignored. An event is `{"event", ...}`, with no `id`.
- **The first line** is `{"event":"hello","contractVersion":57,"version":"57.0","mode":"ide","pid":n,"visitors":0}`. `contractVersion` is the
  channel's version too.
- **A visitor is not the client** (version 57). A program that connects to the pipe and closes its end before it has sent a byte
  is a visitor: one that only looked at the pipe (a stat of the pipe's path, a test for its existence, opens it). tblaunch
  disconnects it and waits for the next client, for what is left of the 20 s the client has to connect, counted from tblaunch's
  start. `visitors` in `hello` is how many came before this client. What tblaunch had queued for a visitor, its `hello`
  included, is never sent to the client. **A client
  that dies before it has sent a byte is taken for a visitor**, and tblaunch then ends when the 20 s have passed: exit 1, `the
  control channel ended: no client in 20000 ms (<n> connected and left without sending a byte)`. Up to version 56
  the first program to connect was the client, and the run ended with exit 1 when it left (`the control channel ended: the
  client closed its end`); the tool that had started tblaunch then found no pipe.

| `op` | Members | Does |
|---|---|---|
| `load` | | loads the IDE's page, with the command line's project. **Nothing is loaded before it.** A second is an error |
| `cdp` | `method`, `params` | a DevTools protocol method on the IDE's page. `result` is the protocol's. Before `load` too |
| `subscribe` | `name` | that protocol event, from now on, as the event `cdp` (its domain must be enabled). A second is no error |
| `unsubscribe` | `name` | that protocol event no more. A name not subscribed is no error, and the names a client subscribed to at its start may be unsubscribed too |
| `window` | `state` | `maximized`, `normal` or `minimized` |
| `answerDialog` | `answer` | the host's next native dialog gets this path, `""` for cancelled. Answers queue, one for each dialog |
| `log` | `text` | a `control:` line in the log |
| `quit` | `code` | ends the run with that code, 0 when not given |

| `event` | Members | When |
|---|---|---|
| `hello` | above | first |
| `ready` | | the IDE's WebView2 is there. Requests that need it wait until then |
| `compiler`, `compilerEnded`, `done`, `settled`, `console`, `build`, `ev`, `safeMode`, `modelStopped`, `cdp` | as for a script | as for a script |
| `dialog` | `title`, `kind` (`open`, `save`, `folder`), `answer`, `queued` | the page asked for a native dialog. `answer` is what it got; `queued` is false when none was queued, so that it was cancelled |
| `link` | `url` | the page asked for a link to be opened. It is not opened, and the page is told that it was |
| `exiting` | `code`, `why` | last, before tblaunch ends by itself or by `quit` |

- **No box is shown that nobody can answer**: native dialogs and tblaunch's own message boxes behave as with `--script`. The page's
  alert, confirm and prompt boxes stop the page until the client answers them with `cdp` (`Page.enable`, then
  `Page.handleJavaScriptDialog`), or are accepted under `--answer-dialogs`.
- **Safe Mode** is the event `safeMode`, and no exit code. A client that waits for a compile must treat it as a failed one.
- **The browser's arguments** are the shipped shell's, as without `--script`.
- **A client that goes ends the run**, with every child. So does one that stops reading, when more than 256 MB wait for it, and one
  that sends a line that is not a JSON object, or is longer than 64 MB.
- With `--control` there is no `--script`, `--shot` or `--buildAndExit32/64` (exit 2). The state guard holds: a tool passes `--no-save`
  or `--settings`.

The exit codes, with `--control`:

| Code | When |
|---|---|
| `quit`'s | the client ended the run |
| 0 | the page called `Exit` |
| 1 | it could not start; no client connected within 20 s; the client went, stopped reading or sent a bad line; the page's WebView2 failed |
| 2 | a mistake in the command line, the name in use included, before any window exists |
| 3 | `--exit-after` ran out first |

Code 0 differs from `--script`'s 4: a tool that chooses File > Exit has what it asked for, and `exiting` says who ended the run. The
`why` of `exiting` is `quit`, `page`, `exit-after` or `failed: <why>`.

**The automation channel (`--automation <name> --profile <dir>`, version 59).** A client operates the IDE over the named pipe
`\\.\pipe\<name>` in the IDE automation library's protocol: tbIDEAutomation's `spec/SPEC.md` (protocol 1.16 from version 88, 1.15 from version 86, 1.14 from version 85, 1.13 from version 84, 1.11 from version 82, 1.10 from version 81, 1.9 from version 80, 1.6 from version 79, 1.4 from version 76, 1.3 from version 70, 1.2 from version 69, 1.1 from version 65, 1.0 before), whose sections 1 to 3
this paragraph does not repeat, served by the library compiled into tblaunch (`IaServer`, `IaPipeHost`) over tblaunch's WebView
backend. Source: `Sources/Ide/IdeAutomation.twin`. Version 59 serves the lifecycle, SPEC.md section 3; version 60 adds the
registry tree, configure's window and the io condition; version 61 the compiler link (`Sources/Automation/RelayFeed.twin`);
version 62 is built with tbIDEAutomation 0.25.0, where version 61 had 0.17.0; version 63 serves the compiler model
(`Sources/Automation/ProblemStore.twin`, `Sources/Ide/PageHook.twin`'s automation hook); version 64 is built with
tbIDEAutomation 0.31.0, and version 65 with 0.32.0; version 67 chooses the compilers' add-ins (`--addins`,
`Sources/Ide/IdeAddins.twin`, `PageHook`'s add-ins hook); version 69 is built with tbIDEAutomation 0.34.0; version 70
serves the console model (`PageHook`'s console hook), built with 0.35.0; version 72 serves the build model
(`Sources/Ide/BuildWatch.twin`), built with 0.37.0; version 73 serves the project model's reading half
(`Sources/Ide/ProjectTree.twin`, `PageHook`'s project hook), built with 0.38.0; version 74 opens, closes and saves a project;
version 78 serves the dialog domain (`Sources/Ide/BoxHook.twin`, `PageBoxes.twin` and `IdePickers.twin`) and the commands
(`Sources/Ide/CommandHook.twin`), built with 0.43.0; version 79 serves the debugger's state and its breakpoints
(`Sources/Ide/DebugHook.twin` and `PageDebugger.twin`), built with 0.47.0; version 80 serves the IDE's elements
(`Sources/Ide/ElementHook.twin` and `PageElements.twin`), built with 0.50.0; version 81 gives the page input
(`Sources/Ide/PageInput.twin`), built with 0.51.0; version 82 is built with 0.52.0; version 83 serves
the menus (`Sources/Ide/MenuHook.twin` and `PageMenus.twin`), built with 0.53.0; versions 84 and 85 serve the editor
(`Sources/Ide/EditorHook.twin` and `PageEditor.twin`), built with 0.55.0 and 0.56.0; version 86 serves the layout
(`Sources/Ide/LayoutHook.twin` and `PageLayout.twin`), built with 0.58.0, and version 87 the compiler's language service (`EditorHook.twin`); version 88 is built with 0.59.2; version 89 keeps
the clipboard and the links in the IDE (`Sources/Ide/OutsideHook.twin`):

- **The pipe** is made before any window exists, as SPEC.md section 1 says: for the starting user alone, local clients only, one
  client at a time. A program that connects and leaves before it sends a byte is not the client, as with `--control`.
- **`hello`** is the first line: `{protocol: {major: 1, minor: 16}, ide: {build, version, product}, pid, capabilities, arch}`.
  `build` is the install's BETA number and `version` its DLL's version (0 and `""` when they cannot be read), `product` is
  `twinBASIC IDE in tblaunch <version>`, `pid` tblaunch's, `arch` `win32`. `capabilities` are the library's own methods and events,
  and from version 60 the registry's: `registry`, `registry.read`, `registry.write` and `registry.changed` (not `registry.addins`).
  From version 61 the compiler link's too: `compiler.get`, `compile.started`, `compile.ended`, `compiler.tap`,
  `compiler.tapDetail`, `compiler.request`, `compiler.response`, `test.holdResponse`, `test.releaseResponses` and
  `test.responseHeld`. From version 63 the compiler model's: `problems.get`, `problems.setFilters`, `compiler.restart`,
  `compiler.setTarget`, `compiler.licence`, `compiler.services`, `compiler.crashed`, `compiler.restarted`,
  `compiler.safeMode` and `test.killCompiler`. From version 70 the console model's: `console.lines`, `console.clear`,
  `console.execute`, `console.setTimestamps`, `console.wait`, `console.line`, `console.appended` and `console.cleared`
  (not `console.input`). From version 72 the build model's: `build.start`, `build.get`, `build.started`, `build.ended`,
  `run.started` and `run.ended`. From version 73 the project model's reading half: `project.get`, `project.files`,
  `project.readFile`, `project.settings`, `project.opening`, `project.opened`, `project.closed`, `project.saved` and
  `project.dirtyChanged`; from version 74 `project.open`, `project.close` and `project.saveAll`; from version 77
  `project.proceed`, `project.cancel`, `ide.setProjectOpens` and `projectOpens.hold`. From version 76
  `debugger.evaluate`, alone of its domain. From version 78 `command.list`, `command.get`, `command.execute`,
  `notification.list`, `notification.press`, `notification.dismiss` and `notification.shown`; `dialog.list`, `dialog.wait`,
  `dialog.answer`, `dialog.close`, `dialog.queueAnswer`, `dialog.opened` and `dialog.closed`, which the library listed before
  then too, have something to tell from version 78 on (`dialog.setField` from version 86). From version 79 `debugger.get`,
  `debugger.changed`, `debugger.stopped`, `debugger.errorPanel`, `debugger.errorPanel.press`, `debugger.breakpoints`,
  `debugger.setBreakpoint`, `debugger.clearBreakpoint` and `debugger.clearBreakpoints`. From version 80 `element.find`,
  `element.describe`, `element.tree`, `element.items`, `element.bounds`, `element.hitTest`, `element.wait` and `element.destroyed`;
  from version 81 `input.pointer`, `input.drag`, `input.key`, `input.text`, `input.lastPress`, `element.click`, `element.hover` and
  `element.scrollIntoView`; from version 83 `menu.bar`, `menu.items`, `menu.open`, `menu.invoke`, `menu.close` and `menu.changed`;
  from version 84 `editor.get`, `editor.text`, `editor.tabs`, `editor.open`, `editor.setCursor`, `editor.setSelection`, `editor.replace`, `editor.setText`,
  `editor.undoTo`, `editor.closeTab`, `editor.selectTab`, `editor.revealLine`, `editor.positionRect`, `editor.find`, `editor.changed`,
  `editor.editAcknowledged`, `editor.revealed` and `editor.tabsChanged`; from version 85 `editor.widgets`, `editor.decorations` and `editor.command`;
  from version 86 `layout.get`, `layout.show`, `layout.hide`, `layout.float`, `layout.dock`, `layout.set`, `layout.reset`, `layout.changed`, `toolWindow.list`,
  `toolWindow.show`, `toolWindow.hide` and `dialog.setField`; from version 87 `language.hover`, `language.definition`, `language.completion`,
  `language.signatureHelp` and `language.pending`; from version 89 `clipboard.private`, `clipboard.get`, `clipboard.set`, `ide.setClipboard`, `shell.intercept`, `shell.requested`,
  `ide.setShell` and `test.openLink`.
- **`configure`** must be the client's first request, and **no window, page server or WebView2 exists until it is answered**.
  The library checks its members. Version 59 takes `onDisconnect` only. From version 60 `applied` lists, of those given:
  `onDisconnect`; `registry`, whose tree the IDE's settings are read from and written into in place of the GetSetting store,
  every key the tree lacks reading as a fresh install's (SPEC.md section 3.3; no `passThrough` of tblaunch's own, and the
  licence key is read from the real registry as without a tree, so `licence: "none"` is not done); and `window`, whose
  `clientSize` (logical pixels, at the monitor's scale) and `state` the window has when it is first shown, listed only when
  `scale` is not given, since tblaunch lays out for the monitor's scale. Every other member is not done. From version 89 `clipboard` and
  `shell` are among them ("The clipboard and the links", below), and from version 77
  `projectOpens` is one of them ("The hold of opens", below); in versions 62 to 76 `"hold"` was answered `unsupported` (data
  `{capability: "projectOpens.hold"}`), and before it was taken and left out of `applied`.
- **`ready`** is `{project, window: {bounds, clientSize, scale}}`, sent once the WebView2 is there and the IDE's page has loaded,
  and from version 60, for a project on the command line, once its compiler's file tree has been read (SPEC.md's `io`
  condition). A project whose compiler cannot be started ends the run before `ready` (exit 3). From version 77
  `project` is null, and the run one with no project, when the client cancels the held open of the command line's project or that project
  cannot be loaded, whose box the page then does not show. `wait.idle` holds for `ui` from
  the page's load and, from version 60, for `io` from the latest file tree (from the page's load with no project); a save, an
  import or an export is not seen yet. From version 72 it holds for `unlocked` while the page's own UI lock is off (a modal
  dialog, a progress box and an open menu each set it), and for `licence` once the page has validated the licence for the
  main compiler it has: each new compiler starts that again, and it can come up to about 0.4 s after the compile has
  settled. From version 79 it holds for `debugger` and `editor` too ("The debugger", below), and so for `all`, where before
  neither could hold.
  `project` is the command line's, or null (from version 68, for a project folder, the folder given, where 58 to 67 named
  the packed file in the work folder). `ide.get`'s `project` is the same path until version 72, and from version 73 the
  project open now, null after a close; `bounds` is the window's rectangle on the screen and `clientSize` its client area, both
  in logical pixels, and `scale` the monitor's (its DPI over 96). A request that needs the UI waits for it, as SPEC.md says.
- **The add-ins** (version 67; SPEC.md section 1's `--addins`; plan/PLAN-addins.md). Under `--automation` the compilers load
  **no add-in but those of the `--addins` folders**: for each folder, in the order given, the DLLs in its `win32\` or
  `win64\`, for the compiler's arch. With no `--addins` no add-in is loaded, neither the install's (`<install>\addins`) nor
  the user's (`%APPDATA%\twinBASIC\addins`), where versions 59 to 66 loaded both. The rule holds for every compiler the
  page starts: the first, after a restart, a crash or Safe Mode, and after a change of target. The folders are loaded where
  they are, not copied: an add-in's DLL is loaded through a junction, at a path under tblaunch's work folder.
  - `--addins <dir>` is repeatable, and given only with `--automation`. Each must be a folder that exists, taken as its full
    path; the same folder twice, a path that does not exist, a file, and `--addins` without `--automation` are mistakes in
    the command line (exit 2; with a good `--automation` pipe, its client gets `exiting {code: 2, why: "commandLine",
    message}`, as for any mistake from version 60). A folder needs neither `win32\` nor `win64\`: one it lacks loads nothing.
  - With `--addins`, tblaunch makes a work folder, `%TEMP%\tblaunch-addins-<pid>-<n>\`, before the page server starts: a
    linked install (a junction to each of the install's folders but `addins` and `projects`, and an empty `addins\` of its
    own), from whose `bin\` the compilers start, and a root for each folder, holding one junction, `addins`, to it. The
    page's LoadAddins request (root request 31) is sent for each root in its place, through the page's own socket. A work
    folder that cannot be made ends the run before `ready` (exit 3, `exiting {why: "failure"}`).
  - **No junction is followed when anything is removed.** The work folder is removed when the IDE ends, after its
    compilers, each junction unlinked as the link it is and never entered; a work folder whose pid no longer runs (a
    tblaunch that was killed) is removed the same way when the next `ide --automation` starts. Nothing is written in the
    `--addins` folders, the install, `--profile`'s folder, or the user's `%APPDATA%\twinBASIC\addins`.
  - `ide` without `--automation` loads the install's and the user's add-ins, as the shipped IDE does.
- **The compiler link** (version 61): the library's `IaCompilerLink`, told by the relay of every compiler the page starts,
  every connection to it and every whole message both ways, follows the newest main compiler as SPEC.md section 5.9 says.
  - `compile.started {seq, pid}` and `compile.ended {seq, pid, counts, rows, ms, files}` come for each compile, `seq` from 1
    for each compiler process, `compile.ended` once the compile has settled by the rule tblaunch's own compile uses
    (section 2.1). A message that is not held reaches the page before the client hears of the compile it ends.
  - `wait.idle` holds for `compiler` when the main compiler runs and is not a Safe Mode one, no compile is in flight, and the
    last `compile.ended` is 300 ms old; down or in Safe Mode, the wait ends at once with `idle: false`.
  - `compiler.get` gives `state` (`starting` before the first main compiler; `down` when the page ended the last or it is
    not running; `safeMode`; `compiling`; `idle`), `pid`, `arch`, `lastCompile` and `version`. In version 61 and 62
    `services.state` is `operational` once the compiler's file tree has been read, `limited` before, `unavailable` when
    down or in Safe Mode; `services.text` and `tooltip` are empty, `licence` is `{set: false, edition: null}`, `addins`
    empty and `addinsRoot` empty. From version 63 these are the page's own (the compiler model, below).
  - The tap (`compiler.request`, `compiler.response`, `compiler.tapDetail`) is the library's, for the followed compiler.
  - `test.holdResponse {channel, method, count?}` holds the next answers of that method from the compiler on root, fs,
    debugger or language before the page sees them, each raising `test.responseHeld {channel, id, method}`;
    `test.releaseResponses` gives `{released}` and sends them in order. A request sent before `ready` takes effect as
    `ready` goes. A hold asked while a message is already on its way holds the next one. From version 64 the library
    serves both and checks their params: a hold on `formImage` or `liveBackup`, which the relay cannot hold, is
    `refused`, where versions 61 to 63 answered `invalidParams`, and `count` has no upper bound.
- **The compiler model** (version 63; plan/PLAN-compiler-model.md): SPEC.md section 5.9's views, served by the library from
  what tblaunch knows, each the page's own state, learned from an event and never by asking the page on a timer.
  - `problems.get` gives the Problems panel's rows in its order, `counts` (every row by severity, whatever the filters),
    `filters {hints, infos}`, `seq` (the latest `compile.ended`'s, 0 before any) and `version`. The rows are the latest
    diagnostics the followed compiler published for each file of the project's tree, files by lower-cased base name and
    files of one base name by full name, each file's rows in the compiler's order, less the severities the filters hide;
    a row's `file` is the project's path (`/<project>/Sources/Zulu.twin`). The rows are emptied when a main compiler
    that is not a Safe Mode one starts and, from version 73, when the project closes, as the panel is; into Safe Mode they
    are kept. Before the page's first resync the
    panel hides nothing, so both filters read `true`; then they are what the project's saved state says.
  - `problems.setFilters {hints?, infos?}` runs the panel's own commands, each only where it changes something, and is
    answered once `problems.get` shows them.
  - `compiler.get`'s `services {text, state, tooltip}` are the page's services badge (`operational`, `limited` or
    `unavailable`, from its classes; `unavailable` with empty text before the page has shown one). **This changes the
    rule of version 61 and 62: a Safe Mode compiler reads `operational`** once its four connections are open, as the
    badge says. `licence {set, edition}` is the page's licence badge, `edition` its text ("ULTIMATE EDITION") when set;
    the key is never read. `addins` are the names the compiler gives the page's add-ins request (`root.getAddinsList`),
    asked once per main compiler after its services first read operational and, from version 67, again once its
    add-ins have loaded (the later answer is kept), each `{name, file: "", root, loaded: true}`: `root`, from version 76, is
    the `--addins` folder when only one is given, else null, since the names do not say which folder each came from.
    `addinsRoots`, from version 69,
    is the `--addins` folders, each its full path with no trailing separator, in the order given, and `[]` with no
    `--addins`. `addinsRoot`, from version 67, is the first `--addins` folder's `win32` or `win64` folder, for the
    compiler's arch, and `""` with no `--addins`; in versions 63 to 66 it was the page's common folder and `addins\<arch>`
    below it. `compiler.services {state, text}` and
    `compiler.licence {set, edition}` come when the badges change.
  - `compiler.restart {}` restarts the compiler as the page's Compiler > Restart does, which never counts toward Safe
    Mode. `compiler.setTarget {target}` (`win32`, `win64` or `nocompile`) sets the toolbar's list, as the page's own
    commands do; a target already in force is answered at once with the running compiler's pid. Each answers `{pid}` of
    the new compiler once it has compiled the project and the link has ended that compile's round (so `compile.ended`
    comes first and `compiler.get` says idle), or, where the new compiler is a Safe Mode one, once its services badge
    reads operational. Each fails with `noProject` when no project is open, `busy` while another runs, and
    `compilerDown {state: "safeMode"}` when the page goes to Safe Mode after crashes before the new compiler settles. The
    request's own `timeout` is the only limit.
  - `compiler.restarted {pid, arch, why}` comes at each main compiler's start: `why` is `start` for the first, `crash`
    when the one before was lost, `target` when its arch or Safe Mode differs from the one before, else `request`.
  - `compiler.crashed {pid, file: null, restarts}` comes once for each main compiler that ends without the page ending it,
    before the next one's `compiler.restarted`. From version 66 `restarts` is the number of crashes the page counts
    towards Safe Mode, this one included (tbIDEAutomation's SPEC.md 3.6), by the page's own rule: on BETA 1064 each crash
    counts for 60 s, and the count starts again when the page restarts or retargets the compiler itself or goes to Safe
    Mode. Quick crashes give 1, 2, 3; a crash more than 60 s after the last gives 1. Versions 63 to 65 counted the crashes
    in a row since a main compiler that was not started after a crash, which gave the next number after a gap.
    `compiler.safeMode {}` comes when the page goes to Safe Mode after a crash, not for `nocompile` asked for: on BETA
    1064 when four of its entries fall within 60 s, one for its own start among them, so at the third quick crash, and at
    the fourth crash after a gap of more than 60 s.
  - `test.killCompiler {}` ends the main compiler's process as a crash ends it, and answers `{pid}` once it has ended; the
    page sees the compiler lost, restarts it, and goes to Safe Mode at its own count. With no main compiler running it
    fails with `compilerDown {state}`.
- **The console model** (version 70; plan/PLAN-console-model.md): SPEC.md section 5.11, the DEBUG CONSOLE, served by the
  library from what the page shows, as `PageHook`'s console hook reports it (measured on BETA 1064, the plan's
  "Measured"). The library keeps the lines, gives the ids and answers `console.lines` and `console.wait`.
  - Every line is an entry the page added, in its order, reported at most 100 ms after it. `text` is the entry's text
    decoded as the page's own Copy All decodes it: exactly what was printed, white space, markup and character
    references kept. `time` is what its stamp shows. `kind` is from the entry's class: `input` for the echo of what was
    entered; `print` for a program's output, a `?` result among them; `link` for a program output the page shows as
    HTML (the build's links); `error` for the page's alert and error classes; `ide` for the page's own lines, the "time
    taken" line among them; and `other` for any other, among them the empty row a `Debug.Cls` leaves (text `""`). A line
    continued (`Debug.Print x;`) raises `console.appended` with the text appended. Text the page loses (a line left open
    before a `Debug.Cls`) is not a line.
  - `console.cleared`'s `by` is `program` for a `Debug.Cls`, `projectClose` as a project closes, and `command` for any
    other clear: the console's Clear command, an add-in's. tblaunch undoes the page's second clear as the first project
    opens (BETA 1042 to 1064, from `restoreProjectState`), which would erase what an add-in printed as it loaded.
  - `console.clear {}` and `console.setTimestamps {on}` run the console's own commands and are answered once the change
    shows.
  - `console.execute {text}` puts the text in the console's input and presses Enter as a key press does. It answers
    `{lines, paused, reason}` once the run has ended, at the "time taken" line the page writes, with `paused` false and
    `reason` null; or at the run's first pause, with `paused` true and `reason` the one `debugger.stopped` gives ("The debugger", below; in versions 70
    to 78 `error` for a run-time error and `breakpoint` for every other pause), and the run stays paused. It fails
    `compilerDown {state}` while the compiler is starting, down or in Safe Mode, and when the page says its debugger is
    not connected; and `busy` while another runs. A run of "Debugger: Console Log Time Taken" off has no "time taken"
    line and is not answered at its end. From version 76 a run whose compiler goes away while it lasts fails
    `compilerDown`, where before it was never answered and kept every later action `busy`. The same was so until version 78
    of a line entered at a pause that ends the program (an evaluation inside `DoEvents` does, by an access violation); from
    version 79 it is answered at the program's end, with `paused` false.
  - `console.input` is not served (withheld: not in `hello`).
- **Test cases by request** (version 76; plan/PLAN-evaluate.md): `debugger.evaluate {expression, context: "test"}`, SPEC.md
  section 5.12, `expression` being `<Module>.<Sub>`. The page's own debugger connection sends it in the compiler's test mode,
  as `run --tests` does without the IDE (measured on BETA 1064 and 1067, the plan's "Measured").
  - A case that passed is `{ok: true}`; one that failed, by an assertion, a run-time error or an access violation,
    `{ok: false, error: {description, lineNumber?}}`, `lineNumber` left out when the compiler gives none (an access violation);
    one that did not run, `{ok: false, message}` (no such Sub, a Sub that does not compile, or "main thread is busy", when it
    can be sent again). A `Stop` or an error does not pause, and no `run.*` event is raised. What it prints goes to the console.
  - A case still running at the request's `timeout` goes on, and every later action is `busy` until it ends, but
    `compiler.restart`, which ends it with its compiler. One whose compiler goes away otherwise fails `compilerDown`.
  - `context` `repl` is `unsupported`; `console.execute` runs the same text.
- **The debugger** (version 79; plan/PLAN-debugger.md): SPEC.md section 5.12's state, stops, error panel and breakpoints, from the page's
  debugger connection (`DebugHook`; measured on BETA 1064 and 1067, the plan's "Measured"). A program is run, continued, stepped and
  stopped by `command.execute` of the IDE's `tbDebug_*` commands.
  - `debugger.get {}` is `{running, paused, place, reason, errorPanel, callStack, stackReady, version}`. `running` is true for a program
    that F5, F6 or a console line started and for a `[RunAfterBuild]` procedure, not for a test case or a build. A `place`'s `column` is 1. A
    frame's `text` is its procedure's name alone. `stackReady` is true once the local variables have come.
  - `debugger.stopped {place, reason}` comes at every pause, each step's included, after the lines printed before it. **`reason`** is `error`
    for a run-time error, a failed `Debug.Assert` and code that cannot be generated; `step` after a step; `break` after Break Into; else `breakpoint` when the line has one, `stop`
    when it has a `Stop` statement, and `break` when it has neither. The IDE tells only an error from the rest, so tblaunch works the others out.
  - **A line entered in the console while paused** raises no event of the debugger's, and the pause stays as it was. A pause inside what
    the line runs is one of its own, and continuing from it is a return to the first, told as a stop for its reason.
  - Break Into a program that is in `DoEvents` stops in a file of the VB package, with the program's own procedure next on the call stack.
    An evaluation there ends the program, and continuing pauses once more, in the program's own code. An edit while paused ends the run. Both are the IDE's.
  - `errorPanel` is what the page draws: `header`, `text` the description alone, `frame` 0, `buttons` with the page's own captions (`Try Again (Resume)`,
    `Ignore (Resume Next)`, `Stop`, `Search Online`) and `bounds`. **It can be null while the program is still paused with `reason` `error`**: the panel goes by
    its cross, when another file is shown (and comes back with the file), and when another frame is picked. `debugger.errorPanel.press {button}` presses one;
    Search Online opens no browser.
  - `debugger.breakpoints {}` is those the compiler has, in every file of the project; a saved project's are read at its open, and those of a new compiler at its
    first settle. `debugger.setBreakpoint {file, line}` takes any source file of the project, open or not, and waits for the compiler's answer to an edit under way. It
    is `refused` for a file or a line that is not there, a blank line and a comment. **Another line on which the program never stops, as a `Dim`
    with no value, is taken**, since the IDE takes it and says nothing. `clearBreakpoint` and `clearBreakpoints` take them off.
  - **A breakpoint set or cleared is an unsaved change of the project's**, as in the IDE: `project.close` without `discard` then shows the save prompt. After an
    edit that moved one, a restart of the compiler puts it back at its old line: a fault of the IDE's, and `debugger.breakpoints` says where it is.
  - `wait.idle` holds for `debugger` while no program runs unpaused, a pause has its variables, and no command of the debugger's waits for what comes of it, so that a
    client can wait for it straight after `command.execute`; and for `editor` while every edit has been answered, no file is on its way into the editor, and a line
    revealed is no longer moved back to (the page's 700 ms). The compiler never answers an edit that a later one of the same file has overtaken, and from version 84 the later one's answer
    is for both; versions 79 to 83 waited for each, so that after fast typing in a file of thousands of lines `editor` never held again.
  - The variables, the watches, the hover and the memory pane are not served (withheld: not in `hello`).
- **The elements** (version 80; plan/PLAN-elements.md): SPEC.md section 5.2 but the three actions ("The input", next), over the controls of the IDE's page
  (`ElementHook`; measured on BETA 1064 and 1067, the plan's "Measured"). Each request reads the page as it is then, 0.05 s or so, and up
  to about 0.5 s with the project's settings open; an `element.wait` reads it again and again until it ends.
  - **An element is a control that means something in the IDE**: one with an id, a command, a text or an input of its own, a row of a tree, a tab, a panel.
    From version 88 so is one that says what it is, by a `role`, an `aria-*` attribute, a `tabindex` or a `title`, whoever put it there ("What an element says of itself", below).
    What only lays these out is left out, and an element's parent is the nearest one that is not. Of the code editor there are the editor, its caret,
    the error panel and, from version 83, Quick Find; its text is not an element.
  - **`id`** is the page's own where it has one (`buildIcon`), and two elements never have the same, but for add-ins' buttons (next). A tool window's is `toolWindow/<the add-in's id for it>`, and an element in it
    `<that>/<the add-in's own id>`. Any other is `<parent's id>/<role>[<n>]`, kept while the handle lasts. The page's own ids are the IDE's and can change with a BETA: a
    client finds a control that runs a command by `command`.
  - **An add-in's toolbar button** is `addin/<add-in>/<id>` when one add-in is loaded. **With several it is `addin//<id>`**: nothing the page is told says whose a button is, and two add-ins that
    use one id have buttons of the same id, told apart by their `name`, the caption.
  - `properties` has `command` for a control bound to one (the one that would run now, where it has two), for a menu's item from version 83 on; `value` for a text box and a
    drop-down, `checked`, `itemCount`, a tab's `file`, and the `path` of a row of the project tree. `states` are `selected`, `checked`, `expanded`, `collapsed`, `readOnly`,
    `pressed` (version 88), `modal` and `dropTarget`.
  - **What an element says of itself** (version 88; plan/PLAN-mends.md; SPEC.md section 4, "What has an element") holds in the whole window but the code editor's own. Its `role` is the protocol's of that name; `option`, `listitem` and `row` are `listItem`, `listbox`, `table` and
    `grid` are `list`, `switch` and `radio` are `checkBox`. Any other is a `panel` when it holds others and else a `label`, `dialog` too, so that an element of role `dialog` is always one of `dialog.list`. `presentation` and `none` say nothing. `aria-pressed`, `aria-checked`, `aria-selected` and `aria-expanded` give the
    states `pressed`, `checked`, `selected`, and `expanded` or `collapsed`. Such a row has its parts as elements, and no text that is theirs.
  - `properties.tooltip` (version 88) is the element's `title`, also where its `name` is the same, and of a tab its file's path. **A row of a tree has none**, though the IDE shows one: it makes it when the pointer comes.
  - **The Object Browser** (version 88): its lists are `Components`, `Members` and `Search results`, with the rows in view alone, as the page has no others; so `element.items` gives none for them. A row's `name` is its tooltip, and its glyph and its name are elements in it.
  - **The ids made by counting changed in version 88** where an element came between: in Project Settings, the Object Browser and an add-in's tool windows.
  - A tick that the page draws itself, as on Project Settings' References page, is a `checkBox` with `checked` from version 82 (a `panel` with no state in 80 and 81), and under Enabled Libraries, where a handle to drag the library by stands beside it, from version 88. While the page waits for the
    answer to a press on it, it has the state `loading` and no `checked`. The page may draw the list anew after a press, and the tick is then another element.
  - **A handle** lasts while its element is in the page, and a row of a tree keeps its own when the page draws the rows anew, as it does after a compile. A restart of the
    compiler empties the project tree, so its rows have new handles after one. `element.destroyed` comes about 0.1 s after an element has gone, or with the next request.
    An element not yet read has no handle, and none is told of when it goes.
  - `element.hitTest` is the page's own answer, so what covers a control is found. The element is the nearest one there is at the point.
  - `element.items` takes a tree, a list or a drop-down, with the rows of folders that are closed (`bounds` null); `data.path` is a project tree row's. A list that an
    add-in draws by itself (a virtual list view) has none.
  - A tooltip of a toolbar's is the browser's own, and is no element.
  - **Quick Find** (version 83) is a panel in the element of the editor: the boxes `Find` and `Replace` with their `value`, the toggles (`Match Case` and its like) as check boxes, the buttons (`Replace All`, `Next Match`, `Close`), and the count
    (`1 of 3`, `No results`) as a label's text. The page hides it when it closes and does not remove it: its elements are then not `visible`, and are not `gone`. With the focus in one of its boxes the editor is not `focused`.
  - **A row's edit box** (version 84) is the one element inside a row of a tree: a `textBox` with its `value`, there while a variable's value, a watch or a name is edited.
  - **Over the editor's text** (version 85), each a descendant of the element of the editor: the hover, a panel of which only the links are elements (role `link`, the label as `text`, the target as `name`); an
    add-in's widget, a panel with the widget's own elements; and the CodeLens entries. An entry is a `link`, or a `label` when it runs no command, with its title as `text`, as `▶   run Module1.Main`. Entries side by side are an
    element each. **The entries of an add-in are drawn anew when they are asked for again**, as after an edit, and are then other elements: a client presses one by its selector, not by a handle it kept.
  - The element of role `editor` has the state `readOnly` (version 84) while the code editor shows a file that takes no typing, as a package's.
- **The editor** (version 84; plan/PLAN-editor.md): SPEC.md section 5.8's state, tabs, texts and edits, over the IDE's code editor and its tabs
  (`EditorHook`; measured on BETA 1064 and 1067, the plan's "Measured"). `language.*` is served from version 87 ("The language service").
  - **`editor.open` is answered once the cursor stays where it is**: the page puts it back to the place of an open when the compiler's
    decorations come, and after an edit within 0.7 s. A request of the editor's ends that, so a cursor set or an edit made next is not undone.
    A place past the end is the last one there is, as in `editor.setCursor`.
  - A file the project has not is `noSuchElement` with `{file}`. `Settings`, which the IDE shows in a box, and a form of a package, for which it has no
    designer, are `refused`, and nothing is opened. Code and text files are of `kind` `code`, a picture `other`.
  - **A form opens in its designer**, and the answer comes once its controls are there; a key pressed next reaches it. What is in it (`designer.*`) is not served.
  - **A file's `version`** is kept over a close and a restart of the compiler: a file closed and opened again with the same text has the same version.
  - **An edit is answered once the compiler has it**, or a later edit of that file. An edit made as the compiler goes waits for the next one, to which
    the IDE sends the text again. A text file that is no code is not compiled: its edit is answered at once.
  - **`editor.undoTo` is the editor's own undo and redo.** They stop at every version a client was given by `editor.text`, `replace`, `setText` or
    `undoTo`, for a person at the keyboard too. A version that no undo leads to is `refused`, and the text stays: one between two letters somebody
    typed, one undone and then edited over, one from before the file was closed. One the file never had is `invalidParams`. The compiler formats a line
    that the cursor has left (`dim z as long`), and formats it again after an undo to the text before: `editor.changed` then tells of a new version.
  - An edit, a cursor or a selection is for the active editor's file: a range that names another is `refused`, and so is an edit of a read-only file.
  - **`editor.closeTab` of an edited file brings up the IDE's save box** ("The dialog domain"), and is answered when the box has closed the tab. After
    Cancel it is `refused`.
  - `editor.positionRect` has `visible` false for a place out of view and for a line in a fold.
  - **`editor.widgets`** (version 85) gives what the code editor shows at that moment, so a client asks again until what it waits for is there.
    - `completion` and `signatureHelp` are the IDE's own list and help. The DEBUG CONSOLE uses the same two: while they are its, they are left out here.
    - A row's `kind` is the IDE's name for it with a small first letter (`variable`, `function`, `enumMember`, `keyword`, `info`). `info` is the hint after `=`, as `[datatype: Long]`, a row like the others. `detail` is the type, which the IDE asks the compiler for
      only as it draws the row: the answer waits for those asked for, 1 s at most, and a row not drawn yet has `""`. `selected` is -1 until an arrow key.
    - `parameter` counts from 0. With several signatures, `active` is the first one that the arguments typed fit.
    - `links` are a hover's targets, as `command:<id>` or a URL. An add-in's widget has its handle as `root`.
  - **`editor.decorations`** (version 85): `classes` are the IDE's own names (`breakpointActiveGlyph`, `procSplitterBar`, `activeDebugLineClass`), without the colours of the words, and can change with a BETA. `folded` is true of each line that a fold hides, not of the line
    that stands for them. `excluded` is true of a line of code that `#If` leaves out, not of the `#If` and `#End If` lines, nor of a blank line between them. `marker` is the worst of those that begin on the line.
  - **`editor.command`** (version 85) takes the id of a command of the code editor's (`cursorDown`, `editor.action.selectAll`) or of an add-in's, not the IDE's own (`command.execute` has those). `args` is an array: an add-in's command gets its members one by one, one of the
    editor's the first. It is answered once the command has ended, or after 5 s. One that fails is `refused`, with its message; an id the editor does not have is `unknownCommand`.
  - **Typing in a file of thousands of lines is slow in the IDE itself**: about 0.3 s for a letter in one of 8,000.
- **The input** (version 81; plan/PLAN-elements.md): SPEC.md section 5.3, and section 5.2's `element.click`, `element.hover` and
  `element.scrollIntoView` (`PageInput`, and `ElementHook` in the page; measured on BETA 1064 and 1067, the plan's "Measured"). The browser takes each event
  where it takes the operating system's, so the page cannot tell it from a person's. The window needs neither the foreground nor a visible desktop, and can be minimized.
  - **A request is answered once the page has been given its last event**, not once the IDE has done what the event asks for: a client waits for that by
    `element.wait`, `wait.idle` or an event. The keys are the IDE's: F9 sets a breakpoint, F5 runs the project.
  - **A double click is `element.click` with `clickCount` 2, or `input.pointer` `doubleClick`**: two presses. `input.pointer` `click` with `clickCount` 2 is one press that carries the count, as
    SPEC.md says, and the code editor selects no word at it.
  - **The wheel moves the code editor by the same step** (50 pixels) whatever `deltaY` is.
  - **`landedOn`** is the element the page itself gave the press, noted before any of its handlers ran. It is the nearest one there is, as for `element.hitTest`: a press on a tab lands on the
    label in it, and one in the code editor on the editor. In web content that is a page of its own (a frame), it is the frame's element.
  - `element.scrollIntoView`, and the scroll of `element.click` and `element.hover`, bring the element to the middle of what scrolls it, and move nothing when all of it is in view. In the code editor
    they are the editor's own scroll. `notVisible` for an element that is not drawn.
  - **A press that opens a file picker is answered only once the picker is**: the client answers it meanwhile (`dialog.wait`, `dialog.answer`), or before with `dialog.queueAnswer`.
  - **Drags land**: a tab beside another, a file in another folder of the project tree, a panel beside another by its grip. A client that makes a drag of `input.pointer`'s
    `down`, `move` and `up` can read, while the button is held, which element has the state `dropTarget`: the tab, the folder's row, the panel.
  - A client that leaves with a button held, under `onDisconnect` `"stay"`, has it let go; a drag then drops nothing.
- **The build model** (version 72; plan/PLAN-build-model.md): SPEC.md section 5.10, from the page's debugger connection and
  its DEBUG CONSOLE as `PageHook`'s console hook reports them (measured on BETA 1064, the plan's "Measured").
  - `build.start {kind?}` runs the page's own Build or Clean command and is answered `{started: true}` at the build's
    line `[BUILD] Starting...`. It fails with `uiLocked`, `licencePending` and `compilerDown` as the spec says; with
    `noProject` when no project is open; and with `refused` while a build, a `[RunAfterBuild]` procedure, a program or a
    `console.execute` runs, or when the project has no file, in which case the page's box that asks to save it stays up. **A
    client waits for `licence` and `unlocked` as well as `compiler` before its first build.**
  - `build.started {kind}` and `build.ended {kind, ok, output, refusal, log}` come for every build, the page's own Build
    button's included. The verdict is `tblaunch build`'s (section 2.2), read from the console: `ok` when a file was written
    and LLVM refused nothing. `output` is the file written, also when LLVM refused a procedure of it, and null for a clean
    and for a build that wrote none; `refusal` each distinct LLVM refusal line, joined with `" | "`, or the licence's line,
    and null for any other failure, whose reason is in `log`; `log` the console's lines from `[BUILD] Starting...` on. An
    error in code that nothing calls does not fail a build. A clean's `ok` is the compiler's own answer.
  - **A build with a `[RunAfterBuild]` procedure** ends as SPEC.md says: at LLVM's refusal of something the procedure
    reaches, or at the procedure's first output, a `Debug.Cls`, a pause, or its end. One that prints nothing and never ends
    holds `build.ended` until it is stopped. A code generation error without LLVM is no refusal: the procedure runs and
    stops there, and `ok` is true.
  - A compiler that goes away ends the build: `ok` is true when the file was written before that (as section 2.2).
  - `build.get`'s `phases` are `start` (from the request to `[BUILD] Starting...`) and `build` or `clean` (from there to
    the file written or the first failure line; for a clean, its end). LLVM's part is not told apart.
  - `run.started {what}` and `run.ended {what}`: `runAfterBuild` for that procedure, right after `build.ended`, and none
    for a refused build; `debug` for a program that F5 or F6 started, a break and a continue being within the run. The
    program runs in the compiler's process, so there is no `pid` and no `exitCode`. None is raised for `console.execute`
    nor, yet, for a form's preview (`preview`).
  - **Registration is as the project says**: with `project.dllRegisterAfterBuild` on, a build of an ActiveX project
    registers it for the user, outside `--profile`, and the client undoes it.
- **The project model** (version 73; plan/PLAN-project-model.md; opening, closing and saving from version 74): SPEC.md section
  5.7, from the page's
  own state as `PageHook`'s project hook reports it and the compiler's file tree (measured on BETA 1064, the plan's
  "Measured").
  - `project.get`'s `path` is the project's file, or for a project folder the folder given, not the packed file; null with
    no project open, and for a project that has no file yet (from a template, a `.vbp` or an import). `id` is
    the Settings' `project.id`. `loaded` is true once the compiler's file tree has been read. `dirty`, `closing` and
    `traceMode` are the page's own; `dirty` keeps its value while the page restarts a compiler. `target` is the toolbar's.
    `unsavedTransactions` counts the folders made and the files made, moved or deleted since the last save, and **not
    edits in an editor**: `dirty` tells of those.
  - `project.files {folder?}` gives the whole tree as the Project Explorer has it, the packages' files included, each
    folder before what it holds, kept current as files are made, moved and deleted. `packagesFolder` is on the project's
    own `Packages` folder alone. A client that wants its own sources asks for `folder: "/<project>/Sources"`. `type` goes
    by the project's own folders, whatever they are called, and then by the name's ending: `resource` under Resources,
    `reference` under References and ImportedTypeLibraries, `package` for a package's folder, `designer` for `.tbform`,
    `.tbcontrol`, `.tbppage` and `.tbreport`.
  - `project.readFile {path}` gives a file with unsaved edits as the code editor has it, and every other as the compiler
    has it: `text` when its bytes are UTF-8 with no NUL, else `data`. So a `.bas` or `.cls` held in the system's ANSI
    code page with characters past ASCII is to come as `data` (not checked). `project.settings` gives the project's
    `Settings` file, read the same way.
  - A `folder` or `path` is taken in any letter case, and answered in the project's own spelling; one the project does not
    have is `noSuchElement`.
  - With no project open, or one with no file, `project.files`, `project.readFile` and `project.settings` fail with
    `noProject`. Before `project.opened` the two reads are `refused`. A read asked for while the compiler is lost or
    restarting is answered by the next one; a close fails the reads still open with `noProject`.
  - `project.opening {path, source}` and `project.opened {path}` come for each project opened from a file, whatever opened
    it; for the command line's, both before `ready`. `source` is `commandLine`, `menu`, `recent` (the page's Open Recent
    list), `startPage`, `dragDrop` or, from version 74, `api` (`project.open`); `menu` comes from version 78 on, where a
    client answers File > Open's picker, which was cancelled before; `dragDrop` is not checked. A restart, a crash or a change of target is no open and no close.
  - `project.closed {path}` comes when the page has closed the project, also when another is opened over it, before that
    one's `project.opening`.
  - `project.saved {files}` comes once the compiler has written the project, and for a project folder with `--export` once
    the folder has been written back (without it the save is in `staged\`). `files` is the one path `project.get` gives. A Save As raises it with the new path, which
    `project.get` gives from then on.
  - `project.dirtyChanged {dirty}` comes at the first unsaved change, and when it is saved or undone.
  - **`project.open`, `project.close` and `project.saveAll`** (version 74; plan/PLAN-project-open.md) each wait until the IDE
    can do it: no project loading or closing, no compiler restarting, no save under way, no dialog up (Safe Mode's own box
    does not count). The request's own `timeout` is the only limit; when it runs out while it waits, nothing has been
    done and nothing will be. An answer comes after its event. A dialog of the page's that a request brings up is not
    shown: the request is `refused` with its text. The save prompt is the one exception, from version 78 (below).
  - `project.open {path}` opens a project file or a project folder and is answered after `project.opened`. An open project with
    nothing unsaved is closed first, the same one opened again included. With unsaved changes the
    IDE's save prompt comes first, from version 78 (below). `refused`, with nothing changed: no such file, a file or folder in use, a folder with no `Settings`, a `.vbp`, and `--no-relay`.
    `refused`, with the last project closed and none open: a file that is no project (`project.opening` and then
    `project.closed`), and a folder that cannot be packed. A folder is packed as it is on disk then, and followed as the
    command line's is, written back only with `--export`; opened again without it, the saves in `staged\` are not in it.
  - `project.close {discard?}` is answered after `project.closed`. With unsaved changes, `discard: true` drops them,
    `false` saves them first and leaves the project open when that fails, and without `discard` the IDE's save
    prompt comes, from version 78 (below). With no project open, or one with no file, `noProject`.
  - **The save prompt** (version 78; versions 74 to 77 answered `refused` and showed nothing): `project.close` without
    `discard`, and `project.open`, over unsaved changes, bring up the IDE's own box, "Save", "Discard Changes" and "Cancel",
    which the client answers with `dialog.answer`. After Save the project is saved and the request goes on, a save that fails being
    `refused` with its reason and the project left open; after Discard Changes it goes on; after Cancel it is `refused`, the project
    open with its changes. **A client that does not answer gets its request's `timeout`, and the box stays up**: other actions are
    `busy` until it is answered, and Save or Discard Changes is then still carried out.
  - `project.saveAll {}` is answered once the project is on disk, a folder written back with `--export`. A project the
    system does not let be written is `refused` with Windows' reason, its changes still there. A folder not written back,
    as when something else changed it, is `refused` too, though its project was saved. `compilerDown {state}` when the
    compiler goes away during the save; the changes are kept, and the next compiler has them.
  - **The hold of opens** (version 77; plan/PLAN-project-hold.md): under `projectOpens: "hold"` each open that raises
    `project.opening` waits after it, with no compiler started for it and no project open (`project.get`'s `path` null), until
    `project.proceed`, which lets it go on, or `project.cancel`, which drops it. The command line's project is held too, and `ready`
    waits for it; either request sent before it is held waits for it. A project open before has been closed by then, and a cancel does
    not bring it back. A cancel raises no event: a `project.open` it was for is `refused` ("the open was cancelled"), and the IDE is left
    empty, or for the command line's project with its start page, as with no project given. A project folder is packed before the hold
    and let go by a cancel, so that another run can take it. A `project.open` whose `timeout` runs out while it is held is still the
    client's to decide, and other actions are `busy` until it has. One open is held at a time: a second, which only a person or a
    script in the page can make, is told of once the first was cancelled or has loaded, and is closed for it. Opens that raise no
    `project.opening` are not held: a sample, a template, a `.vbp` and an imported folder. With the client gone (`onDisconnect: "stay"`) a
    held open goes on.
  - Not served (withheld: not in `hello`): `project.saveAs`, `new`, `setSettings`, `import`, `export`, `setTraceMode`,
    and `explorer.*`.
- **`quit {code?}`** ends the run with that code; **`exiting {code, why, message?}`** is the last line: `why` is `quit`,
  `clientLeft`, `exit` (the page called `Exit`), `failure` (`message` says what failed), or from version 60 `commandLine`.
- **A client that leaves ends the run** (exit 1), with every child, unless `configure` said `onDisconnect: "stay"`: the IDE then
  goes on alone until the page exits.
- **tblaunch's processes end with it** (SPEC.md section 1, from tbIDEAutomation 0.14.0). Before tblaunch exits, every process
  descended from it that is still running, the WebView2's browsers and their renderers, is ended by its pid and waited for, 3 s
  at most. So once tblaunch's exit code is out, nothing it started runs or holds a file in `--profile`'s folder, and the client
  may remove the folder at once.
- **`--profile <dir>`** is required: the WebView2's user data goes in the folder (in place of `--udf`), and the IDE state is
  `--default-settings` and `--no-save` together, a fresh install's that nothing writes, unless `configure` gave a registry tree
  (version 60). The licence key is read as without it.
- **The dialog domain** (version 78; plan/PLAN-commands-boxes.md): SPEC.md section 5.5, the page's own boxes and notifications as
  `BoxHook` reports them, and the file pickers the page asks the host for (measured on BETA 1067, the plan's "Measured").
  - `dialog.list` gives the page's boxes bottom to top, and over them the pickers waiting. **A box's `handle` is that of its element of role `dialog` from version 82**, so it can be the `root` of `element.tree` or a
    selector's `within`; in versions 78 to 81 it was a number of its own, good for the `dialog.*` requests alone. A picker's names no element, and neither does a notification's. A box's `kind` is `startPage`, `progress`,
    `messageBox` or `dialog`; its `text` is all it shows, 27,120 characters for Project Settings. **`fields` is empty but for a box with one
    text to fill and no other input** (version 86), as the one that asks for a layout's name: there it has the one field `text`, its `label` the words before it (`Name:`).
    `dialog.setField` puts a text in it, and the input sent after it reaches the page after the text. Versions 78 to 85 had no fields, and did not serve `dialog.setField`.
  - Only the topmost box takes a press, as for a person: the buttons of those beneath have `enabled` false, and pressing one is
    `disabled`. From version 88 that holds for a button that the IDE has greyed too, as Save Changes before anything has changed; before, it was given as `enabled`, and an answer with it was `{}` and did nothing. From version 81 `dialog.answer {button}` is a press of the pointer at the button's middle, answered once it is made, where versions 78 to 80 had the page press
    it and answered before. `dialog.close` presses the close box, or does what Escape does where there is none. A progress box has neither, so
    `dialog.close` is answered and the box stays.
  - **The pickers**: each of the page's nine calls for a file or a folder is a dialog of kind `native`, by the names SPEC.md gives them,
    with the title, the filter and the first folder it was asked with. The IDE goes on meanwhile: its compiler loads and compiles, and its
    page works. **One that nobody answers is cancelled after 60 s**, where versions 59 to 77 cancelled each at once: a client that
    makes the IDE ask for a file answers it, or gives the answer first with `dialog.queueAnswer`.
  - `paths` for `openFiles` are files of one folder; files of different folders, which the page cannot take, are a cancel, with a line
    in the log. A name given to `saveProjectAs` with no extension gets the project's.
  - The page's `alert`, which it uses for its own internal errors, is accepted at once and told as a `messageBox` picker opened and
    closed. Nothing waits for it.
  - The notifications stay until they are pressed or dismissed. `notification.press` and `notification.dismiss` do what a click does.
- **The language service** (version 87; plan/PLAN-language.md): SPEC.md section 5.8's `language.*`, asked of the compiler over the page's own connection (measured on BETAs 1064 and 1067, the plan's "Measured").
  - `file` is a code file of the project (`.twin`, `.bas`, `.cls`), its packages' included, open in the editor or not. One that is not there is `noSuchElement`, any other file `refused`.
  - **A request waits until the compiler has the file's edits**, so the answer is for the text as it stands. It is `refused` when an edit has not been taken within 10 s.
  - `language.hover` is the compiler's markdown, `null` where it says nothing: a keyword, a comment, a blank place, past the end.
  - `language.definition` gives one place, the first character of the declaration (its `Public`), or none: for a keyword, a type of the language's own, and at the declaration itself.
  - `language.completion` gives every name that can stand there, 1,600 and more in a statement, in the compiler's order, whatever part of a word is typed already; a name can come twice, and `incomplete` is false. With `lazy` each has its type and the line of its declaration, all of them in some
    0.2 s; a keyword has neither. `kind` has the names that `editor.widgets` has. Lists are asked for one after another, and one that the IDE's own list ends is asked for again, three times at the most, then `refused`.
  - `language.signatureHelp` words a signature as the editor shows it, `Function AddTwo(ByVal first As Long, [ByVal second As Long = 2%]) As Long`. It gives none where the place is not among a call's arguments; `parameter` counts from 0.
  - **`language.completion` and `language.signatureHelp` end the list that the IDE has open**, in the compiler: it stays open, but rows not drawn yet get no type until the next key.
  - **`compilerDown`** with no compiler running, in Safe Mode, while one starts, and for a request that is out when its compiler goes. A client waits for `compiler` and asks again.
  - `language.pending` counts the page's requests on the language connection that have no answer, a client's own among them, and the DEBUG CONSOLE's requests for its list. An edit that a later one of its file has overtaken is not counted, and a new compiler begins with none.
  - `test.holdResponse` on the channel `language` holds an answer from version 88 (tbIDEAutomation 0.59.1); in version 87 it held none.
- **The layout** (version 86; plan/PLAN-layout.md): SPEC.md section 5.6, over the page's own panels as `LayoutHook` reports them (measured on BETAs 1064 and 1067, the plan's "Measured").
  - `layout.get` gives the IDE's 18 panels and one for each add-in's tool window, shown or not. An `id` is the page's (`DEBUG CONSOLE`, `ADDIN_<the tool window's id>`); a `title` is what the panel's header says, which can differ (`PROBLEMS` has
    `DIAGNOSTICS`), or the id where it says nothing (`TOOLBAR`). `z` is 0 for a docked one.
  - `side` is where a docked panel is from the code editor's panel. That one has none, and no panel has one while it is not docked.
  - `saved` has the two built-in layouts first, `<DEFAULT>` and `<FULLSCREEN>`, then the user's own. `active` is `""` after any change of the panels, as the IDE has it.
  - `layout.show` of a closed panel floats it at 100,100, as the IDE does, without the flash that it gives a person; it gives the panel the focus. `layout.float` shows a closed panel too, moves one that floats already, and brings it to the front.
    Any size and place is taken, out of the window too. `layout.dock` halves the target, and shows a closed panel too; docked again where it is, a panel changes its size.
  - **`refused`, with the reason**: `layout.dock` with the side `tab`, since the IDE has no tabs of panels, or beside a panel that floats or is not shown; a layout that the IDE fails at, where `layout.get` then gives the panels as it left them,
    and `layout.reset` puts them right; and a tool window that the IDE has lost (below).
  - `toolWindow.show` and `toolWindow.hide` are what an add-in's own `Visible` does: one that is hidden while docked keeps its place, and its panel says "(currently unavailable)". `layout.hide` of its panel is its close box, for which the add-in is told,
    and can make another with another `root`.
  - **Any layout used closes every tool window**, and the add-ins make theirs again some 20 to 90 ms later. **One that floats and is shown is lost by it**, a fault of the IDE's that tblaunch leaves as it is: it stays in `toolWindow.list`, not visible,
    with the `root` it had, which `element.*` no longer has, and its add-in is told nothing. A client that wants it kept sends `toolWindow.hide` first.
  - `addin` is the add-in's name when one add-in is loaded, and `""` with several, since the page is not told whose a tool window is: `""` does not mean the IDE's own.
  - The layout is the IDE's own setting: it goes to `configure`'s registry tree, or to the profile.
- **The clipboard and the links** (version 89; plan/PLAN-outside.md): SPEC.md's `clipboard` and `shell` (sections 3.2 and 5.1), and `test.openLink`.
  - **The clipboard is `private` unless the client asks for `system`**: every copy, cut and paste of the IDE's page uses a store in tblaunch, and the system's clipboard is neither read nor changed. That is so in the code editor, in any text box, an add-in's
    too, and for the page's own commands, as Copy All of a panel. Up to version 88 all of them used the system's.
  - A paste has the text of the last `clipboard.set` answered before it, and `clipboard.get` the last copy, at once. Two copies give their text a moment after they are asked for, files in the Project Explorer and the `Copy to clipboard` button of a box.
  - **The store holds text.** After files were copied in the Project Explorer `clipboard.get` gives `text: null` and no format, and its Paste makes the files all the same, until another copy or a `clipboard.set`.
  - **A page in a frame, and a site in the WEBPAGE panel, can neither copy nor paste under `private`**: nothing happens by key, and the web's clipboard API fails there with `NotAllowedError`.
  - It is not for what does not go through the page: a program that the IDE runs, and an add-in that uses Windows' clipboard itself.
  - `ide.setClipboard` holds from the next copy or paste on. Under `system`, `clipboard.get` and `clipboard.set` are `unsupported`, and the store keeps its text for when it is `private` again.
  - **The links.** Under `shell: "intercept"`, the default, `shell.requested {url}` comes for each link that the page would open, by `Shell` or as a new window, and nothing is opened. Another command of the page's than a link is
    `shell.requested {command}`; the page's ending of a compiler is none. Under `"run"` a link opens in the user's browser, and another command is still not run. With `TB_ADDIN_TEST=1` in the environment no link is opened.
  - `test.openLink` takes an `http` or `https` address; one with a space, a quote or a control character is `refused`, as the IDE's own links with one are not taken.
- **The menus** (version 83; plan/PLAN-menus.md): SPEC.md section 5.4's `menu.*`, over the page's own menus as `MenuHook` reports them (measured on BETA 1067, the plan's "Measured").
  - `menu.bar` is File to Help, and after them the menu of an add-in that adds one. `menu.items` has each open menu, a context menu and the list of the open tabs too, outermost first. `menu.changed` comes when either changes.
  - An item's `command` is the id it runs, left out for one that runs none of the IDE's commands (an add-in's, a panel's, a recent file's). `keys` are as drawn, several of them together (`CTRL+X / SHIFT+DELETE`).
  - `checked` is `true` for an item with the IDE's tick. It is `false` where another item of the menu has a tick or the item's command is a toggle, and else left out. An add-in's entry has it always from version 88, but for one with a submenu; before, it had none.
  - **An item that the IDE hides is not there**: Edit has `Undo` for the code editor and for the form designer, and shows one of them. An item that cannot be reached, in a window lower than its menu, has `bounds` null, and a path to it is `notVisible`.
  - **What is on follows the focus.** The editor's items of Edit are on only when the code editor had the focus as the menu opened, and the IDE does not give it back when a menu is closed with Escape, for a person either. So a client that has opened a
    menu to look at it focuses the editor again before `menu.invoke` of such an item, or runs the command.
  - A submenu takes the IDE 0.5 s to open. For about half a second after the compiler has been restarted Escape closes no menu, and `menu.close` can fail with `refused`.
  - `menu.invoke` of an item that opens a file picker is answered once the picker is ("The input", above).
- **The commands** (version 78; plan/PLAN-commands-boxes.md, step 5): SPEC.md section 5.4's `command.list`, `command.get` and
  `command.execute`, over the page's own table of commands (528 on BETA 1067), read by the page as each request comes.
  - `id` is the page's (`tbDebug_StartOrContinue`, `tbProject_SaveAs`). **From version 83 `caption` is the name the IDE's menus have
    for it** (`Open Project...`), in the IDE's language: 227 of the 528 on BETA 1067, and of two names the bar's menu's. A command in no menu has its id for a caption, as every one had in versions 78 to 82. `keys` are in the IDE's own words and language (`CTRL+S`), each
    combination once, the user's own shortcuts included.
  - `enabled` is what the page's own condition gives at that moment. It follows the focus: more commands are enabled with the editor
    focused than without.
  - `command.execute {id, args?}` works the condition out and runs the command in one turn of the page, as its menu does, and is answered
    `{dispatched: true}` as the command starts, not as it ends: an event of what it does can come before the answer or after it, and a
    command that fails is told of in the log alone. One whose `timeout` runs out while the page is held still runs once the page is free, and other
    actions are `busy` until then. `disabled` when the condition does not hold, `unknownCommand` for an id the page does not have, nothing being run. `args` go to
    the command as they are; on BETA 1067 `tbDebugConsole_ExecuteCode` alone takes one, the text to run, and does nothing without it.
  - A command runs with a box up too, where a person could not reach the menu, and can put its own box over it.
- **No box is shown that the client cannot answer**: tblaunch's own message boxes are not shown, and from version 78 the page's boxes and
  the file pickers go through the dialog domain (above). In versions 59 to 77 the file dialogs were cancelled at once, and the page
  stood still behind its `alert`. A link the page asks to open is not opened, and the page is told that it was.
- With `--automation` there is no `--control`, `--script`, `--shot`, `--buildAndExit32/64`, `--exit-after`, `--settings` or `--udf`,
  and `--profile` is only with it (exit 2); from version 60 a project with it is not used with `--no-relay` (exit 2). A
  mistake in the command line is reported on standard error, as for every `ide`. From version 60, when the command line
  names a good `--automation` pipe, the mistake is told to the client too: the pipe is made, no window is, and the client,
  once it connects, gets `hello` and then `exiting {code: 2, why: "commandLine", message}`. The exit is 2 whether or not a
  client came within 20 s. A refusal of a project folder (version 58) is told so too.

The exit codes, with `--automation` (SPEC.md section 1):

| Code | When |
|---|---|
| `quit`'s | the client ended the run |
| 0 | the page called `Exit` |
| 1 | no client connected within 20 s; the client left (under `onDisconnect: "exit"`); a failure after `ready` |
| 2 | a mistake in the command line, before any window exists (from version 60 told to the client too, above); a pipe that could not be made, the name in use included |
| 3 | a failure before `ready`: no install, the page server, the WebView2, a page that did not load; from version 60, a project whose compiler could not be started |

| Option | Meaning |
|---|---|
| `--settings <app>` | The IDE state is read from the GetSetting app `<app>` first, then from the shipped IDE's `twinBASIC_IDE`, and written only to `<app>`. Without it, the state is the shipped IDE's, read and written. The licence key is read from `twinBASIC_IDE` and never written |
| `--no-save` | No IDE state is written. From version 43 what the page saved is kept in memory for the run and is what it reads back, the recent projects excepted: after a compiler crash the page reads the project's state again |
| `--no-save-ide-settings` | (version 42) Given to the page, which then saves most of its settings no more, as under the shipped IDE. It is `--no-save` too, since the page still saves some (`NEWFRONTPAGE`, `OBJECT_BROWSER`, `PUBLISHER`, the licence answers), so it is a state option for the rule above |
| `--no-update-recent-files` | (version 42) Given to the page, which then adds no project to the recent list. By itself it is not a state option for the rule above |
| `--default-settings` | (version 23) These keys of `IDESettings` read as a fresh install's, whatever any store holds, and are never written: `GENERAL` and `GENERAL2` (`{}`), `LAYOUT`, `LAYOUTv2`, `CUSTOM_PANEL_LAYOUTS`, `ACTIVE_PANEL_LAYOUT_NAME`, `CUSTOM_KEYBOARD_SHORTCUT_GROUPS`, `ACTIVE_KEYBOARD_SHORTCUT_GROUPS`, `WEBPANEL_SETTINGS`, `FORMS_windowsPalette`, `FORMS_propertiesAlphabetic`, `targetArchitectureMemory`, `OBJECT_BROWSER` and `NEWFRONTPAGE` (`""`), `ALLOWERRORREPORTINGV3` (`DISAGREED_TOOLS`) and `BF_2026_1` (`1`). They are the docs repo's `BLANKED_KEYS` (`scripts/lib/tb-defaults.mjs`), the settings its tools give the shipped IDE; `tools/default-settings-check.mjs` compares the two lists. From version 37, every key of the sections `Window` (the window's rectangle and state, so the window takes `--size` or 1280x880), `ProjectState` (each project's open tabs, watches and console history) and `RecentlyOpened` (the recent projects, through every member the page reads or edits them with) reads as absent, as on a fresh install, and is never written; and the recent lists the page reads are the page's own, as the docs repo's tools give the shipped IDE's page (`pageHook`): twinBASIC's (`GetRecentsList`, and `ReadFileDataBase64("GetRecentsList")` from BETA 1042) is `window.__tbRecents` and VB6's (`GetVB6RecentProjects`) `window.__tbVb6Recents`, each paths joined by `?`, or none when the variable is not a string. A script sets them with `tb.evaluate`; each read takes the variable's value then. Every other key, the licence's included, reads as without it. It is not a state option for the rule below: a tool still passes `--no-save` or `--settings` |
| `--udf <dir>` | The WebView2 profile. Default `%LOCALAPPDATA%\tblaunch\ide`. From version 45 the WEBPAGE panel's own is `<dir>\webpanel` |
| `--log <file>` | The log (standard output) is also appended to the file. The licence key and the `PUBLISHER` entry are never in it |
| `--answer-dialogs` | The page's alert, confirm and prompt boxes are accepted and logged, not shown. The host's own file dialogs are not shown either: they are cancelled, and from version 46 so they are with `--script` and `--buildAndExit32/64`; from version 78, with `--automation`, the client answers them, this option given or not |
| `--exit-after <s>` | Ends the run after that many seconds, exit 0; with `--script` (version 13) or `--control`, exit 3 |
| `--shot <png>` | With `--exit-after`: the page is captured to the file first (CDP `Page.captureScreenshot`, in process). Refused with `--script` (exit 2): the script captures what it needs |
| `--size <w>x<h>` | The window's outer size in logical pixels. Without it, the window takes the rectangle and state the IDE saved (the `Window` key), else 1280x880, and saves them at the end unless `--no-save` is given |
| `--no-relay` | No relay (version 11): `CreateCompilerInstance` answers the compiler's own port, and the page talks to the compiler directly, as in version 10 |
| `--wire <file>` | Every byte between the page and its compilers is written to the file (version 11), in tbprobe's capture format (2.9), from the compiler's side: the `RequestInitialize` reply has the compiler's ports. The passkey is written as zeros and the licence key (`PreInitialize`, push 250) as asterisks, a fragmented `PreInitialize` included; only the file's copy is changed. The file is resolved against the current directory, and made, or overwritten, when the first compiler starts; with no compiler it is not made. A value that is empty or starts with `-`, and `--wire` with `--no-relay`, are refused (exit 2) |
| `--script <file.js>` | Runs the test script (version 13, above). The run's exit code is the script's: the code it passes to `tb.exit`, 0 when it returns without calling it, 1 when it throws or the runner fails (the IDE page's WebView2 process failed, among others), 3 when `--exit-after` runs out first, 4 when the page ends the IDE first (its `Exit`: File > Exit, `--buildAndExit`). A name that is empty, starts with `-`, or is not a file is refused (exit 2) |
| `--out <dir>` | With `--script`: the folder the script writes to (default: the script's folder's `out`). Refused without `--script` |
| `--read <dir>` | With `--script`, may be given more than once: a folder the script may read besides its own and `--out`. Refused without `--script` |
| `--control <name>` | (version 47) A tool operates the IDE over the pipe `\\.\pipe\<name>` (above). `<name>` is 1 to 200 letters, digits, `-`, `_` and `.`, not starting with `-`; the tool should put a random part in it. Anything else, and a name in use, is refused (exit 2) |
| `--automation <name>` | (version 59) A client operates the IDE over the pipe `\\.\pipe\<name>` in the automation protocol (above). `<name>` as for `--control`. Needs `--profile` |
| `--profile <dir>` | (version 59) With `--automation` only: the folder of the WebView2's user data; the IDE state reads as a fresh install's and is never written. A path that is a file is refused (exit 2) |
| `--addins <dir>` | (version 67) With `--automation` only, repeatable: a folder whose `win32\` and `win64\` hold add-ins the compilers load, in place of the install's and the user's ("The add-ins", above). A path that does not exist, a file, or the same folder twice is refused (exit 2) |
| `--export` | (version 58) With a project folder: each save is written back into the folder under `--script`, `--control` or `--automation` too (without any of them it always is). Refused without a folder (exit 2), but from version 74 not with `--automation`, where it holds for every folder opened in the run |

**Its children** are started as the compiler is (6.1): each in a job of its own with
`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, suspended until it is in the job, stdout on an overlapped named pipe, and the
42-byte handshake read for the page server and the compilers. The differences from 6.1:
- stdin and stderr are the NUL device (ChildErr follows the one compiler of `compile`, `build` and `run`);
- the page server and the settings verb get no console window (`CREATE_NO_WINDOW`); the compilers get a console of
  their own whose window is hidden, as 6.1 step 5 starts the stub and as the shipped IDE starts its compilers
  (version 13; `CREATE_NO_WINDOW` before), so a program run in the IDE (F5) that reads its console sees one;
- there is no `--stub`;
- the version gate (`DllVersion.Gate`) is applied to each compiler the page asks for, not to the page server.

A compiler the gate refuses, whose file is missing, or that gives no handshake, is answered with port 0: the page then
stops, as the shipped shell's page does (and from version 44 a box says why, above). Every child ends with tblaunch, however tblaunch ends. Source: `Proc.StartChild`,
`Proc.RunCapture`, `Proc.EndChild`; `Sources/Ide/`.

**How it ends.** Closing the window asks the page (`WINDOW-CLOSE`). The page saves or asks, then calls `Exit`, and
tblaunch ends with its children.

**Streams.** The log goes to standard output, a line per event with milliseconds since the start. Nothing is promised
about its lines, except that the relay's events (version 12) are lines that begin `  ev <pid> ` (the compiler's
process id): each compile round done and settled (with the problems count), console lines, `doBuild` and the build's
verdict (built, failed, refused), the compiler version, and root and fs pushes. A page message over 64 KB (a package
upload) is not decoded. Source: `Sources/Ide/RelayEvents.twin`. There is no `--json`. The `--wire` file is read with
`tblaunch decode` (2.9).

**Exit codes:** 0 the page called `Exit`, or `--exit-after` ran out; 1 it could not start (no install, the page
server, the WebView2; from version 44 the message is on standard error too, and with `--buildAndExit32/64` and no
`--script` a compiler that cannot be started is exit 1 as well); 2 a mistake in the command line or the state guard, found before anything starts; from version
41, with `--buildAndExit32/64` and no `--script`, 5 the build failed and 8 the IDE went to Safe Mode (above). With
`--script` (version 13) the code is the script's (above): its `tb.exit` code, 0 when it returns, 1 when it throws or
the runner fails, 3 when `--exit-after` runs out first, 4 when the page ends the IDE first. With `--control` (version 47) the control
channel's table above holds, and with `--automation` (version 59) the automation channel's. With a project folder (version 58), 9 in place of 0 when the folder was not written back
(above), whichever of these gave the 0.

**Needs** the WebView2 runtime (Evergreen), which the IDE itself needs.

### 2.9 `decode <capture>` (version 11)

`tblaunch decode <capture> [--channel root|fs|language|debugger|formImage] [--full]`

Prints a capture of the IDE's compiler traffic one message per line. Asked for by the owner, 2026-10-18. Source:
`Sources/WireDecode.twin`, decoding with `Codec`.

**The capture** is tbprobe's format, which `ide --wire` (2.8) writes too: lines `<microseconds> <pid> <socket> <kind>
...`, where kind `A <local port>:<remote port>` opens a connection, `R <length> <hex>` and `S <length> <hex>` are bytes
the server received and sent, and `C` closes it. A line that starts with `#` is a comment.

**What it does.**
- Each connection's two streams are read as HTTP, then WebSocket frames (unmasked, fragments joined).
- The messages of root, fs, language and debugger are decoded as `compile` decodes them; formImage messages are given
  by size. A connection whose first request is not a WebSocket upgrade (the page server's files, in a tbprobe
  capture) is counted and not shown.
- **Neither key is printed:** the upgrade's path is not shown, the body of `PreInitialize` has its licence key as
  asterisks, and push 250's key is given by its length only.
- Long values are cut to a head with their length; `--full` prints them whole. `--channel` shows one channel; the
  counts are of all.
- Not done: tbprobe's damaged server frames (an overwritten header, which `probe/decode-app.mjs` repairs) are not
  repaired.

**Streams.** Standard output: a line per message, `<ms> #<connection> <C->S|S->C> <channel> <message>`, ms from the
capture's first line, in the capture's order; an open and a close line per connection; then an empty line and
`messages: root <n> fs <n> language <n> debugger <n> formImage <n>; connections <n> (<n> not WebSocket, not shown)`,
with `(<n> unparsed)` after a channel that had any. The message text is not a contract; the last line is. Standard
error: the refusal or the failure, `tblaunch decode: <message>`, and for a mistake the usage line. `--help` or
`-h` prints `decode`'s section of the usage text (section 2), exit 0. There is no `--json`.

**Exit codes:** 0 decoded (unparsed messages are counted, not errors); 1 the file could not be read; 2 a mistake in
the command line (nothing on standard output). Checked by `experiments/webview-ide/decode-check.mjs`: per-channel
counts equal to `probe/decode-app.mjs`'s on relay logs and tbprobe captures, no key in the output, and the refusals.

### 2.10 `serve` (version 48)

`tblaunch serve` keeps a project open in a compiler, with no IDE, and takes requests on standard input: edits that are not saved,
builds, runs, evaluations. It needs no desktop and no window. One project at a time: a tool that wants more at once starts more
programs. Source: `Serve.twin`, `Session.twin` ("A project kept open"), `Control.twin`.

It takes `--ide`, `--community`, `--no-compiler-trace`, `--no-cache-server`, `--cache-threads`, `--child-stderr`, `--trace` and the options of section
2.6 but `--package`, which mean what they mean for `run`. A project on the command line is refused (exit 2): `open` names it.

**Lines.** As the control channel's (2.8): each way one JSON object a line, UTF-8, ended by a line feed; requests on standard input;
answers and events on standard output. A request is `{"id", "op", ...}`, its answer `{"id", "result"}` or `{"id", "error", "code"}`. A
request with no `id` is carried out and not answered. Unknown members are ignored. The first line is
`{"event":"hello","contractVersion":51,"version":"51.0","mode":"serve","pid":n}`. Notes and failures of the program's own go to standard
error.

| `op` | Members | Does |
|---|---|---|
| `open` | `project`; `arch`, `out`, `register`, `compilerOptions`, `projectId`, `package` | ends the project that is open, then loads and compiles this one in a new compiler. The members are the options of those names (2.1, 2.2, 2.6): `register` is true or false, the others are strings |
| `edit` | `edits`: `[{"file", "text"}, ...]` | gives the compiler these files' whole new texts and waits for the compile. **Nothing is written to disk.** `file` is a path of `open`'s `sources`, or of one of the project's form files (`.tbform`); of two edits of one file the last holds. A line feed with no carriage return before it is given one in a `.twin`, `.bas` or `.cls` file, as when a folder is loaded; a byte order mark at the start is dropped |
| `build` | | builds what the compiler has, edits included |
| `run` | `sentinel`, `maxOutput`, `raw` | builds, then waits for the `[RunAfterBuild]` procedure and gives what it printed. The members are the options of those names (2.3): a string, a number, true or false |
| `evaluate` | `expression` | runs a procedure as a case of `run --tests` (2.3): a failed assertion and an unhandled error end it and are its result |
| `close` | | ends the project that is open. **At any time**: a request being carried out is answered with the error `closed` |
| `status` | | what is open. At any time |
| `quit` | `code` | ends the program, `close` first, with that code, 0 when not given. At any time |

- **One request at a time.** One that comes while another is carried out gets the error `busy`, but for `close`, `status` and `quit`.
- **A file that was added, renamed or deleted on disk, and `Settings`, need a new `open`.** `edit` takes only files the project had then.
- **Every `run` starts with fresh module variables**, and after an unhandled error, as with a compiler of its own: `serve` sends the
  compiler a file's text again when a procedure has run since the last edit. `evaluate` does not: what one evaluation leaves in a
  variable the next one sees, as from case to case of `run --tests`, until an edit, a `build` or a `run`.
- **A `build` of a project with a `[RunAfterBuild]` procedure runs the procedure**, as the verb's does, but unlike the verb does not wait for it. The
  next request waits, up to `compilerRun`'s limit. At the limit `serve` sends the compiler a file's text again, which ends the procedure, and ends
  the compiler only when that does not help. The same goes for a procedure that a `run` left running: one that printed nothing for `compilerRunQuiet`,
  or that goes on after its sentinel.
- **LLVM**: an edit that adds an attribute asking for it counts as the loaded text does (2.2, 2.3). One that takes it out goes on counting, for the
  licence's refusal and for the cache server, until the next `open`.

**Results.** A compile with errors, a failed build and a run that went wrong are results, with the `exit` and `message` of the verb. An
`error` says that the request was not carried out.

| `op` | `result` |
|---|---|
| `open` | the run object of `compile` (3.2), and `memoryKb` |
| `edit` | `exit` (0, 1, 3 or 4), `message`, `rows`, `counts`, `ms`, `memoryKb`, and `liveness`, `crashFiles` as in 3.2. The rows are the whole project's |
| `build` | the members of `edit`, with the `exit` of `build`, and those of 3.3 but `buildMs` |
| `run` | those of `build`, with the `exit` of `run`, and `run` (3.4) |
| `evaluate` | `pass`, `detail`, `timedOut` as in 3.4's `tests`, `ms`, `memoryKb` |
| `close` | `exitCode`: the compiler's after Shutdown, `null` when it had to be ended |
| `status` | `state` (`closed`, `open`, `busy`, `ended`), and unless it is `closed`: `project`, `arch`, `compilerPid`, `compilerVersion`, `memoryKb`, `edited` (the files whose text is not the one loaded). `busy` alone until the first `open` has begun |

- `rows` and `counts` are left out when the compile of the text did not finish (`exit` 3 or 4).
- `open` gives a result with `exit` 2 for a project that is not there or cannot be loaded. The state is then `closed` when no compiler was started, else
  `ended`.
- `ms` is the time from the request read to the result, and `phases` is left out but in `open`. `memoryKb` is the compiler's private memory.
- **`build`, `run` and `evaluate` with compile errors** build nothing: `exit` 1, or `pass` false, as the verbs.
- **`run.returned`** is true when the sentinel came; false when an unhandled error, a failed assertion or `Stop` ended the procedure, which is exit 5 with
  the debugger's text in `message`; false too, with exit 5, when the procedure was still running at the end: at `compilerRun`'s limit, at a verdict of
  R5, or silent for `compilerRunQuiet`; `null` otherwise: the procedure returned or ran `End`, and no event says which.
- **After a crash, a time limit or a verdict of a liveness rule, but for R2 and R6** (a `run` with no procedure to run)**,** the request is answered and the compiler is ended: the state is `ended`, and
  every request but `open`, `close`, `status` and `quit` gets the error `notOpen`. So it is when the compiler crashes or is ended between two
  requests, **and after a build or a run with an LLVM refusal** (2.2): a compiler that goes on after one crashes soon, often enough. Nothing starts again
  by itself. `compilerEnded` comes before the answer. For R3 the `baseline` of an edit's `liveness` is `"edit"`.
- **The compiler grows with every edit and build.** `serve` sets no limit: a tool that keeps a project open for long looks at `memoryKb`,
  and opens the project again and sends its edits again when it is too much. A win32 compiler has 2 GB, or 4 GB with a large address
  aware stub.

| `code` | When |
|---|---|
| `badRequest` | a member is missing or of the wrong kind, or a value the option would refuse |
| `noSuchOp`, `failed` | as in 2.8 |
| `busy` | another request is being carried out |
| `notOpen` | no project is open, or its compiler has ended |
| `noSuchFile` | `edit`: a file that is neither one of the project's `sources` nor one of its form files. None of the request's edits is sent |
| `noText` | `edit` (version 55): the compiler has no text for a file, which is a linked file that cannot be read (2.7; its compile row is TB5261). None of the request's edits is sent, and the project stays open. Put the file back and `open` again. Version 54 gave a result with `exit` 2 and ended the compiler |
| `closed` | a `close` or `quit` ended the request |

| `event` | Members | When |
|---|---|---|
| `hello` | above | first |
| `compiler` | `pid`, `arch` | a compiler was started |
| `phase` | `name` | a phase of section 2.6 begins; not `compilerRunQuiet`, which is known only once it is over |
| `console` | `text`, or `clear`: true | the procedure of a `run` printed, or ran `Debug.Cls`. `run.output` has it all at the end |
| `compilerEnded` | `pid`, `exitCode`, `why` (`open`, `close`, `quit`, `crash`, `limit`, `liveness`, `failed`) | a compiler ended. `failed`: for another reason than these, such as a project it could not load, or an LLVM refusal |
| `exiting` | `code`, `why` | last. `why` is `quit`, `the end of standard input` or `failed: <why>` |

**Exit codes of `serve`**: `quit`'s; 0 at the end of standard input; 1 when a line is not a JSON object or is longer than 64 MB, or when
more than 256 MB wait to be read from it, or when standard output cannot be written; 2 for a mistake in the command line, no install, or no standard
input or output. Its compiler ends with it, however it ends. The end of standard input ends a request that is being carried out, so a tool keeps it
open until it has its answers.

Checked by `tests/serve/serve-check.mjs` (`jobs/serve.job.json`). A Node client: `tools/tb-control.mjs`, `startServe`.

## 3. The `--json` object

One line on standard output, for `compile`, `build` and `run`. It has the shape of
`spike/headless.mjs --json`: one object with a `runs` array that always holds exactly one run.
`build` adds its fields to the compile's run object, and `run` adds its own to those. A field
marked "when" is absent otherwise; a field marked `null` is present and null. Standard error
holds nothing for `compile` and `build` in this mode (the failure is `message`); `run` still
prints the `--exe` note there.

### 3.1 Top level

| Field | Type | Meaning |
|---|---|---|
| `contractVersion` | number | the contract version of this build (the integer `--version` prints): 9. A version 1 build has no such field |
| `timeouts` | object | the effective timeouts of section 2.6, in seconds, keyed by the phase names: `{handshake, load, setup, compile, licence, build, compilerRun, compilerRunQuiet, exeRun}` |
| `project` | string | the project argument as a full path |
| `runs` | array | one object (3.2) |

### 3.2 The run object (`compile`, and the base of `build` and `run`)

| Field | Type | Meaning |
|---|---|---|
| `run` | number | always 1 |
| `exit` | number | the exit code tblaunch's process ends with (before version 14, `run --exe` gave the code from before the exe ran, so `exit` could be 0 or 3 where the process gave 6 or 2) |
| `message` | string \| null | the failure message; null when none |
| `stub` | string \| null | the stub chosen, e.g. `twinBASIC_win32_noDEP` (with `--stub` too: `{stub}` and the version gate use it) |
| `stubCommand` | string | with `--stub`, when a start was tried: the command line started, `{stub}` expanded (section 6.6). From version 7 |
| `settings` | object | `{depAware, largeAddressAware}` booleans read from the project's settings |
| `compilerPid`, `rootPort` | number | when a compiler was started and gave its handshake. The pid is the process tblaunch started: with `--stub`, that program's, which need not be the compiler's (a note then says what PreInitialize returned) |
| `compiler` | object | when a process was started, its handshake given or not (version 7): `{pid, exitCode, stderrBytes, stderrTail}` and, with `--child-stderr`, `stderrFile`. `pid`: the process started (as `compilerPid`). `exitCode`: its exit code, the raw DWORD as an unsigned number (`3221225477` for 0xC0000005), when it ended before tblaunch ended it (after Shutdown, or on its own, as after a crash); `null` when tblaunch ended it through its job (a liveness verdict, a limit, a failure). `stderrBytes`: every byte read from its standard error. `stderrTail`: the last 4096 bytes of it as UTF-8 text (a character cut at the start is dropped, a byte that is not UTF-8 is U+FFFD), `""` for none. `stderrFile`: the `--child-stderr` file, as a full path. E.g. `{"pid":7532,"exitCode":999,"stderrBytes":0,"stderrTail":""}` |
| `phases` | object | from version 7: for each phase of section 2.6 that was reached, `{from, to}`: milliseconds (decimals, as `marks`) from the start of the command, when it began and when it ended. Keys in the order the phases began; a phase not reached is absent. Section 5.2 gives the events. E.g. `{"handshake":{"from":5.9,"to":195.6},"load":{"from":195.6,"to":634.8},"setup":{"from":634.8,"to":654.7},"compile":{"from":654.7,"to":813.5}}` |
| `compilerVersion` | string \| null | `0.15.1010`; null if not read |
| `ports` | object | when Initialize was answered: `{fs, debugger, language, formImage, liveBackup}` |
| `projectInfo` | object | when the project loaded: `{name, version, visibility}` |
| `buildPath` | string | when the compiler handed over its settings |
| `sources` | string[] | when the file tree was read: the source files' paths, the `.twin`, `.bas` and `.cls` files (any case) outside References and Packages; `.twin` files only before version 36 |
| `fileCount` | number | when the file tree was read |
| `compilationStarts` | array | the ids of the `compilationStarted` events, in order |
| `sourcesPublished` | number | when the compile finished |
| `rows` | string[] | when the compile finished: the diagnostic rows, as tbbuild prints them, in the order section 2.1 gives (files of one base name by full name, version 20) |
| `counts` | number[4] | when the compile finished: errors, warnings, hints, info |
| `stageMarks` | array | `[{stage, ms, at}]`: for each stage of the table in `Session.StageJson`, its duration and its end from the launch (null when a mark was not reached). Stages: launch to the 42-byte handshake; root connect; PreInitialize; Initialize; LoadProject (incl. packages), with a line for the packages' first request to last reply; AllProjectsLoaded; fs/language/debugger connect; fs tree; StartCompiler to compile done; three totals (from the launch, from the start, from the handshake, to compile done) |
| `marks` | array | `[{name, ms}]`, `ms` from the start of the command, at most 31. Names, in the order they occur: `settings read, stub chosen`, `launch`, `handshake`, `root connected`, `PreInit reply`, `Initialize reply`, `LoadProject reply`, `AllProjectsLoaded reply`, `fs, language, debugger connected`, `StartCompiler reply`, `fs tree read`, `StartCompiler sent`, `compile done`, `licence result`, `doBuild sent`, `doBuild reply` (when the reply came), `build done`, `run done`, and for `run --tests` `tests done` |
| `pkg` | object | `{n, bytes, firstPushToLastReplyMs}`: the packages the compiler asked for |
| `language` | object | `{keys, chars, bytes, fnv1a}` of the language JSON sent |
| `licenceResult` | number | when known: the result of root push 250, or 0 decided locally. 4 Professional, 2 Ultimate, 1 Personal, any other value Community |
| `licenceLocal` | true | when no push 250 was waited for (empty or short key, or `--community`) |
| `notes` | string[] | observations that are not failures (unchecked beta, `--community`, no key, no broker desktop, a project not wrapped, a compiler lost after the file was written (from 58.4), ...) |
| `dialogs` | array | always `[]` (there is no IDE page to open a box) |
| `leftover` | string[] | text received after the last expected message: zero or one string |
| `crashFiles` | string[] | always present, after `leftover` (version 17); `[]` when none. The files of the `>>>` (crashing thread) lines of the dump that the compiler writes after a `NATIVE EXCEPTION` line in the compile phase, in trace mode: unique, in order of first appearance, e.g. `["/GenericArrayTypeArgumentCrash/Sources/Startup.twin"]`. A crash in the build phase gives none, and so does `--no-compiler-trace` |
| `failed` | true | exactly when `exit` is 2 or more. It does not mean that tblaunch failed: it is also true for 6 (the exe misbehaved, the run did not) and 7 (a test case failed). Before version 14 it was missing for some: `run --exe`'s 6, and a `run` that its run phase ended with 2, 3 or 4. |
| `exited` | object | when the compiler exited after Shutdown: `{code}`, the raw exit code as a signed number (as in version 6; `compiler.exitCode` is the unsigned one, and also for an exit without Shutdown) |
| `liveness` | object | when a liveness rule ended a stage (section 5.1; never with `--liveness off`): `{rule, ms, baseline}` and, for R2, `event` and, when the event has one, `text`. `rule` is `"R1"`, `"R2"`, `"R6"` or, from version 29, `"R3"`; `ms` is whole milliseconds from `baseline` (`"crash line"`, `"Executing line"`, `"success line"`) to the verdict (R1, R6) or to the event (R2); for R3 `ms` is the CPU time the compiler gained since `baseline`, the progress event it is counted from (`"StartCompiler reply"`, `"compilationStarted"`, `"publishDiagnostics"`); e.g. `{"rule":"R2","ms":2,"baseline":"Executing line","event":"stopped_at_error","text":"Invalid procedure call or argument"}`. From version 6 |

### 3.3 Added by `build` and `run`

| Field | Type | Meaning |
|---|---|---|
| `built` | string \| null | the file written |
| `buildLog` | string[] | the console lines from the build's first line (`[BUILD] Starting...`); for a run, up to the Executing line |
| `buildAttempted` | boolean | `doBuild` was sent |
| `buildReply` | object \| null | the `doBuild` reply as received |
| `buildPush` | boolean | push 236 was received |
| `cacheServer` | object | what was done about the LLVM cache server (3.5) |
| `buildMs` | object | `{doBuildToDone, launchToDone, startToDone}` in ms |

### 3.4 Added by `run`

`run` (object):

| Field | Type | Meaning |
|---|---|---|
| `output` | string[] | the capture: the console after the last `Debug.Cls`, blank ends trimmed, the sentinel line removed |
| `raw` | string[] | only with `--raw` (version 10): the lines of `output` as `tbrun --raw` prints them, the first line of each console entry with its `HH:MM:SS.mmm` stamp and a space before it (section 2.3) |
| `erased` | string[] | every line a `Debug.Cls` removed, oldest first |
| `executing` | string \| null | the last `[BUILD] Executing '...'` line |
| `returned` | boolean \| null | true: the sentinel came and only the compiler's "Waiting for remaining forms to close..." follows it. false: a sentinel was expected and is missing. null: none expected |
| `timedOut` | boolean | `--compiler-run-timeout` ended the wait |
| `truncated`, `droppedLines`, `maxOutputLines` | boolean, number, number | the `--max-output` cap |
| `clears` | number | `Debug.Cls` events seen |
| `compilerRun` | object | `{failed, message}`: the build wrote its exe and a failure line sits after the Executing line (or is `[LINKER] compilation (codegen) error`); the compiler's own run failed, not the build. **Runtime failures only**: an LLVM refusal is never here, it fails the build (exit 5, section 2.2) |
| `buildLogFailure` | string \| null | the build wrote its exe and a non-LLVM failure line sits in the log before the Executing line |
| `stoppedExecution` | number | `stopped_execution` events seen |
| `quietMs`, `runTimeoutMs` | number | the values used (`compilerRunQuiet` and `compilerRun`, in milliseconds) |

With `--tests` (version 12) the build fields (3.3) are left out and `run` is `{"tests":[{"name","pass","detail"[,"timedOut"]}]}`
alone: one entry for each case in the order printed, `detail` `""` for a pass, `timedOut` (always `true`) only on a case that gave no
answer in time. The diagnostics of the compile are the run object's `rows`.

`exe` (object or null; present with `--exe`, null if the exe did not run):
`{file, started, exitCode, timedOut, dialogs: [{title, text}], fault: {code, module, offset} | null, lines}`, and
`liveness: {rule: "R8", ms, baseline: "exe start", lines}` when rule R8 ended the exe (version 39; section 5.1).
`exitCode` is null when the exe timed out or R8 ended it; `lines` are the lines written through `TbRun`.

### 3.5 `cacheServer`

`{pipe, state, pid, inJob, breakaway, outsideJob, threads}` and, when set, `route`, `lock`,
`anchored` (state `started` only), `anchorWhy`, `why`. `state` is `found`, `started`, `none`,
`unknown-pipe`, `off` or `not-needed`. The meaning of each is in `tools/llvm-cache/README.md`.

## 4. What is on which stream

| Stream | Content |
|---|---|
| standard output | the result: text (2.1 to 2.3) or the one JSON line; `ide`'s log (2.8; with `--script`, the `script:` lines of the script's `tb.log` and the runner's own: `script started`, `script exit <n>`, `script failed: <the error's stack>`; nothing is promised about the log's lines, as before); `decode`'s lines and its count (2.9) |
| standard error | `tblaunch: <message>` for a refusal or a failure; `tblaunch: note: <note>` for notes (text mode); the `--exe` note; a truncation notice; no-broker notice; `tblaunch ide: <message>` and `tblaunch decode: <message>` with the usage for their refusals (2.8, 2.9) |
| the `--wire` file of `ide` | every byte between the page and its compilers, keys masked (2.8, version 11) |
| the compiler's own standard error | read to its end by a thread of tblaunch's (section 6.1, step 4): its last 4 KB in `compiler.stderrTail` (3.2), all of it in the `--child-stderr` file. Never copied to tblaunch's own streams. Version 6 made it the NUL device |

## 5. Phases and timeouts

Each stage runs between two events. The stage names are those of the docs repo's `test/harness.md`
(`handshake`, `load`, `setup`, `compile`, `licence`, `build`, `compilerRun`, `compilerRunQuiet`,
`exeRun`), which also holds the agreed values. The limits are those of section 2.6: the default
below, replaced by the `--harness` file's `timeouts`, then the `--package`'s entry in its `packageTimeouts`, then a variable, then an option. Where the events differ
from that page, section 8 lists it.

| Stage | From | To | Default | Set by | On expiry | Liveness rule (5.1) |
|---|---|---|---|---|---|---|
| handshake | `CreateProcessW` of the stub | its 42 handshake bytes on standard output | 20 s (10 s before version 31) | file | exit 2 | none |
| load | the handshake (the root socket is connected next, where the clock starts; see Open) | the reply to AllProjectsLoaded on the root channel (PreInitialize, Initialize, LoadProject and its packages fall in it) | 20 s (10 s before version 24) | file | exit 2, "no answer from the compiler within 20 s" | none (R1 is never armed before this reply) |
| setup | that reply | StartCompiler's reply (fs, language and debugger sockets, the file tree) | 10 s | file | exit 2 | R1: a crash line ends it, exit 4 |
| compile | StartCompiler's reply | every source file (`.twin`, `.bas`, `.cls`: version 36; 3.2, `sources`) has published diagnostics since the latest `compilationStarted` (id 1 after id 0 counts as id 0: version 26); then the settle. A project with no source file never finishes this stage | 20 s (10 s before version 51) | `--compile-timeout` (`--timeout`), `TB_COMPILE_TIMEOUT`, file | exit 3, or 4 if a crash line was seen | R1: a crash line ends it, exit 4; R3 (version 29): a compiler that gains CPU time with no progress ends it, exit 3; R5 (version 39): a frozen compiler ends it, exit 3 (2 for `run`) |
| settle | the compile's end | every thread of the compiler's process waiting, then nothing it sent unread on any channel (`CompileDone.SettleNow`; looked at again every 5 ms, `IDLE_CHECK_MS`), and the reply to the `threads` request read, when the request was sent (version 27). When Windows gives no answer about the threads, 150 ms with no further publish (`SETTLE_MS`), as before version 25; and so from the start, with Windows not asked, when the compiler is not the process tblaunch started (version 56; 6.6) | 10 s (`SETTLE_LIMIT_MS`) | fixed | the compile settles as it is, with a note (`the compile settled by its limit ...`); the rows are the latest of each file | R1, as compile |
| licence | the compile ended with no errors and a build is asked for | root push 250 | 10 s | file | exit 5, no build asked for | R5 (version 39): a frozen compiler ends it, exit 5 (not for `--tests`) |
| build | `doBuild` sent | the whole build: the doBuild reply or push 236 or, for a run, the Executing line; **and the waits below, which count against the same clock** | 10 s | `--build-timeout`, `TB_BUILD_TIMEOUT`, file | exit 5 | R1: a crash line ends the build's wait; the log decides (exit 5; 4 for `run`); R7 (version 38): an LLVM build with no progress event for 10 s (2 s in version 38) ends, exit 5; R5 (version 39): a frozen compiler ends the build's first wait, exit 5 (3 for a `run` with a success line and no Executing line) |
| (inside build's limit) | a successful doBuild reply | push 236 | up to 3 s (`PUSH_WAIT_MS`), less what the limit has left | fixed | the build ends; the log decides | none |
| (inside build's limit) | push 236 with no reply, for `build` | more console lines | 250 ms (`PUSH_SETTLE_MS`), less what the limit has left | fixed | the build ends | none |
| (inside build's limit) | the build's success line, for `run` | the Executing line | up to 5 s after the build's own waits (`EXEC_START_MS`), less what the limit has left | fixed | exit 3 | R6: 2 s from the success line (`LV_EXEC_START_MS`), less what the limit has left, exit 3; R5: a frozen compiler ends it, exit 3 |
| compilerRun | the Executing line | the sentinel, or the quiet period, or the cap | 10 s | `--compiler-run-timeout` (`--run-timeout`), `TB_COMPILER_RUN_TIMEOUT`, file | `timedOut`, the capture is kept | R2: a stop event ends it; R1: a crash line ends it, exit 4; R5 (version 39): a frozen compiler ends it as the limit does (`timedOut` true) |
| compilerRunQuiet | the Executing line or the last output | no further output | 8 s | `--compiler-run-quiet`, `TB_COMPILER_RUN_QUIET`, file | the capture is taken as ended | R2: reached only by a procedure that neither returns nor stops |
| exeRun | the exe starts | it exits | 10 s | `--exe-run-timeout` (`--run-timeout`), `TB_EXE_RUN_TIMEOUT`, file | the job is terminated, exit 6 | R8 (version 39): an exe that has written 20,000 lines is ended as at the limit, exit 6 |

The limits stay as they are with the rules on: a rule only ends a stage sooner.

### 5.1 Liveness rules (version 6)

`--liveness on` (the default; section 2.6) turns on the rules below, which end a stage on an event, or on what the
compiler's process is doing, instead of waiting for its limit (`plan/PLAN-liveness.md`: R1, R2 and R6 from version 6,
R3 from version 29, R7 from version 38, R5 and R8 from version 39). `--liveness off` turns them all off, and every wait is version 5's. A rule
that ends a stage sets the run's `liveness` field (3.2; R8 sets `exe.liveness`, 3.4) and adds `(liveness rule Rn)` to the message; no rule has an
exit code of its own: each gives the code the stage gives (the prefixes of the messages are unchanged).
Source: `Session.twin`, `LvOutput`, `LvTimerProc`, `DebuggerItem`, `RunWait`, `CompileWait`; `CompileDone.twin`,
`SpinGainedMs` (R3); `BuildWait` (R7).

| Rule | Signal | Then | Message |
|---|---|---|---|
| R1 | an `output` event on the debugger channel with `"color":16580608` whose text starts `<digits> <hh:mm:ss.mmm> NATIVE EXCEPTION:` (the compiler's crash line; a program printing the words has the default colour), read **after the reply to AllProjectsLoaded**: every load prints a harmless `ACCESS_VIOLATION` line in that colour, which the debugger channel, connected after the load, does not see, and the gate keeps it so | the stage ends when 250 ms (`LV_DRAIN_MS`, checked every 50 ms) pass with no further `output` event. Setup or compile: exit 4. Build: the build's wait ends as the 2 s crash grace ends it, and the log decides (exit 5, the crash line the message); `run`: exit 4 | compile: `the compiler crashed: <line> (liveness rule R1)`, in place of version 5's ` (the root connection closed (code 1006))` suffix; build: `<the crash line> (liveness rule R1)` |
| R2 | after the Executing line of a `run`, a `stopped_execution` (the procedure returned or ran `End`; after the `evaluate` response to the doBuild request), `stopped_at_error` (an unhandled error or a failed `Debug.Assert`; its `text`, e.g. "Invalid procedure call or argument") or `stopped_at_breakpoint` (`Stop`) event **whose body has a `threadId`** (the debugger's thread, `{"reason":"started","threadId":102}` for `stopped_execution`). Before the Executing line these events say nothing (the debugger's attach sends a pair). A project that has a class gets a bodiless `started_execution`/`stopped_execution` pair right after the Executing line, before the procedure runs (BETA 1010, win32 and win64, IDE run and `--exe`'s): it has no body, so it is not the end (from version 7; version 6 ended the wait there) | the wait ends at once (the event follows the procedure's last output on the same socket, so every line is read). A sentinel seen first wins, and no rule is recorded | exit 5 (a wrapped run with no sentinel): `the procedure ended before it returned (<event>[: <text>]; liveness rule R2); what it printed is printed all the same`. Unwrapped: exit 0 or 3 as before, no message |
| R6 | the build's `[LINKER] SUCCESS created output file` line in a `run` | the Executing line must follow within 2 s of that line (healthy: at most 4 ms), else the run ends | exit 3: `no [RunAfterBuild] procedure ran: the console has no "[BUILD] Executing" line 2 s after the build's success line (liveness rule R6)` |
| R3 (version 29) | in the compile stage, the CPU time the compiler's process has used (kernel and user, `GetProcessTimes`), looked at every 100 ms (`CPU_CHECK_MS`): what it has gained since the latest progress event, which is StartCompiler's reply, a `compilationStarted` (one read after the compile was done is not counted) or a `publishDiagnostics`. The allowance is 1.0 s plus 1.5 s for each MB of the project as tblaunch sends it (a folder's container, or the project file) until a source file has published since the latest `compilationStarted`, and 0.5 s after that (`SPIN_BASE_MS`, `SPIN_PER_MB_MS`, `SPIN_AFTER_PUBLISH_MS`). A healthy compile gains at most 46 ms for a docs-sized project and 2.05 s for 4.87 MB of source (allowance 8.3 s); a spinning one gains a second every second, on a busy machine too. No verdict when Windows gives no CPU time, none once the compile is done, and none when the compiler is not the process tblaunch started (version 56; 6.6) | the compile stage ends when the gain reaches the allowance with the compile not done: exit 3 (2 for `run` and `run --tests`, as at the limit; 4 if a crash line was seen) | `no finished compile within N ms (...); the compiler used C ms of CPU without publishing (liveness rule R3)`: the limit's message, N the limit that was not waited for, C the gain |
| R7 (version 38) | in the build stage, the `setBuildProgress` events on the debugger channel, which only an LLVM build sends (about every 110 ms, from the start of its LLVM part until one with `percent10` -10 ends that part; the linker's part sends none). The build's first wait (for the doBuild reply, push 236 or, for a `run`, the Executing line) runs in slices of 100 ms (`LV_SLICE_MS`); after each, the time since the latest such event is looked at, once one has come and before the -10 one. A slice that returned 500 ms or more late (`LV_LAG_MS`: tblaunch itself was not running) is not judged. On BETA 1055 the first event came at most 164 ms after doBuild and the largest gap was 428 ms, in 160 builds of small projects, 80 of them beside Warden's system load; a 120-sample VBCCR18 batch built alone has gaps of up to 3.5 s on its first build (version 39). The build limit also runs from doBuild, so under the default limits (10 s) it ends a stalled LLVM build first; R7 ends one sooner only under a longer build limit | the build's wait ends when 10 s (`LV_LLVM_GAP_MS`; 2 s in version 38) pass with no event: exit 5, and nothing more is waited for (in a `run` too: no procedure is waited for); the compiler is ended with its job, with no Shutdown request and no wait for it to exit | `the build started and reported nothing for S s after its last LLVM progress event (liveness rule R7)`, S the gap; `liveness` has `baseline` `"build progress event"` |
| R5 (version 39) | from StartCompiler's reply to the end of the session, a `threads` request on the debugger channel every 250 ms (`LV_HB_MS`; seq from 1000), sent and judged only in the compile and build stages (not during the settle's own judging, not while `--tests` cases run, not between stages). A sign of life is any frame on the debugger channel, or 20 ms (`LV_FROZEN_CPU_MS`) of CPU time gained by the compiler's process since the last baseline (taken again at the first tick after each frame). A tick 500 ms or more late (`LV_LAG_MS`) gives no verdict and starts the clock again; a CPU time Windows does not give gives none either, and no verdict is given at all when the compiler is not the process tblaunch started (version 56; 6.6). Judged only in the waits that have a limit of their own: the compile (not the settle), the licence (not for `--tests`), the build's first wait, the wait for the Executing line and the run. A flood starves the channel but uses CPU time; a spinning or idle compiler answers (every reply in under 1 ms in about 200 requests, plan R5) | 1 s (`LV_FROZEN_MS`) with no sign of life ends the wait as its limit would: compile exit 3 (2 for `run`); licence exit 5; build exit 5; Executing line exit 3; run `timedOut`, exit 5 for a wrapped run as at the limit. The compiler is ended with its job, with no Shutdown request | the stage's message with `; the compiler sent nothing on the debugger channel for S s, no answer to a heartbeat request included, and gained less than 20 ms of CPU time (liveness rule R5)`: compile `no finished compile within N ms (...)` and that; licence `cannot build: the compiler stopped answering before it answered the licence key's validation, so no build was asked for`; build `the compiler stopped answering during the build`; Executing line `no [RunAfterBuild] procedure ran: the compiler stopped answering before the console had a "[BUILD] Executing" line`; run `the procedure did not return: the compiler stopped answering while it ran` and `; what it printed is printed all the same`. `liveness` has `baseline` `"debugger frame"`, `ms` the silence |
| R8 (version 39) | `run --exe`: at each of the exe's 150 ms wait steps, what the exe has added to its output file since the last step (at most 4 MB of it, `LV_READ_STEP`), read with a handle opened for reading with every kind of sharing and closed in the same step; the sink tblaunch packs (`TbRun`) opens the file `Shared` from this version, so neither open refuses the other. Healthy docs batches print at most about 650 lines; an exe that prints without end about 7,000 lines a second | 20,000 lines (`LV_EXE_LINES`): the exe's job is terminated as at the limit: exit 6, `exitCode` null, no fault read | `the exe wrote L lines in S s, and was ended (liveness rule R8).`; the text output's first exe line is `--- exe: wrote L lines, ended (liveness rule R8)`; `exe.liveness` is `{"rule":"R8","ms","baseline":"exe start","lines"}` (3.4), not the run's `liveness` |

The fixed crash grace (2 s) stays as a backstop beside R1, the compile limit beside R3, the build limit beside R7, every limit beside R5, and the exe run limit beside R8. A `NATIVE EXCEPTION` line that the test hook
`TBLAUNCH_TEST_END_COMPILER=native-exception` writes has no colour and is version 5's case.

Fixed internal waits, not options: the crash grace after a `NATIVE EXCEPTION` line (2 s,
`CRASH_GRACE_MS`; R1's drain of 250 ms ends a coloured crash line's stage first), the wait for the compiler to exit after Shutdown (5 s, `EXIT_WAIT_MS`), the
wait for the job to be empty (5 s, `Proc.JOB_EMPTY_TIMEOUT_MS`), the cache server's appearance
(3 s) and its start lock (60 s), the run's poll slice (100 ms), the exe's wait step (150 ms) and
fault-record retries (6 times 250 ms); from version 7, after a connection closes, the wait for the compiler's exit (1 s)
and for its standard error to be read (200 ms), and at the end the wait for the standard error thread to read to the end
of its pipe once the job is empty (1 s, then its read is cancelled).

### 5.2 The phases in `--json` (version 7)

`phases` (3.2) gives, for each phase reached, when it began and when it ended, in milliseconds from the start of the
command (the base of `marks`). Source: `Session.twin`, `PhaseBegin`, `PhaseEnd`, `PhaseMark`; `ExeRun.StartTicks`.

| Phase | `from` | `to` | Reached |
|---|---|---|---|
| `handshake` | the `launch` mark (just before the version gate and `CreateProcessW`) | the `handshake` mark (the 42 bytes), or the failed start | when a process was created |
| `load` | the `handshake` mark | the `AllProjectsLoaded reply` mark | after a handshake |
| `setup` | the `AllProjectsLoaded reply` mark | the `StartCompiler reply` mark | after the load |
| `compile` | the `StartCompiler reply` mark | the end of the settle: the rows are final | after the setup |
| `licence` | the start of the wait for root push 250 | the `licence result` mark | only when tblaunch waited for it (not with a short key, `--community`, or a result already in) |
| `build` | `doBuild sent` | `build done`; for `run`, the Executing line when it came | when `doBuild` was sent |
| `compilerRun` | the Executing line | the `run done` mark: the end of the run's wait (the sentinel, a stop event, the quiet period, the limit, the cap) | `run`, when the Executing line came. With `--tests`: the first `evaluate` request sent, to the last answer (the `tests done` mark); absent with no unit case to run |
| `compilerRunQuiet` | the later of the Executing line and the last output | `run done` (equal to `compilerRun.to`): the quiet stretch the wait ended in | as `compilerRun`, when its wait reached `run done` (not when a failure, such as a crash, ended it) |
| `exeRun` | the exe resumed | its wait ended (its exit, or the job ended at the limit) | `run --exe`, when the exe ran |

A phase the command stopped in (a failure, a limit, a crash) ends where tblaunch stopped waiting, so `to` is never
null; the exit code and `message` say why it ended. `handshake.to` equals `load.from`, `load.to` equals `setup.from`,
`setup.to` equals `compile.from`, and for a run `build.to` equals `compilerRun.from`.

## 6. How things are done

### 6.1 Starting the compiler (`Proc.twin`)

1. The stub is chosen from the project's `Settings` and `--arch`: win32 is
   `twinBASIC_win32` + `_noDEP` unless `project.depAware` is true + `_LAA` when
   `project.largeAddressAware` is true; win64 is `twinBASIC_win64` + `_noDEP` unless
   `project.depAware` is true. A key that is absent or not exactly `true` is false. A wrong stub
   makes LoadProject answer -4, -5 or -6.
2. The version gate reads the DLL (section 1).
3. A job object with `KILL_ON_JOB_CLOSE` and a completion port is created. The compiler, its
   native debugger and anything it starts end when this process ends, however it ends.
4. A named pipe (unique name, first instance, no remote clients) is made. Its write end is the
   stub's standard output; the NUL device is its standard input. **Its standard error** (version 7; NUL before) is an
   anonymous pipe of 64 KB (`ChildErr.twin`), read by a thread of tblaunch's own from before the process runs its
   first instruction until the pipe's end (every process that holds its write end has ended), whatever the main
   thread waits for, so a full pipe never stalls the child (checked: 5.9 MB written by a wrapper before the stub
   starts, against the 64 KB pipe, and the compile is exit 0 in 1.2 s). The thread keeps a ring of the last 4096 bytes
   and, with `--child-stderr <file>`, writes every byte to the file as it reads it: one 64 KB buffer and the ring,
   whatever the volume. The file (relative to tblaunch's current folder) is created anew before the process starts;
   one that cannot be: exit 2, no process started, `--child-stderr: <full path> could not be created (error N)`.
5. `"<install>\bin\<stub>.exe" --compiler=0` (or the `--stub` command line, 6.6) is started with `<install>\bin` as
   its current folder and the flags `CREATE_SUSPENDED`, `NORMAL_PRIORITY_CLASS`, `CREATE_NEW_CONSOLE` (version 12;
   `CREATE_NO_WINDOW` before, and still for every other process tblaunch starts but the compilers of `tblaunch ide`
   (from version 13, 2.8)), with `STARTF_USESHOWWINDOW` and
   `SW_HIDE`, assigned to the job, then (after the standard error thread is started) resumed. The stub thus has a console
   of its own whose window is hidden, as the IDE starts it; with no console, a program run in the compiler that reads
   its console (`GetConsoleWindow`, the console's resize events) saw none.
   **The stub is on the desktop tblaunch itself was started on, with tblaunch's error mode**: no desktop is named for
   it (`STARTUPINFO.lpDesktop` is null) and tblaunch does not change its error mode. A box that the compiler, a
   `--stub` program (6.6) or a procedure run inside the compiler opens is shown there; tblaunch neither reads nor
   closes it, and `dialogs` (3.2) stays `[]`. A caller that must show nothing starts tblaunch itself on a private
   desktop. Only the exe of `run --exe` gets a desktop of its own (6.3).
6. The handshake: the first 42 bytes of the pipe (read overlapped, waiting on the read and the
   stub's process handle together): a little-endian DWORD, the root channel's port, then a
   38-character braced GUID, the key every channel's URL carries. The key lets whoever holds it
   command the compiler: **it is never printed**, nor written to the trace or the JSON. What the
   stub writes after the 42 bytes (its banner) is left in the pipe.
7. The channels are `ws://127.0.0.1:<port>/<key>/root`, then `fs`, `language`, `debugger` on the
   ports Initialize returns. The message sequence is the IDE page's (`PROTOCOL-verified.md`,
   `PROTOCOL-client.md`). PreInitialize's body is `<trace>,1,10000,1,<licence key>`: `<trace>` is 1 from version 17
   (TRACE-MODE, which makes the compiler write a dump of its threads after a `NATIVE EXCEPTION` line: CR LF lines in
   the one output text, the crashing thread's marked `>>>`, as `thread NNNN: <stage>, <file>; module <m>; line <n>`),
   and 0 with `--no-compiler-trace` and in versions up to 16.
   **A connect that is refused is tried again** (version 56), for each of the four channels: Winsock error 10061,
   nothing listening on the port yet, which Windows itself reports about 2 s after the connect began. The next try
   starts 100 ms later (`CONNECT_RETRY_GAP_MS`), as long as the program that was started still runs and less than
   10 s (`CONNECT_RETRY_MS`) have passed since the channel's first connect began; the stage's limit (section 5) runs
   on all the while and ends the run as before; from 56.1 its message then names each channel still being tried:
   `no answer from the compiler within <s> s (waiting for <what>); <channel>: the connect to port <p> was refused <n>
   time(s) (Winsock error 10061) and was still being tried`, once for each such channel. A channel that connects at a
   later try adds the note `<channel>: connected at try <n>, <ms> ms after the first began (port <p>; the others were
   refused, Winsock error 10061)`. One that never does: exit 2, `<channel>: connect failed (could not connect to the
   server (Winsock error 10061)) after <n> tries in <ms> ms (port <p>)`. The port is in both from 56.1.
   Any other failure of a connect, and a refusal once the program started has ended, is exit 2 at once with
   the message of versions up to 55, `<channel>: connect failed (<why>)`. A compiler on this machine listens before
   it names a port, so this is for a compiler behind `--stub` whose host opens the port late (WSL's forwarding of
   127.0.0.1); it is not tied to `--stub`.
8. At the end, Shutdown (request 9) is sent and the job is closed.

### 6.2 The licence key

- Read from the registry, read-only, never written: `HKCU\Software\VB and VBA Program Settings\twinBASIC_IDE\IDESettings`, value `LicenceKey`. Sent to the compiler in PreInitialize. Never printed, traced or put in the JSON; the JSON holds only `licenceResult`.
- `--community`: the compiler is sent an empty key, whatever the registry holds. The registry is not changed.
- A key shorter than 84 characters (or none) is Community without asking the compiler, as the IDE page decides: no push 250 comes, `licenceResult` is 0, `licenceLocal` is true, and a note says so.
- The compiler decides the edition from 1010. A key that does not validate gives `licenceResult` 0, and a build then fails with the log line `[BUILD] licence restriction - unable to compile autonomously with this licence.` (exit 5).
- LLVM (`--llvm`, or `--compiler-options` with `+llvm` as a word) needs Professional or Ultimate (section 2.2); `run` applies the same rule to a project that asks for LLVM itself (section 2.3).

### 6.3 The broker (desktops for `--exe`)

`run --exe` leases its private desktop from the broker (`BrokerClient.twin`; protocol: docs repo
`WIP.Broker.md`), one connection per process. The pipe is `\\.\pipe\tbbroker-<user name>`, or
`TBLAUNCH_BROKER_PIPE`. When nothing answers, this exe is run as `broker start` (with
`TBLAUNCH_BROKER_OPTIONS` appended) and the pipe tried again. `TB_BROKER=off` makes `run` use a
desktop of its own, made for that run. A failed lease is a note (`no broker desktop (<why>); the
exe ran on a desktop of its own`), plus a line on standard error unless it was `TB_BROKER=off`.
No other verb needs a desktop.

### 6.4 The LLVM cache lease

When LLVM may be used (`--llvm`, a `--compiler-options` string that has `+llvm` as a word, or a source has an attribute line with `CompilerOptions` and
`llvm`, or the project's settings name `llvm`), `build` and `run` make sure the machine's cache
server is registered before `doBuild` (`CacheServer.Ensure`), and `run --tests` (version 12) before its first case: a registered server is used; else
one is started outside this process's job with `--keepalive=0` so that another tblaunch's build
does not lose it when this process ends. Through `CreateProcessW` it has no console window; through
WMI (the route from inside a job that allows no breakaway, as under the test tools) it is made on
the interactive desktop, minimized and not activated (`SW_SHOWMINNOACTIVE`). The contract is `tools/llvm-cache/README.md`; this
program follows it and changes with it. `--no-cache-server` turns it off (the compiler then starts
a server inside its job); `--cache-threads` is the server's `--threads`. The JSON field is 3.5.

### 6.5 The compiler's settings (root push 243)

The compiler asks for the project's settings once, as the IDE page's "massage settings" hook (root push 243:
`[i32 flags][settings JSON]`), and uses what it is answered (request 24). For `compile`, and for `build` or `run`
with `--register` and none of `--out`, `--compiler-options`, `--llvm` and `--project-id`, the answer is empty and the
project keeps its own. Otherwise the settings come back with: `project.buildPath` (`--out`),
`project.dllRegisterAfterBuild` false (every `build` and `run` without `--register`, version 21; up to version 20 only
with `--no-register`), `compiler.debugOptions` and `compiler.buildOptions` both set to the options string
(`--compiler-options`, or `+llvm` for `--llvm`) and `project.id` (`--project-id`); a key the settings lack goes
at the end. The project file is never written. **The options reach the compile of a `[RunAfterBuild]` run**, not
only the build: checked on BETA 1010 with `phase3/np1-probe`, whose procedure prints how many times
`Debug.Assert`'s condition was evaluated, 1 with the default compiler and 0 with LLVM (`+llvm` in
`debugOptions`), through this answer alone, with no override passed to `loadProjectFromMemory` (request 2);
tbrun gives the same counts on the same tree.

### 6.6 `--stub <command line>` (version 7)

Starts the caller's command line in place of `"<install>\bin\<stub>.exe" --compiler=0` (`Proc.Launch`), so that a
debugger, a DLL host of the caller's own, or `wsl.exe ... lhost.py` (a compiler hosted under peload in WSL 2, which
forwards 127.0.0.1) can run the compiler. Taken by `compile`, `build` and `run`. Nothing else changes: the stub is
still chosen (6.1, step 1) and the version gate still reads the DLL of `--ide`'s install for it (section 1); the job,
the suspended start, the current folder `<install>\bin`, the handshake pipe as standard output, NUL as standard
input, the standard error pipe (6.1, step 4) and the 42-byte handshake read are as without it.

- **The value is one argument** to tblaunch (quoted for whatever shell starts tblaunch), and it is the whole command
  line. tblaunch replaces every `{stub}` in it with the full path of the stub it would have started, in double
  quotes when the path holds a space or a tab, and **appends nothing**: `--compiler=0` is the caller's to write, so
  `--stub "{stub} --compiler=0"` starts what tblaunch starts without `--stub` (checked: the same exit, text and
  `--json` apart from times, pids, ports and `stubCommand`, for `compile`, `build` and `run`).
- **The line is not parsed by tblaunch.** It goes to `CreateProcessW` as `lpCommandLine` with no application name:
  Windows takes the program from the first token (in double quotes, or up to the first space or tab), adds `.exe`
  when it has no extension, and looks for it in tblaunch's own folder, tblaunch's current folder, the system folders,
  then `PATH`. The program splits the rest itself (a C program by the Microsoft C rules, `cmd.exe` by its own).
- **The program's standard output must begin with the 42 handshake bytes**, written by the stub it starts or by
  itself. A wrapper must keep its own output off standard output (or write after the handshake: what follows the 42
  bytes is left in the pipe); its standard error is free (read as the compiler's, 6.1 step 4). The stub it starts
  inherits the three handles when it is started with inheritance, as `cmd /c` does.
- **Everything it starts is in tblaunch's job**, and ends when tblaunch ends, however it ends (checked: `cmd /c {stub}
  --compiler=0` with a run whose procedure never returns; tblaunch killed by its pid; `cmd.exe`, the stub and its
  native debugger ended).
- `compilerPid` and `compiler.pid` are the pid of the program started; when it is a wrapper, PreInitialize returns the
  compiler's own and a note says so (`PreInitialize returned pid <n>, not the <m> that was started`).
  `compiler.exitCode` is the wrapper's (for `cmd /c`, the stub's).
- **A compiler that is not the process started is not judged by that process** (version 56). When PreInitialize
  returns another pid than that of the program started, then for the rest of the run: the settle (section 5) is the
  quiet time, 150 ms with no further publish and nothing unread, and its note is `the compile settled by its quiet
  time: the compiler is not the process that was started`; R3 and R5 (5.1) give no verdict, so a compiler that spins
  or freezes is ended by the stage's limit. R1, R2, R6, R7 and R8 are as without `--stub`. The returned pid is not
  looked up: it may be another system's (a compiler under WSL). Up to version 55 the three looked at the program
  started: a wrapper that only waits is idle and gains no CPU time, so the settle could end before a late publish,
  R3 never fired, and R5 could end a busy compiler that sent no debugger frame for 1 s.
- `stubCommand` in `--json` (3.2) is the line started, `{stub}` expanded.
- Errors, each exit 2 before anything is loaded: a value of only spaces or tabs, `tblaunch: --stub needs a command line,
  not only spaces` (nothing started; an empty value is refused as every empty value is); `CreateProcessW` fails,
  `--stub: CreateProcessW for the command line <line> failed (error <n>)` (2 for a program not found); the program
  ends before 42 bytes, `the compiler ended with exit code <n> before its handshake`; none within the handshake limit,
  `no handshake from the compiler within 20 s`.

Examples: `--stub "cmd /c {stub} --compiler=0"`;
`--stub "wsl.exe -d Ubuntu-24.04 -u root -e python3 /path/accept/lhost.py ..."` (no `{stub}`: the host has its own).

## 7. Agreed, not yet implemented

Nothing in this section is in `out/launcher/tblaunch.exe`. Each item is marked **not built**.
**Each item raises the contract version when it is built** and gets an entry under Versions;
the item then moves into sections 1 to 6. (7.0 to 7.2 were built as version 2 and moved, 7.3 as
version 7; the numbers 7.4 and 7.5 are kept, since other notes refer to them.)

### 7.4 Rule for notes

Each item above becomes a statement of section 2 or 3 in the same change that builds it, and
leaves this section.

### 7.5 Native parity with tbbuild and tbrun (not built)

Plan: `plan/PLAN-native-parity.md` (steps 0 to 6, the regression set at its end); the owner's
decisions at its top apply: no `--settle-quiet` (a compile that never publishes stays exit 3), no
`--shape` (tblaunch's JSON is the contract and the docs tools build their own result objects from
it). `crashFiles` was planned here and exists since version 17 (section 3.2). Nothing else is listed as planned.

Not planned, structurally IDE-only: `--keep`, `--show`, `--hide`, `--port`, `dialogs` from a page.

## 8. Open

What the sources did not establish, or where this file and the docs repo's `test/harness.md` differ.
Each is to be settled by reading or by the owner; none is chosen here.

- The exact text of a diagnostic row in `rows` (the problems panel's format, "as tbbuild prints
  them" per the code's header); the type of the `compilationStarts` entries (they are appended
  as received).
- `--cache-threads`: its lower bound (`CacheServer.ParseThreads` was not read; `MAX_THREADS` is 64).
- `errtest` and `versiontest`: described only from their usage lines.
- The `load` clock starts when the root socket connects, which follows the handshake at once; the
  docs repo's page says "the handshake". The two are the same event for a caller.
- `compiler.get`'s `addins[].file` stays `""` (version 67), since the compiler names its add-ins without their files.
  (Its `addinsRoot` with more than one `--addins` folder, open from version 67, is answered by version 69's
  `addinsRoots`.)

## 9. Editing rule

This file is edited by the tblaunch session only. Anyone else proposes a change by message to that
session; the owner settles a disagreement. A change to a verb, an option, an exit code, a JSON field
or a phase value is made here in the same commit as the code, and gets an entry under Versions.

**Every install bumps tblaunch's version when the sources changed, and adds a section to `CHANGELOG.md`** (the
owner, 2026-10-18). The version is `<contract>.<n>` (section 2): a new contract version starts at `.0`, another
install within a contract adds 1 to `n`. Set it by hand in three places in one commit: `TBLAUNCH_VERSION` in
`Harness.twin`, `versionMajor` and `versionMinor` in `Settings` (`versionBuild` and `versionRevision` 0,
`versionAutoIncrement` `None`), and a new top section of `CHANGELOG.md`, `## <version> (contract <N>), <date>`, written
for users (what was added, changed, fixed, or made faster; internal work in one line). `build.mjs` enforces it: an
install (`node build.mjs launcher` with no `--out`) is refused unless `src/launcher/` has no uncommitted changes, the
three places agree with each other and with `CONTRACT_VERSION`, and the version differs from the last install's
(`out/launcher/installed.json`) when the sources differ from that install's. `node build.mjs --check-install` says
what it would decide and writes nothing.

## Versions

More than one version of the contract can be in use at once: an older tblaunch build, or a tool
written against it, beside the newest. So this file documents every version still in use:

- sections 1 to 6 describe the **newest** version (until a version is built, the one below);
- each entry here says what its version changed from the one before, who asked for it and why, so
  that a caller written against an older tblaunch can tell what that version lacks;
- an entry is removed only when no tool uses that version any more, and the removal is noted here.

The version is the contract version that tblaunch reports (`--version`, `contractVersion`, section 2).
A build that reports none is version 1. The newest is 89.

### Version 89 (2027-01-01)

Under `--automation` the clipboard and the links stay in the IDE (plan/PLAN-outside.md). Asked for by the owner on 2027-01-01, who took the plan's five decisions as recommended; its network is a later version's. Changes from version 88:

- **Changed** (section 2.8, the automation channel, "The clipboard and the links"): `clipboard` is `private` unless `configure` asks for `system`, where the IDE always used the system's.
- **Added** (the same): `clipboard.private`, `clipboard.get`, `clipboard.set` and `ide.setClipboard`; `shell.intercept`, `shell.requested`, `ide.setShell` and `test.openLink`. `configure`'s `applied` has `clipboard` and `shell` when they are given.
- **Changed**: under `shell: "run"` a link of the page's is opened, where under `--automation` none was.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 89.0**, and
  `contractVersion` is 89.

### Version 88 (2027-01-01)

What a dialog, a menu and a tool window hold is told as SPEC.md of tbIDEAutomation 0.59.2 has it, where version 87 had 0.58.0 (plan/PLAN-mends.md). Asked for by the owner on 2027-01-01, who took the plan's five decisions as recommended. Changes from version 87:

- **Changed** (section 2.8, the automation channel, "The dialog domain"): a button that the IDE has greyed is not `enabled`, and `dialog.answer` with it is `disabled`, where it was `{}`.
- **Added** ("The elements"): an element that says what it is by an attribute, with its role and states (`pressed` is new); `properties.tooltip`; the lists and rows of the Object Browser. Some ids made by counting are others than before.
- **Changed** ("The elements"): a tick under Enabled Libraries is a `checkBox`, where it was a `panel`.
- **Added** ("The menus"): `checked` of an add-in's entry.
- **Changed** by the library: `test.holdResponse` holds on the channel `language`, and `compiler.response` has its request's `id` and `ms` there; `element.click` and `element.hover` scroll once to a target that is partly hidden, whatever covers it.
- `hello` gives protocol 1.16.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 88.0**, and
  `contractVersion` is 88.

### Version 87 (2027-01-01)

A client asks the compiler about the project's code as the editor does (plan/PLAN-language.md). Asked for by the owner on 2027-01-01, who took the plan's four decisions as recommended. Changes from version 86:

- **Added** (section 2.8, the automation channel, "The language service"): `language.hover`, `language.definition`, `language.completion`, `language.signatureHelp` and `language.pending`.
- `hello` gives the same protocol, 1.15.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 87.0**, and
  `contractVersion` is 87.

### Version 86 (2027-01-01)

A client reads and changes the layout of the IDE's panels and of the add-ins' tool windows (plan/PLAN-layout.md), on tbIDEAutomation 0.58.0, where version 85 had 0.56.0. Asked for by the owner on 2027-01-01, who took the plan's five decisions as
recommended. Changes from version 85:

- **Added** (section 2.8, the automation channel, "The layout"): `layout.get`, `layout.show`, `layout.hide`, `layout.float`, `layout.dock`, `layout.set`, `layout.reset`, `toolWindow.list`, `toolWindow.show`, `toolWindow.hide`, and the event `layout.changed`.
- **Added** (section 2.8, "The dialog domain"): `dialog.setField`, and `fields` of a box with one text to fill.
- `hello` gives protocol 1.15, whose addition, configure's `networkAllow`, is for the network, which tblaunch does not serve yet.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 86.0**, and
  `contractVersion` is 86.

### Version 85 (2027-01-01)

A client reads what the IDE's editor draws, and runs the editor's own commands (plan/PLAN-editor.md, "Contract 85"), on tbIDEAutomation 0.56.0, where version 84 had 0.55.0. Asked for by the owner on 2027-01-01. Changes from version 84:

- **Added** (section 2.8, the automation channel, "The editor"): `editor.widgets`, `editor.decorations` and `editor.command`.
- **Added** (section 2.8, "The elements"): the hover with its links, the add-ins' widgets and the CodeLens entries, in the element of the editor.
- `hello` gives protocol 1.14.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 85.0**, and
  `contractVersion` is 85.

### Version 84 (2027-01-01)

A client opens, reads and edits the project's files in the IDE's editor (plan/PLAN-editor.md), on tbIDEAutomation 0.55.0, where version 83 had 0.53.0. Asked for by the owner on 2027-01-01, who took the plan's seven decisions as
recommended. Changes from version 83:

- **Added** (section 2.8, the automation channel, "The editor"): `editor.get`, `editor.text`, `editor.tabs`, `editor.open`, `editor.setCursor`, `editor.setSelection`, `editor.replace`, `editor.setText`, `editor.undoTo`, `editor.closeTab`,
  `editor.selectTab`, `editor.revealLine`, `editor.positionRect`, `editor.find`, and the events `editor.changed`, `editor.editAcknowledged`, `editor.revealed` and `editor.tabsChanged`.
- **Added** (section 2.8, "The elements"): the box that a row of a tree is edited in, and the state `readOnly` of the code editor.
- **Changed** (section 2.8, "The debugger"): `wait.idle`'s `editor` holds again after fast typing in a long file, where versions 79 to 83 could wait for ever.
- `hello` gives protocol 1.13, whose additions from 1.12 on are for requests that tblaunch does not serve yet.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 84.0**, and
  `contractVersion` is 84.

### Version 83 (2026-12-31)

A client reads and works the IDE's menus, and knows its commands by their names (plan/PLAN-menus.md), on tbIDEAutomation 0.53.0, where version 82 had 0.52.0. Asked for by the owner on 2026-12-31, who took the plan's three decisions as
recommended. Changes from version 82:

- **Added** (section 2.8, the automation channel, "The menus"): `menu.bar`, `menu.items`, `menu.open`, `menu.invoke`, `menu.close` and `menu.changed`.
- **Added** (section 2.8, "The elements"): Quick Find's controls in the code editor, and `properties.command` of a menu's item.
- **Changed** (section 2.8, "The commands"): `caption` is the command's name in the IDE's menus, where it was the id.
- **Changed** (section 2.8, "The elements"): a menu's item that is off has `enabled` false, where versions 80 to 82 gave true.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 83.0**, and
  `contractVersion` is 83.

### Version 82 (2026-12-31)

Two mends where version 81 did not do as SPEC.md says, told by the library's session, and tbIDEAutomation 0.52.0, where version 81 had 0.51.0. Asked for by the owner on 2026-12-31. Changes from version 81:

- **Changed** (section 2.8, "The dialog domain"): the `handle` of one of the page's boxes, in `dialog.list`, `dialog.wait`, `dialog.opened` and `dialog.closed`, is its element's. Before, `element.*` took it for another element.
- **Changed** (section 2.8, "The elements"): a tick that the page draws itself is a `checkBox` with `checked`, where it was a `panel`.
- `hello` gives protocol 1.11, whose addition is for a domain that tblaunch does not serve yet.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 82.0**, and
  `contractVersion` is 82.

### Version 81 (2026-12-31)

A client operates the IDE with the mouse and the keyboard, as a person does (plan/PLAN-elements.md), on tbIDEAutomation 0.51.0, where version 80 had 0.50.0.
Asked for by the owner on 2026-12-31, with version 80's. Changes from version 80:

- **Added** (section 2.8, the automation channel, "The input"): `input.pointer`, `input.drag`, `input.key`, `input.text`, `input.lastPress`, `element.click`,
  `element.hover` and `element.scrollIntoView`; and an element's state `dropTarget` in a drag of a tab, a file or a panel.
- **Changed** (section 2.8, "The dialog domain"): `dialog.answer {button}` of one of the page's boxes presses the button with the pointer, and is answered once it has. It fails with `notVisible` for
  a button that is not drawn.
- `hello` gives protocol 1.10, whose additions are for domains that tblaunch does not serve yet, but for one: SPEC.md now has the id `addin//<id>`, which version 80 gave already.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 81.0**, and
  `contractVersion` is 81.

### Version 80 (2026-12-31)

A client reads the IDE's controls: what they are, where they are and what they show (plan/PLAN-elements.md), on tbIDEAutomation 0.50.0, where version 79
had 0.47.0. Asked for by the owner on 2026-12-31, who took the plan's five decisions as recommended. Changes from version 79:

- **Added** (section 2.8, the automation channel, "The elements"): `element.find`, `element.describe`, `element.tree`, `element.items`, `element.bounds`,
  `element.hitTest`, `element.wait` and `element.destroyed`.
- `hello` gives protocol 1.9. From it, a box that the IDE shows before `ready`, as the command line's project loads, can be answered then: `dialog.wait`, `dialog.queueAnswer` and, while a
  dialog is up, `dialog.answer` and `dialog.close` no longer wait for `ready`.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 80.0**, and
  `contractVersion` is 80.

### Version 79 (2026-12-31)

A client follows a program in the debugger, answers its error panel, and sets breakpoints (plan/PLAN-debugger.md), on tbIDEAutomation 0.47.0,
where version 78 had 0.43.0. Asked for by the owner on 2026-12-31, who took the plan's four decisions as recommended. Changes from version 78:

- **Added** (section 2.8, the automation channel, "The debugger"): `debugger.get`, `debugger.changed`, `debugger.stopped`, `debugger.errorPanel`,
  `debugger.errorPanel.press`, `debugger.breakpoints`, `debugger.setBreakpoint`, `debugger.clearBreakpoint` and `debugger.clearBreakpoints`; and `wait.idle` holds
  for `debugger` and `editor`, and so for `all`.
- **Changed** (section 2.8, "The console model"): `console.execute`'s `reason` at a pause is `debugger.stopped`'s: `stop` at a `Stop` statement, and `step` and `break`,
  where versions 70 to 78 gave `breakpoint` for each of them.
- **Fixed** (section 2.8, "The console model"): a `console.execute` at a pause whose line ends the program is answered. In versions 70 to 78 it never was, and
  every later action was `busy`.
- `hello` gives protocol 1.6, whose additions are for domains that tblaunch does not serve yet.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 79.0**, and
  `contractVersion` is 79.

### Version 78 (2026-12-30)

A client reads and answers the IDE's boxes and file pickers, and lists and runs its commands (plan/PLAN-commands-boxes.md), on
tbIDEAutomation 0.43.0, where version 77 had 0.42.1. Asked for by the owner on 2026-12-30, who took the plan's five decisions as
recommended. Changes from version 77:

- **Added** (section 2.8, the automation channel, "The dialog domain"): the page's boxes and the file pickers in `dialog.list`,
  `dialog.wait`, `dialog.answer`, `dialog.close`, `dialog.queueAnswer`, `dialog.opened` and `dialog.closed`, which `hello` listed before
  and which had nothing to tell; and `notification.list`, `notification.press`, `notification.dismiss` and `notification.shown`.
- **Added** (section 2.8, "The commands"): `command.list`, `command.get` and `command.execute`.
- **Changed, and a client may have to answer** (section 2.8, "The dialog domain"): a file picker waits for the client, 60 s at most,
  where versions 59 to 77 cancelled it at once.
- **Changed, and a client may have to answer** (section 2.8, "The save prompt"): `project.close` without `discard`, and `project.open`,
  over unsaved changes, bring up the IDE's save prompt, where versions 74 to 77 answered `refused`. A client that does not answer gets
  its request's `timeout`, with the box still up. `project.close` with `discard` is as before.
- **Fixed** (section 2.8): the page's `alert` no longer stops the page, as it did under `--automation` in versions 59 to 77 without
  `--answer-dialogs`; and `project.saved` after a Save As names the new file, where from version 73 it could name the old one.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 78.0**, and
  `contractVersion` is 78.

### Version 77 (2026-12-30)

A client holds a project before it opens (plan/PLAN-project-hold.md), on tbIDEAutomation 0.42.1 as version 76. Asked for by the
owner on 2026-12-30, who took the plan's four decisions as recommended. Changes from version 76:

- **Added** (section 2.8, the automation channel, "The hold of opens"): `projectOpens: "hold"` in `configure`, which `applied` then
  lists, `ide.setProjectOpens`, `project.proceed` and `project.cancel`, with `projectOpens.hold` in `hello`. In version 76
  `projectOpens: "hold"` was answered `unsupported`.
- **Fixed** (section 2.8, `ready`): with a command line's project that cannot be loaded, `ready` comes with `project` null, after
  `project.opening` and `project.closed`, and the page's box is not shown. In versions 60 to 76 `ready` never came.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 77.0**, and
  `contractVersion` is 77.

### Version 76 (2026-12-30)

A client runs a test case by request (plan/PLAN-evaluate.md), on tbIDEAutomation 0.42.1, where version 75 had 0.38.0. Asked
for by the owner on 2026-12-30, who took the plan's two decisions as recommended. Changes from version 75:

- **Added** (section 2.8, the automation channel, "Test cases by request"): `debugger.evaluate` in the `test` context, listed
  in `hello`; the rest of the debugger domain is not.
- **Added** (section 2.8, the compiler model): each of `compiler.get`'s `addins` has `root`, the `--addins` folder when only
  one is given, else null.
- **Changed**: `hello`'s `protocol` is `{major: 1, minor: 4}`, where version 75 gave minor 3.
- **Fixed** (section 2.8, "The console model"): a `console.execute` whose compiler goes away while it runs fails
  `compilerDown`. In version 75 it was never answered, and kept every later action `busy`.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 76.0**, and
  `contractVersion` is 76.

### Version 75 (2026-12-29)

BETA 1067 is checked, and `ide` does what its page asks of the host. Asked for by the owner on 2026-12-29. Changes from
version 74:

- **Changed** (section 1): BETA 1067 is in the checked list, so a compile on it has no "was not checked against" note.
- **Added** (section 2.8): from BETA 1067 the page sends `EnableWindow:<handle>` to the host for each compiler that has loaded
  the project, and `ide` enables its own main window for it, as the shipped IDE does. Version 74 took the text for a file's
  path and did nothing, so a window left disabled stayed so. A handle of any other window is left alone.
- No option, no exit code, no phase and no JSON changes. **tblaunch is 75.0**, and `contractVersion` is 75.

### Version 74 (2026-12-29)

A client opens, closes and saves a project (plan/PLAN-project-open.md), on tbIDEAutomation 0.38.0 as version 73. The owner
asked for it and took the plan's six decisions as recommended on 2026-12-29. Changes from version 73:

- **Added** (section 2.8, the automation channel, "The project model"): `project.open`, `project.close` and
  `project.saveAll`, each listed in `hello`. `project.opening`'s `source` can be `api`.
- **Changed** (section 2.8, a project folder, and the options): with `--automation`, `--export` is taken with no folder on
  the command line, where version 73 ended with exit 2, and holds for every folder opened in the run.
- **Changed** (section 2.8, a project folder, "With `--automation`"): a folder's following ends when its project is closed: its
  locks are let go and its work folder is removed then, where version 73 kept them until the run's end.
- **Fixed** (section 2.8, "The project model"): one open is one `project.opening` and one `project.opened`. In version 73 a
  project opened with `--no-update-recent-files` whose DEP or large address setting was not the last compiler's could
  give `opening`, `closed`, `opening`, `opened`, as the page loaded it twice.
- **Corrected in the text**: `project.saved` comes for a folder once it has been written back only with `--export`.
- `hello`'s `protocol` is `{major: 1, minor: 3}`, as before.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 74.0**, and
  `contractVersion` is 74.

### Version 73 (2026-12-29)

The project model's reading half (plan/PLAN-project-model.md), tbIDEAutomation's `IaProjectModel`, built with
tbIDEAutomation 0.38.0, where version 72 had 0.37.0. The owner chose it and took the plan's four decisions as recommended
on 2026-12-29. Opening, closing and saving a project are a later version's. Changes from version 72:

- **Added** (section 2.8, the automation channel, "The project model"): `project.get`, `project.files`,
  `project.readFile` and `project.settings`, and the events `project.opening`, `project.opened`, `project.closed`,
  `project.saved` and `project.dirtyChanged`, each listed in `hello`.
- **Changed** (section 2.8, the automation channel): `ide.get`'s `project` is the project open now, null after a close, where
  versions 59 to 72 went on naming the command line's.
- **Fixed** (section 2.8, "The compiler model"): `problems.get`'s rows are emptied when the project closes, as the panel's
  are, where versions 63 to 72 kept them until the next main compiler started.
- `hello`'s `protocol` is `{major: 1, minor: 3}`, as before.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 73.0**, and
  `contractVersion` is 73.

### Version 72 (2026-12-29)

The build model (plan/PLAN-build-model.md), tbIDEAutomation's `IaBuildModel`, built with tbIDEAutomation 0.37.0, where
version 71 had 0.35.0. The owner chose it on 2026-12-28 and took the plan's six decisions as recommended on 2026-12-29;
the sixth was version 71. Changes from version 71:

- **Added** (section 2.8, the automation channel, "The build model"): `build.start` and `build.get`, and the events
  `build.started`, `build.ended`, `run.started` and `run.ended`, each listed in `hello`.
- **Added** (section 2.8, the automation channel): `wait.idle` holds for `licence` and for `unlocked`, where version 71
  ended the wait at once with `idle: false`. `debugger` and `editor` still end it so.
- **Fixed** (section 2.8, "The compiler model"): `compiler.get`'s `addins` is empty from a new main compiler's start until
  its own report, where versions 63 to 71 went on giving the last compiler's.
- `hello`'s `protocol` is `{major: 1, minor: 3}`, as before.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 72.0**, and
  `contractVersion` is 72.

### Version 71 (2026-12-29)

A build of `ide <folder>` goes beside the folder. Until now it went into the work folder with the default
`project.buildPath`, and was removed with it when the run ended. Found by `jobs/build-facts.job.json`; the owner took
plan/PLAN-tree-build.md and its three decisions as recommended on 2026-12-29. Changes from version 70:

- **Changed** (section 2.8, a project folder, "A build goes beside the folder"): in a run that writes back,
  `${SourcePath}` in the build paths is the folder's parent, where version 70 had the work folder. So with `--automation
  --export` a build is written outside the profile and the folder.
- **Added** (the same place): a work folder that still holds a build at the end is kept, and named on standard error,
  where version 70 removed it.
- **Fixed** (section 2.8, "The console model"): `console.execute` presses Enter once the console's input has the text, where
  version 70 could enter an empty line, or none, with the page busy, and leave the request unanswered. A text the input
  does not take is `refused`.
- **Fixed** (section 2.8, "The compiler model"): `problems.setFilters` asked for before the page has restored the project's
  saved state waits for it, and is answered with the filters asked for in force. Version 70 could answer at once, and
  the restore then set the saved filters. `problems.get` before the restore still shows every row.
- Every other verb and option is unchanged, and so is `ide` on a project file. `hello` lists the same names.
  **tblaunch is 71.0**, and `contractVersion` is 71.

### Version 70 (2026-12-28)

The console model (plan/PLAN-console-model.md), tbIDEAutomation's `IaConsoleModel`, built with tbIDEAutomation 0.35.0
(protocol 1.3), where version 69 had 0.34.0. The owner chose the console model next and took the plan's five decisions
as recommended on 2026-12-28. The library's session, on the owner's word, settled `console.execute` at a pause and the
empty row after a `Debug.Cls`. Changes from version 69:

- **Changed** (section 2.8, the automation channel): `hello`'s `protocol` is `{major: 1, minor: 3}`, where version 69
  gave `{major: 1, minor: 2}`.
- **Added** (section 2.8, the automation channel, "The console model"): `console.lines`, `console.clear`,
  `console.execute`, `console.setTimestamps`, `console.wait`, and the events `console.line`, `console.appended` and
  `console.cleared`, each listed in `hello`. The lines are the page's DEBUG CONSOLE as it shows it. `console.execute`
  answers at the run's end or its first pause. `console.input` is not served.
- **Changed** (section 2.8, the automation channel): under `--automation` the page's second clear of the console as the
  first project opens (BETA 1042 to 1064) is undone, so what an add-in prints as it loads stays.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 70.0**, and
  `contractVersion` is 70.

### Version 69 (2026-12-28)

tbIDEAutomation 0.34.0 compiled in (protocol 1.2), where version 68 had 0.33.0: the library's answer to version 67's
open point, one `addinsRoot` for several `--addins` folders (its DESIGN.md decision 27). The owner took
plan/PLAN-pin-0.34.md and its two decisions as recommended on 2026-12-28. Changes from version 68:

- **Changed** (section 2.8, the automation channel): `hello`'s `protocol` is `{major: 1, minor: 2}`, where version 68
  gave `{major: 1, minor: 1}`.
- **Added** (section 2.8, the compiler model): `compiler.get`'s `addinsRoots`, the `--addins` folders in the order
  given, full paths with no trailing separator, `[]` without `--addins`. `addinsRoot` is unchanged.
- `hello` lists the same names. Every other verb and option, and `ide` without `--automation`, is unchanged.
  **tblaunch is 69.0**, and `contractVersion` is 69.

### Version 68 (2026-12-28)

A project folder under `--automation` keeps its work folder in the profile, and the client is told the folder, as
tbIDEAutomation's SPEC.md sections 1 and 3.4 ask. Reported by the library's session from a run against 66.0; the owner
took plan/PLAN-tree-profile.md and its four decisions as recommended on 2026-12-28. Changes from version 67:

- **Changed** (section 2.8, a project folder, "With `--automation`"): the work folder is `<profile>\tblaunch\trees\<key>`,
  where version 67 used `%LOCALAPPDATA%\tblaunch\trees\<key>` in every mode; the left-over check looks there only.
  Without `--automation` it is where it was.
- **Changed** (section 2.8, the automation channel): `ready`'s and `ide.get`'s `project` are, for a project folder, the
  folder given (its full path), where version 67 named the packed `<folder name>.twinproj` in the work folder.
- **Added** (section 2.8, "The tree's lock"): every run on a project folder, in every mode, holds the named mutex
  `Local\tblaunch-tree-<key>`; a second run on the folder is refused as before, now whatever its work folder.
- **Fixed**: a project folder's work folder, its `staged` and its `conflict` are removed without following a junction,
  where version 67 (whose text said otherwise) removed them with a walk that enters one.
- `hello` lists the same names. Every other verb and option is unchanged. **tblaunch is 68.0**, and `contractVersion` is
  68.

### Version 67 (2026-12-28)

`ide --addins <dir>`, for tbIDEAutomation's add-in case (its SPEC.md section 1). The owner took it on 2026-12-28, and the
same day plan/PLAN-addins.md and its three decisions as recommended: `--addins` with `--automation` only; no add-in at all
under `--automation` without it; the page's LoadAddins caught at its own moment. Its facts are `jobs/addins-facts.job.json`'s
(BETA 1064). Changes from version 66:

- **Added** (section 2.8, "The add-ins"): `--addins <dir>`, repeatable, with `--automation` only. The compilers load the
  DLLs of each folder's `win32\` or `win64\`, for their arch, and no others, for every compiler the page starts. Its
  mistakes (a path that does not exist, a file, the same folder twice, `--addins` without `--automation`) are exit 2.
- **Changed** (section 2.8, "The add-ins"): under `--automation` without `--addins` **no add-in is loaded**, where version 66
  loaded the install's and the user's (`%APPDATA%\twinBASIC\addins`). `ide` without `--automation` is as before.
- **Changed** (section 2.8, the compiler model): `compiler.get`'s `addinsRoot` is the first `--addins` folder's `win32` or
  `win64`, `""` without `--addins`, where version 66 gave the page's common folder and `addins\<arch>` below it; `addins` is
  asked again once the compiler's add-ins have loaded, so that it lists them.
- Anything tblaunch removes, it removes without following a junction (`compile`'s, `build`'s and `run`'s work folder too),
  as the owner set on 2026-12-28. (Not so of `ide <folder>`'s work folder in this version, which version 68 put
  right.) `hello` lists the same names. Every other verb and option is unchanged. **tblaunch is 67.0**, and
  `contractVersion` is 67.

### Version 66 (2026-12-28)

Two changes the owner took on 2026-12-28, and tbIDEAutomation 0.33.0 compiled in (protocol 1.1), where version 65 had
0.32.0. Changes from version 65:

- **Changed** (section 2.2, `--out`): `build`, `run` and `serve`'s `open` make every missing folder of the `--out` path,
  where version 65 made only the last and refused a path whose parent was missing. A path that cannot be made (a folder
  below a file, say) is refused as before, exit 2 with the same message.
- **Changed** (section 2.8, the compiler model): `compiler.crashed`'s `restarts` is the number of crashes the page counts
  towards Safe Mode, this one included, by the page's own rule (on BETA 1064 each crash counts for 60 s), where version
  65 counted the crashes in a row. Quick crashes give the same 1, 2, 3; a crash more than 60 s after the last gives 1,
  where version 65 gave the next number.
- `hello` lists the same names. Every other verb and option is unchanged. **tblaunch is 66.0**, and `contractVersion` is
  66.

### Version 65 (2026-12-28)

tbIDEAutomation 0.32.0 compiled in (protocol 1.1), where version 64 had 0.31.0. Asked for by the owner on 2026-12-28.
Changes from version 64:

- **Changed** (section 2.8, the automation channel): `hello`'s `protocol` is `{major: 1, minor: 1}`, where version 64
  gave `{major: 1, minor: 0}`. Protocol 1.1 adds `test.requestPackageList` and `test.openLink` (SPEC.md section 5.17),
  which tblaunch does not serve and `hello` does not list.
- `hello` lists the same names. Every other verb and option, and `ide` without `--automation`, is unchanged.
  **tblaunch is 65.0**, and `contractVersion` is 65.

### Version 64 (2026-12-28)

tbIDEAutomation 0.31.0 compiled in (protocol 1.0), where version 63 had 0.25.0. Asked for by the owner on 2026-12-27 and
2026-12-28, who made it a contract of its own. Changes from version 63:

- **Changed** (section 2.8, the automation channel, "The compiler link"): `test.holdResponse` and `test.releaseResponses`
  are the library's. A hold on `formImage` or `liveBackup` is answered `refused`, where version 63 answered
  `invalidParams`; `count` has no upper bound, where version 63 took 1 to 1000000.
- **Changed** (section 2.8, `configure`): a `substitutions` find with `regex: true`, or a `forbidden` pattern written
  `/.../`, that is not a regular expression the library takes is answered `invalidParams` naming the member. tblaunch
  serves neither member, and lists neither in `applied`.
- `hello` lists the same names. Every other verb and option, and `ide` without `--automation`, is unchanged.
  **tblaunch is 64.0**, and `contractVersion` is 64.

### Version 63 (2026-12-27)

The compiler model (plan/PLAN-compiler-model.md, step 2 of plan/PLAN-pin-0.25.md): tbIDEAutomation's `IaCompilerModel`
served from the relay, a hook in the IDE's page and the page's own commands. Asked for by the owner on 2026-12-27, who took
the plan's four decisions as recommended (the licence from the page's badge; the add-ins asked once per compiler;
`test.killCompiler`; the services rule). Changes from version 62:

- **Added** (section 2.8, the automation channel, "The compiler model"): `problems.get`, `problems.setFilters`,
  `compiler.restart`, `compiler.setTarget`, the events `compiler.licence`, `compiler.services`, `compiler.crashed`,
  `compiler.restarted` and `compiler.safeMode`, and `test.killCompiler`, each listed in `hello`.
- **Changed** (section 2.8, `compiler.get`): `services`, `licence`, `addins` and `addinsRoot` are filled, from the page's
  badges and the compiler's add-ins, where version 62 gave their empty values. **`services` follows the page's badge**:
  a Safe Mode compiler reads `operational` once its connections are open, where version 62 said `unavailable`, and
  before the page shows a badge it is `unavailable` with empty text, where version 62 said `limited` until the file tree
  was read.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 63.0**, and
  `contractVersion` is 63.

### Version 62 (2026-12-27)

tbIDEAutomation 0.25.0 compiled in, where version 61 had 0.17.0 (plan/PLAN-pin-0.25.md, step 1). Asked for by the owner on
2026-12-27, who made it a contract of its own. Changes from version 61:

- **Changed** (section 2.8, the automation channel, `configure`): `projectOpens: "hold"` is answered `unsupported`, since
  tblaunch does not serve `projectOpens.hold`. Version 61 took it and left it out of `applied`.
- **Added** (section 2.8, the automation channel): `ide.get`'s result has `version` (SPEC.md section 5.1), the library's
  count of the ide view's changes.
- `hello` lists the same names, the library's own `compile.started` and `compile.ended` among them. Every other verb and
  option is unchanged. **tblaunch is 62.0**, and `contractVersion` is 62.

### Version 61 (2026-12-27)

The compiler link (plan/PLAN-relayfeed.md): tbIDEAutomation's `IaCompilerLink` told what passes through the relay. Asked for
by the owner on 2026-12-27, the first of what tbdocs needs before it moves onto tblaunch (plan/facts-tbdocs-needs.md).
Changes from version 60:

- **Added** (section 2.8, the automation channel, "The compiler link"): `compile.started` and `compile.ended`, the tap
  (`compiler.request`, `compiler.response`, `compiler.tapDetail`), `compiler.get`, `test.holdResponse`,
  `test.releaseResponses` and `test.responseHeld`, each listed in `hello`; `wait.idle` holds for `compiler`.
- Every other verb and option, and `ide` without `--automation`, is unchanged. **tblaunch is 61.0**, and `contractVersion`
  is 61.

### Version 60 (2026-12-27)

What version 59 left of `ide --automation`'s lifecycle, and the registry tree. Asked for by the owner on 2026-12-27, after
tbIDEAutomation 0.15.0's conformance suite skipped its registry cases against 59.0. Changes from version 59:

- **Added** (section 2.8, the automation channel): `configure` takes `registry` (the IDE's settings in the client's tree;
  `registry.read`, `registry.write` and `registry.changed`) and `window` (`clientSize` and `state`, not `scale`). `wait.idle`
  holds for `io`.
- **Changed**: with a project on the command line, `ready` waits for its file tree too, and a project whose compiler cannot be
  started is exit 3 before `ready`. A project with `--automation` is refused with `--no-relay` (exit 2).
- **Changed**: a mistake in a command line that names a good `--automation` pipe is told to the client as `exiting {code: 2,
  why: "commandLine", message}` after `hello`; the exit is still 2, with the message on standard error.
- Every other verb and option is unchanged. **tblaunch is 60.0**, and `contractVersion` is 60.

### Version 59 (2026-12-27)

`ide --automation <name> --profile <dir>`, the IDE automation protocol's lifecycle served by the library compiled in. Asked for by
the owner on 2026-12-27, who chose the option's name with tbIDEAutomation's session, `--profile`, and the library's pin at 0.14.0, whose conformance suite's lifecycle and framing cases tblaunch passes.
Changes from version 58:

- **Added** (section 2.8, the automation channel): `--automation <name>` and `--profile <dir>`. tblaunch serves `hello`,
  `configure`, `ready`, `quit` and `exiting` of tbIDEAutomation's SPEC.md, with its exit codes. No other method of the protocol is
  served yet beyond the library's own (`subscribe`, `ide.get`, `wait.*`).
- **Added**: exit 3 from `ide`, with `--automation` only: a failure before `ready`.
- `--control`, `--script` and every other verb are unchanged. **tblaunch is 59.0**, and `contractVersion` is 59.

### Version 58 (2026-12-26)

`ide <folder>`, the IDE on an exported project folder, written back after each save. Asked for by the owner on
2026-12-26, who took the five decisions of `plan/PLAN-ide-tree.md` the same day; the facts it rests on were measured
first (`jobs/ide-tree-facts.job.json`, the plan's "Measured"). Changes from version 57:

- **Added** (section 2.8): a `<project>` that is a folder is packed into a work folder's project file, which the IDE
  opens, and each save is written back into the folder, as section 2.8 says. A folder was handed to the page before, and
  opened nothing.
- **Added**: `--export`, which writes a folder back under `--script` or `--control` too; without either it always is.
- **Added**: exit 9 from `ide`, in place of 0, when a folder was not written back. Refused (exit 2): a folder another
  `ide` has open, a work folder left with a conflict or an unexported save, a folder that cannot be packed, a folder
  with `--no-relay` or `--buildAndExit32/64`, and `--export` with no folder.
- **Changed** (sections 2 and 2.3, the usage text): `run <tree|project>` is `run <project>`, and section 2 says that
  `compile`, `build`, `run` and `ide` all take a folder. Nothing `run` does changes.
- `compile`, `build`, `run`, `serve` and every other verb are unchanged. **tblaunch is 58.0**, and `contractVersion` is 58.

### Version 57 (2026-12-23)

`ide --control` and a program that only looks at the pipe. Chosen by the owner on 2026-12-23, after the probe of the starts
that "ended before the pipe was open" (NOTES.md, "Contract 57"). Changes from version 56:

- **Changed** (section 2.8, the control channel): a program that connects to the pipe and leaves before it has sent a byte is a
  visitor, not the client. tblaunch waits for the next client within the 20 s a client has to connect. Version 56 ended with
  exit 1, `the control channel ended: the client closed its end`.
- **Added**: `visitors` in the `hello` line, the count of visitors before the client.
- **Changed**: a client that dies before it has sent a byte ends the run only when those 20 s have passed, with the message
  `no client in 20000 ms (<n> connected and left without sending a byte)`. Version 56 ended at once.
- `serve`, whose channel is standard input and output, is unchanged, and its `hello` has no `visitors`.
- **tblaunch is 57.0**, and `contractVersion` is 57. No option, no exit code and no limit changes.

### Version 56 (2026-12-23)

A compiler behind a `--stub` wrapper. Asked for by the Linux session on 2026-12-23, whose compiler runs under WSL
behind `wsl.exe`, and chosen by the owner the same day: the fallback for every wrapper, the quiet time of 150 ms, and
no verdict from R5. Changes from version 55:

- **Changed** (sections 5, 5.1, 6.6): when PreInitialize returns another pid than that of the program `--stub`
  started, the settle is the quiet time (150 ms with no further publish, nothing unread; the 10 s limit as before),
  with the note `the compile settled by its quiet time: the compiler is not the process that was started`, and R3 and
  R5 give no verdict. Version 55 asked Windows about the program started, which says nothing of the compiler.
- Nothing of that changes without `--stub`, nor with a `--stub` line that starts the stub itself (`{stub}
  --compiler=0`).
- **Changed** (section 6.1, step 7): a channel's connect that is refused (Winsock error 10061) is tried again, for up
  to 10 s from its first try and within the stage's limit, while the program that was started runs. A later try that
  connects adds a note; one that never does ends with exit 2 as before, its message now ending `after <n> tries in
  <ms> ms`. Asked for by the Linux session at the owner's word the same day: 9 of its 29 builds ended with a refused
  connect about 2 s after the port was named, WSL's forwarding having opened it later. Version 55 tried once.
- **Said, not changed** (section 6.1, step 5): the stub is on the desktop tblaunch was started on, and a box it opens
  is neither read nor closed.
- **tblaunch is 56.0**, and `contractVersion` is 56. No option, no exit code, no JSON field and no limit changes.
- **56.1** (2026-12-23): the messages of a refused connect name the port (the note of a later try, the failure after
  the last one), and a stage's limit that ends while a connect is still being tried adds each such channel, its port
  and its count of refusals to its message (section 6.1, step 7). 56.0's limit message named neither: with fs,
  language or debugger refused, the 10 s setup limit ends before the 10 s of tries do. Seen by the Linux session,
  whose refused ports turned out to be in Windows' excluded port ranges, which no further try opens.

### Version 55 (2026-12-23)

`serve` and a linked file that cannot be read. Chosen by the owner on 2026-12-23, when the checks of linked files showed
what version 54 did. Changes from version 54:

- **Changed** (section 2.10): an `edit` that names a linked file the compiler has no text for is answered with the new
  error `noText`. None of the request's edits is sent, and the project stays open. Version 54 answered with a result of
  `exit` 2, `the compiler could not give the text of <file>`, and ended the compiler, though 2 is no `exit` of `edit`.
- **tblaunch is 55.0**, and `contractVersion` is 55. No option and no limit changes.

### Version 54 (2026-12-23)

Linked files. Asked for by the owner on 2026-12-23 ("integrate the impexp changes"), after the docs repo's impexp learned them
(BETA 1064's). Changes from version 53:

- **Added** (section 2.7): `export` and `import` carry linked files through a `.links` file, as impexp does. Exit 4 also
  means a linked file that cannot be read, exit 5 also a linked file that differs from the folder's copy.
- **Changed** (section 2.1): a project folder's `.links` is left out of the project, and the folder's copies of the
  files it lists are packed. Nothing changes for a folder that has no `.links`.
- A `.twinproj` with linked files is given to the compiler as any other: the compiler reads the links.
- **tblaunch is 54.0**, and `contractVersion` is 54. No option and no limit changes.
- **54.1** (2026-12-23): what tblaunch reads of a project file itself, before a compiler starts, takes a linked file's
  text from the file it names (`LinkedText.twin`): the test cases of `run --tests` and `tests-list` (2.3), and the
  attributes that ask for LLVM (2.3, 6.4). 54.0 read the stored path as the text, so it found no case and no attribute
  in a linked file. A linked file that cannot be read has no text there, as the compiler has none (TB5261).

### Version 53 (2026-12-22)

BETA 1064 is checked. Asked for by the owner on 2026-12-22. Changes from version 52:

- **Changed** (section 1): BETA 1064 is in the checked list, after its re-check (NOTES.md, "BETA 1064 re-check"), so a
  compile on it has no "was not checked against" note. 1059, 1060 and 1061 were not re-checked and stay out of it.
- **tblaunch is 53.0** (`--version --json` has `"version":"53.0"`, the exe's file version is 53.0.0.0), and
  `contractVersion` is 53. No option, no exit code and no limit changes.

### Version 52 (2026-12-21)

The runner's screenshot code is the docs repo's own, and a capture can stop at a wanted picture. Asked for by the owner on
2026-12-21 (plan/PLAN-tb-std-shared.md): the docs repo is canonical for that code (the owner, 2026-12-19), and `want`
is the rule the owner approved for the docs repo's shoot_docs on 2026-12-20. Changes from version 51:

- **Added** (section 2.8, `tb.page.captureScreenshot`): the option `want`, a picture's PNG as base64.
- **Changed** (section 2.8): the noise rule, how a capture settles and the PNG decoder are no longer tblaunch's copies but
  the docs repo's modules, built in. A capture with no `want` settles as before, with the same result, log line and
  error text.
- **tblaunch is 52.0.**

### Version 51 (2026-12-21)

The compile's limit is 20 s. Asked for by the owner on 2026-12-21 ("change the compile timeout to 20s across the board"), with
the docs repo's `test/harness.json`, whose values the built-in defaults equal: compiles ran 1 to 2 s past 10 s on a busy machine. Changes from
version 50:

- **Changed**: the built-in default of `compile` (2.6, section 5) from 10 s to 20 s. A run given `--compile-timeout`, `TB_COMPILE_TIMEOUT` or
  a harness file with its own value is unchanged.
- **tblaunch is 51.0.** Nothing else changes.

### Version 50 (2026-12-21)

A tool can stop a protocol event it subscribed to. Asked for by the docs session, for one way of listening to protocol events over
the port and the channel alike, and approved by the owner on 2026-12-21. Changes from version 49:

- **Added**: the operation `unsubscribe` (2.8), and `tb.unsubscribe(name)` for a script. Over version 49 the channel answers it
  with `noSuchOp`, and a script's call is rejected with "no such op".
- **tblaunch is 50.0.** The other verbs are unchanged.

### Version 49 (2026-12-20)

A project dropped on the IDE's window opens. Asked for and approved by the owner on 2026-12-20 (plan/CONTRACT-49-draft.md (removed; in git)). Changes from
version 48:

- **Added**: the dropped file (2.8). Before, every dropped file was refused, and the code editor put its name into the code.
- **Fixed**: a window that is maximized and then restored goes back to its earlier size, by a person and by `window` (2.8) alike.
- **tblaunch is 49.0.** The other verbs are unchanged.

### Version 48 (2026-12-20)

A project can be kept open with no IDE. Approved by the owner on 2026-12-19 (PLAN-launcher.md, Phase 6; plan/CONTRACT-48-draft.md (removed; in git)). Changes
from version 47:

- **Added**: the verb `serve` (2.10).
- **tblaunch is 48.0.** The other verbs are unchanged.

### Version 47 (2026-12-19)

`ide` can be operated by a tool over a named pipe. Approved by the owner on 2026-12-19 (PLAN-launcher.md, Phase 6;
plan/CONTRACT-47-draft.md (removed; in git)). Changes from version 46, all in section 2.8:

- **Added**: `--control <name>`, its operations, events and exit codes.
- **tblaunch is 47.0.** Nothing changes without `--control`, and the other verbs are unchanged.

### Version 46 (2026-12-19)

The annoyances of the shipped host that were left. Approved by the owner on 2026-12-19 (PLAN-launcher.md, Phase 4;
plan/CONTRACT-46-draft.md (removed; in git)). Changes from version 45, all in section 2.8:

- **Changed**: `ide` starts the compiler variant the project's settings need at once. Before, a project without
  `project.largeAddressAware` got two compilers, and a script one `compiler` and one `compilerEnded` event more.
- **Changed**: the settings of the user packages are read by tblaunch itself, not by a compiler program for each.
- **Changed**: with `--script` and no answer queued, and with `--buildAndExit32/64`, a native file or folder dialog is
  cancelled and logged. Before, it was shown, and with nobody to answer it the page waited for ever.
- **tblaunch is 46.0.** No option, exit code or JSON changes, and the other verbs are unchanged.

### Version 45 (2026-12-19)

`ide` hosts the WEBPAGE panel. Approved by the owner on 2026-12-19 (Phase 4; plan/CONTRACT-45-draft.md (removed; in git), with what the
shipped IDE does). Changes from version 44, all in section 2.8:

- **Added**: the panel's second WebView2, behind the nine `...AdditionalWebview2...` members. Before, they were logged and
  did nothing, so the panel stayed empty.
- **tblaunch is 45.0.** No option, exit code or JSON changes, and the other verbs are unchanged.

### Version 44 (2026-12-19)

`ide` for a person, and as the install's `twinBASIC.exe`. Approved by the owner on 2026-12-19 (Phase 4;
plan/CONTRACT-44-draft.md (removed; in git), with what the shipped IDE does). Changes from version 43, all in section 2.8:

- **Added**: a message box for a start that failed and for a compiler that could not be started; the shipped text for
  a missing file. Before, only the log had the message. A tool that gives none of `--script`, `--answer-dialogs` and
  `--buildAndExit32/64` now gets a box where it got an exit at once.
- **Added**: a tblaunch whose file is named `twinBASIC.exe` is `ide`.
- **Added**: `Shell` opens the page's `http` and `https` links, and answers True or False. Before, it ran none.
- **Changed**: `--buildAndExit32/64` with no script ends with exit 1 when the compiler cannot be started. Before, the
  page waited for ever.
- **Changed**: the message of exit 1 is on standard error as well as in the log.
- **Fixed**: a failed start saved a default window rectangle over the IDE's.
- **Fixed**, in `build` and `run`: the compiler's completion push, read before the end of the build's log, ended the wait,
  and a good build was a failed one. The wait goes on to the log's verdict, within the same limit.
- **tblaunch is 44.0.** The other verbs are otherwise unchanged. `build.mjs launcher` builds a third file, `twinBASIC.exe`.

### Version 43 (2026-12-19)

Two differences from the shipped IDE that the docs repo's lanes found. Asked for by the owner (Phase 4;
plan/PLAN-phase4-lanes.md, C1 and C2). Changes from version 42, all in section 2.8:

- **Changed**: without `--script` the IDE's WebView2 gets the shipped shell's browser arguments, web security off among
  them. Before, it got none, and the IDE's AI conversations failed ("Failed to fetch"). A `--script` run is unchanged.
- **Changed**: with `--no-save` (and `--no-save-ide-settings`) what the page saves is kept in memory for the run and read
  back. Before, it was dropped, so a project's state was lost when its compiler restarted. Nothing more is written.
- **tblaunch is 43.0.** The other verbs are unchanged.

### Version 42 (2026-12-18)

`ide` takes the two options the docs repo's tools give every IDE they start. Asked for by the owner (Phase 4: the docs
repo's lanes with tblaunch in place of `twinBASIC.exe`; plan/PLAN-phase4-lanes.md, A2). Changes from version 41, all in
section 2.8:

- **Added**: `--no-save-ide-settings` and `--no-update-recent-files`, given to the page as `twinBASIC.exe` gives them.
  Before, each was an unknown option (exit 2). `--no-save-ide-settings` is `--no-save` as well, which is stricter than
  the shipped IDE. `--reset-ide-settings` is still refused.
- **tblaunch is 42.0.** The other verbs are unchanged.

### Version 41 (2026-12-18)

`ide --buildAndExit32/64` ends when its build cannot succeed, and scripts hear of Safe Mode. Asked for by the owner
(PLAN-launcher.md, Phase 4: "It must also catch Safe Mode"), who approved the exit codes on 2026-12-18. NOTES.md, "Safe
Mode after real crashes" and "Contract 41". Changes from version 40, all in section 2.8:

- **Added**: with `--buildAndExit32/64` and no `--script`, exit 8 when the page goes to Safe Mode after repeated
  compiler crashes, and exit 5 when the build fails, each with one line on standard error. Before it, the page waited
  for ever in both cases, and the run ended only by `--exit-after`, with exit 0. A build LLVM refused a procedure of is
  exit 5 although its exe is written; before, it was 0.
- **Added**: the event `safeMode` with `crashed`, for a `--script` run. Nothing else of such a run changes.
- **tblaunch is 41.0.** `compile`, `build` and `run` are unchanged: they restart no compiler, and a crash is exit 4.

### Version 40 (2026-12-18)

BETA 1063 is checked. Asked for by the owner ("Go for 1063 re-check"). Changes from version 39:

- **Changed** (section 1): BETA 1063 is in the checked list, after its re-check (NOTES.md, "BETA 1063 re-check"), so a
  compile on it has no "was not checked against" note. 1059 and 1060 were not re-checked and stay out of it.
- **tblaunch is 40.0** (`--version --json` has `"version":"40.0"`, the exe's file version is 40.0.0.0), and
  `contractVersion` is 40. No option, no exit code and no limit changes.

### Version 39 (2026-12-14)

Liveness rules R5 and R8. Asked for by the owner ("Let's do liveness R5 and R8"), who chose from
`plan/PLAN-liveness.md`: R5 from StartCompiler's reply on, on the debugger connection tblaunch already opens (not the
plan's early connection at Initialize's reply, so the load and the setup keep their limits and the connection order
is unchanged); R8a with a fixed cap of 20,000 lines and no option; R8b (an opt-in idle rule for the exe) not built.
NOTES.md, "Liveness R5 and R8". Changes from version 38:

- **Added** (section 5.1, R5; section 5, stages `compile`, `licence`, `build`, `compilerRun`): with liveness on, a
  `threads` request every 250 ms on the debugger channel from StartCompiler's reply on, and a compiler that shows no
  sign of life for 1 s (no frame on that channel, under 20 ms of CPU time gained) ends the wait it is in as its limit
  would, with the exit code of that limit and the message of section 5.1. The compiler is ended with its job, with
  no Shutdown request. Before it, such a compiler was waited for until the stage's limit. The compiler now receives
  those requests; their replies are read and dropped.
- **Added** (section 5.1, R8; section 3.4, `exe.liveness`; section 5, stage `exeRun`): with liveness on, `run --exe`
  ends an exe that has written 20,000 lines: exit 6, as at the exe run limit, with its own message and text line.
- **Changed** (the packed copy of `run --exe`): `TbRun` opens its output file `Open ... Shared`, so that tblaunch can
  read it while the exe runs.
- **Changed** (section 5.1, R7; the owner, 2026-12-14): R7's gap is 10 s, not 2 s. A 120-sample batch of the docs'
  VBCCR18 samples, built alone with LLVM, has gaps of 2.5 s (win32) and 3.5 s (win64) between its progress events on its
  first build (`jobs/vbccr-build.job.json`), and version 38 ended such healthy builds (exit 5, `... for 2.06 s after its
  last LLVM progress event`). Under the default build limit (10 s from doBuild) the limit now ends a stalled LLVM build
  first, as before version 38; R7 ends one sooner only under a longer limit.
- **Added** (test aids, not options): `TBLAUNCH_TEST_END_COMPILER=freeze-compile` suspends the compiler at
  StartCompiler's reply (with liveness on or off), `freeze-build` right after doBuild, `freeze-run` at the Executing
  line. Version 38's `llvm-stall` leaves R5 out of the run once it has suspended the compiler: it stands for a stalled
  LLVM build, whose compiler goes on answering, and R5 would otherwise end the build before R7's gap.
- **tblaunch is 39.0.** No option, no exit code and no limit changes.

### Version 38 (2026-12-13)

Liveness rule R7: an LLVM build that stops reporting progress ends in 2 s. Asked for by the owner ("Go for R7"), from
`plan/PLAN-liveness.md` R7, after measuring on BETA 1055 (`jobs/llvm-progress.job.json`, runs
`20261213-145652-26144-7258` and, beside Warden's system load, `20261213-145809-28204-cd05`; NOTES.md, "Liveness R7"):
in 160 LLVM builds the first progress event came at most 164 ms after doBuild, and the largest gap between two was
428 ms. The plan's other half, a longer limit before the first event (its finding F1), is not needed: tblaunch
registers the cache server before doBuild (section 6.4), and no build came near the 10 s limit (the longest,
4.2 s). Changes from version 37:

- **Added** (section 5.1, R7; section 5, stage `build`): with liveness on, an LLVM build that has sent a progress
  event, and not yet its last, ends when 2 s pass with no further one: exit 5, `the build started and reported
  nothing for S s after its last LLVM progress event (liveness rule R7)`, and the run's `liveness` is `{"rule":"R7",
  "ms":S*1000,"baseline":"build progress event"}`. The compiler is then ended with its job, without the Shutdown
  request and its 5 s wait. Before it, such a build waited for the build limit (10 s from doBuild), then for
  Shutdown. With `--liveness off` nothing changes.
- **Added** (test aid, not an option): `TBLAUNCH_TEST_END_COMPILER=llvm-stall` suspends the compiler at its first
  progress event.
- **tblaunch is 38.0.** No option, no exit code and no limit changes.

### Version 37 (2026-12-13)

`tblaunch ide --default-settings` covers the rest of the IDE state. Asked for by the owner (RESUME.md, "Next"): with
version 23's option, `--settings tbide-test` still read the user's own window rectangle, project states and recent
projects from `twinBASIC_IDE`, so a test run's window, the tabs a project reopened with and the start page's recent
list were the user's. The docs repo's tools answer the shipped IDE's recent lists with none (`scripts/lib/tb-defaults.mjs`,
`pageHook`), and its temporary projects have no project state. Changes from version 36:

- **Changed** (section 2.8, the option table's `--default-settings` row): every key of `Window`, `ProjectState` and
  `RecentlyOpened` reads as absent and is never written. Without `--size` the window is 1280x880. No option is added,
  and no exit code changes.
- **Added** (the same row; `Sources/Ide/PageHook.twin`): the page's reads of its recent lists answer
  `window.__tbRecents` and `window.__tbVb6Recents`, the variables the docs repo's `setRecents` sets, so that a setup
  that gives the page its own list runs the same on the shipped IDE under the docs tools and on `tblaunch ide`.
- **tblaunch is 37.0** (`--version --json` has `"version":"37.0"`, the exe's file version is 37.0.0.0), and
  `contractVersion` is 37.

### Version 36 (2026-12-13)

VB6 module and class files are sources. Asked for by the owner (RESUME.md, "A round that publishes nothing"), after
the protocol job's `vbp` unit: a project imported from a `.vbp` holds `.bas` and `.cls` files, which the compiler
compiles and publishes as it does a `.twin`, but the compile-done rule counted `.twin` files only. Run
`20261213-002141-40108-f6ec` (BETA 1055, tblaunch 35.0): `compile` of a project with a `.bas` and a `.cls` and no
`.twin` gave exit 3 at the limit in 8 of 8 runs, though both files had published. The page's own walks of a
project's code take `.twin`, `.bas` and `.cls`. Changes from version 35:

- **Changed** (sections 3.2 and 5, `CompileDone.twin`): the source files are the `.twin`, `.bas` and `.cls` files,
  in any case of the name, outside References and Packages. The compile is done once every one of them has published
  since the latest `compilationStarted`, and `sources` lists them all. A project with `.twin` files beside `.bas` or
  `.cls` files may now take a little longer to count as done, since it also waits for those.
- **Fixed** (section 2.8, the relay's events): a project opened from a `.vbp` gets its `done` and `settled` events.
- **tblaunch is 36.0.** No option, no exit code and no limit changes.

### Version 35 (2026-12-12)

The relay's events stay on the page's main compiler. Asked for by the owner (RESUME.md, "The relay with a second
compiler"), after the protocol job's `importproj` unit: while the import dialog's compiler ran, the relay's rules moved
to it as if it were the page's main compiler, so the main compiler's end went unreported and its rounds unfollowed.
The page says which compiler is its main one: `CreateCompilerInstance`'s first argument is the page's
`!isAdditionalCompilerProcess`, the same in every beta from 1005 to 1055. Changes from version 34:

- **Fixed** (section 2.8, the relay's events): the events follow only a compiler the page starts as its main one. A
  compiler started beside it is decoded and logged (`an additional compiler: the rules stay on compiler pid <n>`),
  and when the page ends the main compiler, `compilerEnded` comes for it as for any end.
- **Added** (section 2.8): the `compiler` event of an additional compiler has `additional: true`. A script that waited
  for the next `compiler` event still gets it; one that waited for `compilerEnded`, `done` or `settled` of the import
  compiler gets none, since the events no longer follow it.
- **tblaunch is 35.0.** No option, no exit code and no limit changes.

### Version 34 (2026-12-12)

The script runner's stable capture follows the docs repo's screenshot tool. Asked for by the owner ("Update the
contract please to harmonize it with tbdocs"), after the docs repo made its noise rule the rule for every comparison of
a capture with a picture, and gave its capture loop a noise fallback (docs `81f5b624`, `57ff9854`; NOTES.md, "About on
BETA 1055"). Changes from version 33:

- **Changed** (section 2.8, `tb.page.captureScreenshot`): with `stable`, when no two captures in a row are equal by the
  end of 5.5 s, the capture is the later of the last two within a capture's noise of each other, with a line in the
  log, where version 33 threw. It throws only when no two captures were even within noise, with a message that says
  so. Two captures in a row that are equal settle as before, at once. A script that caught the old error for a page
  that only flickers by noise now gets a picture.
- **Said** (section 2.8): what a capture's noise is, and that it is the docs repo's rule.
- **tblaunch is 34.0.** No option, no exit code and no limit changes.

### Version 33 (2026-12-12)

`+llvm` counts only in lower case, as the compiler reads it. Asked for by the owner ("For `+LLVM` go for option A"),
after the np1 options check found that the compiler builds `+LLVM` with the default compiler (NOTES.md, the r30a
results). Changes from version 32:

- **Changed** (section 2.2, `--compiler-options`; section 2.3, `run`; section 6.4): `+llvm` is LLVM only in lower case.
  `+LLVM` or `+Llvm` in the options, the project's settings or a `[CompilerOptions("...")]` attribute is no longer
  refused on a licence that is not Professional or Ultimate, and `+LLVM` in the options no longer asks for the cache
  server. `llvm` in any case in the project's settings or on a `CompilerOptions` attribute line still counts as "may use
  LLVM" for the cache server (section 6.4), which costs nothing when unused.
- **Changed, outside the contract:** a process tblaunch starts inherits only the handles it is given (its standard
  input, output and error), never another inheritable handle of tblaunch's, such as tblaunch's own output when its
  parent made that inheritable.
- **Said, not changed** (section 2.2, `--out`): a package keeps the `--out` path in the settings of its built file.
- **tblaunch is 33.0.** No option, no exit code and no limit changes.

### Version 32 (2026-12-11)

BETA 1055 is checked. Asked for by the owner ("start the beta 1055 re-check"). Changes from version 31:

- **Changed** (section 1): BETA 1055 is in the checked list, after its re-check (NOTES.md, "BETA 1055 re-check"), so a
  compile on it has no "was not checked against" note.
- **Added, outside the contract:** `--trace` has a line `compiler start: CreateProcessW <n> ms, handshake <n> ms, cpu <n>
  ms`. A trace's lines are not part of the contract.
- **tblaunch is 32.0** (`--version --json` has `"version":"32.0"`, the exe's file version is 32.0.0.0), and
  `contractVersion` is 32. No option, no exit code and no limit changes.

### Version 31 (2026-12-11)

The handshake's default limit is 20 s. Asked for by the owner ("I'd say change to a 20s limit, that seems to be a simple
workaround for now"), after a stub took 10 s to write its 42 bytes on a loaded machine (2026-12-08). The limit is wall
time, so it can end a compiler that is slow to start and not stuck; version 24 moved `load` for the same reason. Changes
from version 30:

- **Changed** (section 5, the table of limits; section 2.5, `spawn`): `handshake` defaults to 20 s. A `--harness` file's
  `handshake` still wins. A compiler that ends, or closes its output, before its handshake is still reported at once.
- **Corrected** (section 2.6's table): `load`'s default was still given as 10; it is 20 since version 24.
- **tblaunch is 31.0** (`--version --json` has `"version":"31.0"` and `"handshake":20` in its `timeouts`), and
  `contractVersion` is 31.

### Version 30 (2026-12-11)

`tblaunch ide` replaces a port the browser refuses. Approved by the owner ("Yes, do 1 and 2"), after the webview-ide
job's `s4b-edit32` (run `20261210-234104-37740-170c`): the page server got port 3659, the page never loaded, and the
run ended at its limit (NOTES.md, "The ports a browser refuses"). Changes from version 29:

- **Added** (2.8): a page server or a relay listener on one of the 19 ports listed there is replaced, and with
  `--no-relay` a compiler whose root port is one.
- **Differs from what was proposed:** "a compiler that gets such a port is started again" holds with `--no-relay` only.
  The page never sees a relayed compiler's own ports; it sees the relay's, which cost nothing to replace.
- **Unchanged:** `compile`, `build` and `run`, which connect to the compiler themselves and can use any port. No
  option, no exit code and no limit of `timeouts` changes.
- **tblaunch is 30.0** (`--version --json` has `"version":"30.0"`), and `contractVersion` is 30.

### Version 29 (2026-12-10)

A spinning compile ends by the CPU time it uses, not at the compile limit: liveness rule R3 of
`plan/PLAN-liveness.md`. Approved by the owner ("build R3 as worded"), after r61a (NOTES.md): on BETA 1052
`interface-extends-itself` still never publishes, on win32 and win64, with one of the compiler's 46 threads never
waiting in 1,119 looks and about 7.7 s of CPU gained in 8 s. The settle's idle rule (version 25) cannot end such a
compile: the compiler is never idle. Changes from version 28:

- **Added** (5.1, rule R3; section 5's compile row; exit 3 in 2.3): in the compile stage tblaunch reads the compiler's
  CPU time every 100 ms. When the compiler has gained its allowance since the latest progress event (StartCompiler's
  reply, a `compilationStarted`, a publish) and the compile is not done, the stage ends as at its limit: exit 3 (2 for
  `run` and `run --tests`), the limit's message with `; the compiler used C ms of CPU without publishing (liveness
  rule R3)` after it. The allowance is 1.0 s plus 1.5 s for each MB of the project as sent, and 0.5 s once a source
  file has published since the latest `compilationStarted`.
- **Differs from the plan:** the allowance counts the MB of the project as tblaunch sends it (a folder's container, or
  the project file), not of the user's sources alone: the size is in hand, and it is never the smaller, so the rule is
  only the more lenient. And the 0.5 s allowance starts at a *source's* publish: a file that is not a source (an
  embedded package's) moves the baseline and keeps the larger allowance.
- **Added** (3.2): `liveness` can be `{"rule":"R3","ms":C,"baseline":"compilationStarted"}`.
- **Unchanged:** the compile limit, which stays behind the rule; `--liveness off`, which turns R3 off with the others;
  `tblaunch ide` and its relay, which the rule does not touch. A trace has `run compile cpu C ms, P publishes so far`
  for each 100 ms of a compile that is not done.
- **tblaunch is 29.0** (`--version --json` has `"version":"29.0"`), and `contractVersion` is 29.

### Version 28 (2026-12-09)

A compiler that has exited ends when the next one starts. Approved by the owner ("Yes, make the new contract"), after
the webview-ide job's `s4b-exit64` (run `20261209-212559-79268-bcf0`): a program ended its compiler, the page
started the next one 23 ms after the first of the old relay's four connections failed, the other three still open,
and no `compilerEnded` came for the old compiler; the script waited 30 s for it. Changes from version 27:

- **Changed** (2.8, the relay's events): when a compiler's relay starts and the compiler followed until then has
  exited, that one ends there: `compilerEnded` with the `why` `it has exited, and a new compiler starts`, and the
  log's `ev` line `the followed compiler ends (...)`, before the new compiler's `compiler` event. Before, it ended
  only when all of its connections had closed first; with one still open the log said `the rules move to compiler
  pid N` and no event came. A followed compiler that still runs when the next one starts is as before (that log
  line, no event).
- **tblaunch is 28.0** (`--version --json` has `"version":"28.0"`), and `contractVersion` is 28. No option, no exit
  code and no limit of `timeouts` changes; `compile`, `build` and `run` are untouched.

### Version 27 (2026-12-09)

The settle waits for the compiler's version. Approved by the owner ("Approved, 10s is fine"), after r60a (NOTES.md,
"The unread compiler version"): in 4,000 compiles of diag-load and diag-load-laa on lanes, 28 had no reply to the
debugger channel's `threads` request when the settle ended, and so exited 2, "the compiler's version was not read".
In all 28 the reply came by itself, 29 to 179 ms after the request, while every thread of the compiler was waiting
and nothing was unread. Changes from version 26:

- **Changed** (section 5, stage `settle`): when the `threads` request was sent, a compile is not settled before
  its reply is read, whatever the reply holds. The settle's limit (10 s, `SETTLE_LIMIT_MS`) still ends it, with the
  note `the compile settled by its limit (10 s after it was done): the compiler did not answer the request for its
  version`; the version gate then refuses the compile as before (exit 2). A request that could not be sent is not
  waited for. `compile`, `build`, `run` and `run --tests` follow it; the relay (`ide`) does not ask for the
  version and is unchanged.
- **tblaunch is 27.0** (`--version --json` has `"version":"27.0"`), and `contractVersion` is 27. No option, no exit
  code, no event and no limit of `timeouts` changes.

### Version 26 (2026-12-09)

A compiler's first two compiles are one. Approved by the owner ("I approve the id 0/id 1 rule as stated"), after r59a
(NOTES.md, "The compile that never counts as done"): in 1,600 compiles of diag-load and diag-load-laa on lanes, one
read two of its three publishes between `compilationStarted` 0 and 1, waited for them again, and ended at the compile
limit with exit 3. Changes from version 25:

- **Changed** (section 5, stage `compile`): a `compilationStarted` with id 1 read after the one with id 0 does not
  begin the wait afresh: what was published since id 0 counts for it. A compiler starts the two within a few
  milliseconds and one set of publishes follows the pair, on another socket, so a publish can be read between them
  and is not sent again. Every other later start begins the wait afresh, as before. The relay's rounds follow the
  same rule (`CompileDone.NoteStarted`).
- **tblaunch is 26.0** (`--version --json` has `"version":"26.0"`), and `contractVersion` is 26. No option, no exit
  code, no event and no limit of `timeouts` changes.

### Version 25 (2026-12-09)

The settle waits for the compiler to be idle, not for a quiet time. Asked for by the owner ("The settle rule is
approved"), after r58a (NOTES.md, "Is the compiler idle when its compile is over?"): on a machine that is never quiet
a wall-clock window says nothing, and in 320 runs (compile, build and LLVM, win32 and win64, beside other jobs) the
compiler was never idle, with nothing unread, while a publish of its compile was still to come. Changes from
version 24:

- **Changed** (section 5, stage `settle`): once every source has published, the compile is settled when every thread
  of the compiler's process is waiting (one `NtQuerySystemInformation`, `CompilerIdle.IdleState`) and then nothing the
  compiler sent is unread on any of the four channels: in the sockets, or received and not yet whole. tblaunch looks
  again every 5 ms while that is not so, and at once while bytes are unread. A compile not settled 10 s after it was
  done settles as it is, with a note; when Windows gives no answer about the threads, the settle is the quiet time of
  versions 1 to 24 (150 ms with no publish), with a note. A compile settles sooner than before: it no longer waits
  150 ms after its last publish.
- **Changed** (section 2.8, the relay's events): the relay's rounds settle by the same rule, checked by the settle
  timer. `settled` has `byQuiet: true` for the quiet time; `byLimit: true` is the 10 s limit, no longer a count of
  rounds. A typing burst whose compiles each end idle settles once a compile, where the quiet time joined them.
- **tblaunch is 25.0** (`--version --json` has `"version":"25.0"`), and `contractVersion` is 25. No option, no exit
  code and no limit of `timeouts` changes.

### Version 24 (2026-12-09)

The load stage's default limit is 20 s. Asked for by the owner ("Yes please"), after the Linux client
(`linux/client/phases.py`, `69618b36`) and the docs repo's `test/harness.json` (`a92a29d7`) both moved `load` from 10 s
to 20 s, at the owner's word: quiet, the load stage takes about 0.16 s; under a Warden above its lane budget it took
over 5.8 s, and the Linux half's plain LoadLibrary baselines ran out of time there. Changes from version 23:

- **Changed** (section 5, the table of limits; section 2, exit code 2): `load` defaults to 20 s. A `--harness` file's
  `load` still wins; the docs repo's says 20. Every other limit is unchanged.
- **tblaunch is 24.0** (`--version --json` has `"version":"24.0"` and `"load":20` in its `timeouts`), and
  `contractVersion` is 24.

### Version 23 (2026-12-08)

`tblaunch ide --default-settings`. Asked for by the owner, after the webview-ide check set under Drover found
`tblaunch ide`'s test runs reading the user's own IDE options (`--settings tbide-test` falls back to `twinBASIC_IDE`,
and no `tbide-test` store exists), while the shipped IDE they are compared with runs on the docs repo's defaults: the
scripts' reset of two options restarted the compiler, which lost the Locals node's expanded state and put the licence
key back. Changes from version 22:

- **Added** (section 2.8): `--default-settings`, the option table's row. No other option and no exit code changes.
- **tblaunch is 23.0** (`--version --json` has `"version":"23.0"`, the exe's file version is 23.0.0.0), and
  `contractVersion` is 23.

### Version 22 (2026-12-07)

BETA 1052 is checked. Asked for by the owner, who moves tblaunch to BETA 1052. Changes from version 21:

- **Changed** (section 1): BETA 1052 is in the checked list, after its re-check (NOTES.md, "BETA 1052 re-check"), so a
  compile on it has no "was not checked against" note.
- **Changed** (section 2.3, `run --tests`): a compile case that wanted a row and found none on its line says, as tbrun
  has said since the docs repo's commit 25e3ed6d, which path to name or which rows the compiler did report. Found by
  `phase3/np4-tests-check.mjs`'s fixture-package text check in the re-check: tbrun's line had the hint and tblaunch's
  did not. Version 21 gives the detail without it.
- **tblaunch is 22.0** (`--version --json` has `"version":"22.0"`, the exe's file version is 22.0.0.0), and
  `contractVersion` is 22. No option and no exit code changes.

### Version 21 (2026-12-07)

A build registers nothing unless asked to. Asked for by the owner, after a measurement script
(`experiments/r34a-liveness/corpus.mjs`) built every install sample without `--no-register` and left the COM classes,
type libraries and Office and VBA editor add-in keys of Samples 4, 5 and 9 and the ActiveX Control template under
HKCU, pointing at a temp folder it then deleted. Changes from version 20:

- **Changed** (sections 2.2, 2.3 and 6.5): `build` and `run` set `project.dllRegisterAfterBuild` false in the answer to
  root push 243 unless `--register` is given, so the answer is no longer empty for a plain `build` or `run`. Version 20
  registers whatever the project's settings say unless `--no-register` is given. `compile` is unchanged.
- **Added** (section 2.2): `--register`, which leaves `project.dllRegisterAfterBuild` to the project, as version 20 did
  by default. `--no-register` is still accepted and changes nothing; the two together are exit 2.
- **tblaunch is 21.0** (`--version --json` has `"version":"21.0"`, the exe's file version is 21.0.0.0), and
  `contractVersion` is 21. No exit code changes.

### Version 20 (2026-11-14)

The rows of files that share a base name are in the order of their full names, as the docs repo's `tbrun` and
`tbbuild` list them since its commit 96104fc5 (`orderSameNamedFiles` in `scripts/lib/tb-ide.mjs`). Asked for by the
owner, who chose one tie rule for both tools: WinReg embeds WinDevLib twice, so its win64 compile project has two files
of each of three names, and `phase3/np4-tests-check.mjs` found them in opposite orders, steadily (tbrun the nested copy
first, tblaunch the top-level one), because the panel's tie is the order the publishes arrived, which differs between
the IDE and tblaunch. Changes from version 19:

- **Changed** (sections 2.1 and 3.2): `rows`, and the text output's rows, of `compile`, `build` and `run`: a run of
  consecutive files with the same base name is in the order of their full names, each file's rows together and in
  order; every other row keeps the panel's order. Version 19 lists such files in the order their diagnostics arrived.
  Counts are unchanged.
- **Added** (section 2.5): the test verb `rowordertest <file>`.
- **Changed** (section 1): BETA 1042 is in the checked list, after its re-check (NOTES.md, "BETA 1042 re-check"), so a
  compile on it has no "was not checked against" note.
- **Fixed** (section 2.1): in the text output each note is a line `tblaunch: note: <note>`, as this section has said
  since notes were printed. Version 19 and earlier print the notes as one text joined by CRLF with the prefix only on
  the first, so a second note is a bare line (found by `phase3/np4-tests-check.mjs` on BETA 1042, where a run noted
  an early publish and the unchecked beta).
- **tblaunch is 20.0** (`--version --json` has `"version":"20.0"`, the exe's file version is 20.0.0.0), and
  `contractVersion` is 20. No option and no exit code changes.

### Version 19 (2026-11-14)

`run --tests` reads the compile case that names a row of an embedded package's own sources, as the docs repo's
`tbrun --tests` does (its `scripts/lib/tb-tests.mjs`, `PACKAGE_CASE_RE`). Asked for by the owner: a package that does
not compile (Generics on BETA 1042) has only a `compile/` project, whose cases name the rows of the package
(`test/package-tests/README.md`), and `phase3/np4-tests-check.mjs` found tblaunch 18 judging 4 of Generics' 10 cases.
Changes from version 18:

- **Added** (section 2.3): the package case, `' CASE <Name>: [win32 | win64] package TBnnnn <file>:<line>`. Version 18
  reads no such line: a project whose only cases are package cases is refused as having none (exit 2).
- **Changed** (sections 2.1 and 3.2): `rows` and `counts` keep each file's latest diagnostics across a later
  `compilationStarted`, as the problems panel does. Version 18 forgets every publish at the second start, so the rows
  of an embedded package loaded from the compiler's cache (published once, at load) are missing: Generics' compile
  project lost the WinDevLib TB0003 rows its six package cases name. The compile is still done when every source
  has published since the latest start, and `sourcesPublished` still counts the files that have.
- **Added** (`tests-list`): `inPackage` and `arch` on a package case.
- **tblaunch is 19.0** (`--version --json` has `"version":"19.0"`, the exe's file version is 19.0.0.0), and
  `contractVersion` is 19. No option and no exit code changes.

### Version 18 (2026-11-14)

tblaunch reads version 2 of the docs repo's `test/harness.json` and applies a package's entry in its
`packageTimeouts`. Asked for by the owner: the docs repo made the file version 2 (its commit f7d8a44f) for
Generics, whose compile cases settle 8.0 to 9.1 s after the project opens on BETA 1042, against the 10 s compile
limit. Changes from version 17:

- **Changed** (section 2.6): `--harness` takes a file of version 1 or 2. Version 17 refuses version 2 (exit 2).
- **Added** (section 2.6): the file's `packageTimeouts`, checked as the docs repo's `test/harness.md` says; refused
  in a file of version 1.
- **Added** (sections 2.1 and 2.6): `--package <name>` on `compile`, `build`, `run` and `--version`: the entry of
  that package applies, under a variable and an option and over the file's `timeouts`. It needs `--harness`.
- **Changed** (`phase3/3-run-check.mjs`, not tblaunch): the run check reads a file of version 1 or 2, and runs each
  batch with `--harness <the file it read> --package <the batch's package>`, so it needs tblaunch 18; its result
  file records each batch's `package` and the `timeouts` tblaunch applied.
- **tblaunch is 18.0** (`--version --json` has `"version":"18.0"`, the exe's file version is 18.0.0.0), and
  `contractVersion` is 18. No `--json` field and no exit code changes.

### Version 17 (2026-10-20)

`compile`, `build` and `run` start the compiler in TRACE-MODE, and a compile-phase crash names the files it was
parsing. Native parity step 5 (`plan/PLAN-native-parity.md` decisions 4 and 8; `experiments/r51a`, `r51b`; commits
8c16652 and 45b55f2). Changes from version 16:

- **Changed:** PreInitialize's first field is 1 (TRACE-MODE), not 0. Diagnostics come about 25 to 30 ms later on a
  small project. `--no-compiler-trace` restores version 16's 0.
- **Added** (section 3.2): `crashFiles`, a string array in every run object, after `leftover`: the files of the dump's
  `>>>` lines, `[]` when none (always for a build-phase crash, and with `--no-compiler-trace`).
- **Added** (section 2.1): `--no-compiler-trace`, on `compile`, `build` and `run`.
- **Changed** (section 2.1): the exit-4 message is `the compiler crashed: ` and the `NATIVE EXCEPTION` line alone (the
  dump that trace mode adds is not in it), the suffixes as before, then `\nlast parsing: <a>, <b>` when `crashFiles` is
  not empty. Exit 5's message is unchanged (decision 8).
- **tblaunch is 17.0** (`--version --json` has `"version":"17.0"`, the exe's file version is 17.0.0.0), and
  `contractVersion` is 17. Nothing else changes.

### Version 16 (2026-10-20)

`tblaunch ide --script` gains `tb.page` and `tb.ide`, and the relay times a compile round's settle by when the
compiler's messages arrive. From the webview-ide session (`plan/PLAN-webview-ide.md` sections 25 and 26; commits
3e9be7e, a61dc6e and 6cab73a, rebased on version 15 as cf881f5). Changes from version 15:

- **Added** (section 2.8): `tb.page`, JavaScript helpers for a browser page, and `tb.ide`, helpers for the IDE's page
  (`tb.ide.dialogs()` gives each dialog's `x` and `y` too). Both only add to `tb`; nothing is removed and there are
  no top-level aliases. They are JavaScript in the runner's bootstrap: no new host operation.
- **Fixed:** in `tblaunch ide`'s relay, a compile round's settle is timed by when the compiler's message batches
  arrive (`RelayEventTicks`), not by when the event model reads them. Under load a burst of messages was split into an
  extra round (`experiments/webview-ide/s10/burst-stress.sh` failed 2 of 16 runs before and 0 of 40 after).
- **Internal:** `HostOpts.twin`'s header lists `--script`'s exit codes.
- **tblaunch is 16.0** (`--version --json` has `"version":"16.0"`, the exe's file version is 16.0.0.0), and
  `contractVersion` is 16. Nothing else changes.

### Version 15 (2026-10-20)

The Win32 declares move, from the refactor session (`plan/PLAN-refactor.md`; commits 9c1a9ec and 961eb51). **No change
to the contract.** Changes from version 14:

- **Internal, no change in behaviour:** the Win32 declares of tblaunch are Public in `src/shared/Sources/Win32.twin`
  under their API names (94 added, 20 already there); `Clock.twin` keeps its two, for `tests/rules`. Structs and
  `RegGetValueW`'s out parameters are passed by `VarPtr`. A module-private declare with the same name as a public one
  shadows it in its own module only. Checked against 14.0 with every check the same
  (`experiments/refactor/w2-*.log`, the list in `experiments/refactor/w2-checks-resume.md`).
- **tblaunch is 15.0** (`--version --json` has `"version":"15.0"`, the exe's file version is 15.0.0.0), and
  `contractVersion` is 15. Nothing else changes.

### Version 14 (2026-10-20)

The help rewrite and the exit code in `--json`, from the refactor session (`plan/PLAN-refactor.md`; the
tblaunch session reviewed both). Changes from version 13:

- **The usage text is one section per verb** (section 2). `tblaunch <verb> --help` and `tblaunch help <verb>` print that
  verb's section to standard output, exit 0; `tblaunch --help`, `-h` and `help` alone print an overview. In version 13
  each of them printed the whole text. `echo` and `versiontest` take `--help` as an argument of theirs. The text is the
  resource `Resources/HELP/usage.md`, laid out at 90 columns by `UsageText.twin`, and `tools/usage-check.mjs <exe>` checks
  every section. A caller that compares the usage text whole sees it change; the text is not a contract.
- **`help <name>` for a name with no section is exit 2**, `tblaunch: no help for <name>; tblaunch --help lists the verbs`
  on standard error. In version 13 `help` ignored what followed it and printed the whole text, exit 0.
- **No verb is exit 2, `tblaunch: no command given` and then the overview, on standard error. An unknown verb is exit 2,
  `tblaunch: unknown command <verb>` and then `tblaunch --help lists the verbs`, on standard error.** In version 13 both
  messages were followed by the whole usage text. Standard output is empty in both.
- **`ide`'s refusal of an unknown option** (2.8) names `usage: tblaunch ide [<project>] [<options>]; tblaunch ide --help
  lists them` on standard error, where version 13 printed the whole `ide` line. The exit code (2) and the empty
  standard output are as before; `ide --help` and `decode --help` print their own sections (2.8, 2.9).
- **`--json`'s `exit` is the exit code of tblaunch's process** (section 3.2), found by the refactor session's design
  review and settled by the tblaunch session. In version 13 it was the code from before `run --exe` ran the exe, so
  a `run --exe --json` that the process ended with 6 (the exe misbehaved) or 2 (no exe) had `exit` 0 or 3.
- **`failed` is true exactly when `exit` is 2 or more** (3.2). In version 13 it was missing for `run --exe`'s 6 and for a
  `run` that its run phase ended with 2, 3 or 4, and for a build's exit 5 it was written in the build's fields (3.3),
  after the run object's `exited`. It is now written once, in the run object, so **for a build's exit 5 `failed` comes
  before `exited` in the object** (the keys and values are the same; a caller that reads the JSON by key sees no
  change). `failed` does not mean that tblaunch failed: it is also true for 6 and 7.
- **Internal, no change in behaviour:** the debug-console store moved out of `Session.twin` into `ConsoleStore.twin`; the
  compile-done and build-log rules have offline tests (`tests/rules`) and read one clock (`Clock.twin`); Session's two
  crash timers are one; `tools/pack-stripped.mjs` keeps a project's `Resources` folder. Only one timing differs: the
  run timeout's start and the build and `compilerRun` phase times are taken after a whole console message has been
  stored, not as each of its lines is, so with one very large message they move by the time it takes to store the rest
  of that message.
- **tblaunch is 14.0** (`--version --json` has `"version":"14.0"`, the exe's file version is 14.0.0.0), and
  `contractVersion` is 14. Nothing else changes.

### Version 13 (2026-10-20)

`tblaunch ide --script`, the runner, built by the webview-ide session (`plan/PLAN-webview-ide.md` section 21) and
reviewed by the tblaunch session. Changes from version 12:

- **`ide --script <file.js> [--out <dir>] [--read <dir>]...`** (section 2.8), asked for by the owner (2026-10-18: the
  script runner lives inside tblaunch; test scripts are JavaScript in a hidden second WebView2). In version 12 the
  three are unknown options (exit 2). The run's exit code is the script's, with 3 and 4 for `--exit-after` and for the
  page's `Exit` first (2.8).
- **With `--script` the IDE's WebView2 gets `--force-device-scale-factor=1 --disable-lcd-text`.** Without it,
  nothing changes.
- **`--shot` with `--script` is refused** (exit 2).
- **The relay's event model** (the `ev` lines, 2.8): a followed compiler whose relay connections have all closed
  ends (`compilerEnded`) once it has exited, or after 5 s if it still runs; before, one still running was followed on
  with no end. A round whose compiler ends first never settles (a compiler killed after its compile was done, before
  the settle's quiet time, was reported settled), and a connection that opens again on the relay of a compiler that
  was done goes on to its settle.
- **`ide`'s compilers get a hidden console of their own** (2.8), as the shipped IDE starts them and as `compile`,
  `build` and `run` start the stub from version 12. In version 12 they had none (`CREATE_NO_WINDOW`): a program run
  with F5 saw no console window. stderr stays the NUL device.
- **The usage text** gains the three options on the `ide` line and three lines in its paragraph. A caller that
  compares the usage text whole sees it change.
- **The vendored WebView2 package** gains a `DevToolsProtocolResult` event (the protocol method's HRESULT); nothing
  that uses the package changes.
- **tblaunch is 13.0** (`--version --json` has `"version":"13.0"`, the exe's file version is 13.0.0.0), and
  `contractVersion` is 13. Nothing else changes.

### Version 12 (2026-10-19)

Native parity step 4 (`plan/PLAN-native-parity.md`), asked for by the owner: the docs tools can run a project's test cases
through tblaunch under the names and codes `tbrun --tests` uses. Changes from version 11:

- **`run --tests [--only <names>]`** (section 2.3), exit 7. In version 11, `--tests` and `--only` are unknown options (exit 2) on
  `run`, as on the other verbs, and exit 7 is not used. Without `--tests` nothing changes. `compile` and `build` still refuse
  both.
- **The input** is a project folder and, beyond tbrun, a packed `.twinproj` (the owner, decision 6 of the plan: the cases are
  found in the sources read in process with impexp's reader).
- **`--json`** has `run.tests`, `[{name, pass, detail[, timedOut]}]`, in place of the capture (section 2.3).
- **`tests-list <project>`** (section 2.5), a test verb.
- **Where tbrun and the plan differ, tbrun is followed:** a case's limit is `compilerRun`'s (tbrun's `--timeout` with `--tests`
  is its `--compiler-run-timeout`), the last line is `N of M case(s) failed.` with `case` when M is 1, a project with compile
  errors still judges its compile cases and ends with exit 7 or 0, never 1, and a project that asks for LLVM is checked against
  the licence as `run` checks it.
- **A build line that holds `<` or `&` is now as the IDE shows it** (`Session.BuildOutput`): the plain-text conversion that
  turns HTML output into text is applied only to the output colour the page passes as HTML (15395562), as the page does,
  not to every line. In version 11 every compiler line before the Executing line went through it, so a `<...>` in a build
  message was dropped from `buildLog` and an `&amp;` in it decoded, where the IDE's console shows them as written.
- **The compiler stub has a console of its own, hidden** (section 6.1 step 5): `CREATE_NEW_CONSOLE` with `SW_HIDE`, as the
  IDE starts it, in place of `CREATE_NO_WINDOW`. It applies to `compile`, `build` and `run` (and so `--tests`). A program
  that runs in the compiler and uses its console (`GetConsoleWindow`, console resize events) now finds one; in version 11
  it found none. Nothing else is seen to change.
- **`tblaunch ide`: the relay decodes the compiler's traffic** and writes what it sees to the `--log` file and standard output
  as `ev <pid> ...` lines (section 2.8; stage 4b of the webview-ide work, by the webview-ide session). The relay's behaviour towards
  the page and the compiler is unchanged.
- **`--tests` takes the LLVM cache lease** (section 6.4) when LLVM may be used, as `run` does, and honours `--no-cache-server`
  and `--cache-threads`; the compiler never starts a cache server inside tblaunch's job for it.
- **tblaunch is 12.0** (`--version --json` has `"version":"12.0"`, the exe's file version is 12.0.0.0), and `contractVersion` is 12.

### Version 11 (2026-10-19)

`tblaunch ide`'s relay and `tblaunch decode`, built by the webview-ide session (`plan/PLAN-webview-ide.md` sections 15
to 18) and reviewed by the tblaunch session. Changes from version 10:

- **`tblaunch ide` relays the page's compiler traffic** (section 2.8), asked for by the owner (`plan/PLAN-webview-ide.md`
  section 12: tblaunch as the intermediary between the page and the compiler). In version 10 the page connects to the
  compiler directly; `--no-relay` gives that back.
- **`ide --no-relay` and `ide --wire <file>`** (section 2.8). In version 10 both are unknown options (exit 2).
  `--wire` was asked for with the relay, as its log in tbprobe's format.
- **`tblaunch decode <capture>`** (section 2.9), asked for by the owner (2026-10-18: "It would be useful to have log
  decoding command provided by `tblaunch` too"). In version 10, `decode` is an unknown command (exit 2).
- **The usage text** (`--help`, and after every refusal's message) gains `[--no-relay] [--wire <file>]` on the `ide`
  line, a `decode` line, and a paragraph on each. A caller that compares the usage text whole sees it change.
- **tblaunch is 11.0** (`--version --json` has `"version":"11.0"`, the exe's file version is 11.0.0.0), and
  `contractVersion` is 11. Nothing else changes: `compile`, `build`, `run`, `broker`, impexp's commands and their
  output are version 10's.

### Version 10 (2026-10-18)

Native parity steps 2 and 3 (`plan/PLAN-native-parity.md`): the docs tools can use tblaunch under the names and codes
tbrun uses. Changes from version 9:

- **`run --raw`** (section 2.3, 3.4). In version 9, `--raw` is an unknown option (exit 2) on `run` as on the other
  verbs; `compile` and `build` still refuse it. Without `--raw` nothing changes: `run.output` and the text output are
  version 9's byte for byte. With it, text mode stamps the first line of each console entry and `--json` adds `run.raw`.
- **`run` exits 2, not 3, when the compile never settles** (section 2.3, tbrun's code: its exit 3 is "no output"). The
  message is the same. `compile` and `build` still exit 3.
- **tblaunch is 10.0** (`--version --json` has `"version":"10.0"`, the exe's file version is 10.0.0.0), and
  `contractVersion` is 10. Nothing else changes.

### Version 9 (2026-10-18)

The `ide` verb, asked for by the owner (`plan/PLAN-webview-ide.md` section 12: tblaunch as a stand-alone UI test
machine for the IDE), built by the webview-ide session. Changes from version 8:

- **`tblaunch ide`** (section 2.8). In version 8, `ide` is an unknown command (exit 2).
- **tblaunch carries two packages:** a vendored copy of the install's WebView2 package (MIT), with its own project id
  and added CDP events, `CapturePreview` and `WindowCloseRequested`; and the WinNativeForms package. The stripped packs
  keep the package's `LICENCE.md` (`tools/pack-stripped.mjs --drop-md` keeps licence files).
- **Start-up costs about 6 ms more** (`echo`: win32 29 to 35 ms, win64 25 to 31 ms, medians of 30). A run that is not
  `ide` also loads `advapi32.dll` and `comctl32.dll`, and no WebView2 DLL.
- **Size:** `tblaunch.exe` grows from 1.53 to 2.48 MB, `tblaunch64.exe` from 2.34 to 3.69 MB, and the stripped packs
  from 677 to 945 KB.
- **tblaunch has a version, 9.0** (section 2), asked for by the owner: `<contract>.<n>`, `n` counting the installs
  within a contract, so contract 8's two installs are 8.0 and 8.1 in the changelog. `--help` opens with the line
  `tblaunch 9.0 (contract 9): compiles, builds and runs twinBASIC projects without the IDE`, before its `usage:`
  line (version 8's first line is `usage: tblaunch compile ...`); `--version --json` has `"version":"9.0"` after
  `contractVersion`; the exe's file version is 9.0.0.0 (version 8's is 1.0.0.0). `tblaunch --version` still prints the
  integer alone. `CHANGELOG.md` says what each version changed for users, back to 1.0; the stripped packs keep it.
- `contractVersion` is 9. Nothing else changes: `compile`, `build`, `run`, `broker`, impexp's commands and their output
  are version 8's.

### Version 8 (2026-10-18)

impexp in tblaunch, asked for by the owner (users asked for it): `tblaunch <arguments>` is `impexp <arguments>` for impexp's
commands (section 2.7), compiled from the docs repo's twinBASIC edition of impexp, not a copy. Changes from version 7:

- **`export`, `import`, `settings`, `licence`, `changelog`, `readme` and `--self-test`** are impexp's (section 2.7). In
  version 7 each is an unknown command (exit 2), except `settings`.
- **The test verb `settings` is now `read-settings`**, with the same output (section 2.5): `settings` is impexp's, which
  prints one project's `Settings` as stored. A caller of version 7's `settings` asks for `read-settings`.
- `contractVersion` is 8. Nothing else changes: `compile`, `build`, `run`, `broker` and their output are version 7's.

### Version 7 (2026-10-18)

The former item 7.3, agreed 2026-10-17 with `launcher-re 20` so that the `linux/` sub-project's
`linux/client/tbclient.py` can retire for tblaunch; ordered by the owner before native parity. Changes from version 6:

- **`--stub <command line>`** on `compile`, `build` and `run` (sections 2.1, 6.6): the command line is started in place
  of `"<stub>" --compiler=0`, `{stub}` expanded to the stub's path, nothing appended. `stubCommand` in `--json` (3.2).
  Version 6 has no such option (an unknown option, exit 2).
- **The compiler's standard error is read** (section 6.1, step 4; version 6 gave it NUL), by a thread of its own, so it
  never stalls the child; **`--child-stderr <file>`** writes all of it to a file (version 6: an unknown option).
- **`compiler`** in the run object (3.2): `{pid, exitCode, stderrBytes, stderrTail}`, and `stderrFile`.
- **A closed connection's message names the compiler's ending** (section 2.1): `(code 1006; the compiler exited with
  code 999; nothing on its standard error)` where version 6 had `(code 1006)`. The prefixes of the messages are
  unchanged, and so is every exit code. After a close tblaunch waits up to 1 s for the compiler to exit (it closes its
  connections as it ends, so the wait is short) and 200 ms for its standard error.
- **`phases`** in the run object (3.2, 5.2): `{from, to}` for each phase of section 2.6 reached.
- **R2 fixed** (section 5.1): only a stop event whose body has a `threadId` ends the wait. Version 6 ended it at the
  first stop event after the Executing line, which for a project that has a class is the bodiless
  `started_execution`/`stopped_execution` pair sent before the procedure runs: every such wrapped run (each
  `3-run-check` batch, `run --exe` of a project with tbrun's wrapper) ended at once with exit 5 and nothing printed.
  `--liveness off` is unchanged (version 5's waits).
- **No new exit code**, and nothing else changes without the new options. `contractVersion` is 7. The limits and their
  defaults are unchanged.

### Version 6 (2026-10-18)

Liveness increment 1 of `plan/PLAN-liveness.md` (R2, R6, R1), chosen by the owner: a compiler that has said it is done,
or crashed, is not waited for until a limit. Every rule is an event the compiler sends, not a heuristic. Changes from
version 5:

- **`--liveness on|off`** on `compile`, `build`, `run` and `--version` (default `on`; variable `TB_LIVENESS`; section
  2.6). With `off` every phase behaves as in version 5. Version 5 has no such option (an unknown option, exit 2).
- **R2**: in a `run`, the procedure's stop event after the Executing line ends the wait (version 5: the 8 s quiet
  period). **R6**: the Executing line must follow the build's success line within 2 s (version 5: 5 s after the build's
  own waits). **R1**: a crash line in the compiler's colour, read after the load, ends the stage 250 ms after the last
  output (version 5: the 2 s crash grace, or the socket drop about 0.85 s after the line). Section 5.1.
- **No new exit code.** The messages of a stage a rule ended keep their prefixes and add `(liveness rule Rn)`; R2's
  exit-5 message names the event in place of the quiet period, R6's says `2 s after the build's success line`, R1's
  compile message drops the `(the root connection closed ...)` suffix.
- **`liveness`** in the run object (3.2) when a rule ended a stage; **`"liveness":true|false`** in `--version --json`.
- `contractVersion` is 6. The limits and their defaults are unchanged.

### Version 5 (2026-10-18)

Asked for by the owner: a compiler that is not done in seconds is wedged and will not recover, and a sample run
takes seconds. Measured first (this repo's run checks of 2026-10-18, 4 lanes, BETA 1010): every clean batch's whole
trip through tblaunch, start to exe exit, took at most 6.4 s (median about 2.5 s), and one LLVM win32 run spent 78%
of its 43 minutes waiting out exe limits. The docs repo's `test/harness.json` takes the same values. Changes from
version 4:

- **The defaults are 10 s**: `load` 120 s to 10 s, `setup` 30 s to 10 s, `compile` 30 s to 10 s, `licence` 60 s to
  10 s, `build` 15 s to 10 s, `compilerRun` 60 s to 10 s, `exeRun` 60 s to 10 s. Unchanged: `handshake` 10 s,
  `compilerRunQuiet` 8 s. A caller that needs longer passes the option (section 2.6).

### Version 4 (2026-10-18)

Steps 0 and 1 of `plan/PLAN-native-parity.md`; asked for by the owner so that the docs tools can use tblaunch as an
engine under the names tbbuild and tbrun already use. Changes from version 3:

- **`--compiler-options <s>`** on `compile`, `build` and `run` (sections 2.1, 2.2, 6.5): any options string into
  `compiler.debugOptions` and `compiler.buildOptions`. **`--llvm` is `--compiler-options +llvm`**; both together are
  exit 2 (`--llvm and --compiler-options cannot be given together`). LLVM counts as on when the string has `+llvm` as a
  word, in any case. Version 3 has no such option (an unknown option, exit 2).
- **`--project-id <guid|auto>`** on `build` and `run`, opt-in (sections 2.2 and 6.5). Version 3 has none.
- **`run` refuses wider** (section 2.3): on a licence that is not Professional or Ultimate a `run` is refused (exit 2,
  before `doBuild`) when the project's own settings or a `[CompilerOptions(...)]` attribute name `+llvm`, as tbrun
  refuses; version 3 refused only `--llvm`. `build` is unchanged (tbbuild's rule: the option string only). The message
  of a refusal by `--llvm` is version 3's text; one by `--compiler-options` says `--compiler-options` in its place.
- **Internal, no behaviour change:** one option parser (`Opts.twin`) for the three verbs in place of one loop each.
  Every refusal text of the command line is version 3's verbatim (`phase2/np0-cli-table.mjs` runs 836 cases of
  verb x option x spelling against a version 3 build; the 66 that name a new option are the only ones not compared).
- **`--exe` reads at most 16 MB of the exe's output** (r30a; section 2.3): the first 8 MB and the last 8 MB, a note for
  the dropped middle. Before, a larger file ended tblaunch with `internal error in Main`; a normal sample's output is
  under 1 MB and reads the same.
- `contractVersion` is 4. `--help` documents the two options.

### Version 3 (2026-10-18)

Asked for in the r27a regression round's notes (tbRegExp's refusal `message` held one line ten times;
the RESUME queue, item 1). Changes from version 2:

- **A refusal `message` names each line once** (section 2.2): identical LLVM refusal lines are
  collapsed to their first occurrence, in order. Version 2 repeats a line once per occurrence.

### Version 2 (2026-10-17)

Built from the former items 7.0, 7.1 and 7.2; asked for by the owner and the docs session so that the
docs repo's tools and tblaunch share one rule for a build and one set of timeouts (the docs repo's
`test/harness.md` and `test/harness.json`). Changes from version 1:

- **The version is reported**: `tblaunch --version` (one line, or with `--json` the version and the
  effective timeouts), and `contractVersion` and `timeouts` at the top of every `--json` object. A
  caller that reads no `contractVersion` is talking to a version 1 build.
- **An LLVM refusal anywhere fails the build** (section 2.2). Version 1 exits 0 from `build --llvm`
  when the exe was written, and `run` classes such a line as `run.compilerRun` / `run.buildLogFailure`
  (exit 2). Version 2: exit 5, the lines in `message`, also for `run` without `--exe`; `run --exe`
  runs no exe after it. `run.compilerRun` keeps the runtime failures (a failure line after Executing
  that is not an LLVM refusal).
- **`--harness <file>`, per-phase options and variables** (section 2.6): `--compile-timeout`,
  `--build-timeout`, `--compiler-run-timeout`, `--compiler-run-quiet`, `--exe-run-timeout`,
  `TB_COMPILE_TIMEOUT` and the other four; seconds, decimals allowed. `--timeout` stays (alias of
  `--compile-timeout`) and `--run-timeout` stays (alias of both run timeouts); **`--quiet <ms>` is
  removed** (unknown option, exit 2).
- **The defaults changed** to the file's: compile 60 s to 30 s, build 120 s to 15 s, compilerRun 120 s to
  60 s, compilerRunQuiet 2500 ms to 8 s, exeRun 120 s to 60 s. A caller that relied on a longer wait
  passes the option. The `build` limit now covers the whole build from `doBuild` sent: version 1's extra
  waits for push 236 (3 s) and for the Executing line (5 s) came after its 120 s and added to it, now
  they count against it.
- Unchanged: `handshake` 10 s, `load` 120 s, `setup` 30 s, `licence` 60 s (now settable only in the file).

### Version 1 (2026-10-17)

The contract as the installed build (`out/launcher/tblaunch.exe`, BETA 1010 floor) implemented it
before version 2: sections 1 to 6 as they then stood. It is the first entry, so it changes nothing from an earlier one.
Asked for by the owner, so that the docs repo's tools and the `linux/` sub-project have one
committed statement to rely on in place of scattered notes. It has no `--version`, no
`contractVersion`, no `--harness`, no `--stub`, no per-phase timeout options, no `compiler` object
in the JSON, no `--compiler-options`, `--tests`, `--project-id` or `--raw`, and an LLVM refusal
line does not fail a build that wrote its file. Sections 1 to 6 describe version 8; the Version 8, 7, 6, 5, 4, 3 and 2 lists above
say what differs for a version 1 build (its timeouts were compile 60 s, build 120 s, compilerRun 120 s,
compilerRunQuiet 2500 ms, exeRun 120 s, set by `--timeout`, `--run-timeout` and `--quiet <ms>`).
