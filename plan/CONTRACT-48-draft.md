# Contract 48: `serve`, a project kept open for a tool, with no IDE

**Approved as worded, with the four proposals at the end and the four changes after the probe's further steps (the owner, 2026-12-19). Built 2026-12-20; CONTRACT.md 2.10 has the wording, with what building it added (NOTES.md, "Contract 48").** Step 5 of [PLAN-phase6-channel.md](PLAN-phase6-channel.md), which has the
reasons. The text under "The wording" goes into CONTRACT.md when it is built.

## What it rests on

The probe of step 4 (`jobs/serve-probe.job.json`, 11 of 11 units, BETA 1063, win32 and win64; NOTES.md, "A compiler kept open"):

| Found | So `serve` |
|---|---|
| an edit's rows come about 20 ms after it, 120 to 150 ms with tblaunch's own sources, whose open takes 1.2 s | keeps the project open |
| of several edits of one file at once, only the last is sure of an answer | waits for the last edit of each file |
| the compile is done once those are answered, the compiler is idle and nothing is unread: right in all 400 edits under load | uses that rule, and waits for no `compilationStarted` |
| a build has text that was never saved | writes nothing to the project |
| a run keeps the module variables of the run before it, until an edit | sends a file's text again first |
| after an unhandled error the next build never starts, and the wait runs to its limit; an edit ends that too | the same |
| the compiler grows: 0.1 MB an edit of a small project, 2.5 MB a step with tblaunch's sources | says how large it is |

## Where it differs from the plan

- **`out`, `register`, `compilerOptions` and `projectId` belong to `open`, not to `build`.** The compiler asks for the settings once, as it
  loads the project (6.5). Another value needs another `open`.
- **A run has no wrapper.** `run` adds one to a folder's packed copy, and the first edit of that file would take it out. `serve` goes by
  the debugger's stop event instead.
- **`close` may come at any time**, as `status` and `quit` may, and ends what is being done. Without it, a tool whose user stops a
  long run could only end the program.
- **`edits` only**, an array, not `file` and `text` beside it as well: one form for one thing.
- **`memoryKb`** in every answer.

## The wording

### Section 2.10, `serve` (version 48)

`tblaunch serve` keeps a project open in a compiler, with no IDE, and takes requests on standard input: edits that are not saved,
builds, runs, evaluations. It needs no desktop and no window. One project at a time: a tool that wants more at once starts more
programs. Source: `Serve.twin`, `Session.twin`, `Control.twin`.

It takes `--ide`, `--community`, `--no-compiler-trace`, `--no-cache-server`, `--cache-threads`, `--child-stderr`, `--trace` and the options of section
2.6 but `--package`, which mean what they mean for `run`. A project on the command line is refused (exit 2): `open` names it.

**Lines.** As the control channel's (2.8): each way one JSON object a line, UTF-8, ended by a line feed; requests on standard input;
answers and events on standard output. A request is `{"id", "op", ...}`, its answer `{"id", "result"}` or `{"id", "error", "code"}`. A
request with no `id` is carried out and not answered. Unknown members are ignored. The first line is
`{"event":"hello","contractVersion":48,"version":"48.0","mode":"serve","pid":n}`. Notes and failures of the program's own go to standard
error.

| `op` | Members | Does |
|---|---|---|
| `open` | `project`; `arch`, `out`, `register`, `compilerOptions`, `projectId`, `package` | ends the project that is open, then loads and compiles this one in a new compiler. The members are the options of those names (2.1, 2.2, 2.6): `register` is true or false, the others are strings |
| `edit` | `edits`: `[{"file", "text"}, ...]` | gives the compiler these files' whole new texts and waits for the compile. **Nothing is written to disk.** `file` is a path of `open`'s `sources`, or of one of the project's form files (`.tbform`); of two edits of one file the last holds. A line feed with no carriage return before it is given one in a `.twin`, `.bas` or `.cls` file, as when a folder is loaded |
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
  the compiler only when that does not help.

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
| `status` | `state` (`closed`, `open`, `busy`, `ended`), and unless it is `closed`: `project`, `arch`, `compilerPid`, `compilerVersion`, `memoryKb`, `edited` (the files whose text is not the one loaded) |

- `ms` is the time from the request read to the result, and `phases` is left out but in `open`. `memoryKb` is the compiler's private memory.
- **`build`, `run` and `evaluate` with compile errors** build nothing: `exit` 1, or `pass` false, as the verbs.
- **`run.returned`** is true when the sentinel came; false when an unhandled error, a failed assertion or `Stop` ended the procedure, which is exit 5 with
  the debugger's text in `message`; `null` otherwise: the procedure returned or ran `End`, and no event says which.
- **After a crash, a time limit or a verdict of a liveness rule, but for R2,** the request is answered and the compiler is ended: the state is `ended`, and
  every request but `open`, `close`, `status` and `quit` gets the error `notOpen`. Nothing starts again by itself.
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
| `closed` | a `close` or `quit` ended the request |

| `event` | Members | When |
|---|---|---|
| `hello` | above | first |
| `compiler` | `pid`, `arch` | a compiler was started |
| `phase` | `name` | a phase of section 2.6 begins |
| `console` | `text`, or `clear`: true | the procedure of a `run` printed, or ran `Debug.Cls`. `run.output` has it all at the end |
| `compilerEnded` | `pid`, `exitCode`, `why` (`open`, `close`, `quit`, `crash`, `limit`, `liveness`) | a compiler ended |
| `exiting` | `code`, `why` | last |

**Exit codes of `serve`**: `quit`'s; 0 at the end of standard input; 1 when a line is not a JSON object or is longer than 64 MB, or when
more than 256 MB wait to be read from it; 2 for a mistake in the command line, or no install. Its compiler ends with it, however it ends.

### For Versions

> ### Version 48 (date)
>
> A project can be kept open with no IDE. Approved by the owner on ... (PLAN-launcher.md, Phase 6; plan/CONTRACT-48-draft.md). Changes
> from version 47:
>
> - **Added**: the verb `serve` (2.10).
> - **tblaunch is 48.0.** The other verbs are unchanged.

## Not part of the contract

**The Node client**: `tools/tb-control.mjs` starts either program, and gives `open`, `edit`, `build`, `run`, `evaluate` and the events.

**Left out:** breakpoints, steps and variables (`ide --control` has them through the page); running the exe, which the tool can do itself;
a compiler started ahead (step 6 measures whether it is worth it).

## How it is built

- **`Serve.twin`** has the operations. `Control.twin` gets a second way in: standard input and output in place of the pipe, under the same
  limits, with a thread for each.
- **`Session.Compile`** is split into open, work and end; `compile`, `build` and `run` call the three in a row and stay as they are. The edit and the
  rule for done come from the probe's `SessionPart.twin`.
- **LLVM:** whether a project asks for it is read when it loads (`CacheServer.ScanProject`). An edit can add the attribute, so the edited
  texts are looked at too, or the licence's refusal and the cache server would be missed.

**To find out first, as more steps of the probe:** LLVM builds in a compiler kept open; an edit while a `[RunAfterBuild]` procedure is still running;
a text with bare line feeds; a project with a form; an ActiveX DLL built twice. What one of them shows may change the wording.

**They have been found out** (2026-12-19; NOTES.md, "A compiler kept open: LLVM, a running procedure, line feeds, a form, a DLL"), and lead to the
changes below.

## Changes after the further steps, all four approved (the owner, 2026-12-19)

The wording above has them.

1. **Line ends.** Add to `edit`: "A line feed with no carriage return before it is given one in a `.twin`, `.bas` or `.cls` file, as when a folder is
   loaded." Without it the compiler gives rows with the wrong lines, and refuses code that is right.
2. **Form files.** `edit` takes a project's `.tbform` files too, which `open`'s `sources` does not list. Proposed: `file` is "a path of `open`'s `sources`,
   or of one of the project's form files (`.tbform`)", and `noSuchFile` goes by the same rule.
3. **A procedure that outlives the limit.** The wording ends the compiler when the next request has waited for `compilerRun`'s limit. An edit ends the
   procedure and keeps the compiler. Proposed: at the limit `serve` sends a file's text again, and ends the compiler only when that does not help.
4. **CONTRACT.md 2.2, the `build` verb** says that it does not wait for a `[RunAfterBuild]` procedure. It does, up to the build limit, where the procedure is
   cut off with exit 0 and no note. Proposed: correct the sentence, and leave the verb as it is. `serve`'s `build` ends at the Executing
   line, so that it does not wait, as approved. CONTRACT.md is corrected; `Resources/HELP/usage.md` says the same wrong thing under `build`, and is
   corrected with 48.0, since it is built into the program.

## Checks

A new job, `serve`, win32 and win64:

- each operation and event once, and each error's `code`; `close` and `quit` in the middle of a compile, a build and a run; the exit codes, with
  no process left after each, the tool killed among them;
- **each project of the corpus opened one after another in one program gives what `compile` gives;**
- **an `edit` gives what `compile` gives for the same text on disk**, for tblaunch's own sources as well;
- the crash, the spin and the frozen compiler, then an `open` that works;
- 2,000 edits, with the memory.

Then the landing job and the run checks, since `Session` is split.

## Put to the owner, and all four approved (2026-12-19)

1. **Memory:** `serve` says how large the compiler is, and the tool opens the project again. Proposed, rather than `serve` doing it by itself: only the
   tool knows when a pause of a second does no harm.
2. **An unhandled error in a `run` is exit 5.** The verb gives 5 for a folder, through its wrapper, but 0 with `--no-wrap`. Proposed: 5, since the
   debugger says what happened.
3. **`busy` rather than a queue:** a request that comes too early is refused, so a tool always knows which text its rows belong to.
   Proposed: yes.
4. **No `run` of the exe.** Proposed: leave it out until a tool needs it.
