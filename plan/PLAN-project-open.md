# Opening, closing and saving a project (contract 74)

Written 2026-12-29, after 73.0, on the owner's word ("Plan contract 74"): group B of plan/PLAN-project-model.md. Written
against tbIDEAutomation 0.38.0 (`IaProject.twin`, `test/conformance/project.test.mjs` and `modal.test.mjs`, SPEC.md 5.7) and
BETA 1064's `main.js`, read in place in the owner's IDE copy and not copied here. Step 1, the facts, is done ("Measured"), and
steps 2 to 4 are built ("Built so far"). What "How the page does each" says was read from the page's code before the facts were taken.

## What a client gets

| request | answered |
|---|---|
| `project.open {path}` | `{}` once `project.opened`, the event before the answer; its `project.opening` has `source: "api"` |
| `project.close {discard?}` | `{}` once `project.closed`; `discard: true` drops unsaved changes, `false` saves them first |
| `project.saveAll {}` | `{}` once the project is on disk, for a project folder once its write-back is done |

It makes the suite's "project.close and project.open raise their events" run, and is what the documentation's
`check_examples`, `restart-file-order` and `console-cleared` need. The suite's cases that close a changed project wait for
the editor and dialog domains as well, and stay skipped.

## How the page does each

**Open.** File > Open and the start page call `closeProjectSafely`, then `root.loadProject(path)`. `loadProject` sets the
target the project was last used with, then `loadProjectNow` asks the compiler to load it. So `project.open` is
`root.loadProject(path)` from the page's hook, on a page with no project open. Three things can follow:
- the load goes on, and the file tree ends it (`project.opened`, as 73.0 has it);
- the compiler was started with another DEP or large-address setting than the project's: the page closes the project and
  calls `loadProject` again, by itself. **73.0's hook would tell a client of that as `opening`, `closed`, `opening`,
  `opened`**, a fault for every source of an open if it happens. `HostState.ChooseVariant` reads the settings before a
  compiler starts and is there to avoid it, so it may never be seen;
- the load fails: the page closes the project and shows a box with "remove it from the recent list" and "keep it". Nothing
  answers that box for a client today, and the UI lock stays on.

**Close.** `closeProjectNow` closes with no question, and `projectClosed` ends it. `closeProjectSafely` shows the box "Save",
"Discard Changes", "Cancel" first when the project has unsaved changes; its Save is the same three calls as Save All.

**Save All.** `serverSaveDirtyDocuments`, then `askServerToSaveProject` (fs `SaveProject`). It can end five ways:
- done: the page empties its transactions, sets `projectIsDirty` false and calls back;
- fs `SaveProject` refused: an `alert` with the Windows error, which tblaunch accepts and logs, and no callback;
- a time-out of 20 s in either call: a box, and for the second a restart of the compiler;
- another save already under way: `serverSaveDirtyDocuments` returns at once and never calls back;
- the compiler lost in between: not known.

So a request must end on what tblaunch sees (the relay's fs reply, the page's box or `alert`, the compiler's end), never on
the page's callback alone.

## Where a project folder comes in

`project.open`'s path can be a folder: the suite gives one, and 73.0 names a folder in `project.get`, so a client that closes
a project and opens `project.get`'s path again gives one too. The page opens only files. `IdeTree` packs a folder, once, before
any window; it keeps one tree in module variables until the run ends, with the work folder, the lock and the mutex.

To open a folder during a run, `IdeTree` has to **end a tree and begin another**: at the close, what `TreeEnd` does (the last
export, the lock and the mutex released, the work folder removed or kept by its rules), and at the open, `TreeBegin` on fresh
state. The files that could not be written back add up over the run, so exit 9 still tells of any of them.

**Without that**, a tree closed and opened again would also be wrong in another way: the folder may have been changed outside
while it was closed, and the page would open the old pack.

## Decisions

All six taken by the owner as recommended (2026-12-29).

1. **What contract 74 holds.** Recommended: `project.open`, `project.close` and `project.saveAll`, and **`projectOpens: "hold"`
   left for a contract of its own**. Under `hold` a project on the command line is stuck: `ready` waits for that project's
   file tree, and the library keeps `project.proceed` until `ready`. SPEC.md does not say which gives way, so the library's
   session is asked first. The alternative is to wait for that answer and build all of group B at once.
   **Answered** by its session (2026-12-29, reported as the owner's decision): `project.proceed` and `project.cancel` are to be
   taken before `ready`, and after a cancel `ready` comes with project null. Written as tbIDEAutomation 0.40.0
   (`254bf01`, protocol 1.4, SPEC.md 3.4 and 5.7, DESIGN.md decision 32; its tag not on its origin yet on 2026-12-29, so not to
   be pinned until it is). The backend calls `Opening` for the command line's project once `configure` is answered and before
   `SignalReady`, and `SignalReady` once the project is loaded, or its open cancelled or failed (`ready`'s project is then
   null). **`OpeningDecided` never comes within the `Opening` call** (its session's correction): an answer already waiting
   is given on a later `IaServer.Tick`, so `Tick` has to be called before `ready` too. The suite has two new cases for it,
   which have run against its stand-in alone.
2. **A folder in `project.open`.**
   (a) Recommended: served, by `IdeTree` ending one tree and beginning another, as above.
   (b) `refused` for a folder; the suite is then given packed projects (`--project-file`). Less work, but a client cannot open
   again the path `project.get` gave it.
3. **Is a folder opened by request written back?** On the command line that is `--export`'s to say, and `--export` with no
   folder is exit 2 today.
   (a) Recommended: `--export` holds for every folder opened in the run, and under `--automation` it may be given with no
   folder on the command line. Without it a save goes to `staged\` in the profile, as now. This changes the command line.
   (b) Only the command line's folder is ever written back.
4. **`project.close` with unsaved changes and no `discard`.** SPEC.md has the IDE show its box for the client to answer through
   the dialog domain, which is not served.
   (a) Recommended: `refused`, with a message that names `discard`, until the dialog domain is served. No box is shown.
   (b) Show the box, and leave the request to its timeout.
5. **`project.open` over an open project.** File > Open closes the open one first, with the same box when it has changes.
   Recommended: a project with no unsaved changes is closed and the new one opened; one with changes is `refused` until the
   client closes it with `discard`. For the project that is already open it is the same: closed, and opened again.
6. **A load or a save that fails.** Recommended: `refused` with the page's own text; the page's box is dismissed by tblaunch
   ("keep it" for a failed load, so the recent list is not changed), and no project is open after a failed load. Only for the
   client's own request: a box that a person's or the page's own action raised stays. A path that does not exist is
   `refused` before anything is closed.

`project.saveAs`, `new`, `import`, `export`, `setSettings`, `setTraceMode` and the explorer stay withheld (groups C and D).

## Facts to measure first (`jobs/project-open-facts.job.json`)

On win32 and win64, from `experiments/project-facts`' script and hook, on small projects, so that each unit ends in about a
minute; the units run beside each other:

1. **An open by `root.loadProject`** with no project, after a close, and from the start page while its dialog is up (whether
   that dialog has to be closed first).
2. **A project with another DEP and large-address setting** than the last compiler's: whether the page's second
   `loadProject` ever runs under tblaunch, and what 73.0's events say then.
3. **A failed load**: a file that is not a project, an empty one, and one held open with no sharing. The box, the lock, and
   what `project.get` says after.
4. **The save's ends**: a read-only file, a file held open, a compiler killed between the edit's save and `SaveProject`, and two
   Save Alls at once. The order of fs `SaveProject`'s reply, `projectIsDirty` and the callback.
5. **A close** while the project compiles, while a program runs, and while a build runs: whether each ends, and what comes
   after `projectClosed`.
6. **After a close**: when the last compiler has let go of the project file, since the next pack replaces it; and how long
   `TreeBegin` takes on a large folder (tblaunch's own), since it would run on the window's thread.

## Measured (BETA 1064, `jobs/project-open-facts.job.json`)

Run on 73.0's sources, on win32 and win64: opens, failed loads and saves in `20261229-154553-35660-6c1c`, where `pack` failed
on its own mistake and `close-64` on what fact 5 found; closes and the packing time in `20261229-155452-29464-8ee5`.

1. **`root.loadProject(path)` opens a project** on a page with none, also with the start page up, whose box is gone at the end.
   **Over an open project it does not close that one**: the same compiler loads both, and the page's tree has two projects. So
   an open is always a close first.
2. **The page does load a project twice, and 73.0 tells a client so.** With `--no-update-recent-files`, opening a project
   whose DEP and large-address settings are not the last compiler's gave `loadProject`, `closeProjectNow`, `projectClosed`,
   `loadProject`, each time and on both arches: `opening`, `closed`, `opening`, `opened` by the hook's rules. Without the
   option it never came. The page names the project it loads next by `AddRecentsList`, which that option stops, and
   `HostState.ChooseVariant` then has no settings to read. **The mend is to tell the host the path from the page's hook**, at each
   `loadProjectNow`, whatever the option; `ide <folder>` always sets the option, so an open of a folder needs it.
3. **A failed load**: `closeProjectNow` some 160 to 500 ms after the load, the box "Failed to load the project (error code ...)"
   with "Remove It" and "Keep It", and `projectClosed`. The UI lock stays on until the box is answered; "Keep It" frees it, and
   the next open works. The codes: `ERROR_BAD_FILE_FORMAT` for a file that is no project and for an empty one,
   `ERROR_FILE_NOT_FOUND` for a missing one **and for one held open by another process**. 73.0 gives `opening` and then `closed`.
4. **A save's ends:**
   - done: fs `SaveProject` code 1, then the transactions and `projectIsDirty`, then the callback some 15 ms later;
   - refused: code 2 and an `alert` with `ERROR_ACCESS_DENIED` (a read-only file) or `ERROR_SHARING_VIOLATION` (one held open).
     No box and no lock stay, the project is still dirty, and the next Save All works;
   - two at once: both run and both end;
   - the compiler killed as it starts: no callback ever. On win32 `SaveProject` had been sent, and its box "The IDE timed out
     while trying to save the project" came 20 s later, over the new compiler, which its OK would restart. On win64 the kill
     came before that, and nothing was shown within 22 s. The edit is not lost: the project is dirty again after the restart.
5. **A close while the page restarts its compiler goes wrong**, in one of three ways: the project closed but the page's progress
   box and the lock left on for good (four runs of four in the second job); `projectClosed` called and the project then loaded
   all the same; or `isClosingProject` left true with nothing closed. The last two came when the new compiler was not yet
   connected. **So a close waits until the restart has loaded the project**, its file tree read and the lock off.
6. **A close while a program runs, or a build,** ends as any other, in 30 to 60 ms. The page's `codeExecuting` stays true after the
   first until the next compiler.
7. **The project file is free** 90 to 140 ms after the close is asked for, looked at every 100 ms.
8. **Packing tblaunch's own folder** (2.5 MB, without its includes) took 74 to 229 ms with the process's start, so `TreeBegin`
   can run on the window's thread.

**What it changes in the build:**
- All three requests wait until the project is loaded and the page's lock is off, within the request's own `timeout`. If a
  close's wait ends by that `timeout`, nothing has been closed.
- A save is ended by the relay's fs reply, or by the end of the compiler it was sent to, which is `compilerDown`. The page's own
  20 s timer is stopped then, so that its box cannot come up later over a sound compiler.
- A refused load is told by the page's box, which the hook reads and answers "Keep It". The message is the box's first line,
  without its question. A file that exists and is held open is said to be so, since the page calls it not found.

## Steps

1. The facts: done ("Measured"). The library's session told that 73.0 serves group A, and asked decision 1's question: done.
2. `project.close` and `project.saveAll`, on a file and on the command line's folder; `project.open` of a file; and the mend of
   fact 2, for every source of an open: done ("Built so far").
3. `project.open` of a folder: `IdeTree`'s end and new beginning, and `--export` as decided.
4. CONTRACT.md, contract 74 and the version; an install at the owner's word. CONTRACT.md's text of 73 is put right with it: it
   says `project.saved` comes for a folder "once the folder has been written back", which is true only with `--export`.

## Built so far

**Step 2** (2026-12-29, on 73.0's contract; its text comes with step 4). The page's half is in `PageHook.ProjectHookSource`
(`tblaunchAct`, `tblaunchGo`, `tblaunchDrop`), the host's in `IdeWebViewBackend` (`ProjectAct`, `ActReport`).
- **A request waits in the page and is started by the host.** The page looks every 100 ms whether it can act, says so, and
  is told to go on only when the request's time has not run out. So nothing is done after a `timeout`.
- **A request whose time has run out is ended**, not dropped: the library refuses every later action as `busy` until the
  backend has finished it. The page says every half second that it still waits, and the request is ended then.
- **An answer follows its events**: a report's opens, closes and state are taken first, then what the requests are answered.
- **Safe Mode's box does not keep a request waiting**, as it does not keep the page's own File > Close. Any other dialog does.
- **An open before the page has shown its start page waits for it**: the page's start-up would put it over the project.
- **Fact 2's fault is mended twice over**: the hook tells the host the next project's path at each `loadProjectNow`
  (`HostState.NextProject`), so the first compiler is the right one; and a load the page makes a second time by itself, with
  `loadProject`'s second argument true, is no close and no open.
- **`saveAll` of a folder that could not be written back** is `refused` with the reason, though the project was saved. A run
  whose folder was changed by something else still ends with 9.
- **The checks**: `projectopen` and `projectsave`, on both arches, passed (`20261229-160542-34376-eb2d`). The rest of
  `jobs/automation.job.json` but its two load units, on the same sources: 50 of 51 (`20261229-161147-68980-4efe`), conformance
  137 tests, 65 passed, 71 skipped, one failed. `ide-tree` 26 of 26 (`20261229-162550-23092-8755`), `relay-hold` 3 of 3
  (`20261229-164612-15996-ef26`). Not run on these sources: `compile-load`, `crash-load` and `landing`.

The one that failed was the suite's "project.close and project.open raise their events", which opens a folder, `refused`
until step 3.

**Step 3** (2026-12-29). `IdeTree.TreeFinish` ends a tree when its project is closed, before the client is told, and
`TreeOpen` begins another; what was not written back adds up over the run.
- **An open of a folder is two acts in the page**: `clear`, which closes the open project or finds none, then the pack, then
  the `open` of the packed file. The page ends its compiler through tblaunch, which waits for it, so the project file is free
  by the time the close is told.
- **Told before anything is closed**: a folder with no `Settings`, and one another run has open.
- **A folder with a conflict kept from earlier in the run** is `refused`, as one from an earlier run is, until its work folder
  is seen to.
- **The packed file goes in no recent list**, as the command line's does not.
- **With `--no-relay`** `project.open` is `refused`: nothing would tell when the project has loaded. Not in the decisions.

**Step 4** (2026-12-29): CONTRACT.md's version 74 and its text, 74.0, CHANGELOG.md, NOTES.md and the help.

**On the 74.0 sources** (BETA 1064) every unit passed: `jobs/automation.job.json` 59 of 59 in two runs
(`20261229-190841-66952-b073`, and the two load units in `20261229-194051-63404-9385`), conformance 137 tests, 66 passed, 71
skipped, none failed; `ide-tree` 26 of 26 (`20261229-193927-14480-f751`); `relay-hold` 3 of 3
(`20261229-194040-12372-1464`); `landing` 30 of 31 (`20261229-192942-10080-aa14`), its `3-run` in
`20261229-200341-39696-0482`: it imported a module of the documentation repository that had moved that day (into
`modules/twinDocs`), and does not now.

Left: the commit and an install, at the owner's word.

## How it is checked

- New units `projectopen`, `projectopen-64`, `projectsave` and `projecttree` in `jobs/automation.job.json`, beside the rest: each
  request's answer after its event; `discard` true and false against the file on disk; every refusal of decisions 4 to 6, with
  nothing changed and the UI unlocked after it; an open over an open project; a compiler killed during each request, which must
  answer it.
- `projecttree`: two folders opened in turn, and one opened again after a change from outside; the folders' files with and
  without `--export`; the locks released at the close, so that another run can take the folder.
- The suite's case of close and open passes, and no case that passed on 73.0 fails.
- `ide-tree` and `landing` whole, since `IdeTree` changes for a person's `ide <folder>` too.

## Open points

- **A project with no file** (from a template or an import) has a null `path`, so the library answers `noProject` to
  `project.close` and `project.saveAll`: a client cannot close one by request. From 0.40.0 the library counts a loaded
  project as open whatever its path (`IsOpen` is `Loaded Or Len(Path) > 0`), so `State` must give `Loaded` false when none is
  open, as it does. For a project with no file it gives false too, since `loaded` follows an `opening`: to be changed with
  that pin, and Save All then needs a file to save to.
- **The next pin**: 0.39.0 (on its origin, 2026-12-29) changes `IaEditorModel`, which is not implemented here, and
  gives `compiler.get`'s add-ins a `root` (protocol 1.4), null when left empty. Contract 74 needs neither and stays on 0.38.0.
- **`g_restartCompilerAfterSaving`**: some changes make the page restart its compiler after a save. `project.saveAll` is answered
  before that restart; a client that goes on to build waits for `compiler`, as after any change.

## Done when

`hello` lists the three requests and none of the others withheld here; the units above pass; CONTRACT.md 2.8 has them;
installed, tagged, and the library's session told.
