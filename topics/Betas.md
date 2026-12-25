# A new twinBASIC BETA

tblaunch is checked against BETAs up to 1064 (1059, 1060 and 1061 skipped and unchecked); 1010 is the oldest it accepts.
The re-check of a new beta needs the owner's yes, since it runs `tbbuild`. NOTES.md's "BETA 1064 re-check" is the model.

1. Check that the LLVM cache server's registration pipe is still the version tblaunch's lease expects (v6: the UTF-16 name
   in the compiler DLLs). The lease depends on it.
2. A fresh `tbbuild` oracle, and the old build against the new compiler; redo the pairs where `tbbuild` ran out of time
   under load.
3. The beta in both `CHECKED_BETAS` (`CompilerVersion.twin`, and the checks' own list), a check case, and the job files'
   default `beta`: a new contract.
4. The second half of the re-check, then the landing job.
5. The About picture against the noise rule's limits: About's border reached exactly 48 levels on 1055 and 1063, the band's
   limit, with no margin. If a beta goes past it, About fails on every host; the documentation repository decides a wider
   band.

Facts that wait for a reason to look: BETA 1064's compiler DLLs hold a pipe name prefix `\\.\pipe\twinBASIC.` that 1063's
lack. What makes a name from it was not looked into.

**Safe Mode's checks need a project that crashes the compiler** (`projects/crash-compile`, from the documentation
repository's `generic-array-type-argument-crash`). When a beta fixes that defect, those checks need another project
([Liveness.md](Liveness.md)).
