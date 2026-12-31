# Elements and input over the automation channel (contracts 80 and 81)

Written 2026-12-31 after 79.0. The owner picked the piece and had its facts measured (2026-12-31). Written against tbIDEAutomation 0.48.0 (SPEC.md 4, 5.2, 5.3
and 5.8, `IaElement.twin`, `IaInput.twin`) and the page of BETA 1067. **The facts are measured, the owner took the five decisions as recommended (2026-12-31), contract 80 is built, on 0.50.0, and installed as 80.0, and contract 81 is built, on 0.51.0, and installed as 81.0.**

## What a client gets

| names | what they do |
|---|---|
| `element.find`, `describe`, `tree`, `items`, `bounds`, `hitTest`, `wait`, `element.destroyed` | the IDE's controls: what they are, where they are, what they show |
| `input.pointer`, `drag`, `key`, `text`, `lastPress` | the mouse and the keyboard, as a person's |
| `element.click`, `hover`, `scrollIntoView` | the two together, aimed by the library |

By the library's count 60 of the documentation's 68 tools still to be ported need these ([BRIEF-ui.md](BRIEF-ui.md)). The menus, the editor's requests and the designer are not in this plan.

## Measured

`jobs/element-facts.job.json` over `projects/debugger-facts` with a file of 600 lines and 90 small ones added: `20261231-015856-172712-7ef6` on BETA 1067; before the project tree's steps were right,
`20261231-015501-97860-9d3b` on 1067 and `20261231-015612-105492-c5a1` on 1064. 10 of 10 units each. The two BETAs, and the win32 and win64 tblaunch, agree on everything but times and counts of changes. The project
tree's facts (7, and the double click in 16) are BETA 1067's alone.

**The tree**
1. **About 2,150 elements with a file open**, half of them inside the code editor; about 520 have an id, a command, a text or an input of their own, and about 230 of those are shown. One reading of all of them, with
   rectangles and styles, takes the page 10 to 20 ms, and the 520 are 51 KB of JSON.
2. **The project's settings are the large case**: 11,400 elements, 5,700 of them with something of their own, 600 KB. The first reading took 2.1 to 2.4 s, all in the styles, and each later one about 70 ms.
3. **A copy of the rectangles cannot answer a hit test.** With no order of stacking in it, it named another element at 13% of 1,000 points with a file open, at 58% with the settings open and at every point with a menu open. The
   page's own answer takes 0.01 to 0.06 ms a point.
4. **An icon knows its command** (`boundCommand`, 57 elements, the undo and redo icons with two each); **a menu's item does not**: nothing on it names one.
5. The only shadow root was a tool window's; no frame. Ids are unique but for two of the editor's own (`zoneId`, `overlayId1`).

**What changes**
6. **The toolbar, the tabs, the status bar and the console's entry stay the same objects** through edits, compiles, a menu, a theme and a restart of the compiler. The code editor is a new object when another file is shown.
7. **The project tree's rows do not last**: a compile, a change of theme and a restart each draw them anew. A scroll does not, and every row is in the page whether it is in view or not.
8. **An edit is the busy time**: ten letters and their compile made 12,000 to 18,000 changes in 3.5 s, up to 977 in one turn of the page. At rest there are two a second, the caret's.

**Input, through the DevTools protocol, on a private desktop**
9. **All of it works there**: the focus, typing, right presses, a splitter dragged. The page has the focus from the start.
10. **Each call was answered after the page had been given its event**, so a step is done when its call is answered. Most took 1 to 25 ms, some up to 100 ms.
11. **The keys are the IDE's**: F9 set a breakpoint, F5 ran the project and did not load the page again, Ctrl+F opened the IDE's own search. F9 held for 700 ms counted too.
12. **One press that carries 2 selects no word in the editor**, though the page is given a `dblclick`; two presses, counted 1 and 2, do. SPEC.md 5.2 has `element.click` send the one press.
13. **One wheel event moves the editor 50 px, whatever its delta** (100 to 1,200). SPEC.md 5.3 has `deltaY` in pixels.
14. **A minimized window takes input** as before: the press and the key arrived, and the page went on calling itself visible.
15. **A tab's drag** begins and ends with no box and nothing held, intercepted or not. Whether a drop lands was not tried. The Save icon's tooltip is the browser's own, so it is no element, and `:hover` did not hold
    over it although the page's own `mouseenter` had run.

**The focus**
16. **An open gives the editor the focus before it says it is open**, from the page's rest, from the DEBUG CONSOLE and during a compile, and nothing took it away in the 2.5 s after. A letter typed at once went to
    the line opened. A double click in the project tree does the same; a single press there leaves the focus in the tree. A restart takes it for 3 ms and gives it back.

**Drops** (`jobs/element-facts.job.json`'s `drag` and `dragplain`, `20261231-152507-47588-37b8`, BETA 1067, win32 and win64 alike)
17. **A drop lands**: a tab beside another, a file in a folder (the file is moved), a panel beside another. Nothing is held, no box comes, and a click works after it.
18. **The mouse alone does it, and as a person's does**: `dragstart`, `drop`, `dragend`, and no `pointerup`. With the drag intercepted (`Input.setInterceptDrags`) and its data sent back, the drops land too, with a
    `pointerup` and a `mouseup` after them; the browser's word of the drag came after the move's answer in 3 of 8 drags.
19. **A drop needs a `dragover` at its place, and a move onto another element gives only a `dragenter`.** The tab dropped by the mouse alone went nowhere for that. In a drag the page marks a tab (`tabDropZoneLeft`,
    `tabDropZoneRight`), a folder (`folderDropZone`, on the row's outer element) or a panel (`dockWithinLeft` and its like).

## How it is to work

1. **A hook in the page keeps the handles**: a number for each element it has told of, for as long as the element is in the page, and `element.destroyed` when it goes.
2. **The tree is read when a request needs it**, not kept up to date: by fact 8 a copy that follows every change is the dear way, and by fact 1 a reading is cheap.
3. **The hit test is the page's own** (`elementFromPoint`, through shadow roots), by fact 3.
4. **Input goes by the DevTools protocol**, as `console.execute`'s Enter does today; a step's `Done` is the call's answer (fact 10).
5. **`ide.get` and the other models stay as they are.** `dropTarget` (0.48.0) is given on the element the IDE marks in a drag.

**The library asks for the tree at once, and the page answers later.** `IaElementTree`'s `Node`, `Children`, `Parent` and `HitTest` are functions, called on the thread that the WebView2 answers on, so tblaunch cannot ask the page
inside one. That is decision 2.

## Decisions

All five taken by the owner as recommended (2026-12-31).

1. **One contract or two.** (a) Recommended: **two**: 80 the elements, 81 the input with `element.click`. Each can be checked alone, and the first already serves the tests that only look. (b) One, larger, which
   opens the ported tools at once.
2. **How the tree gets to the library.**
   (a) Recommended: **ask the library's session for one call before a request reads the tree**, which the backend completes later, as `SetBreakpoint` does since 0.47.0: tblaunch reads the page, with the hit at the request's point, and
   completes it; the functions then answer from that reading. It needs a release of the library.
   (b) No change to the library: tblaunch keeps a copy that follows the page's changes. By facts 3 and 8 it needs the order of stacking too, costs most while a person types, and can be behind the page when a press is aimed.
3. **What counts as an element.** (a) Recommended: **what has a meaning in the IDE** (fact 1's 520): controls, texts, rows, panels, and the code editor as one element with its caret. (b) Every element of the page, 2,150 to 11,400, most of them
   with nothing to say.
4. **A project tree row's handle** (fact 7). (a) Recommended: **it stays with the row's file or folder** when the row is drawn anew. (b) It goes with the drawing, so that every compile makes a client's handles `stale`.
5. **The two places where SPEC.md does not fit the page** (facts 12 and 13). (a) Recommended: **tell the library's session, and ask that a double click be two presses**, and what `deltaY` is to mean where the IDE moves by
   steps. (b) Work round both in tblaunch: a press of 2 sent as two, and a long wheel as several events.

**Taken before them:** the pin at 0.48.0, protocol 1.7 (the owner, 2026-12-31), and checked.

### What the library answered (0.50.0, protocol 1.9, 2026-12-31)

- **Decision 2:** a backend implements `IaElementSource` in place of `IaElementTree`: each request has a reading of its own, completed later, with at most one point and one list.
- **Decision 5:** `element.click` with `clickCount` n sends n presses; `input.pointer` `click` still sends one that carries its count. The wheel's deltas are the event's own values, no distance.
- **For contract 81:** a down step's `Done` must name the element the press landed on.

### Built so far (2026-12-31)

Steps 1 to 4: `ElementHook.twin`, `PageElements.twin` and `IaElementSource` in `IdeAutomation.twin`, with `experiments/automation/element-hook.test.mjs` against a stand-in page and the units `elementhook`, `elements` (both
arches), `elementaddins` and `elementform` of `jobs/automation.job.json`. On the first commit (`994860c`) every unit of `automation` passed (`20261231-031834-30548-40f0`, its load units `20261231-033109-80288-9c8a`), and `elements` on BETA 1064
(`20261231-031806-120704-1daf`); conformance 152 tests, 79 passed, 73 skipped, none failed.
- **Decision 4 as built:** a row keeps its handle over a compile. A restart of the compiler empties the tree, so the rows are new after it.
- **An add-in's button is `addin//<id>` when several add-ins are loaded**: the page is not told whose it is (NOTES.md, "Contract 80"), and SPEC.md section 4 says so for such an IDE from protocol 1.10 (the owner, 2026-12-31).
- **Every job on `fc0daed`**, on BETA 1067: `automation` 89 of 89, its load units among them (`20261231-034135-2120-2b43`), conformance 152 tests, 79 passed, 73 skipped, none failed; `ide-tree` 26 of 26, `ide-handle` and `relay-hold` 3 of 3,
  `release-check` 4 of 4 (`20261231-033501-26480-840d`), `landing` 30 of 31 (`20261231-033651-78620-dbda`; `3-run`, 1067's own error, the samples 79.0's).

**Installed as 80.0** from `26a2012` (`20261231-151045-114904-1f0c`), after every job again on it: WIP.md, "Contract 80".

### Built so far, contract 81 (2026-12-31)

`PageInput.twin` (`IaInputSink`), and in `ElementHook.twin` `landed`, `dragAt` and `scroll`, with their cases in `element-hook.test.mjs` and the units `input` (both arches) and `inputleft` of `jobs/automation.job.json`.
- A press's element is noted by the page at the `pointerdown` and fetched by one call more before the step is done.
- A drag is the mouse's alone, by facts 18 and 19: its move is given again until the page has had a `dragover` at the point, six times at the most.
- Every job on `83fa870`, on BETA 1067: `automation` 92 of 92 (`20261231-162315-89208-e55c`, its load units `20261231-165646-11916-4713`), conformance 155 tests, 82 passed, 73 skipped, none failed; `ide-tree` 26 of 26
  (`20261231-155316-96164-c711`, its `edit-load` `20261231-170505-72112-cc0d`), `relay-hold` and `ide-handle` 3 of 3, `release-check` 4 of 4 (`20261231-155134-94360-9af7`), `landing` 30 of 31 (`20261231-161231-100976-88de`; `3-run`,
  1067's own error, the samples 80.0's). On BETA 1064 the units `input*` and `element*` (`20261231-161115-138896-d39a`).

**Installed as 81.0** from `627a26d` (`20261231-171900-70412-6b64`).

**Not checked:** a folder dropped in a folder; a drag in the property sheet or the project's references; a splitter that is horizontal; the wheel's `deltaX`; Alt and Win held; a press in web content; a scroll in an add-in's tool window.

## Not measured, for the build

- An add-in's button with **one** add-in loaded has the add-in's name in its id: seen by the suite's own add-in case, which clicks it, from contract 81 on.
- The lists drawn on a canvas, or by an add-in's virtual list view; a submenu. The form designer opens and is read, its controls as the page's own elements.
- The settings page's first 2 s, which may be the page's own drawing. From the host's side a reading of 269 elements took about 46 ms, and one of 1,157, with the settings open, 60 to 500 ms.
- `wait.idle`'s `ui` with `except`, which needs the changed area of a frame.

## Steps

**Every step is done (80.0 and 81.0).**

1. The facts: done.
2. The questions to the library's session, by decisions 2 and 5.
3. The page's hook and the reading of the tree, tested against a stand-in page first, as `debug-hook.test.mjs` does.
4. `element.*` but the three actions, with units in `jobs/automation.job.json` on both arches.
5. CONTRACT.md, CHANGELOG.md, NOTES.md, contract 80 and the version; every job on those sources. An install at the owner's word.
6. The input and the three actions, as contract 81, the same way.

**Beside it, small:** the library's `ide:build-path-appdata`, which needs the least of its eight new tests (its `topics/port.md`, "What the eight kit tests wait for").

## Contract 81: where to start

Written 2026-12-31 for a session that has none of this in mind. **It is built since** ("Built so far, contract 81", below); this is what it was built from.

**What is asked of the backend.** `IdeWebViewBackend` implements `IaInputSink` (`IaInput.twin`) beside `IaElementSource`: `Pointer`, `Key` and `ScrollIntoView`, each given one step, whose `Done` or `Fail` it calls once, then or later. The library
does the rest: the aim, the waits, the modifiers' own presses, the text's keys, `input.lastPress`; and it lists `input.*`, `element.click`, `element.hover` and `element.scrollIntoView` by itself once the sink is there.
1. **Pointer and Key** go by `HostForm.PageCdp` as `Input.dispatchMouseEvent` and `Input.dispatchKeyEvent`, a tag for each step, and `Done` when `CdpResult` has the answer (fact 10). `IaConsoleModel_Execute`'s Enter is the pattern.
   - The modifier bits differ: the library's are ctrl 1, shift 2, alt 4, win 8; the protocol's alt 1, ctrl 2, meta 4, shift 8.
   - A key with a text goes as `keyDown` with `text` and `unmodifiedText`, one without as `rawKeyDown`. `buttons` is the buttons held, which a drag needs on its moves.
   - `experiments/element-facts/facts.js` has all of it working (`mouse`, `click`, `key`), and so has the documentation's `scripts/lib/tb-input.mjs`.
2. **A down step's `Done` names the element the press landed on.** To be worked out: a listener of `ElementHook`'s in the page's capture phase notes the `pointerdown`'s innermost element (`composedPath()[0]`), climbs to the nearest one kept,
   as the hit test does, and gives it a handle; the host must have it before it calls `Done`. When the reading does not hold that handle the library reads once more.
3. **ScrollIntoView**: the page's own `scrollIntoView` on the handle's element, only when it is not in full view, and `Done` once the scroll has ended. The documentation's `tb-click.mjs` says why (Sample 10, the error panel).

**What is measured** (above, facts 9 to 16): all of it on a private desktop, with the window minimized too.
- `element.click` with `clickCount` 2 is two presses from 0.50.0; `input.pointer` `click` with 2 is one, which selects no word in the editor. CONTRACT.md is to say so.
- One wheel event moves the editor 50 px whatever its delta. That conforms: no event is repeated to reach a distance.
- A tab's drag begins and ends without holding anything. **Whether a drop lands is not known**, and it is what `input.drag` and `dropTarget` are for: measure it first, for a tab, for a file in the project tree and for a panel.

**How it is checked.** The suite's `input.test.mjs` (the Build button clicked) and `addin.test.mjs` (the add-in's button, with one add-in) stop skipping. Our own units go beside `elements` in `jobs/automation.job.json`; `--only 'element*'` builds and runs
the ones there are in 25 s. The check of `hello` in `elementsCase` says that `element.click` and `input.pointer` are not listed, and has to change.

**Working on the hook.**
- `ElementHook.twin` is JavaScript in a string, a line of it in each `s = s & "..." & vbLf`, quotes doubled, its comments lines of twinBASIC between them. Change it in place, and `experiments/automation/element-hook.test.mjs` with it, which takes the
  JavaScript out and runs it in under a second.
- **The stand-in page is only as true as what it copies**: it had file rows marked as folder rows are, and hid the first build's one real fault. See a thing in the real page before it goes in there.
- The page's code is one minified line (`ide\main.js` of an install): cut a window of it round a name, and commit nothing of it.

