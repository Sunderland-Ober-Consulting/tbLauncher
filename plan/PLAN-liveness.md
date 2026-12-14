# PLAN-liveness: telling within a second or two that the compiler, or a program it runs, is out for the count

Status: a proposal for the owner. Built: R1, R2 and R6 (contract 6), R3 (contract 29), R7 (contract 38, the gap rule
only: F1 no longer holds, NOTES.md "Liveness R7"), R5 and R8a (contract 39, NOTES.md "Liveness R5 and R8"). R4 stays
unbuilt (the owner). R5 was built from StartCompiler's reply on, on the normal debugger connection, not with the early
connection of section 4 (the owner, 2026-12-14): the load and the setup keep their limits. R8b is not built (the owner).
Written by r34b from r34a's measurements (`experiments/r34a-liveness/RESUME.md`, trusted) and r34b's own
(appendix A, logs `experiments/r34a-liveness/logs/r34b-*`). BETA 1010; win32 unless stated, with the key
signals checked on win64 (appendix A, A5).

## 0. Summary

Today (contract 5) tblaunch learns that a stage is over from one of three things: a message, a closed socket, or a
wall-clock limit (10 s for load, setup, compile, licence, build, compilerRun, exeRun; 8 s for compilerRunQuiet). Only
the limit ends a stuck compile, a frozen compiler or a program that ends without its sentinel, and a wall limit has
two faults the measurements show:

- it is slow: a stuck compile is found after 10 s although the compiler's CPU says "spinning" after 1 s;
- it is wrong under load: at 4x oversubscription 4 of 64 healthy runs (6%) failed the 10 s load limit, while the
  compiler's CPU time for the same load never passed 1.3 s.

The rules below use **events when the compiler sends them, and compiler CPU time (not wall time) when it does not**.
In value order (section 7):

| # | Rule | Ends | From | To | Size |
|---|---|---|---|---|---|
| R2 | the procedure's own "paused / stopped" events end the run | a run whose procedure ends with no sentinel (`End`, unhandled error, failed `Debug.Assert`, `Stop`, an unwrapped file) | 8 s (quiet) | under 10 ms | ~40 lines |
| R6 | the Executing line must follow the success line within 2 s | a build that succeeds and never runs the procedure | 5 s | 2 s | 3 lines |
| R3 | compiler CPU since `compilationStarted` with no publish | a spinning compile (`interface-extends-itself`) | 10 s | ~1.1 s | ~60 lines + CPU reader |
| R1 | a crash line (colour 16580608) ends the stage after a 250 ms drain | a crash | ~0.85 s (socket drop) | ~0.25 s | ~15 lines |
| R5 | heartbeat `threads` every 250 ms on an early debugger channel, CPU flat | a frozen compiler, in any stage | 10 s | ~1.3 s | ~120 lines, restructures connection order |
| R4 | load/setup limit in CPU seconds, wall only a backstop | a compiler spinning in load; **removes the false failures under load** | 10 s wall | 4 s CPU | with R3's reader |
| R7 | LLVM build: progress-event gap, long wall before the first event | a stuck LLVM build; **and the v5 limit is too tight for a cold LLVM build** | (see F1) | 2 s gap | ~50 lines |
| R8 | exe: output line cap; opt-in idle rule | a flooding exe; a sleeping or deadlocked exe | 10 s | 3 s | ~60 lines |
| R9 | compiler-run flood | dropped | | | |

Findings the owner should know before choosing:

- **F1 (about v5 itself): a 10 s `build` limit is too tight for an LLVM build.** The Sample 1b (CEF) LLVM build
  alone, on an idle machine, took 7.4 s from `doBuild` to the end (first progress event after 4.4 s: the cache server
  starts cold and idles; appendix A, A6). With four lanes r34a saw 6.4 s to the first event alone. The same limit is
  fine for a non-LLVM build (max 0.35 s). R7 or a separate, longer LLVM build default (30 s) is needed.
- **F2: a second, early debugger connection works during LoadProject, but the compiler raises a benign
  `NATIVE EXCEPTION: ACCESS_VIOLATION` (colour 16580608) in every load** (12 of 12 win32 loads, 2 of 2 win64, at 100 to
  130 ms after the Initialize reply, always at the same address, `twinBASIC_win32.dll+000B9D0D` and
  `twinBASIC_win64.dll+0009D1BF`). tblaunch never sees it today because it connects the debugger after the load. Any
  crash rule must stay disarmed until the load's reply, or R1 and the early channel kill every healthy run.
- **F3: `stopped_execution` is the clean end-of-procedure signal**, in every ending that is not a crash, and arrives
  after the procedure's last output on the same socket. The `Stop` statement and an unhandled error send `stopped_at_*`
  events instead, and the debugger then stays paused for ever.

## 1. What tblaunch watches today

(From `Session.twin`, `WebSocket.twin`, `Proc.twin`, `ExeRun.twin`; r34a section 1, re-read.)

- Handshake: `WaitForMultipleObjects(pipe read, stub process handle)`; a stub that exits first is seen at once.
- After it nothing watches the process handle. `RunStages` runs one `WebSocket.Run(limit)` loop per stage
  (load, setup, compile, settle); a handler stops it (`StageCheck`). The limit is a `SetTimer`.
- A dead compiler is seen through its sockets: process kill to exit 4 in 39 ms (appendix of r34a, 2.3).
- A `NATIVE EXCEPTION` in an `output` event arms a 2 s timer (`CRASH_GRACE_MS`); in practice the compiler drops its
  sockets about 0.85 s after the line and that ends the stage first.
- `RunWait` polls in 100 ms slices; `RunClockCheck` compensates for the WM_TIMER starvation a printing runaway causes.
  It ends on the sentinel, 8 s without output, the run limit, the cap or a crash. `stopped_execution` is only counted.
- The `threads` request is sent once, for the version.
- Exe: `WaitForSingleObject(process, 150 ms)` loop, boxes closed between steps, job terminated at `exeRun`.

## 2. The stuck cases, as they look from outside

| Case | Compiler CPU | Frames | `threads` reply | Today ends | Source |
|---|---|---|---|---|---|
| Compile spins (`interface-extends-itself`: 2 `compilationStarted`, no publish) | 1 core, 100%, for as long as it is left (win32 and win64) | none after push 250 | 0.2 to 1.0 ms, `[MAIN_THREAD [IDLE]]` (thread names carry no compile state) | compile limit, exit 3 | r34a 2.1; r34b A5 |
| Compiler frozen (injected `NtSuspendProcess`) | flat | none | **none** | stage limit | r34a 2.4; r34b A3 |
| Compiler crashes | flat after the line | the `output` line, colour 16580608; then FD_CLOSE | answered until the drop | socket drop 0.81 to 0.90 s after the line (win32 and win64); the 2 s timer never fires | r34a 2.3; r34b A5 |
| Compiler process dies | | sockets reset | | exit 4 after 39 ms | r34a 2.3 |
| Procedure ends: `End`, `Err.Raise` unhandled, `Debug.Assert False`, `Stop` | flat | `output`, then `stopped_execution` (End) / `stopped_at_error` (error, assert) / `stopped_at_breakpoint` (Stop), 0.2 to 1 ms later | answered; `IDLE` after End and after a normal return, `EXECUTING` after an error or `Stop` | 8 s quiet | r34a 2.5; r34b A1 |
| Procedure loops silently / floods | 100% | flood starves the debugger channel | none during a flood | compilerRun limit | r34a 2.5 |
| Procedure deadlocks / `Sleep 3000` | 0 to 2% | none | answered, `EXECUTING` | quiet or run limit | r34a 2.5 |
| LLVM build | compiler idle; the **cache server** (`twinBASIC_win64.exe`, outside the job) works | `setBuildProgress` every ~110 ms once it starts | answered all 39 times | build limit | r34a 2.7; r34b A6 |
| Exe loops / floods / deadlocks / sleeps | 100% / 100% / 0% / 0% | | | `exeRun` limit | r34a 2.6 |

## 3. Healthy margins

(Measured; source in brackets. "CPU" is the compiler process's kernel plus user time.)

- Load, handshake to LoadProject reply: wall p50 375, max 845 ms; docs batches max 1 899 ms wall, 1 703 CPU; fit
  16 + 77 ms CPU per MB of packages sent (n = 113). [r34a 2.2]
- Compile, StartCompiler reply to the last publish: wall p50 2.4 ms, p99 45 ms; CPU max 31 ms (corpus), 46 ms (docs
  batches). Win64 hello: 16 ms CPU. Scaling: about 0.4 s CPU per MB of source above 1 MB; 4.87 MB source: 2.05 s CPU,
  first publish 650 ms after `compilationStarted`, then a publish at most every 22 ms. [r34a 2.2; r34b A5]
- Build, non-LLVM, `doBuild` to done: p50 20 ms, max 260 ms (10 000 procedures 282 to 343 ms). Success line to Executing line:
  at most 3.9 ms. [r34a 2.2]
- LLVM build: `setBuildProgress` gaps at most 338 ms in 24 builds; but the **first** event came 2 to 3 ms (warm) to
  4.4 s (CEF, cold, idle machine) and 6.4 s (CEF, four lanes) after `doBuild`; the cache server shows zero CPU for
  stretches of 0.5 to 1 s before it starts working (A6).
- Run: Executing line to sentinel at most 759 ms; longest gap between output lines 566 ms; at most 651 lines per
  batch. [r34a 2.2]
- Debugger heartbeat: 43 requests in six loads, 17+ during spinning compiles and 39 during an LLVM build: every
  reply in 0.1 to 0.8 ms. [r34b A2, A5, A6; r34a 2.1]
- **Under saturation** (48 CPU burners, 8 lanes): load wall max 9.9 s against CPU max 1.27 s; compile wall max 648 ms
  against CPU 47 ms; 4 of 64 healthy runs failed the 10 s wall limit; a spinning compiler still got 96% of a core
  under 32 burners on 16 cores. So CPU is the load-invariant measure and wall is not. [r34a 2.2, 2.1]

## 4. The rules

Common mechanism: `Liveness` state in `Session` holds, per stage, a baseline (wall ticks, compiler CPU from
`GetProcessTimes(cp.hProcess)`, 15.6 ms granularity, plenty for seconds) and the time of the last progress signal. It
is evaluated on every received frame (as `RunClockCheck` already is, so a flood cannot starve it) and on one 250 ms
`SetTimer`. A verdict calls `sFail` with the exit code the phase's own limit gives today, so no caller needs a new
exit code. Every rule is off with `--liveness off`.

### R1. A crash line ends the stage soon

- **Signal:** an `output` event with `"color":16580608` and a body starting `<seq> hh:mm:ss.mmm NATIVE EXCEPTION:`,
  while the debugger channel is the normal one (setup phase and later). Use the colour and the line start together;
  a program that prints the words has the default colour.
- **Threshold:** then end the stage when 250 ms pass with no further `output` event (the drain), instead of 2 s or
  the socket drop.
- **Ends:** compiler crashes in compile (exit 4) and build (exit 5). Line to FD_CLOSE was 842, 864, 814 ms (win32
  build), 830, 849 (win32 compile), 890 and 902 ms (win64); total tblaunch wall 2.0 to 2.9 s. Saves about 0.6 s a crash.
- **Replaces:** the fixed crash grace (2 s, `CRASH_GRACE_MS`).
- **Risk:** (a) F2: never arm it before the load's reply; an early debugger channel (R5) must ignore the coloured line
  until then. (b) A crash after a success line in a `run` is the program's crash and stays exit 4, as `tbbuild` lets a
  success line win. (c) 0 of 181 healthy traces after the normal debugger connect hold such a line. (d) Messages: the
  win64 compile case today appends "(the root connection closed (code 1006))"; with R1 the suffix goes. Callers match
  "compiler went away ... during the build" (`phase3/1c-a-endbuild.mjs`); keep that wording for the build case.

### R2. The procedure's stop events end the run

- **Signal:** after the `[BUILD] Executing` line (so not the `started_execution`/`stopped_execution` pair the compiler
  sends when the debugger attaches, and not the `started_execution` at `doBuild`), any of:
  `stopped_execution` (the procedure returned or `End` ran), `stopped_at_error` (unhandled error or failed
  `Debug.Assert`; body has `text` such as "Invalid procedure call or argument" or "Assertion FAILED"),
  `stopped_at_breakpoint` (`Stop`). Handled errors (`On Error Resume Next`, `On Error GoTo`, division by zero under
  `Resume Next`) send nothing (A1).
- **Order (the gap the brief named):** `stopped_execution` always follows the procedure's last output on the same
  socket: after the sentinel by 0.64 ms (win32) and 0.58 ms (win64) for a normal return, after `before end` by 0.6 ms
  for `End`, after the last line of a `Sleep 3000` procedure by 0.9 ms. Frames are ordered, so every output line is
  already read when the event arrives. `reason` is `"started"` in all of them and cannot be used.
- **Threshold:** none. End at once; the `thread` event that follows is ignored.
- **Ends:** a run with no sentinel. A wrapped project (the default for a folder) still ends on its sentinel, as today.
  The cases that are shortened: `End`, an unhandled error, a failed assertion, `Stop` and any unwrapped run
  (`--no-wrap`, a `.twinproj` file) that returns normally.
- **Replaces:** `compilerRunQuiet` (8 s). It remains the fallback for a procedure that neither returns nor stops.
- **Result codes:** unchanged (exit 5 when a sentinel was expected and missing; exit 0 otherwise). The message for
  `stopped_at_*` can carry the event's `text`, which the quiet wait never had.
- **Risk:** a procedure that returns but leaves something running that prints later (a form with a Timer, shown from
  the Sub). The wrapped run sees the sentinel first, so only unwrapped runs change; give them the old behaviour with a
  250 ms drain after `stopped_execution` (a late line renews it up to the quiet period) if the owner wants it.
  Nothing else seen: in the probe runs of a normal return the sentinel always came first. The 46 docs batches were
  not traced for this; the first thing to run after the code is written is `3-run-check` with `--liveness on` and `off`
  and a comparison of the two.
- **The early pair (found after contract 6 was installed; fixed in contract 7, r41a).** That `3-run-check` was skipped,
  and contract 6 ended every docs batch at once with exit 5 and nothing printed. A project that has a class (every
  docs batch; any project under `run --exe`, whose packed copy gains the `TbRun` class) gets a **bodiless**
  `started_execution`/`stopped_execution` pair 0.2-0.7 ms after the Executing line and 0.03-0.2 ms apart (frames of 44
  and 52 bytes), before the procedure's first output (BETA 1010, win32 and win64; `experiments/r41a/projects/rab-class`
  has it, `rab-cls` with `Debug.Cls` alone and `rab-nested` with handled errors, `DoEvents` and an `EnumWindows`
  callback do not). The procedure's own stop event always has a body naming the debugger's thread: `stopped_execution`
  `{"reason":"started","threadId":102}`, the body of the `started_execution` that doBuild gives, preceded by the
  `evaluate` response to the doBuild request (`request_seq` 1, `success:false`, `message` `"(time taken: ...)"` for a
  return, `"aborted"` for `End`); `stopped_at_error` and `stopped_at_breakpoint` carry `threadId` 102 too and come with
  no `evaluate` response. **The signal used: a stop event whose body has a `threadId`.** Exact for every case traced
  (return, `End`, unhandled error, failed assertion, `Stop`, unwrapped return, a class, IDE run and `--exe`, win32 and
  win64; `experiments/r41a/fix-win{32,64}.log`); no fallback to the quiet limit was needed. Traces:
  `experiments/r41a/trace.mjs` (the trace now logs each debugger event's body). PROTOCOL-verified.md section 11 had
  the pair for F5 already ("a wait for a run's end must require the body"); R2 was written without it. Not used: the `evaluate` response
  (an error or `Stop` has none) and the pairing of starts and stops (the same answer, with more state).
- **Contract:** the run section's "ends at the first of" list gains "a stop event".

### R3. Compiler CPU with no progress ends a compile

**Built as contract 29 (2026-12-10; `src/launcher/NOTES.md`, r61a), with two differences:** the allowance counts the
MB of the project as tblaunch sends it, not of the user's sources, and the 0.5 s allowance starts at a source's
publish, not at any file's. `setStatusProgress` is not a baseline: Session does not read it.

- **Signal:** compiler CPU since the progress baseline, where the baseline is the `StartCompiler` reply, moved to
  each `compilationStarted`, each `publishDiagnostics` and each `setStatusProgress`.
- **Threshold:** before the first publish since the latest `compilationStarted`: `1.0 s + 1.5 s per MB of user source`.
  After a publish with sources still unpublished: `0.5 s` of CPU since that publish. Source bytes are already walked
  by `CacheServer.ScanProject`.
- **Why those numbers:** healthy CPU is at most 46 ms for docs batches (a threshold of about 1.05 s: 23x) and 2.05 s
  for the 4.87 MB generated project (threshold 8.3 s: 4x); the gap between publishes is at most 22 ms wall
  (0.5 s: 23x, and it is CPU, so load does not move it). A spinning compiler gains about 1.0 s of CPU per second, also
  under 2x oversubscription (96% of a core).
- **Ends:** `interface-extends-itself` (exit 3 in 10 s today, 8.9 s with an 8 s limit) in about 1.1 s plus one poll.
  Not a frozen compiler (CPU does not grow; that is R5) and not a deadlock.
- **Replaces:** the `compile` limit as the *only* way to end a stuck compile. The limit stays as a backstop.
- **Result:** exit 3, message `no finished compile within N ms ...` (the prefix callers match) with
  `; the compiler used C ms of CPU without publishing (liveness rule R3)`.
- **Risk:** a legitimately huge generated project whose compile needs more CPU than the allowance before its first
  publish. The measured worst case (4.87 MB source) needed 2.05 s CPU against an allowance of 8.3 s; a project with
  much more work per MB than the generated ones has not been measured. Escape: `--liveness off`. A **cold** first
  compile after a reboot or a virus scan: CPU does not include I/O waits, and the 32 install samples (first compile
  of each) show CPU max 31 ms.

### R4. Load and setup limits in CPU seconds

**Not built (the owner, 2026-12-12).** With the 20 s limits, 2,480 healthy compiles under load reached none (NOTES.md,
"How long a healthy compiler takes to reach each limit"), and the handshake, the stage that came nearest, uses too
little CPU for this rule to help it.

- **Signal:** compiler CPU since the handshake, during load; since the Initialize reply, during setup.
- **Threshold:** `4 s + 0.3 s per MB of packages sent` for load (healthy max 1.7 s CPU at 4.8 to 5.6 MB: 3.3x with
  the per-MB term); `2 s` for setup (healthy: connect and file tree 4 to 13 ms). The wall limits become backstops of
  60 s.
- **Ends:** a compiler spinning in load. No real case exists; the evidence is that load CPU is load-invariant (p50 469
  ms, max 1.27 s at 48 burners; the 10 s wall failed 4 of 64). **The real value is the removal of those false failures.**
- **Replaces:** `load` and `setup` as wall limits.
- **Risk:** a project with a very large package set; the term per MB covers it (80 ms/MB measured, 300 ms/MB allowed).
  The wall backstop (60 s) is itself load-dependent but 6x the old value.
- **Alternative without code:** the run check already reruns a new failure once (`3-run-check`), which hides the false
  fails at a cost of a second run; R4 removes the cause.

### R5. Heartbeat on an early debugger connection ends a frozen compiler

- **Signal:** a `threads` request every 250 ms on the debugger channel, sent from a timer and from frame handlers
  (like `RunClockCheck`). The reply, or any other frame on the channel, is proof of life.
- **Threshold:** no frame for 1.0 s **and** compiler CPU grew less than 20 ms over that second: the compiler is frozen.
  Both conditions are required: a flood starves the channel (0 replies in 10 s) but runs at 100% CPU; a spin answers
  every request; an idle compiler (licence wait, LLVM wait) answers.
- **Why it is safe:** 100% of replies came in under 0.8 ms in load (43 of 43), compile spin (17+; win64 0.3 to 0.6
  ms), LLVM build (39 of 39) and under 32 burners (0.23 to 0.73 ms). Frozen compiler: the replies stop at once (A3).
- **Needed:** connect the debugger channel right after the Initialize reply (the port is in that reply) and keep that
  connection as `ccDebugger`; it works (A2: `threads` answered during LoadProject, only the `COMPILER` thread
  listed, `MAIN_THREAD` appears at the end of the load), but the connection order changes and `compilationStarted
  "00000000"` / the attach events arrive earlier. The benign load exception of F2 must be ignored. Not yet compared:
  the compile result and `compilationStarts` of an early-connected run against a normal one (both exit 0 in 12 runs).
- **Ends:** a deadlocked or suspended compiler in any stage from the Initialize reply on: 10 s to about 1.3 s (1 s of
  silence plus one period). No such compiler has been seen outside the injection; this is insurance.
- **Replaces:** the wall limits of load (after Initialize), setup, compile, licence, build and compilerRun for a
  frozen compiler; their values stay as backstops.
- **Risk:** tblaunch's own loop starved (then it cannot send either: skip a verdict when the timer lagged more than
  500 ms); a debugger channel that stays silent for 1 s in a healthy state: none seen in about 200 requests.

### R6. The Executing line follows the success line quickly

- **Signal/threshold:** after the build's `[LINKER] SUCCESS` line in a `run`, the Executing line within 2 s
  (`EXEC_START_MS`, 5 s today).
- **Why:** healthy max 3.9 ms; saturation inflates wall about 54x (compile wall 648 ms for 47 ms CPU), so 3.9 ms
  becomes 0.2 s: 2 s is 10x over that.
- **Ends:** a build that wrote an exe but runs nothing (no `[RunAfterBuild]`): exit 3, 3 s sooner.
- **Replaces:** `EXEC_START_MS`. Size: one constant. Risk: nearly none.
- **R6b (optional):** non-LLVM build, CPU since `doBuild` above 2 s (healthy max 345 ms for 10 000 procedures; 109
  ms CPU) ends the build, exit 5. No stuck non-LLVM build has been seen, so this is insurance.

### R7. LLVM build

- **Signal:** `setBuildProgress` events (`percent10`, every ~110 ms, 22 in the CEF build). The compiler process is idle
  during an LLVM build; the work is in the cache server, whose pid is in `cacheServer.pid`.
- **Threshold:** after the first event: a gap above 2 s ends the build (healthy max 338 ms; percent can stand still for
  3 s while events keep coming, so use the event gap, not `percent10`). Before the first event: **a wall limit of 30
  s** (observed 4.4 s idle, 6.4 s with four lanes), or longer while the cache server's CPU keeps moving; a compiler-CPU
  rule must not apply to an LLVM build.
- **Ends:** a stuck LLVM build (r34a W26: 4 of 52 `--llvm` builds with four lanes "reported nothing for 120 s", not
  reproduced) in about 2 s after its last event instead of the build limit.
- **Replaces:** the `build` wall limit for LLVM builds. **Independent of the rest, the v5 default (10 s) should be
  raised for LLVM builds to at least 30 s (F1).**
- **Risk:** the cold cache server start. The 30 s allowance is 4x the worst measured start; the gap rule starts only
  after the first event.

### R8. Exe

- **R8a signal:** lines in `TBRUN_OUT` (read the new bytes each 150 ms step; `ExeRun` already owns the file).
  **Threshold:** 20 000 lines (healthy at most 651 lines per whole batch: 30x). A pure flood prints about 7 000 lines
  a second (34 925 in 5 s), so it ends at about 3 s; the `TBMANLIB_Aes` samples (0.44 MB/s) at about 1 to 2 s.
  **Ends:** exe floods (the eleven 180 s waits that were 78% of a 43-minute run). **Replaces:** `exeRun` for them (10 s
  now). **Risk:** a sample that prints more than 20 000 lines on purpose: none known.
- **R8b signal (opt-in, `--exe-idle <seconds>`, default off):** exe CPU under 2% over the window, output file not
  growing, no new box. **Threshold:** 3 s. A deadlock and `Sleep` both look idle; only the wait reason differs and
  one thread in a wait state is too fragile to rely on. **Risk:** a sample that sleeps or waits more than 3 s
  completes between 3 and 10 s today (one docs sample has `Sleep 10000`, already beyond 10 s), a server sample, a form
  waiting for input: all end with exit 6 either way, only sooner. Turn it on only after scanning the docs' exe
  samples for waits (open).
- **A runaway that burns CPU without output** cannot be told from a long computation: it keeps `exeRun`.

### R9. Compiler-run flood: dropped

A flood printing in the compiler's run starves the debugger channel and the timer; `--max-output` and
`compilerRun` already end it, and no healthy run is near either (651 lines). Nothing to add.

## 5. Which phase each rule replaces or shortens

| Phase (v5 default) | Rules | Becomes |
|---|---|---|
| handshake (10 s) | none | unchanged (the process handle is already watched) |
| load (10 s wall) | R4, R5 | CPU 4 s + 0.3 s/MB; frozen in ~1.3 s; wall backstop 60 s |
| setup (10 s) | R4, R5 | CPU 2 s; frozen ~1.3 s; backstop 60 s |
| compile (10 s) | R3, R1, R5 | spin ~1.1 s; crash ~0.25 s; frozen ~1.3 s; `--compile-timeout` stays a backstop |
| settle (150 ms) | none | fixed |
| licence (10 s) | R5 | unchanged for a slow licence (idle by design, 0.4 to 1.5 s); frozen ~1.3 s |
| build (10 s) | R1, R5, R6b, **R7** | non-LLVM: crash/freeze/2 s CPU; LLVM: first-event wall 30 s then 2 s gap |
| Executing wait (5 s) | R6 | 2 s |
| compilerRun (10 s) | R2, R5, R1 | stop events; frozen ~1.3 s; the limit stays for loops and deadlocks |
| compilerRunQuiet (8 s) | R2 | reached only by a procedure that is neither done nor stopped |
| exeRun (10 s) | R8 | flood ~3 s; idle opt-in 3 s; otherwise the limit |

The owner's principle (a compiler not done in seconds is wedged) is kept for compile, run and stuck states; the
walls stay as backstops. Two options for load, setup and build, left to the owner: **A** keep the wall values as they
are in v5 and let the rules only shorten (the false failures under 4x load stay, the run check reruns them once);
**B** make load, setup and non-LLVM build CPU-based as R4 and R6b say, with 60 s wall backstops (recommended).

## 6. Risks (healthy runs a rule could end)

| Healthy run | Rule at risk | Margin / mitigation |
|---|---|---|
| a sample that sleeps seconds in the compiler's run | R2, R5 | R2 fires on events, not silence; R5 needs CPU flat **and** no reply; a sleeping procedure answers `threads` |
| a sample that sleeps seconds in the exe | R8b | R8b is opt-in; R8a looks at lines |
| a huge generated project | R3, R4 | the allowance scales with source and package MB; 4x margin at 4.87 MB; `--liveness off` |
| a cold LLVM cache server | R7 | 30 s before the first event; no compiler-CPU rule; F1 |
| a loaded machine | R3, R4, R6b use CPU (load-invariant); R5 uses a 1 s silence, 0.1 to 0.8 ms normal | skip a verdict when tblaunch's own timer lagged |
| a crash after a success line | R1 | stays exit 4 for a run, as `tbbuild` |
| the load's benign `ACCESS_VIOLATION` | R1, R5 | F2: disarm until the load's reply |
| a program that prints the words `NATIVE EXCEPTION` | R1 | needs colour 16580608 as well |
| a procedure whose form prints later | R2 | only unwrapped runs; optional 250 ms drain |
| tblaunch reading `GetProcessTimes` of a process that has just exited | all | treat a failed read as "no information": no verdict |

## 7. Ordering by value

Value is seconds saved on the case the rule ends, weighted by how often that case happens, against the code.

| Rank | Increment | Saves | Code | Notes |
|---|---|---|---|---|
| 1 | **R2 + R6 + R1** (events only: no CPU reader, no new connection) | 8 s per run with no sentinel, 3 s per run with no Executing line, 0.6 s per crash | ~60 lines in `DebuggerItem`, `RunWait`, `RunClockCheck`; `--liveness off` | the stuck cases here are common in practice (`End`, a sample with an unhandled error, a file run) and the rules are exact, not heuristic |
| 2 | **R3 + the CPU reader** (and R4, R6b on the same reader) | a spinning compile 10 s to 1.1 s; the false load failures under load | ~100 lines + `GetProcessTimes` declare | only rule here that needs thresholds from source size |
| 3 | **R7 / F1 as a configuration change first** | avoids false fails of cold LLVM builds | one default (LLVM build wall 30 s); the gap rule ~50 lines later | do the default change with increment 1 whatever else is picked |
| 4 | R5 (early debugger channel) | a frozen compiler 10 s to ~1.3 s, any stage | ~120 lines, changes connection order | no real frozen compiler observed; needs the F2 filter and an equivalence run |
| 5 | R8a, then R8b opt-in | exe floods 10 s to ~3 s | ~60 lines | smaller gain now that the limit is 10 s (the eleven 180 s waits are 110 s) |
| - | R9 | | | dropped |

## 8. What it means for the contract and callers

- **Version 6.** Behaviour differs (shorter waits, new message suffixes), so a new version. Changes from 5:
  `--liveness on|off` (default `on`; variable `TB_LIVENESS`) on `compile`, `build` and `run`; with `off` every phase
  behaves as in version 5. A per-run JSON field `liveness` (absent when no rule fired): `{"rule":"R3","ms":1130,
  "cpuMs":1031,"baseline":"compilationStarted"}`; `--version --json` gains `"liveness":true`. Stage limits (section
  2.6) are unchanged in meaning and become backstops; R4 would add two values to the harness file's `timeouts` only
  if the owner chooses option B (not required: the first increment needs none). An LLVM build limit (F1) is one more
  key (`buildLlvm`), which `test/harness.json` of the docs repo must carry too.
- **No new exit code.** A verdict gives the exit code its phase gives (load/setup 2, compile 3, build 5, run
  5, exe 6, crash 4). Messages keep the prefixes callers match (`no finished compile`, `compiler went away ... during the
  build`, `no answer from the compiler`) and add the rule in a parenthesis.
- **Callers.** `phase3/3-run-check.mjs`, `corpus-build-mode.mjs`, `1c-a-endbuild.mjs` match messages; they need no
  change if the prefixes stay. A caller that wants version 5 timing passes `--liveness off`.
  The docs repo's tools learn nothing new except R8b's opt-in.
- **Tests to write with the code:** the cases of appendix B (stuck compile, freeze, crash, `rab-*`) as `phase3`
  checks with their time ceilings; the 64-project corpus at 4 lanes and at 48 burners must show no new failure and no
  verdict at all (a rule that fires on a healthy run is a bug); the 46 docs batches; a trace comparison of an
  early-connected run (R5).

## 9. Implementation sketch

- `Session.twin`: a `Liveness` section (or `Liveness.twin` with the state passed in). `LvBegin(stage)` takes the
  baselines; `LvTick()` reads `GetProcessTimes(cp.hProcess)` and applies the stage's rules; it is called from `SMessage`
  (every frame, as `RunClockCheck` is), from a new 250 ms `SetTimer` started in `RunStages` and killed in the finish
  path, and from `RunWait`'s 100 ms slice. `DebuggerItem` feeds events: `compilationStarted` and `TrkPublished`
  (R3 baseline), `setBuildProgress` (R7), `stopped_*` after `bExecSeen` (R2), `output` with the crash colour when
  the normal debugger channel is up (R1). A verdict is `sFail code, message` plus `rLiveness = ...` for the JSON.
- `WebSocket.Run` and `StopLoop` are unchanged. The compile-stage loop keeps `oTimeoutMs` as the backstop.
- R5 only: `RunStages` connects the debugger socket at the Initialize reply (`rPorts(1)`), `SOpen` treats it as
  `ccDebugger` whenever it opens, `auxOpened` counts two sockets after it, and the output handler ignores the coloured
  line until `allLoaded`. The probe copy under `experiments/r34a-liveness/src` has the early connect (`ProbeEarlyDbg`)
  and the heartbeat (`ProbeTimerProc`) as a starting point.
- `Harness.twin`: `--liveness`, the `TB_LIVENESS` variable, the new JSON fields, the usage text; `CONTRACT.md` section 5
  (a column "liveness rule") and a Version 6 entry; `phase2/harness-defaults-check.mjs` if `buildLlvm` is added.
- `ExeRun.twin`: R8a counts lines in the 150 ms loop; R8b reads the process's CPU with the handle it holds.

## 10. Open

- R5: equivalence of an early-connected run with a normal one (compile result, `compilationStarts`), and the
  heartbeat's behaviour in a real stuck load (none exists; only the injection was run). Safe to defer: R5 is rank 4.
- R3: whether to give the source-size allowance an option; the 4.87 MB figure is the only measurement above 1 MB.
- R6b and R7's gap rule: no stuck non-LLVM or LLVM build has been reproduced; both are insurance.
- R8: the healthy exe output size and idle behaviour across the docs' exe samples (needs a scan of samples that wait
  more than 3 s); the exe file's growth could not be watched from outside (the exe's temp file is tblaunch's own), so
  the 7 000 lines a second come from the `exe.lines` count of the 5 s run.
- Not measured: a stuck cache server; the heartbeat under a flood with oversubscription; LLVM event gaps in real docs
  batches (r34a gap, still open).
- A wording defect in tblaunch, not touched: `rab-silent` ends at the run timeout but the message names the quiet period.

---

## Appendix A. r34b's measurements (BETA 1010; logs in `experiments/r34a-liveness/logs/`)

All with the probe copy of tblaunch (`experiments/r34a-liveness/src`, built into a scratch `--out`, with the rename of
r34a's note applied and `stopped_*`, `continued` and `thread` events logged).

- **A1. Order and kinds of the procedure's stop events** (`r34b-rab-{ret2,end,error,sleep3,handled,stopstmt,assertf}`,
  `--no-wrap --sentinel NEVERSEEN` so tblaunch keeps reading after the procedure ends):
  | procedure | events after the last output | delay |
  |---|---|---|
  | returns, prints the sentinel itself | `stopped_execution`, then `thread` | 0.64 ms after the sentinel |
  | `End` | `stopped_execution`, `thread`; `threads` says `IDLE` | 0.59 ms |
  | `Err.Raise 5` unhandled | `stopped_at_error` (`text` "Invalid procedure call or argument"); `EXECUTING` for ever | 0.2 to 0.3 ms |
  | `Sleep 3000` then a line | `stopped_execution` after the line; nothing during the sleep; `EXECUTING` meanwhile | 0.9 ms |
  | `On Error Resume Next` / `GoTo` handled errors | **none** (only `stopped_execution` at the end) | |
  | `Stop` | `stopped_at_breakpoint`; `EXECUTING` for ever | 0.3 ms |
  | `Debug.Assert False` | `stopped_at_error` (`text` "Assertion FAILED") | 0.6 ms |
  `started_execution` arrives at `doBuild`, before `[BUILD] Starting`. The `started_execution` + `stopped_execution` +
  `thread` trio (reason `started`, thread 102) arrives when the debugger attaches, before the Executing line, once per
  attach (in the early-connection runs 2 to 4 times during the load).
- **A2. Early debugger connection during LoadProject** (`r34b-earlydbg`, `r34b-early-{hello,wv2,cef}-compile-*`,
  `r34b-early-w64-*`; `node parse-early.mjs`): connecting right after the Initialize reply works (opens in ~0.5 ms,
  exit 0 in all 13 runs that were not frozen). `threads` is answered in 0.1 to 0.4 ms win32 (0.1 to 0.8 ms win64) in all 49 requests that fell
  inside a load of 306 to 591 ms, with only the `COMPILER` thread listed until near the end of the load.
  **Every load (14 of 14) shows `NATIVE EXCEPTION: ACCESS_VIOLATION {no-basic-code}` at the same address, colour
  16580608**, 100 to 130 ms after the Initialize reply, harmless (exit 0). The normal debugger connection never sees it.
- **A3. Freeze with the early channel** (`r34b-wedge-load-early`; `NtSuspendProcess` 250 ms after the compiler appeared):
  the last reply at 269 ms; of 80 later requests none was answered; tblaunch waited the whole 10 s (exit 2, 10.5 s).
- **A4. The crash line's colour** is 16580608 on win64 too (`r34b-w64-gen-crash-compile`, `r34b-w64-crash-build`:
  "probe crash event" lines).
- **A5. win64 spot check** (`r34b-w64-*`; stub `twinBASIC_win64.exe`, thread name `COMPILER [Win64] v0.15.1010`):
  healthy compile `hello`: 16 ms CPU, done in 22 ms; spinning compile (`interface-extends-itself`): user CPU grows about
  1 s per second (781 ms at 817 ms, 8 171 ms at 8.2 s), 4 sources unpublished, exit 3; `threads` answered in 0.38,
  0.37, 0.58 ms with `MAIN_THREAD [IDLE]` (25 replies for 24 requests); crash (`crash-build`: line at 1 777 ms, FD_CLOSE
  at 2 667 ms: 890 ms; `gen-crash-compile`: 668 ms, 1 570 ms: 902 ms; the process stays alive meanwhile; exit 5 and 4);
  stop events as in A1 (`ret2`, `end`, `error`).
- **A6. LLVM build with a heartbeat** (`r34b-cef-llvm-threads`; Sample 1b, win32 compiler, `--llvm`, idle machine, cold
  cache server): `doBuild` at 1 923 ms, first `setBuildProgress` +4 426 ms, then 21 more every ~110 ms to +6 901 ms,
  build done at 9 334 ms (**7.4 s after `doBuild`**); the cache server (`twinBASIC_win64.exe`, 13 threads): CPU 29% at
  start, then 0 to 6% for about 2 s, a burst of 41% at 4.0 s, 0 to 3% to 6.5 s, then 100% to 9.0 s; `threads` answered
  39 of 39 times (`IDLE` before, `EXECUTING` after `doBuild`).
- **A7. Exe flood rate** (`r34b-exe-flood`; `--exe-run-timeout 5`): 34 925 lines in 5 s (about 7 000 lines a second; the
  exe appends to the file with an open and close per line). The output file could not be watched from outside.

## Appendix B. Reproducing

```
export LR_PREFIX=lr-r34b
node build.mjs launcher --src experiments/r34a-liveness/src --out <scratch>     # the probe build
cd experiments/r34a-liveness
export TBLAUNCH_PROBE_MS=100 TBLAUNCH_PROBE_THREADS_MS=300          # probe knobs; TBLAUNCH_PROBE_EARLYDBG=1 = early channel
node run1.mjs <case> --tag <t> --tblaunch <scratch>/launcher/tblaunch.exe [--no-sample] [--extra=--arch --extra=win64]
node run1.mjs rab-end --extra=--no-wrap --extra=--sentinel --extra=NEVERSEEN --extra=--compiler-run-quiet --extra=3
node run1.mjs hello-compile --suspend 250                           # freeze injection
node parse-early.mjs logs/r34b-early-*.trace.txt                    # heartbeat latency inside the load
```
Cases added by r34b: `cef-compile`, `rab-ret2`, `rab-handled`, `rab-stopstmt`, `rab-assertf` (written by `mkprobes.mjs`).
