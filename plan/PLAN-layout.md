# The layout over the automation channel (contract 86)

Written 2027-01-01 after 85.0. The owner picked the piece. Written against tbIDEAutomation 0.56.0 (SPEC.md 5.6, `IaLayout.twin`) and the page of BETAs 1064 and 1067, whose sixteen layout functions compared are the same.
**The owner took the five decisions as recommended (2027-01-01).**

## What a client gets

| names | what they do |
|---|---|
| `layout.get`, `layout.changed` | every panel, shown or not: title, docked or floating, side, place, stacking; the layout in use and the saved ones |
| `layout.show`, `hide`, `float`, `dock` | a panel shown, closed, floated at a place, docked beside another |
| `layout.set`, `layout.reset` | a saved layout used, and the default put back |
| `toolWindow.list`, `show`, `hide` | the add-ins' tool windows, with the element each one's content is under |

9 of the 24 lane tests that need the editor need this too (BRIEF-editor.md's count). By the library's session's sources most of them only read `layout.get` and `toolWindow.list`, and find a panel by its **title**; `addin:toolwindow-layouts` uses nearly all of it.

## Measured

`jobs/layout-facts.job.json`: `panels` on both BETAs (`20270101-141930-37172-b545`), `tools`, with Global Search's window, on both BETAs and on win64 with 1067 (`20270101-141840-53052-c804`). They agree but for times, ids and stacking numbers. "Read" is from the page's code, not run.

**The panels**
1. **There are 18 panels of the IDE's own**, each with a fixed id (`DEBUG CONSOLE`), and one `ADDIN_<id>` for each tool window. At the start 9 are docked. An id is not what a person reads: `PROBLEMS` has the title `DIAGNOSTICS`, `EDITOR` `EDITOR 1`, `WEBPAGE1` `WEBPAGE`,
   `FIND REPLACE` `FIND / REPLACE`, and `TOOLBAR` none.
2. **A docked panel that is not in the layout put back is in no document**, nor in the page's own place for closed panels. So the panels are found by the page's objects, as its `isPanelIdDocked` does.
3. **A panel that is shown is floated at 100,100**, 300 x 500 for most, whatever place it had before, one on top of the other. It flashes for 1 s; the page's function has a parameter that leaves the flash out (read).
4. Showing one that is shown gives it the focus. **Closing one that is closed throws** in the page, and changes nothing.
5. Every change is there at once, with no animation but the flash.
6. **A floating panel takes any size and place**, 5 x 5 and out of the window too. The toolbar keeps a height of its own.
7. A press on a floating panel brings it to the front. Docked ones have no place in the stack.

**Docking**
8. The docked panels are a tree of rows and columns. Docking halves the target and puts the panel on the side asked for; it works for a floating, a docked and a closed one. Docked again where it is, it takes its half once more, so the sizes change.
9. **The page has no tabs of panels.** Its code for one is an `alert` ("CREATE TAB") that no drop leads to (read).
10. **Docking beside a floating panel takes the page apart**: its document loses its body. The page's own drag offers no such drop (read). The same call is to be refused before it is made.
11. All the docked panels can be closed; the default layout then comes back whole.

**The layouts**
12. **Two are built in, `<DEFAULT>` and `<FULLSCREEN>`**; the user's own are beside them, by their names. A layout brings back its floating panels at their places.
13. **Any change of the panels leaves no layout in use** (`""`), a splitter moved too. A name that is not there gives the default layout, and the page then says that name is in use.
14. A layout in use is the IDE's setting, so under `--automation` it goes to the client's registry tree and the profile.

**An add-in's tool window**
15. **It is there from the start, hidden**, its content made. The page can show it before its add-in has, and hide it, and the add-in's own button works after.
16. **Hidden while docked it keeps its place**, and shows "(currently unavailable)".
17. Its close box closes it for good: the add-in hears of it, and Global Search makes a new one, hidden, within 10 ms, with another root.
18. **A layout used closes every tool window**, and the add-in makes it again 20 to 90 ms later: shown where the layout has it, else hidden.
19. **One that floats and is shown is lost by that**: it is in no document, its add-in hears nothing, and its button shows nothing. A layout that has it then throws in the page, half built. This is `layout-loses-addin-toolwindow` in the documentation repository's
    BUGS-TO-REPORT.md, found on 1042 and there still on 1064 and 1067. **What that report says of a docked one does not hold on them** where it was docked here: it was closed, and made again. Docked at the outermost level it is lost ("Built so far"). Hidden first, a floating one is not lost.
20. After a compiler restart the window is back where it was, shown, about 1.5 s later; until then it is "(currently unavailable)".
21. Nothing the page is told names the add-in a tool window belongs to, as with the buttons (contract 80).

Not measured: the box that asks for a layout's name; several tool windows at once; a layout saved by an older BETA.

## How it is to work

1. **A hook in the page** (`LayoutHook.twin`) and its reader (`PageLayout.twin`), as the menus have: it sends the panels, the tool windows and the layouts when they change, and `IaLayoutModel`'s reading functions answer from that copy.
   It looks after each of the page's functions that change them, after a press and a splitter's move, and when the window's size changes.
2. **`title`** is what the panel's header says (fact 1), the id where it says nothing. `z` is the page's number for a floating one and 0 for a docked one. `bounds` is null for one that is not shown.
3. **`layout.show`** calls the page's function without the flash (fact 3); `hide` of a closed one is answered with nothing done (fact 4). `float` moves one that floats already, and brings it to the front.
4. **`layout.dock`** does what the page does for a drop, for a closed panel too.
5. **`toolWindow.show` and `hide`** are what the add-in's `Visible` does (facts 15, 16). `layout.hide` of a tool window's panel is its close box (fact 17), so a client that wants it back uses `toolWindow.hide`. `root` is the handle that `element.*` gives the window.
6. **A lost tool window stays listed**, not visible, with its root (fact 19), as the library's session's test expects.
7. `addin` is the add-in's name when one add-in is loaded and `""` with several, as a button's id has it (fact 21). CONTRACT.md is to say that `""` does not mean the IDE's own.

## Decisions

All five taken by the owner as recommended (2027-01-01).

1. **How a request that cannot be done is answered**: `dock` with the side `tab` (fact 9), beside a floating or a closed panel (fact 10), and a layout that throws (fact 19). The library's model has no way to refuse: the client would wait for the `timeout`.
   (a) Recommended: **ask the library's session for layout actions that can be refused**, as `SetBreakpoint` was given for contract 79, and move the pin to the version that has it. The answer is then `refused`, at once, with the reason.
   (b) No change to the library: each is a `timeout`, and the reason is in CONTRACT.md alone.
2. **The built-in layouts' names.** `layout.set` takes a name that `saved` has, and nothing else.
   (a) Recommended: **`<DEFAULT>` and `<FULLSCREEN>` are in `saved`**, first, by the page's names. `active` can then always be found in `saved`, or is `""`, and the full screen layout can be used.
   (b) The user's own alone: `saved` is what the word says, and the full screen layout is reached by its command only.
3. **What `side` says of a docked panel**, in a tree of rows and columns (fact 8).
   (a) Recommended: **where it is from the code editor**: in the default layout the toolbar is `top`, the toolbox `left`, the console and the three beside it `bottom`, the project explorer and the properties `right`. The editor has none, nor has any while the editor is not docked.
   (b) Its side in its own row or column: the properties would be `bottom`, being under the project explorer.
4. **A layout used while a tool window floats and is shown** (fact 19).
   (a) Recommended: **as the IDE does it, the fault with it.** `addin:toolwindow-layouts` checks that very fault, and a client that wants the window kept sends `toolWindow.hide` first. CONTRACT.md says so.
   (b) tblaunch hides such a window first. None is lost, but the IDE then does what it does not do for a person, and that test fails.
5. **The box that asks for a layout's name** (Save Current Panel Layout As), which `addin:toolwindow-layouts` fills by `dialog.setField`, withheld since 78.
   (a) Recommended: **`fields` and `dialog.setField` for the boxes that have one text to fill**, in this contract. Its facts are measured first. The large dialogs' fields stay for a contract of their own.
   (b) Later: a client can save a layout by typing into the box with `input.*`, but that test waits.

## Steps

1. The decisions; what decision 1 asks of the library's session, and the pin; the name box measured (decision 5).
2. `LayoutHook.twin` and `PageLayout.twin`: `layout.get`, `toolWindow.list` and `layout.changed`.
3. The actions.
4. The name box.
5. Units in `jobs/automation.job.json`, on both arches, and on BETA 1064; the library's suite.
6. CONTRACT.md, CHANGELOG.md, NOTES.md, contract 86 and the version; then every job. An install at the owner's word.

## To tell the library's session

With decision 1: that a docked tool window is no longer lost (fact 19), which its test may still assert; and that a panel's title can differ from its id, `DIAGNOSTICS` for `PROBLEMS`.

## Built so far (2027-01-01)

Every step, as contract 86. **Installed as 86.0** from `11ead5b` (`20270101-162507-34252-c76e`); `release-check` passed 4 of 4 on it (`20270101-162131-5960-330a`).

- **The library's session was asked** for actions that a backend can refuse (decision 1), and gave them in tbIDEAutomation 0.58.0 (`9c05ed0`, protocol 1.15), the pin from here on. It found no misfit in how the answers are given. The point left open with it, a docked
  tool window that its `addin:toolwindow-layouts` has lost too where fact 18 saw it made again, **is settled by its runs** (its word of 2027-01-01, BETA 1067, win32): a layout loses a docked one only when it is docked at the outermost level, beside the whole default layout.
  Docked deeper, beside DEBUG CONSOLE or below TOOLBAR, it is closed and made again, over CDP and on 87.0 alike. In those two places `layout.dock` does not put it at the outermost level, so that test's two docked cases cannot be made over the protocol; no other target was tried. Nothing changes here.
- **`LayoutHook.twin` and `PageLayout.twin`**: `layout.get`, `toolWindow.list` and `layout.changed`. What makes a line is the page's functions that change the panels, a press or the focus (a floating panel comes to the front), a change of a panel's size, and a
  change of a title. `experiments/automation/layout-hook.test.mjs` runs the hook without an IDE.
- **The title of a tool window comes from the page's own title element**: in a window the IDE has lost, the header no longer holds it.
- **The name box** (decision 5): a box with one text to fill and no other input has it as the field `text` (`BoxHook`, `PageBoxes`). Its code was read, and the unit measures it, so `layout-facts` has no case for it.
- **An Enter sent straight after `dialog.setField` overtook the text**, each of the first three times tried: the library answers as soon as it has given the value, and the browser does not keep a script and an input event in order, as `console.execute` met in 71.0.
  So the input that follows waits until the page has answered (`PageInput`'s `Hold` and `Release`). The unit saves 21 layouts so with the page kept busy, and each has its own name.
- **The actions** go through the hook's `tblaunchLayout`, which answers with the layout after it, so that what a client reads next is no older than its answer. What cannot be done is refused before the page's own function runs.

**Every job on the 86.0 sources**, on BETA 1067: `automation` 114 of 114 (`20270101-152937-31568-d555`) and its load units (`20270101-155152-32240-4416`), conformance 163 tests, 106 passed, 57 skipped, none failed (`20270101-152533-34400-25f3`, before the version
number alone); `ide-tree` (`20270101-153840-1052-cb88`, `20270101-161729-51592-71fe`), `relay-hold` (`20270101-152821-36508-808a`) and `ide-handle` (`20270101-152857-42928-48b8`) whole; `landing` 30 of 31 (`20270101-153934-44960-90a0`; `3-run`, 1067's own error,
its 253 samples 85.0's). On BETA 1064 the units `layout*`, `boxes*`, `input*` and `elementaddins` (`20270101-153741-38008-0dbf`).

**Not checked:** several tool windows at once; a panel moved by the mouse; a tool window with several add-ins loaded; a layout saved by an older BETA; the other boxes with one text, if there are any.
