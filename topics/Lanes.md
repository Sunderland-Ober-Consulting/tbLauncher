# Running jobs under Lanes

Every test, probe, check and install runs as a job file under **Lanes**: **Warden**, a server on the owner's machine that
shares the processors among every project's builds and tests, and **Drover**, the runner that runs a job file under it. Lanes
is public, as **PicoLanes** (https://github.com/Sunderland-Ober-Consulting/PicoLanes), and this repository has it as a
submodule. Its specification is in its own repository (`spec/running.md`: the commands, exit codes, logs and
`result.json`; `spec/job-file.md`; `spec/shared-services.md`).

## What a checkout needs to run its jobs

- **It knows where the documentation repository is:** `docs.path` in its root (or `TB_DOCS`) names the checkout, or the
  checkout sits in the documentation repository's `.claude/` and needs nothing ([Docs-Repo.md](Docs-Repo.md)). Set it
  in the file rather than the environment: a Warden started before the variable was set does not pass it on.
- **`modules/PicoLanes` is Lanes at its pin**, a git submodule (`.gitmodules`): a fresh checkout runs
  `git submodule update --init` once. Every job starts its services from `modules/PicoLanes/services/`, and Drover runs
  from `modules/PicoLanes/python` (`python -m drover`, with that folder as the current one or on `PYTHONPATH`).
- **A tblaunch to build with** in `out/launcher/` ([Building.md](Building.md)).
- **`handshake`** (in `landing`) uses a stand-in for the compiler's stub, `phase2/fakestub`. `landing`'s `fakestub` unit
  builds it into the job's folder with the tblaunch it just built (`phase2/build-fakestub.mjs --tblaunch --out`), and
  hands it to `handshake` as `LR_FAKESTUB`. `beta-recheck`'s `b2-fakestub` builds it into `out/fakestub/` with the
  installed tblaunch. Since 2026-12-26 neither runs `tbbuild`.

## Rules

- Jobs run as `python -m drover run <job file>` with Lanes' `python/` folder on `PYTHONPATH`, from the checkout's root
  and with the job file's full path: `PYTHONPATH=modules/PicoLanes/python python -m drover run D:/.../jobs/<name>.job.json`.
  A shell left inside `modules/PicoLanes` holds the folder open, and a relative job path resolves against where Drover
  runs. No `--alone` and no `--width`. Logs go to
  `out/drover/<job>/`. A job's working folder (`{jobdir}`) is gone when it ends: read its results from the logs.
- `python -m drover check <job file>` checks one and starts nothing; `tools/check-jobs.mjs` checks every job file, giving a
  parameter with no default a stand-in.
- **Never stop the running Warden**, and start no job while the Lanes session holds jobs for a restart. A Warden swapped in
  by `--replace` keeps every running job.
- Warden and Drover are changed only by their own session: report faults to the owner.
- **A job that needs load holds Warden's `system-load` itself**, on the processes that need it or in the header's `needs`,
  in short stretches: while any job holds it, timing-sensitive work outside Warden fails more often.
- **A unit that holds `system-load` can wait long**, since one job on the machine has it at a time (half an hour on
  2026-12-29, for `automation`'s `compile-load` and `crash-load`), and the job holds this checkout meanwhile. `python -m drover
  status` says who has it. Run the rest with `--exclude compile-load --exclude crash-load` and those two on their own; both
  runs are needed before the job counts as passed.
- **A job that waits 30 minutes for the checkout or a shared service gives up** (exit 4), unless its file says `"limits":
  { "wait": null }`. Waiting for lanes does not count.
- A run whose result is a time is a job of priority `timing`.
- **The same name is the same work** (PicoLanes' rule of 2027-01-01, its `spec/job-file.md` section 1a, in no release yet): Warden tells how long a unit takes by what the same project, job, parameter values and unit took before. So no unit named `one` or `tmp` that runs unlike
  commands, a command that varies goes in a parameter, and no date, counter, commit or folder of one run's goes in a name or a parameter.
- **`--repeat N` is how a fault seen now and then is caught** (the library's race of contract 76: 2 of 26 runs). The tries run beside
  each other and share `{jobdir}`, so a script that is repeated needs a work folder of its own for each
  (`lifecycle-check.mjs`'s `evaluate` adds its pid).
- Only one job at a time holds a checkout, so work meant to run beside another job's goes into the same job file. So does a second BETA: give a facts job a unit for
  each BETA (as `evaluate-facts` does), since two runs with `--param beta=` go one after the other (`debugger-facts` was run so, and took twice the time).
- **To see one part of `automation` quickly**, `--only 'debugger*' --only 'breakpoints*'` and the like: a build and a few units take half a minute to two; the whole job takes 7 to 13 minutes, and more when another job
  holds `system-load`.
- **A unit that ran out of time while the machine slept proves nothing.** A log whose clock jumps, or a run far longer than the last, is the sign; Windows' system log says when (Kernel-Power 506 to sleep, 507 to wake). Run those units
  again. Before a long run that nobody watches, ask the owner whether the machine may sleep.
- **To tell a change of tblaunch's from one of the machine's**, run the installed tblaunch beside the build in one job: `jobs/console-control.job.json` does it for `console`. It showed that a check that had begun to fail failed on 79.0 as well
  (NOTES.md, "Contract 80"). **A few repeats can mislead**: `jobs/debugger-control.job.json` gave 2 of 6 failures for a build and none of 6 for the installed one, and 2 of 20 for each when run longer (2027-01-01). Defender's real-time protection comes and goes on this machine, and what opens and closes many files is slow while it is on.
- **A check of `lifecycle-check.mjs` that waits for what a person's typing brings waits for its last state, not its first**: the list or the signature help after the first word is there before the rest is typed (contract 85's `editordrawn`, which
  passed on win64 and failed on win32). An element that the page draws anew is pressed by its selector, not by a handle read before.
- **A new protocol number fails `automation`'s `lifecycle`**, which has it written in its check of `hello`: change it with the pin.
- **Every job before a release, one after another** (the checkout is held by one at a time): `relay-hold`, `ide-handle`, `automation` without its load units, `automation --param beta=1064` with `--only` for the units of what changed, `ide-tree` without `edit-load`, `landing`,
  then the load units alone. 19 minutes on 2027-01-01. Then the commit, and `release-check` on it.
- **A test that copies or pastes runs on a window station of its own** (`experiments/outside-facts/station.py`): the clipboard belongs to the window station, and a private desktop shares the user's. Windows gives every station without a name in a logon session the same one, so such units go one after another, which `station.py` sees to by a mutex, across jobs too, and one that finds something on the
  clipboard which is not a test's own stops. The IDE, its compilers and the WebView2 run there as on a desktop.
- **`addins` cannot be repeated** with `--repeat`: its folders have fixed names. `pickers`, `evaluate` and `runs` can, and the `build-*` units have a folder for each try too, though none has been repeated.
- **A shared service is declared with `"cwd": "/"`** and `"{root}/../modules/PicoLanes/services/<name>/hold.py"`, both together, in every job file and in
  `tools/run-expect-job.mjs`, which writes one (2026-12-30; before, `"cwd": ".."` and the relative path). With `".."` the service works in the checkout whose
  job started it and can run on for hours for other projects' jobs, and Windows then deletes no such checkout: it matters for one that is removed later, as a
  worktree is. The versions are the same, so both forms share one service. `landing` has started `llvm-cache` so under Warden (`20261230-223318-174604-7536`).

## The pin

The Lanes release the job files are written for is a pin, `spec-0.34.3` now (commit `56ea88d`, the owner, 2026-12-31;
before, `spec-0.34.2`, `6e82cf0`). It changes no service, and every job file passes `tools/check-jobs.mjs` on it. 0.34.3 is Drover's alone, for Linux, WSL and an affinity mask. **From 0.34.2 a Drover's standard input
is its own**: a script that starts several, or one beside other programs, gives each an empty one (`stdio: ["ignore", ...]`). 0.34.1 makes an idle Drover use
no processor time, and 0.34.0 lets a job's tree name a lock file. 0.33.1 turns Windows' error dialogs off in every run, so a program Windows cannot start fails
at once and one that crashes ends, with no box on the desktop; no job file changes. **From 0.33.0 a unit that names no wall limit, in a job whose `limits` name no `wall`, is
ended after 2 hours under Warden**, as an `error` that says so; `"limits": { "wall": null }` is no limit, and needs
`"version": "0.33"`. No unit here has needed it: the longest on record but one took 28 minutes, and that one,
`beta-recheck`'s `b2-build-mode` (1 h 59 min on one lane), is in parts now. It changes no service. 0.32.0 adds no field of the job file and changes no service: `drover status` says when a
unit runs far past its longest run on record and may hang. 0.31.0 added `drover run --progress SECONDS` and
`DROVER_PROGRESS`; 0.30.0 added job-file text 0.30 and its `{python}` placeholder, which no job file here
uses;
**Out and not taken**, no job file changing for any by its session's word: **0.35.0** (`76d0efa`), for `--alone` and Linux, and some warnings; **0.36.0** (`719715d`), which refuses a job file that gives a key twice in one object (exit 2), where it was
warned of: none of the committed ones does, and `tools/run-expect-job.mjs`, which writes one, is to be looked at when the pin moves; **0.37.0** (`spec-0.37.0`, on GitHub, 2027-01-01), in which a unit too wide to start beside its job's own builds no longer
holds them back, and `DROVER_ALONE_RULES` is gone. **0.39.0** (`spec-0.39.0`, by its session's word of 2027-01-01, not on GitHub yet) warns at a run's end, and in result.json's `warnings`, of a unit that uses 1.5 times its lanes or more; no result changes. By Warden's history of seven days that is `automation`'s `holdstart` and `holdstart-64` (4.5 and 4.8 times, mostly `msedgewebview2.exe`) and `beta-recheck`'s `b2-build-mode` (2.2 times): their `width` is to be looked at when the pin moves. **0.40.0** (`spec-0.40.0`, not on GitHub yet either) records each plain process's unit's peak memory in result.json (`peak_process`, `peak_tree`), and nothing goes by it. **0.41.0** (`spec-0.41.0`, not on GitHub yet either) lets a process that speaks Droverish ask for TCP ports while it runs, under a Warden of 0.41.0 too; it was tagged without a complete release check, by its session's word. **0.43.0** (`spec-0.43.0`, on GitHub, by its session's word of 2027-01-01) gives a process of a `"version": "0.43"` job file a private desktop of its own by `"desktop": true` (`DROVER_DESKTOP`, `{desktop}`, and a number for its folders, `DROVER_SLOT`, `{slot}`); what 0.42.0 brings was not told here.
The machine's Warden can be newer than the pin: it ran 0.43.0 in the evening of 2027-01-01 with this checkout's Drover at 0.34.3.
**The broker behind the service `tbbroker` is PicoLanes' own program since then** (Python, the same protocol 1, desktops and ports), where it was `tbbroker.exe`; the job files stay as they are. Checked on that evening: the documentation repository's client, by which the IDE is started (`automation`'s `lifecycle`, `window` and
`elements-64`, `20270101-203041-33628-2f75`), and tblaunch's own, which `run --exe` leases with (**`jobs/broker-client.job.json`**, four programs at once on four desktops, both arches, `20270101-203203-37524-297d`). Nothing here looks at the name of the program that serves the pipe. The same job is for the next change of the broker.
Drover and Warden need Python 3.12 or later from 0.29.3;
moving it is the owner's word. A tag the Lanes session has made and the owner has not pushed yet can be fetched from
its checkout instead (`git fetch --no-tags <its folder> refs/tags/<tag>:refs/tags/<tag>`); a fresh checkout's
`git submodule update` finds the commit only once it is on GitHub. The submodule `modules/PicoLanes` is at the pin's tag. To move it: in the submodule,
`git fetch --tags origin` and `git checkout <tag>`, check the tag's commit against the one the Lanes session names, then
commit the gitlink in this repository. Its services are
at `broker-hold-4` (the broker that hands out private desktops) and `lease-v6-t2-2` (twinBASIC's LLVM cache server, two
threads and two lanes: the hold's argument "2", its version and `"lanes": 2` go together). A job at another version of a
service shares no server with ours: each waits for the other's jobs to end. After a move: set the services' versions the
release names, check every job file, and run the landing job.

## What a job file can use

`drover run --repeat N`, `--list`, `--only`, `--exclude` (which wins over a unit brought inside a Droverish process), `--set`
(a subset named in the file's `sets`, each `{ "only": [...] }` or `{ "exclude": [...] }`). `--only` brings in the units its
units follow. In a job file of `"version": "0.25"` or later, `{root}` and `{jobdir}` are replaced inside a parameter's
value. From 0.27.0 a process's `"artefacts"` are copied from a failed try into the log folder, and every process gets
`DROVER_LOGS`; from 0.27.1 a namespace whose only units say `"after": "all"` runs them.

Drover's exit codes: 3 a Warden slow to answer, 4 a wait limit on a Warden that is stopping, 5 a job ended by `python -m
drover stop J-<n>` (graceful first; at once on a second stop or with `--now`). A job takes its shared services all or none.
