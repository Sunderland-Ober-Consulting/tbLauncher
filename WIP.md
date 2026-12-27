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

- **tblaunch 59.0, contract 59**, installed in `out/launcher/` from `5b5d0fc` (2026-12-27; tagged `59.0`, as every version
  from 57.1 is), with tbIDEAutomation 0.14.0 (`4de4e7e`) compiled in, its windowed `twinBASIC.exe`
  copied into the owner's IDE copies (`twinBASIC_IDE_BETA_1063_tblaunch`, `..._1064_tblaunch`). Checked against
  twinBASIC BETAs up to 1064; 1010 is the oldest it accepts. `out/launcher/tblaunch-1.exe` is a stray 57.1 copy of
  unknown origin, left alone.
- **Contract 58 is `ide <folder>`**, the IDE on an exported project folder, each save written back
  ([plan/PLAN-ide-tree.md](plan/PLAN-ide-tree.md): the decisions, "Measured", and the design; CONTRACT.md section 2.8;
  `Sources/Ide/IdeTree.twin`). `jobs/ide-tree.job.json` passed 13 of 13 on 58.0; `jobs/ide-tree-facts.job.json` holds
  the measurements it rests on.
- **58.1 is the relay's reply hold** (`Relay.twin`'s header, "The reply hold"; NOTES.md, "The reply hold").
  It keeps a whole compiler message from the page until it is released. Nothing sets a client yet, so `ide` sends every byte as in 58.0.
  `tblaunch relayholdtest` checks it (`jobs/relay-hold.job.json`, 13 of 13 on 32 and 64 bits), and `landing` passed apart from
  `handshake`. The relay's `MayHold` is to be answered by `IaCompilerLink.MayHold(conn)` (tbIDEAutomation 0.5.0, tagged and
  pushed): true while a HoldNext or HoldMethod is pending on that connection's channel, safe to ask from inside the relay's handlers.
- **58.3: tbIDEAutomation 0.6.0 compiled in** from the submodule `modules/tbIDEAutomation` (58.2 had
  0.5.0, `c53770f`; WIP Next 2; NOTES.md, "The IDE automation library compiled in"). Nothing calls it yet.
- **58.4:** a `build` whose compiler goes away after the exe was written is still exit 0,
  with a note that names the lost compiler's exit code (NOTES.md, "A compiler lost after the exe";
  `jobs/lost-after-exe.job.json`, 2 of 2 on 32 and 64 bits).
- **Contract 59 is `ide --automation <name> --profile <dir>`**, the IDE automation protocol's
  lifecycle served by tbIDEAutomation 0.14.0, whose conformance suite passes 11 of 11 against it (WIP Next 2; NOTES.md,
  "Contract 59").
- **The release is the install's own project**, no longer a comment-stripped pack (`0f357aa`; topics/Building.md,
  "Releasing").
- **Lanes is PicoLanes, the submodule `modules/PicoLanes` at `spec-0.29.2`** (`d14d794`, the owner, 2026-12-27; 0.29.1 was
  `b6ecaa7`), which changes no job file; the job files declare its
  services at `broker-hold-4` and `lease-v6-t2-2`. On it, with 59.0's sources and tbIDEAutomation 0.15.0, `landing` passed
  31 of 31 (`20261227-152741-84052-1784`): it builds `handshake`'s stand-in itself, with the tblaunch it built
  ([topics/Lanes.md](topics/Lanes.md)).
- **The sources are pinned at tbIDEAutomation 0.15.0** (`6c4f62d`, the owner, 2026-12-27), which changes no member
  tblaunch calls. On it `automation` passed 7 of 7 (`20261227-153344-12024-76e5`), the
  library's conformance suite 27 of 39 with none failing: the 12 skipped need the registry, which 59.0 does not serve.
- **Contract 60 is in the sources, not installed (tblaunch 60.0):** what 59.0 left of the lifecycle and the registry tree
  (NOTES.md, "Contract 60"; CONTRACT.md 2.8): `exiting {why: "commandLine"}` for a mistake in a command line that names a
  good pipe; `ready` after the project's file tree (`io`), exit 3 when its compiler cannot start; configure's `registry`
  (through `IdeSettings`) and `window`; `wait.idle` for `io`. `automation` passed 10 of 10
  (`20261227-154658-75588-1684`), the conformance suite 39 of 39 with none skipped; `landing` 30 of 31, its `3-run` passing
  run again alone (a docs sample's `.SetFocus`, NOTES.md).
- **This repository was made from a private one** whose history it keeps as one commit per tblaunch version (from 1.0),
  with a commit before 1.0 and one after 57.1. Each version's commit carries the test scripts its job files run, as they
  were at that version, so every job file here has its scripts. The private repository keeps the protocol probe, its
  captures and the runs' results, and is to be archived.
- **The jobs run in any checkout that knows where the documentation repository is** (`docs.path`, or a checkout in its
  `.claude/`), with Lanes (PicoLanes) as the submodule `modules/PicoLanes` ([topics/Lanes.md](topics/Lanes.md)). With the documentation
  repository found through `tools/docs-root.mjs`: in its `.claude/`, `landing` passed 28 of 28; outside it, `serve` passed
  44 of 44 and `landing` 29 of 29, now that it builds `handshake`'s stand-in itself.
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
| `modules/tbIDEAutomation` | the IDE automation library at its pin, a submodule compiled into tblaunch ([topics/Building.md](topics/Building.md)) |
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
- An install, a release and a change of a baseline are the owner's word each time. **Every installed version is tagged**
  `<contract>.<n>` on its commit, by the session that installs it ([topics/Building.md](topics/Building.md), "Versions").

**Commits and files**
- Commit at the owner's word: a one-line message, no `Co-Authored-By` or other trailer, one step each, explicit paths only.
- Write files with the file tools, never a heredoc or `sed -i`.
- **Citations name a heading, a member or a name, as of a commit or beta, never a line number**; only captures, logs and
  dumps are cited by line.
- Push and publish only at the owner's word.

## Next

1. **`ide <folder>`, what is not covered yet** ([plan/PLAN-ide-tree.md](plan/PLAN-ide-tree.md), "Done when"):
   - a file added or deleted from inside the IDE (the rules are in `IdeTree.ExportNow`; no case of `ide-tree` makes one);
   - a Save As (`IdeTree.TreeSaveAs`, untested);
   - a box for a person when the folder is not written back: today standard error only, which a person who started
     `twinBASIC.exe` does not see;
   - the owner's own tree: `git status` empty after a save with nothing changed.
2. **The IDE automation API (tbIDEAutomation).** The library is the repository `tbIDEAutomation` (on this machine beside
   this one; spec/SPEC.md, spec/DESIGN.md section 12, decision 20 of 2026-12-26). tbLauncher is to carry its front end and
   every backend: the WebView backend (tblaunch's IDE mode), a scripted backend, and maybe a twinBASIC.exe one, picked by
   `--backend <name>`. Its session (tbIDEAutomation) has this session's answers: the layout (`Sources/Automation/` for
   the front end and the feeds, `Sources/Backends/WebView/` and `Sources/Backends/Scripted/`), what the relay can give
   its `IaCompilerFeed`, and a review of the feed and threading contract, all taken into its `IaCompiler.twin` header.
   **Done (58.2, the owner's word): the library compiled in**, the submodule `modules/tbIDEAutomation` (at tag 0.14.0 in
   59.0, 0.15.0 in the sources since), its version checked by `build.mjs` ([topics/Building.md](topics/Building.md)). **Done (59.0, the owner's word):
   the lifecycle**, `ide --automation <name> --profile <dir>` (CONTRACT.md 2.8, "The automation channel";
   `Sources/Ide/IdeAutomation.twin`; NOTES.md, "Contract 59"; `jobs/automation.job.json`, 7 of 7, the library's
   conformance suite 11 of 11 among them). **Done in the sources (contract 60, the owner's word):** what 59.0 left, the
   command-line `exiting`, `ready` on `io`, configure's `registry` and `window`. Left of configure (NOTES.md, "Contract 60",
   "Left for later"): `licence`, `firstRun`, `clipboard` (0.15.0's `clipboard.private` overstates tblaunch: the library's
   session was told), the members that need the page intercepted, `shell.requested`, `registry.addins`. **Each next step at
   the owner's word:** a `ScriptedFeed` that replays `--wire` captures; the `--backend` form, which is a contract change.
   From 0.5.0 tblaunch's backend also implements
   `IaIdeBackend.IdleSince(condition)` and `Frame()`, and its RelayFeed answers the relay's `MayHold` and `Hold` with the link's
   `MayHold(conn)` and `FromCompiler`. From 0.6.0 the library's members without the Ia prefix are `[MustBeQualified]`
   (`IaCodec.ByteCount`), `IaServer.WaitingIdle` is `Waiting`, and `IaServer.CompilerLink` is set before `Start`.
   - **The control pipe's retirement**, in three steps the owner agreed to: (1) tbLauncher gave up the jobs that ran
     `shoot_docs --pipe-launcher` (`5779c10`); (2) the documentation repository's tools drop `--pipe-launcher`,
     `tb-ide-control.mjs` and `tblaunch-install.mjs` (its session's work); (3) `--control` goes once tblaunch's own tests
     and probes drive the IDE over the protocol or are retired. Until then every other `ide --control` job and probe
     stays, and so does `tools/tb-control.mjs`'s `--control` client.
3. **Make tblaunch build from this repository alone:** `impexp` and `broker` from the documentation repository
   ([topics/Docs-Repo.md](topics/Docs-Repo.md)), and `Resources/RUNNER`'s shared screenshot modules.
4. Open from the private repository's notes, each in its topic: the pipe's cost to the page and the relay's
   forwarding thread, deferred to 2027 ([topics/Protocol.md](topics/Protocol.md)); `tblaunch decode` reading a capture's
   request 30 in its pre-1045 layout, a contract change ([topics/Protocol.md](topics/Protocol.md)).
