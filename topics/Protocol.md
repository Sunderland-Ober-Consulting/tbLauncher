# The protocol between the twinBASIC IDE and its compiler

The IDE's page talks to its compiler over WebSocket connections: a binary root channel, a binary file-system channel, JSON
language and debugger channels, the designer (formImage) channel and liveBackup. tblaunch's relay sits between them.

## Where it is written down

| file | holds |
|---|---|
| [PROTOCOL-client.md](../PROTOCOL-client.md) | the protocol as the IDE's JavaScript sends and reads it: envelopes, every request, push and notification, by build |
| [PROTOCOL-verified.md](../PROTOCOL-verified.md) | what captures of real sessions confirmed or corrected, section by section; section 13 the requests sent one by one |
| [REPORT.md](../REPORT.md) | the transport: how the page and the compiler find and open each connection |
| [plan/facts-protocol.md](../plan/facts-protocol.md), [plan/facts-host.md](../plan/facts-host.md) | the facts the plans rest on, each as of the commit or beta it names |
| [src/launcher/NOTES.md](../src/launcher/NOTES.md) | the evidence of each step, by heading |

**Reading the IDE's `ide\main.js` comes before any byte analysis**: it holds the whole encoder and decoder, and
PROTOCOL-client.md cites it by offset. Read it from an install, and keep any readable copy of it under the temp folder,
never in a repository.

## Rules

- Findings go to PROTOCOL-verified.md and a NOTES.md section. A scenario that sends a request waits for an answer or a page
  state, never for silence.
- The silence after a request says nothing by itself: the compiler answers no request it has no name for, and many it has.
- A capture is never committed here: it holds the licence key ([WIP.md](../WIP.md), rules).

## Left

- **Root request 35** needs the TBA host, which tblaunch does not have. The pushes 235, 238 to 241, 244, 246, 247 and 251 to
  254 have no capture. Whether the compiler acts on request 34 or drops it, the wire cannot show.
- **`tblaunch decode` has no beta**, so it reads a capture's request 30 in its pre-1045 layout; giving it one is a contract
  change, the owner's to say.
- **The pipe's cost to the page**: a time taken inside tblaunch to split a result, the cost around
  `CallDevToolsProtocolMethod`, and `Fmt.JsonQuote`'s call per character, left at the owner's word. **The relay's forwarding
  thread** (a thread that reads the page's language connection and sends at once, the cause the relay's split works round)
  is deferred to 2027 (the owner).
- The compiler's two faults that tblaunch works round, a completion that arrives in one read with its edit and a folding
  request that arrives before a breakpoint-only change: NOTES.md, "The relay's split on the language channel" and "The fold
  hold". A compiler fix would let both workarounds go.
