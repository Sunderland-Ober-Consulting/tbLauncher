# The debugger's first piece (contract 79)

Written 2026-12-31, after 78.0. The owner picked it (2026-12-31) from what is left of [BRIEF-ui.md](BRIEF-ui.md). Written against tbIDEAutomation 0.45.0
(SPEC.md 5.12 and 6, `IaDebugger.twin`) and the page of BETA 1067. **The facts are measured, the owner took the four decisions as
recommended (2026-12-31), and it is built and installed as 79.0 ("Step 6, done").**

## What a client gets

| names | what they do |
|---|---|
| `debugger.get`, `debugger.changed` | whether a program runs or is paused, where and why, its call stack, and the error panel |
| `debugger.stopped` | told at each pause, with the place and the reason |
| `debugger.errorPanel`, `debugger.errorPanel.press` | the error panel coming and going, and its buttons pressed |
| `debugger.breakpoints`, `debugger.setBreakpoint`, `debugger.clearBreakpoint`, `debugger.clearBreakpoints` | the breakpoints of the project |
| `wait.idle` for `debugger` and `editor` | which cannot hold today, so that `all` cannot either |

With contract 78's commands a client can run to a breakpoint, step, stop, and read an unhandled error's name and line. The variables, the watches, the hover, the memory pane and
`debugger.evaluate`'s `repl` context stay withheld.

The suite's own debugger cases all need `editor.open` and `editor.setText`, so they stay skipped, and tblaunch's checks have to carry this contract. The library's port of `ide:assert` is the first
outside client to try.

## Measured

`jobs/debugger-facts.job.json` over `projects/debugger-facts`: on BETA 1067 `20261231-000842-198180-c485`, and with two cases added `20261231-001152-106444-c6e6`; on BETA 1064
`20261231-001329-70316-b6ac`. 10 of 10 units each time. The states read after each step are the same on both BETAs with the win32 and the win64 tblaunch, but for the line on which Break Into lands in a loop.

**The stops**
1. **A breakpoint, a step, a break and a `Stop` statement all come as the same event**, `stopped_at_breakpoint` with reason "breakpoint" and no text. Only a run-time error differs (`stopped_at_error`), and a
   failed `Debug.Assert` is one of those.
2. **The place and the call stack come with the answer to `stackTrace`**, 0 to 24 ms after the stop, and the local variables 20 to 244 ms after it (162 stops). A frame's name is the procedure's alone.
3. **A step ends one pause and begins the next in under 1 ms**, so a client that is only told states would miss it.
4. **A console line typed while paused** resumes the thread and pauses it again, as `continued` and then `stopped`, at the same place. When what it runs meets a breakpoint, that is a pause of its own, inside the first.
5. **The page's own count of pauses is no guide.** It was 2 at that inner pause, and stayed 1 when a program ended by an access violation (an evaluation inside `DoEvents`), whose buttons then go on
   showing a paused program. The page's selected frame was right in each case.
6. **An edit while paused ends the run**: "[EDIT & CONTINUE] not yet supported.  Aborting."
7. **A compiler restarted while paused** leaves the page's state as it was for a moment, and it is cleared with the new compiler.

**The error panel**
8. It is drawn at the top of the editor first, and jumps to its line 13 to 58 ms later. The library's wait for 100 ms of stillness covers that.
9. Its buttons are "Try Again (Resume)", "Ignore (Resume Next)", "Stop" and "Search Online". An error with a source has a second text, the source.
10. **It can go while the program stays paused at the error**: by its cross, when another file is shown (it comes back with the file), and when another frame is picked (it does not come back).

**The breakpoints**
11. **Any line takes one**, in the page and in the compiler: a comment, a blank line, a module's variable, a `Dim`. Nothing says that it will never stop, and it does not: not on a comment or a blank line inside a
    procedure, nor on a `Dim`. A Sub's header, `Next` and `End Sub` do stop. A line past the end becomes the last line.
12. **A file need not be open.** The page's own message to the compiler sets one in a file never opened; the program stops there, and the margin shows it once the file is open.
13. **Setting or clearing one makes the project unsaved**, as for a person.
14. **A fault of the IDE's:** lines put in above a breakpoint move it, and a restart of the compiler puts it back at its old number, two lines off here (16, then 14).

**Read in the code, not run:** Search Online goes through the page's `Shell`, and tblaunch opens no browser for it under `--automation`.

## How it is to work

1. **A hook in the page** beside the others wraps the debugger socket's stop, continue and execution events, its requests, and the page's drawing of the stop and of the error panel. It sends each change in
   order, and the host gives them to the library one by one, so that every step is a `debugger.stopped`.
2. **Running** is between a run's `started_execution` and `stopped_execution` that have a body; **paused** is from a stop's `stackTrace` answer to the next resume. Neither is taken from the page's counts (fact 5). A compiler that
   goes away ends both.
3. **`reason`** is worked out: `error` for `stopped_at_error`; `step` after a step command; `break` after Break Into; else `breakpoint` when the line holds one, `stop` when it is a `Stop` statement, and
   `break` when it is neither (a break inside `DoEvents` continued, which pauses again in the user's code).
4. **`stackReady`** is true once the local variables have been answered.
5. **`errorPanel` is what is drawn**, so it is null at a pause for an error whose panel has gone (fact 10). `text` is the description alone; the source has no member in SPEC.md. The captions are the page's own.
6. **The breakpoints** are kept by the host from the page's messages to the compiler, and from the compiler's own list for each source file when a project opens, since a saved project carries them. After a restart the list is read again, so
   it says what is there (fact 14).
7. **One is set** in the active file as a click in the margin does, and in any other by the page's message, with the page's own record of it kept too, so that a restart does not lose it.
   **Not while an edit is unanswered:** the documentation repository's `BUGS-TO-REPORT.md` has a fault of the page's, by which a breakpoint set in the 20 to 45 ms before the compiler answers an edit
   loses its glyph, and the next one set in that file removes it. A request waits for the answer first.
8. **`wait.idle`'s `debugger`** holds when no run, continue, step or break waits for its stop or end, and a pause has its stack and variables; **`editor`** when no reveal or decoration of an open is pending and every edit has been acknowledged.

**What a client will notice:** by fact 13, `project.close` without `discard` after a breakpoint shows the save prompt.

## Decisions

All four taken by the owner as recommended (2026-12-31).

1. **A line that can hold no breakpoint.** SPEC.md has it `refused`, and the IDE refuses none (fact 11). The library asks the host for a yes or no at once, and only the page has the text, as it was with the commands.
   (a) Recommended: **ask the library's session for a `SetBreakpoint` that answers later**, as it gave the commands. tblaunch then refuses a file or line that is not there, a blank line and a comment. Another line with no statement, as a
   `Dim`, is still taken, and CONTRACT.md says so. It needs a release of the library.
   (b) No change to the library: only an unknown file is refused, and a line past the end is a `timeout`.
2. **The pin.** Recommended: **move it to 0.45.0 (protocol 1.5) now**, and to the release that has decision 1's change when it is there. The other way: stay on 0.43.0 until that release, and build on it only then.
3. **`console.execute`'s `reason`.** Since 70.0 it gives `breakpoint` for every pause but an error. Recommended: **the same reason as `debugger.stopped`**, which SPEC.md 5.11 asks for; a client that looks for `breakpoint` at a `Stop`
   statement then gets `stop`. The other way: leave it, and the two differ.
4. **A console line typed while paused** (fact 4). Recommended: **no event, and `debugger.get` stays paused**, since the program did not go on; a pause at a new breakpoint inside it is told. The other way: each such line raises `debugger.changed` twice and
   `debugger.stopped` once, as the compiler has it.

## Steps

1. The facts: done.
2. The pin, by decision 2, with every other model as it is, checked by `automation`; the question to the library's session, by decision 1.
3. The stops: the hook, `debugger.get`, `debugger.changed`, `debugger.stopped`, the `debugger` condition, and `console.execute`'s reason.
4. The error panel and its press.
5. The breakpoints, and the `editor` condition.
6. CONTRACT.md, CHANGELOG.md, NOTES.md, contract 79 and the version; then every job on the 79.0 sources. An install at the owner's word.

### Built so far (2026-12-31)

Steps 2 to 5, on BETA 1067 (`4654d07`). The pin went to 0.45.0 and then to 0.47.0 (`a008e25`, protocol 1.6), which has decision 1's change.
- **`DebugHook.twin`**, the page's half: the debugger's state after each change, among the console hook's lines and sent at once; the reason; the panel; the breakpoints and the editor at rest. Its header has the lines.
  `experiments/automation/debug-hook.test.mjs` runs it against a stand-in for the page's sockets.
- **`PageDebugger.twin`**, the host's copy, and `IdeWebViewBackend`'s `IaDebuggerModel`. After a `tbDebug_*` command, or a press on the panel, `wait.idle`'s `debugger` does not hold until the page's state after it has come.
- **The breakpoints are the compiler's**, from what the page and it tell each other, and at each compiler's first settle every source file of the project not told of yet is asked for, one after another: 131 files of tblaunch's own in 464 and
  634 ms. A saved project's are there at its next open.
- **A `console.execute` whose line ends the program is answered.** An evaluation inside `DoEvents` ends it by an access violation, and the page never answers the line, which up to 78.0 kept every later action `busy`.

**Checks**, on BETA 1067 with PicoLanes 0.34.2: every unit of `jobs/automation.job.json`, the two load units among them, 82 of 82 (`20261231-004329-118368-20de`), with the new `debughook`, `debugger`, `debuggererrors`, `breakpoints` (each of
the last three on both arches) and `breakpointsown`; conformance 150 tests, 76 passed, 74 skipped, none failed. One `pickers` run before it failed for a reason its line did not say, and 24 repeats passed; the line says now.

**Found by a check added later:** a `[RunAfterBuild]` procedure whose code cannot be generated stops by a breakpoint's event, with a text and the error panel. A stop with a text is `error` now.

**Checked after 79.0** (2026-12-31): a breakpoint in a project's `.bas` and `.cls` files, by the units `breakpointsbas` and `breakpointsbas-64` (`20261231-024630-118632-ff73` on BETA 1067, `20261231-024708-70028-bba3` on 1064): set in a file never opened and in the
active one, stopped at, cleared, moved by an edit and saved, each at the line whose text the editor shows there, so that the header lines are counted as any other. A comment and a blank line are refused; **a header line (`VERSION`, `END`,
`Attribute`) is taken**, as a `Dim` is; no program was run with one there. The library's port of `ide:assert` agrees with its CDP run in every case (its session's run).

### Step 6, done (2026-12-31)

CONTRACT.md ("The debugger"), CHANGELOG.md, NOTES.md's "Contract 79" and the version 79.0 (`ef96778`). **Every job on `ef96778`**, on BETA 1067 with PicoLanes 0.34.2:
- `automation` 82 of 82, its two load units among them (`20261231-010342-9484-c6f6`); conformance 150 tests, 76 passed, 74 skipped, none failed. The debugger's units and `build-rab-stops` on BETA 1064 too (`20261231-010302-41728-926b`);
- `ide-tree` 26 of 26 (`20261231-005816-85300-c74d`), `ide-handle` 3 of 3 (`20261231-005744-86192-8785`), `relay-hold` 3 of 3 (`20261231-005808-200912-fa42`), `release-check` 4 of 4 (`20261231-005711-86604-fc2b`);
- `landing` 30 of 31 (`20261231-011611-38044-b800`): `3-run`, 253 findings, the lines that name a sample the same as 78.0's, all in VBCCR18 and VBFLXGRD18 (1067's own error); it passes on 1064 (`20261231-012333-11184-3690`).

Installed as 79.0 from `d611470`, whose `src/launcher/` is `ef96778`'s, by `jobs/install.job.json` (`20261231-012803-179392-fbc2`).

### What the library's session answered (2026-12-31)

- **`SetBreakpoint(file, line, op As IaOperation)` is planned for 0.47.0**: `op` is completed once the breakpoint is set, and the library then waits for the margin, or it is failed with `refused`; within the call or later. The other
  two stay as they are. Its session writes when the tag is on its origin.
- **0.46.0 comes before it** (protocol 1.6): `IaDebuggerModel` gains `MemoryExpression() As String` and `MemoryValid() As Boolean`, which `IdeWebViewBackend` needs from then on, "" and True while the memory pane is withheld.
- SPEC.md 5.12 is to say, in 0.47.0, that a blank line and a comment are refused and that an IDE may take another line it never stops on, and that `errorPanel` can be null with reason `error`. The rest of this plan fits it as it is.

## How it is checked

- New units in `jobs/automation.job.json`, on both arches, each about a minute at most, beside each other: every stop of the facts job over the protocol with its reason and its events in order; every button of the panel but
  Search Online; the panel gone and back; breakpoints in an open, another and a never opened file, refused, cleared, after an edit and after a restart; a compiler killed while paused; an access violation at a pause.
- No case of the suite that passed on 78.0 fails, and `ide:assert` of the library's port is tried on the build.
- `landing`, `ide-tree`, `relay-hold`: without `--automation` nothing changes.

**To measure in the build:** what reading every file's breakpoints at an open costs in a project of tblaunch's own size, and a saved project's breakpoints at its open.

## For whoever goes on with it

- **`DebugHook.twin` is JavaScript in a string**, one line of it in each `s = s & "..." & vbLf`, quotes doubled. `experiments/automation/debug-hook.test.mjs` takes it out of the module and runs it against a stand-in for the
  page's sockets in a second, with no build: change the hook and that test first.
- **The page's code is one minified line** (`ide\main.js` of an install): cut a window of it around a name, and commit nothing of it.
- **What the hook keeps is enough for the variables**: it sees every `scopes` and `variables` request and its answer. The panels' rows are a tree of the page's (`variablesPanel.tree`), whose nodes hold the compiler's row
  (`customRenderData`). What an expansion, an edit and a watch do is not measured. The page's variable requests are answered 20 to 244 ms after a stop.
- **An evaluation at a pause inside `DoEvents` ends the program**, a watch's and a hover's too, so a client that has a watch loses the program at a break there.

## Related, and not in this plan

- The rest of the debugger: the variables, the watches, the hover, the memory pane, the `repl` context.
- Fact 14, and fact 5's program that goes on showing as paused, are in [topics/Betas.md](../topics/Betas.md), "Faults of the IDE's met here".
