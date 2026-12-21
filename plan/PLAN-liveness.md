# PLAN-liveness: telling within a second or two that the compiler, or a program it runs, is out for the count

Status: built: R1, R2 and R6 (contract 6), R3 (contract 29), R7 (contract 38, the gap rule only: F1 no longer holds, NOTES.md
"Liveness R7"), R5 and R8a (contract 39, NOTES.md "Liveness R5 and R8"). **R4 stays unbuilt (the owner, 2026-12-12). R8b is not
built (the owner).** R5 was built from StartCompiler's reply on, on the normal debugger connection, not with the early connection
(the owner, 2026-12-14): the load and the setup keep their limits. Measurements: BETA 1010, win32 unless stated, key signals
checked on win64; logs in `experiments/r34a-liveness/logs/r34b-*`, notes in `experiments/r34a-liveness/RESUME.md`.

## 0. The idea

A wall-clock limit (10 s for load, setup, compile, licence, build, compilerRun, exeRun; 8 s for compilerRunQuiet) is slow for a
stuck stage and wrong under load: at 4x oversubscription 4 of 64 healthy runs (6%) failed the 10 s load limit, while the
compiler's CPU time for the same load never passed 1.3 s. The rules use **events when the compiler sends them, and compiler CPU
time (not wall time) when it does not**. The wall limits stay as backstops. Every rule is off with `--liveness off` (variable
`TB_LIVENESS`); a verdict gives the exit code its phase gives (load/setup 2, compile 3, build 5, run 5, exe 6, crash 4), and the
messages keep the prefixes callers match (`no finished compile`, `compiler went away ... during the build`, `no answer from the
compiler`).

Findings that still decide something:

- **F1: a 10 s `build` limit is too tight for an LLVM build.** The Sample 1b (CEF) LLVM build alone, on an idle machine, took
  7.4 s from `doBuild` to the end (first progress event after 4.4 s: the cache server starts cold and idles; A6). With four lanes
  6.4 s to the first event alone. A non-LLVM build is at most 0.35 s.
- **F2: a second, early debugger connection works during LoadProject, but the compiler raises a benign `NATIVE EXCEPTION:
  ACCESS_VIOLATION` (colour 16580608) in every load** (14 of 14, 100 to 130 ms after the Initialize reply, always at the same
  address, `twinBASIC_win32.dll+000B9D0D` and `twinBASIC_win64.dll+0009D1BF`). The normal debugger connection, made after the load,
  never sees it. Any crash rule must stay disarmed until the load's reply.
- **F3: `stopped_execution` is the clean end-of-procedure signal**, in every ending that is not a crash, and arrives after the
  procedure's last output on the same socket. The `Stop` statement and an unhandled error send `stopped_at_*` events instead, and
  the debugger then stays paused for ever.

## 1. The stuck cases, as they look from outside

| Case | Compiler CPU | Frames | `threads` reply | Ended by |
|---|---|---|---|---|
| Compile spins (`interface-extends-itself`: 2 `compilationStarted`, no publish) | 1 core, 100%, for as long as it is left (win32 and win64) | none after push 250 | 0.2 to 1.0 ms, `[MAIN_THREAD [IDLE]]` | R3 |
| Compiler frozen (injected `NtSuspendProcess`) | flat | none | **none** | R5 (the replies stop at once) |
| Compiler crashes | flat after the line | the `output` line, colour 16580608; then FD_CLOSE 0.81 to 0.90 s later (win32 and win64) | answered until the drop | R1 |
| Compiler process dies | | sockets reset | | exit 4 after 39 ms |
| Procedure ends: `End`, `Err.Raise` unhandled, `Debug.Assert False`, `Stop` | flat | `output`, then `stopped_execution` (End) / `stopped_at_error` (error, assert) / `stopped_at_breakpoint` (Stop), 0.2 to 1 ms later | answered; `IDLE` after End and a normal return, `EXECUTING` after an error or `Stop` | R2 |
| Procedure loops silently / floods | 100% | flood starves the debugger channel | none during a flood | compilerRun limit (R9 dropped) |
| Procedure deadlocks / `Sleep 3000` | 0 to 2% | none | answered, `EXECUTING` | quiet or run limit |
| LLVM build | compiler idle; the **cache server** (`twinBASIC_win64.exe`, outside the job) works | `setBuildProgress` every ~110 ms once it starts | answered all 39 times | R7 |
| Exe loops / floods / deadlocks / sleeps | 100% / 100% / 0% / 0% | | | R8a (flood); otherwise `exeRun` limit |

## 2. Healthy margins the thresholds rest on

"CPU" is the compiler process's kernel plus user time.

- Load, handshake to LoadProject reply: wall p50 375, max 845 ms; docs batches max 1 899 ms wall, 1 703 CPU; fit 16 + 77 ms CPU
  per MB of packages sent (n = 113).
- Compile, StartCompiler reply to the last publish: wall p50 2.4 ms, p99 45 ms; CPU max 31 ms (corpus), 46 ms (docs batches).
  About 0.4 s CPU per MB of source above 1 MB; 4.87 MB source: 2.05 s CPU, first publish 650 ms after `compilationStarted`, then
  a publish at most every 22 ms.
- Build, non-LLVM, `doBuild` to done: p50 20 ms, max 260 ms (10 000 procedures 282 to 343 ms, 109 ms CPU). Success line to
  Executing line: at most 3.9 ms.
- LLVM build: `setBuildProgress` gaps at most 338 ms in 24 builds; but the **first** event came 2 to 3 ms (warm) to 4.4 s (CEF,
  cold, idle machine) and 6.4 s (CEF, four lanes) after `doBuild`; the cache server shows zero CPU for stretches of 0.5 to 1 s
  before it starts working.
- Run: Executing line to sentinel at most 759 ms; longest gap between output lines 566 ms; at most 651 lines per batch.
- Debugger heartbeat: every `threads` reply in 0.1 to 0.8 ms (43 requests in six loads, 17+ during spinning compiles, 39 during
  an LLVM build, 0.23 to 0.73 ms under 32 burners).
- **Under saturation** (48 CPU burners, 8 lanes): load wall max 9.9 s against CPU max 1.27 s; compile wall max 648 ms against
  CPU 47 ms; a spinning compiler still got 96% of a core under 32 burners on 16 cores. CPU is the load-invariant measure and wall
  is not.

## 3. The rules

Mechanism: `Liveness` state in `Session` holds, per stage, a baseline (wall ticks, compiler CPU from
`GetProcessTimes(cp.hProcess)`, 15.6 ms granularity) and the time of the last progress signal. It is evaluated on every received
frame (as `RunClockCheck` is, so a flood cannot starve it), on one 250 ms `SetTimer` and in `RunWait`'s 100 ms slice. A failed
`GetProcessTimes` read (a process that has just exited) is "no information": no verdict.

### R1. A crash line ends the stage soon (built, contract 6)

- **Signal:** an `output` event with `"color":16580608` and a body starting `<seq> hh:mm:ss.mmm NATIVE EXCEPTION:`, while the
  debugger channel is the normal one (setup phase and later). Colour and line start are used together; a program that prints the
  words has the default colour.
- **Threshold:** end the stage when 250 ms pass with no further `output` event (the drain), instead of the 2 s crash grace
  (`CRASH_GRACE_MS`) or the socket drop. Saves about 0.6 s a crash.
- **Ends:** compiler crashes in compile (exit 4) and build (exit 5). Line to FD_CLOSE was 814 to 902 ms (win32 and win64).
- **Risk:** (a) F2: never armed before the load's reply. (b) A crash after a success line in a `run` is the program's crash and
  stays exit 4, as `tbbuild` lets a success line win. (c) 0 of 181 healthy traces after the normal debugger connect hold such a
  line. (d) The win64 compile case's "(the root connection closed (code 1006))" suffix goes; callers match "compiler went away
  ... during the build" (`phase3/1c-a-endbuild.mjs`), so that wording stays for the build case.

### R2. The procedure's stop events end the run (built, contract 6, fixed in contract 7)

- **Signal:** after the `[BUILD] Executing` line, a stop event **whose body has a `threadId`**: `stopped_execution` (the
  procedure returned or `End` ran), `stopped_at_error` (unhandled error or failed `Debug.Assert`; body has `text` such as "Invalid
  procedure call or argument" or "Assertion FAILED"), `stopped_at_breakpoint` (`Stop`). Handled errors send nothing.
- **Why the body test:** a project that has a class (every docs batch; any project under `run --exe`, whose packed copy gains the
  `TbRun` class) gets a **bodiless** `started_execution`/`stopped_execution` pair 0.2 to 0.7 ms after the Executing line, 0.03 to
  0.2 ms apart (frames of 44 and 52 bytes), before the procedure's first output. Contract 6 lacked the test and ended every docs
  batch at once with exit 5; the contract-6 `3-run-check` had been skipped. The procedure's own stop event always has a body
  naming the debugger's thread (`{"reason":"started","threadId":102}`), exact for return, `End`, unhandled error, failed
  assertion, `Stop`, unwrapped return, a class, IDE run and `--exe`, win32 and win64 (`experiments/r41a/`).
  PROTOCOL-verified.md section 11 has the pair too.
- **Order:** `stopped_execution` always follows the procedure's last output on the same socket (0.6 to 0.9 ms later), so every
  output line is already read when it arrives. `reason` is `"started"` in all of them and cannot be used.
- **Threshold:** none; end at once. A wrapped project still ends on its sentinel. Shortened: `End`, an unhandled error, a failed
  assertion, `Stop`, any unwrapped run (`--no-wrap`, a `.twinproj` file) that returns normally.
- **Replaces:** `compilerRunQuiet` (8 s), which remains the fallback for a procedure that neither returns nor stops. Result
  codes unchanged (exit 5 when a sentinel was expected and missing; exit 0 otherwise); the message for `stopped_at_*` can carry the
  event's `text`.
- **Risk:** an unwrapped procedure that returns but leaves something running that prints later (a form with a Timer). If the owner
  wants the old behaviour for them: a 250 ms drain after `stopped_execution`. After any change here, run `3-run-check` with
  `--liveness on` and `off` and compare.
- Not used as a signal: the `evaluate` response (an error or `Stop` has none) and the pairing of starts and stops.

### R3. Compiler CPU with no progress ends a compile (built, contract 29)

Differences from the proposal: the allowance counts the MB of the project as tblaunch sends it, not of the user's sources, and the
0.5 s allowance starts at a source's publish, not at any file's. `setStatusProgress` is not a baseline.

- **Signal:** compiler CPU since the progress baseline: the `StartCompiler` reply, moved to each `compilationStarted` and each
  `publishDiagnostics`.
- **Threshold:** before the first publish since the latest `compilationStarted`: `1.0 s + 1.5 s per MB of user source`. After a
  publish with sources still unpublished: `0.5 s` of CPU since that publish.
- **Why:** healthy CPU is at most 46 ms for docs batches (threshold about 1.05 s: 23x) and 2.05 s for the 4.87 MB generated
  project (threshold 8.3 s: 4x); the gap between publishes is at most 22 ms wall (0.5 s: 23x, and it is CPU, so load does not
  move it). A spinning compiler gains about 1.0 s of CPU per second, also under 2x oversubscription.
- **Ends:** `interface-extends-itself` (exit 3 in 10 s before) in about 1.1 s plus one poll. Not a frozen compiler (CPU does not
  grow; that is R5) and not a deadlock. The `compile` limit stays as a backstop.
- **Result:** exit 3, `no finished compile within N ms ...` with `; the compiler used C ms of CPU without publishing (liveness
  rule R3)`.
- **Risk:** a legitimately huge generated project needing more CPU than the allowance before its first publish. Only the 4.87 MB
  figure was measured above 1 MB; much more work per MB than the generated projects has not been measured. Escape:
  `--liveness off`. A cold first compile after a reboot or a virus scan: CPU does not include I/O waits, and the 32 install
  samples show CPU max 31 ms.

### R4. Load and setup limits in CPU seconds (NOT BUILT, the owner, 2026-12-12)

With the 20 s limits, 2 480 healthy compiles under load reached none (NOTES.md, "How long a healthy compiler takes to reach each
limit"), and the handshake, the stage that came nearest, uses too little CPU for this rule to help it.

- **Would be:** compiler CPU since the handshake (load) or since the Initialize reply (setup); threshold `4 s + 0.3 s per MB of
  packages sent` for load (healthy max 1.7 s CPU at 4.8 to 5.6 MB), `2 s` for setup (healthy: 4 to 13 ms); wall limits become 60 s
  backstops. Value: removes the false failures under load (load CPU p50 469 ms, max 1.27 s at 48 burners; the 10 s wall failed 4
  of 64), not a real stuck case. Without code, the run check reruns a new failure once (`3-run-check`).

### R5. Heartbeat ends a frozen compiler (built, contract 39, on the normal debugger connection)

- **Signal:** a `threads` request every 250 ms on the debugger channel, sent from a timer and from frame handlers. The reply, or
  any other frame on the channel, is proof of life.
- **Threshold:** no frame for 1.0 s **and** compiler CPU grew less than 20 ms over that second. Both are required: a flood starves
  the channel (0 replies in 10 s) but runs at 100% CPU; a spin answers every request; an idle compiler (licence wait, LLVM wait)
  answers.
- **Ends:** a deadlocked or suspended compiler, from StartCompiler's reply on, in about 1.3 s instead of 10 s. No such compiler has
  been seen outside the injection (A3).
- **Not built:** the early debugger connection right after the Initialize reply (works: A2, `threads` answered during LoadProject,
  only the `COMPILER` thread listed until near the end). It needs the F2 filter and an equivalence run (compile result and
  `compilationStarts` against a normal run; both exit 0 in 12 runs).
- **Risk:** tblaunch's own loop starved (then it cannot send either: skip a verdict when the timer lagged more than 500 ms); a
  healthy channel silent for 1 s: none seen in about 200 requests.

### R6. The Executing line follows the success line quickly (built, contract 6)

After the build's `[LINKER] SUCCESS` line in a `run`, the Executing line within 2 s (`EXEC_START_MS`, was 5 s). Healthy max 3.9
ms; saturation inflates wall about 54x, so 2 s is 10x over that. Ends a build that wrote an exe but runs nothing: exit 3, 3 s
sooner.

- **R6b (optional, not built):** non-LLVM build with compiler CPU since `doBuild` above 2 s ends the build, exit 5. Insurance; no
  stuck non-LLVM build has been seen.

### R7. LLVM build (built, contract 38, the gap rule only)

- **Signal:** `setBuildProgress` events (`percent10`, every ~110 ms, 22 in the CEF build). The compiler process is idle during an
  LLVM build; the work is in the cache server, whose pid is in `cacheServer.pid`.
- **Threshold:** after the first event, a gap above 2 s ends the build (healthy max 338 ms; percent can stand still for 3 s while
  events keep coming, so use the event gap, not `percent10`). Before the first event: a long wall limit (30 s proposed: observed
  4.4 s idle, 6.4 s with four lanes). **A compiler-CPU rule must not apply to an LLVM build.**
- **Ends:** a stuck LLVM build (r34a W26: 4 of 52 `--llvm` builds with four lanes "reported nothing for 120 s", not reproduced).
- Not measured: a stuck cache server; LLVM event gaps in real docs batches.

### R8. Exe

- **R8a (built, contract 39):** lines in `TBRUN_OUT`, read each 150 ms step. Threshold 20 000 lines (healthy at most 651 per batch:
  30x). A pure flood prints about 7 000 lines a second (34 925 in 5 s, A7), so it ends at about 3 s. Replaces `exeRun` for floods
  (the eleven 180 s waits that were 78% of a 43-minute run). Risk: a sample that prints more than 20 000 lines on purpose: none
  known.
- **R8b (NOT BUILT, the owner; opt-in `--exe-idle <seconds>`, default off):** exe CPU under 2% over the window, output file not
  growing, no new box, for 3 s. A deadlock and `Sleep` both look idle; one thread in a wait state is too fragile to rely on. A
  sample that sleeps or waits more than 3 s completes between 3 and 10 s today. Turn it on only after scanning the docs' exe
  samples for waits.
- A runaway that burns CPU without output cannot be told from a long computation: it keeps `exeRun`.

### R9. Compiler-run flood: dropped

A flood in the compiler's run starves the debugger channel and the timer; `--max-output` and `compilerRun` already end it, and no
healthy run is near either.

## 4. Risks: healthy runs a rule could end

| Healthy run | Rule at risk | Margin / mitigation |
|---|---|---|
| a sample that sleeps seconds in the compiler's run | R2, R5 | R2 fires on events, not silence; R5 needs CPU flat **and** no reply; a sleeping procedure answers `threads` |
| a huge generated project | R3 | the allowance scales with source MB; 4x margin at 4.87 MB; `--liveness off` |
| a cold LLVM cache server | R7 | long wall before the first event; no compiler-CPU rule; F1 |
| a loaded machine | R3 uses CPU (load-invariant); R5 uses a 1 s silence, 0.1 to 0.8 ms normal | skip a verdict when tblaunch's own timer lagged |
| a crash after a success line | R1 | stays exit 4 for a run, as `tbbuild` |
| the load's benign `ACCESS_VIOLATION` | R1, R5 | F2: disarmed until the load's reply |
| a program that prints the words `NATIVE EXCEPTION` | R1 | needs colour 16580608 as well |
| an unwrapped procedure whose form prints later | R2 | optional 250 ms drain |

## 5. Open

- R5: the early-connection variant is not built (see R5); no real stuck load exists to test the heartbeat in.
- R3: whether to give the source-size allowance an option.
- R6b and R7's gap rule: no stuck build has been reproduced; both are insurance.
- R8: the docs' exe samples that wait more than 3 s (a scan, needed before R8b); the exe's temp file is tblaunch's own, so the
  7 000 lines a second come from the `exe.lines` count of the 5 s run.
- Not measured: the heartbeat under a flood with oversubscription.
- A wording defect in tblaunch, not touched: `rab-silent` ends at the run timeout but the message names the quiet period.

## Appendix A. Measurements that decide something (BETA 1010; logs in `experiments/r34a-liveness/logs/`)

Probe copy of tblaunch: `experiments/r34a-liveness/src`.

- **A1. The procedure's stop events** (`r34b-rab-{ret2,end,error,sleep3,handled,stopstmt,assertf}`, `--no-wrap --sentinel
  NEVERSEEN`):
  | procedure | events after the last output | delay |
  |---|---|---|
  | returns, prints the sentinel itself | `stopped_execution`, then `thread` | 0.64 ms (win64 0.58) |
  | `End` | `stopped_execution`, `thread`; `threads` says `IDLE` | 0.59 ms |
  | `Err.Raise 5` unhandled | `stopped_at_error`; `EXECUTING` for ever | 0.2 to 0.3 ms |
  | `Sleep 3000` then a line | `stopped_execution` after the line; nothing during the sleep | 0.9 ms |
  | `On Error Resume Next` / `GoTo` handled errors | **none** | |
  | `Stop` | `stopped_at_breakpoint`; `EXECUTING` for ever | 0.3 ms |
  | `Debug.Assert False` | `stopped_at_error` | 0.6 ms |
  `started_execution` arrives at `doBuild`. The `started_execution` + `stopped_execution` + `thread` trio (reason `started`, thread
  102) arrives when the debugger attaches, before the Executing line, once per attach.
- **A2. Early debugger connection:** opens in ~0.5 ms; `threads` answered in 0.1 to 0.4 ms win32 (0.1 to 0.8 ms win64) in all 49
  requests inside a load of 306 to 591 ms. Every load shows the F2 exception.
- **A3. Freeze with the early channel** (`NtSuspendProcess` 250 ms after the compiler appeared): the last reply at 269 ms; of 80
  later requests none was answered; tblaunch waited the whole 10 s (exit 2).
- **A4. The crash line's colour** is 16580608 on win64 too.
- **A5. win64:** healthy compile 16 ms CPU, done in 22 ms; spinning compile gains about 1 s CPU per second, exit 3; crash line to
  FD_CLOSE 890 and 902 ms, the process stays alive meanwhile.
- **A6. LLVM build with a heartbeat** (Sample 1b, win32 compiler, `--llvm`, idle machine, cold cache server): `doBuild` at 1 923
  ms, first `setBuildProgress` +4 426 ms, then 21 more every ~110 ms to +6 901 ms, build done 7.4 s after `doBuild`; the cache
  server: CPU 29% at start, 0 to 6% for about 2 s, a burst of 41% at 4.0 s, then 100% to 9.0 s; `threads` answered 39 of 39.
- **A7. Exe flood rate** (`--exe-run-timeout 5`): 34 925 lines in 5 s.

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
