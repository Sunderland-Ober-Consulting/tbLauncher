# The control client, for the docs repo's `tb-ide-control.mjs` (step A)

Sent to `tbdocs-12` on 2026-12-20. Source: `tools/tb-control.mjs` (the client), CONTRACT.md 2.8 (the channel, contract 49), and
`experiments/docs-lanes/control-ide.mjs` (a lane's `launchIde` and `attachIde` over the channel, which eleven of the docs repo's IDE lanes passed on).

## Loading it

`tools/tb-control.mjs` stays in this repository; the docs module imports it from the path an environment variable gives (agreed). Use
only `connectControl` and `controlName`. `startControl` imports the docs repo's `tb-ide.mjs` from the main checkout's fixed path, so in a
docs worktree it would mix two checkouts: call `launchOnDesktop` yourself, as below. `controlTb` and `startServe` are not for shoot_docs.

## Starting and connecting

```js
const name = controlName();                         // "tblaunch-<pid>-<16 hex>": the pipe's name, random
const run = await launchOnDesktop({ exe: tblaunch, args: ["ide", project, "--ide", installExe, "--udf", profile, ...IDE_FLAGS, "--control", name],
                                    desktop, env, tag });
let ended = false; run.exited.then(() => { ended = true; });
const c = await connectControl(name, { over: () => ended });   // options: timeout (ms a call may take, default 30000), events
```

- `tblaunch` is a tblaunch exe; a copy named `twinBASIC.exe` takes no `ide` verb (it is the default). `--ide <installExe>` names the
  install whose page, page server and compilers it uses.
- `--control` refuses `--script`, `--shot` and `--buildAndExit32/64`, and needs a state option: `--no-save-ide-settings` (in `IDE_FLAGS`)
  is one. `--default-settings` is tblaunch's own equivalent of `BLANKED_KEYS`; with the defaults hook it is not needed.
- **The pid** is `run.pid`, tblaunch's own; `c.hello.pid` is the same. Ending it by pid ends the page server, the WebView2 and every
  compiler with it (they are in its job). There is no separate IDE process to find.
- **The exit:** `run.exited` (the code, or null if killed) and `run.finished`, as for any program on a desktop. Before it,
  the client sees the event `exiting` (`c.exiting = { code, why }`, `why` one of `quit`, `page`, `exit-after`, `failed: <text>`).
  Codes: `quit`'s code; 0 the page called `Exit` (File > Exit); 1 could not start, no client within 20 s, the client went or
  sent a bad line, the WebView2 failed; 2 a command-line mistake (the name in use included); 3 `--exit-after` ran out.
- `connectControl` tries the pipe every 100 ms for up to 20 s, then waits up to 30 s for `hello`
  (`{ event: "hello", contractVersion: 49, version: "49.0", mode: "ide", pid }`, kept as `c.hello`). It then subscribes to the
  events `attachIde` and `tb-wire.mjs` listen for (`Page.javascriptDialogOpening`, `Network.webSocketCreated`, `...Closed`,
  `...FrameReceived`), without waiting for the answers.

## The connection, against `attach`'s

| member | over the channel |
|---|---|
| `send(method, params, { timeout })` | the protocol method on the IDE's page; `result` is the protocol's. Works before `load` |
| `evaluate(expression, { awaitPromise, timeout })` | `Runtime.evaluate` with `returnByValue`, through `send`; returns `result.value` |
| `on(f)` | `f({ method, params })` for each **subscribed** protocol event only (the port sends every event of an enabled domain). `c.subscribe(name)` adds one; its domain must be enabled |
| `onClose(f)` | when the pipe closes, which is when tblaunch ends |
| `close()` | closes the pipe, **which ends the run** (exit 1, every child with it) |
| `request(op, members, { timeout })` | the channel's own operations, below |
| `quit(code)` | ends the run with that code |
| `events(since)`, `seq()`, `onEvent(f)` | the channel's events, kept from the start: `events(since)` from an index, `seq()` the count, `onEvent(f)` from now on (returns an unsubscribe). This is the `events` member agreed; over the port it is null |
| `hello`, `exiting`, `name`, `socket` | as above |

`dialogs`, `pageBlocked` and `wire` are yours to set in `attachIde`, as over the port (control-ide.mjs does it).

## Operations (`c.request`)

| op | members | does |
|---|---|---|
| `load` | none | loads the IDE's page with the command line's project. **Nothing is loaded before it**; a second is an error |
| `cdp` | `method`, `params` | what `send` uses |
| `subscribe` | `name` | what `subscribe` uses |
| `window` | `state` | `maximized`, `normal`, `minimized`, as a person would |
| `answerDialog` | `answer` | the host's next native file dialog gets this path, `""` cancels; answers queue |
| `log` | `text` | a line in tblaunch's log |
| `quit` | `code` | what `quit` uses |

**The defaults hook, and `load`:** `load` takes nothing. Put the hook in first, then load, all on the one connection:

```js
await c.send("Page.enable");
await c.send("Network.enable");
await c.send("Page.addScriptToEvaluateOnNewDocument", { source: hookSource(fixes) });
await c.request("load");
// then wait until main.htm is loaded and the hook's marker is set (control-ide.mjs polls `location` and `window.__tbDefaults`)
```

No reload and no second connection.

## Events (`c.events()`, `c.onEvent`)

`{ event, ... }`; the relay's carry the compiler's `pid`.

- `ready`: the WebView2 exists (requests that need it wait for it).
- `compiler`; `additional: true` for the import dialog's second compiler, which gets no other relay event.
- `compilerEnded`, with `why`.
- `done` and `settled`, with `round` (0 first, then one more each compile), `problems` and `files`; `settled` may have `byLimit` or `byQuiet`.
  A round whose compiler ends first gets `compilerEnded` and no `settled`.
- `console`, with `text`. `build`, with `verdict` (`built`, `failed`, `refused`, `notStarted`) and `detail`. `ev`, with `text`.
- `safeMode`, with `crashed`: the page asked for a Safe Mode compiler. **Treat a compile you wait for as failed.**
- `modelStopped`, with `where` and `error`: no relay event follows it.
- `dialog`, with `title`, `kind` (`open`, `save`, `folder`), `answer` and `queued`. `link`, with `url`: the link is not opened, and the page is told it was.
- `cdp`, with `name` and `params`: what `on` delivers.
- `exiting`.

## Errors and time limits

- A call's limit is `timeout` (connect's default 30 s; a call can pass its own; 0 is none). Its text is the same as `attach`'s:
  `<method> had no answer in <n> s -- the page may be blocked by a javascript dialog or a synchronous host call`.
- `evaluate`: a page exception throws `exceptionDetails.exception.description`, as `attach`'s.
- An error tblaunch answers is `new Error(text)` with `.code` `badRequest`, `noSuchOp` or `failed`. **This differs from `attach`**: a
  protocol error over the port is `JSON.stringify(m.error)`; over the channel it is tblaunch's text, `code` `failed`. Not compared yet
  for the same failure: do not match on that text.
- Closed: pending calls fail with `the control channel closed (exit <code>: <why>)` (the part in brackets when `exiting` came);
  a call after it with `the control channel is closed`. Over the port: `the DevTools connection closed` / `... is closed`.
- Connecting: `the pipe <name> did not open: <code>`, `the program ended before the pipe <name> was open`, `no hello in 30 s`.

## What does not work over the channel

Anything that attaches to another target by port: the WEBPAGE pane (`webpage`) and the help add-in's window (`help`, not tried), and
`Target.*` calls, not traced to their setups. The page's alert, confirm and prompt boxes stop the page until answered with
`Page.handleJavaScriptDialog`, as over the port.

## The docs repo's conditions

Its prose names no channel, operation, event or message: describe behaviour ("a second way to reach the IDE, through a named pipe the
launcher opens"). It does not say where the launcher comes from.
