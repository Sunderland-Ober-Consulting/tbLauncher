# Running a test case by request (contract 76)

Written 2026-12-30, after 75.0. The owner decided (2026-12-30) that contract 76 is `debugger.evaluate` in the `test` context
only, the rest of the debugger domain withheld, and that the tbIDEAutomation pin moves from 0.38.0 to 0.42.0 (`0abac1f`,
protocol 1.4) with it. Written against 0.42.0 (SPEC.md 5.12, DESIGN.md decisions 31 to 34, `IaDebugger.twin`,
`test/conformance/evaluate.test.mjs`) and the documentation repository's `scripts/lib/tb-tests.mjs`. The owner took both decisions
as recommended (2026-12-30), and then the pin at 0.42.1, for a fix ("Built so far").

## What a client gets

`debugger.evaluate {expression: "<Module>.<Sub>", context: "test"}` runs one `[TestCase]` and answers when it has ended:

| the case | the answer |
|---|---|
| passed | `{ok: true}` |
| failed (an assertion, a run-time error, an access violation) | `{ok: false, error: {description, lineNumber?}}` |
| did not run (no such Sub, the compiler busy) | `{ok: false, message}` |
| still runs at the request's `timeout` | the error `timeout`; every later action is `busy` until it ends, but `compiler.restart` |

It is what `tbrun --tests` needs over the protocol; the library's session also has 52 of `bug_repro`'s reproducers waiting for
it. `hello` gives protocol 1.4.

## What is there already

- **The compiler's answer is known.** `run --tests` sends the same request without the IDE (`Session.EvaluateCase`,
  `EvaluateReply`): `success` false is a case that did not run, with `message`; `body.error` with `body.lineNumber` one that
  failed; else it passed. The three map one to one onto `IaEvaluation`'s `Message`, `ErrorDescription` with `ErrorLine`, and `Ok`.
- **The page can send it.** `tbrun` in the shipped IDE calls the page's `debugSocket.request("evaluate", {expression, isTest: true},
  callback)` (`tb-tests.mjs`, `runTest`), so nothing of the page has to be changed.
- **The page can be asked and its answer awaited**: `HostForm.PageCdp` with a tag, as `console.execute` uses it.
- **`run.*` events should stay away by themselves.** `PageHook`'s run hook starts a run only for a `continue` or a
  `runCodeUnderCursor` that the page sends, and a case is neither. To be measured, not assumed.

## How it is to work

1. `IaDebuggerModel` on `IdeWebViewBackend`. Every name of the domain but `debugger.evaluate` goes into `IaWithheld_Withheld`,
   events included, so `hello` lists that one alone. The model's other members answer as with nothing running and are not reached.
2. `Evaluate` runs `new Promise(done => debugSocket.request("evaluate", ...))` in the page by `Runtime.evaluate` with
   `awaitPromise`, under a tag with a serial, and completes the operation from `CdpResult`. There is no timer of tblaunch's: the
   library answers the request's own `timeout`, and the operation stays open until the case has ended.
3. The `repl` context is failed with `unsupported`: the page's own console evaluates that way, with a pause and an error
   panel that only the rest of the domain can tell of.
4. **The compiler gone while a case runs** (`compiler.restart`, a crash, `test.killCompiler`, the project closed): the page's
   callback never comes. The open operation is dropped at the main compiler's end, failed with `compilerDown` where the
   library has not ended it, and a late answer of an older serial is ignored.
5. `RestartCompiler` can come while a case is open. `MayAct` looks at its own pending action alone, so it lets it through; the
   check is that the restart completes with a case that never yields.

## To measure first (step 1)

`jobs/evaluate-facts.job.json`, on BETA 1067 and 1064, both arches, over the library's `TestDemo`:

1. what the page's callback gives for a pass, a failed assertion, a run-time error, a missing Sub, and a second case
   sent while one runs;
2. which debugger events come for a case (`continued`, `started_execution`, `stopped_execution`), and that the run hook and the console
   hook raise nothing for them but the case's own lines;
3. whether a case leaves the page changed: `context.codeExecuting`, the toolbar, `wait.idle`'s conditions;
4. `tbCompiler_Restart` while a case loops: whether the page restarts at once or asks, and what becomes of the callback;
5. the first case sent right after a compile: how often it is refused as busy.

## Measured

`jobs/evaluate-facts.job.json`, `20261230-123416-109184-ea5f`, over `projects/evaluate-facts`, the same on BETA 1067 and 1064,
win32 and win64:

1. The callback's `{success, message, body}`: a pass is `success` true with a null body; a run-time error `success` true with
   `body.error` ("(runtime error 5: Invalid procedure call or argument)") and `body.lineNumber`; an access violation the same with
   `lineNumber` -1; a Sub that is not there `success` false with "(compile error: [Cases] does not contain ...)". A `Stop` is passed
   over. A case sent while one runs is refused at once: "main thread is busy.  wait for it to finish, ...".
2. Every case, one that does not run included, brings `started_execution` with a body, `continued`, `thread`,
   `stopped_execution`, `thread`. The run hook raises nothing for them, since it follows only runs the page itself asked for.
3. The page's `context.codeExecuting` is 1 while a case runs and 0 after; nothing else was left changed.
4. `tbCompiler_Restart` during a case restarts at once, without asking, also for a case that answers no messages (2.6 to 5.7 s
   to the new compiler's settle). The callback of the case is never called.
5. No first case after a settle was refused as busy.

The project first lacked the Assert package's reference, so its failed assertion did not compile in that run. With TestDemo's
references (`20261230-135349-104016-920e`) it is `body.error` with its line, as a run-time error is.

## Built so far

Steps 1 to 5 on the 76.0 sources with tbIDEAutomation 0.42.1 (`ab0fe3a`), not installed (2026-12-30, BETA 1067, PicoLanes 0.33.1):
`automation` 61 of 61 (`20261230-144100-13988-93be`), conformance 146 tests, 72 passed, 74 skipped, none failed; `relay-hold` 3 of
3, `ide-tree` 26 of 26, `ide-handle` 3 of 3; `landing` 30 of 31 (`20261230-142745-123508-feeb`), its `3-run` for 1067's own error in
VBCCR18 and VBFLXGRD18, and passing on 1064 (`20261230-145519-65400-525b`).

**A race in the library, 0.42.0, fixed in 0.42.1.** `compiler.restart` sent at once after a case's `timeout` could be refused
`busy` (10 of 96 restarts, `20261230-125647-108256-5473`, with a probe in the library since taken out). `IaPipe`'s worker answers the
timeout by itself, and `IaCall.TimedOut`, which lets the restart through, was set only at the server's next `Tick`. On 0.42.1 192 of
192 were taken (`20261230-141955-105748-2818`, `20261230-145045-107844-7617`). A case whose time runs out before it has begun, on a busy
machine, is dropped, and the next one runs: the `evaluate` check sends it again then.

Not checked: a case sent while a build runs, or in a project of tblaunch's own size.

## Steps

1. The facts above.
2. The pin at 0.42.0 with every other model as it is, checked by `automation`: the project and add-in changes of 0.39.0 and
   0.40.0 (`IaProjectState.IsOpen`, `IaAddinInfo.Root`).
3. `debugger.evaluate`, with its cases in `jobs/automation.job.json`: the table above, a case beside a running build and
   `console.execute`, and the compiler killed while a case runs.
4. The suite's `evaluate.test.mjs`. It has run against the library's stand-in only, so a failure may be the suite's, and its
   session wants to be told.
5. CONTRACT.md, CHANGELOG.md, the version, then every job on the 76.0 sources.

## Decisions

1. **An add-in's `root`** (new in protocol 1.4) when `--addins` names folders. Recommended: **the folder when one is given, and
   `null` when there are several.** With one folder every add-in listed came from it. With several, the list's names cannot be told
   apart until the page's LoadAddins is measured folder by folder, which can come later. The other way: always `null`.
2. **`context: "repl"`** until the rest of the debugger domain is served. Recommended: **`unsupported`**, with a message that
   names `console.execute`, which runs the same text. The other way: serve it as the console does, without its pauses, which would
   answer some expressions and hang on others.

## Related, and not in this plan

- `console.execute`'s own open run was dropped only by its lines or a pause, not when the compiler went away, and then kept
  every later action `busy`. `CompilerGone` ends both (step 3).
- `projectOpens: "hold"` is the contract after this one.
