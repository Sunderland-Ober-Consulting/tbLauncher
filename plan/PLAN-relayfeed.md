# The RelayFeed: tbIDEAutomation's compiler link over tblaunch's relay

A proposal for contract 61, put to the owner on 2026-12-27, who took it as it was; built the same day in tblaunch 61.0
(src/launcher/NOTES.md, "Contract 61"). It is the first gap of [facts-tbdocs-needs.md](facts-tbdocs-needs.md) section 2:
every tool of tbdocs waits for a settled compile. One change from the text below: the hold case holds fs `ReadFileContent`,
since the library applies a request only after `ready`, by when the file tree has gone.

## What is there now (tblaunch 60.2, tbIDEAutomation 0.17.0)

- **The library's link** (`IaCompilerLink`, `IaCompiler.twin`'s header has its feed and threading contract): told of
  compilers starting and ending, connections opening and closing, and each whole message both ways, it follows the newest
  main compiler's rounds (`IaCompileRule`, a port of tblaunch's CompileDone) and raises `compile.started` and
  `compile.ended {seq, pid, counts, rows, ms, files}`, the tap (`compiler.request`, `compiler.response`, with
  `compiler.tapDetail`), and `test.responseHeld`. It asks its transport back through `IaCompilerFeed`: `CanHold`,
  `Release`, `IdleState(pid)`, `Unread(pid)`. Given to the server (`IaServer.CompilerLink`, before `Start`), hello lists
  the tap, and `wait.idle`'s `compiler` condition gets the link's half: no compile in flight, the last `compile.ended`
  300 ms old. The link is called on the thread that serves the pipe, and calls nothing that waits.
- **The relay** (`Relay.twin`) runs on the form's loop, as the pipe does (`IdeAutomation`): no thread lies between them.
  Its reply hold (58.1) is the transport's half already: `RelaySetHold(MayHold, Hold)`, `RelayRelease(handle)`,
  `RelayHeldCount`. `MayHold(K, Channel)` is asked at each compiler data message's first frame; only when it says yes is
  the message collected whole and given to `Hold` before the page sees it. The event model (`RelayEvents`) is told of
  relays starting and ending (`RevRelayStarted`, `RevRelayEnded`), connections (`RevConnOpen`, `RevConnClosed`), every
  whole message both ways after it was sent (`RevMessage`), and those too long to join (`RevSkipped`, over 16 MB from the
  compiler, 64 KB from the page). `RelayUnread(R)` is the settle's "nothing unread". Nothing sets a hold client today.
- **The backend** (`IdeWebViewBackend`) answers every method past the lifecycle and the registry `unsupported`, and
  `IdleSince("compiler")` is never.

## Proposed

**`Sources/Automation/RelayFeed.twin`**, under `ide --automation` only (no other mode changes):

1. **The feed** (`Implements IaCompilerFeed`): `CanHold` true on every channel (the relay holds any data message up to
   16 MB); `Release(h)` is `RelayRelease(h)`; `IdleState(pid)` is the library's `IaCompilerIdle.IdleState(pid)`;
   `Unread(pid)` is `RelayUnread` of that pid's relay.
2. **The relay's events told to the link**, the connection number being the relay's `K + 1` (the link takes no 0):
   - `CompilerStarted(pid, isMain)` from `RevRelayStarted`; `CompilerEnded(pid, requested, why)` from `RevRelayEnded`
     (requested: the page ended it) and from the event model's finding that a compiler exited (not requested).
   - `Opened(conn, pid, channel)` from `RevConnOpen`, `Closed(conn)` from `RevConnClosed`.
   - `FromIde` from `RevMessage` of the page's messages; `Skipped` from `RevSkipped`, both ways.
   - **Each compiler message goes to `FromCompiler` once**: through `Hold` when `MayHold` said yes (the relay's
     `MayHold` is the link's `MayHold(K + 1)`, its `Hold` is `FromCompiler`, whose handle the relay parks), and
     otherwise from `RevMessage` after it was sent, when the link cannot hold it anyway (no hold pending on its channel,
     which is what `MayHold` answered). The one difference: a `compile.started` or `compile.ended` raised by a message
     that was not held reaches the client after the page has the message, not before; the link's header allows a
     transport that sends first. A hold asked between a message's first frame and its last is used by the next message.
   - `Tick` at the link's `DueMs`, from the form's timer.
3. **The backend's half**: `IaServer.CompilerLink` set before `Start`, with the link's `Server` set; `IdleSince("compiler")`
   from tblaunch's state (a main compiler running; not in Safe Mode; no restart pending), so `wait.idle {conditions:
   ["compiler"]}` works; and three methods served through the link:
   - `compiler.get`: `state` (`starting`, `idle`, `compiling`, `down`, `safeMode`), `pid`, `arch`, `lastCompile`; the
     rest of its members (`services`, `licence`, `addins`, `addinsRoot`) as their empty values, each a step later;
   - `test.holdResponse {channel, method, count}` (`HoldMethod`) and `test.releaseResponses` (`ReleaseAll`).

**Not in this step**, each a later step at the owner's word: `problems.get` (the link keeps no problems between rounds;
it is the panel's state, which the backend would read from the page), `compiler.crashed`, `compiler.restarted` and
`compiler.safeMode` events, `compiler.restart` and `setTarget`, `language.*`, and the edit versions (the header's "Not
yet").

## What changes for a client (contract 61)

hello adds `compiler.get`, `compiler.tap`, `compiler.tapDetail`, `compiler.request`, `compiler.response`,
`test.holdResponse` and `test.releaseResponses`; the events `compile.started`, `compile.ended` and `test.responseHeld`
come; `wait.idle`'s `compiler` condition is held when it holds, where it was never. CONTRACT.md 2.8, "The automation
channel", says so, with a section in `## Versions`. Nothing changes without `--automation`.

## The check

`jobs/automation.job.json` gets a case `compile` (`experiments/automation/`): an IDE on `projects/serve1` with
`--automation`; `compile.started` then `compile.ended` after `ready`, its `seq` 1, `counts` and `files` as tblaunch's own
CompileDone settles them (its log line); `wait.idle {compiler}` held after it; `compiler.get` says `idle` with the main
compiler's pid; `test.holdResponse` on an answer the page asks for after `ready` (a language `foldingRange` on opening a
file, or fs `ReadFileContent`), `test.responseHeld`, the page waiting, `test.releaseResponses`, the page going on; the tap
with `subscribe` gives `compiler.request` and `compiler.response` pairs. Under `system-load` too. The library's
conformance suite has no case for the link yet; it is run as it is, and stays 38 of 41.
