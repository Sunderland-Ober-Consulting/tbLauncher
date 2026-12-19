# Contract 46: the annoyances of Phase 4

**Approved as proposed (the owner, 2026-12-19), and built** (CONTRACT.md 2.8; NOTES.md, "Contract 46"). PLAN-launcher.md's
Phase 4 lists seven annoyances of the shipped host. This says where each stands and proposes what is left. Evidence: BETA 1063, `jobs/annoyances-probe.job.json`, runs
`20261219-163141-56232-347c` (`save`) and `20261219-163249-42496-52b4` (`settings`, after the probe's sample listing was
mended), and the page's `main.js`.

## Where each stands

| Annoyance | State |
|---|---|
| The second compiler at every start | **open**: item 1 |
| The serial `settings` runs at startup | **open**: item 2 |
| The invisible Save dialog | not there on 1063 (below); what is left is item 3 |
| The focus theft | done but for `--no-activate`: `ForceFocus` moves the focus inside our own window only. Our window still comes to the front when it opens, as any program's does |
| The registry writes | done: `--settings`, `--no-save`, `--default-settings` |
| Orphaned compilers and WebView2 processes | compilers and the page server: done, each in a kill-on-close job. The WebView2's processes are in no job of ours, and end by themselves within about a second of tblaunch, killed or not (NOTES.md, "Small checks") |
| The command line's trailing space | done: `GetCmdLine` is put together from the parsed arguments (read in the code, not run) |

**The Save dialog.** A saved project with the default build path (`${SourcePath}\Build\...`) builds in the shipped IDE
with no dialog and no host call. Only a project with no path gets one: the page first asks in a box of its own ("You must
first save the project. Save now?"), and Save then calls `SaveProjectAs`, which shows the native dialog. The docs repo's
note was measured on BETA 983; it was not tried on betas between.

## The proposal

**1. The right compiler at once.** The page always asks for the variant `noDEP_LAA` first. A project without
`project.largeAddressAware` refuses it (LoadProject, code -5), and the page ends it, flips its flag and starts another.
In a log of ours that took 0.56 s, from the first `CreateCompilerInstance` (1,606 ms) to the second (2,168 ms).

- When the host knows which project the page is about to load, it reads the project's settings itself
  (`Container.ReadSettings`, `Proc.ChooseStub`, as `compile` does) and starts the variant they need.
- It knows from the command line, from `AddRecentsList:<path>`, which the page sends just before it asks for the compiler
  (not under `--no-update-recent-files`), and from its own Open Project dialog.
- **The page is told:** the host sets the page's `liveDEPOption` and `liveLAAOption` to what it started. These two are all
  the page keeps about the variant: `main.js` uses them only as `CreateCompilerInstance`'s arguments and for the flip. So
  every later restart, flip and VB6 import works as in the shipped IDE. If a beta renames them, the cost is one refused
  compiler later on, as today.
- Each announcement is used once. If the page asks for something else than it was last given, the page wins, so a wrong
  guess ends in the page's own retry. A file that cannot be read, a `.vbp`, an additional compiler and an unannounced load
  leave the page's choice alone.
- **What changes for a script:** one `compiler` and one `compilerEnded` event fewer at such a start. As
  first built, Safe Mode came after two crashes instead of three (`s4b-crashloop32`): the page counts two disconnects of
  its own as it loads, and the refusal used to clear them. So the host also leaves the page's restart history
  (`autoRestartHistory`) as the refusal did, with one entry, and it is three again.

**2. User packages read by tblaunch itself.** At the start the page asks for the settings of every package in
`%APPDATA%\twinBASIC\packages`, and tblaunch starts a compiler program for each, one after another.

- `Container`'s reader gives the same text, character for character, for **102 of 102** files: the 4 user packages here,
  45 of the docs tools' cache, the install's 16 packages and 36 samples, and one with a name outside ASCII.
- With the start of a program counted in both, the verb took 476 ms (median) and the reader 50 ms. The gain inside
  tblaunch is to be measured when built.
- A file `Container` cannot read goes to the verb as today, so a damaged package still gets the compiler's own box. The two
  bad files tried, one cut short and one that is no project, are both refused by the reader. A package damaged only after
  its `Settings` would be read with no box at the start.

**3. No native dialog where nobody can answer.** Open, save and folder dialogs under `--script` with no answer queued, and
under `--buildAndExit32/64`, are answered as cancelled and logged, as with `--answer-dialogs`. Today they are shown, and
on a private desktop the page then waits for ever. This is the rule contract 44 gave the message boxes. Answering over the
control channel waits for Phase 6.

**Not proposed: `--no-activate`.** Tools use a private desktop, where nothing is stolen, and a person who starts the IDE
wants it in front. It is easy to add if wanted.

No option, exit code, JSON field or phase changes. tblaunch would be 46.0.

## Checks

- `s4b` units: a project without LAA, one with it (`diag-load`, `diag-load-laa`), and a switch between them both ways, on
  win32 and win64: one compiler for each load and no code -5; then a setting changed on disk after the announcement, where
  the page's retry must still load the project.
- A start with user packages in an `APPDATA` of the test's own: the page's `g_UserPackagesInfo` the same as with the verb,
  and the time of both; one damaged package.
- A script that opens a dialog with no answer queued ends.
- The landing job, the whole webview-ide job, and every docs lane against the results on 45.0.
