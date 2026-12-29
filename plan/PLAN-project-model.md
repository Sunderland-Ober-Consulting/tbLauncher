# The project model (plan/PLAN-pin-0.25.md, "Later": the project model)

Written 2026-12-29, after 72.0, on the owner's word ("Project model"). tbIDEAutomation's session recommends it next, read-only
first and then `project.open` (its `out/next-domain.md`). Written against tbIDEAutomation 0.37.0 (`IaProject.twin`,
`test/conformance/project.test.mjs`, SPEC.md 5.7) and BETA 1064's `main.js`, read in place in the owner's IDE copy and not
copied here. Nothing is measured or built yet: what is said of the page below is read from its code.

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
text from the call itself, on the thread the page runs on. The text is in the compiler (fs `ReadFileContent`), or, for a file
with unsaved edits, in the page's editor, and both answer later. The library gives its other slow members an `IaOperation`.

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

1. The facts, with their results here under "Measured".
2. Decision 1's change in the library, and the pin, at the owner's word.
3. `project.get`, `project.files` and the events.
4. `project.readFile` and `project.settings`.
5. CONTRACT.md 2.8, "The project model", contract 73 and the version; an install at the owner's word.

## How it is checked

- New units `project` and `project-64` in `jobs/automation.job.json`, through `lifecycle-check.mjs`: `project.get` against the
  page's own variables through an edit, a save, a restart and a close; the files against the tree on disk that the project was
  packed from; each file's text against that tree, one of them with an unsaved edit; each event once, in its order.
- The conformance suite: the four cases of group A pass, and no case that passed on 72.0 fails.
- `ide-tree` 26 of 26, since the relay's file tree and save are read there too.

## Done when

hello lists group A's names and none of the others; the units above pass in a run of the whole job; CONTRACT.md 2.8 has
"The project model"; installed, tagged, and the library's session told.
