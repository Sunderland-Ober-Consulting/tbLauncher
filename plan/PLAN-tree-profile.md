# `ide <folder> --automation`: the tree's work folder under `--profile`, and `ready.project` the folder

A plan, written 2026-12-28. The owner asked for it the same day, on the library session's report (tbIDEAutomation-10,
from a run against 66.0), and **took it and its four decisions as recommended** (2026-12-28). It is a contract change
(**contract 68**): what `ready` and `ide.get` name, and where a run under `--automation` writes. **Step 1 is built**
(`8c4ea11`; "Built so far", below). **Step 2 lands contract 68** as tblaunch 68.0 (CONTRACT.md 2.8, "With
`--automation`" and "The tree's lock"; CHANGELOG.md; NOTES.md, "Contract 68"), **installed** from `2636d58` and tagged
`68.0` (`jobs/install.job.json`, `20261228-221308-10480-c310`).

## What is asked

The library's SPEC.md section 1: "`--profile <dir>` names the folder the IDE keeps every piece of file state in. The
folder may be empty; the IDE makes what it needs inside it and writes nothing else to the user's profile." Section 3.4:
`ready` is `{project: string | null, ...}`, and `ide.get` has `project` too.

The library's session found two gaps in `tblaunch ide <folder> --automation` (a project folder, a tree, contract 58):
1. **The work folder is in the user's profile**: `IdeTree.TreeBegin` packs the tree into
   `%LOCALAPPDATA%\tblaunch\trees\<key>\` (`<key>` the first 16 hex digits of the SHA-1 of the tree's full path in lower
   case), whatever `--profile` says.
2. **`ready.project` names the packed copy**, `...\trees\<key>\<name>.twinproj`, where a client that gave a folder
   expects that folder back. `ide.get`'s `project` is the same.

## What is there now (contract 67, `Sources/Ide/IdeTree.twin`)

- `IdeCmd.Start` calls `TreeBegin` before any window and before `IdeAutomation.AutBegin`. `TreeBegin` makes the work
  folder, takes a **lock** there (`lock`, opened with no sharing and `FILE_FLAG_DELETE_ON_CLOSE`: a second `ide` on the
  same tree is refused), refuses a **left-over** (`LeftOver`: a `conflict\` kept, or `state.json` saying the last save
  was not exported), packs the tree into `<name>.twinproj`, and sets `HostOpts.Project` to that file. From then on
  everything that names the project reads `HostOpts.Project`: the page's command line, the compiler's variant, the
  save's `ev` line, and `IdeWebViewBackend`'s `ready` and `ide.get` (`IdeAutomation.twin`, `IaIdeBackend_State` and
  the ready event).
- Under `--automation` the tree is **written back only with `--export`** (as under `--script` and `--control`; contract
  58's decision 5). Without it, every export goes into `<work>\staged\` only, and the work folder is **never removed**
  (`TreeEnd` removes it only when `writeBack` and every export went into the tree): each run on a tree leaves its folder
  in `%LOCALAPPDATA%`.
- The left-over check is what keeps a killed run's unexported saves from being lost to a fresh import. It works because
  the work folder's place depends on the tree alone, so every run on the tree finds it.

## The design

Under `--automation` only (decision 1). `ide <folder>` without it keeps `%LOCALAPPDATA%\tblaunch\trees\<key>\`, since a
person's runs need to find each other's left-overs.

1. **The work folder is `<profile>\tblaunch\trees\<key>\`**, `<key>` as now. Under `tblaunch\` so that nothing of
   tblaunch's sits beside the WebView2's own folders in the profile (from contract 59 the profile is the WebView2's user
   data folder too, and the WEBPAGE panel's is its `webpanel\`). Everything else in it is as now: the project file,
   `state.json`, `staged\`, `conflict\`.
2. **The lock is a named mutex, not a file** (decision 2): `Local\tblaunch-tree-<key>`, taken in `TreeBegin` in
   **every** mode, beside the file lock a run without `--automation` keeps. Two runs on one tree with two profiles, or
   one with a profile and one without, then still exclude each other, and nothing is written outside the profile for it.
   The system releases a mutex when its process ends, as it closes the lock file now; a mutex abandoned by a killed run
   is taken by the next as free. A run that finds it held is refused as now ("another tblaunch ide has the project
   folder ... open"), exit 2, before any window; with a good `--automation` pipe its client gets `exiting {code: 2, why:
   "commandLine"}`, as every refusal of `TreeBegin` does now.
3. **The left-over check looks in the profile's work folder only.** A client that reuses its profile is protected as a
   person is now. A client with a fresh profile each run is not: a killed run's unexported saves stay in the old profile,
   which is the client's. Without `--export` nothing is written back anyway; with it, a killed run between a save and its
   export is the one case this gives up (decision 3).
4. **The work folder stays when the run ends**, as it does now under `--automation` without `--export`: it is the
   client's folder, and `staged\` is what a client reads to see what would have been written. With `--export` and every
   export written, it is removed, as now.
5. **`ready.project` and `ide.get`'s `project` are the folder given** (decision 4): the tree's full path as `TreeBegin`
   resolved it (no trailing separator), for a tree; the project file as now otherwise. `HostOpts.Project` keeps naming
   the packed file, which the page and the compiler need: a new `IdeTree.TreeShownProject` (or a member of the backend)
   gives what the client is told. The window's title and the page's file dialogs still show the work folder's path, as
   contract 58 says.
6. **Nothing else changes**: the packing, the write-back, the conflict rules, exit 9, and every mode without
   `--automation`.

## Facts it rests on, and what is to be measured

Nothing of the compiler or the page changes, so there is little to measure; what is, is checked as it is built:
- that the page and the compiler take a project file under a deeper path (a lane's profile is
  `C:\lt\J-<run>\aut\<case>\profile\`, so the file is about 100 characters further down): `TreeBegin` and the compile
  read it by full path, and `compile`'s work folders are as deep, so none is expected;
- that a named mutex abandoned by a killed tblaunch is taken by the next run (`WAIT_ABANDONED`, which the code takes as
  owned): checked in the job by ending a run by its pid.

## The check

`jobs/automation.job.json` gets a unit `tree` (`experiments/automation/lifecycle-check.mjs`), with a private
`LOCALAPPDATA` (an environment variable for the run) so that it can see what is written there:
- `ide <copy of projects/problems-facts/src> --automation ... --profile <p>`: `ready.project` and `ide.get`'s `project`
  are the folder; the compile ends with the facts project's counts; after `quit`, `<p>\tblaunch\trees\<key>\` holds the
  project file and `state.json`, and the private `LOCALAPPDATA` holds no `tblaunch\trees`;
- the same with `--export` and a save (the library's save is not served yet; the page's own command is
  `tbProject_SaveAllChanges` on BETA 1064, which no request the backend serves can run today, so this half waits for the
  project model unless the step finds another way, and the unit says which): the tree gets the change, and the work
  folder is removed;
- a second run on the same tree while the first holds it, with another profile: refused, exit 2, `exiting {why:
  "commandLine"}`;
- a run ended by its pid, then another on the same tree: not refused for the lock (the abandoned mutex).
`jobs/ide-tree.job.json` (without `--automation`) is run too: nothing of it may change. Conformance as before.

## Built so far

- **Step 1** (`8c4ea11`): `IdeTree.TreeBegin` takes `Local\tblaunch-tree-<key>` before anything else
  (`WAIT_ABANDONED` taken as owned), in every mode, and under `--automation` makes the work folder in
  `<profile>\tblaunch\trees\<key>`; `TreeEnd` releases it; `IdeTree.TreeShown` gives `ready`'s and `ide.get`'s
  `project` (`IdeAutomation.twin`). Check: `jobs/automation.job.json` with the new unit `tree`, 22 of 22
  (`20261228-215759-72328-f25b`): `ready` and `ide.get` name the folder, the counts are the project's, a second run with
  another profile is refused (exit 2, `exiting {why: "commandLine"}`), the work folder holds the packed project and
  `state.json` in the profile and a private `LOCALAPPDATA` has no `tblaunch\trees`, and a run ended by its pid leaves the
  mutex to the next. Conformance as before. `jobs/ide-tree.job.json` 15 of 15 (`20261228-220349-14384-0d78`), plain
  `ide <folder>` unchanged. The `--export` half of the check waits for the project model, as the plan says.
- **What building it found**: `IdeTree` removed its work folder, `staged\` and `conflict\` with the documentation
  repository's `FileSys.RemovePath`, which enters anything with the directory attribute, a junction included. Contract
  67's text says anything tblaunch removes is removed without following a junction; that was true of `Session` and
  `IdeAddins` only. `IdeTree` now removes those folders with `IdeAddins.RemoveTreeSafely`; `FileSys.RemovePath` is left
  for the single files of a tree it deletes, which are files. `FileSys` itself is the documentation repository's, not
  to be changed here. Version 68's text says so.

## Decisions (the owner, 2026-12-28: each as recommended)

1. **Under `--automation` only.** A person's `ide <folder>` keeps `%LOCALAPPDATA%`, where every run on a tree finds the
   last one's left-overs. Recommended: yes.
2. **The lock as a named mutex, in every mode, beside the file lock.** The other ways: a lock file in the shared
   `%LOCALAPPDATA%` place (writes outside the profile, against SPEC.md section 1), or a lock in the profile only (two
   clients with two profiles could both open, and with `--export` both write, one tree). Recommended: the mutex.
3. **The left-over check in the profile only**, giving up a killed `--export` run's unexported save when the next run
   has another profile. The other way is to look in `%LOCALAPPDATA%` too, read-only, which reads outside the profile but
   writes nothing. Recommended: the profile only, the same rule as everything else under `--automation`.
4. **`ready.project` the folder as given (full path)**, where 58 to 67 give the packed file. A client that used the
   packed file's path (to read the saved project) loses it; it can find it in the profile. Recommended: yes, as the
   library asks.

## Related, and not in this plan

Two more things a run under `--automation` keeps outside `--profile`; each would be a plan of its own:
- **The page's common folder.** The page asks `CreateCommonFolders("packages|themes|locale|addins\win32|addins\win64",
  "%APPDATA%\twinBASIC")`, which tblaunch answers by making those folders in the user's `%APPDATA%`; the compiler reads
  user packages from there (StartCompiler's folder). From contract 67 no add-in loads from it, but the folders are made
  and read. Under `--automation` it could be `<profile>\tblaunch\common\`, which changes which user packages a project
  sees.
- **The add-ins' work folder** (contract 67) is `%TEMP%\tblaunch-addins-<pid>-<n>\`, kept out of the profile on purpose
  (plan/PLAN-addins.md, "Removal": a client may remove its profile with a tool that follows junctions).

## Steps, once taken

1. The mutex in `TreeBegin` (every mode), the work folder under the profile and the left-over check there (under
   `--automation`), `ready`'s and `ide.get`'s `project`; the `tree` unit. One commit.
2. CONTRACT.md 2.8 (the tree under `--automation`; `ready` and `ide.get`), Version 68, CHANGELOG.md, NOTES.md, the
   version. The library's session is told, so that its suite can check `ready.project` for a folder.
