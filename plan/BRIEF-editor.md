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

## Where this stands (2027-01-01)

**Begun at the owner's word, and stopped before anything was measured.** The page's code and the library's were read; nothing of the editor is built, and there is no plan yet. The next steps:
1. **Run `jobs/editor-facts.job.json`** (`experiments/editor-facts/facts.js` and `facts.mjs`), on BETA 1067 and then with `--param beta=1064`. It is written and committed, the script parses and `drover check` passes, but **it has never run**: expect to mend a
   step or two. Its cases: `open`, `edit` (both arches), `drawn`, `tabs`, `designer`. Each fact comes with a log of what the page's editor did meanwhile.
2. Write `plan/PLAN-editor.md` on the facts, as [PLAN-menus.md](PLAN-menus.md) was, with its decisions put to the owner. Then the build.

### Read in the page's code, not run (BETA 1067's `main.js`)

- **The page puts the cursor back.** `revealLineInEditor` notes the place and the time, and `parseDocumentDecorations`, which runs when the compiler answers for the file, reveals that place again if less than 700 ms have passed since
  (`revealedLineTime`). It runs for the answer to an open (`textDocument/getDecorations`) and for the answer to an edit. So an open is final only after that answer (`awaitingDocumentDecorations` false), and a `setCursor` followed by an edit soon after an open
  could have its cursor moved. Whether `revealedLineTime` can be put back from outside, to end this at once, is one of the job's facts.
- **Monaco's alternative version id looks like the version SPEC.md asks for:** new for each edit, and the old one again after an undo; the page tells an unsaved file by it (`openingAltVersionId`). **But it starts again when a file is closed and opened**, since
  the page makes a new model, so each file needs a base of its own. How many undos an edit takes, and what an edit after an undo does to the versions undone, are facts to take: `undoTo` a version that no undo or redo reaches needs an answer.
- **The compiler's answer to an edit** is that of `textDocument/didChangeV2`: `fileNode.pendingChangeConfirmation` is true until it comes, and later edits wait as one in `fileNode.queuedChange`. `sendDocumentChangeToServer` does both.
  Text files that are no code send `textDocument/didChange` with no answer.
- **`openFile` calls back at once for a file that is open, and else after its text is read** (`syncEditorToFileSystem`), before the compiler's answer.
- **The kinds** are the tab's `type`: `CodeEditor`, `TextEditor`, `Preview`, `UIDesigner`, and an add-in's designer. `Settings` opens a box and no tab. A form of a read-only package gets a message box and no designer.
- **A clean tab closes by `closeFile`; an edited one brings the save box.** `closeFileNow` closes without asking. The files closed are in `g_RecentlyClosedTabs`, the latest last.
- **The decorations** are Monaco's: `breakpointActiveGlyph`, `bookmarkActiveGlyph`, `activeDebugLineClass`, `breakingGlyph`, `procSplitterBar`; the markers are set with an empty owner. How code that `#If` leaves out is told was not found.
- **The completion list and the hover are Monaco's own widgets.** The registration of a signature help provider is switched off (`if(0)`), so `editor.widgets`' `signatureHelp` may have nothing behind it; what the page shows after `(` is a fact to take.
- `IaEditorModel`'s `State`, `Tabs`, `RecentlyClosed` and `PendingRequests` are asked within the call, so the page has to push them, as the menus are; the rest completes an `IaOperation` later.

**After it:** the layout, then the language service, by the same counts; the private clipboard, the network and the shell are a small step that can come between. None of that is decided.
