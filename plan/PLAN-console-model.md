# The console model (plan/PLAN-pin-0.25.md, "Later": the console model)

The owner chose the console model next (2026-12-28). tbIDEAutomation's session asked the same, on the owner's word,
for build (SPEC.md 5.10) and console (5.11), as one step or two; this plan is the console's. Written against
tbIDEAutomation 0.34.0 (`IaConsole.twin`, its `test/conformance/console.test.mjs`) and BETA 1064's `main.js`, read in
place in the owner's IDE copy and not copied here.

## What a client gets

SPEC.md 5.11 whole: `console.lines`, `console.clear`, `console.execute`, `console.setTimestamps`, `console.input`,
`console.wait`, and the events `console.line`, `console.appended` and `console.cleared`. The library keeps the lines,
gives the ids, counts the clears, answers `console.lines` and `console.wait` itself, and waits for `console.clear` and
`console.setTimestamps` to show. The backend implements `IaConsoleModel` (`ClearConsole`, `Execute`, `ShowsTimestamps`,
`SetTimestamps`, `InputText`, `Completion`) and feeds `IaServer.Console`: `AddLine kind, text, time`, `Append text`, and
`Clear by` with `by` one of `program`, `command`, `projectClose`.

## Where the lines come from: the page, not the relay

The relay sees the debugger channel's `output` and `clearDebugConsole` (RelayEvents' `DebuggerEvent`), and
ConsoleStore already models how the page turns them into entries. But the console holds more than the compiler sends,
and a client asks for what the console shows:

- **The page writes lines of its own** through `debugOutputLine`: the input echo (class
  `debugConsoleEvaluateEnteredText`), `Executing '...'...`, `[PROJECT] ... saving to disk [DONE]`, `[COMPILER] Project
  settings updated`, `ERROR: DEBUGGER IS NOT CONNECTED.`, `[PACKAGES] ...`, and about forty more. The relay sees none
  of them.
- **Two of the three clears never reach the wire**: the pane's Clear command and closing a project call the page's
  `clearDebugConsole()` alone. Only `Debug.Cls` comes through as `clearDebugConsole`.
- **The time a line shows** is the page's: its stamp span holds the event's `time` when the event has one, else the
  page's `GetJsTimeStamp()`.

The documentation repository's tooling reads the console the same way, from the page's list and never from the wire
(`scripts/lib/tb-ide-console.mjs`, whose header gives the reasons: `debugConsoleContent.dataNodes` is the whole log,
each entry `<span class=COLOR><span class=ts>TIME</span>TEXT</span>`, decoded through `textContent` on a detached node,
the clears seen by wrapping `clearDebugConsole`).

So the backend's lines come from a page hook beside `PageHook.AutomationHookSource`. It wraps the console list's
`addItem`, `updateItem` and `clear` (or `debugOutputLine`, `debugOutputPartial` and `clearDebugConsole`, as the facts
decide) and reports each change to the host through `AutomationView`, as the badges are reported now:
`{console: [{add: {cls, time, text}} | {append: {text}} | {clear: {by}}]}`, batched. HostApp gives each change to
`IaServer.Console` on the form's loop. The relay's `output` is still logged as today.

## Facts to measure first (`jobs/console-facts.job.json`)

Measured from a job file on a private desktop, against the fixture project with `Hello` (which prints `Hello`). Each
fact names what the plan does with it.

1. **The list's methods**: is `addItem`, `updateItem` and `clear` on `debugConsoleContent` the one path for every entry
   (`debugOutputLine`, `debugOutputPartial`, the clear), and can a hook set before `main.js` runs reach them (the
   console list is a `var` of main.js with no initialiser, assigned once; tb-defaults.mjs's
   `console-cleared-at-open` fix sets an accessor on `window` for it).
2. **Each class a line comes in, and its kind**. The proposed map (decision 3): `debugConsoleOutputText` with the
   output's text taken as text, and every program output with no colour, `print`; the input echo
   (`debugConsoleEvaluateEnteredText`) `input`; the link line (colour 15395562, shown as HTML) `link`; the `ALERT`,
   `debugConsoleErrorText` and `criticalError` classes `error`; a `debugOutputLine` with no class (`general`) and the
   `YELLOW`, `GREEN`, `CompilerInfo`, `EvaluateExecuting` classes `ide`; `debugConsoleEvaluateResultText` `print`;
   anything else `other`. Measured: which class a `Debug.Print`, a `?1+1` result, an add-in's `PrintText`, a runtime
   error and the build's lines take.
3. **Appending**: a `Debug.Print x;` then more is one `updateItem` of the open entry; text appended in another class
   (`</span><span class=...>`) is still the same line. The text appended is the decoded text's growth.
4. **Who cleared**: `Debug.Cls` (the debugger event, then `clearDebugConsole`), the Clear command (its command's name,
   and whether it calls `clearDebugConsole`), and closing a project. How the hook tells the three apart: the
   debugger event's handler wrapped on the socket's prototype for `program`, the project's close for `projectClose`,
   the rest `command`.
5. **The second clear as the first project opens** (BETA 1042's `console-cleared-at-open`, still in 1064?): tblaunch
   does not apply that fix today. If it is there, the lines an add-in prints as it loads are erased and a
   `console.cleared` follows them. Decision 4.
6. **console.execute**: putting the text in `debugConsoleEntry` and an Enter the page takes, from a script
   (a `KeyboardEvent` dispatched, or the handler the input's keydown calls); and what ends a run. SPEC.md 5.11 says
   only "once the run has ended"; the "time taken" line is how the shipped IDE shows it, and it comes only while the
   setting "Debugger: Console Log Time Taken" is on. Measured: whether it is on by default, what else marks the run's
   end when it is off (the debugger channel's events in the relay), and whether the setting changes which lines the
   run adds. The library's session wants told what is found, in case the spec or the suite needs a sentence. The
   library's `Execute` is completed at that end, failed `compilerDown` with no compiler, as the page's `ERROR:
   DEBUGGER IS NOT CONNECTED.` says.
7. **The timestamps**: `debugPanelOptions.showTimestamps`, set by `tbDebugConsole_ToggleShowTimestamps`; whether the
   toggle writes the IDE's settings (it must not under `--no-save`, nor outside `--profile`).
8. **The input and its completion**: `debugConsoleEntry.value`; the completion box (`debugConsoleEntryIntellisenseBox`)
   shown or not, its rows' text, and `debugConsoleEntryIntellisenseListItemSelectedIndex`.
9. **A flood**: a program that prints 200,000 lines. What a batch every animation frame costs the page and the host,
   and whether the library's lines need the cap ConsoleStore has (`--max-output`). The busy-machine rule holds: the
   check waits on the last line, never on a quiet time.

## Measured (BETA 1064, `jobs/console-facts.job.json`)

Run twice on `88469b3`'s job file: `20261228-230256-93368-e25f`, then `20261228-230554-19936-574a` with the probe's
own mistakes fixed (the key-press fallback, a "time taken" count that a clear upset, the close's clear lost past the
log's cap, the completion list). Each run is 4 of 4, and win32 and win64 give the same facts once the times are masked.

1. **One path for every entry.** `debugConsoleContent.addItem`, `updateItem` and `clear` exist on the instance, and
   `debugConsoleOutput.contentDiv` is the same list. Every entry seen came through one of them, from
   `debugOutputLine` or `debugOutputPartial`, and every clear through `clear`. Wrapping them on the instance once the
   page is up sees everything after that point.
2. **The classes.** The input echo is `debugConsoleEvaluateEnteredText`, an entry of its own. A program's print, and
   `?1+1`'s result (`" 2 "`), are `debugConsoleOutputText`. The "time taken" line is `debugConsoleEvaluateResultText`,
   written by the page's `debugOutputLine`. The map in fact 2 stands: `input`, `print`, and `ide` for the result line.
3. **Appending.** `Debug.Print "a";` adds an entry, and each continuation is an `updateItem` of that index, ending at a
   CR LF (`"abc"`, then `"d"` as a new entry). The text appended is the decoded text's growth.
4. **Who cleared**, told by what the clear was called from, never by `isClosingProject` (false by then):
   - `Debug.Cls` from `DAPSocket.event_clearDebugConsole` (`program`);
   - the Clear command from `executeIdeCommand`, through the command's `internalAction` (`command`), as is an add-in's
     `debugConsoleClear`;
   - closing the project from `restartCompiler`, on the root socket's `onclose` (`projectClose`).
   So the hook wraps `event_clearDebugConsole` on the socket's prototype and the global `restartCompiler`, and takes a
   clear inside neither as `command`. After a `Debug.Cls` the page adds an empty entry of class `undefined` with a
   stamp. Its open-entry test treats index 0 as false, so that entry is never filled and the next print starts a
   new one. The page draws it as a row showing only the time. A line left open before a `Debug.Cls` loses what
   follows it, up to its CR LF: the page `updateItem`s an index that is gone (`"last"` never shows).
5. **The second clear at open is still in 1064.** About 2.5 s after the first settle, `list.clear` runs with nothing
   held, from `setUseCachedItemHeights` < `resyncDebugPanelOptions` < `restoreProjectState` <
   `loadProjectMetaStateFromFile`. It does not go through `clearDebugConsole`. The list's `useCachedItemHeights` was
   `undefined` at the settle. Nothing had been printed yet in this fixture, so nothing was lost, but an add-in's lines
   from its load would be.
6. **console.execute.** A `KeyboardEvent` dispatched from script (keydown, keypress, keyup) does nothing: no echo, and
   the input keeps its text. A real key press does (`tb.page.key('Enter')`, the protocol's `Input.dispatchKeyEvent`).
   The run's end is the debugger channel's `stopped_execution`, with the "time taken" line just after it, for every
   run here. A runtime error ends at `stopped_at_error`, paused, with no "time taken" line and no dialog.
   `tbDebug_Stop` then gives `continued_at_error`, `stopped_execution`, and the "time taken" line. The setting
   `debugger.consoleLogTimeTaken` was not found on a global of the page. Its default shows the line.
7. **The timestamps.** `debugPanelOptions.showTimestamps` is true by default.
   `tbDebugConsole_ToggleShowTimestamps` flips it and sets `--timestampsDisplay` to `none` or `inline-block`. Not
   measured: whether the toggle writes the IDE's settings.
8. **The input and its completion.** `debugConsoleEntry.value` is the text. Typing `Hel` opens no completion within
   3 s, but Ctrl+Space does. The box is `debugConsoleEntryIntellisenseBox`, shown by `display: block`. Its list
   `debugConsoleEntryIntellisenseList` gives `itemCount` (1, `Hello(...)`) and `currentWord`.
   `debugConsoleEntryIntellisenseListItemSelectedIndex` is -1 with no row selected. Escape hides the box and keeps
   the text.
9. **A flood.** `Flood 200000`: 200,003 entries, every one an `addItem` (each print ends its line). From Enter to the
   last line took 12 to 19 s, with the wrapping. So the hook sends batches, never one host call a line.

What this changes in the design:
- The hook is installed before `main.js`: `debugConsoleContent` becomes an accessor on `window`, as the documentation
  repository's fix does, and its setter wraps the instance and sets `useCachedItemHeights` false. That one setter is
  decision 4's fix and fact 1's hook together.
- A clear's `by` is decided in the page, as fact 4 says. An `updateItem` of an index the list no longer holds is no
  line.
- `Execute` presses Enter through the WebView2's `CallDevToolsProtocolMethod` (`Input.dispatchKeyEvent`). The run
  ends at the "time taken" line after `stopped_execution`. A pause at an error is not an end, by the stand-in's reading
  (tbIDEAutomation's `test/standin/Sources/Debugger.twin`, `Finish`) until the owner decides the spec.
- `Completion` reads the box's `display`, the list's rows through `onAsyncGetItemHTML(i)` for `i` below `itemCount`,
  and the selected index.
- Open: the empty entry after a `Debug.Cls` (a row with a time and no text) is a line, or is left out as the library's
  session proposes.

## Built so far

**Step 1: the lines, the clears, `console.clear`, `console.setTimestamps` and `console.execute`.** The whole
`jobs/automation.job.json` passed 24 of 24 (`20261228-232131-75544-3097`), conformance as on 69.0 (129 tests, 43
passed, 86 skipped, none failed: at the 0.34.0 pin the suite's console cases still gate on `project.*`).
`execute` came into this step because no line can be made over the pipe without it: the page writes nothing at open.
`console.input` is withheld (`IaWithheld`).
- `PageHook.ConsoleHookSource`, added under `--automation`: `debugConsoleContent` as an accessor before `main.js`,
  whose setter applies BETA 1042's fix and wraps the list. Batches go out at most every 100 ms, or at once at 5000 ops. A
  line with no `&` or `<` is taken as it is, without a DOM parse.
- `IdeWebViewBackend` implements `IaConsoleModel`. Its `ConsoleOps` feed `IaServer.Console`. `Execute` presses Enter
  through `HostForm.PageCdp` and completes at the "time taken" line after its own echo. The page's "ERROR: DEBUGGER IS
  NOT CONNECTED." fails it `compilerDown`.
- The empty row a `Debug.Cls` leaves is a line of kind `other`, text `""` (tbIDEAutomation's session, on the owner's
  word, 2026-12-28). A `Debug.Cls` while a line is open leaves no row: the page updates the entry it erased.
- `lifecycle-check.mjs`'s `console` case, units `console` and `console-64` in `jobs/automation.job.json`: every check
  passed on both arches (`20261228-232045-77676-5719`).

**A flood's cost is the library's.** `Flood 200000` took 35.9 s end to end (`20261228-231919-82036-aa6e`), past the
library's default 30 s timeout. tblaunch parses the page's batches in about 0.01 ms a line. `IaConsole.AddLine`, with a
`console.*` subscriber, takes about 0.1 ms a line (5000 in 531 ms, steady), and building the answer for 200,000 lines
took 3.8 s. The check uses 20,000 lines (3.1 to 3.3 s) and stays within the library's own timeout. The cost is with the
library's session.

**Step 2: tbIDEAutomation pinned at 0.35.0 (`7e47799`).** `console.execute` answers at the run's first pause,
protocol 1.3 (the owner's pick). The hook wraps DAPSocket's `event_stopped*` handlers, all but `stopped_execution`, so
a pause reaches tblaunch in the page's order after the lines before it, and the op completes with `Paused` and
`Reason`. Measured: `stopped_at_error`, reason `error`. The other handlers are mapped by name until they are measured.
The hook logs the names it found. The whole `jobs/automation.job.json` passed 24 of 24 (`20261228-232935-57244-d1b1`):
`Fails` answered paused, reason `error`, with `failing next`. Conformance had 130 tests, 48 passed, 82 skipped, none
failed. The library's console cases ran against tblaunch for the first time, and its five that tblaunch can serve
passed. `console.input`'s case skips (withheld), and so does the pause case, which needs `project.*`, `editor.*` and
`debugger.*`.

**Left:**
- `console.input` (fact 8): the input's value, and the completion box's rows and selected index.
- A run with "Debugger: Console Log Time Taken" off has no "time taken" line. The debugger channel's
  `stopped_execution` is the end that holds either way.
- The contract's text, the version, and the library's conformance cases (with its suite's gate change, on its
  origin).

## Decisions (the owner, 2026-12-28: each as recommended, 5 as (c))

1. **The lines from the page** (recommended), as above. The other way, the relay's `output` and `clearDebugConsole`,
   has none of the page's own lines, no clear by command or by a project's close, and no time as shown. A mix (the
   relay for the program's text, the page for the rest) has two sources to put in one order.
2. **One contract for the whole model** (recommended), built in steps as the compiler model was: the lines and clears,
   then `clear` and `setTimestamps`, then `input`, then `execute`, each step withholding what is not built yet through
   `IaWithheld`, the contract and the version at the end. Or a contract for the lines alone first, the rest later.
3. **The kinds**, by the map in fact 2, settled by what it measures.
4. **BETA 1042's second clear at open**: apply the documentation repository's fix in tblaunch's page under
   `--automation` (recommended: the add-in's lines are what an add-in test reads), or leave the page as it is and let
   the clear be seen.
5. **The library's console cases need the project model.** Every case in `console.test.mjs` skips unless hello lists
   `project.get` and `project.files` (its `before` waits for `project.get`'s `loaded`). So with the console model
   alone they still skip. `build.test.mjs` gates the same way. The library's session says (2026-12-28) that the gate
   is only there to wait for the load, which `ready` already does (SPEC.md 3.4: `ready` waits for the io condition
   when a project is named, and `ready.project` names it), that `console.test.mjs` never uses `project.files`, and
   that `build.test.mjs` uses it only in its editor case. The ways:
   - (c) the library's suite waits on `ready.project` instead, and moves `project.files` into the editor case's own
     needs (recommended). That is the library's change, at the owner's word, which its session has asked for. With
     it, the console model alone runs every console case, and the build model alone runs every build case but the
     editor one. Until it lands, the console is checked as in (a);
   - (a) the console checked by new cases in `lifecycle-check.mjs` (`jobs/automation.job.json`) now, and the suite's
     cases running once the read-only project step lands;
   - (b) `project.get` and `project.files` alone taken into this contract, the rest of the project model withheld.
     Not needed with (c).

## How it is checked

- `jobs/console-facts.job.json` first, its results written into this plan under "Measured".
- New units in `jobs/automation.job.json`, through `lifecycle-check.mjs`: the lines and ids against the page's
  `debugConsoleContent.dataNodes` read in the same run; `Hello`'s `print`; a `Debug.Print x;` line appended; each of
  the three clears with its `by`; `console.wait` for a line and for quiet; `setTimestamps` both ways; `input` with a
  completion open; `execute` answered with the run's lines; the flood.
- The conformance suite as now: no case it passed fails. With decision 5 (b), the console cases pass.
- `relay-hold` 3 of 3.

## Done when

hello lists section 5.11's names; every unit above passes on a run of the whole job; CONTRACT.md 2.8 has "The console
model"; installed, tagged, and the library's session told so it can run its suite.
