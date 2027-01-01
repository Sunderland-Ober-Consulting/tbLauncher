# What leaves the IDE: the clipboard, links and the network (contracts 89 and 90)

Written 2027-01-01 after 88.0. The owner picked the piece. Written against tbIDEAutomation 0.59.2 (SPEC.md 3.2, 5.1 and 5.12's `test.*`) and the page of BETAs 1064 and 1067.
**The owner took the five decisions as recommended on 2027-01-01.** Contract 89 is built ("Built so far"); 90 is not begun.

## What a client gets

| names | what they do | contract |
|---|---|---|
| `clipboard: "private"`, `ide.setClipboard`, `clipboard.get`, `clipboard.set` | the IDE copies to and pastes from a store of its own, which the client reads and writes; the user's clipboard is left alone | 89 |
| `shell: "intercept"`, `ide.setShell`, `shell.requested`, `test.openLink` | the client is told of a link that the IDE would open, which is not opened | 89 |
| `network: "off"`, `"record"`, `"on"`, `networkAllow`, `ide.setNetwork`, `network.requested`, `test.requestPackageList` | nothing reaches another machine but what the client allows, and the client is told what was asked for | 90 |

By the library's session's estimate (BRIEF-ui.md, 2026-12-30) the clipboard and the network open 10 more of the documentation's tools and 37 of its lane reproducers. Not counted here.

**Two defaults change, as SPEC.md has them**: once the capability is listed the clipboard is `private` unless the client asks for `system`, and the network is `record` unless it asks for `on`. Today both are left as the system has them, whatever `configure` says of the network.

## Measured

`jobs/outside-facts.job.json` (`20270101-204516-8888-f156`, 10 of 10) on the installed 88.0: the clipboard on BETA 1067 on both arches and on 1064, which agree in every fact; the network on both BETAs, win32, and with each way of stopping it. "Read" is from the code, not run.
The clipboard belongs to the window station, and a private desktop shares the user's. So that unit runs on a window station of its own (`experiments/outside-facts/station.py`), and stops before it writes anything when it is not.

**The clipboard**
1. **The IDE copies and pastes in three ways**: the code editor asks the compiler (`copyClipboardIDE`, `readClipboardIDE`), whose process has the system's clipboard; a text box is the browser's own, with the events `copy`, `cut` and `paste`; the rest is the web's clipboard API, 21 places (read).
2. **All three can be turned to a store of ours, in the page**: with that, the system's clipboard kept its text through a copy, a cut and a paste in the editor and in a text box, one in a shadow root as an add-in's has, `execCommand('copy')` as the Object Browser does it, and the Project Explorer's Copy, Paste and Copy Name. An undo after a paste works as before.
3. A paste's event comes with an empty clipboard too, so the store can be pasted from when the system has nothing.
4. **The Project Explorer's Copy puts no text there**: a file is `twinbasic/uris;<its path>` as HTML, which its Paste reads. The library's store holds text alone.
5. Not turned: a page in a frame, and the web panel, which are documents of their own (not run); a program that the IDE runs, and an add-in that uses Windows' clipboard itself, which are not the IDE's copy and paste.

**Links.** 6. The page opens a link by the host's `Shell` alone, 6 places, and two offers by `window.open`, which is refused already (read). Under `--automation` no link is opened today, and the client is not told.

**The network**
7. **The page asks for nothing outside by itself** from its start until a project is open. It asks for the package server's lists and packages when told to, for an error report, and for an AI service that the user has set up (read).
8. **A hold by the DevTools domain `Fetch` stops what the page asks for, with the whole address**, a worker's request and a redirect's second step too. It misses a WebSocket, a shared worker, and what a page in a frame asks for. Put on the frame too, it stops that one's requests, and still neither of the other two.
9. **A proxy on this machine, named in the browser's arguments, stops all of it**, the web panel too. Of a plain address it has the whole, of a secure one or a WebSocket only the host and the port. It has to drop a request, which the page sees fail; an answer of 403 is an answer. The browser asks again for some that were dropped (twice for a `fetch`, three times for the panel).
10. **The browser engine makes connections of its own**, in every run: to Google's and Cloudflare's servers for names, past the proxy, and to `config.edge.skype.com`. **With four switches more none is made**: with them and the proxy, no process of the IDE's had a connection to another machine in 50 s of use (`quiet-32`).
11. The compilers made none in any run. An add-in runs in the compiler's process, and what it asks for by itself no way here stops.
12. The hold costs 2 ms for a file of the page's, which is why the page's own address is let through first. The browser's arguments are fixed when it starts, so the proxy is there in every run under `--automation`, and passes on what the setting lets through.

13. Left free, a page in a frame and the web panel both reach the system's clipboard; a script in each document stops them (`frame-32`, `20270101-205643-27392-fd1a`, where the frame's part under the script did not run; the unit `clipboardframes` has it).
14. The page can call its host and wait for the answer, in a paste event too, in under 1 ms.

Not measured: the proxy behind a company's own; how long the proxy's own work takes in tblaunch; a secure WebSocket.

## How it is to work

1. **The clipboard**: a page hook, `OutsideHook`, has the store's text and turns the three ways of fact 1 to it. What is copied goes to the host, which puts it in the library's store. **As built the page keeps no text**: the library answers `clipboard.set` without telling the backend, so the page asks the host at each copy and paste (fact 14). Under `system` the hook lets all through.
2. **Links**: `Shell` and the refused window emit `shell.requested {url}`. Under `run` the link is opened in the user's browser. Any other command than a link is not run, as today.
3. **The network, both ways of facts 8 and 9**: the hold first, which has the whole address and fails at once, on the page, its frames and its workers; behind it the proxy, for what the hold does not see; and the switches of fact 10. Each asks the library's `LetsThrough` when a request comes, so that `ide.setNetwork` holds from the next one on.
4. What the proxy alone sees is told once, though the browser asks again within a second.

## Decisions

All five were taken as recommended, (a) each time, by the owner on 2027-01-01. On 4 the owner added that the last of it, what no way here stops (fact 11), is for later and for PELoader: once it can run as a shim that sandboxes the processes started through it, on Windows too,
it limits them to all but a direct `syscall` instruction.

1. **One contract or two.** (a) Recommended: **two: 89 the clipboard and the links, 90 the network.** The first is measured whole and small, and can serve its tests at once. The network needs a proxy inside tblaunch, a server and a part of every run, which is to be checked by itself. (b) One: one install fewer.
2. **A file copied in the Project Explorer** (fact 4). (a) Recommended: **it is kept in the page beside the store**, so that Paste works as it does; `clipboard.get` then gives `text: null` and no format, and a `clipboard.set` or another copy replaces it. (b) Its path as the text: then a client can read it, and a paste in the editor puts a path
   where the IDE puts nothing. (c) The library is asked for a format of its own: a client can tell that files were copied, and this waits for a release of it.
3. **A page in a frame, and the web panel, under `private`** (fact 5). (a) Recommended: **they can neither copy nor paste there**, so that nothing reaches the user's clipboard, and CONTRACT.md says so. No test asked for so far copies in one. (b) They share the store: more to build, and a page of someone else's could read what the client put there.
   (c) They use the system's: then `private` is not.
4. **How the network is stopped** (facts 8 to 10). (a) Recommended: **the hold, the proxy and the switches.** SPEC.md says "nothing leaves". (b) The hold alone: no server in tblaunch, and WebSockets, shared workers, the web panel and the browser's own connections go on.
5. **What `network.requested` says of a request that the proxy alone saw.** (a) Recommended: **its `url` is `https://<host>/` or `wss://`'s as far as it is known, and its `method` `CONNECT`**, so that a client sees that the rest is not known. (b) It is not told: then the client does not know of it.

## Built so far

**Contract 89, steps 2 to 4 but the install** (2027-01-01): `OutsideHook.twin`, with `HostApp.AutomationClipboard`, `IdeAutomation.twin` and `WebPanel.twin`. On the 89.0 sources, on BETA 1067:
- `automation` 125 of 126 without its load units (`20270101-210513-56284-a4b4`), those after it (`20270101-211820-37564-3bae`); conformance 165 tests, 114 passed, 51 skipped, none failed. The one was `layout`, whose check read the panels before the tool windows and could compare those of two moments:
  mended in the check, and it passed 6 of 6 after it on both arches (`20270101-211916-51096-c2d3`, `20270101-211932-43412-b57d`, `20270101-211948-24812-7e45`);
- `relay-hold` (`20270101-210451-45288-2770`) and `ide-handle` (`20270101-210457-47420-f9e9`) 3 of 3; `ide-tree` 26 of 26 (`20270101-211056-55584-8357`, its `edit-load` `20270101-211837-53332-5111`);
- `landing` 30 of 31 (`20270101-211434-49668-4809`; `3-run`, 1067's own error, its samples 88.0's).

On BETA 1064 the units `clipboard*`, `links*`, `editor*` and `input*` (`20270101-211003-37800-e1b7`).

Not checked: a link opened for real under `shell: "run"`; an add-in's own copy and paste, but for a text box in a shadow root as one has; the form designer's copy and paste of controls; an image copied.

## Steps

1. The decisions. A word to the library's session of 2 and 5, whose protocol says neither.
2. Contract 89: the hook, the store and `clipboard.private`; then the links with `test.openLink`. A run of its own for a copy in a frame and in the web panel first.
3. Its checks, on a window station of their own as the facts job's, on both arches and on BETA 1064: each way of fact 1, `clipboard.set` and a paste at once after it, `ide.setClipboard` both ways, the system's clipboard unchanged. The library's suite, whose clipboard cases stop skipping.
   No check opens a link for real (`run`): that is the owner's to see.
4. The texts, every job, the install at the owner's word.
5. Contract 90, in the same way: the proxy alone against a test of its own, then the hold, then the settings. Its check counts the connections of every process of the IDE's, as `quiet-32` does.
