# The editor over the automation channel (contracts 84 and 85)

Written 2027-01-01 after 83.0, on [BRIEF-editor.md](BRIEF-editor.md). The owner picked the piece. Written against tbIDEAutomation 0.53.1 (SPEC.md 5.8, `IaEditor.twin`) and the page of BETAs 1064 and 1067.
**The owner took the seven decisions as recommended (2027-01-01).**

## What a client gets

| names | what they do |
|---|---|
| `editor.open`, `get`, `setCursor`, `setSelection`, `revealLine` | a file opened at a place, the cursor, the selections and the view |
| `editor.text`, `find`, `positionRect` | the text with its version, where a text is, and where a place is drawn |
| `editor.replace`, `setText`, `undoTo`, `editor.changed`, `editor.editAcknowledged` | edits, answered once the compiler has them |
| `editor.tabs`, `closeTab`, `selectTab`, `editor.tabsChanged`, `editor.revealed` | the tabs |
| `editor.widgets`, `decorations`, `command` | the hover, the completion list, the signature help, the marks of each line, the editor's own commands |

`language.*` and `editor.setHiddenRanges` are not in this plan; the language service comes after the layout, by the brief's counts.

## Measured

`jobs/editor-facts.job.json`: every case on both BETAs, `edit` on win64 too (`20270101-003415-5996-429f`), and `drawn` again with two more steps for the completion list (`20270101-004634-5692-424e`). The BETAs agree but for times and the
number of names in a list; win64 was run on 1067 alone and agrees. "Read" is from the page's code, not run.

**Opening**
1. **`openFile` calls back before the open is over.** For a file that is not the active one the page reveals the place, calls back, and reveals it again when the compiler's decorations come, up to 130 ms later.
2. **A cursor put in between is put back**, to the open's place; so is the cursor of an edit made within 700 ms of an open. **With `revealedLineTime` set to undefined first, neither happens.** The page does that itself before it inserts code.
3. An open with no line leaves the cursor where the file had it, or at 1:1. A line past the end becomes the last, and a column past its line the line's end.
4. Setting the cursor does not give the focus; `editor.focus()` does.
5. **The kinds:** code is `CodeEditor`, `.txt` and `.md` are `TextEditor`, a picture is `Preview`, a form is `UIDesigner`. `Settings` opens a box, no tab, and `openFile` never calls back.
6. **A form** has its controls about 80 ms after it is asked for, and `openFile` calls back at 0.4 to 0.5 s. The focus is then the document's body.

**Versions and undo**
7. Monaco's alternative version id is new for each edit and the old one again after an undo, but starts at 2 each time a file is opened. The page's own number (`ideVersionId`) goes back to 0 when the compiler restarts. So neither can be the version
   SPEC.md asks for as it stands.
8. **Edits that follow each other are one undo**: six edits went back in one step, so a version between them is reached by no undo. With `pushUndoStop` about each edit, each is a step of its own. An edit after an undo drops the versions undone.
9. Read: each step of the editor's undo stack has the version id before it and after it (`beforeVersionId`, `afterVersionId`), so whether a version can be reached is known without trying.
10. The text has CRLF, and an LF text put in gets CRLF. A save keeps the undo steps; a close drops them.
11. A file of a package is read-only: an edit does nothing, and says so (`false`).

**The compiler's answer to an edit** (this corrects the brief)
12. **Each edit sends a request of its own**, with the whole text, and several are out at a time. `pendingChangeConfirmation` is cleared by the first answer, and set to false before each send, so it does not tell when an edit is acknowledged. The requests have to
    be counted, as `DebugHook` does for `wait.idle`. An answer takes 20 to 60 ms, and up to 0.4 s with five edits at once.
13. **An edit sent as the compiler restarts is never answered**; the page sends the text again once the new compiler is there, and that is answered.

**The tabs**
14. A tab is there at the press with a spinner in place of its close box (`loading`), for some 40 ms. An edited tab shows a dot in place of the cross. A file opened by one press in the Project Explorer has a preview tab, which the page's code replaces with the next.
15. A clean tab closes at once; an edited one brings the box Save, Discard Changes, Cancel. The list of closed files has the latest last. With the last tab closed the editor keeps the last file's text, with no file selected.

**What is drawn**
16. **The marks**, as `className` or `glyphMarginClassName`: `breakpointActiveGlyph`, `bookmarkActiveGlyph`, `activeDebugLineClass` and `breakingGlyph` (where the program stands), `procSplitterBar`, `folded-background`, `squiggly-error`. The words' colours
    are decorations too (`basicKeyword` and the like).
17. **Code left out by `#If` is told**, by `basicConditionalCompilationExcludedCode` over each line's code. On the `#If` line itself that mark is there and empty.
18. **`getScrolledVisiblePosition` gives a folded line the place of the line it is folded into**, and a line out of view a place outside the editor. So whether a place is in view needs the visible ranges and the hidden ones.
19. **The hover** is Monaco's, about 1.1 s after the pointer rests, its spaces kept: `local variable Dim twice As Long`, and at a breakpoint `n:   255  (&HFF)`. This is what the written tests take for granted.
20. **The completion list and the signature help are the page's own**, not Monaco's (this corrects the brief), one pair for the code editor and the DEBUG CONSOLE. By the default setting a list opens after a space, `.`, `(`, `,` or `=`, and by Ctrl+Space; a letter only
    narrows one that is open.
21. **A row** has a label and a kind; a variable has the kind `Variable` and, some 0.1 s later, its type (`Long`), which the page asks the compiler for as it draws the row. A row not drawn yet has no type. After `=` the list can be one hint, `[datatype: Long]`,
    of the kind `Info`. Nothing is selected until an arrow key (-1).
22. **The signature help** has each signature's text with the active parameter marked, and its documentation folded or whole (`sigHelpIsExpanded`), which `tbHelp_ToggleExpandSignatureHelp` changes.
23. **Commands:** Monaco's registry has 370, and says whether it has an id. `editor.trigger` with an unknown id says nothing.

**What it costs:** 20 letters typed are 20 changes of the cursor and 20 of the text. Reading the editor's state takes the page 0.004 ms.

Not measured: whether a key pressed after a form is opened reaches the designer; an add-in's widget in the editor; an edit in a `TextEditor`, whose change is sent with no answer (read); a file of tblaunch's own size.

## How it is to work

1. **A hook in the page** (`EditorHook.twin`) and its reader (`PageEditor.twin`), as the menus have: it sends the state, the tabs and the closed files when they change, once for the changes of one turn of the page, and `IaEditorModel`'s functions that
   answer within the call read that copy. Everything else is one call into the page.
2. **`editor.open`** answers when the compiler's decorations have come and the page's own reveal is over (fact 1), with the focus in the editor. **It then takes the page's reveal time away**, and so do `setCursor`, `setSelection`, `replace` and `setText` (fact 2).
   A file that is not there is `noSuchElement`; `Settings`, and a form of a read-only package, are `refused` with what the page would show.
3. **A file's version is the hook's own count for that path**, kept over a close and a restart of the compiler: each new text gets the next number, and an undo or a redo gives back the number that text had (facts 7, 9).
4. **An edit is acknowledged when the request that carried it is answered**, or a later one of the same file; after a restart, the page's own sending of the text again counts (fact 13). A `TextEditor`'s edit is acknowledged as it is sent.
5. `replace` and `setText` on a read-only file are `refused`, and the element of role `editor` has `readOnly` (asked by the library's session for `ide:object-browser`).
6. **`closeTab` presses the tab's close box**: an edited one brings the box up, which the client answers as a dialog, as `project.close` does.
7. **`decorations`:** `classes` are the page's names without the words' colours (fact 16); `excluded` by fact 17, so not the `#If` line; `folded` for each line that is not drawn because of a fold, not the line that stands for them.
8. `widgets`' completion waits for the types the page has asked for, for 1 s at most; a row not drawn yet has the detail `""`. The console's own list is not the editor's, and is left out.
9. `positionRect` of a place in a fold or out of view has `visible` false (fact 18).

## Decisions

1. **One contract or two.**
   (a) Recommended: **two**. 84 is the first four rows of the table, which most of the waiting tests need and the suite's debugger and save prompt cases too; 85 is the last row. Each is checked and installed on its own.
   (b) One: a single round of checks and one install, later.
2. **`editor.undoTo` a version that no undo reaches** (fact 8).
   (a) Recommended: **by the editor's own undo and redo, with an undo stop at every version a client is given** by `editor.text`, `replace`, `setText` or `undoTo`. So what a client was answered can be gone back to; a version it only heard of in `editor.changed`
   while somebody typed, one of an undone branch, or one from before the file was closed is `refused`, and the message says why. Ctrl+Z then stops at those places too.
   (b) The hook keeps each version's text and puts it back where no undo leads. Every version works, at the cost of a copy of the file for each edit, so with a limit on how many.
3. **A form's file.** `editor.open` promises that `designer.get` has its controls, and that is not served.
   (a) Recommended: **open it in 84**, answering when the page calls back (fact 6), its controls there; the designer's own requests come with their domain. The build checks that a key pressed next reaches the designer.
   (b) `unsupported` until the designer's domain is built.
4. **The names of a completion's `kind`.** The library's tests take `variable`; SPEC.md lists none.
   (a) Recommended: **the page's own names with a small first letter**: `variable`, `function`, `enumMember`, `keyword`, `info`. Every row has one, and `language.completion` can use the same later.
   (b) The word the list draws beside the name (`variable`, `enum-value`, `user defined type`): what a person sees, but a method or a keyword has none.
5. **The pin at 0.54.0** (protocol 1.12, tag on its origin): `signatureHelp` has `expanded`, which the page has (fact 22).
   (a) Recommended: **moved first**, so 84 and 85 are checked by the suite that has its case.
   (b) Left at 0.53.1, in the sources and not installed.
6. **The hint row** (`[datatype: Long]`, fact 21). (a) Recommended: **a row like the others**, of the kind `info`, since the page draws it as one and an arrow key selects it. (b) Left out.
7. **The edit box in a tree's row** (BRIEF-ui.md): the library's session asks for it, for six cases of `ide:debugging` and the tests that rename a row. It is a few lines in `ElementHook`, and no part of the editor.
   (a) Recommended: **with 84**. (b) Later, with the Object Browser's lists.

All seven taken by the owner as recommended (2027-01-01).

### Built so far, contract 84 (2027-01-01)

Steps 2 to 5 but the install: the sources are 84.0, not committed and not installed. On BETA 1067:
- `automation` 101 of 104 (`20270101-013710-35804-2cd0`), its load units (`20270101-021905-36880-f815`). Of the three that failed, one was a fault here: `editor.open` sent as `project.opened` comes found no file. It was mended, and the editor's units and the suite were run
  again (`20270101-020602-27412-2d19`): only `conformance-5` and `conformance-7` failed, for three places of 0.54.0's suite (NOTES.md, "Contract 84"). **The suite of 0.55.0 passes whole on these sources** (`jobs/suite-next.job.json`, `20270101-020508-36220-1b5b`:
  160 tests, 102 passed, 58 skipped, none failed).
- `ide-tree` 26 of 26 (`20270101-012711-34392-c1ba`, `20270101-021925-48756-0960`), `relay-hold` (`20270101-012749-27576-290b`) and `ide-handle` (`20270101-012756-16068-d1ab`) 3 of 3, `landing` 30 of 31 (`20270101-020803-38840-3662`; `3-run`, 1067's own error,
  the samples 83.0's). `ide-tree`, `relay-hold` and `ide-handle` ran before that mend, which is in `EditorHook` alone.
- On BETA 1064, before that mend, the units `editor*`, `rowbox`, `debugger*`, `breakpoints` and `elements` (`20270101-012822-39644-7696`).

`release-check` needs a commit, and has not run. Found on the way: `wait.idle`'s `editor` could hang from 79.0 on, mended.

**Not checked:** an add-in's widget in the editor, a designer that an add-in brings, two files edited by one undo step, and a file's rename in the Project Explorer (its box is the same one as a watch's and a variable's, which are checked).

## Steps

1. The facts: done.
2. The pin, by decision 5.
3. `EditorHook.twin` and `PageEditor.twin`, tested against a stand-in page first: the state, the tabs, the versions, the acknowledgements.
4. Contract 84: `editor.open` to the edits, with units on both arches: an open and a cursor at once, an edit soon after an open, an edit as the compiler restarts, a version not reached, a read-only file, a form, a text file, an edited tab closed each way, and a
   file of thousands of lines typed into. Decision 7's box beside them.
5. CONTRACT.md, CHANGELOG.md, NOTES.md and the version; every job; the install at the owner's word.
6. Contract 85: the widgets, the decorations and the commands, `drawn`'s cases as its units; then as step 5.
7. Told to the library's session: decision 4's names, `folded` and `excluded` as above, `refused` for `Settings`, and what decision 2 refuses.
