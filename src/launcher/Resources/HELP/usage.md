# tblaunch's usage text

This file is a resource of tblaunch (Resources/HELP/usage.md, read by UsageText.twin). `tblaunch --help` prints
the `tblaunch` section, and `tblaunch <verb> --help` or `tblaunch help <verb>` the verb's; each starts with the line
naming tblaunch's version. Everything before the first section is these notes, and is never printed.

The format, which UsageText.twin lays out at 90 characters:

- `## <name>` starts a section: a verb, `tblaunch` for the overview, `--version` for that option.
- Lines that follow each other are one paragraph, wrapped when printed; a blank line ends it.
- A line starting `- ` is a list entry: its term is the rest of the line, and the lines after it indented by two
  spaces are its text. The texts of one list start in one column, after the longest term (at most 26 characters;
  the text of a longer term starts on the line below).
- Lines between two lines of three backticks are printed as they are, at most 90 characters each.
- `{version}` and `{contract}` are tblaunch's version and contract version.

CONTRACT.md is the full description of every verb, option, exit code and --json field; this text says what a person
at a command line needs, and points there for the rest.

## tblaunch

```
usage: tblaunch <verb> [<arguments>] [<options>]
       tblaunch <verb> --help         the verb's arguments, options and exit codes
       tblaunch help <verb>           the same
       tblaunch --version [--json]    the contract version (tblaunch --version --help)
```

tblaunch starts the install's own compiler and plays the IDE page's part, so that nothing else is needed; it can
also show the install's IDE page in a window of its own.

Compiling and running:

- compile <project>
  compiles the project and prints its diagnostics
- build <project>
  compiles the project, then builds it as the IDE's Build button does
- run <project>
  builds the project, then prints what its [RunAfterBuild] procedure wrote; with --tests, runs the project's own
  test cases instead
- ide [<project>]
  shows the install's IDE page in a window of tblaunch's
- serve
  keeps a project open for a tool, which sends edits, builds and runs on standard input

<project> is a packed .twinproj file or an exported project folder (a tree), the folder that holds Settings:
compile, build, run and ide all take either. compile, build and run pack a folder in memory as impexp import packs
it, and never write to it; ide writes each save back into the folder (tblaunch help ide).

Project files, impexp's commands (each has impexp's own --help):

- export <project> <folder>
  unpacks a .twinproj or .twinpack into a folder
- import <project> <folder>
  packs a folder into a project file
- settings <project>
  prints the project's Settings; licence, changelog and readme print its LICENCE.md, CHANGELOG.md and README.md
- --self-test
  runs impexp's own tests

The private-desktop broker (it has its own --help):

- broker [<command>]
  starts, stops or reports on the broker, the same program as tbbroker.exe: it hands out desktops, slots and ports
  to tools that start programs out of sight

Test and diagnostic aids:

- spawn <project>
  starts the compiler and ends it, timing the start
- read-settings <file>...
  prints the Settings of projects, packages and project folders
- pack <folder> <file>
  writes the project file compile would load from a folder
- tests-list <project>
  prints the test cases run --tests finds, as one line of JSON
- decode <capture>
  prints a capture of the IDE's traffic, one message per line
- echo [<argument>...]
  prints its arguments
- wstest <ws-url>
  checks the WebSocket client against an echo server
- wsexit <project>
  starts the compiler and asks it to shut down
- errtest <place>
  checks the handling of an error nothing handles
- versiontest <name>...
  checks the reading of a version from a compiler thread's name
- rowordertest <file>
  checks the order of the rows of files that share a base name
- relayholdtest
  checks the relay's hold of a compiler message, with stand-ins for the page and the compiler

An error nothing handles ends the run with exit 2 and its message on standard error, never in a box. CONTRACT.md,
beside tblaunch's sources, describes every verb, option, exit code and --json field.

Exit codes:

- 0
  done
- 2
  a refused command line, or an input it names that cannot be used: no install, a file that is not a project, a
  folder with no Settings

Each verb's --help gives its other exit codes.

## compile

```
usage: tblaunch compile <project> [<options>]
```

Compiles the project with no IDE: starts the compiler stub the project's settings call for and plays the IDE page's
part over the compiler's WebSockets. Prints the rows and the counts as tbbuild does, or with --json one line of JSON
(CONTRACT.md section 3). The rows are in the problems panel's order, except that files sharing a base name (a package
embedded twice) are in the order of their full names, as tbbuild and tbrun list them.

<project> is a packed .twinproj file or an exported project folder, the folder that holds Settings. A folder is
packed in memory as impexp import packs it and loaded as if it were the file <parent>\<folder name>.twinproj, which
is never written (--import writes it); a later build puts its output where building that file would. The folder is
never written to. A tBLaunch.json in the folder, {"include":[["<input>","<path in the project>"]]}, packs the files
it names too (CONTRACT.md section 2).

The licence key is read from the registry and sent to the compiler, never printed. A compiler older than BETA 1010,
or one whose version cannot be read, is refused before any process starts (exit 2); --json gives the version as
compilerVersion, and a note says when the beta is not one this tblaunch was checked against (CONTRACT.md section 1).

Options:

- --arch win32|win64
  the compiler to start (default win32)
- --json
  prints one line of JSON in place of the rows
- --ide <twinBASIC.exe>
  the install; without it the TB_IDE variable, else the newest twinBASIC_IDE_BETA_<n> on the Desktop (1010 or later)
- --community
  runs as the Community edition: the compiler gets an empty licence key, as on a machine with none; the registry is
  only read, never changed
- --no-compiler-trace
  starts the compiler without TRACE-MODE: diagnostics come about 5% sooner, and a crash names no file in crashFiles
- --compiler-options <s>
  sets compiler.debugOptions and compiler.buildOptions to <s>, in place of the project's values (compile checks no
  licence; see build --help for LLVM)
- --compile-timeout <s>
  the limit on the compile, in seconds (default 20; alias --timeout)
- --harness <file>
  reads the phases' limits from the file (the docs repo's test/harness.json format, version 1 or 2; a missing or
  newer version, or an unknown key, is exit 2)
- --package <name>
  the package the project's samples or tests are of, as the file names it: its entry in the file's packageTimeouts
  (version 2) applies, if it has one. Needs --harness
- --liveness on|off
  whether events may end a stage before its limit (default on; variable TB_LIVENESS)
- --import [--overwrite]
  with a project folder: first writes the packed project to <parent>\<folder name>.twinproj, so that it is on disk
  even when the compile fails or crashes. A file there with the same bytes is left as it is; a different one is
  exit 2 unless --overwrite replaces it. With a .twinproj, --import writes nothing; --overwrite without --import is
  refused
- --stub <command line>
  starts the command line, in <install>\bin, in place of the stub and --compiler=0; {stub} in it is the stub's
  full path, so --stub "{stub} --compiler=0" is the default (CONTRACT.md section 6.6)
- --child-stderr <file>
  writes all of the started process's standard error to the file; without it, its last 4 KB are
  compiler.stderrTail in --json
- --trace <file>
  writes every socket event, with its time, to the file (a test aid; no key is written)

Limits. Every phase has one, in seconds, decimals allowed: handshake, load, setup, compile, licence, build,
compilerRun and exeRun 10 each, compilerRunQuiet 8. The options --compile-timeout, --build-timeout,
--compiler-run-timeout, --compiler-run-quiet and --exe-run-timeout, and the variables TB_COMPILE_TIMEOUT,
TB_BUILD_TIMEOUT, TB_COMPILER_RUN_TIMEOUT, TB_COMPILER_RUN_QUIET and TB_EXE_RUN_TIMEOUT, change one: an option wins
over a variable, a variable over the --package's entry in the --harness file, the entry over the file's timeouts,
the file over the default. --run-timeout sets --compiler-run-timeout
and --exe-run-timeout both. tblaunch --version --json prints the limits in force (CONTRACT.md section 2.6).

Liveness. With it on, events end a stage before its limit: a crash line ends it 250 ms after the last output (R1),
the procedure's stop event ends a run's wait (R2), the Executing line must follow the build's success line
within 2 s (R6), and an LLVM build that sends no progress event for 2 s ends (R7). The message then ends "(liveness rule Rn)", and --json's run object has liveness {rule, ms,
baseline, event, text}. With it off, every stage waits for its limit, as contract 5 did (CONTRACT.md section 5.1).

Exit codes:

- 0
  clean
- 1
  the project has errors
- 2
  a refused command line or project, a compiler that is too old, or the harness failed
- 3
  the compile never settled within its limit
- 4
  the compiler crashed

## build

```
usage: tblaunch build <project> [<options>]
```

Compiles the project as compile does and, when the compile has no errors, builds it as the IDE's Build button does
(a warning does not stop the build): waits for the compiler's licence result, then asks it to build. A
[RunAfterBuild] procedure is waited for, up to the build limit; one that still runs then is cut off.

Prints compile's output, then "built: <file>". --json adds built (the file written, or null) and buildLog (the
console lines from the build's first line), and for exit 5 the message.

The build goes where the project's settings say, unless --out says otherwise; the project file is never written.

Options, besides compile's (tblaunch compile --help):

- --out <dir>
  builds to <dir>\${ProjectName}_${Architecture}.${FileExtension}, by setting project.buildPath in the settings the
  compiler gets
- --register
  registers an ActiveX project as its settings say (project.dllRegisterAfterBuild). Without it, tblaunch turns
  project.dllRegisterAfterBuild off the same way as --out, so that no build registers anything
- --no-register
  the default; accepted, and changes nothing. Given with --register: refused
- --llvm
  builds with LLVM: --compiler-options +llvm, as tbbuild --llvm does; the two together are refused
- --project-id <guid|auto>
  sets project.id the same way (auto: a new GUID), so that copies of one project can build at the same time
- --build-timeout <s>
  the limit on the build, in seconds, from the build request (default 10)
- --cache-threads <n>
  the threads of an LLVM cache server tblaunch starts (default 1)
- --no-cache-server
  leaves the LLVM cache server to the compiler, which starts one inside its job

LLVM is on when the compiler options have +llvm as a word, in any case. The compiler applies it only on a
Professional or Ultimate licence, so on any other a build that asks for LLVM is refused (exit 2) before the build is
asked for. The licence is never changed.

When LLVM may be used (--llvm, or a [CompilerOptions(...)] attribute or the project's settings name llvm), the
build first makes sure the machine's LLVM cache server is registered, starting one outside the compiler's job if
none is, so that another tblaunch's build does not lose its server when this one ends. --json says what was done in
cacheServer (CONTRACT.md sections 3.5 and 6.4).

A console line "LLVM compilation error in '<Proc>': ..." or "codegen error occurred when compiling '<Proc>': ..."
(with or without [LLVM]) anywhere in the console fails the build with exit 5, even when the exe was written; the
lines are the message.

Exit codes: compile's, and

- 5
  the build failed after a clean compile. The message is the log's lines before its "[BUILD] failed" line, joined
  with " | " (or that line when there are none); or that the licence result never came, and no build was asked
  for; or that the build reported nothing within its limit

## run

```
usage: tblaunch run <project> [<options>]
```

Builds the project as build does, then waits for its [RunAfterBuild] procedure and prints what the procedure wrote
to the debug console (Debug.Cls empties the capture). --json adds a run object.

The wait ends at the sentinel line the wrapper prints, after --compiler-run-quiet seconds with no output, or
--compiler-run-timeout seconds after the procedure started. A project folder is wrapped as tbrun wraps a probe (in
its packed copy only); a packed project is not wrapped.

With --tests, run builds nothing and runs the project's own test cases instead, as tbrun --tests does (below).

Options, besides build's and compile's (tblaunch build --help, tblaunch compile --help):

- --compiler-run-timeout <s>
  the longest wait for the procedure, from its start (default 10)
- --compiler-run-quiet <s>
  the capture is complete after this long with no output (default 8)
- --max-output <lines>
  the most the capture keeps (default 200000 lines, or 16 million characters); past it the run ends as a run
  timeout does (exit 5), and --json says truncated and droppedLines
- --no-wrap
  does not wrap a project folder
- --sentinel <line>
  the project prints its own sentinel line, and is not wrapped
- --expect-sentinel
  makes a missing sentinel exit 5 when the project is not wrapped (a wrapped one's always is)
- --raw
  prints the console's timestamp column as tbrun --raw does: HH:MM:SS.mmm and a space before the first line of each
  console entry (--json: run.raw; run.output is never stamped)
- --exe
  also runs the exe the build wrote (give --out) on a private desktop, in a kill-on-close job. TbRun.Out, a module
  added to a project folder, writes to the file TBRUN_OUT names. Every box it opens is closed with OK and recorded,
  and the event log's fault record is read. --json adds an exe object
- --exe-run-timeout <s>
  the limit on the exe's run (default 10)
- --print-sink
  with --exe: in place of the TbRun module, a predeclared class TbRun that implements VB.IVBPrint, so that
  TbRun.Print lays out as the Print statement does, and overrideSymbol *VB on the VB reference in the packed copy of
  Settings
- --tests
  builds nothing and runs the project's test cases: each [TestCase] Sub without parameters in a [TestFixture]
  Module, in the compiler's test mode, and each compile case, a line ending in the comment ' CASE <Name>: <what>,
  <what> being TBnnnn codes separated by commas, error or none, judged by the compile's diagnostics on that
  line; or ' CASE <Name>: [win32 | win64] package TBnnnn <file>:<line>, judged by the row at that line of that
  file under an embedded package's Sources (win32 or win64 says where the case holds, and the case is judged on
  either). The cases are found before a
  compiler starts. Prints PASS <name> or FAIL <name>: <detail> for each, compile cases first, then the diagnostics.
  A project with compile errors runs no Sub. Each case may run --compiler-run-timeout seconds; one still running
  then is "no answer", and the cases after it are "not run". Not with --exe. --json has run.tests in place of the
  build's fields
- --only <names>
  with --tests: judges only these cases, a comma-separated list of Fixture.Sub and compile case names

Exit codes, as tbrun's:

- 0
  the output was captured
- 1
  the project has errors
- 2
  refused or failed, a failed build and a compile that never settled included. After a build that wrote its exe,
  when the compiler's own run failed, --json says so in run.compilerRun or run.buildLogFailure, and --exe still
  runs the exe. With --tests, also before a compiler starts: a [TestCase] the runner cannot call, a project with no
  case, a name --only does not know, or --exe given too
- 3
  no output
- 4
  the compiler crashed
- 5
  the procedure ended before it returned; or an LLVM refusal (then --exe does not run the exe)
- 6
  with --exe: the exe exited with a code other than 0, faulted, opened a box, or ran past its limit
- 7
  with --tests: a case failed ("N of M cases failed." on standard error); every case's line is printed all the
  same, and compile errors are not exit 1

## spawn

```
usage: tblaunch spawn <project> [--arch win32|win64] [--ide <twinBASIC.exe>] [--hold <ms>]
```

Starts the compiler stub that the project's settings call for, with --compiler=0, in a job that ends it with this
process, and reads its port and key. Prints {"stub":...,"pid":...,"port":...,"ms":...} on one line, ms being from
CreateProcessW to the 42 handshake bytes; then ends the compiler and everything it started. The key is never
printed.

Options:

- --arch win32|win64
  the compiler to start (default win32)
- --ide <twinBASIC.exe>
  the install; without it the TB_IDE variable, else the newest twinBASIC_IDE_BETA_<n> on the Desktop
- --hold <ms>
  keeps the compiler running this many milliseconds (or until it exits) before ending it; for tests

Exit codes:

- 0
  done
- 1
  the compiler could not be started, gave no handshake within 20 s, or did not end
- 2
  a refused command line, or an input it names that cannot be used (the version gate included)

## ide

```
usage: tblaunch ide [<project>] [<options>]
```

Shows the install's own IDE page in a window of tblaunch's, as twinBASIC.exe does: the page server and the compilers
the page asks for are tblaunch's children, in jobs that end with it. The window opens on the desktop tblaunch runs
on. <project> opens at the start. The page reaches each compiler through tblaunch's relay (CONTRACT.md section 2.8).

A .twinproj, .vbp or .twinpack file dropped on the window opens as File > Open Project opens it.

A <project> that is a folder (a tree, the folder that holds Settings) is packed into a project file of tblaunch's own,
under %LOCALAPPDATA%\tblaunch\trees, which the IDE opens. Each save is written back into the folder: only the files
that changed, with the line endings each had, and a file deleted only when it came from the folder. Files that
tBLaunch.json includes are not written. If something else changed the folder meanwhile, nothing is written and the
IDE's project is kept beside the copy (exit 9). With --script or --control the folder is written only with --export.

The IDE's state (its options, layouts, window, project states and recent files) is the installed IDE's, unless
--settings, --no-save or --default-settings says otherwise.

A tblaunch whose file is named twinBASIC.exe is this verb, with no verb on its command line: it takes the same
options, uses the install it lies in unless --ide is given, and prints no log.

--script runs a test script (JavaScript, with tb: cdp on the page, files, the relay's events) in a second WebView2
that is never shown; the exit code is the script's (3: --exit-after came first, 4: the page exited). It reads under
its folder, --out and each --read, and writes under --out (default <its folder>\out).

--control lets a tool operate the IDE over the named pipe \\.\pipe\<name>: a JSON object a line each way, for this
user's programs only, one client, once. The page is loaded when the tool asks for it, and the run ends when the tool
goes. CONTRACT.md section 2.8 has the operations and events.

--automation serves the IDE automation library's protocol (tbIDEAutomation, its SPEC.md) on the named pipe
\\.\pipe\<name> instead: hello, then the client's configure, before which no window exists; ready once the page has
loaded; quit; exiting last. It needs --profile <dir>, which holds the WebView2's data; the IDE's state then reads as a
fresh install's and is never written. Under it the compilers load no add-in but those of each --addins <dir>: the
add-ins in its win32\ or win64\, for the compiler's arch.

Options:

- --ide <twinBASIC.exe>
  the install; without it the TB_IDE variable, else the newest twinBASIC_IDE_BETA_<n> on the Desktop
- --settings <app>
  reads the IDE's state from that app first, and writes it only there
- --no-save
  writes no IDE state; the page still reads back, during the run, what it saved
- --default-settings
  reads the IDE's options, layouts, window, project states and recent projects as a
  fresh install's, and writes none of them
- --udf <dir>
  the WebView2 profile (default %LOCALAPPDATA%\tblaunch\ide); the WEBPAGE panel's is
  webpanel in that folder (default %LOCALAPPDATA%\tblaunch\webpanel)
- --log <file>
  copies the log to the file
- --answer-dialogs
  accepts the page's alert boxes and cancels file dialogs, into the log
- --exit-after <s>
  ends after this many seconds
- --shot <png>
  with --exit-after: captures the page to the file first
- --size <w>x<h>
  the window's outer size, in logical pixels
- --no-relay
  gives the page each compiler's own port
- --wire <file>
  writes the relay's traffic to the file in tbprobe's capture format, keys masked (tblaunch decode reads it)
- --script <file.js>
  runs a test script (below)
- --out <dir>
  with --script: the folder the script writes under (default <its folder>\out)
- --read <dir>
  with --script: one more folder the script may read under; may be given more than once
- --control <name>
  a tool operates the IDE over this pipe (above); not with --script, --shot or --buildAndExit32/64
- --automation <name>
  an automation client operates the IDE over this pipe (above); needs --profile; not with --control, --script,
  --shot, --buildAndExit32/64, --exit-after, --settings or --udf
- --profile <dir>
  with --automation: the folder of the WebView2's data
- --addins <dir>
  with --automation: a folder whose win32\ and win64\ hold add-ins to load, in place of the install's and the
  user's; may be given more than once, never the same folder twice
- --export
  with a folder, under --script or --control: writes each save back into the folder too; under --automation, into
  every folder the client opens, and no <project> need be given
- --buildAndExit32
  the page's own option: builds the project for win32 and exits; so is --buildAndExit64, for win64
- --no-save-ide-settings
  the page's own option, given to the page; also --no-save
- --no-update-recent-files
  the page's own option, given to the page: adds no project to the recent files

Exit codes:

- 0
  the page called Exit, or --exit-after ended it
- 1
  it could not start; or, with --buildAndExit32 or --buildAndExit64, its compiler could not
- 2
  a mistake in the command line
- 5
  with --buildAndExit32 or --buildAndExit64: the build failed
- 8
  with --buildAndExit32 or --buildAndExit64: the compiler crashed repeatedly and the IDE went to Safe Mode
- 9
  with a folder: the folder was not written back (changed by something else, an include changed, an export
  failed), in place of 0; standard error says why
- with --script
  the script's code
- with --control
  the code the tool gave; 0 when the page called Exit, 1 when no tool connected within 20 s or it went, 2 also for a
  name in use, 3 when --exit-after came first
- with --automation
  quit's code; 0 when the page called Exit; 1 when no client connected within 20 s, the client went, or a failure
  after ready; 2 also for a name in use; 3 a failure before ready

## serve

```
usage: tblaunch serve [<options>]
```

Keeps a project open in a compiler, with no IDE and no window, for a tool that starts tblaunch and talks to it: a JSON
object a line, requests on standard input, answers and events on standard output. Notes and failures go to standard
error. CONTRACT.md section 2.10 has the members of each request and answer.

The project is named by the request "open", not on the command line. One is open at a time; a tool that wants more at
once starts more programs. Nothing is ever written to a project.

Requests, such as {"id":1,"op":"open","project":"C:\\work\\Thing"}:

- open
  loads and compiles a project, in a new compiler
- edit
  gives the compiler the new text of one or more files, not saved, and answers with the diagnostics
- build
  builds what the compiler has, edits included
- run
  builds, then answers with what the [RunAfterBuild] procedure printed
- evaluate
  runs one procedure, as a case of run --tests
- status
  says what is open
- close
  ends the project that is open, also in the middle of another request
- quit
  ends the program, with the exit code it gives

Options:

- --ide <twinBASIC.exe>
  the install; without it the TB_IDE variable, else the newest twinBASIC_IDE_BETA_<n> on the Desktop
- --community
  runs as on a machine with no licence key
- --no-cache-server
  leaves the LLVM cache server to the compiler, which starts one inside its job
- --cache-threads <n>
  the threads of an LLVM cache server tblaunch starts (default 1)
- --no-compiler-trace
  turns off the compiler's trace mode
- --child-stderr <file>
  writes the compiler's standard error to the file, anew for each project opened
- --trace <file>
  writes a log of the traffic with the compiler to the file, at the end
- --harness <file>, --liveness on|off and the limits
  as for run (tblaunch run --help); the request "open" names the package

Exit codes:

- 0
  the end of standard input; or the code that quit gave
- 1
  a line was no JSON object or was longer than 64 MB, or the tool stopped reading
- 2
  a mistake in the command line, or no install

## decode

```
usage: tblaunch decode <capture> [--channel root|fs|language|debugger|formImage] [--full]
```

Prints a capture (tblaunch ide --wire's, or tbprobe's) one message per line, decoded: milliseconds from the start,
the connection, the direction, the channel and the message. Keys are not shown.

Options:

- --channel <channel>
  shows that channel only: root, fs, language, debugger or formImage
- --full
  does not cut long values

Exit codes:

- 0
  decoded
- 1
  the file could not be read
- 2
  a mistake in the command line

## read-settings

```
usage: tblaunch read-settings <project, package or project folder>...
```

Prints, for each file or folder, one line {"file":...,"dep":...,"laa":...,"settings":...} with the text of its
Settings, or {"file":...,"error":...}. A test aid for the container reader.

Exit codes:

- 0
  every one was read
- 2
  a refused command line, or one that could not be read

## pack

```
usage: tblaunch pack <project folder> <file>
```

A test aid: packs a project folder as compile loads it and writes the project file to <file>, which must not exist.
Prints {"bytes":...,"ms":...}, ms being the packing alone.

Exit codes:

- 0
  done
- 2
  a refused command line, a folder that is not a project folder, or a file that exists

## tests-list

```
usage: tblaunch tests-list <project>
```

A test aid: prints, as one line of JSON, the test cases run --tests finds in a project folder or a packed project:
"tests" (fixture, name, file, line of each [TestCase]), "compiles" (name, file, line, codes, anyError of each
compile case, and inPackage and arch for a package case) and "problems". Starts no compiler.

Exit codes:

- 0
  done
- 2
  a refused command line, or a project that cannot be read

## echo

```
usage: tblaunch echo [<argument>...] [--exit <n>]
```

Prints each argument on a line of its own, and exits with --exit's value (default 0). Every argument is printed,
--help too: tblaunch help echo prints this.

## wstest

```
usage: tblaunch wstest <ws-url> [--sizes a,b,..] [--kinds text,binary] [--burst]
                       [--close client|server|none] [--timeout <ms>] [--listen]
                       [--sndbuf <bytes>]
```

A test aid for the WebSocket client: sends text and binary messages of the given sizes to an echo server and checks
every echo, printing JSON lines. --listen only prints what arrives.

Exit codes:

- 0
  everything was echoed, and closed as asked
- 1
  not
- 2
  a refused command line or URL
- 3
  no end within --timeout

## wsexit

```
usage: tblaunch wsexit <project> [--arch win32|win64] [--ide <twinBASIC.exe>]
                       [--timeout <ms>]
```

A test aid: starts the compiler, connects to its root channel, sends request 9 (Shutdown), and prints the times to
the upgrade's reply and to the exit.

Exit codes:

- 0
  the compiler exited with code 0
- 1
  not

## errtest

```
usage: tblaunch errtest <main|raise|wndproc|timer|timer-bare|compile> [<project>]
                        [--ide <twinBASIC.exe>] [--trace <file>]
```

A test aid: raises an error nothing handles in the named place, to check that it ends the run with exit 2 and its
message on standard error, never in a box. main, raise: three procedures below Main; wndproc: in WebSocket's window
procedure; timer: in a timer procedure with the guard Session's have; timer-bare: the same without it, the control,
which shows the runtime's own box; compile: wndproc's error while a real compile runs (give a project). A run that
goes on says so and exits 1.

## versiontest

```
usage: tblaunch versiontest <thread name>...
```

A test aid: prints, for each compiler thread name, one line {"text":...,"version":...,"beta":...,"checked":...,
"note":...}: the version the version gate reads from it, its beta, whether this tblaunch was checked against that
beta, and the note a run would give. Every argument is a name, --help too: tblaunch help versiontest prints this.

## rowordertest

```
usage: tblaunch rowordertest <file>
```

A test aid: the file is a JSON array of cases, each an array of diagnostic rows. Prints one line per case,
{"files":[...],"rows":[...]}: the file each row names (null for a row of another shape) and the rows as compile
lists them, files of one base name in the order of their full names (contract version 20).

## relayholdtest

```
usage: tblaunch relayholdtest
```

A test aid (58.1): runs the relay that tblaunch ide puts between the IDE page and its compilers, between a stand-in
compiler and a stand-in page of its own, and checks that it holds a compiler message whole until it is released,
lets the rest go on meanwhile, and drops what it holds when the compiler's end closes. Starts no compiler and opens no
window. The last line is {"relayholdtest":"pass"|"fail","steps":<n>,"why":...}; exit 0 when every step passed, 1
when one did not.

## --version

```
usage: tblaunch --version [--json] [--harness <file> [--package <name>]]
                          [--liveness on|off] [<per-phase limit options>]
```

Prints the contract version ({contract}) alone on a line. With --json it prints one line,
{"contractVersion":...,"version":...,"timeouts":{...},"liveness":...}: tblaunch's version ({version}), the limits
in force, in seconds, and whether liveness is on. The options are compile's (tblaunch compile --help).
