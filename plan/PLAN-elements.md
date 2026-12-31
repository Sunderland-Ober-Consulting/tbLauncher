# Elements and input over the automation channel (contracts 80 and 81)

Written 2026-12-31 after 79.0. The owner picked the piece and had its facts measured (2026-12-31). Written against tbIDEAutomation 0.48.0 (SPEC.md 4, 5.2, 5.3
and 5.8, `IaElement.twin`, `IaInput.twin`) and the page of BETA 1067. **The facts are measured, and the owner took the five decisions as recommended (2026-12-31). Nothing is built.**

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

**Taken before them:** the pin at 0.48.0, protocol 1.7 (the owner, 2026-12-31), and checked (WIP.md, "For the parts after contract 79").

## Not measured, for the build

- An add-in's tool window and its button on the toolbar; the form designer; the lists drawn on a canvas; a submenu.
- A drop that lands, and `dropTarget`; what the page shows of either.
- What a reading costs from the host's side, the message to and from the page included; the settings page's first 2 s, which may be the page's own drawing.
- `wait.idle`'s `ui` with `except`, which needs the changed area of a frame.

## Steps

1. The facts: done.
2. The questions to the library's session, by decisions 2 and 5.
3. The page's hook and the reading of the tree, tested against a stand-in page first, as `debug-hook.test.mjs` does.
4. `element.*` but the three actions, with units in `jobs/automation.job.json` on both arches.
5. CONTRACT.md, CHANGELOG.md, NOTES.md, contract 80 and the version; every job on those sources. An install at the owner's word.
6. The input and the three actions, as contract 81, the same way.

**Beside it, small:** the library's `ide:assert`, which needs only 79.0, and its `ide:build-path-appdata`, which needs the least of its eight new tests.
