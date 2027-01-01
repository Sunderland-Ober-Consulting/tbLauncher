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

Not measured: an add-in's widget in the editor; a file of tblaunch's own size. (Measured since, by 84's units: a key pressed after a form is opened reaches the designer, and a `TextEditor`'s edit is sent with no answer.)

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

Steps 2 to 5. **Installed as 84.0** from `a16a6d1` (`20270101-112525-48992-6335`). Every job on the sources with the pin at 0.55.0 (the owner, 2027-01-01, after decision 5's 0.54.0), on BETA 1067:
- `automation` 107 of 107 (`20270101-105502-21420-c7bd`, its load units `20270101-110035-52280-7f4c`), conformance 160 tests, 102 passed, 58 skipped, none failed.
- `ide-tree` 26 of 26 (`20270101-105504-49748-117e`, `20270101-110035-30764-c8a0`), `relay-hold` (`20270101-105504-30272-4622`) and `ide-handle` (`20270101-105504-51804-b151`) 3 of 3, `landing` 30 of 31 (`20270101-110035-38848-6a79`; `3-run`,
  1067's own error, the samples 83.0's).
- On BETA 1064 the units `editor*`, `rowbox`, `debugger*`, `breakpoints` and `elements` (`20270101-110035-31876-7c7e`).

`release-check` passed 4 of 4 on `74978ee`, with 0.54.0 (`20270101-105235-18424-9e6a`), and on `a16a6d1` (`20270101-112453-45800-1f2a`). Mended on the way (NOTES.md, "Contract 84"): `wait.idle`'s `editor` could hang, from 79.0 on.

**Not checked:** an add-in's widget in the editor, a designer that an add-in brings, two files edited by one undo step, and a file's rename in the Project Explorer (its box is the same one as a watch's and a variable's, which are checked).

## Steps

1. The facts: done.
2. The pin, by decision 5; then at 0.55.0.
3. `EditorHook.twin` and `PageEditor.twin`, tested against a stand-in page first: the state, the tabs, the versions, the acknowledgements.
4. Contract 84: `editor.open` to the edits, with units on both arches: an open and a cursor at once, an edit soon after an open, an edit as the compiler restarts, a version not reached, a read-only file, a form, a text file, an edited tab closed each way, and a
   file of thousands of lines typed into. Decision 7's box beside them.
5. CONTRACT.md, CHANGELOG.md, NOTES.md and the version; every job; the install at the owner's word.
6. Contract 85: the widgets, the decorations and the commands (the two sections below); then as step 5.
7. Told to the library's session on 2027-01-01, which answered that all of it fits its tests: `folded` and `excluded` as above, `refused` for `Settings` and a package's form, what decision 2 refuses (SPEC.md 5.8 allows it, DESIGN.md decision 55), and decision 4's names.

## Contract 85

**Built** (the section after this one). What follows is what it was built from.

**In the sources.** The host: `IdeWebViewBackend`'s `IaEditorModel_Widgets`, `_Decorations` and `_Command` (`IdeAutomation.twin`), each to become an `AskEditor` with its answer read in `EditorAnswered`, and the three names to leave `IaWithheld_Withheld`. The page: three more
members of `acts` in `EditorHook`, answering by `answer(n, {...})`; `hiddenLine` is there already. What the library takes: `IaEditorWidgets` (with `SignatureExpanded`), `IaCompletionItem`, `IaLineDecoration` and `op.NotFound` for an unknown command (`IaEditor.twin`).

**In the page** (`<install>/ide/main.js`, one line of 1.7 MB; Monaco is `ide/monaco-editor-0.35.1-pre-min/vs/editor/editor.main.js`). `experiments/editor-facts/facts.js`, its case `drawn`, reads all of this already (`own`, `widgets`, `lines`):
- **The completion list:** open while `context.activeDebugConsoleIntellisense.value`; the rows are `debugConsoleEntryIntellisenseList.dataNodesDATA`, each `{l label, t kind, type, gotData, requestedData, i, line, uri}`; `type` is the detail, there once `gotData`, and asked for only when the
  row is drawn (`i` and `requestedData` without `gotData`: still on its way). A row with no `i` never has one. The kinds are the globals `CompletionKindVariable` and its like. The selected row is `debugConsoleEntryIntellisenseListItemSelectedIndex`, -1 for none; the box `debugConsoleEntryIntellisenseBox`.
- **The signature help:** open while `context.activeSignatureHelp.value`; the box `debugConsoleEntryIntellisenseBoxSignature`, each signature a `.sigHelpHeaderText` with the active parameter in `.debugSigHelpActiveArg`; `sigHelpIsExpanded`. The page keeps no number of the active parameter: it comes as
  `activeParam` in the signatures given to the callback of `getLiveDebugIntellisenseMonaco`, which a wrapper can keep.
- **Both are the DEBUG CONSOLE's too:** which of the two has them is told by the focus (`context.focusedDebugConsoleEntry`, `context.focusedTextEditorInput`). Not measured: whether the focus is enough once a row of the list has been pressed.
- **The hover:** `.monaco-editor .monaco-hover`, shown when it has a height and no class `hidden`; its text by `innerText`; a link's target in `data-href`. The hovers measured had no link.
- **The decorations:** `editor.getModel().getAllDecorations()`, the words' colours being those with an `inlineClassName` alone; the markers by `monaco.editor.getModelMarkers`, whose severities 8, 4, 2, 1 are SPEC.md's 1 to 4.
- **The commands:** `window.require('vs/platform/commands/common/commands').CommandsRegistry.getCommand(id)` says whether there is one; `editor.trigger('tblaunch', id, args)` runs it.

**The order** (the owner, 2027-01-01): the three names first, on the pin at 0.55.0, with their checks; then the CodeLens links and the pin at 0.56.0 as the last step, so that a failure of the suite's new add-in case is told apart from the rest.

**The CodeLens entries, for tbIDEAutomation 0.56.0** (`99990f6`, protocol 1.14; SPEC.md section 4, DESIGN.md decision 58). No library code changed but the version numbers, so the work is in the element tree (`ElementHook`):
- each entry the editor draws, the IDE's own or an add-in's, is an element of role `link` below its editor, its title as `text`; `element.click` runs its command with its arguments. Entries side by side are an element each; one with no command is a `label`; one whose line is out of view may have no element.
- the suite has two new cases from protocol 1.14 on: one reads an entry and hit-tests its centre; the other clicks "Conformance lens", which the suite's add-in registers, and waits for its line in the console. The second had run on no IDE before, and passes here.
- the documentation's `addin:integration` waits for these links, and also for `editor.replace` (served), `editor.widgets`, `editor.command`, `capture.text`, `options.get`, `options.set` (`aiModels`) and `layout.get`; the last four are not in contract 85.

**Checks to write:** a list opened by typing `twice = t` and the variable `twice` with `Long`; `MsgBox "a", ` for the signature's second parameter, and its folding by `tbHelp_ToggleExpandSignatureHelp`; a hover at rest and at a breakpoint; the same list opened in the DEBUG CONSOLE, which is not the editor's; the lines of
`Marked.twin` (`facts.mjs`) with a breakpoint, a bookmark, a fold, an error and code left out; an unknown command. The suite has cases that wait for these: the one of `editor.decorations`, "an editor command that the editor does not have is unknownCommand", and "signature help says whether it is expanded", which needs
`language.signatureHelp` too and so still skips. That last case has run on no IDE yet, and its session wants to know if it is at fault.

### Built so far, contract 85 (2027-01-01)

All of it. **Installed as 85.0** from `5412d8b` (`20270101-131545-2868-5ef2`). Every job on them, on BETA 1067:
- `automation` 111 of 111 (`20270101-115658-34912-8fb4`, its load units `20270101-121340-18136-c58e`; `lifecycle`, whose check had the old protocol number, `20270101-121538-26312-6674`), conformance 162 tests, 106 passed, 56 skipped, none failed;
  `ide-tree` 26 of 26 (`20270101-120637-31304-0052`, `20270101-121459-41264-3e8d`), `relay-hold` (`20270101-115619-49928-00db`) and `ide-handle` (`20270101-115632-46956-10d0`) 3 of 3, `landing` 30 of 31 (`20270101-120714-52340-7c91`; `3-run`, 1067's own error, its 253 samples 84.0's).
  On BETA 1064 the units `editor*`, `element*`, `quickfind` and `rowbox` (`20270101-120507-39812-d407`).
- The three names alone were checked on 0.55.0 first (`20270101-114040-21224-6895`: conformance 160 tests, 104 passed, 56 skipped, none failed).

Other than planned: whose a list is, is told by which of the two asked, not by the focus; a hover and an add-in's widget are elements too, since SPEC.md section 4 has their links as elements and `editor.widgets` gives a widget's `root`. NOTES.md, "Contract 85", has what was found.

**Not checked:** an add-in's widget in a real editor (the stand-in's alone); several signatures at once; the IDE's own CodeLens entry with no command, which none was seen to have; the suite's "signature help says whether it is expanded", which waits for `language.signatureHelp`. `release-check` passed 4 of 4 on `5412d8b` (`20270101-122116-27640-e8e8`).
