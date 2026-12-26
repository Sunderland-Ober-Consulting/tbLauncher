# tbLauncher: working notes

tbLauncher is `tblaunch`, a launcher for twinBASIC written in twinBASIC. It compiles, builds and runs a project with no IDE
(`compile`, `build`, `run`), keeps a compiler open for edits (`serve`), and hosts the IDE's page itself (`ide`), with a relay
that decodes the traffic between the page and the compiler, a script runner and a control channel. This repository holds its
sources, its contract, and the notes on the protocol between the twinBASIC IDE and its compiler that it is built on.

## Which file to open

This file is the contract: what every session follows before it touches anything. The notes that only one kind of work
needs are in `topics/`, and **none of them is loaded automatically**: open the one for the work at hand. `CLAUDE.md` is
not committed: it holds the one line `@WIP.md`, so that Claude Code reads this file.

| About to | Read first |
|---|---|
| use tblaunch, or change its command line, its JSON, an exit code or a phase | [src/launcher/CONTRACT.md](src/launcher/CONTRACT.md) --- the contract, its `## Versions` newest first |
| build or install tblaunch, change its version, or make a release | [topics/Building.md](topics/Building.md) |
| run a job, or change a job file | [topics/Lanes.md](topics/Lanes.md) |
| work on the protocol between the IDE and the compiler | [topics/Protocol.md](topics/Protocol.md) |
| change what tblaunch shares with the twinBASIC documentation repository | [topics/Docs-Repo.md](topics/Docs-Repo.md) |
| a new twinBASIC BETA has been installed | [topics/Betas.md](topics/Betas.md) |
| change how tblaunch ends a stuck stage, or how it reads Safe Mode | [topics/Liveness.md](topics/Liveness.md) |
| find why a step was taken | [src/launcher/NOTES.md](src/launcher/NOTES.md) --- the evidence and design of each step, newest at the end; find a section by its heading |

The rule that decides where a new note belongs: **this file holds what every session must follow.** A rule only one kind
of work needs goes in the topic that work opens first. The reason for a rule, and a measurement that still decides
something, go in a topic or in NOTES.md. History goes nowhere: git keeps it. What a version changed goes in
[src/launcher/CHANGELOG.md](src/launcher/CHANGELOG.md).

## Status

- **tblaunch 58.0, contract 58**, installed in `out/launcher/` from `74a4529` (2026-12-26). Checked against twinBASIC
  BETAs up to 1064; 1010 is the oldest it accepts. Contract 58 is `ide <folder>`
  ([plan/PLAN-ide-tree.md](plan/PLAN-ide-tree.md)).
- **This repository was made from a private one** whose history it keeps as one commit per tblaunch version (from 1.0),
  with a commit before 1.0 and one after 57.1. Each version's commit carries the test scripts its job files run, as they
  were at that version, so every job file here has its scripts. The private repository keeps the protocol probe, its
  captures and the runs' results, and is to be archived.
- **The jobs run in any checkout that knows where the documentation repository is** (`docs.path`, or a checkout in its
  `.claude/`), with Lanes (PicoLanes) as the submodule `modules/PicoLanes` ([topics/Lanes.md](topics/Lanes.md)). With the documentation
  repository found through `tools/docs-root.mjs`: in its `.claude/`, `landing` passed 28 of 28; outside it, `serve` passed
  44 of 44 and `landing` 27 of 28, `handshake` wanting its stand-in, which that checkout had not built.
- **tblaunch does not build from this repository alone yet:** `src/launcher/tBLaunch.json` takes the sources of `impexp`
  and `broker` from the twinBASIC documentation repository, found as every script here finds it
  ([topics/Docs-Repo.md](topics/Docs-Repo.md), "Where it is").

## Where things live

| path | holds |
|---|---|
| `src/launcher/` | tblaunch: `Sources/`, `Settings`, `tBLaunch.json`, the embedded `Packages/`, `Resources/`, and `CONTRACT.md`, `CHANGELOG.md`, `NOTES.md`, `LICENCE.md` |
| `src/shared/` | sources tblaunch shares with other twinBASIC projects (`Win32.twin`, `DllVersion.twin`) |
| `build.mjs` | builds tblaunch with tblaunch itself ([topics/Building.md](topics/Building.md)) |
| `bootstrap/` | the tblaunch pair a fresh checkout builds its first install with, and its `MANIFEST.md` |
| `jobs/` | the job files every check, probe and install runs from ([topics/Lanes.md](topics/Lanes.md)) |
| `modules/PicoLanes` | Lanes (Drover, Warden and the shared services) at its pin, a submodule ([topics/Lanes.md](topics/Lanes.md)) |
| `experiments/`, `phase2/`, `phase3/`, `probe/`, `lanes-scratch/`, `linux/`, `spike/` | the scripts the job files run, and their fixtures, at the paths the private repository gave them |
| `tools/` | the Node tools of the build, the install and the release: `install-check.mjs`, `tb-control.mjs` (a client of the control channel), `check-jobs.mjs`, and their tests |
| `tests/` | `codec` (tblaunch's JSON codec, run through twinBASIC), `rules`, `serve` (the checks of `tblaunch serve`) |
| `projects/` | small twinBASIC projects the checks build |
| `PROTOCOL-client.md`, `PROTOCOL-verified.md`, `REPORT.md` | the protocol as the IDE's code sends it, as captures confirmed it, and the transport ([topics/Protocol.md](topics/Protocol.md)) |
| `PLAN-launcher.md`, `plan/` | the plan's phases, the plans of each part, and the fact files the plans rest on |
| `topics/` | the notes for one kind of work each |

## Rules every session follows

**This repository is public.**
- No path under a user's home folder: write `%USERPROFILE%` or `$HOME`. No user name, no email address but the commit's.
- **Never print, write or commit a twinBASIC licence key.** A capture of the IDE's traffic holds one, so no capture is
  committed here; tblaunch's own `--wire` capture masks it, and still stays out.
- No twinBASIC binary (the IDE's, the compiler's, their DLLs) and nothing decompiled from one. The twinBASIC packages
  embedded in `src/launcher/Packages/` are those tblaunch's published releases carry. The one program committed is
  tblaunch's own bootstrap pair (`bootstrap/`, [topics/Building.md](topics/Building.md)).

**The machine and time**
- **"This machine won't ever be quiet. We have to make our code work on a busy machine."** (the owner). No check is judged
  by a run on a quiet machine, and a wait that means "nothing happened for N ms" is replaced by the event that proves the
  state; a wall limit only catches a hang.
- **Limits are seconds.** A compiler not done in seconds is wedged. Never a longer limit to make a check pass.
- **Never busy-wait:** in code, wait on events or on a timer of at least 100 ms; in tool calls, no `sleep` and no status loops.
- **Every test runs from a job file** under Lanes ([topics/Lanes.md](topics/Lanes.md)), never as a bare command; a test
  with no job file gets one, committed, before it runs.

**Starting twinBASIC**
- Only through the job files and the tools here: a private desktop and a job. **Never run `tblaunch ide` from a shell**
  except on a private desktop and with `--no-save` or `--settings <app>`: it opens a window and writes the user's IDE state.
- End a process by its pid, never by image name.
- **A raw client of the compiler waits for the upgrade's `101` before its first frame**: the compiler drops a frame that
  comes in one read with the upgrade request now and then.
- `tbbuild` and `tbrun` (the documentation repository's harness) run only with the owner's yes.

**Contracts and versions**
- A change to the command line, the JSON, an exit code or a phase is put to the owner first, and gets its contract number
  when it lands ([topics/Building.md](topics/Building.md) has the version rules).
- `CONTRACT.md` and `CHANGELOG.md` are edited only by the tblaunch session; others propose changes by message.
- An install, a release and a change of a baseline are the owner's word each time.

**Commits and files**
- Commit at the owner's word: a one-line message, no `Co-Authored-By` or other trailer, one step each, explicit paths only.
- Write files with the file tools, never a heredoc or `sed -i`.
- **Citations name a heading, a member or a name, as of a commit or beta, never a line number**; only captures, logs and
  dumps are cited by line.
- Push and publish only at the owner's word.

## Next

1. **`handshake` to have its stand-in built within `landing`**, not by `beta-recheck` (its build runs `tbbuild`, so it
   needs the owner's yes, or another way to build it).
2. **Make tblaunch build from this repository alone:** `impexp` and `broker` from the documentation repository
   ([topics/Docs-Repo.md](topics/Docs-Repo.md)), and `Resources/RUNNER`'s shared screenshot modules.
3. **The IDE automation API** being designed in the documentation repository: its WebView backend is to live in tblaunch,
   on the control channel (CONTRACT.md section 2.8), its library compiled in as `impexp` and `broker` are. It comes with a
   draft spec.
4. Open from the private repository's notes, each in its topic: the compiler lost during a `build` after the exe was
   written, reported as exit 0 ([topics/Liveness.md](topics/Liveness.md)); the pipe's cost to the page and the relay's
   forwarding thread, deferred to 2027 ([topics/Protocol.md](topics/Protocol.md)); `tblaunch decode` reading a capture's
   request 30 in its pre-1045 layout, a contract change ([topics/Protocol.md](topics/Protocol.md)).
