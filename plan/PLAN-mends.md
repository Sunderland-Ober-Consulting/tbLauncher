# The small mends, with protocol 1.16 (contract 88)

Written 2027-01-01 after 87.0. The owner set the piece (PLAN-language.md, decision 4). Written against tbIDEAutomation 0.59.1, and 0.59.2 read since (SPEC.md 4, "What has an element", and 5.5) and the page of BETAs 1064 and 1067.
**The owner took the five decisions as recommended (2027-01-01), and it is built** ("Built so far", at the end).

## What a client gets

| what | today (87.0) |
|---|---|
| a greyed button of a box is not `enabled` in `dialog.list`, and `dialog.answer` with it is `disabled` | given as enabled; the answer is `{}`, and nothing happens |
| an add-in's menu entry has `checked` | never |
| the ticks under Enabled Libraries are each a `checkBox` | a `panel` holding the drag handle |
| a row, a list or a group that says what it is by an attribute is an element, with its states, and every element has its `tooltip` | its parts alone are listed; `pressed`, `selected` and `expanded` are not told; the tooltip only as the `name` |
| the Object Browser's lists, rows and pressed buttons (decision 3) | its rows are buttons with no state, its lists are not there |
| `test.holdResponse` holds on the channel `language`, and `compiler.response` there has its `id` and `ms` | holds nothing (CONTRACT.md says so) |

## Measured

`jobs/mends-facts.job.json` (`20270101-182454-9700-08be`), with an add-in of its own (`experiments/mends-facts/addin`): BETA 1067 on both arches and BETA 1064 on win32, which agree in all but times. "Read" is from the page's code, not run.

**Greyed buttons**
1. The page greys a box's button by the class `disabled` alone (read: `pointer-events: none`). Save Changes or Apply Changes is so when Project Settings, IDE Options, Manage Keyboard Shortcuts and Manage Panel Layouts open.
2. `dialog.list` gives it as enabled and `element.*` as not. `dialog.answer` with Apply Changes answered `{}`, and the box stayed. The library refuses a button that is not enabled by itself, so `BoxHook`'s `on` is all there is to mend.

**An add-in's menu entries**
3. The page draws a ticked entry with a picture of its own in place of the entry's, and keeps no mark of it in the menu's data. PLAN-menus.md's fact 6 took it for untellable.
4. It can be told: the page's builder of these entries (`buildExtensibilityMenu`) is a global function that can be wrapped. It gives back one item for each of the add-in's entries, in order, with the entry's `checked` beside it: in a menu of the add-in's, in a submenu, and in the
   IDE's File menu. An entry never ticked and one ticked and cleared look the same.
5. A menu that an add-in makes before it has added any entry is on the bar and does not open: `menu.open` is `refused`, rightly. The fault is the IDE's, and the documentation repository has it (`bugs/addcustom-first-menu-dead`). A menu made after one opens, which PLAN-menus.md had as not checked.

**The ticks of Project Settings > References**
6. The page puts the drag handle in the cell of the tick, so the tick is not alone in it, as `tickOf` wants. This is so for every row of Enabled Libraries, a built-in package's too. The second column and the list of Available ones are right already.

**What protocol 1.16 adds** (an element with a `role`, an `aria-*` state, a `tabindex` or a `title`, which is not listed today)
7. In the whole window 8 elements of the IDE's own, of 287, one of them drawn. In IDE Options, Manage Keyboard Shortcuts and Manage Panel Layouts none; in Project Settings 1, its container; in the Object Browser 8.
8. Of the add-in's made-up controls the three that were missing: the row, the group, and the one that only takes the focus. `aria-pressed` and `aria-expanded` are not told today, nor is that a row is one.
9. To look for them takes 1 ms in the whole window and 6 to 10 ms in Project Settings, whose reading of 4,402 elements takes 60 to 90 ms.
10. **Made ids change where an added element comes between**: 3,442 in Project Settings, since its container comes first, and 30 in the Object Browser. Such an id (`.../label[16]`) counts the elements before it. Neither the library's suite, its port of the lane tests nor our checks names one in the IDE.
11. 88 elements of the window have a `title`, and 1,739 of Project Settings.
12. **The rows of the trees and the tabs show a tooltip that is no `title`.** A tab's is its file's path. A row's the page makes when the pointer comes; for a linked file it asks the compiler (read).

**The Object Browser**
13. Each of its three lists says `role=listbox` and its name, each row is a `<button role=option>` with `aria-selected`, and the two splitters have only a `title`. So the rule of 1.16 gives all but one of what the library's session asked for (BRIEF-ui.md, "The Object Browser"). The other, its rows that are not
    drawn, is not in the page: a list holds only the rows in view.

Not measured: a dialog that a real add-in has changed (the help add-in's editors); the Toolbox, whose tools say `role=option` too (read); the Memory pane and the Data Explorer.

## How it is to work

1. **`BoxHook`**: a button is on when its box is the topmost and it has no class `disabled`. A change of the class is told as any other in a box is (at the soonest 100 ms later).
2. **`MenuHook`** wraps the builder and notes each item's `checked`. With a page whose builder is no global, or gives back another number of items, no `checked` is told, as today.
3. **`ElementHook`**: a tick is told by the one that its cell holds, the drag handle beside it or not. The handle is an element in the cell, with its `tooltip`.
4. **`ElementHook`, the rule of 1.16**: an element that has one of the attributes of fact 7 is listed. `role=presentation` and `none` are not one. What the attribute says comes before what the tag says:
   - `button`, `checkbox`, `switch` and `radio` (both `checkBox`), `link`, `tab`, `tablist`, `tree`, `treeitem`, `textbox`, `combobox`, `img`, `menu`, `menuitem` and `toolbar` are the protocol's role of that name; `listbox`, `list`, `table` and `grid` are `list`; `option`, `listitem` and `row` are `listItem`;
   - any other, `dialog` included, is a `panel` when it holds others and else a `label`, so that the one element of role `dialog` is the box itself, whose handle `dialog.list` has;
   - the kinds that the page's own classes tell (a tab, a tree's row, a tool window) stay what they are.
5. `aria-pressed`, `aria-checked`, `aria-selected` and `aria-expanded` give the states. `properties.tooltip` is the `title`, also when the `name` is the same.
6. Of the code editor what is listed today and no more.

## Decisions

All five taken by the owner as recommended (2027-01-01).

1. **The pin.** (a) Recommended: **0.59.2** (`7385d62`, protocol 1.16; its tag is on GitHub). No backend interface changes. Over 0.59.1 it scrolls once to a target of `element.click` or `element.hover` that is partly hidden, whatever covers its centre, where it was `covered` at once. Its two new cases, and "signature help says whether it is expanded", which skipped with 0.58.0, have run on no real IDE: where one fails, its session is told what it says before anything is called ours.
   (b) Left at 0.58.0, with the mends alone: then `hello` stays at 1.15, and a client cannot know that the rule holds.
2. **Where the rule holds.** SPEC.md asks it of dialogs and tool windows.
   (a) Recommended: **in the whole window but the code editor**. Outside them it adds 8 elements, one drawn, and there is one rule to know. Made ids change in Project Settings and the Object Browser (fact 10), which CONTRACT.md is to say.
   (b) In dialogs and tool windows alone: the same ids change, and two rules.
3. **The Object Browser's lists**, one of the pieces left to pick (WIP.md, "Next", 4).
   (a) Recommended: **in this contract**. The rule gives them by itself (fact 13): what is left is a check of its own, and to say that only the rows in view are there.
   (b) Later: then the rule has to leave that dialog out.
4. **An add-in's entry that is not ticked** (fact 4).
   (a) Recommended: **`checked: false` on each entry of an add-in's but one with a submenu**. Its `Checked` is then told as the add-in would read it, and an entry that is cleared goes from true to false.
   (b) `checked` only when ticked: SPEC.md's `checked?` read as "can have a tick", which the page cannot tell.
5. **Tooltips that are no `title`** (fact 12).
   (a) Recommended: **a tab's is given, a tree's row has none**, and CONTRACT.md says so. A row of the Project Explorer has its `path` already, and the page makes the others' only for the pointer.
   (b) The rows' too: each reading would ask the page, and for a linked file the compiler, for every row.

## Steps

1. The decisions.
2. The pin, with `lifecycle`'s check of `hello` and CONTRACT.md's line on `test.holdResponse`; a check that it holds on `language`, and one of a click on a button half below a tool window's edge (seen by the library's session on 87.0: the edge that resizes the window lies over its centre).
3. The greyed buttons and the add-in's ticks.
4. The references' ticks, the rule and the tooltips.
5. Units in `jobs/automation.job.json` on both arches and on BETA 1064: each greyed button before and after a change, and `disabled` from `dialog.answer`; the facts add-in's menus and controls; Enabled Libraries' ticks; the Object Browser's lists, a row chosen, Browse and Results pressed. More tests in
   `element-hook.test.mjs` and `menu-hook.test.mjs`. The library's suite.
6. CONTRACT.md, CHANGELOG.md, NOTES.md, contract 88 and the version; then every job. An install at the owner's word.

## Built so far (2027-01-01)

Steps 1 to 6, as contract 88. **Installed as 88.0** from `29f5079` (`20270101-192838-56312-e8cc`); `release-check` passed 4 of 4 on it (`20270101-192545-29768-1ebf`).

- **On the same page the build lists what fact 7 counted**, one element more in Project Settings and 8 in the Object Browser, and the rule finds none left out (`20270101-185955-27344-5dbb`). A reading of Project Settings takes what it took on 87.0.
- **Found while building:** a library turned off under Enabled Libraries leaves that list, and the press of a tick has to land beside the drag handle, so such a tick's bounds are where it is drawn.
- **The library's three cases that had run on no real IDE pass**: the controls of an add-in's tool window, those of Manage Keyboard Shortcuts, and "signature help says whether it is expanded".

**The checks:** the units `mends` and `mends-64`, with the add-in of the facts job; a hold on the channel `language` in `language`; 4 more tests in `element-hook.test.mjs` and 1 in `menu-hook.test.mjs`. `elements` presses a tick of the libraries that are not enabled from now on.

**Every job on the final sources**, on BETA 1067: `automation` 120 of 120 (`20270101-190227-42660-2b6b`) and its load units (`20270101-192426-23292-ce70`), conformance 165 tests, 111 passed, 54 skipped, none failed; `ide-tree` (`20270101-191041-55852-f28f`, `20270101-192445-56432-cc09`),
`relay-hold` (`20270101-190152-30752-489d`) and `ide-handle` (`20270101-190205-53496-dfde`) whole; `landing` 30 of 31 (`20270101-191327-20952-91fa`; `3-run`, 1067's own error, its 253 samples 87.0's). On BETA 1064 the units `mends*`, `menus*`, `element*`, `boxes*`, `language*`, `quickfind*` and `input*` (`20270101-190954-17280-23f7`).

**Not checked:** a dialog that a real add-in has changed, as the help add-in's editors; the Toolbox, whose tools are `listItem` by their `role=option` now (read); the Memory pane and the Data Explorer; the lane test `ide:object-browser` itself, which the library's session runs.
