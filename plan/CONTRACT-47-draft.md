# Contract 47: `ide --control`, a tool operates the IDE over a pipe

**Approved as worded (the owner, 2026-12-19). Built (2026-12-19; NOTES.md, "Contract 47").** Step 2 of
[PLAN-phase6-channel.md](PLAN-phase6-channel.md), which has the reasons. The text under "The wording" is in CONTRACT.md, which
holds from now on; it also refuses a name that starts with `-`.

## What it rests on

- **The pipe** works under a message loop, on win32 and win64: `jobs/control-pipe.job.json` (NOTES.md, "The control channel's
  pipe").
- **What the docs repo's lanes ask of a DevTools port works in process too**: `jobs/control-cdp.job.json`, run
  `20261219-213038-41552-9623`, tblaunch 46.1's script runner on BETA 1063, win32 and win64, the same on both:

  | Asked | Answer |
  |---|---|
  | the page's WebSocket frames as events (`Network`), by which the docs tools follow a compile | 155 frames, with the two compile starts and the three files' diagnostics |
  | `Page.handleJavaScriptDialog` for an alert, a confirm and a prompt, without `--answer-dialogs` | each answered as asked, within 10 ms |
  | a script put in before the page's own (`Page.addScriptToEvaluateOnNewDocument`), tried on a reload | it ran first, before `hostAppObject` was there |
  | a page size of the tool's own (`Emulation.setDeviceMetricsOverride`) | 1600 by 1000 |

- **That script before the first load**, rather than a reload, was tried in the build: it runs first there too.

## Where it differs from the plan

- **`load`, a new operation.** The page is loaded only when the client asks. So the client can put its scripts in and
  subscribe first, and misses no event of the first compile. The docs tools need this: over a port they race the page for
  it.
- **`link`, a new event.** A link is not opened under `--control`, as under `--script`, and without the event only the log would
  say which it was.
- **`quit` only**, not `exit` as well: one name for one thing.
- **The page's alert, confirm and prompt boxes** are the client's to answer, through `cdp`, unless `--answer-dialogs` is given.
  The plan did not say.

## The wording

### For section 2.8, after the runner

**The control channel (`--control <name>`, version 47).** A tool operates the IDE over the named pipe `\\.\pipe\<name>`, with no
remote debugging port. The tool starts tblaunch, then connects. Source: `Sources/Control.twin`, `Sources/Ide/IdeControl.twin`.

- **The pipe** is made before any window exists, for the user who runs tblaunch only, with one client, once. Whoever holds it can
  do all that the IDE can: files, processes, the compiler.
- **Lines.** Each way, one JSON object a line, UTF-8, ended by a line feed. A request is `{"id", "op", ...}`, `id` a string or a
  number. Its answer is `{"id", "result"}`, or `{"id", "error", "code"}`, `error` a text for people and `code` one of `badRequest`,
  `noSuchOp`, `failed`. Answers may come in another order than their requests. A request with no `id` is carried out and not
  answered. Unknown members are ignored. An event is `{"event", ...}`, with no `id`.
- **The first line** is `{"event":"hello","contractVersion":47,"version":"47.0","mode":"ide","pid":n}`. `contractVersion` is the
  channel's version too.

| `op` | Members | Does |
|---|---|---|
| `load` | | loads the IDE's page, with the command line's project. **Nothing is loaded before it.** A second is an error |
| `cdp` | `method`, `params` | a DevTools protocol method on the IDE's page. `result` is the protocol's. Before `load` too |
| `subscribe` | `name` | that protocol event, from now on, as the event `cdp` (its domain must be enabled) |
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

**For the options table:**

| Option | Meaning |
|---|---|
| `--control <name>` | (version 47) A tool operates the IDE over the pipe `\\.\pipe\<name>` (above). `<name>` is 1 to 200 letters, digits, `-`, `_` and `.`; the tool should put a random part in it. Anything else, and a name in use, is refused (exit 2) |

**For the exit codes.** With `--control`:

| Code | When |
|---|---|
| `quit`'s | the client ended the run |
| 0 | the page called `Exit` |
| 1 | it could not start; no client connected within 20 s; the client went, stopped reading or sent a bad line; the page's WebView2 failed |
| 2 | a mistake in the command line, the name in use included, before any window exists |
| 3 | `--exit-after` ran out first |

Code 0 differs from `--script`'s 4: a tool that chooses File > Exit has what it asked for, and `exiting` says who ended the run. The
`why` of `exiting` is `quit`, `page`, `exit-after` or `failed: <why>`.

### For Versions

> ### Version 47 (date)
>
> `ide` can be operated by a tool over a named pipe. Approved by the owner on ... (PLAN-launcher.md, Phase 6; plan/CONTRACT-47-draft.md).
> Changes from version 46, all in section 2.8:
>
> - **Added**: `--control <name>`, its operations, events and exit codes.
> - **tblaunch is 47.0.** Nothing changes without `--control`, and the other verbs are unchanged.

## Not part of the contract

**The Node client**, `tools/tb-control.mjs`, is ours and not shipped. It starts tblaunch and connects, and gives what the docs repo's
`attach` gives (`send`, `evaluate`, `on`, `onClose`, `close`, with its time limits), so that a lane's code runs on either. Over those it
offers the runner's `tb.page` and `tb.ide`, loaded from `tb-std.js`. Opening a project, editing, building and debugging are these helpers,
as for a script.

## How it is built

- `Control.twin`, from the probe. `IdeControl.twin` has the operations and events; `Runner.twin` keeps the script's, and what both do
  goes into one module that answers to whichever asked. They are never on together.
- The places that ask whether a script runs mean four things: nobody is there to answer a box, links are not opened, the pixels
  are fixed, and who is told of an end. Each gets its own question, since `--control` answers yes to the first two only.
- Operations are carried out from a posted message, never inside a call of the page's.

## Checks

A new set `control` of the webview-ide job, win32 and win64:

- each operation and each event once; an answer for each kind of error; requests sent before `ready`; a script put in before `load`;
- the exit codes of the table, and no process left after each, the client killed during a compile among them;
- one project opened by a script and through the channel: the same events and the same page text;
- `twinBASIC.exe` (contract 44) with `--control`;
- `ide-refusals` with the new refusals.

Then the landing job and the whole webview-ide job, since the runner is split. `watches` on the channel is step 3, after the install.

## Put to the owner, and approved (2026-12-19)

1. **`load`:** nothing happens in the IDE until the tool asks for it. The cost is one more line for every tool.
2. **The page's `Exit` is code 0** under `--control`, where a script's run gives 4.
