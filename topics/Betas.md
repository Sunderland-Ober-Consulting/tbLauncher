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

## Facts that wait

Facts that wait for a reason to look: BETA 1064's compiler DLLs hold a pipe name prefix `\\.\pipe\twinBASIC.` that 1063's
lack. What makes a name from it was not looked into.

**Safe Mode's checks need a project that crashes the compiler** (`projects/crash-compile`, from the documentation
repository's `generic-array-type-argument-crash`). When a beta fixes that defect, those checks need another project
([Liveness.md](Liveness.md)).
