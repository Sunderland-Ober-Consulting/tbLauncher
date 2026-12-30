# Holding a project before it opens (contract 77)

Written 2026-12-30, after 76.0, on the owner's word ("Plan contract 77"), whose order of that day it follows: `projectOpens: "hold"`,
with `project.proceed` and `project.cancel`, left out of contract 74 (plan/PLAN-project-open.md, decision 1). Written against
tbIDEAutomation 0.42.1, already the pin (SPEC.md 3.2, 3.4 and 5.7, DESIGN.md decision 32, `IaProjects` in `IaProject.twin`,
`test/conformance/project.test.mjs`), and the page of BETA 1067, whose functions named here are the same in 1064. **Step 1, the
facts, is done ("Measured"), and the owner took the four decisions as recommended (2026-12-30).**

## What a client gets

`configure {projectOpens: "hold"}`, or `ide.setProjectOpens` later. From then on an open raises `project.opening {path, source}`
and waits:

| request | what happens |
|---|---|
| `project.proceed {}` | the open goes on: `project.opened`, and for the command line's project then `ready` |
| `project.cancel {}` | the open is dropped, and no project is open. For the command line's, `ready {project: null}`; a `project.open` waiting for it is answered an error |
| either, with no open held | `refused`; before `ready` it waits for the open instead |

`hello` then lists `ide.setProjectOpens`, `project.proceed`, `project.cancel` and `projectOpens.hold`, and the suite's three cases of the
hold run: a held `project.open`, the command line's let go, and the command line's cancelled by a request sent before it is held.

## What is there already

- **The library keeps the hold.** `IaProjects.Opening`, which tblaunch calls for every open, answers False when it is held, and
  `IaProjectModel.OpeningDecided` brings the client's answer on a later `Tick`, never within the `Opening` call. `Tick` runs before `ready`
  too, on the pump's timer. When the connection ends, the library lets every held open go on.
- **The page's hook is at the right place**: `PageHook.ProjectHookSource` wraps `root.loadProject`, through which every open of a
  project file goes, the command line's included, and it tells an open from a restart and from the page's own second load.
- **`project.proceed` and `project.cancel` run beside a waiting `project.open`**, by the library's own rule.

## Measured (BETA 1067, `jobs/project-hold-facts.job.json`)

`20261230-155034-67080-9ffc`, 12 of 12 units in 44 s, with the win32 and the win64 tblaunch, the same in both; the compilers were
win32 but where a case changed the target. The hook kept each `root.loadProject` call back in the page and made it later.

1. **The command line's open can be held in the page.** For 4 s nothing happened: no compiler was started, no box, the UI not
   locked, `projectFilePath` empty. Let go, the project loaded as it always does.
2. **Dropped, it leaves an empty IDE**, usable, with no start page. The page's own `startNow()`, which it calls when the command line names
   no project, then gives the splash and after 2.6 s the start page: the same state as a start with no project. A project opened from there loads.
3. **An open over an open project closes that one first.** The page has closed it before `loadProject` is called, from the menu and from
   the start page alike, and the start page's box is gone too. Dropped, no project is open and nothing is shown; the next
   open, and File > New, work.
4. **While an open is held the page calls `projectClosed`** for Restart Compiler, for a change of target, and for a second open. 76.0's hook
   would take that for the held project's close and tell the client `project.closed`. No compiler is started by any of them.
5. **A second open while one is held is a second held call. Let go one after the other, both load**, into one compiler, and the page
   has two projects: contract 74's fact 1 again.
6. **A call to the host and back takes 0.2 to 0.9 ms**, and `loadProject` makes one itself before it loads.

**Read in the code, and then run** (`20261230-160452-168616-e9b1`: no `ready` in 60 s on the installed 76.0): a project on the command line that **fails to load** never brings `ready` in 76.0. `TryReady` waits for a
file tree that does not come, and the page's box ("Remove It", "Keep It") stays up with nobody to answer it. The library asks for
`ready` with a null project there too (`IaProjects.Opening`'s comment).

## How it is to work

1. **The page asks the host at each open**, whatever `projectOpens` is: the hook's report of the opening is answered `go` or `hold` by the
   host call's own return value. So a change by `ide.setProjectOpens` needs nothing sent to the page and cannot come too late. By fact 6 it
   costs an open that is not held about a millisecond. A person's run without `--automation` has no such hook, and does not change.
2. **A held call is kept in the page** with a number; the host gives the answer with it. A load the page makes again by itself (the DEP
   and large-address case) is part of the same open, and is not held.
3. **While an open is held, no project is open**: `project.get` has path null and `loaded` false, and `projectClosed` is not told as a close
   (fact 4). A `project.open` sent meanwhile waits, as it does while anything else loads.
4. **One open is held at a time.** A second one, which only a person or a page script can bring, is kept back in the page and told to
   the client once the first has been decided and has ended. If the first was let go, its project is closed before the second is told
   (fact 5), by the page's own `closeProjectSafely`.
5. **A cancelled project folder** is let go as at a close (`IdeTree.TreeFinish`): its lock and mutex, and its work folder by the usual rules. It was packed
   before the hold, since the page opens the packed file; a change made to the folder during the hold is not in it.
6. **A held `project.open` whose `timeout` runs out** is answered `timeout` by the library and stays held: its answer is still the client's to
   give, and `project.proceed` then opens it. Until then every other action is `busy`, as SPEC.md section 2 has it.
7. **After a cancelled or failed open of the command line's project** the run is one started with no project: `HostOpts.Project` is emptied, on
   which `ready`, `wait.idle`'s `io`, `ide.get` and the first compiler's variant rest.
8. **The client gone** under `onDisconnect: "stay"`: the held open goes on, by the library's rule.

## Decisions

All four taken by the owner as recommended (2026-12-30).

1. **Which opens are held.** SPEC.md says every open, from any source. tblaunch raises `project.opening` only for a project opened from a file or a
   folder: a sample, a template, a `.vbp` and an imported folder come through other calls of the page's, or have no path to name.
   (a) Recommended: **those that raise `project.opening` today**; the others go on unheld and untold, and CONTRACT.md says so.
   (b) `.vbp` files and imported folders too, which have a path. More of the page to measure, and new `project.opening` events for
   every client, hold or not.
2. **What a cancel leaves on the screen.**
   (a) Recommended: **the start page for the command line's project**, as if none had been named, and **an empty IDE for any other**, which is what the
   page itself has at that point (facts 2 and 3).
   (b) An empty IDE always. `ready` then comes sooner than the start page, but in a state that no start of the IDE gives.
3. **Whether a cancel raises an event.** SPEC.md names none.
   (a) Recommended: **none**. `project.cancel`'s own answer tells it, and a `project.open` that waited is `refused`, "the open was cancelled".
   (b) `project.closed {path}`, as a failed load gives now. Every `project.opening` then has an end, for a client that only listens; but it says
   closed of a project that was never open.
4. **A command line's project that fails to load**, the gap found above.
   (a) Recommended: **mended in this contract**: under `--automation` the page's box is answered "Keep It", as for `project.open`, and `ready` comes with project null,
   `project.opening` and `project.closed` before it. It is the path a cancel needs anyway.
   (b) Exit 3 before `ready`, as when its compiler cannot be started. Plainer for a script, but against the library's text.
   (c) Left as it is, for a contract of its own.

An open over an open project has already closed that one when it is held, so a cancel does not bring it back (fact 3). Holding
it earlier would mean taking over each of the page's own ways to open; it is not proposed.

## Steps

1. The facts: done.
2. The hold in the hook and the backend, for a file, from the command line and by `project.open`; `ready` after a cancel, and after a failed load by decision 4.
3. Opens over an open project, the second open, the page's restart and target change during a hold, and project folders.
4. `ide.setProjectOpens` during a run, the time run out, the client gone.
5. The four names out of `IaWithheld_Withheld`; the suite.
6. CONTRACT.md, CHANGELOG.md, NOTES.md, contract 77 and the version, then every job on the 77.0 sources. An install at the owner's word.

## Built so far

Steps 2 to 6 (2026-12-30), installed as 77.0 from `da9fb6d`. On the 77.0 sources, BETA 1067, PicoLanes 0.33.1:
- `automation`: every unit passed, in `20261230-160636-71228-db7d` and, for the two load units, `20261230-162031-200896-a202`; conformance 146
  tests, 75 passed, 71 skipped, none failed, the three of the hold among the passes.
- `ide-tree` 26 of 26 (`20261230-160942-109220-f1b6`), `relay-hold` 3 of 3 (`20261230-162010-110124-91db`), `ide-handle` 3 of 3
  (`20261230-162016-14016-6e05`).
- `landing` 30 of 31 (`20261230-162049-156900-4678`), its `3-run` for 1067's own error: 253 findings, all in VBCCR18 and VBFLXGRD18,
  and none on 1064 (`20261230-162546-164056-a3a5`).
- `release-check` 4 of 4 on the commit (`20261230-184319-65924-59b7`).

**The suite's hold cases need a project file.** They start a second IDE on the project their file's first IDE still has open. With a
folder tblaunch refuses that (contract 68), so `conformance.mjs` gives project.test.mjs a packed one.
**tbIDEAutomation 0.42.3 (`08fc86c`) mends it**, each second IDE having a folder of its own. Its whole suite, run from its checkout
with folders on the 77.0 sources (`jobs/suite-next.job.json`, `20261230-183933-13344-c041`): 146 tests, 75 passed, 71 skipped, none failed,
the three of the hold among the passes. It changes no library code but the version. With the pin there, `conformance.mjs`'s `PACKED` goes;
moving the pin is the owner's word, and its commit and tag were not on its origin yet on 2026-12-30.

**Not checked:** an open from File > Open or by a drop, whose dialog a check cannot drive; a sample, a template, a `.vbp` or an imported folder
opened while another open is held, whose project the page then closes for the held one by `closeProjectSafely`, with its save box when it has
unsaved changes.

## How it is checked

- New units `projecthold`, `projecthold-64`, `holdstart` and `holdstart-64` in `jobs/automation.job.json`, beside the rest and each about a minute at
  most: the table above for each source the checks can reach; no compiler started during a hold; no `project.closed` that nothing was open for; a
  cancelled folder's lock free for another run; the command line's junk file by decision 4, run on 76.0 first to confirm what was read.
- The suite's three cases of the hold pass, and no case that passed on 76.0 fails.
- Every open there is goes through the new question to the host, so `projectopen`, `projecttree`, `projectmodel`, `ide-tree` and `landing` whole.
- `menu` and `dragDrop` cannot be reached by a check, every file dialog being cancelled under `--automation`: the page's own call is made in their place.

## Related, and not in this plan

- `test.holdStage {stage: "loadProject"}` holds a load for a test, not for a client's decision, and is not served.
- The PicoLanes pin: 0.34.0 is out and nothing here needs it. WIP.md has it that this contract's checks would be the time to move it, at the owner's word.
