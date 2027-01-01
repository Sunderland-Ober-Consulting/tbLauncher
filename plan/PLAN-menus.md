# The menus over the automation channel (contract 83)

Written 2026-12-31 after 82.0. The owner picked the piece and had its facts measured. Written against tbIDEAutomation 0.52.0 (SPEC.md 5.4, `IaMenu.twin`) and the page of BETA 1067; the nine functions of
the page's that make its menus are the same in 1064. **The owner took the three decisions as recommended (2026-12-31), and it is built.**

## What a client gets

| names | what they do |
|---|---|
| `menu.bar`, `menu.items`, `menu.changed` | the bar, and every open menu with its items: text, on or off, ticked, keys, submenu, bounds, command |
| `menu.open`, `menu.invoke`, `menu.close` | a menu opened and an item chosen by its path (`["File", "Open Project..."]`), with the mouse and Escape, by the library |
| `command.list`'s `caption` | the name a person knows a command by, where it is the id today |
| Quick Find's widget in `element.*` | what the library's ported test `ide:quick-find-keys` waits for |

## Measured

`jobs/element-facts.job.json`, its cases `menus` and `find` (`20261231-191339-153200-6472`, `20261231-191421-152908-5b7a`), BETA 1067; win32 and win64 agree but for times.

**What a menu is**
1. **The page has each open menu as data** (`currentMenuDescriptor`, `subMenuStack`): each item's name, its command's id when it runs one, its condition and the element drawn for it. So an item can tell its command, which
   contract 80 found nothing for on the element itself.
2. **The bar has 11 items**, File to Help; an add-in that adds a menu puts it after them. Two more are hidden (`DEVTOOLS`, and one shown for an elevated IDE).
3. **Edit has each name twice, one of the two hidden**: `Undo` for the code editor and `Undo` for the form designer. The library takes the first item that has the name, so a hidden one listed would make `Edit > Undo` `disabled`.
   With the hidden ones left out no name came twice.
4. **What is on follows the focus.** With the focus not in the code editor, `Find In Project...` alone is on in Edit; with it there, 29 items are.
5. An item's keys are drawn beside it, in the IDE's words, several of them together (`CTRL+X / SHIFT+DELETE`).
6. **A tick is told in two ways**: `tickIcon` or `noTickIcon`, and a `check` icon that is empty when the item is not ticked. An add-in's own item has a picture of a tick, which is not told apart from any other picture (it can be: PLAN-mends.md, fact 4).

**What opens and closes them**
7. A bar item opens its menu at the press, 10 to 20 ms after it. A press on it again closes it, and with a menu open the pointer alone moves to the next bar item's.
8. **A submenu opens 0.5 s after the pointer comes onto its item**, and closes 0.3 s after the pointer has left the menus. The pointer jumping from the item into the submenu leaves it open.
9. **One Escape closes every menu**, a submenu's parent too. So does a press outside, which goes to a cover over the page and not to what is under it.
10. A press on an item that is off does nothing, and the menu stays.
11. The list of tabs is a menu, drawn anew at each letter typed into it.
12. **A restart of the compiler leaves a menu open, and Escape does not close it for about 0.4 s after.**

**The commands' names**
13. **The menus name 227 of the 528 commands**, read from the text of the page's own `main.js` in 0.1 s at one go, with nothing opened. Three have two names in English (`tbEditor_GoToDefinition`: `Definition` in the bar's menu, `Go To Definition` in
    the editor's).

**Quick Find**
14. It is Monaco's own widget inside the code editor, 14 controls: the boxes `Find` and `Replace`, the buttons `Toggle Replace`, `Previous Match`, `Next Match`, `Close`, `Replace` and `Replace All`, the toggles `Match Case`, `Match Whole Word`,
    `Use Regular Expression`, `Find in Selection` and `Preserve Case`, and the count (`5 of 119`). Each but the count has its name in `aria-label`, and says whether it is off.
15. Escape did not close it with the focus in its Replace box.

Not measured: a menu taller than the window (the try shrank the page by the DevTools and the press then opened nothing); an add-in's menu on the bar.

## How it is to work

1. **A hook in the page** (`MenuHook.twin`) wraps the four functions that open and close the menus and sends the host the open menus when they change, as `BoxHook` does the boxes. `IaMenuModel`'s two functions answer from that copy; the bar goes with it.
2. **Hidden items are not listed** (fact 3). An item whose middle is outside the window has no `bounds`, so a path through it is `notVisible` and no press goes astray.
3. **`command`** is given for an item that runs one, here and in `element.*`'s `properties.command`.
4. **`menu.open`, `menu.invoke` and `menu.close` are the library's own**, over 81.0's input. Its 5 s are enough for fact 8. By fact 12 a `menu.close` sent as the compiler restarts can fail `refused`; a client waits for `compiler` first.
5. **CONTRACT.md says fact 4**: a client that wants an editor's item puts the focus there first.

## Decisions

All three taken by the owner as recommended (2026-12-31).

1. **Where a command's `caption` comes from.**
   (a) Recommended: **from the text of the page's own code** (fact 13): 227 commands get their names at the start, in the IDE's language, and of two names the bar's menu's. The other 301, in no menu, keep their id. It rests on how that text is written: a BETA that writes it
   otherwise gives ids again, which a check of ours would show.
   (b) From the menus as they are opened: nothing rests on the text, but a caption is the id until somebody has opened that menu, so a list depends on what was done before.
   (c) The id, as now.
2. **How much of Quick Find.** (a) Recommended: **all of it**, 14 controls: the same rule gives them as gives three, and a client can then look for a word with a person's own tools. (b) The three the library's test needs.
3. **The pin at 0.53.0.** (a) Recommended: **moved first**: the library's code differs from 0.52.0's in its version alone, and our conformance units then have the suite's check of dialog handles. (b) Left at 0.52.0.

### Built (2026-12-31)

Every step. **Installed as 83.0** from `d28f859` (`20261231-224728-10836-0d15`). Every job on `68f8866`, on BETA 1067: `automation` 95 of 97 (`20261231-192620-78732-300b`, its load units `20261231-203648-117640-ee87`), conformance 157 tests, 83 passed, 73 skipped, 1 failed; `ide-tree` 26 of 26
  (`20261231-192509-124500-87ee`, `20261231-200104-101388-526a`), `relay-hold` and `ide-handle` 3 of 3, `release-check` 4 of 4 (`20261231-192417-128404-9928`), `landing` 30 of 31 (`20261231-193542-160500-5b8c`; `3-run`, 1067's own error, the samples 82.0's).
  On BETA 1064 the units `menu*`, `quickfind`, `element*` and `commands` (`20261231-192548-73184-fc3f`). **The two that failed are no fault of 83.0's:** the suite's native picker case asked for `editor.get`, which 0.53.1 mends: that suite passes on 83.0 whole
  (`20261231-195847-84820-9e30`: 157 tests, 84 passed, 73 skipped, none failed); and `projectmodel` counted its own edit's event, mended in the check (`4c88d7f`), and run again on both arches after it (`20261231-195909-160856-642b`, `20261231-201235-205952-6a4c`, `20261231-203723-17108-2f26`).

**Not checked:** a menu that a real add-in adds to the bar (one put there by the check opened), and an add-in's items in the IDE's own menus; a submenu inside a submenu; a language of the IDE's other than English; a menu open while its compiler restarts.

## Steps

1. The facts: done.
2. The pin, by decision 3.
3. `MenuHook.twin` and `IaMenuModel`, tested against a stand-in page first; `menu.*` with units on both arches, a submenu, a context menu, an add-in's menu on the bar and a small window among them.
4. The captions, by decision 1; `properties.command` for a menu's item.
5. Quick Find's widget in `ElementHook`, by decision 2.
6. The conformance units' `--picker-file` (WIP.md, "What the library's versions ask"), so that the suite's File > Open Project case runs.
7. CONTRACT.md, CHANGELOG.md, NOTES.md, contract 83 and the version; every job; the install at the owner's word.
