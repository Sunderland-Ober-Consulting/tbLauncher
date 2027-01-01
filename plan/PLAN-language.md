# The language service over the automation channel (contract 87)

Written 2027-01-01 after 86.0. The owner picked the piece. Written against tbIDEAutomation 0.58.0 (SPEC.md 5.8, `IaEditor.twin`) and the page of BETAs 1064 and 1067.
**The owner took the four decisions as recommended (2027-01-01), and it is built** ("Built so far", at the end).

## What a client gets

| names | what they do |
|---|---|
| `language.hover` | what the compiler says of the name at a place, as markdown |
| `language.definition` | where the name is declared |
| `language.completion` | every name that can stand at a place; with `lazy`, each one's type and where it is declared |
| `language.signatureHelp` | the signatures of the call at a place, their documentation, and which parameter is being typed |
| `language.pending` | how many requests to the compiler have no answer yet |

14 of the lane tests need them (BRIEF-editor.md's count), and the suite's case "signature help says whether it is expanded", which has run on no IDE. Any file of the project can be asked about, open or not. `editor.setHiddenRanges` is left out: no test found here asks for it.

## Measured

`jobs/language-facts.job.json`, on both BETAs, and its cases `state`, `shapes` and `details` on win64 too: `shapes` and `state` (`20270101-163631-2900-9058`), `answers` and `details` (`20270101-163807-34532-54d2`), `closed` (`20270101-163936-11824-fee0`). They agree but for times and
the number of names in a list. "Read" is from the page's code, not run.

**What takes the compiler down.** It ends, and the page starts another; the third within a minute is Safe Mode.
1. **A completion without the text's version, or without the caret's own place** (`origCaretLine`, `origCaretColumn`).
2. **The details of a row that has no number.** The 63 keywords of a list have none, and the page never asks for theirs.

**What is never answered**
3. A completion with a version the compiler never reaches. Asked in the turn of an edit, one knew the new name in one run of three, so it is no way to wait for an edit.
4. **Any request about a file that is no code** (`Settings`, a `.txt`). One about a file that is not there is an error, `bad file`.
5. **One sent while the compiler restarts**, some 0.7 to 1.3 s: it is lost, and the page goes on counting it as open.

**The answers**, 1 to 5 ms each
6. **A file never opened answers all four as an open one does**, and so does one that is behind another or closed again.
7. A hover is markdown; where there is nothing to say (a keyword, a comment, a blank place, past the end) its text is empty. It and a definition go by the text the compiler has: one sent in the turn of an edit was answered for the text before it.
8. A definition is one range, from the declaration's first character (`Public`), or nothing: for a keyword, for `Long`, and at the declaration itself. It leads into packages too (`/DebuggerFacts/Packages/VB/Packages/VBA/Sources/Collection.twin`). The page adds a line to a range of
   several lines, which would be the line after the declaration.
9. A completion has names, kinds and numbers, 1,628 of them after `n = `, and is never cut. A name can come twice.
10. **The details of all 1,617 rows at once take 10 to 25 ms**: the type (325 have one), and the file and line of the declaration (all but 19, packages' own names among them).
11. **The compiler keeps one list.** A new completion, or an edit, ends the details of the one before (`bad result`), **and asking for the old one's ends the new one's too**. A hover, a definition and a signature help do not.
12. **Signatures come in two wordings.** The completion's answer has them as the editor shows them, `Function AddTwo(ByVal first As Long, [ByVal second As Long = 2%]) As Long`; a request of its own, which the page has switched off, has `Function AddTwo ( ByVal first As Long, Optional ByVal second ...`. Both count the
    parameters from 1, and give 0 when the place is not among the arguments.
13. The documentation is markdown, and for a procedure with none a text that says so.

**What is counted.** 14. The DEBUG CONSOLE's list is asked for on the debugger's connection, not the language one. An edit that another overtakes may never be answered (NOTES.md, "Contract 84").
15. At a breakpoint all goes on as before.

Not measured: a project of tblaunch's own size; a list that is open while a client asks, scrolled after it (11 says what the compiler does, and the page's code that it takes no notice of such an answer).

## How it is to work

1. **In the page** (`EditorHook`, whose wrap of the page's requests is there), read by `PageEditor`. Each request is sent over the page's own connection, in the page's own form, with everything that fact 1 names.
2. **No row without a number is asked about** (fact 2). `lazy` asks for all the others at once; when the list has been ended meanwhile (fact 11) the completion is asked again, three times at the most, then it is `refused`.
3. **A request waits until the file's edits are acknowledged**, so that it is answered for the text that the client sees (facts 3, 7).
4. A file that is not there is `noSuchElement`, and one that is no code is `refused`, before anything is sent (fact 4).
5. **With the compiler gone a request is `compilerDown`**, one that was out included, and is not counted any more (fact 5). A client waits for `compiler` and asks again.
6. An empty hover is `null`. A definition is the range as the compiler gives it. `kind` has the names `editor.widgets` has. `incomplete` is false.
7. `signatureHelp` is empty where the place is not among a call's arguments; `parameter` counts from 0.

## Decisions

All four taken by the owner as recommended (2027-01-01).

1. **Which wording the signatures have** (fact 12).
   (a) Recommended: **the editor's own**, from a completion. It is what `editor.widgets` gives, and what the documentation's `addin:symbols` looks for (`Function MsgBox(`). It ends the details of a list that is open, as decision 2 says.
   (b) The compiler's other request: it disturbs no list, but the two requests of ours would then tell one signature in two ways, and that test fails.
2. **A completion asked while the IDE's own list is open** (fact 11): the rows that the list has not drawn yet then get no type, until the next key.
   (a) Recommended: **let it be so, and say it in CONTRACT.md**. The list stays open and usable, and the next key typed asks anew.
   (b) `refused` while a list is open. But `ide:completion-row-zero` asks with the list open, to compare the two, so that test fails.
3. **Whether `language.pending` counts the DEBUG CONSOLE's list** (fact 14).
   (a) Recommended: **yes**. SPEC.md says "requests to the compiler not yet answered", and the console's tests wait by it for the list of the key they pressed.
   (b) The language connection's alone: those tests type on before the list has come.
4. **The small mends and the pin at 0.59.0** (WIP.md, "What the library's versions ask"): the ticks under Enabled Libraries, a greyed button of a box, an add-in's ticked menu item, and what 0.59.0 asks of `element.*`.
   (a) Recommended: **a contract of their own, after this one**. None of it touches the language service, and the suite's new case for it has run on no IDE, so a failure there would hold this one up.
   (b) In this contract: one install fewer.

## Steps

1. The decisions.
2. `language.pending`, `hover` and `definition`, with the waits and the refusals.
3. `completion` and `signatureHelp`.
4. Units in `jobs/automation.job.json` on both arches and on BETA 1064: each form of fact 1 and 2 is looked for in what is sent, a restart in the middle, an edit before each; the library's suite.
5. CONTRACT.md, CHANGELOG.md, NOTES.md, contract 87 and the version; then every job. An install at the owner's word.

## Built so far (2027-01-01)

Steps 1 to 5, as contract 87. **Installed as 87.0** from `2da2d1a` (`20270101-181228-54576-d8b0`); `release-check` passed 4 of 4 on it (`20270101-180819-22176-715c`).

- **In `EditorHook`**: `service` (the file, its edits' answer, the connection), `completionAt` (the page's own form), `inTurn` (one list after another) and `counted` (what has no answer). The host's half is `AskLanguage` and `LanguageGone` in `IdeAutomation.twin`, and `PageEditor`.
- **Otherwise than "How it is to work" says:** a completion is sent without the character before the caret, or the compiler gives a list of one line after a space or `=`; for the signatures it is sent. And the count goes to the host by itself, 20 ms after it changed.
- **Two faults of the library's were found, told and mended in its 0.59.1**, which is not taken (WIP.md, "What the library's versions ask"): with 0.58.0 `test.holdResponse` holds nothing on the channel `language`, which CONTRACT.md says; and the suite's case "signature help says whether it is expanded" skips,
  since its project has no `MsgBox`.

**The checks:** the units `language` and `languagelate` (a restart while a client asks), on both arches, and seven more tests in `experiments/automation/editor-hook.test.mjs`. `language` records all that the page sends, and looks for the three forms that end the compiler.

**Every job on the final sources**, on BETA 1067: `automation` 118 of 118 (`20270101-172749-18516-2642`) and its load units (`20270101-175949-12628-ff6a`), conformance 163 tests, 108 passed, 55 skipped, none failed; `ide-tree` (`20270101-175255-47808-4127`, `20270101-180548-2376-3ca1`), `relay-hold`
(`20270101-172407-44064-2d8a`) and `ide-handle` (`20270101-172518-26536-f20f`) whole; `landing` 30 of 31 (`20270101-175344-44520-7ee4`; `3-run`, 1067's own error, its 253 samples 85.0's). On BETA 1064 the units `language*`, `editor*`, `debugger*` and `breakpoints*` (`20270101-175054-34412-6a37`).

**Not checked:** a project of tblaunch's own size; the IDE's own list open while a client asks for one, and scrolled after it; the documentation's lane tests themselves, which its and the library's sessions run.
