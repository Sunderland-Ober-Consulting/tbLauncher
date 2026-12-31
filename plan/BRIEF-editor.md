# The editor over the automation channel: the library's brief

Sent by tbIDEAutomation's session on 2026-12-31, on the owner's word, who chose the editor (SPEC.md 5.8) as the domain after the menus. **The order alone is decided**: the slices, the pin, when to begin and an install are the
owner's to say here. Its counts are that session's, read from the sources of the ported tests, which have not run; not checked here.

**Why:** 39 of the documentation's lane tests are written for the protocol and wait for an IDE that serves what they ask. 24 need the editor: 4 the editor alone, 9 the layout too (`layout.*`, `toolWindow.list`), 14 the language service. It is named in 32 of
the 74 cases that the suite skips on 82.0.

## What the backend gives

`IaEditorModel` (`IaEditor.twin`). It covers `language.*` too, so what is not built goes in `IaWithheld`, and a slice can be a contract of its own. Proposed, the numbers those of the tests that make the request:
1. **Open and read:** `editor.open` 16, `get` 9, `setCursor` 9, `tabs` about 8, `text` 7, `positionRect` 4, `revealLine` 3, `setSelection` 1, `find`.
2. **What is drawn:** `editor.widgets` 4, `decorations` 3, `command` 2.
3. **Edits:** `editor.setText` 1, `replace`, `undoTo`, `closeTab`, `selectTab`; the suite's debugger and save prompt cases make their code with `setText` or `replace`.

## What SPEC.md asks that is easy to miss

- `editor.open`, `setCursor` and `setSelection` answer once the editor has the keyboard focus.
- `editor.open` answers once the cursor is final: the page's own reveal after an open can put it back for a while.
- `selections`: `IaEditorState.OtherSelections` has the cursors after the main one alone.
- The text's version is the file's own: each edit gives one it has not had, and the same version is the same text.
- `editor.replace` and `setText` answer once the compiler has acknowledged the edit, and `wait.idle`'s `editor` holds only then.
- `editor.command` with an id the editor does not have is `unknownCommand`.
- `editor.open` opens a designer's file too. If that is not built at first, `noSuchElement` would say something untrue of it: the library's session wants to know what we would answer.

## What the written tests take for granted, and no IDE has shown

To be measured, and told to that session where the page gives something else, before it is worked round:
- `editor.positionRect` of a place out of view has `visible` false, and `editor.revealLine` brings it in;
- `editor.widgets`' `hover.text` is the hover as the page shows it, its spaces kept (`b:   255  (&HFF)`), the debugger's as the language service's;
- `editor.widgets`' `completion.rows` have `kind` `variable` for a variable, and `detail` its type, `""` where the list shows none;
- `editor.decorations`' `classes` are the page's own names: `activeDebugLineClass` marks the line the program stands at;
- `element.hitTest` in the code gives the element of role `editor`.

**After it:** the layout, then the language service, by the same counts; the private clipboard, the network and the shell are a small step that can come between. None of that is decided.
