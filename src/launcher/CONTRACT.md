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

A beta not in the checked list (995, 997, 1005, 1007, 1010; `CompilerVersion.CHECKED_BETAS`) is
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
tblaunch --version [--json] [--harness <file>] [per-phase timeout options]
```

`tblaunch --version` prints the contract version (section 2.6, the integer in the Versions section's
newest entry) alone on one line of standard output, exit 0. With `--json` it prints
`{"contractVersion":N,"timeouts":{...}}` instead, `timeouts` being the effective timeouts of section 5 in
seconds (the built-in defaults when no `--harness`, variable or option is given). The same two fields are at
the top level of every `--json` object (section 3.1), so a caller written against one version can tell
which it is talking to and refuse, or take the older behaviour, when it differs. A version 1 build
prints no version (`--version` is an unknown verb there: exit 2). Source: `Harness.twin`.

Rules for every verb:

- An option is `--name value` or `--name=value`. A value that starts with `-` must use the `=`
  form. An empty value is refused. A repeated option: the last one is used.
- An unknown option, a second project argument, or a missing project is exit 2 with a message on
  standard error starting `tblaunch: `. Nothing is printed on standard output then.
- `--help` or `-h` anywhere after a verb prints the whole usage text to standard output, exit 0.
- No verb: usage on standard error, exit 2. An unknown verb: exit 2.
- An error nothing handles ends the run with exit 2 and the message on standard error, never in a
  box (`Guard.twin`); the compiler and the work folder are put away first.
- `<project>` is a packed `.twinproj` file, or an exported project folder (the folder that holds
  `Settings`). A folder is packed in memory as `impexp import` packs it and loaded as if it were
  the file `<parent of the folder>\<folder name>.twinproj`; the folder is never written.
  A `tBLaunch.json` in the folder, `{"include":[[input, path-in-project], ...]}`, names extra
  files to pack (inputs relative to the JSON; the JSON itself is not packed). Any refusal of it
  is exit 2 before a compiler starts.

### 2.1 `compile <project>`

Compiles with no IDE. Source: `CompileCmd.twin`, `Session.twin`.

| Option | Value | Default | Meaning |
|---|---|---|---|
| `--arch` | `win32` \| `win64` | `win32` | selects the compiler stub (see 6.1) |
| `--ide` | path | see 1 | the install's `twinBASIC.exe` |
| `--json` | none | off | one line of JSON in place of the text (section 3) |
| `--community` | none | off | PreInitialize is sent an empty licence key (section 6.2) |
| `--compile-timeout` | seconds, decimals allowed | 30 | the compile wait (section 5, stage `compile`). `--timeout` is an alias. This and the other per-phase options, the variables and `--harness` are section 2.6 |
| `--compiler-options` | string | none | sets `compiler.debugOptions` and `compiler.buildOptions` to the string, replacing the project's values (section 6.5). tbrun's option and spelling. `compile` takes it though it builds nothing, and checks no licence |
| `--harness` | file | none | reads the shared harness file (section 2.6) |
| `--trace` | file | none | writes every socket event with its time; a test aid; neither key is in it |
| `--import` | none | off | with a folder: writes the packed project to `<parent>\<folder name>.twinproj` before any compiler starts. An identical file there is left; a different one is exit 2 unless `--overwrite` |
| `--overwrite` | none | off | needs `--import`, else exit 2. With a `.twinproj`, `--import` and `--overwrite` write nothing |

Text output on standard output: the diagnostic rows, one per line; then
`--- E error(s), W warning(s), H hint(s), I info`; then
`compile done: X ms after the launch, Y ms after the start`. On standard error: the failure
message as `tblaunch: <message>`, then each note as `tblaunch: note: <note>`.

Exit codes (tbbuild's):

| Code | Meaning |
|---|---|
| 0 | compiled, no errors (warnings allowed) |
| 1 | the project has errors |
| 2 | harness failure or refusal: bad command line, no install, unusable project, version gate, the compiler gave no answer (load stage 10 s, setup stage 10 s), a connection failed |
| 3 | the compile never settled within `--compile-timeout` |
| 4 | the compiler crashed (a `NATIVE EXCEPTION` line on the debugger channel, or its connections closed) |

### 2.2 `build <project>`

Compiles as `compile` does and, when there are no errors (a warning does not stop it), builds as
the IDE's Build button does. Source: `BuildCmd.twin`, `Session.RunBuild`, `Session.FinishBuild`.
It takes every `compile` option, and:

| Option | Value | Default | Meaning |
|---|---|---|---|
| `--out` | folder | the project's settings | sets `project.buildPath` to `<folder>\${ProjectName}_${Architecture}.${FileExtension}` in the settings the compiler hands over (root push 243, answered with request 24). The folder is created when missing (its parent must exist). The project file is never written |
| `--no-register` | none | off | sets `project.dllRegisterAfterBuild` false the same way, so an ActiveX project is not registered by its build |
| `--llvm` | none | off | shorthand for `--compiler-options +llvm`. Given together with `--compiler-options`: exit 2, `--llvm and --compiler-options cannot be given together` (tbrun's wording), before anything starts |
| `--compiler-options` | string | none | as for `compile` (above), and the options decide LLVM: **LLVM is on when the string has `+llvm` as a word, in any case** (the character after it is not a letter, a digit or `_`; tbrun's `/\+llvm\b/i`). Then the build is refused with exit 2 before `doBuild` unless the licence is Professional or Ultimate (`licenceResult` 4 or 2); the licence is never changed. The message names the option given, `--llvm` or `--compiler-options`. `build` refuses only for the option string; `run` also for the project (section 2.3) |
| `--project-id` | `<guid>` \| `auto` | none | sets `project.id` to a GUID in the same answer (section 6.5), so that builds of copies of one project made at the same time each have an id of their own (the filed defect `concurrent-builds-shared-temp`). A GUID is taken with or without braces, in any case, and sent braced in capitals; `auto` is a new random one (`CoCreateGuid`) for each process. Anything else: exit 2, `--project-id is a GUID such as {...}, or auto, not <value>`. Without it the project keeps its own id. Not on `compile` (an unknown option there) |
| `--no-cache-server` | none | off | leave the LLVM cache server to the compiler (section 6.4) |
| `--cache-threads` | number | 1 | the cache server's `--threads` |
| `--build-timeout` | seconds, decimals allowed | 15 | the whole build, from `doBuild` sent (section 5, stage `build`; section 2.6) |

The build is asked for only after the licence result is known (section 5, stage `licence`).
A `[RunAfterBuild]` procedure is not waited for by `build`. (`compile` has no `--llvm`: it is an unknown option there.)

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
(`Session.IsFailureLine`). A build that has written its file is exit 0 even when such a line is in its log
(for `run`, `run.buildLogFailure` and `run.compilerRun`, section 3.4).

### 2.3 `run <tree|project>`

Builds as `build` does, then waits for the project's `[RunAfterBuild]` procedure and reports what
it wrote to the DEBUG CONSOLE (`Debug.Cls` empties the capture). Source: `RunCmd.twin`,
`Session.RunWait`, `Session.RunFinish`, `ExeRun.twin`. It takes every `build` option, and the
**LLVM licence refusal is wider than `build`'s, as tbrun's `usesLlvm` is wider than tbbuild's**: besides the
option string, `run` is refused (exit 2, before `doBuild`, on a licence that is not Professional or Ultimate,
the message `... so a run of a project that asks for LLVM would run with the default compiler ...`) when the
project asks for LLVM itself: `+llvm` as a word in its settings text, or in the argument of a
`[CompilerOptions("...")]` attribute line of its sources (`CacheServer.ScanProject`, `ProjectAsksLlvm`; read
even with `--no-cache-server`). A settings text or an attribute that holds `llvm` without `+llvm` does not count.
`build` and `compile` do not refuse for the project. It also takes:

| Option | Value | Default | Meaning |
|---|---|---|---|
| `--compiler-run-timeout` | seconds, decimals allowed | 60 | the longest wait for the procedure, counted from its `[BUILD] Executing '...'` line (stage `compilerRun`) |
| `--compiler-run-quiet` | seconds, decimals allowed (0 allowed) | 8 | the capture is complete after this long with no output (stage `compilerRunQuiet`) |
| `--exe-run-timeout` | seconds, decimals allowed | 60 | with `--exe`, the longest life of the exe (stage `exeRun`) |
| `--run-timeout` | seconds | | an alias of `--compiler-run-timeout` and `--exe-run-timeout` both. `--quiet <ms>` of version 1 is gone: it is an unknown option (exit 2) |
| `--max-output` | lines, 1 to 2000000 | 200000 | the most lines kept (and 16 million characters); past it the run ends as a timeout does, `truncated` and `droppedLines` say so, exit 5 |
| `--sentinel` | line | `[tbrun] the probe returned` | the line the project prints when its procedure returns |
| `--no-wrap` | none | off | do not add tbrun's wrapper to the packed copy of a folder |
| `--expect-sentinel` | none | off | a missing sentinel is exit 5 |
| `--exe` | none | off | also run the exe the build wrote (below) |
| `--print-sink` | none | off | needs `--exe`, else exit 2. Adds a predeclared class `TbRun` that implements `VB.IVBPrint` (so `TbRun.Print` does the statements layout; `Out`, `Cls` and `tbrun_InIDE` as well) and sets `overrideSymbol *VB` on the VB reference in the packed copy of `Settings` |

A project folder is wrapped as tbrun wraps a probe, in the packed copy only; the wrapper prints
the sentinel when the probe's Sub returns, and a missing sentinel is then exit 5. A packed
file is not rewritten; with `--no-wrap`, a `--sentinel`, or a file, the sentinel is expected only
with `--expect-sentinel`.

The wait ends at the first of: the sentinel line, `--compiler-run-quiet` seconds with no output
(counted from the Executing line or the last output), `--compiler-run-timeout` seconds after the
Executing line, the `--max-output` cap, a crash. The Executing line is waited for up to 5 s after
the build, and that wait counts against the build limit (section 5); without one the result is
exit 3.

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
| 2 | refused or failed: a failed build (an LLVM refusal is 5), a failure line of the compiler's own run other than an LLVM refusal, `--exe` with no exe; the version gate |
| 3 | no output: the procedure did not start, or printed nothing after its last `Debug.Cls` (becomes 0 with `--exe` once the exe has run) |
| 4 | the compiler crashed |
| 5 | the procedure ended before it returned (a missing expected sentinel), the capture was truncated, or the build failed with an LLVM refusal anywhere in the console (section 2.2; any other failed build is 2) |
| 6 | `--exe` only: the exe exited with a code other than 0, faulted, opened a box, or was still running at `--exe-run-timeout`. Given only when the run itself gave 0 |
| 7 | not used (reserved for `--tests`, section 7.5) |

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
| `spawn <project> [--arch] [--ide] [--hold <ms>]` | starts the stub, prints `{"stub","pid","port","ms"}` (CreateProcess to the 42 handshake bytes), ends it. Exit 0, 1 could not start or gave no handshake in 10 s, 2 refused (version gate included) |
| `settings <file-or-folder>...` | prints each project's `Settings` as JSON lines `{"file","dep","laa","settings"}` or `{"file","error"}`; exit 2 if any failed |
| `pack <folder> <file>` | writes the container `compile` would load; the file must not exist; prints `{"bytes","ms"}` |
| `echo [<arg>...] [--exit <n>]` | prints its arguments; exits with `--exit` |
| `wstest <ws-url> ...` | exercises the WebSocket client against an echo server; exit 0, 1, 2, 3 |
| `wsexit <project> ...` | starts the compiler, sends request 9 (Shutdown), prints the times; exit 0 if the compiler exited with 0 |
| `errtest <main\|raise\|wndproc\|timer\|timer-bare\|compile>` | exercises the handling of an unhandled error in the named place |
| `versiontest <thread name>...` | exercises the reading of a version from a compiler thread name |

### 2.6 Shared harness settings and per-phase options

Applies to `compile`, `build`, `run` and `--version` through one option table, `Harness.TakeOption`. The settings are those of the docs repo's
`test/harness.json`, whose format, stages and values are `test/harness.md`; tblaunch reads the timeouts.

- **`--harness <file>`** reads the file. tblaunch refuses it (exit 2, before a compiler starts) when
  it has no `version`, a `version` greater than 1 (the version this tblaunch reads) or that is not a
  whole number from 1, a top-level key other than `version`, `exclusions` and `timeouts`, a key of
  `timeouts` other than the nine below and `projectOpen`, or a timeout that is not a number in range.
  `exclusions` (its inside is not read) and `projectOpen` are known and ignored: they are the
  documentation tools'. Without `--harness` the built-in defaults apply; they are kept equal to the
  file's (`phase2/harness-defaults-check.mjs` compares them with the file on the docs repo's
  `staging` and exits 1 on a difference).
- **Per-phase options and variables**, in seconds, decimals allowed (`0.25`; at least 0.001, at most
  999999; `compilerRunQuiet` may be 0). The value of a phase is, in this order of precedence: its
  option, its variable, the file's `timeouts` entry, the built-in default. An empty variable is unset.

  | Phase | Option | Variable | Default |
  |---|---|---|---|
  | `handshake`, `load`, `setup`, `licence` | none | none | 10, 120, 30, 60 |
  | `compile` | `--compile-timeout` | `TB_COMPILE_TIMEOUT` | 30 |
  | `build` | `--build-timeout` | `TB_BUILD_TIMEOUT` | 15 |
  | `compilerRun` | `--compiler-run-timeout` | `TB_COMPILER_RUN_TIMEOUT` | 60 |
  | `compilerRunQuiet` | `--compiler-run-quiet` | `TB_COMPILER_RUN_QUIET` | 8 |
  | `exeRun` | `--exe-run-timeout` | `TB_EXE_RUN_TIMEOUT` | 60 |

  `--timeout` is an alias of `--compile-timeout`; `--run-timeout` is an alias of `--compiler-run-timeout`
  and `--exe-run-timeout` both. A repeated option, or an alias and its option: the last one is used.
  An option or variable that is not a number in range is exit 2.
- The effective values are in `--version --json` and in every `--json` object's `timeouts` (3.1).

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
| `contractVersion` | number | the contract version of this build (the integer `--version` prints): 4. A version 1 build has no such field |
| `timeouts` | object | the effective timeouts of section 2.6, in seconds, keyed by the phase names: `{handshake, load, setup, compile, licence, build, compilerRun, compilerRunQuiet, exeRun}` |
| `project` | string | the project argument as a full path |
| `runs` | array | one object (3.2) |

### 3.2 The run object (`compile`, and the base of `build` and `run`)

| Field | Type | Meaning |
|---|---|---|
| `run` | number | always 1 |
| `exit` | number | the exit code |
| `message` | string \| null | the failure message; null when none |
| `stub` | string \| null | the stub chosen, e.g. `twinBASIC_win32_noDEP` |
| `settings` | object | `{depAware, largeAddressAware}` booleans read from the project's settings |
| `compilerPid`, `rootPort` | number | when a compiler was started |
| `compilerVersion` | string \| null | `0.15.1010`; null if not read |
| `ports` | object | when Initialize was answered: `{fs, debugger, language, formImage, liveBackup}` |
| `projectInfo` | object | when the project loaded: `{name, version, visibility}` |
| `buildPath` | string | when the compiler handed over its settings |
| `sources` | string[] | when the file tree was read: the source files' paths |
| `fileCount` | number | when the file tree was read |
| `compilationStarts` | array | the ids of the `compilationStarted` events, in order |
| `sourcesPublished` | number | when the compile finished |
| `rows` | string[] | when the compile finished: the diagnostic rows, as tbbuild prints them |
| `counts` | number[4] | when the compile finished: errors, warnings, hints, info |
| `stageMarks` | array | `[{stage, ms, at}]`: for each stage of the table in `Session.StageJson`, its duration and its end from the launch (null when a mark was not reached). Stages: launch to the 42-byte handshake; root connect; PreInitialize; Initialize; LoadProject (incl. packages), with a line for the packages' first request to last reply; AllProjectsLoaded; fs/language/debugger connect; fs tree; StartCompiler to compile done; three totals (from the launch, from the start, from the handshake, to compile done) |
| `marks` | array | `[{name, ms}]`, `ms` from the start of the command, at most 31. Names, in the order they occur: `settings read, stub chosen`, `launch`, `handshake`, `root connected`, `PreInit reply`, `Initialize reply`, `LoadProject reply`, `AllProjectsLoaded reply`, `fs, language, debugger connected`, `StartCompiler reply`, `fs tree read`, `StartCompiler sent`, `compile done`, `licence result`, `doBuild sent`, `doBuild reply` (when the reply came), `build done`, `run done` |
| `pkg` | object | `{n, bytes, firstPushToLastReplyMs}`: the packages the compiler asked for |
| `language` | object | `{keys, chars, bytes, fnv1a}` of the language JSON sent |
| `licenceResult` | number | when known: the result of root push 250, or 0 decided locally. 4 Professional, 2 Ultimate, 1 Personal, any other value Community |
| `licenceLocal` | true | when no push 250 was waited for (empty or short key, or `--community`) |
| `notes` | string[] | observations that are not failures (unchecked beta, `--community`, no key, no broker desktop, a project not wrapped, ...) |
| `dialogs` | array | always `[]` (there is no IDE page to open a box) |
| `leftover` | string[] | text received after the last expected message: zero or one string |
| `failed` | true | when the run failed with exit 2 or more |
| `exited` | object | when the compiler exited: `{code}`, the raw exit code |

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
| `failed` | true | also for exit 5 |

### 3.4 Added by `run`

`run` (object):

| Field | Type | Meaning |
|---|---|---|
| `output` | string[] | the capture: the console after the last `Debug.Cls`, blank ends trimmed, the sentinel line removed |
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

`exe` (object or null; present with `--exe`, null if the exe did not run):
`{file, started, exitCode, timedOut, dialogs: [{title, text}], fault: {code, module, offset} | null, lines}`.
`exitCode` is null when the exe timed out; `lines` are the lines written through `TbRun`.

### 3.5 `cacheServer`

`{pipe, state, pid, inJob, breakaway, outsideJob, threads}` and, when set, `route`, `lock`,
`anchored` (state `started` only), `anchorWhy`, `why`. `state` is `found`, `started`, `none`,
`unknown-pipe`, `off` or `not-needed`. The meaning of each is in `tools/llvm-cache/README.md`.

## 4. What is on which stream

| Stream | Content |
|---|---|
| standard output | the result: text (2.1 to 2.3) or the one JSON line |
| standard error | `tblaunch: <message>` for a refusal or a failure; `tblaunch: note: <note>` for notes (text mode); the `--exe` note; a truncation notice; no-broker notice |
| the compiler's own standard error | not read: it is the NUL device (section 6.1). See 7.3 |

## 5. Phases and timeouts

Each stage runs between two events. The stage names are those of the docs repo's `test/harness.md`
(`handshake`, `load`, `setup`, `compile`, `licence`, `build`, `compilerRun`, `compilerRunQuiet`,
`exeRun`), which also holds the agreed values. The limits are those of section 2.6: the default
below, replaced by the `--harness` file, then a variable, then an option. Where the events differ
from that page, section 8 lists it.

| Stage | From | To | Default | Set by | On expiry |
|---|---|---|---|---|---|
| handshake | `CreateProcessW` of the stub | its 42 handshake bytes on standard output | 10 s | file | exit 2 |
| load | the handshake (the root socket is connected next, where the clock starts; see Open) | the reply to AllProjectsLoaded on the root channel (PreInitialize, Initialize, LoadProject and its packages fall in it) | 10 s | file | exit 2, "no answer from the compiler within 10 s" |
| setup | that reply | StartCompiler's reply (fs, language and debugger sockets, the file tree) | 10 s | file | exit 2 |
| compile | StartCompiler's reply | every source file has published diagnostics since the latest `compilationStarted`; then the settle | 10 s | `--compile-timeout` (`--timeout`), `TB_COMPILE_TIMEOUT`, file | exit 3, or 4 if a crash line was seen |
| settle | the compile's end, or the latest late publish | 150 ms with no further publish (`SETTLE_MS`), at most 20 rounds | 150 ms | fixed | none: the rows are the latest of each file |
| licence | the compile ended with no errors and a build is asked for | root push 250 | 10 s | file | exit 5, no build asked for |
| build | `doBuild` sent | the whole build: the doBuild reply or push 236 or, for a run, the Executing line; **and the waits below, which count against the same clock** | 10 s | `--build-timeout`, `TB_BUILD_TIMEOUT`, file | exit 5 |
| (inside build's limit) | a successful doBuild reply | push 236 | up to 3 s (`PUSH_WAIT_MS`), less what the limit has left | fixed | the build ends; the log decides |
| (inside build's limit) | push 236 with no reply, for `build` | more console lines | 250 ms (`PUSH_SETTLE_MS`), less what the limit has left | fixed | the build ends |
| (inside build's limit) | the build's success line, for `run` | the Executing line | up to 5 s (`EXEC_START_MS`), less what the limit has left | fixed | exit 3 |
| compilerRun | the Executing line | the sentinel, or the quiet period, or the cap | 10 s | `--compiler-run-timeout` (`--run-timeout`), `TB_COMPILER_RUN_TIMEOUT`, file | `timedOut`, the capture is kept |
| compilerRunQuiet | the Executing line or the last output | no further output | 8 s | `--compiler-run-quiet`, `TB_COMPILER_RUN_QUIET`, file | the capture is taken as ended |
| exeRun | the exe starts | it exits | 10 s | `--exe-run-timeout` (`--run-timeout`), `TB_EXE_RUN_TIMEOUT`, file | the job is terminated, exit 6 |

Fixed internal waits, not options: the crash grace after a `NATIVE EXCEPTION` line (2 s,
`CRASH_GRACE_MS`), the wait for the compiler to exit after Shutdown (5 s, `EXIT_WAIT_MS`), the
wait for the job to be empty (5 s, `Proc.JOB_EMPTY_TIMEOUT_MS`), the cache server's appearance
(3 s) and its start lock (60 s), the run's poll slice (100 ms), the exe's wait step (150 ms) and
fault-record retries (6 times 250 ms).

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
   stub's standard output; the NUL device is its standard input and standard error.
5. `"<install>\bin\<stub>.exe" --compiler=0` is started with `<install>\bin` as its current
   folder and the flags `CREATE_SUSPENDED`, `NORMAL_PRIORITY_CLASS`, `CREATE_NO_WINDOW`, assigned
   to the job, then resumed.
6. The handshake: the first 42 bytes of the pipe (read overlapped, waiting on the read and the
   stub's process handle together): a little-endian DWORD, the root channel's port, then a
   38-character braced GUID, the key every channel's URL carries. The key lets whoever holds it
   command the compiler: **it is never printed**, nor written to the trace or the JSON. What the
   stub writes after the 42 bytes (its banner) is left in the pipe.
7. The channels are `ws://127.0.0.1:<port>/<key>/root`, then `fs`, `language`, `debugger` on the
   ports Initialize returns. The message sequence is the IDE page's (`PROTOCOL-verified.md`,
   `PROTOCOL-client.md`).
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
server is registered before `doBuild` (`CacheServer.Ensure`): a registered server is used; else
one is started outside this process's job with `--keepalive=0` so that another tblaunch's build
does not lose it when this process ends. Through `CreateProcessW` it has no console window; through
WMI (the route from inside a job that allows no breakaway, as under the test tools) it is made on
the interactive desktop, minimized and not activated (`SW_SHOWMINNOACTIVE`). The contract is `tools/llvm-cache/README.md`; this
program follows it and changes with it. `--no-cache-server` turns it off (the compiler then starts
a server inside its job); `--cache-threads` is the server's `--threads`. The JSON field is 3.5.

### 6.5 The compiler's settings (root push 243)

The compiler asks for the project's settings once, as the IDE page's "massage settings" hook (root push 243:
`[i32 flags][settings JSON]`), and uses what it is answered (request 24). Without `--out`, `--no-register`,
`--compiler-options`, `--llvm` and `--project-id` the answer is empty and the project keeps its own. With any of
them the settings come back with: `project.buildPath` (`--out`), `project.dllRegisterAfterBuild` false
(`--no-register`), `compiler.debugOptions` and `compiler.buildOptions` both set to the options string
(`--compiler-options`, or `+llvm` for `--llvm`) and `project.id` (`--project-id`); a key the settings lack goes
at the end. The project file is never written. **The options reach the compile of a `[RunAfterBuild]` run**, not
only the build: checked on BETA 1010 with `phase3/np1-probe`, whose procedure prints how many times
`Debug.Assert`'s condition was evaluated, 1 with the default compiler and 0 with LLVM (`+llvm` in
`debugOptions`), through this answer alone, with no override passed to `loadProjectFromMemory` (request 2);
tbrun gives the same counts on the same tree.

## 7. Agreed, not yet implemented

Nothing in this section is in `out/launcher/tblaunch.exe`. Each item is marked **not built**.
**Each item raises the contract version when it is built** and gets an entry under Versions;
the item then moves into sections 1 to 6. (7.0 to 7.2 were built as version 2 and moved; the
numbers 7.3 to 7.5 are kept, since other notes refer to them.)

### 7.3 For `launcher-re 20` (the `linux/` sub-project) (not built)

Agreed 2026-10-17 so that `linux/client/tbclient.py` can retire for tblaunch. The order is the owner's.

- **A. `--stub "<command line>"`.** Replaces only the stub exe and `--compiler=0`. The stdout pipe,
  the suspended start, the job (a debugger ends with tblaunch), the 42-byte handshake read and the
  version gate on `--ide`'s DLL stay. Uses: their own DLL hosts, a debugger (cdb/gdb), and
  `wsl.exe ... lhost.py` driving a compiler hosted under peload in WSL 2 (127.0.0.1 forwarded).
- **B. The compiler's ending.** `--json` gains `compiler: {pid, exitCode (the raw DWORD), stderrTail (last 4 KB)}`;
  `--child-stderr <file>` writes all of its standard error; the "root connection closed" message
  names the exit code and the tail's last line. Standard error is drained concurrently with the
  handshake and the run, so a full pipe never stalls the child.
- **C. Phase marks.** The pid (with B) and `--json` marks named by the phases of section 2.6 (the
  names `handshake`, `load`, `setup`, `compile`, `licence`, `build`, `compilerRun`, `compilerRunQuiet`,
  `exeRun`). The `linux/` session is told when the timeouts are final.

### 7.4 Rule for notes

Each item above becomes a statement of section 2 or 3 in the same change that builds it, and
leaves this section.

### 7.5 Native parity with tbbuild and tbrun (not built)

Plan: `plan/PLAN-native-parity.md` (steps 0 to 6, the regression set at its end); the owner's
decisions at its top apply: no `--settle-quiet` (a compile that never publishes stays exit 3), no
`--shape` (tblaunch's JSON is the contract and the docs tools build their own result objects from
it). Still planned there, under the names tbbuild and tbrun use:

| Item | Meaning |
|---|---|
| `--tests`, `--only <names>`, exit 7 | run each `[TestCase]` as tbrun `--tests` does; exit 7 when a case failed |
| `crashFiles` | the files the compiler was parsing when it crashed, in the JSON, named as tbbuild names them |
| `--raw` | keep the console's timestamp column (the debugger channel does carry `time`) |
| the exit of an unsettled `run` | aligned with tbrun's |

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

## 9. Editing rule

This file is edited by the tblaunch session only. Anyone else proposes a change by message to that
session; the owner settles a disagreement. A change to a verb, an option, an exit code, a JSON field
or a phase value is made here in the same commit as the code, and gets an entry under Versions.

## Versions

More than one version of the contract can be in use at once: an older tblaunch build, or a tool
written against it, beside the newest. So this file documents every version still in use:

- sections 1 to 6 describe the **newest** version (until a version is built, the one below);
- each entry here says what its version changed from the one before, who asked for it and why, so
  that a caller written against an older tblaunch can tell what that version lacks;
- an entry is removed only when no tool uses that version any more, and the removal is noted here.

The version is the contract version that tblaunch reports (`--version`, `contractVersion`, section 2).
A build that reports none is version 1. The newest is 5.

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
line does not fail a build that wrote its file. Sections 1 to 6 describe version 4; the Version 4, 3 and 2 lists above
say what differs for a version 1 build (its timeouts were compile 60 s, build 120 s, compilerRun 120 s,
compilerRunQuiet 2500 ms, exeRun 120 s, set by `--timeout`, `--run-timeout` and `--quiet <ms>`).
