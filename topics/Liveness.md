# Ending a stuck stage, and Safe Mode

## Liveness

[plan/PLAN-liveness.md](../plan/PLAN-liveness.md) has rules R1 to R9 for ending a stage that is stuck before its limit. R1,
R2, R3, R5, R6, R7 and R8a are built; R4 and R8b are not (the owner). Each verdict is in the JSON (CONTRACT.md) with its rule,
its time and its baseline.

- **R5**, a frozen compiler: a `threads` request every 250 ms on the debugger connection; a sign of life is a frame on it or
  20 ms of CPU time gained. 1 s with neither, in a wait that judges, is the verdict.
- **R7**, LLVM: the spacing of the compiler's progress events during an LLVM build.
- **R8a**, a run that floods its output: 20,000 line feeds end the job, exit 6.
- `--liveness off` waits out every limit.

Left for later (NOTES.md, "Contract 56"): measuring the returned pid when it is in tblaunch's job, another quiet time than
150 ms, R5 on debugger frames alone, a desktop option for the compiler.

**Open: a compiler lost during a `build` after the exe was written is reported as exit 0**, with no message and no note
(seen on an earlier contract under `--stub`, where the host process died with code 6 while the project's `[RunAfterBuild]`
ran). The wish is a note, or the lost compiler's exit code in the message. A change to the result is a contract change, the
owner's to say.

## Safe Mode

A page that has gone to Safe Mode reads as a failed compile, with an exit code of its own (contract 41).

- After repeated compiler crashes the page shows *Compiler crash loop detected. Restarting in SAFE mode.*, sets the build box
  to `nocompile`, and asks for a compiler with `--nocompile`, which compiles nothing, so the counts stand still as after a
  clean compile.
- On BETA 1063 it came after four disconnects within 60 s, the page's own two at its start among them: 2 or 3 crashes. The
  host sees `CreateCompilerInstance` with its third argument True; a person who picks `nocompile` sends the same call.
- `--buildAndExit32/64` with no script ends with exit 8 in Safe Mode and 5 for a failed build; a script gets the event
  `safeMode`, and the script runner's waits reject or report it.
- A Safe Mode compiler sends `compilationStarted` id 0 only; a compiler that compiles sends id 1 before its licence answer.
- Left: the same over the control channel; with `--no-relay` a failed build still waits for ever; `--exit-after` gives 0 for
  an unattended build it cuts off.
- **Its checks need a project that crashes the compiler** (`projects/crash-compile`). When a beta fixes that defect they need
  another one, and so does the LLVM refusal check when LLVM takes `projects/llvm-refused`.
