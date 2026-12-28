# `ide --addins <dir>` (a contract change, for the library's add-in case)

A plan, written 2026-12-28. The owner took `--addins` the same day as a contract change still to build, a plan first,
"with how the compiler is pointed at another add-ins folder measured on BETA 1064" (WIP.md, "Next", 2). The
measurement is `jobs/addins-facts.job.json` ("Measured", below). **The owner took the plan and its three decisions as
recommended (2026-12-28)**, with the rule: **junctions are removed without recursing into them** ("Removal", below).
**Step 1 is done**: the hook of decision 3 (a) works ("Measured: the hook", below). **Step 2 is built** (`426fdd8`;
"Built so far", below). **Step 3 lands contract 67** as tblaunch 67.0 (CONTRACT.md 2.8, "The add-ins"; CHANGELOG.md;
NOTES.md, "Contract 67"), **installed** from `6939574` and tagged `67.0` (`jobs/install.job.json`,
`20261228-214709-92288-fd88`).

## What the library asks

tbIDEAutomation's SPEC.md section 1: `twinBASIC.exe [<project>] --automation <pipe> --profile <dir> [--addins <dir>]...`,
where `--addins <dir>`, repeatable, "names the folders whose `win32\` and `win64\` subfolders hold the add-ins to load,
in place of the install's and the user's folders. With none given, no add-in is loaded." DESIGN.md decision 4 puts it
beside `--profile` as settings isolation, so a lane needs no copy of the install for its add-ins. Its conformance case
`test/conformance/addin.test.mjs` starts the IDE with `--addins <dir>` (the suite's `ConformanceAddin`, built into
`<dir>\win32` and `<dir>\win64`), finds the add-in in `compiler.get`'s `addins` once the compiler is idle, and presses
the shortcut it registered; it also needs the console and input models, so it skips on tblaunch until those are built.

Today, under `--automation`, a compiler loads the install's add-ins (five on BETA 1064) and the user's from
`%APPDATA%\twinBASIC\addins\<arch>`. That is not what section 1 says even with no `--addins`.

## Measured (BETA 1064, `jobs/addins-facts.job.json`)

Runs `20261228-202650-55204-32ed` (units `install` and `junction`) and `20261228-203114-4772-827c` (`no31`), on the
installed tblaunch 66.0, on the broker's private desktops, with a private APPDATA. A look is the add-ins the compiler
lists (root request 32), and the DLLs its process has loaded, with their paths, which the job reads from outside.
The add-ins are copies of the install's own, made in the run's folder. `experiments/addins-facts/` has the scripts.

1. **The page sends StartCompiler (40) and LoadAddins (31) for every compiler, both with `commonFolderRootPath`**, 31
   about 2 ms after 40 is answered, at the first start, at `tbCompiler_Restart` and at a change of target. 31 is sent
   whether or not a project is open; the start page starts no compiler at all.
2. **40 alone loads no add-in.** With the page's 31 sent as request 32 instead (the page reads the global
   `RequestLoadAddins` each time it sends), the compiler listed none and had loaded none, from the install or the
   common folder (`no31`, look 1).
3. **31 loads the DLLs of `<install>\addins\<arch>\` and of `<root>addins\<arch>\`**, `<root>` the request's text:
   - **its trailing backslash is needed**: `...\roots\B` (none) loaded nothing, where `...\roots\B\` had loaded B's;
   - **`addins\<arch>` is always appended**: a root holding `win32\` directly (the `--addins` layout) loaded nothing.
     This answers PLAN-compiler-model.md's open point 1: `addinsRoot` as built in 63 is right;
   - `<arch>` is the compiler's: a win64 compiler loads `addins\win64` (look 10);
   - the reply is code 0 with an empty body in every case, a folder with nothing to load included.
4. **The install's folder is found from the compiler's own path, as given, not resolved.** In a "linked install" (a
   folder named `twinBASIC_IDE_BETA_1064` holding a copy of `twinBASIC.exe`, a junction to each of the install's folders
   but `addins\` and `projects\`, and an empty `addins\` of its own), the compilers started from the junctioned `bin\`
   loaded none of the install's five, compiled the project, restarted and changed target as usual (`junction`).
5. **Each 31 adds to what is loaded.** A then B loaded both. **The same root twice lists its add-ins twice**, while the
   DLL is loaded once (look 4): a root is never sent twice to one compiler.
6. **A root whose `addins` is a junction loads through it**, the DLL's path being the junction's
   (`...\roots\E\addins\win32\tbGlobalSearchAddIn1.dll`, `E\addins` a junction to a folder with `win32\`; look 7). So a
   client's folder in the `--addins` layout is loaded in place, without a copy, from a root whose `addins` is a junction
   to it.
7. **A new compiler gets only the page's 40 and 31**: after `tbCompiler_Restart`, and after a change to win64, the
   roots sent besides were not loaded (looks 8, 9). Whatever tblaunch adds is sent again for each compiler.
8. **A 31 sent late works:** sent after the project had settled, it loaded and listed its add-ins (`no31`, look 2).
   Whether an add-in loaded then is as usable as one loaded at the page's own moment (the shortcuts it registers, its
   panels) was not measured here: none of the install's add-ins says so on its own. Step 1 answered it for the hook's
   own moment (fact 10).

## Measured: the hook (step 1)

Run `20261228-205311-12040-a068` (unit `hook`, a tblaunch built from the tree by the job): the linked install; the
private APPDATA holding the Diff Compare add-in; two `--addins` folders, the library's `ConformanceAddin` (built by
that tblaunch for both arches) and the install's Global Search add-in, each reached from a root `roots\<i>\` whose
`addins` is a junction to it; and the hook as a document script after tblaunch's own (`TBLAUNCH_TEST_PAGE_SCRIPT`).
The IDE started on the start page, and the project was opened by File > Open Project.

9. **For every compiler, the first, after `tbCompiler_Restart` and after the change to win64, the wire is 40, then 31
   with root 1 a millisecond later, then 31 with root 2 once root 1's was answered (20 to 50 ms), then the page's 32**.
   The page's own folder was never sent in a 31, and the APPDATA's add-in never loaded. Each compiler listed the two
   add-ins and had loaded exactly the two DLLs of its arch, through the junctions.
10. **The add-in acts.** `ConformanceAddin` printed `[ConformanceAddin] registered` for each of the three compilers, and
    after the restart Shift+F1 printed `[ConformanceAddin] fired {shift}f1`. This answers open point 1.
11. **The wrap must be made before the page's 31 is looked up.** In `this.webSocket.request1(RequestLoadAddins, ...)`
    the method is found before the argument's getter runs, so a wrap made in `RequestLoadAddins`' getter came one call
    late: in the run before (`20261228-205110-38276-e611`) the first compiler got the page's own 31 and loaded the
    APPDATA's add-in, and only later compilers got the roots. `RequestStartCompiler` as an accessor too, whose getter
    wraps (40 goes on the same socket just before 31), put every compiler right.
12. Measuring it found two things of the page that a hook built into tblaunch does not meet, but a test may:
    `Page.addScriptToEvaluateOnNewDocument` over the runner's `tb.cdp` was taken (an identifier came back) and never
    ran until `Page.enable` had been sent, as the documentation repository's `tb-defaults.mjs` does; and a start page
    reloaded that way was not a started IDE (its File menu would not open). An IDE started with no project shows its
    New / Open Project dialog, and the File menu opens only once the page has built its menus: the hook defines
    `RequestLoadAddins` at the document's creation, so a test cannot take that name for "the page is up".

## The design

Under `--automation` only (open decision 1).

**No add-in without `--addins`.** The page's own 31 is not sent (fact 2): tblaunch's page hook turns it into request
32, which the compiler answers with its list and the page ignores. Then nothing loads, from the install or the user's
folder, as SPEC.md section 1 says (decision 2: this changes what 59 to 66 do).

**With `--addins <d1> ... <dn>`**, at the IDE's start, in a work folder of its own, `%TEMP%\tblaunch-addins-<pid>-<n>\`:
- `install\twinBASIC_IDE_BETA_<n>\`: the linked install of fact 4 (the install's folder name kept, a junction to each
  folder but `addins` and `projects`, an empty `addins\win32` and `addins\win64`; no `twinBASIC.exe`, which the
  measurement's copy held only for `--ide` and no compiler reads).
  **The compilers start from its `bin\`**; the page server and everything else read the real install as now.
- `roots\<i>\`, for each `--addins` folder in the order given, holding one junction, `addins`, to the folder (fact 6).

The hook sends, for each compiler, a 31 for each `roots\<i>\` with its trailing backslash (fact 3), once each (fact 5),
in place of the page's own 31, at the moment the page sends it. It does this through the page's own socket
(`root.webSocket.request1`), so the page's request ids stay its own. The page's 31 callback is run once the last of them
is answered. How the hook catches that moment was decision 3:
- **(a), taken and measured (facts 9 to 11)**: accessors for `RequestStartCompiler` and `RequestLoadAddins` on
  `window`, defined before `main.js` runs (the page's `var`s keep them, and their `=` are the setters). The first
  getter read with the page's socket there wraps the socket class's `request1`, on its prototype, so every compiler's
  socket has it. The wrapped `request1` turns a 31 into one 31 for each root, each sent once the last is answered,
  and runs the page's callback after the last; with no root it sends the page's request as 32. `RequestLoadAddins`'
  getter answers 32 while nothing could be wrapped, so a hook that failed loads nothing rather than the user's
  folder.
- **(b)** after the fact: `RequestLoadAddins` set to 32 once `main.js` has run, and the roots' 31s sent by the hook when
  it sees a new compiler pid, as it asks the add-ins list now. That is simpler, but later than the page's moment
  (fact 8 leaves that unmeasured).

**What a client reads.** `compiler.get`'s `addins` are the names the compiler lists, as now; `file` stays empty, since
request 32 gives names alone. tblaunch could read the compiler's loaded DLLs under each root, and give the client's own
path back (fact 6 makes the junction's path the one loaded), but names and files do not pair up (open point 2).
`addinsRoot` is a single string in SPEC.md, and `--addins` gives several folders: the first folder's `<arch>`, or `""`
when none (open point 3, a question for the library).

**The command line.** `--addins <dir>`, repeatable, only with `--automation`. Each must be an existing folder, taken as
its full path; a folder given twice is a mistake (fact 5). A mistake is exit 2, as `exiting {why: "commandLine"}` when
the pipe is good (contract 60's rule). Neither `win32\` nor `win64\` needs to be there: a missing one loads nothing.

## Removal: never through a junction

**The rule (the owner, 2026-12-28): a junction is removed without recursing into it.** Every walk that removes a
folder checks each entry for `FILE_ATTRIBUTE_REPARSE_POINT` before it looks inside: a reparse point is removed as the
link it is (`RemoveDirectoryW` on the link) and never entered, whatever it points at.

`Session.RemoveTree` recurses into every entry with the directory attribute and does not check
`FILE_ATTRIBUTE_REPARSE_POINT`. Run on a folder holding the linked install, it would delete the real install's files,
and the client's add-ins through `roots\<i>\addins`. So:
- the linked install and the roots get a removal of their own: each junction is removed with `RemoveDirectoryW` on the
  link itself, before its parent, and the walk never enters an entry with `FILE_ATTRIBUTE_REPARSE_POINT`;
- `RemoveTree` itself learns the same rule, so that no future caller can follow a junction;
- the folders are removed when the IDE ends, after its compilers (`HostState.EndAll`). A tblaunch that was killed leaves
  them in `%TEMP%`: the next `ide --automation` removes a `tblaunch-<pid>-*` whose pid is not running, by the same walk
  (open point 4: whether a disk cleaner that follows junctions is a risk worth more than that);
- nothing goes into `--profile`'s folder, which the client removes with tools of its own.

`experiments/addins-facts/facts.mjs` follows the same rule (its header, "Junctions"), and its runs left no reparse
point, with the install's `addins` intact (10 DLLs).

## Steps

1. **Done** ("Measured: the hook"). **Measure the hook** (`addins-facts`, a unit `hook`): the accessor of decision 3 (a) put in by a document script
   the job gives to tblaunch's `--script` runner, or built into a test build if a script cannot run before `main.js`.
   It checks the wire for 40 and then the roots' 31s and no other 31, for each compiler across a restart and a change of
   target. It also checks that an add-in loaded that way acts: `ConformanceAddin`, built by tblaunch from the library's
   `addin/ConformanceAddin`, prints `[ConformanceAddin] registered` to the Debug Console. If (a) cannot work, (b) is
   measured the same way.
2. **Build it**: `HostOpts` (`--addins`), the linked install and the roots in the work folder (a new
   `Sources/Ide/IdeAddins.twin`), `HostState` starting compilers from its `bin\`, the safe removal and `RemoveTree`'s
   rule, the hook in `PageHook.AutomationHookSource`, and `compiler.get`'s `addins`/`addinsRoot`. Checked by a new unit
   `addins` in `jobs/automation.job.json` (`lifecycle-check.mjs`): with no `--addins`, `compiler.get` lists none and the
   compiler has loaded none; with two folders, exactly their add-ins, win32 and then win64, and again after
   `compiler.restart`; a missing folder, a file and a folder given twice are command-line errors; and no reparse point
   is left in `%TEMP%` once the IDE has ended. The lifecycle check's "addinsRoot is the common folder's addins\win32"
   changes with decision 2. Conformance as before (the add-in case skips until the console and input models are built).
3. **The contract**: CONTRACT.md 2.8 (`--addins`, and no add-in without it), the version (67), CHANGELOG.md, NOTES.md.

## Built so far

- **Step 2** (`426fdd8`): `Sources/Ide/IdeAddins.twin` (the work folder
  `%TEMP%\tblaunch-addins-<pid>-<n>\`, its linked install and roots, the junctions made with
  `FSCTL_SET_REPARSE_POINT`, `RemoveTreeSafely`, and `Sweep` of a folder whose pid no longer runs);
  `HostOpts` (`--addins`, and its refusals); `HostForm` (`IdeAddins.Prepare` before the page server,
  `IdeAddins.Remove` after `HostState.EndAll`, the hook under `--automation`); `HostState.StartCompiler` (the stub from
  `IdeAddins.CompilerBinDir`); `PageHook.AddinsHookSource`; `IdeWebViewBackend`'s `AddinsRoot` (`IdeAddins.FirstRoot`);
  `Session.RemoveTree` (the junction rule); the usage text. Check: `jobs/automation.job.json` with the new unit
  `addins` and four more refusals, 21 of 21 (`20261228-212143-11312-7033`); conformance 128 tests, 42 passed, 86
  skipped, none failed, as on 66.0 (its add-in case skips: the job builds no add-in for it).
- **What building it found.** The automation hook asks the compiler for its add-ins once the services read
  operational, and on the first compiler that request went out before the hook's 31s were answered: every report was
  empty while the wire had the right 31s (the first two runs of `addins`). So the add-ins hook reports the compiler's
  add-ins itself once its last 31 (or the 32) is answered; the compiler answers in order, so that report comes after
  the early one and is the one the backend keeps. The check reads each compiler's last report, and the wire (`--wire`)
  for each compiler's 31s: none without `--addins`, root 1 and then root 2 with two.

## Decisions (the owner, 2026-12-28: each as recommended)

1. **`--addins` only with `--automation`.** SPEC.md defines it for automation mode only; the plain `ide` keeps the
   install's and the user's add-ins as the shipped IDE does. Recommended: yes.
2. **No add-in at all under `--automation` without `--addins`**, as SPEC.md section 1 says, where 59 to 66 load the
   install's and the user's. A client that wants the install's names the install's `addins` folder. Recommended: yes,
   in the same contract.
3. **How the hook catches the page's 31**: (a) the accessor, at the page's own moment, or (b) after the fact.
   Recommended: (a), if step 1 shows it works, else (b).

## Open points

1. Answered (fact 10): an add-in loaded by the hook's 31s registers and its shortcut fires.
2. `addins[].file`: left empty, or read from the compiler's loaded DLLs and paired with the names somehow.
3. `addinsRoot` with several `--addins` folders: put to the library's session.
4. Stale work folders after a killed tblaunch: the sweep at the next start, or more.
