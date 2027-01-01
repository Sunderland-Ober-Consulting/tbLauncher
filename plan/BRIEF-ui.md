# The user interface over the protocol: a brief from the library's session

Received 2026-12-30 from tbIDEAutomation's session, sent as drafted on the owner's word. **A proposal, and no go-ahead** for a contract, a pin
or an install. Of slice 1 the commands, the boxes and the pickers are done, as contract 78
(78.0; [PLAN-commands-boxes.md](PLAN-commands-boxes.md)); its three settings are undecided. The first piece of the debugger
is done as contract 79 (79.0; [PLAN-debugger.md](PLAN-debugger.md)). The elements are done as contract 80 (80.0) and input as contract 81 (81.0; [PLAN-elements.md](PLAN-elements.md)); the menus are built as contract 83 ([PLAN-menus.md](PLAN-menus.md)). Where it differs from tbIDEAutomation 0.44.0, that goes first
(WIP.md, "What the library's versions ask of the parts to come"): a button is found by its command's id, not as `toolbar.build`. Kept here in short; what it says of the documentation's tools and of the
library is that session's, not checked here. Section numbers are SPEC.md's (tbIDEAutomation 0.42.3).

## Why this one

By a script's count over the documentation's tools, 68 are still to be ported and 60 of them need this domain; all the other domains
together, without it, open 4 more than today. With the private clipboard and the network it opens 10 more tools and 37 of `bug_repro`'s lane
reproducers. The library does the aiming, waiting, matching and settling against a model the backend implements, and
withholds what `IaWithheld` names, so each slice can be a contract of its own.

## The slices

1. **Commands, boxes, three settings.**
   - `command.list`, `command.get`, `command.execute`: `IaCommandTable`, over the page's `executeIdeCommand` and its command list.
     `command.execute` answers once the command is posted, not once it has run (5.4).
   - `dialog.*` and `notification.*` for the page's own boxes: `IaDialogModel`. The suite's save prompt cases also need the editor
     (`editor.open`, `editor.replace`).
   - `dialog.*` for native pickers and message boxes: `IaServer.NativeCall`, at the host object's calls that open them. The suite's native
     picker case also needs the menus.
   - `clipboard.private`: the page's copy and paste through `IaServer.Clipboard`.
   - `network` `"off"` and `"record"`, with `network.requested`: the WebView2's requests. With `test.requestPackageList`, the package-server case.
   - `shell` `"intercept"`, with `shell.requested`: the host object's `Shell`. With `test.openLink`, the link case.
   - It also lets `project.close` with unsaved changes and no `discard`, and `project.open` over unsaved changes, show the page's box for the
     client to answer, where contract 74 refuses both.
2. **Elements and input**: `element.*` and `input.*`, an `IaElementTree` over the page's document and an `IaInputSink` that sends pointer and
   key events to the WebView2. The large one, and what the tests need most.
3. **Menus**: `menu.*` over the bar, the context menus and their items. The suite finds "File", "Open Project" and "Close Project" by their
   text, and the Build button as `toolbar.build`.

**Beside them, if wanted early, a first piece of the debugger**: `debugger.get`, `debugger.changed`, `debugger.stopped`,
`debugger.breakpoints`, and the three requests that set and clear them. With slice 1's commands that is enough to run to a breakpoint,
step and stop, and it closes the one gap of the ported `tbrun`, an unhandled error's name and line. Variables, watches, hover and memory can stay withheld.

## What it asks of a facts step

- Which of the page's boxes can be read and pressed as `IaDialogModel` asks, and which cannot.
- Whether every native picker goes through the host object, the VB6 import's among them.
- Whether the page's document gives stable handles for `element.*` while it redraws, or needs a map of its own.
- What input sent to a WebView2 on a private desktop does with focus and shortcuts.

Where SPEC.md 5.2 to 5.5 does not fit the page, its session wants to be told before it is worked round.

## The Object Browser (asked 2027-01-01)

What the ported lane test `ide:object-browser` needs of `element.*` past contract 83, told by the library's session, which had run nothing. When to build it is the owner's to say.
The page's code of BETAs 1064 and 1067 has the classes, `aria-pressed` and the splitter's tooltip named here; nothing was run.
1. Its lists (`.tbob-listbox`, `aria-label` Components, Members, Search results) as role `list` with that name, their rows under them, and `focused`. The lists are virtual: the document has only a few of the rows at a time.
2. A row's `selected` (class `tbob-active`). The row is a `<button role="option">`; the test takes `listItem` or `button`, with the glyph, the name and the text at the right as elements under it.
3. `pressed` on Browse, Results and Aa (`aria-pressed`). The owner defined the state on 2027-01-01 (the library's DESIGN.md, decision 54, in no release yet): a button that stays on until it is clicked again, or another of its group is,
   while it is on; one that the mouse holds down is not `pressed` for that.
4. Taken for granted by the test: the splitter between the two lists is an element whose `name` is its tooltip ("Drag to resize component and member panes"); the open filter or sort list comes last in the tree; the box Project / Library is a
   field of the dialog, for `dialog.setField`.

It also waits for the editor (`readOnly` on the element of role `editor` among it: PLAN-editor.md), the private clipboard and `dialog.setField`. Where the page gives something else, that session changes the test.

## The edit box in a tree's row (asked 2027-01-01)

`ElementHook` lists nothing inside a `treeItem`, and the ported tests need the box there as a `textBox` with its `value` and `focused`: `ide:debugging` (six cases that double-click a variable) and the kit tests that rename a row. Read in the page's
code of BETA 1067, not run: there is one such box, `renameInput`, which the row being edited draws as part of itself, for VARIABLES, WATCHES and the Project Explorer. Built in contract 84 (PLAN-editor.md, decision 7).

## The owner's to decide

1. The slices and their order, and whether slice 1 is one contract or two.
2. Whether the debugger's first piece comes after slice 1 or waits for slice 3.
3. Whether the editor or the designer comes next after the three.

After that, a plan as for contract 77 (plan/PLAN-project-hold.md): the facts measured by a job, its decisions put to the owner, then the build.
