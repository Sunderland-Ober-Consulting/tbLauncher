# The project model (plan/PLAN-pin-0.25.md, "Later": the project model)

Written 2026-12-29, after 72.0, on the owner's word ("Project model"). tbIDEAutomation's session recommends it next, read-only
first and then `project.open` (its `out/next-domain.md`). Written against tbIDEAutomation 0.37.0 (`IaProject.twin`,
`test/conformance/project.test.mjs`, SPEC.md 5.7) and BETA 1064's `main.js`, read in place in the owner's IDE copy and not
copied here. Step 1 is measured ("Measured"), and steps 2 to 5 are built ("Built so far"), not installed yet.

## What a client gets

SPEC.md 5.7 has 22 requests and 5 events. They fall into four groups:

| group | names | where it comes from |
|---|---|---|
| **A. reading** | `project.get`, `project.settings`, `project.files`, `project.readFile`; the events `project.opening`, `opened`, `closed`, `saved`, `dirtyChanged` | what the page and the relay already know |
| **B. opening and closing** | `project.open`, `project.close`, `project.saveAll`; `projectOpens: "hold"` with `project.proceed` and `project.cancel` | the page's own functions, its save prompt answered for the client |
| **C. the other actions** | `project.new`, `setSettings`, `saveAs`, `import`, `export`, `setTraceMode` | the page's dialogs and commands, each with its own way to end |
| **D. the explorer** | `explorer.*` | the tree as drawn, with bounds: it belongs with the element tree |

What each group brings: A makes four of the suite's seven project cases run. B makes two more run, and is what the
documentation's `check_examples`, `restart-file-order` and `console-cleared` need. Most of the suite's editor, debugger and
designer cases ask for `project.get` and `project.files` too, and stay skipped until the editor model.

The documentation's tools read the page directly today: `fs.readFile` (130 uses), `fs.tree.resolvePath` (40),
`projectIsDirty` (15), and `closeProjectSafely` or `closeProjectNow` (8).

## Where each part of A comes from

| member | from |
|---|---|
| `path` | the page's `projectFilePath`; for `ide <folder>`, decision 3 |
| `id` | `project.id` of the project's Settings |
| `loaded` | the followed compiler's file tree has been read (`TreeRead`, which `io` and `ready` rest on) |
| `dirty` | the page's `projectIsDirty`, a `var`: an accessor sees each change, as for `lockUICount` (contract 72) |
| `closing` | the page's `isClosingProject`, the same way |
| `traceMode` | the page's `g_TraceMode`, the same way |
| `target` | the compiler model's `TargetNow` |
| `unsavedTransactions` | the length of the page's `g_SessionFilesystemTransactions`, which is replaced at a save and a close and pushed to in between |
| `project.files` | the relay's copy of the file tree (`RelayEvents.FsTree`), which `CompileDone` keeps already |
| `project.readFile`, `project.settings` | decision 1 |
| `project.opened`, `closed` | the file tree read; the page's `projectClosed` |
| `project.opening` | the page's `loadProjectNow` and its neighbours, with the source told by the function it came from |
| `project.saved` | fs `SaveProject`'s reply, code 1, which the relay reads already (`SaveAnswered`) |

An item's `type` is by its name and place, as the page's `getIconClassType` tells icons: `.twin`, `.bas`, `.cls`, `.frm`;
`.tbform`, `.tbcontrol`, `.tbppage` and `.tbreport` are `designer`; `Settings` and `.json` are `json`; what lies in
`Resources` is `resource`, in `References` `reference`; a package's own folder is `package`; the rest `other`.

**The library's `ReadFile` and `Settings` answer at once, and nothing here can.** `IaProjectModel.ReadFile` returns the
text from the call itself, on the thread the page runs on. The text is in the compiler (fs `ReadFileContent`), unsaved edits
included once the page has sent them (Measured, 2), and it answers later. The library gives its other slow members an `IaOperation`.

## Facts to measure first (`jobs/project-facts.job.json`)

On `projects/build-facts` and a project with a form, a resource and a package, win32 and win64, after `build-facts`' pattern:

1. The accessors: every change of `projectIsDirty`, `isClosingProject`, `projectFilePath` and `g_TraceMode` at an open, an
   edit, an undo of it, a save, a close, a crash and a restart; and whether `projectIsDirty` is ever stale, since the page
   recomputes it (`resyncProjectDirtyState`).
2. What fs `ReadFileContent` gives for a file with unsaved edits: the text as edited, or as last written.
3. The order, at an open and at a close, of the page's functions, the compiler's start or end, and the file tree; and
   whether the Problems rows go at the close itself (open point 3 of plan/PLAN-compiler-model.md).
4. The tree after a file is added, renamed, moved and deleted: whether the page asks for it whole again, or applies the
   compiler's pushes 253 to 255 alone, in which case the relay's copy goes stale and has to apply them too.
5. The paths: that the tree's, the editor's and `ReadFileContent`'s path of one file are the same string.
6. Each source of an open: the command line, File > Open, a recent project, the start page and a dropped file.

## Measured (BETA 1064, `jobs/project-facts.job.json`)

Run on `df0cd18`, `20261229-140741-17468-e505`, every step taken on win32 and win64, with the same sequences. The hook
(`experiments/project-facts/hook.js`) is in the page from its start. Not measured: a crash, a dropped file, and an open from
the start page's own list.

1. **The accessors see every change.** `projectIsDirty` goes true at the first edit, and false when that edit is undone and at a
   save. In a restart with an unsaved edit it goes false and true again within one turn of the page, so `dirtyChanged` is
   raised only once the turn is over. `isClosingProject` is true for some 40 to 140 ms of a close, and `g_TraceMode` changes just
   before the restart it causes.
2. **The compiler has the unsaved text.** `fs.readFile` of a file edited and not saved gave the edited text (read 0.7 s after the
   edit), and gave it again after a restart. Read sooner it can be behind: the page sends an edit on its next turn, queued behind the
   last one (its `sendDocumentChangeToServer`), so `readFile` takes a file with unsaved edits from the editor (Built so far).
3. **`unsavedTransactions` does not count edits.** It stays 0 for an edit in an editor, is 1 for a moment while Save All writes
   it, and grows by one for each folder made and each file made, moved or deleted, until the next save.
4. **A close, in order:** `closeProjectNow` (`isClosingProject` true, the transactions emptied, `projectIsDirty` false), the
   compiler's end, `projectFilePath` emptied, `projectClosed`. **The Problems rows go with it**, which answers open point 3 of
   plan/PLAN-compiler-model.md: tblaunch's `ProblemStore` keeps them until the next compiler starts, and is to empty then.
   With unsaved changes only `closeProjectSafely` runs, and its box ("Save", "Discard Changes", "Cancel") decides.
5. **An open, in order:** `projectClosed` when a project was open, `root.loadProject` with the path, `loadProjectNow`,
   `projectFilePath` set, the file tree some 1.4 s later. **A restart calls `loadProject` too**, with `projectClosed` never
   called and `projectFilePath` never emptied: that tells it from an open.
6. **The sources:** File > Open passes `openProject`, a recent project `frontPageOpenProject`, and the command line neither.
   `recent` and `startPage` both pass `frontPageOpenProject`; what tells them apart is the tab `showFrontPageDialog` was
   given (Built so far).
7. **The file tree comes once for each compiler.** After that the compiler sends one push for each change, 254 for a folder made,
   255 for a file made and 253 for a deletion, each with its path, and the page applies them. A rename is 255 then 253, and a
   moved folder is 254, a 255 for each file in it, and 253. **So the relay's copy goes stale** and has to apply them too. The
   new compiler's tree after a restart holds the same files in another order.
8. **The paths** are one string everywhere, `/<project>/Sources/Main.twin`. The page finds a file whatever the letter case, and
   gives its own spelling back.
9. **`specialItemId`** names the project's own folders whatever they are called: 1 References, 2 Resources, 3 Sources, 4 the
   Settings file, 5 ImportedTypeLibraries, 6 Miscellaneous, 7 Packages. An item's `type` and `packagesFolder` go by it, not by
   the folder's name.

## Decisions

All four taken by the owner as recommended (2026-12-29).

1. **`readFile` and `settings` that cannot answer at once.**
   (a) **Recommended:** the library's session is asked to hand both an `IaOperation`, as `project.open` has. The backend then
   asks the page and completes it. It changes the library's interface and nothing in the protocol.
   (b) tblaunch reads every file as the project loads and keeps the copies: some 490 files, nearly all of them packages',
   and an unsaved edit would still be missing.
   (c) tblaunch waits inside the call with a message loop. Ruled out: another request could run inside the first.
2. **One contract or two.** Recommended: two. Contract 73 is group A, which only watches; contract 74 is group B, which acts
   on the user's project and has the save prompt. Groups C and D stay withheld (`IaWithheld`), saying so in CONTRACT.md.
3. **`path` for `ide <folder>`.** Recommended: the folder given, as `ready.project` and `ide.get` say from contract 68, and
   not the packed file in the work folder.
4. **The packages' files in `project.files`.** Recommended: all of the tree, packages included, as the Project Explorer
   has them, with `packagesFolder: true` on their folder. A client that wants its own sources alone asks for
   `folder: "/<project>/Sources"`.

**Left for contract 74's own plan:** `project.open` of a project *folder*. tblaunch packs a folder only when it starts
(`IdeTree`), and the suite's open case opens one, since the suite is given no packed project (`--project-file`).

## Steps

1. The facts, with their results here under "Measured": done.
2. Decision 1's change in the library, and the pin: done, tbIDEAutomation 0.38.0 (`66cd568`, protocol still 1.3), the pin
   moved at the owner's word (2026-12-29): `Settings(op)` sets `op.Result`; `ReadFile(path, op)` sets
   `op.Text`, or calls `op.SetData data, count` for a file that is not text; then `op.Complete`, in the call or later. No such
   file is `op.NotFound`, not `Fail`. A project closed before the answer fails op `noProject`. Several reads can be open at
   once and end in any order, so each op is kept by itself.
3. `project.get`, `project.files` and the events; `ProblemStore` emptied at a close (Measured, 4): done ("Built so far").
4. `project.readFile` and `project.settings`: done ("Built so far").
5. CONTRACT.md 2.8, "The project model", contract 73 and the version 73.0: done ("Built so far"). **Left:** the commit and
   an install, each at the owner's word.

## Built so far

**Step 3** (2026-12-29, on 72.0's contract; its text comes with step 5). `PageHook.ProjectHookSource` reports the project's
state, its opens and its closes; `Sources/Ide/ProjectTree.twin` keeps the file tree, with the compiler's changes applied;
`IdeWebViewBackend` implements `IaProjectModel`, with every other name of section 5.7 withheld.
- **`dirty` keeps its value while the page restarts a compiler** (its `isRestarting`). After a crash with an edit unsaved the
  page works it out anew over several turns, false and then true, and two `dirtyChanged` came of it.
- **A name the compiler lists twice in one folder** is one item, as in the page's tree (one of 569 on DesignerDemo).
- **`packagesFolder`** is on the project's own Packages folder alone: a package has one too.
- **A function `main.js` declares cannot be made an accessor** (it is not configurable), so the hook wraps those it needs, and
  wraps `showFrontPageDialog` again when the page puts a newer one in its place (`fp2_installed`).
- **`project.saved`'s `files`** is the one path `project.get` gives, the folder for `ide <folder>`. A Save As raises it with the
  new path, which `project.get` gives from then on.
- **A project from a template, a .vbp or a folder's import has no file**, so `path` is null and no `opening` or `opened` comes.
  `project.files` answers `noProject` for it, the library's rule for a null path.
- **`ide.get`'s `project`** is now the project open, null after a close, where it went on naming the command line's.
- **The checks**: `projectmodel` and `projectmodel-64`, against the page's own tree and state, passed
  (`20261229-142352-35180-91d4`).
- **The suite's `problems.test.mjs`** ran its first case here once `project.get` was listed, and failed: it took the Problems
  filters to be on by default, where the page hides hints and infos for a project with no saved state. Fixed in 0.38.0.
- **Not checked:** a dropped file's `dragDrop`, and File > Open's `menu` with a file chosen, since every host dialog is
  cancelled under `--automation`.

**Step 4** (2026-12-29), on tbIDEAutomation 0.38.0. The page's hook has `tblaunchRead(id, path)`, which the backend calls for
each read and which answers in any order (`{read: {id, text | data | missing}}`); `project.settings` is a read of the
project's Settings file, parsed. Whether a file exists is `ProjectTree`'s to say, in any letter case.
- **A file with unsaved edits in the code editor is the editor's text**, every other the compiler's (Measured, 2).
- **fs `ReadFileContent` answers 0, or 1 for a file held in the system's ANSI code page** (a `.bas`, a `.cls`), and a negative
  code for an error. Taken for "missing" at first, which the check's `Plain.bas` showed (`20261229-145516-2732-ab45`).
- **`text` or `data`**: text when the bytes are UTF-8 with no NUL, else base64. So an ANSI file with characters past ASCII is
  `data`; that is not checked.
- **A read asked for while a compiler is lost waits** and is asked of the next one once its file tree is there. A close
  fails the open reads `noProject`. Before `project.opened` a read is `refused`.
- **The checks**: `projectread` and `projectread-64` (text and bytes against the files on disk, twenty edits each read at once,
  fifteen reads open together, a compiler lost, a close). **All 53 units of `jobs/automation.job.json` passed on BETA 1064**:
  51 in `20261229-145719-82152-e91a`, and `compile-load` and `crash-load`, left out of it since another job held
  `system-load`, in `20261229-150834-48476-e1d6`. Conformance 137 tests, 65 passed, 72 skipped, none failed.
  `ide-tree` 26 of 26 (`20261229-150537-4112-c190`), `relay-hold` 3 of 3 (`20261229-150806-44852-9635`). `landing` ran
  with step 5.

**Step 5** (2026-12-29): the contract's text, and one fault found while writing it.
- **`project.saved` was not raised for a project opened in a run started with none**: `RelayEvents.SaveAnswered` returned
  early when the command line named no project. It is raised beside that call now, for whichever project is open. The new
  case `projectnone` (in `projectmodel`) opens a project from the page's own start page and saves it, which also checks
  `startPage` on the real page.
- **On the 73.0 sources** all 53 units of `jobs/automation.job.json` passed, over three runs: 49 in
  `20261229-151633-12004-2d8d`, where `projectmodel` and `projectmodel-64` failed on `projectnone`'s own way of finding the
  start page; those two, with it corrected, in `20261229-153455-37132-3aed`; and `compile-load` and `crash-load` in
  `20261229-153646-92224-ff75`. Conformance as in step 4. `landing` 31 of 31
  (`20261229-151633-42452-e5a4`), `ide-tree` 26 of 26 (`20261229-152521-14320-995a`), `relay-hold` 3 of 3
  (`20261229-153601-46916-fe5a`).

## How it is checked

- New units `project` and `project-64` in `jobs/automation.job.json`, through `lifecycle-check.mjs`: `project.get` against the
  page's own variables through an edit, a save, a restart and a close; the files against the tree on disk that the project was
  packed from; each file's text against that tree, one of them with an unsaved edit; each event once, in its order.
- The conformance suite: the four cases of group A pass, and no case that passed on 72.0 fails.
- `ide-tree` 26 of 26, since the relay's file tree and save are read there too.

## Done when

hello lists group A's names and none of the others; the units above pass in a run of the whole job; CONTRACT.md 2.8 has
"The project model"; installed, tagged, and the library's session told.
