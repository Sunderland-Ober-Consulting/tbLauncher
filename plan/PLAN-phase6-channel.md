# Phase 6: the control channel and `serve`

**Done (the owner approved the design with all five proposals, 2026-12-19).** `ide --control` (contract 47) and `serve` (contract 48)
are built and checked. **`--ahead` is not built (the owner, 2026-12-20).** PLAN-launcher.md's Phase 6 asked for JSON lines over a named
pipe or stdio, commands and events, a small Node client, and `serve`; it was done when one of the docs repo's lanes, rewritten in a
scratch copy to use the channel, passed (`watches`, step 3). What stays here is the design in force: the messages, the operations, the
decisions and the evidence for them.

## In short

- **Two programs, one message format.** `tblaunch ide --control <pipe>` lets a tool operate the IDE; `tblaunch serve` compiles with no
  IDE, over its standard input and output.
- `ide --control` is a second way in to the script runner's operations, events and JSON.
- `serve` keeps a project open: that saves nearly all of a compile's start-up, and the 1 s wait for the licence before every build but
  the first.

## Where the time goes (why `serve` keeps a project open, and why `--ahead` was dropped)

From the process's start to the diagnostics, medians (PLAN-launcher.md, Phase 1b's results, diag-load / Sample 1):

| Stage | ms | Saved by a compiler started ahead | Saved by a project kept open |
|---|---|---|---|
| the process, to its 42 bytes | 142 / 147 | yes | yes |
| root connect, PreInitialize, Initialize | 8 / 5 | perhaps | yes |
| LoadProject, packages included | 433 / 470 | no | yes |
| AllProjectsLoaded, the sockets, the file tree | 9 / 9 | no | yes |
| StartCompiler to the compile's end | 5 / 6 | no | no: this is the compile |

A build waits for the licence's answer too, which comes 0.98 to 1.03 s after StartCompiler (35 runs, facts-protocol.md). StartCompiler
follows LoadProject, so a compiler started ahead cannot have the answer ready. A project kept open has it from its second build on;
`doBuild` itself takes 14 to 24 ms. **`--ahead` measured (2026-12-20; NOTES.md, "A compiler started ahead, for `serve`"):** about 0.2 s
of a 0.85 s open when the opens are apart, nothing sure when they follow at once, for 2.1 GB of private memory on win64: not built.

## The messages, for both

- One JSON object a line, UTF-8, ended by a line feed.
- **Request:** `{"id": <any>, "op": "<name>", ...}`. **Answer:** `{"id", "result"}` or `{"id", "error": "<text>"}`, as the runner's.
  `code` is added to an error where a tool must tell one from another (`busy`, `noSuchOp`, `badRequest`, `compilerEnded`). Answers may
  come out of order.
- **Event:** `{"event": "<name>", ...}`, with no `id`.
- **The first line is tblaunch's:** `{"event":"hello","contractVersion":N,"version":"N.n","mode":"ide"|"serve","pid":n}`. The contract
  version is the only version: the channel has none of its own.
- An unknown op is an error, an unknown member is ignored. A line that is no JSON object ends the connection, since what follows it
  cannot be trusted.
- A request is at most 64 MB. What the client has not read waits in memory, at most 256 MB; past that the connection ends, so a client
  that stops reading cannot stop the IDE.

## Part 1: `tblaunch ide --control <name>` (contract 47)

**The pipe.** tblaunch makes `\\.\pipe\<name>` before any window exists, and the tool that started it connects.

- The tool picks the name, with a random part. A name already in use is exit 2.
- One client, once. None within 20 s: exit 1.
- **When the client's end closes, the run ends** (the owner), exit 1, with every child: a tool that dies leaves no IDE on a desktop
  nobody sees. `quit` ends it with the code given.
- Only the user who started tblaunch can open it: the access list is written out, since the default one lets every user read. Remote
  clients are refused. Whoever holds the channel can run anything the IDE can, as with a DevTools port; a port is open to every program
  on the machine, and this is not.

**The operations are the runner's**, with the names and members they have now (CONTRACT.md 2.8): `cdp`, `subscribe`, `window`,
`answerDialog`, `log`. `exit` gets the name `quit` as well. Not over the channel: `readFile`, `writeFile`, `sleep` and `wake`, which a
Node program has of its own.

**The events are the runner's too**: `compiler`, `compilerEnded`, `done`, `settled`, `console`, `build`, `safeMode`, `modelStopped`,
`ev`, `cdp`. Three are new:

| Event | When |
|---|---|
| `ready` | the IDE's WebView2 takes `cdp`. A request before it waits |
| `dialog` `{title, kind, answer}` | the host was asked for a native dialog; `answer` is what it got, `""` for cancelled |
| `exiting` `{code, why}` | the last line before tblaunch ends: the page's `Exit`, `quit`, a failure |

**The plan's commands** (open, compile, edit, build, run, debug, evaluate) are `tb.ide`'s and `tb.page`'s helpers, which are JavaScript
over `cdp`; the Node client loads the same source (`tb-std.js`, or the docs repo's modules it is to be generated from), so a script and
a Node tool call the same code.

**Dialogs.** `answerDialog` queues an answer before the dialog comes, as for a script; with none queued it is cancelled, and the
`dialog` event says so. Asking the client while the dialog waits is not offered: the page's call is synchronous, so nothing else could
be answered meanwhile.

**Safe Mode** is the event `safeMode`, and the client's `settled` fails on it, so a compile in Safe Mode cannot read as a clean one. No
exit code: the tool decides.

**With other options.** `--control` is refused (exit 2) with `--script`, `--shot` and `--buildAndExit32/64`. `--exit-after` gives exit
3, as with a script. A tool passes `--no-save` or `--settings`. The browser's arguments are the shipped shell's, not the runner's, as no
second page shares the browser; a tool that takes pictures adds its own through `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`.

## Part 2: `tblaunch serve` (contract 48)

`tblaunch serve [--ide <exe>] [--harness <file>] [--liveness on|off] [--community] [--no-cache-server]`

**Standard input and output, one project at a time.** It needs no desktop, window or pipe name, so it suits CI. The end of its input
ends it, exit 0, and its compiler with it. Notes and failures of its own go to standard error. **More at once is more processes**:
`Session.twin` holds one session in module variables, so a tool with four lanes starts four `serve`s, and a crash in one costs the
others nothing.

| Op | Does | Result |
|---|---|---|
| `open` `{project, arch, compilerOptions, package, projectId}` | ends the project that is open, then loads and compiles this one, in a compiler of its own | the run object of `compile --json` (3.2) |
| `edit` `{file, text}`, or `{edits: [...]}` | gives the compiler the new text and waits for the compile. **Nothing is written to disk** | `rows`, `counts`, `ms` |
| `build` `{out, register}` | as the `build` verb | `exit`, `message` and the fields of 3.3 |
| `run` `{...}` | as the `run` verb without `--exe`, its output as `console` events too | and the fields of 3.4 |
| `evaluate` `{expression}` | as a case of `run --tests` | `{pass, detail}` |
| `close` | Shutdown, as at the end of `compile` | the compiler's exit code |
| `status` | what is open | `{project, arch, compilerPid, state}` |
| `quit` `{code}` | `close`, then ends | |

- `exit`, `message`, `liveness`, `phases` and the limits mean what they mean for the verbs. A failed compile is a `result` with its
  `exit`, not an `error`: an `error` says that the request was not carried out.
- One request at a time, `status` and `quit` apart; another is refused with `busy`.
- **After a crash, a limit or a liveness verdict the compiler is ended** and the state is `ended`. Nothing starts again by itself, so
  `serve` has no Safe Mode; the next `open` gets a new compiler.
- Events: `compiler`, `compilerEnded`, `console`, and `phase` `{name}` as each begins.
- `open` always takes a new compiler: the page never loads a second project into one.
- **Debugging** (breakpoints, steps, variables) is not in `serve` (the owner). `ide --control` has it through the page.
- **A compiler kept for hours** grows, by about 0.1 MB an edit of a small project and 2.5 MB a step with tblaunch's own sources, and
  does not slow down (step 4; NOTES.md, "A compiler kept open"). Contract 48 says what `serve` does about it.

## How it is built

- **`Control.twin`**: the lines, the queue and the limits, for both programs. A thread reads and another writes, each keeping to what
  `ChildErr`'s thread does (no twinBASIC runtime code), and a message posted to a hidden window hands the lines to the main thread. The
  pipe is opened overlapped: on a synchronous handle a waiting read holds up every write. The main thread takes the client's data for
  50 ms at most before timers, paints and keys get their turn. The broker's pipe server is not reused: its loop waits on a completion
  port, not on messages, and its source is the docs repo's.
- **`Runner.twin`** is split: the operations and events go into a module that answers to whoever asked, the runner's page or the
  channel. `Session.Compile` is split into open, work and end; the verbs call the three in a row. `tools/reset-check.mjs` keeps the
  state clean from one compile to the next.
- **The Node client**, `tools/tb-control.mjs`, starts either program, matches answers to requests, and gives `send`, `evaluate` and `on`
  as the docs repo's DevTools connection does.

## Steps and checks

1. Probe of the pipe: done (`jobs/control-pipe.job.json`; NOTES.md, "The control channel's pipe").
2. Contract 47, `ide --control`, with the client: done (NOTES.md, "Contract 47").
3. The lane `watches` (four tests; a scratch copy with the client in place of the DevTools connection) passes, with ten more lanes
   (NOTES.md, "The docs lanes on the control channel"). Phase 6's criterion is met. Nothing in the docs repo changed.
4. Probe of a compiler kept open, with no IDE: done, and it works (`jobs/serve-probe.job.json`; NOTES.md, "A compiler kept open").
5. Contract 48, `serve`: `plan/CONTRACT-48-draft.md` (removed; in git), built.
6. `--ahead`: measured, not built (above).

**Checks for a change here:** every probe and test from a job file. After a change to the runner or `Session`: the landing job, the
whole webview-ide job and the run checks. For `serve`, each project of the corpus opened in one process, one after another, must give
what `compile` gives, and an `edit` what `compile` gives for the same text on disk.

## Open

- `--ahead` (one compiler kept started, of the variant last used, for the next `open`; one, not one for each variant) stays unbuilt
  unless the owner asks. It departs from "a pool, one for each common variant" (2026-10-05), and the plan's reason for the pool
  predates the numbers above.
