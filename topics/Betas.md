# A new twinBASIC BETA

tblaunch is checked against BETAs up to 1067 (the list is `CompilerVersion.twin`'s `CHECKED_BETAS`; 1059, 1060 and 1061 were skipped); 1010 is the oldest it accepts.
The re-check of a new beta needs the owner's yes, since it runs `tbbuild`. NOTES.md's "BETA 1064 re-check" is the model, and "BETA 1067 re-check".

1. Check that the LLVM cache server's registration pipe is still the version tblaunch's lease expects (v6: the UTF-16 name
   in the compiler DLLs). The lease depends on it.
2. A fresh `tbbuild` oracle, and the old build against the new compiler; redo the pairs where `tbbuild` ran out of time
   under load.
3. The beta in both `CHECKED_BETAS` (`CompilerVersion.twin`, and the checks' own list), a check case, and the job files'
   default `beta`: a new contract.
4. The second half of the re-check, then the landing job.
   **A crash or failure is called the beta's own only once it has come back**: run again on that beta, alone and in the same order,
   beside the control on the last one. 1067's win64 crash on eight Standard DLLs was reported after one run, and never came back.
   `cmp-corpus.mjs --build --baseline <the run's results>` runs tblaunch alone, with no `tbbuild` (`jobs/dll-crash-recheck.job.json`).
5. The About picture (`jobs/about-versions.job.json`) against the noise rule's limits: About's border reached exactly 48 levels on 1055 and 1063, the band's
   limit, with no margin. If a beta goes past it, About fails on every host; the documentation repository decides a wider
   band.

## Left by BETA 1067

The re-check is done (NOTES.md, "BETA 1067 re-check").

- **`run-expect`, `rebaseline` and `tools/run-expect-job.mjs` name 1064**, and stay there until a beta without 1067's error in
  VBCCR18 and VBFLXGRD18, which would put about 250 failing samples in the baselines. Then, at the owner's word:
  `jobs/run-expect.job.json --param beta=<n>` and `jobs/rebaseline.job.json`; NOTES.md, "BETA 1064 re-check", has how
  1064's were made.
- **`landing`'s `3-run` fails on 1067**, the job's default, with 253 findings, all for that error;
  `--param beta=1064 --only 3-run` passes.
- **The documentation repository's session (tbdocs-12) was told** on 2026-12-30 of 1067's error in the two packages, with its reproducers
  (NOTES.md). It was told of a win64 compiler crash too, which neither it nor `jobs/dll-crash-recheck.job.json` could bring back: seen in one
  run, cause not known.

## Faults of the IDE's met here

Noted here so that they are not lost. Their home is the documentation repository's `WIP.BugHunt.md` ([Docs-Repo.md](Docs-Repo.md)); one that has gone there keeps
only its name here. Look at each again on a new beta.

- **A breakpoint moved by an edit goes back to its old line when the compiler restarts** (BETA 1064 and 1067, both arches; found 2026-12-31; **not reported**). Set one on line 14, put two lines in above
  it: the margin and the compiler have it on line 16. Restart the compiler without saving (`tbCompiler_Restart`): both have it on 14, on another statement. The page's log of
  breakpoint changes gets an entry when one is toggled or all are cleared, and none when an edit moves one, and it is replayed into the new compiler. Shown by the last step of
  `jobs/debugger-facts.job.json`'s `breakpoints` units; the project is `projects/debugger-facts`.
- **The compiler ends at a request that lacks a member** (BETA 1064 and 1067, both arches; found 2027-01-01; **not reported**): `textDocument/completion` without the text's version or without `origCaretLine` and `origCaretColumn`, and
  `textDocument/lazyCompletion` for a row with no number (a keyword's). The page sends none of them, so a person does not meet it; a client of the compiler's own can. Shown by `jobs/language-facts.job.json`, `shapes` and the last step of `details`.
- **The page goes on showing a paused program after an access violation at a pause inside `DoEvents`** (BETA 995 to 1067): break into a loop of `DoEvents`, evaluate anything in the DEBUG CONSOLE, and the program ends, while
  the count of pauses behind the debugger's buttons stays at 1. The documentation repository has the crash itself, as `bugs/break-in-doevents-evaluate-crash`; whether it tells of the buttons was not looked at.
  Shown by the last step of the `breaks` units.

## Facts that wait

Facts that wait for a reason to look: BETA 1064's compiler DLLs hold a pipe name prefix `\\.\pipe\twinBASIC.` that 1063's
lack. What makes a name from it was not looked into.

**Safe Mode's checks need a project that crashes the compiler** (`projects/crash-compile`, from the documentation
repository's `generic-array-type-argument-crash`). When a beta fixes that defect, those checks need another project
([Liveness.md](Liveness.md)).
