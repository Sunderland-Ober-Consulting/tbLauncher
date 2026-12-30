// `cmp-corpus --build` (Phase 3 step 1b): the corpus of phase2/cmp-corpus.mjs in build mode. cmp-corpus.mjs builds the
// pair list (samples, bugs, crash) and hands it to runBuildMode; its compile mode is not touched by this file.
//
//   tbbuild side    node scripts/tbbuild.mjs <project> --build --json --port <9960+lane> --arch <a> --ide <lane install copy>
//                   on --tb-jobs lanes, each with a TEMP of its own, so what tbbuild stages (%TEMP%\tbbuild\<port>\) is the lane's.
//                   The file it built is copied out as each run ends (the next start on that port empties the folder).
//   tblaunch side   tblaunch build <project> --arch <a> --out <a folder of the lane's> --no-register --json --ide <lane copy>
//                   on --tl-jobs lanes (the same install copies: the two sides never run at the same time).
//
// A pair is the same when: the exit code; the counts and rows (as compile mode); for exit 0 the built file's base name and size,
// pe-flags equal for an exe, DLL or OCX, for a package its unpacked entries other than Settings byte-equal (its size is not a
// verdict: the staged copy's Settings differ); the build log's lines with paths and times masked; for exit 5 the message
// masked; for exit 1 no build on either side. The built files of both sides are kept under %TEMP%\lr-p3c-built\<pair>\
// (tbbuild\, tblaunch\), never removed by this run, with their sha1s in the results.
//
// A project whose buildType is an ActiveX or DLL one (needsReg) can register itself on a build. tbbuild is given a copy with
// project.dllRegisterAfterBuild false (unpacked, edited, packed with the docs repo's own functions, and read back); tblaunch
// builds the original with --no-register. A project with project.dllRegisterLocalMachine true is not built on either side and
// is reported. These pairs run one at a time, after all others, never beside any other build; HKCU\Software\Classes,
// \Microsoft\VBA and \Microsoft\Office are exported before the run, after every one of these builds and after the run, and
// ANY difference under what a registration touches (build-lib.mjs's classifier) STOPS THE RUN at once: nothing is deleted,
// imported or repaired in the registry, the differing keys are printed and written to the results, exit 3.
//
// Parts. `--part <k>/<n>` runs only every n-th of the pairs that cannot register, from the k-th, and `--part guarded` only the
// ones that can, so the n parts and the guarded one together are the whole corpus, each pair once. The parts run beside each
// other as units of a job, each with its own install copy, --tb-port, --cache and --out; only the guarded one must be the sole
// holder of the registry. Every part still compares the registry before and after itself, against the whole corpus's names.
// phase3/build-parts-merge.mjs puts their results together and checks that no pair is missing or in two parts.
//
// Exit 0 every pair is the same or explained, 1 one is not, 2 the harness failed, 3 a registry difference stopped the run.
//
// --llvm (Phase 3 steps 2b and 2d; the options and the reasons are in cmp-corpus.mjs's header): `tbbuild --build --llvm` against `tblaunch
// build --llvm --no-register`, the same pairs, the same guarded handling of the ActiveX and DLL ones. The two phases never overlap.
//
// Step 2d, the default: the harness starts ONE cache server (startSharedServer: its own install copy <work-name>-srv-<pid>, launchOnDesktop
// with a job, `--threads=<--cache-threads> --keepalive=1 --cache=1`, ONE timer of 3 s and then one look at the registration pipe; absent:
// exit 2) before any compiler builds, and --tb-jobs tbbuild jobs and --tl-jobs tblaunch lanes build against it (phase3/2c-cache-lanes,
// route b). sharedGuard lists the cache servers before EVERY build on both sides and requires exactly one, with the server's pid: a
// foreign server, a second one or the harness's gone stops the run (exit 2, named; in-flight builds finish, no new one starts). The server
// is ended by pid at the end (endSharedServer), and a process.exit handler ends it on any other exit. Afterwards no cache server and
// nothing under the server copy or the lanes' copies may be left (a stray: exit 1; a foreign cache server: exit 2).
//
// --llvm-one-lane (step 2b, unchanged): ONE tbbuild job and ONE tblaunch lane whatever --tb-jobs and --tl-jobs say, because the LLVM cache
// server is shared machine-wide and ends with the lane that started it (NOTES.md, Step 2a). 2a-lib.mjs's guardCache lists the cache
// servers before EVERY build, on both sides: one that is not from this run's own install copies stops the run (exit 2: named, never
// used, never ended). A cache server of the run's own found before the next build or at the end is reported as left running and ended
// by pid (it counts as a stray: exit 1).
//
// Both: own oracle-cache mode (`buildLlvm`), own kept-files folder (lr-p3c-built-llvm), no timing pass (every build ran alone, so the
// verdict pass's times are the figures), and its own EXPLAINED list: EXPLAINED_BUILD_LLVM, whose entries carry evidence from LLVM
// builds. An entry of EXPLAINED_BUILD is not applied to an LLVM pair: its evidence is from plain builds. In the LLVM log of the
// oracle, the lines the IDE page writes after a compiler crash (`[IDE] ...`, `restarting from MEMORY ...`) are not compared: a client
// with no page cannot see them.

import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { docsImport } from "../tools/docs-root.mjs";
import { DOCS, LR, TBLAUNCH, cpuTimes, killPids, loadBetween, makeCopy, makeLanes, median, processesUnder, ps, runLanes, runTblaunch, waitEnded } from "../phase2/lib.mjs";
import { writeJsonAtomic } from "./2d-lib.mjs";
import { cacheServers, guardCache, isMine } from "./2a-lib.mjs";
import { takeCacheLease } from "./r20a-lease.mjs";
import { REG_KEYS, builtFacts, compareFacts, diffSets, dropSet, exportSet, keepFile, makeClassifier, maskedLog, packTree, pairDir, progIdsOf, unpackProject } from "./build-lib.mjs";

const { launchOnDesktop } = await docsImport("scripts/lib/tb-ide.mjs");

// Differences that are understood, in build mode. An entry explains a pair only when the key matches AND when(o, t) holds, that is,
// when the pair came out the way the explanation says. o is the tbbuild record, t the tblaunch one.
// A built file's pe-flags text without its `size` line, and the cases the explanations below recognise: the two sides' files differ in
// size by exactly one 512-byte file-alignment unit with the rest of the pe-flags text equal, and nothing else differs in the pair.
const peNoSize = (pe) => (pe ?? "").replace(/^\s*size\s+\d+\s*$/m, "");
const sizeStep = (o, t) => !!o.facts && !!t.facts && !o.facts.error && !t.facts.error && o.facts.name === t.facts.name && Math.abs(o.facts.size - t.facts.size) === 512 && peNoSize(o.facts.pe) === peNoSize(t.facts.pe);
const sizeOnly = (problems) => problems.every((p) => /^(built size|pe-flags differ)/.test(p));
export const EXPLAINED_BUILD = [
  {
    re: /^samples\/Sample (0|1a)\.[^|]*\|win32$/,
    when: (o, t, pr) => o.exit === 0 && t.exit === 0 && sizeStep(o, t) && sizeOnly(pr),
    why:
      "the file order of the project that is built. tbbuild builds the copy it stages (unpacked and packed again by impexp, which stores the files in another order than the compiler, with its own project id, build path and file name), not the project as shipped. " +
      "The files differ by one 512-byte alignment unit, in the raw size of the .data section only (virtual size, the other sections and every header field but timestamp and checksum equal). " +
      "Evidence (phase3/corpus-build-size-probe-e123.log, -e4.log, -rep.log): tblaunch building the shipped project gave the size it gave in the run in 4 of 4 repeats (Sample 0 1,257,984 bytes; Sample 1a 6,850,048), and building the same project repacked, or staged as tbbuild stages it, gave tbbuild's size in 6 of 6 builds (1,258,496; 6,849,536): impexp's repack alone (variant E2) is enough.",
  },
  {
    re: /^samples\/Sample 15\.[^|]*\|win64$/,
    when: (o, t, pr) => o.exit === 0 && t.exit === 0 && sizeStep(o, t) && sizeOnly(pr),
    why:
      "the size of this win64 build is not repeatable, on either side: one 512-byte alignment unit, in the .data section's raw size. tblaunch building the same input gave 274,944 bytes in 5 of 16 builds and 274,432 in 11 (shipped, repacked and staged variants alike), tbbuild 274,944 in 4 of 6 builds and 274,432 in 2 " +
      "(phase3/corpus-build-size-probe-*.log, corpus-build-repeat-w64-*.json): each side makes both sizes from one input.",
  },
  {
    re: /^(samples\/Sample 19\.[^|]*|bugs\/filed\/fastcall-delegate-stdcall\/fastcall-delegate-stdcall\.twinproj|bugs\/filed\/err-info-live-view\/err-info-live-view\.twinproj)\|win64$/,
    when: (o, t, pr) => o.exit === 0 && t.exit === 0 && sizeStep(o, t) && sizeOnly(pr),
    why:
      "the size of this win64 build is not repeatable, on either side (BETA 1005; the same effect as Sample 15 on BETA 997): one 512-byte alignment unit, in the .data section's raw size. " +
      "err-info-live-view win64 (62,976 or 62,464 bytes; added in step 3 from the --baseline runs): tblaunch alone, same input, 62,976 in 3 of 5 builds and 62,464 in 2 (phase3/3-baseline-plain.json, 3d-eilv-1..3.json). " +
      "Sample 19 win64 (1,213,952 or 1,214,464 bytes): tbbuild 1,213,952 in 2 of 5 builds, tblaunch 1,213,952 in 3 of 6. fastcall-delegate-stdcall win64 (26,112 or 26,624): tbbuild 26,112 in 2 of 5, tblaunch 26,112 in 1 of 6. " +
      "(phase3/corpus-build-1005-first.json, corpus-build-1005.json and corpus-build-1005-rep1..4.json: each side makes both sizes from one input; the run that got a different size on one side got the same size on the other in the other runs.)",
  },
  {
    re: /^samples\/Sample (1a|1b)\.[^|]*\|win64$/,
    when: (o, t, pr) => o.exit === 0 && t.exit === 0 && sizeStep(o, t) && o.facts.size > t.facts.size && sizeOnly(pr),
    why:
      "the entry order of the project the compiler builds. tbbuild reaches win64 through the IDE's target switch, after which the page loads the compiler's own in-memory project (op 2, LoadProjectFromMemory) and its entries are in the reverse of the file's order; " +
      "tblaunch loads the file (op 1) in the file's order. The same sources and settings in another entry order give an exe with its procedures in another order and a compressed metadata blob at .data+0x18b0 that is about 400 bytes longer, so everything after it moves and the .data raw size gains one 512-byte unit. " +
      "Evidence (phase3/NOTES-win64.md, y-replay-run2/3/4.log, measured on Sample 1a): the load op does not decide it (op 1 on a file that is the container: 7,413,248; op 2 with the file as the container: 7,412,736), nor does push 243's answer (24 empty, tab-indented, compact, or with tblaunch's build path: 7,412,736 in 5 of 5), " +
      "nor the revision numbers (the file's order with the container's revisions: 7,412,736; the container's order with the file's revisions: 7,413,248); the entry order does. Sample 1b is expected to behave the same (the same flows); it was not replayed.",
  },
  {
    re: /^bugs\/filed\/(constantfoldable-declare-crash|runbeforestartupobject-generic-crash)\//,
    when: (o, t, pr) => o.exit === 5 && t.exit === 5 && !o.built && !t.built && pr.length === 1 && /^build log:/.test(pr[0]) && same(maskedLog(t.buildLog ?? []), withoutPageLines(maskedLog(o.buildLog ?? []))),
    why:
      "the lines the IDE page writes into tbbuild's console after the compiler crashes in the build, which tblaunch (no page) cannot write: '[IDE] auto-activated TRACE-MODE ...', '[IDE] NOTE: compiler performance ...' and 'restarting from MEMORY [...]'. " +
      "Both sides end with exit 5, build nothing and log the same '[BUILD] Starting...' and the same NATIVE EXCEPTION line (same module offset); the `when` requires that the oracle's log, less those page lines, equals tblaunch's masked log. " +
      "Evidence (BETA 1007; phase3/corpus-build-1007.json, corpus-build-1007-rep1.json and -rep2.json): the 4 pairs (constantfoldable-declare-crash and runbeforestartupobject-generic-crash, win32 and win64) in 3 of 3 runs, 12 of 12 pair-runs. " +
      "The LLVM run's compare already drops these lines (withoutPageLines); the pairs are new in the corpus since 1005 (274 pairs against 238), so a plain run met them for the first time on 1007.",
  },
  {
    re: /^samples\/_Standard EXE \(plus VBCCR v1\.8\)#\(experimental\)\/projectName\.twinproj\|win(32|64)$/,
    when: (o, t, pr) =>
      o.exit === 0 && t.exit === 0 && pr.length === 1 && /^build log:/.test(pr[0]) && same(maskedLog(t.buildLog ?? []), maskedLog((o.buildLog ?? []).filter((l) => !/^\[PACKAGE CHECK\] VBCCR18 .* is available$/.test(l)))),
    why:
      "a notice the IDE page writes into tbbuild's console, after the build, when its package check finds a newer version of the VBCCR18 package on the package server ('[PACKAGE CHECK] VBCCR18 1.8.0.96 -- v1.8.0.125 is available'). tblaunch has no page and does not check. " +
      "It is not repeatable: the log lines of the two sides are otherwise equal, the exit codes are 0 and the exe is the same. Evidence (BETA 1007): the line was in tbbuild's log for win32 in the full run (corpus-build-1007.json), in neither pair of corpus-build-1007-rep1.json and -rep2.json, and for win64 in corpus-build-1007-rep3.json: 2 of 8 pair-runs, with the other 6 'same'. " +
      "The 1005 run had no such line; the package server offered v1.8.0.125 later.",
  },
  {
    re: /^bugs\/filed\/interface-extends-itself\//,
    when: (o, t) => o.exit === 5 && t.exit === 3 && !o.built && !t.built && /build did not start/i.test(o.message ?? "") && /no finished compile/.test(t.message ?? ""),
    why:
      "compile mode's explanation (cmp-corpus.mjs EXPLAINED; the filed report #2434), carried into build mode: the compiler publishes nothing after compilationStarted 00000001, so the compile never finishes and Build never starts. " +
      "tbbuild's rule, a status bar that stands still for 5 s, reads that as a clean compile and presses Build, which starts nothing for 120 s: exit 5, 'the build did not start in 120 s'. tblaunch's rule, every source has published, never holds: exit 3 at --timeout, 'no finished compile within 60000 ms'. " +
      "Both sides built nothing; the exit classes differ (5 a failed build, 3 a compile that never settled).",
  },
  {
    re: /^bugs\/(?:filed\/)?static-ctor-args\/static-ctor-args\.twinproj\|win64$/,
    when: (o, t) => o.exit === 0 && t.exit === 1 && t.counts?.[0] === 1 && /TB5074/.test(t.rows?.[0] ?? "") && !!o.built && !t.built && !t.buildAttempted,
    why:
      "the compile-mode pair's difference (cmp-corpus.mjs EXPLAINED, NOTES.md 'Corpus comparison'), carried into build mode: tbbuild's IDE-driven win64 compile shows no TB5074 row, so it goes on to build and writes the exe; tblaunch reports the one TB5074 error and, as the IDE does for a project with errors, builds nothing. " +
      "On win32 the same project gives exit 1 with the same one row on both sides (a 'same' pair in the same run), and tblaunch gives the same one row on win64: the answer that differs is tbbuild's win64 compile, as in compile mode.",
  },
];

// LLVM mode's own list (step 2b). An entry of EXPLAINED_BUILD is not applied to an LLVM pair: its evidence is from plain builds. An entry here
// carries evidence from LLVM builds, in a `when` as tight as the entries above (the key, both exit codes, the way the pair came out).
export const EXPLAINED_BUILD_LLVM = [
  {
    re: /^samples\/Sample 1a\.[^|]*\|win64$/,
    when: (o, t, pr) => o.exit === 0 && t.exit === 0 && sizeStep(o, t) && o.facts.size > t.facts.size && sizeOnly(pr),
    why:
      "the entry order of the project the compiler builds, as in the plain build (EXPLAINED_BUILD, Sample 1a and 1b on win64): tbbuild reaches win64 through the IDE's target switch, after which the page loads the compiler's own in-memory project, whose entries are in the reverse of impexp's order; tblaunch loads the file, in the file's order. " +
      "Evidence from LLVM builds (phase3/2b-order-probe-run-997.log, 2b-rep-1a-1.log, 2b-rep-1a-2.log and the subset run 2b-subset-997.log): Sample 1a on win64 gives 7,557,632 bytes from tblaunch on the shipped file (3 of 3) and 7,558,144 from tbbuild (3 of 3). " +
      "tblaunch --llvm on the project packed in impexp's order (the form tbbuild stages) gives 7,557,632 in 3 of 3 builds, and on the same tree packed in the reverse order (phase3/2b-impexp-rev.mjs, impexp with one line added) 7,558,144 in 3 of 3, the builds interleaved on one install copy. " +
      "The two kept exes first differ at .data+0x18b0, where both hold a deflate blob (u32 compressed length, u32 inflated length) with an equal inflated length (239,104 bytes) and a compressed length of 55,174 in tbbuild's and 54,851 in tblaunch's, and .data's raw size is 0x3ee00 against 0x3ec00: the signature of the plain pair (NOTES-win64.md). Sample 1b is covered by its own entry below.",
  },
  {
    re: /^samples\/Sample (1b|22)\.[^|]*\|win64$/,
    when: (o, t, pr) => o.exit === 0 && t.exit === 0 && sizeStep(o, t) && o.facts.size > t.facts.size && sizeOnly(pr),
    why:
      "the entry order of the project the compiler builds, as for Sample 1a on win64 in this list: tbbuild's win64 build uses the compiler's in-memory project, whose entries are in the reverse of impexp's order (the order tbbuild stages), and tblaunch's the file's order. " +
      "The files differ in the raw size of the .data section alone (by 512 bytes; its virtual size is equal, and the file pointers of the sections after it move by 512). " +
      "Evidence (phase3/2e-repeat-1..6.log, 2b-order-probe.mjs with sample and arch arguments: 2e-order-1b-1005.log, 2e-order-22-1005.log, 4 builds of each variant on one install copy): " +
      "six repeats of the pair give each side one size every time, tbbuild's the larger (Sample 22: tbbuild 1,648,128 in 6 of 6, tblaunch 1,647,616 in 6 of 6; Sample 1b: tbbuild 7,691,264 in 5 of 5 builds that finished, tblaunch 7,690,752 in 6 of 6). " +
      "tblaunch building the project in impexp's order gives tblaunch's size (Sample 22: 1,647,616 in 4 of 4; Sample 1b: 7,690,752 in 4 of 4) and in the reverse order tbbuild's (Sample 22: 1,648,128 in 4 of 4; Sample 1b: 7,691,264 in 3 of 4, the first of the four gave 7,690,752).",
  },
  {
    re: /^samples\/Sample 6\.[^|]*\|win32$/,
    when: (o, t, pr) => o.exit === 0 && t.exit === 0 && sizeStep(o, t) && sizeOnly(pr),
    why:
      "the size of this win32 LLVM build is not repeatable, on either side: one 512-byte alignment unit, in the .data section's raw size alone (91,136 in the larger exe, 90,624 in the smaller; the virtual size and the other sections are equal). " +
      "Sample 6 win32 is 695,296 or 694,784 bytes. tbbuild, each build on a fresh cache server: 695,296 in 5 of 9 builds and 694,784 in 4 (phase3/2e-s6-cache-1005.json mode A, 2e-s6-cold6-1005.json); in the repeats of the pair (2e-repeat-1..6.log) 695,296 in 3 of 6 and 694,784 in 3. " +
      "tblaunch: 695,296 in 5 of 6 repeats and 694,784 in 1. Each side makes both sizes from one input; builds that followed a Sample 8 build on the same server gave the smaller size in 5 of 6 (2e-s6-cache-1005.json modes B and C), but the cold builds above vary as well, so the size is not a function of the cache's state alone.",
  },
  {
    re: /^samples\/Sample 16\.[^|]*\|win64$/,
    when: (o, t, pr) => o.exit === 0 && t.exit === 0 && sizeStep(o, t) && sizeOnly(pr),
    why:
      "the size of this win64 LLVM build is not repeatable, in either entry order: one 512-byte alignment unit. In 2f-full-1005 tblaunch built 172,544 bytes and tbbuild 173,056. " +
      "Built by the compiler alone, 4 times in each order (phase3/2f-order-16-1005.log, 2b-order-probe.mjs): impexp's order gave 173,056 x3 and 172,544 x1, the reverse order 172,544 x1 and 173,056 x3, so each order makes both sizes from one input.",
  },
  {
    re: /^bugs\/filed\/interface-extends-itself\//,
    when: (o, t) => o.exit === 5 && t.exit === 3 && !o.built && !t.built && /build did not start/i.test(o.message ?? "") && /no finished compile/.test(t.message ?? ""),
    why:
      "the plain build's explanation (EXPLAINED_BUILD; compile mode's, the filed report #2434), which holds in the LLVM run as well: the compiler publishes nothing after compilationStarted 00000001, so the compile never finishes and Build never starts. " +
      "tbbuild's rule, a status bar that stands still for 5 s, reads that as a clean compile and presses Build, which starts nothing for 120 s: exit 5, 'the build did not start in 120 s'. tblaunch's rule, every source has published, never holds: exit 3 at --timeout (240 s in LLVM mode), 'no finished compile within 240000 ms'. " +
      "Evidence: the pair gave those two results, on win32 and win64, in the plain run (corpus-build-1005.json), the one-lane LLVM run (corpus-build-llvm-1005.json) and the four-lane LLVM run (2d-full2-1005.json); both build logs are empty and neither side has a built file, so nothing reached code generation and LLVM is not involved.",
  },
  {
    re: /^bugs\/(?:filed\/)?static-ctor-args\/static-ctor-args\.twinproj\|win64$/,
    when: (o, t) => o.exit === 0 && t.exit === 1 && t.counts?.[0] === 1 && /TB5074/.test(t.rows?.[0] ?? "") && !!o.built && !t.built && !t.buildAttempted,
    why:
      "the plain build's explanation (EXPLAINED_BUILD; the compile-mode pair's difference, cmp-corpus.mjs EXPLAINED), which holds in the LLVM run as well: tbbuild's IDE-driven win64 compile shows no TB5074 row, so it goes on to build and writes the exe; tblaunch reports the one TB5074 error and, as the IDE does for a project with errors, builds nothing. " +
      "Evidence: in the plain run (corpus-build-1005.json), the one-lane LLVM run (corpus-build-llvm-1005.json) and the four-lane LLVM run (2d-full2-1005.json) tbbuild gave exit 0 with a clean log ([BUILD] Starting..., [LINKER] SUCCESS, a 53,248-byte exe, no rows) and tblaunch exit 1 with the same one TB5074 row ('Dog') and no build attempted; win32 of the same project is a 'same' pair in all three. The three runs agree, so the LLVM setting does not change the pair's outcome.",
  },
];

/** The oracle's log without what the IDE page writes into its console after a compiler crash (after the NATIVE EXCEPTION line). */
const withoutPageLines = (lines) => {
  const crashAt = lines.findIndex((l) => /NATIVE EXCEPTION:/.test(l));
  return crashAt < 0 ? lines : lines.filter((l, i) => i <= crashAt || !/^\[IDE\] |^restarting from MEMORY/.test(l));
};

// TRACE-MODE. tblaunch starts the compiler in it (contract 17: PreInitialize's first field 1; --no-compiler-trace turns it off),
// while the IDE turns it on only after a native exception (its page's "[IDE] auto-activated TRACE-MODE ..." lines, which
// withoutPageLines drops). The lines only TRACE-MODE writes are left out of tblaunch's log before the compare (the owner's choice,
// 2026-11-15; NOTES.md, "BETA 1042 re-check, B2"): the check of each ActiveX control's licence, anywhere in the log, and the
// compiler's thread list, after a NATIVE EXCEPTION line. A/B on BETA 1042 (tblaunch build with and without --no-compiler-trace):
// activex-control-class-variable 13 lines with it, 3 without; constantfoldable-declare-crash 12 with, 2 without.
const AX_LICENCE_LINE = /^Checking for AX licencing information for CLSID \{[0-9A-Fa-f-]{36}\}(?:\.\.\. result: .*)?$/;
const THREAD_LINE = /^(?:>>> )?thread [0-9A-F]{4}: /;
/** tblaunch's log without the lines only TRACE-MODE writes. */
export const withoutTraceLines = (lines) => {
  const crashAt = lines.findIndex((l) => /NATIVE EXCEPTION:/.test(l));
  return lines.filter((l, i) => !AX_LICENCE_LINE.test(l) && !(crashAt >= 0 && i > crashAt && THREAD_LINE.test(l)));
};
// tblaunch's failure message names the liveness rule that ended a wait (contract 6, section 5.1), which tbbuild's never does.
const LIVENESS_SUFFIX = / \(liveness rule R\d+\)$/;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const stripBom = (t) => (t.charCodeAt(0) === 0xfeff ? t.slice(1) : t);

/**
 * A tbbuild log that stops early (step 2e). tbbuild reads the DEBUG CONSOLE when its run ends, so its build log can end before the
 * last lines of the IDE's own report; tblaunch's is read later. Returns the reason text when the masked tbbuild log `b` is a strict,
 * non-empty prefix of tblaunch's `a`, ends at a line the IDE writes at the end of a build (the linker's SUCCESS line, its `Launch EXE`
 * line or the `[BUILD] Executing '<proc>'...` line), and the extra lines of `a` are only what follows such a line: the `Launch EXE`
 * line, the Executing line, and (after an Executing line) the output of the program the IDE started. Otherwise null.
 */
export function cutShortLog(a, b) {
  if (!b.length || b.length >= a.length || !b.every((l, i) => l === a[i])) return null;
  const END = [/^\[LINKER\] SUCCESS created output file /, /^\[LINKER\]\s+Launch EXE\s+Open Folder$/, /^\[BUILD\] Executing '.*'\.\.\.$/];
  if (!END.some((re) => re.test(b[b.length - 1]))) return null;
  let afterExecuting = b.some((l) => END[2].test(l));
  for (const l of a.slice(b.length)) {
    if (END[1].test(l) || END[2].test(l)) afterExecuting ||= END[2].test(l);
    else if (!afterExecuting) return null;
  }
  return `build log cut short: tbbuild's ends after line ${b.length} of tblaunch's ${a.length} (${JSON.stringify(b[b.length - 1].slice(0, 60))}), the rest is ${a.slice(b.length).map((l) => JSON.stringify(l.slice(0, 40))).join(", ")}`;
}

// The explanation of that case, in both modes' lists. Everything else in the pair is equal (the only problem is the cut-short log).
const CUT_SHORT_LOG = {
  re: /./,
  when: (o, t, pr) => o.exit === 0 && t.exit === 0 && pr.length > 0 && pr.every((p) => /^build log cut short/.test(p)),
  why:
    "tbbuild's captured build log stops early: it reads the DEBUG CONSOLE when its run ends, and the IDE writes the last lines of the build report (the linker's 'Launch EXE' line, the 'Executing' line, the started program's own output) a little later, which tblaunch's later read includes. " +
    "Both sides' log is the same up to where tbbuild's ends, the exit codes, rows and built files agree, and the lines tblaunch has beyond it are only those closing lines. Evidence (phase3/2e-rejudge-1005.log): the same pair has the full log from tbbuild in other runs " +
    "(shift-nonintegral win32: the full 7 lines in 2d-full2-1005.json, 6 in corpus-build-llvm-1005.json; form-event-error-continues win64: 5 or 6 lines in the plain run, 4 in both LLVM runs against tblaunch's 5, whose last line is the program's 'built').",
};

export function compareBuild(it, o, t, llvm) {
  const problems = [];
  if (t.exit !== o.exit) problems.push(`exit ${t.exit} vs tbbuild ${o.exit}`);
  else if (t.jsonExit != null && t.jsonExit !== t.exit) problems.push(`tblaunch's JSON exit ${t.jsonExit} vs its process exit ${t.exit}`);
  const clean = (x) => x === 0 || x === 1 || x === 5;
  if (clean(o.exit) && clean(t.exit) && o.counts && t.counts && (o.exit <= 1 && t.exit <= 1 ? true : o.exit === 5 && t.exit === 5)) {
    if (!same(t.counts, o.counts)) problems.push(`counts ${JSON.stringify(t.counts)} vs tbbuild ${JSON.stringify(o.counts)}`);
    if (!same(t.rows, o.rows)) {
      const a = t.rows ?? [];
      const b = o.rows ?? [];
      let i = 0;
      while (i < a.length && i < b.length && a[i] === b[i]) i++;
      problems.push(`rows differ at ${i} (${a.length} vs tbbuild ${b.length}): ${JSON.stringify(a[i])} vs ${JSON.stringify(b[i])}`);
    }
  }
  if (t.exit === o.exit && clean(o.exit)) {
    if (o.exit === 0) {
      if (!o.facts) problems.push(`tbbuild's built file did not exist when its run ended: ${o.built}`);
      if (!t.facts) problems.push(`tblaunch's built file does not exist: ${t.built}`);
      if (o.facts && t.facts) problems.push(...compareFacts(o.facts, t.facts));
      if (t.builtUnderOut === false) problems.push(`tblaunch built outside --out: ${t.built}`);
      if (!t.buildPush) problems.push("no root push 236 (build complete) was seen");
    }
    if (o.buildLog && t.buildLog) {
      const a = maskedLog(withoutTraceLines(t.buildLog));
      const b = withoutPageLines(maskedLog(o.buildLog));
      const diffs = [];
      for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) diffs.push(`[${i}] tblaunch ${JSON.stringify(a[i])} / tbbuild ${JSON.stringify(b[i])}`);
      const cut = o.exit === 0 && t.exit === 0 ? cutShortLog(a, b) : null;
      if (cut) problems.push(cut);
      else if (diffs.length) problems.push(`build log: ${diffs.length} line(s) differ after masking (${a.length} vs tbbuild ${b.length} lines): ${diffs.slice(0, 6).join(" | ")}`);
    } else if (o.exit !== 1 && (!!o.buildLog !== !!t.buildLog)) problems.push(`build log: tblaunch ${t.buildLog ? "has one" : "none"}, tbbuild ${o.buildLog ? "has one" : "none"}`);
    if (o.exit === 1 && (t.buildAttempted || t.built || (t.buildLog ?? []).length || o.built || (o.buildLog ?? []).length)) problems.push("a build was attempted for a project with errors");
    if (o.exit === 5) {
      const ma = (maskedLog([t.message ?? ""])[0] ?? "").replace(LIVENESS_SUFFIX, "");
      const mb = maskedLog([o.message ?? ""])[0] ?? "";
      // tblaunch's message is the compiler's lines before `[BUILD] failed`, joined with " | "; tbbuild's is one line
      if (!(ma === mb || mb === "[BUILD] failed" || ma.split(" | ").includes(mb))) problems.push(`exit 5 message ${JSON.stringify(ma)} vs tbbuild ${JSON.stringify(mb)}`);
    }
  }
  if (t.leftover?.length) problems.push(`leftover ${JSON.stringify(t.leftover)}`);
  if (t.dialogs?.length) problems.push(`dialogs ${JSON.stringify(t.dialogs)}`);
  if (o.sha1After !== o.sha1Before) problems.push("tbbuild changed the project file it was given");
  if (t.sha1After !== it.sha) problems.push("tblaunch changed the project file");
  return problems;
}

/**
 * --baseline (step 3): tblaunch's new record `t` against the tblaunch record `b` of a saved run of the same mode. Compared: the exit and
 * the JSON exit, the counts, the rows, the message, the masked build log, the built file's facts (name, size, pe-flags; a package's
 * entries) and whether push 236 was seen, then the leftover and dialog lists and the project file's sha1. Times are not compared.
 */
export function compareBaseline(it, b, t) {
  const problems = [];
  const brows = b.rowList ?? b.rows ?? null;
  if (t.exit !== b.exit) problems.push(`exit ${t.exit} vs baseline ${b.exit}`);
  else if (t.jsonExit !== b.jsonExit) problems.push(`JSON exit ${t.jsonExit} vs baseline ${b.jsonExit}`);
  if (!same(t.counts, b.counts)) problems.push(`counts ${JSON.stringify(t.counts)} vs baseline ${JSON.stringify(b.counts)}`);
  if (!same(t.rows ?? null, brows)) problems.push(`rows differ (${t.rows?.length ?? "-"} vs baseline ${brows?.length ?? "-"}): ${JSON.stringify(t.rows?.[0])} vs ${JSON.stringify(brows?.[0])}`);
  const ma = maskedLog([t.message ?? ""])[0] ?? "";
  const mb = maskedLog([b.message ?? ""])[0] ?? "";
  if (ma !== mb) problems.push(`message ${JSON.stringify(ma.slice(0, 200))} vs baseline ${JSON.stringify(mb.slice(0, 200))}`);
  if (!b.facts !== !t.facts) problems.push(`built file: ${t.facts ? "now there is one" : "none now"}, baseline ${b.facts ? "had one" : "none"}`);
  else if (b.facts && t.facts) problems.push(...compareFacts(b.facts, t.facts));
  if ((b.buildPush ?? null) !== (t.buildPush ?? null)) problems.push(`push 236 seen ${t.buildPush} vs baseline ${b.buildPush}`);
  const a = maskedLog(t.buildLog);
  const c = maskedLog(b.buildLog);
  if (!same(a, c)) {
    if (c.length && c.length < a.length && c.every((l, i) => l === a[i])) problems.push(`build log longer: the saved one ends after line ${c.length} of ${a.length}`);
    else {
      const diffs = [];
      for (let i = 0; i < Math.max(a.length, c.length); i++) if (a[i] !== c[i]) diffs.push(`[${i}] now ${JSON.stringify(a[i])} / baseline ${JSON.stringify(c[i])}`);
      problems.push(`build log: ${diffs.length} line(s) differ after masking (${a.length} vs baseline ${c.length} lines): ${diffs.slice(0, 6).join(" | ")}`);
    }
  }
  if (t.leftover?.length) problems.push(`leftover ${JSON.stringify(t.leftover)}`);
  if (t.dialogs?.length) problems.push(`dialogs ${JSON.stringify(t.dialogs)}`);
  if (t.sha1After !== it.sha) problems.push("tblaunch changed the project file");
  return problems;
}

/** What a --baseline difference may be: a size step in a build an EXPLAINED entry calls not repeatable, or a longer log (the saved one stopped early). */
export function baselineWhy(key, b, t, problems, llvm) {
  if (!problems.length) return undefined;
  if (problems.every((p) => /^(built size|pe-flags differ)/.test(p)) && sizeStep(b, t)) {
    const e = (llvm ? EXPLAINED_BUILD_LLVM : EXPLAINED_BUILD).find((x) => x.re.test(key) && /not repeatable/.test(x.why));
    if (e) return `a one-unit (512-byte) size step in a build that an entry of the explained list calls not repeatable: ${e.why.slice(0, 160)}`;
  }
  if (problems.every((p) => /^build log longer/.test(p))) return "the saved build log stopped early (tbbuild-era cut-short read or an earlier tblaunch); this log is longer and equal up to where the saved one ends";
  return undefined;
}

/** The explanation of a judged pair, from the mode's own list (the cut-short-log entry is last in both). */
export const explanationOf = (key, o, t, problems, llvm) => [...(llvm ? EXPLAINED_BUILD_LLVM : EXPLAINED_BUILD), CUT_SHORT_LOG].find((e) => e.re.test(key) && (!e.when || e.when(o, t, problems)))?.why;

export async function runBuildMode(ctx) {
  const { values, ide, tblaunchSha, docsHead, work, tbPort, runStart, collect, sha1 } = ctx;
  let items = ctx.items; // with --part, cut down to the part once each project's type is known
  // --llvm: by default several lanes against one cache server the harness starts; --llvm-one-lane: one tbbuild job and one tblaunch lane,
  // whatever --tb-jobs and --tl-jobs said (see the header)
  const llvm = !!values.llvm;
  const oneLane = llvm && !!values["llvm-one-lane"];
  // plain mode too: a project can turn LLVM on in its own source ([CompilerOptions], as llvm-error-not-passed-to-caller does), and then
  // each lane's compiler would start a server in its lane's job, which ends with that lane (4a: "LLVM cache process has terminated abruptly")
  // Plain mode (2026-10-18, the user, after r28a and r31a stopped on other sessions' servers): no server of the run's own
  // and no guard; the run holds a lease on the machine's cache server (tools/llvm-cache) and uses whatever is registered.
  // --llvm keeps its own server and the strict guard, for a quiet machine.
  const shared = llvm && !oneLane;
  const leased = !llvm;
  const tbJobs = oneLane ? 1 : ctx.tbJobs;
  const tlJobs = oneLane ? 1 : ctx.tlJobs;
  // 2026-10-18 (the owner: tblaunch's limits are seconds): --timeout has no default in cmp-corpus.mjs. Unless given, tblaunch's own
  // compile and build limits apply, and tbbuild's own; both were passed 60 s (240 s with --llvm) before.
  const tbbuildTimeoutArgs = values.timeout === undefined ? [] : ["--timeout", values.timeout];
  const tblaunchTimeoutArgs = values.timeout === undefined ? [] : ["--timeout", values.timeout, "--build-timeout", values.timeout];
  const tbbuildJs = path.join(DOCS, "scripts", "tbbuild.mjs");
  const keptRoot = path.join(os.tmpdir(), llvm ? "lr-p3c-built-llvm" : "lr-p3c-built");
  mkdirSync(keptRoot, { recursive: true });
  const nLanes = Math.max(tbJobs, tlJobs);
  const timingRe = new RegExp(values["timing-only"] ?? "^samples\\/.*\\|win32$", "i");
  console.log(`build mode${llvm ? " --llvm" : ""}: tbbuild --build${llvm ? " --llvm" : ""} --json on ${tbJobs} lane(s) (ports ${tbPort}-${tbPort + tbJobs - 1}), tblaunch build${llvm ? " --llvm" : ""} --json --no-register --no-cache-server --out <lane folder> on ${tlJobs} lane(s); built files kept under ${keptRoot}`);
  if (shared) {
    console.log(
      `${llvm ? "LLVM" : "plain (for the projects that turn LLVM on in their own source)"}, one cache server started by this run (--threads=${ctx.cacheThreads} --keepalive=1 --cache=1, its own install copy and job), ${tbJobs} tbbuild job(s) and ${tlJobs} tblaunch lane(s) against it; the tbbuild phase and the tblaunch phase never overlap; ` +
        `the cache servers are listed before every build: exactly one must run and it must be this run's (a foreign one, a second one or none stops the run with exit 2)${llvm ? "; no timing pass (the verdict pass's times are the figures)" : ""}`,
    );
  } else if (oneLane) {
    console.log(
      `LLVM --llvm-one-lane: ONE tbbuild job and ONE tblaunch lane, whatever --tb-jobs (${ctx.tbJobs}) and --tl-jobs (${ctx.tlJobs}) say; the tbbuild phase and the tblaunch phase never overlap and every build runs alone (the LLVM cache server is shared machine-wide and ends with the lane that started it); ` +
        "the cache servers (twinBASIC_win64.exe --cache=1) are listed before every build: one not from this run's install copies stops the run with exit 2 (named, not used, not ended), one of the run's own left running is reported and ended by pid; no timing pass (the verdict pass's times are the figures)",
    );
  } else {
    console.log("plain (for the projects that turn LLVM on in their own source): the run holds a lease on the machine's LLVM cache server (tools/llvm-cache) and uses whatever server is registered; no server of its own, no guard");
  }

  // ---- the oracle cache: per IDE, and per mode (the compile entries are { results } beside this one's { build: { results } }, and LLVM's { buildLlvm: { results } })
  let cacheFile = existsSync(values.cache) ? JSON.parse(readFileSync(values.cache, "utf8")) : { ides: {} };
  if (!cacheFile.ides) cacheFile = { ides: { [cacheFile.ide]: { results: cacheFile.results } } };
  const ideEntry = (cacheFile.ides[path.resolve(ide)] ??= { results: {} });
  const cache = llvm ? (ideEntry.buildLlvm ??= { results: {} }) : (ideEntry.build ??= { results: {} });
  const saveCache = () => writeJsonAtomic(values.cache, cacheFile);

  // ---- the projects: what each is, which need the registration guard, which are not built
  const inspected = new Map();
  let nUnpack = 0;
  const inspect = (file) => {
    if (inspected.has(file)) return inspected.get(file);
    const dir = path.join(work, "unpacked", String(nUnpack++));
    let info;
    try {
      unpackProject(file, dir);
      info = { dir, settings: JSON.parse(stripBom(readFileSync(path.join(dir, "Settings"), "utf8"))) };
    } catch (e) {
      info = { dir: null, settings: null, error: String(e.message).split("\n")[0].slice(0, 200) };
    }
    inspected.set(file, info);
    return info;
  };
  const copies = new Map();
  /** A copy of the project with project.dllRegisterAfterBuild false, packed by the docs repo's own functions and read back. */
  const noRegisterCopy = (file) => {
    if (copies.has(file)) return copies.get(file);
    const dir = path.join(work, "noreg", String(copies.size));
    const tree = path.join(dir, "tree");
    mkdirSync(dir, { recursive: true });
    unpackProject(file, tree);
    const sf = path.join(tree, "Settings");
    const s = JSON.parse(stripBom(readFileSync(sf, "utf8")));
    s["project.dllRegisterAfterBuild"] = false;
    writeFileSync(sf, JSON.stringify(s, null, "\t"), "utf8");
    const out = path.join(dir, path.basename(file));
    packTree(out, tree);
    const chk = path.join(dir, "check");
    unpackProject(out, chk);
    if (JSON.parse(stripBom(readFileSync(path.join(chk, "Settings"), "utf8")))["project.dllRegisterAfterBuild"] !== false) {
      throw new Error(`the no-register copy of ${file} does not hold project.dllRegisterAfterBuild false: tbbuild is not given it`);
    }
    copies.set(file, out);
    return out;
  };
  const plainPart = values.part && values.part !== "guarded" ? values.part.split("/").map(Number) : null;
  const names = { projNames: new Set(), progIds: new Set() };
  const hist = {};
  for (const it of items) {
    const info = inspect(it.file);
    it.unreadable = info.error ?? null;
    it.buildType = info.settings?.["project.buildType"] ?? null;
    hist[it.buildType ?? "(not readable)"] = (hist[it.buildType ?? "(not readable)"] ?? 0) + 1;
    it.needsReg = /activex|\bdll\b|ocx|control/i.test(String(it.buildType ?? ""));
    if (it.needsReg) {
      if (info.settings["project.dllRegisterLocalMachine"] === true) it.skip = "project.dllRegisterLocalMachine is true: not built on either side";
      else {
        if (!plainPart) it.bbFile = noRegisterCopy(it.file);
        const pn = String(info.settings["project.name"] ?? "");
        names.projNames.add(pn.toLowerCase());
        for (const p of progIdsOf(info.dir, pn)) names.progIds.add(p.toLowerCase());
      }
    }
  }
  const corpusKeys = items.map((it) => it.key);
  if (values.part) {
    items = items.filter((it) => it.needsReg === !plainPart);
    if (plainPart) items = items.filter((_, i) => i % plainPart[1] === plainPart[0] - 1);
    console.log(`part ${values.part}: ${items.length} of the ${corpusKeys.length} pairs`);
  }
  const runnable = items.filter((it) => !it.skip);
  const par = runnable.filter((it) => !it.needsReg);
  const regItems = runnable.filter((it) => it.needsReg);
  console.log(`project types over the ${corpusKeys.length} pairs: ${JSON.stringify(hist)}`);
  console.log(`${par.length} pairs run in parallel; ${regItems.length} need the registration guard (one at a time, last): ${regItems.map((i) => `${i.key} [${i.buildType}]`).join("; ") || "none"}`);
  for (const it of items.filter((i) => i.skip)) console.log(`NOT BUILT ${it.key}: ${it.skip}`);
  console.log(`ProgID candidates of the guarded projects: ${[...names.progIds].join(", ") || "none"}`);

  // ---- the oracle's cached answers, or the ones to fetch
  const oracle = {};
  const needOracle = new Set();
  // --baseline <saved results JSON> (step 3): tblaunch only, judged against that run's tblaunch records; no oracle is read or run
  const baseline = values.baseline ? JSON.parse(readFileSync(path.resolve(LR, values.baseline), "utf8")) : null;
  if (baseline && baseline.mode !== (llvm ? "build-llvm" : "build")) {
    console.error(`--baseline ${values.baseline} is a ${baseline.mode} run, this is a ${llvm ? "build-llvm" : "build"} run`);
    return 2;
  }
  const baseByKey = new Map((baseline?.report ?? []).map((r) => [r.key, r.tblaunch]));
  if (baseline) console.log(`baseline mode: tblaunch only, against the tblaunch records of ${values.baseline} (${baseByKey.size} pairs, ${baseline.ide}, tblaunch ${baseline.tblaunchSha?.slice?.(0, 8) ?? "?"}); no tbbuild runs`);
  if (!baseline && !Object.keys(cache.results).length && !values["refresh-oracle"]) {
    // No answers at all for this IDE and mode: running tbbuild --build over the corpus is a decision, never a default.
    console.error(`${values.cache} ${existsSync(values.cache) ? "has no build-mode oracle results for" : "does not exist; it has none for"} ${ide}${llvm ? " (--llvm)" : ""}. Making them needs tbbuild --build runs over the corpus (an IDE for each project), which the user must approve: then run again with --refresh-oracle (or name a cache that has them with --cache, or a --baseline).`);
    return 2;
  }
  for (const it of runnable) {
    if (baseline) continue;
    const c = cache.results[it.key];
    // a cached answer is used only while the built file it kept is still there with the sha1 recorded (a later run of the same pair replaces it)
    const keptOk = !c?.kept || (existsSync(c.kept.path) && sha1(c.kept.path) === c.kept.sha1);
    if (c && c.sha === it.sha && !values["refresh-oracle"] && keptOk) oracle[it.key] = c;
    else if (values["skip-oracle"]) {
      console.error(`no cached build-mode oracle result for ${it.key}`);
      return 2;
    } else needOracle.add(it.key);
  }
  console.log(`tbbuild --build: ${needOracle.size} to run, ${runnable.length - needOracle.size} cached`);

  const lanes = makeLanes(ide, values["work-name"], process.pid, nLanes);
  const scratchFor = (tag) => path.join(work, "pkg", tag);
  const launch = {};
  let harnessError = null;
  let stopped = null;
  let nStray = 0;

  // ---- --llvm: the cache servers. Listed before EVERY build, on both sides (guardCache: a server not from this run's install copies stops
  // the run with exit 2, named, never used, never ended). One of the run's own that is found there was left running by the build before.
  // (--llvm, shared server: the root of the server's own install copy joins the lanes' roots, so that a server of the run's own is told from a foreign one)
  const srvRoot = path.join(os.tmpdir(), `${values["work-name"]}-srv-${process.pid}`);
  const llvmRoots = [...lanes.map((l) => l.root), ...(shared ? [srvRoot] : [])];
  let nGuards = 0;
  let lastLabel = "the start of the run";
  const cacheLeft = [];
  let foreignAtEnd = [];

  // ---- --llvm, shared server (step 2d): the harness's one cache server. { handle, launchPid, pid, ended } once started.
  let server = null;
  let guardStop = null;
  const guardPids = new Set();
  const fmtServers = (xs) => xs.map((p) => `pid ${p.pid}, parent ${p.ppid}, ${p.exe || "(image path unreadable)"}`).join("; ");
  // a process.exit anywhere (a guard, a harness failure, Ctrl+C) must not leave the server running: ended by pid, before dropAll removes its copy
  process.prependListener("exit", () => {
    if (!server || server.ended) return;
    for (const p of [server.pid, server.launchPid]) {
      if (!p) continue;
      try {
        process.kill(p);
      } catch {}
    }
  });
  /** The LLVM cache pipes that exist (a directory listing of \\.\pipe\, read-only). */
  const llvmPipes = async () => {
    const { out } = await ps(`[System.IO.Directory]::GetFiles('\\\\.\\pipe\\') | Where-Object { $_ -like '*LLVMCache*' }`);
    return out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  };
  /** Ends the harness's server by pid, then checks that no cache server and nothing under the server's copy is left. */
  async function endSharedServer() {
    if (server && !server.ended) {
      server.ended = true;
      const pids = [...new Set([server.pid, server.launchPid].filter(Boolean))];
      await killPids(pids);
      const alive = await waitEnded(pids, 10);
      if (alive.length) {
        console.log(`the harness's cache server is STILL RUNNING 10 s after it was ended by pid: ${alive.join(", ")}`);
        nStray += alive.length;
      } else {
        await server.handle.finished;
        console.log(`the harness's cache server (pid ${server.pid ?? "?"}) was ended by pid`);
      }
    }
    const left = await cacheServers();
    const mine = left.filter((p) => isMine(p, llvmRoots));
    foreignAtEnd = left.filter((p) => !isMine(p, llvmRoots));
    if (mine.length) {
      console.log(`CACHE SERVER of this run still listed after the harness's was ended, ended by pid: ${fmtServers(mine)}`);
      await killPids(mine.map((p) => p.pid));
      nStray += mine.length;
    }
    for (const p of foreignAtEnd) console.log(`FOREIGN CACHE SERVER at the end of the run: ${fmtServers([p])}. Not used and not ended.`);
    const under = await processesUnder(srvRoot);
    if (under.length) {
      console.log(`LEFT RUNNING under the server's install copy, ended by pid: ${under.map((p) => `${p.pid} ${p.name}`).join(", ")}`);
      await killPids(under.map((p) => p.pid));
      nStray += under.length;
    }
  }
  /** Exit code 0 started, else the code to return (2). */
  async function startSharedServer() {
    const pre = await cacheServers();
    if (pre.length) {
      console.error(`STOP before the start of the run: a cache server (twinBASIC_win64.exe --cache=1) is already running: ${fmtServers(pre)}. Not used and not ended.`);
      foreignAtEnd = pre;
      return 2;
    }
    const srvIde = makeCopy(ide, `${values["work-name"]}-srv-${process.pid}`); // nested: <srvRoot>\<install name>\
    const srvExe = path.join(path.dirname(srvIde), "bin", "twinBASIC_win64.exe");
    const srvTmp = path.join(work, "srvtmp");
    mkdirSync(srvTmp, { recursive: true });
    const handle = await launchOnDesktop({ exe: srvExe, args: [`--threads=${ctx.cacheThreads}`, "--keepalive=1", "--cache=1"], tag: `${values["work-name"]}-srv-${process.pid}`, job: true, env: { ...process.env, TEMP: srvTmp, TMP: srvTmp }, dialogs: "close" });
    server = { handle, launchPid: handle.pid, pid: null, ended: false };
    await new Promise((r) => setTimeout(r, 3000)); // ONE timer: the registration pipe must exist before a compiler connects, or the compiler starts a server of its own
    const names = await llvmPipes();
    const listed = await cacheServers();
    if (!names.some((n) => /LLVMCache\.Registration\.v\d+$/.test(n)) || listed.length !== 1 || !isMine(listed[0], [srvRoot])) {
      console.error(`STOP: the harness's cache server is not up 3 s after its start (pipes: ${names.join(", ") || "none"}; cache servers listed: ${listed.length ? fmtServers(listed) : "none"}).`);
      if (listed.length && !listed.every((p) => isMine(p, [srvRoot]))) foreignAtEnd = listed.filter((p) => !isMine(p, [srvRoot]));
      await endSharedServer();
      return 2;
    }
    server.pid = listed[0].pid;
    guardPids.add(server.pid);
    console.log(`the harness's cache server: pid ${server.pid} (launch pid ${server.launchPid}), --threads=${ctx.cacheThreads} --keepalive=1 --cache=1, registration pipe ${names.join(", ")}`);
    return 0;
  }
  /** Before every LLVM build (shared server): exactly one cache server must be listed, and it is the harness's. Throws, naming what was found. */
  async function sharedGuard(label) {
    const all = await cacheServers();
    if (all.length === 1 && all[0].pid === server.pid && isMine(all[0], [srvRoot])) return;
    const foreign = all.filter((p) => p.pid !== server.pid);
    const ours = all.some((p) => p.pid === server.pid);
    const why = !ours ? `the harness's own cache server (pid ${server.pid}) is gone` : `a second cache server runs beside the harness's (pid ${server.pid})`;
    const msg = `STOP before ${label}: ${why}${foreign.length ? `; foreign: ${fmtServers(foreign)}` : ""}. Listed: ${all.length ? fmtServers(all) : "none"}. No build starts.`;
    if (!guardStop) {
      guardStop = msg;
      console.error(msg);
      if (foreign.length) foreignAtEnd = foreign;
    }
    throw new Error(guardStop);
  }
  /**
   * A fresh server, so that the next side's first build of each project is cold, as every build was in the one-lane mode: without it
   * tblaunch's pass would build from the cache tbbuild's pass filled (the main session, 2026-10-12, after the 2d subset).
   */
  async function freshSharedServer(label) {
    if (!shared) return;
    await endSharedServer();
    server = null;
    const code = await startSharedServer();
    if (code) throw new Error(`the harness's cache server could not be started again ${label}`);
    console.log(`  a fresh cache server ${label}: pid ${server.pid}`);
  }
  if (shared) {
    const code = await startSharedServer();
    if (code) return code;
  }
  const lease = leased ? await takeCacheLease({ ide, threads: ctx.cacheThreads, tag: "corpus-build-mode" }) : null;
  async function endOwnCacheServers(mine, where) {
    if (!mine.length) return;
    const alive = await waitEnded(mine.map((p) => p.pid), 5);
    for (const p of mine) {
      const up = alive.includes(p.pid);
      cacheLeft.push({ where, pid: p.pid, ppid: p.ppid, runningAfter5s: up });
      console.log(`CACHE SERVER of this run found ${where}: pid ${p.pid}, parent ${p.ppid}; ${up ? "still running 5 s later, ended by pid" : "gone within 5 s of the listing (not a stray)"}`);
    }
    if (alive.length) {
      await killPids(alive);
      nStray += alive.length;
    }
  }
  async function llvmGuard(label) {
    if (!llvm && !shared) return;
    nGuards++;
    if (shared) return sharedGuard(label);
    const mine = await guardCache(label, llvmRoots);
    await endOwnCacheServers(mine, `before ${label}, left by ${lastLabel}`);
    lastLabel = label;
  }
  if (!shared) await llvmGuard("the start of the run"); // shared: startSharedServer has just checked that the harness's server is the only one

  async function checkLeftovers(label) {
    let n = 0;
    for (const lane of lanes) {
      const left = await processesUnder(lane.root);
      if (left.length) {
        console.log(`LEFT RUNNING (${label}) under lane ${lane.i}'s install copy, ended by pid: ${left.map((p) => `${p.pid} ${p.name}`).join(", ")}`);
        await killPids(left.map((p) => p.pid));
        n++;
      }
    }
    return n;
  }

  // ---- the registry guard
  const classify = makeClassifier(names);
  const regDir = path.join(work, "reg");
  let regSeq = 0;
  const regLog = { before: null, checks: [], end: null, stopped: null };
  const keyText = (kc) => REG_KEYS.map((k) => `${k.id} ${kc[k.id]?.[0]} -> ${kc[k.id]?.[1]}`).join(", ");
  const regFirst = exportSet(regDir, regSeq++, "before the run");
  let regLast = regFirst;
  regLog.before = { exportMs: Math.round(regFirst.ms) };
  console.log(`registry export before the run: ${(regFirst.ms / 1000).toFixed(1)} s`);
  /** Exports again and compares with `from` (the last export, or the first for the whole run). True when something a registration touches differs. */
  // Which registration keys are this run's (the user, 2026-10-18, after r31c stopped on another session's test DLL): a
  // changed key under Classes\CLSID, TypeLib, Interface, AppID, Record or Component Categories is the run's only when its
  // GUID group (all its changed keys together) holds a path under one of the run's own folders or names a ProgID or project
  // of the corpus, or, for an Interface, names a TypeLib GUID that is the run's. Any other is "foreign": printed, never a stop.
  // A key named like a ProgID of a project, and the VBA and Office keys, stay protected as before.
  const ownRoots = [work, keptRoot, ...lanes.flatMap((l) => [l.root, l.tmp])].map((p) => path.resolve(p).toLowerCase());
  const ownNames = [...names.progIds, ...[...names.projNames].filter(Boolean).map((p) => `${p.toLowerCase()}.`)];
  const regText = (d) => JSON.stringify([d.before, d.after]).toLowerCase().replace(/\\\\\\\\/g, "\\").replace(/\\\\/g, "\\");
  function attributeRegistration(diffs) {
    const groupOf = (d) => {
      const m = /^hkey_current_user\\software\\classes\\(?:wow6432node\\)?(clsid|typelib|interface|appid|record|component categories)\\([^\\]+)/i.exec(d.key);
      return m ? `${m[1].toLowerCase()}\\${m[2].toLowerCase()}` : null;
    };
    const groups = new Map();
    for (const d of diffs) {
      if (!d.category.startsWith("protected (Classes\\")) continue;
      const g = groupOf(d);
      if (!g) continue;
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(d);
    }
    const ours = new Set();
    for (const [g, ds] of groups) {
      const text = ds.map(regText).join(" ");
      if (ownRoots.some((r) => text.includes(r)) || ownNames.some((n) => text.includes(n))) ours.add(g);
    }
    for (const [g, ds] of groups) {
      if (ours.has(g) || !g.startsWith("interface\\")) continue;
      const text = ds.map(regText).join(" ");
      if ([...ours].some((o) => o.startsWith("typelib\\") && text.includes(o.slice("typelib\\".length)))) ours.add(g);
    }
    for (const [g, ds] of groups) if (!ours.has(g)) for (const d of ds) d.category = `foreign (${d.category.slice("protected (".length, -1)}: names no folder, ProgID or type library of this run)`;
  }
  async function regCompare(label, from, whole) {
    const next = exportSet(regDir, regSeq++, label);
    const { keyCounts, diffs } = await diffSets(from, next, classify);
    attributeRegistration(diffs);
    const foreign = diffs.filter((d) => d.category.startsWith("foreign"));
    for (const d of foreign) console.log(`    FOREIGN ${d.kind} ${d.key} [${d.category}]`);
    const prot = diffs.filter((d) => d.category !== "noise" && !d.category.startsWith("foreign"));
    const noise = diffs.filter((d) => d.category === "noise");
    const rec = { label, exportMs: Math.round(next.ms), keyCounts, differ: diffs.length, protectedCount: prot.length, protectedDiffs: prot, noiseCount: noise.length, noiseKeys: noise.slice(0, 40).map((d) => [d.kind, d.key]) };
    console.log(`  registry ${label}: ${keyText(keyCounts)}; ${diffs.length} key(s) differ: ${prot.length} under what a registration touches, ${noise.length} noise (export ${(next.ms / 1000).toFixed(1)} s)`);
    for (const d of noise.slice(0, 5)) console.log(`    noise ${d.kind} ${d.key}`);
    if (whole) regLog.end = rec;
    else regLog.checks.push(rec);
    if (prot.length) {
      regLog.stopped = rec;
      for (const d of prot) console.log(`  PROTECTED ${d.kind} ${d.key} [${d.category}]\n    before ${JSON.stringify(d.before)}\n    after  ${JSON.stringify(d.after)}`);
      console.log("REGISTRY STOP: nothing was deleted, imported or repaired in the registry. The differing keys are above.");
      return true;
    }
    if (!whole) {
      if (regLast !== regFirst) dropSet(regLast);
      regLast = next;
    } else dropSet(next);
    return false;
  }

  // ---- the two sides' runs
  async function oracleRun(it, lane) {
    await llvmGuard(`tbbuild --build --llvm ${it.key}`);
    const file = it.bbFile ?? it.file;
    const before = sha1(file);
    const env = { ...process.env, ...lane.env, TB_IDE: lane.exe };
    delete env.TBBUILD_SHOW;
    const args = [tbbuildJs, file, "--build", ...(llvm ? ["--llvm"] : []), "--json", "--port", String(tbPort + lane.i), "--arch", it.arch, ...tbbuildTimeoutArgs, "--ide", lane.exe];
    const t0 = performance.now();
    const r = await collect(process.execPath, args, { cwd: DOCS, env });
    const ms = performance.now() - t0;
    let j = null;
    try {
      j = JSON.parse(r.out);
    } catch {}
    const built = j?.built ?? null;
    let facts = null;
    let kept = null;
    if (built && existsSync(built)) {
      const dest = keepFile(keptRoot, it.key, "tbbuild", built);
      facts = builtFacts(dest, scratchFor(`bb-${lane.i}`));
      kept = { path: dest, sha1: facts.sha1, size: facts.size };
    }
    const errText = r.err.trim();
    return {
      sha: it.sha,
      docsHead,
      mode: llvm ? "build-llvm" : "build",
      exit: r.code,
      ms,
      jobs: tbJobs,
      usedCopy: !!it.bbFile,
      counts: j ? [j.errors, j.warnings, j.hints, j.infos] : null,
      rows: j?.diagnostics ?? null,
      openedIn: j?.openedIn ?? null,
      dialogs: j?.dialogs ?? [],
      built,
      facts,
      kept,
      buildLog: j?.buildLog ?? null,
      message: errText.split(/\r?\n/)[0]?.slice(0, 500) ?? "",
      stderr: errText.split("\n").slice(-3).join(" | ").slice(0, 500),
      sha1Before: before,
      sha1After: sha1(file),
    };
  }

  async function tblaunchRun(it, lane, { keep = true, tag = "b" } = {}) {
    const outDir = path.join(lane.tmp, keep ? "out" : "out-timing", pairDir(it.key));
    mkdirSync(path.dirname(outDir), { recursive: true });
    rmSync(outDir, { recursive: true, force: true });
    await llvmGuard(`tblaunch build --llvm ${it.key}`);
    const w0 = performance.now();
    // --no-cache-server (2026-10-18): the harness owns the one cache server; tblaunch's own CacheServer.Ensure starts a
    // --keepalive=0 server outside the lane's job when it finds none registered, which the guards count as foreign (r27a stopped at guarded pair 1)
    const r = await runTblaunch(["build", it.file, "--arch", it.arch, "--out", outDir, "--no-register", "--no-cache-server", ...(llvm ? ["--llvm"] : []), "--json", "--ide", lane.exe, ...tblaunchTimeoutArgs], { tag: `${tag}${lane.i}`, env: lane.env });
    const wall = performance.now() - w0;
    let run = null;
    try {
      run = JSON.parse(r.stdout).runs[0];
    } catch {}
    const built = run?.built ?? null;
    let facts = null;
    let kept = null;
    if (keep && built && existsSync(built)) {
      const dest = keepFile(keptRoot, it.key, "tblaunch", built);
      facts = builtFacts(dest, scratchFor(`tl-${lane.i}`));
      kept = { path: dest, sha1: facts.sha1, size: facts.size };
    }
    return {
      exit: r.code,
      lane: lane.i,
      wall,
      jsonExit: run?.exit ?? null,
      counts: run?.counts ?? null,
      rows: run?.rows ?? null,
      message: run?.message ?? null,
      notes: run?.notes ?? [],
      leftover: run?.leftover ?? [],
      built,
      builtUnderOut: built ? path.resolve(built).toLowerCase().startsWith(`${path.resolve(outDir).toLowerCase()}${path.sep}`) : null,
      builtSize: built && existsSync(built) ? statSync(built).size : null,
      buildPath: run?.buildPath ?? null,
      buildLog: run?.buildLog ?? null,
      buildAttempted: run?.buildAttempted ?? null,
      buildReply: run?.buildReply ?? null,
      buildPush: run?.buildPush ?? null,
      buildMs: run?.buildMs ?? null,
      failed: run?.failed ?? null,
      facts,
      kept,
      stderr: r.stderr.slice(0, 500),
      stdoutHead: run ? "" : r.stdout.slice(0, 300),
      dialogs: r.dialogs ?? [],
      sha1After: sha1(it.file),
    };
  }

  const logOracle = (n, total, r, it) => console.log(`  tbbuild ${String(n).padStart(3)}/${total} exit ${r.exit} ${(r.ms / 1000).toFixed(1).padStart(5)} s  ${it.key}`);
  const logTblaunch = (n, total, r, it) => console.log(`  tblaunch ${String(n).padStart(3)}/${total} L${r.lane} exit ${r.exit} ${(r.wall / 1000).toFixed(1).padStart(5)} s  ${it.key}`);
  let loadOracle = null;
  let loadLaunch = null;
  let loadTiming = null;
  let oracleMs = null;
  let verdictMs = null;
  let timingMs = null;
  const timing = {};

  try {
    // ---- A: tbbuild, the pairs that cannot register, on tbJobs lanes
    const toRunA = par.filter((it) => needOracle.has(it.key));
    if (toRunA.length) {
      const l0 = cpuTimes();
      const t0 = performance.now();
      let n = 0;
      await runLanes(lanes.slice(0, tbJobs), toRunA, async (it, lane) => {
        const r = await oracleRun(it, lane);
        oracle[it.key] = r;
        cache.results[it.key] = r;
        await saveCache();
        logOracle(++n, toRunA.length, r, it);
      });
      oracleMs = performance.now() - t0;
      loadOracle = loadBetween(l0, cpuTimes());
      console.log(`tbbuild --build pass: ${(oracleMs / 1000).toFixed(0)} s on ${tbJobs} lane(s), machine load ${loadOracle.toFixed(0)}%`);
    }
    nStray += await checkLeftovers("after the tbbuild pass");
    if (toRunA.length) await freshSharedServer("before the tblaunch pass");

    // ---- B: tblaunch, the same pairs, on tlJobs lanes
    {
      const l0 = cpuTimes();
      const t0 = performance.now();
      let n = 0;
      await runLanes(lanes.slice(0, tlJobs), par, async (it, lane) => {
        const r = await tblaunchRun(it, lane);
        launch[it.key] = r;
        logTblaunch(++n, par.length, r, it);
      });
      verdictMs = performance.now() - t0;
      loadLaunch = loadBetween(l0, cpuTimes());
      console.log(`tblaunch build verdict pass: ${(verdictMs / 1000).toFixed(0)} s on ${tlJobs} lane(s), machine load ${loadLaunch.toFixed(0)}%`);
    }
    nStray += await checkLeftovers("after the tblaunch pass");

    // ---- D: the pairs that can register: one at a time, tblaunch then tbbuild, the registry compared after each build
    let n = 0;
    for (const it of regItems) {
      n++;
      console.log(`guarded pair ${n}/${regItems.length}: ${it.key} [${it.buildType}]`);
      await freshSharedServer(`before tblaunch's build of ${it.key}`);
      const t = await tblaunchRun(it, lanes[0]);
      launch[it.key] = t;
      logTblaunch(n, regItems.length, t, it);
      if (await regCompare(`after tblaunch build of ${it.key}`, regLast, false)) {
        stopped = `after tblaunch build of ${it.key}`;
        break;
      }
      if (needOracle.has(it.key)) {
        await freshSharedServer(`before tbbuild's build of ${it.key}`);
        const o = await oracleRun(it, lanes[0]);
        oracle[it.key] = o;
        cache.results[it.key] = o;
        await saveCache();
        logOracle(n, regItems.length, o, it);
        if (await regCompare(`after tbbuild build of ${it.key}`, regLast, false)) {
          stopped = `after tbbuild build of ${it.key}`;
          break;
        }
      }
      nStray += await checkLeftovers(`after the guarded pair ${it.key}`);
    }

    // ---- C: the timing pass: tblaunch build one at a time on lane 0, over the pairs of the subset that built
    const timingItems = values["skip-timing"] || stopped || llvm || baseline ? [] : par.filter((it) => timingRe.test(it.key) && launch[it.key]?.exit === 0);
    if (timingItems.length) {
      const l0 = cpuTimes();
      const t0 = performance.now();
      let k = 0;
      for (const it of timingItems) {
        const r = await tblaunchRun(it, lanes[0], { keep: false, tag: "tm" });
        const v = launch[it.key];
        timing[it.key] = { exit: r.exit, wall: r.wall, launchToBuilt: r.buildMs?.launchToDone ?? null, startToBuilt: r.buildMs?.startToDone ?? null, doBuildToBuilt: r.buildMs?.doBuildToDone ?? null, agrees: r.exit === v.exit && path.basename(r.built ?? "") === path.basename(v.built ?? "") && r.builtSize === v.builtSize };
        k++;
        console.log(`  timing ${String(k).padStart(3)}/${timingItems.length} exit ${r.exit} ${(r.wall / 1000).toFixed(1).padStart(5)} s, launch to built ${r.buildMs?.launchToDone ?? "-"} ms  ${it.key}`);
      }
      timingMs = performance.now() - t0;
      loadTiming = loadBetween(l0, cpuTimes());
      console.log(`tblaunch build timing pass: ${(timingMs / 1000).toFixed(0)} s, machine load ${loadTiming.toFixed(0)}%`);
    }

    // ---- the registry over the whole run
    if (!stopped) {
      if (await regCompare("after the run, against before the run", regFirst, true)) stopped = "after the run, against before the run";
    }
  } catch (e) {
    harnessError = e;
  }
  if (shared) {
    // the harness's server is ended by pid, then no cache server and nothing under its copy may be left
    try {
      await endSharedServer();
    } catch (e) {
      harnessError ??= e;
    }
  } else if (llvm) {
    // the cache servers at the end: one of this run's own is reported and ended by pid; a foreign one is named, never ended, and the run exits 2
    try {
      const left = await cacheServers();
      foreignAtEnd = left.filter((p) => !isMine(p, llvmRoots));
      await endOwnCacheServers(left.filter((p) => isMine(p, llvmRoots)), `at the end of the run, left by ${lastLabel}`);
      for (const p of foreignAtEnd) console.log(`FOREIGN CACHE SERVER at the end of the run: pid ${p.pid}, parent ${p.ppid}, ${p.exe || "(image path unreadable)"}. Not used and not ended.`);
    } catch (e) {
      harnessError ??= e;
    }
  } else if (lease) {
    await lease.release();
  }
  nStray += await checkLeftovers("end of the run");
  if (harnessError) {
    console.error(`harness failure: ${harnessError.stack ?? harnessError}`);
    return 2;
  }

  // ---- the comparison (compareBuild is module-level, so a saved run can be judged again offline: 2e-rejudge.mjs)
  let nSame = 0;
  let nExplained = 0;
  let nDiff = 0;
  let nSkipped = 0;
  let nNotRun = 0;
  const report = [];
  const compact = (x) => (x ? { ...x, rowList: x.rows ?? null, rows: x.rows?.length ?? null } : null);
  for (const it of items) {
    if (it.skip) {
      nSkipped++;
      report.push({ key: it.key, status: "not built", why: it.skip, buildType: it.buildType, needsReg: true });
      continue;
    }
    const o = baseline ? (baseByKey.get(it.key) ?? null) : oracle[it.key];
    const t = launch[it.key];
    if (!o || !t) {
      nNotRun++;
      report.push({ key: it.key, status: "not run", why: stopped ? `the run stopped ${stopped}` : baseline && !o ? "no baseline record for this pair" : "no result", buildType: it.buildType, needsReg: it.needsReg });
      continue;
    }
    const problems = baseline ? compareBaseline(it, o, t) : compareBuild(it, o, t, llvm);
    const why = baseline ? baselineWhy(it.key, o, t, problems, llvm) : explanationOf(it.key, o, t, problems, llvm);
    const status = !problems.length ? "same" : why ? "explained" : "DIFFER";
    if (status === "same") nSame++;
    else if (status === "explained") nExplained++;
    else nDiff++;
    report.push({ key: it.key, status, problems, why: why ?? null, buildType: it.buildType, needsReg: it.needsReg, oracle: compact(o), tblaunch: { ...compact(t), timing: timing[it.key] ?? null } });
    if (status !== "same") {
      console.log(`${status.padEnd(9)} ${it.key}`);
      for (const p of problems) console.log(`          ${p}`);
      if (why) console.log(`          explained: ${why}`);
      if (!baseline && o.stderr) console.log(`          tbbuild stderr: ${o.stderr.slice(0, 200)}`);
      if (t.message) console.log(`          tblaunch message: ${String(t.message).slice(0, 200)}`);
      if (t.notes?.length) console.log(`          tblaunch notes: ${JSON.stringify(t.notes).slice(0, 200)}`);
    }
  }

  // ---- the totals and the timing
  console.log(`\n${items.length} pairs: ${nSame} same, ${nExplained} different and explained, ${nDiff} different and unexplained, ${nSkipped} not built, ${nNotRun} not run`);
  for (const c of ["samples", "bugs", "crash"]) {
    const sel = report.filter((r) => r.key.startsWith(`${c}/`));
    if (sel.length) console.log(`  ${c.padEnd(8)} ${sel.length} pairs: ${sel.filter((r) => r.status === "same").length} same, ${sel.filter((r) => r.status === "explained").length} explained, ${sel.filter((r) => r.status === "DIFFER").length} unexplained, ${sel.filter((r) => r.status === "not built").length} not built`);
  }
  const exitCounts = {};
  for (const r of report) if (r.tblaunch) exitCounts[`tblaunch ${r.tblaunch.exit} / tbbuild ${r.oracle?.exit}`] = (exitCounts[`tblaunch ${r.tblaunch.exit} / tbbuild ${r.oracle?.exit}`] ?? 0) + 1;
  console.log(`exit codes (tblaunch / tbbuild): ${JSON.stringify(exitCounts)}`);
  const f0 = (x) => (x == null ? "-" : x.toFixed(0));
  const stat = (xs) => {
    xs = xs.filter((x) => x != null).sort((a, b) => a - b);
    return xs.length ? `median ${median(xs).toFixed(0)} ms, min ${xs[0].toFixed(0)}, p90 ${xs[Math.floor(xs.length * 0.9)].toFixed(0)}, max ${xs.at(-1).toFixed(0)}, n ${xs.length}` : "n/a";
  };
  let timingSummary = null;
  let llvmTimes = null;
  const tItems = Object.keys(timing);
  if (tItems.length) {
    const ok = tItems.filter((k) => timing[k].exit === 0 && oracle[k]?.exit === 0);
    timingSummary = {
      subset: timingRe.source,
      pairs: tItems.length,
      builtOnBothSides: ok.length,
      notAgreeingWithVerdictPass: tItems.filter((k) => !timing[k].agrees),
      medianMs: {
        tbbuildWallOracle: median(ok.map((k) => oracle[k].ms)),
        tblaunchWall: median(ok.map((k) => timing[k].wall)),
        tblaunchLaunchToBuilt: median(ok.map((k) => timing[k].launchToBuilt).filter((x) => x != null)),
        tblaunchStartToBuilt: median(ok.map((k) => timing[k].startToBuilt).filter((x) => x != null)),
        tblaunchDoBuildToBuilt: median(ok.map((k) => timing[k].doBuildToBuilt).filter((x) => x != null)),
      },
    };
    console.log(`timing (tblaunch build, one at a time on lane 0, machine load ${f0(loadTiming)}%, over the ${ok.length} of the ${tItems.length} pairs matching ${timingRe} that built on both sides):`);
    if (timingSummary.notAgreeingWithVerdictPass.length) console.log(`  the timing pass differed from the verdict pass for: ${timingSummary.notAgreeingWithVerdictPass.join(", ")}`);
    console.log(`  tbbuild --build wall (process; the oracle's own, at ${tbJobs} job(s) or as cached) ${stat(ok.map((k) => oracle[k].ms))}`);
    console.log(`  tblaunch build wall (launchOnDesktop) ${stat(ok.map((k) => timing[k].wall))}`);
    console.log(`  tblaunch launch -> built              ${stat(ok.map((k) => timing[k].launchToBuilt))}`);
    console.log(`  tblaunch start -> built               ${stat(ok.map((k) => timing[k].startToBuilt))}`);
    console.log(`  tblaunch doBuild -> built             ${stat(ok.map((k) => timing[k].doBuildToBuilt))}`);
  } else if (llvm && !baseline) {
    // no timing pass: every build ran alone on its one lane, so the verdict pass's times are the figures (tbbuild's are the oracle's own, or as cached)
    const rowsT = report.filter((r) => r.oracle && r.tblaunch);
    const sec = (ms) => (ms == null ? "    -" : (ms / 1000).toFixed(1).padStart(5));
    console.log(`LLVM times (${shared ? `${tbJobs} tbbuild job(s) and ${tlJobs} tblaunch lane(s) at once on one shared cache server: a build's time includes the load of the others` : "every build alone on one lane"}; tbbuild's from the oracle, or as cached); machine load: tbbuild pass ${f0(loadOracle)}%, tblaunch pass ${f0(loadLaunch)}%:`);
    for (const r of rowsT) console.log(`  exit ${r.tblaunch.exit}/${r.oracle.exit}  tbbuild ${sec(r.oracle.ms)} s | tblaunch wall ${sec(r.tblaunch.wall)} s, launch->built ${f0(r.tblaunch.buildMs?.launchToDone)} ms, doBuild->built ${f0(r.tblaunch.buildMs?.doBuildToDone)} ms  ${r.key}`);
    const meds = (sel) => ({
      pairs: sel.length,
      tbbuildWall: sel.length ? median(sel.map((r) => r.oracle.ms)) : null,
      tblaunchWall: sel.length ? median(sel.map((r) => r.tblaunch.wall)) : null,
      tblaunchLaunchToBuilt: sel.length ? median(sel.map((r) => r.tblaunch.buildMs?.launchToDone).filter((x) => x != null)) : null,
      tblaunchDoBuildToBuilt: sel.length ? median(sel.map((r) => r.tblaunch.buildMs?.doBuildToDone).filter((x) => x != null)) : null,
    });
    llvmTimes = { allPairs: meds(rowsT), builtOnBothSides: meds(rowsT.filter((r) => r.tblaunch.exit === 0 && r.oracle.exit === 0)) };
    for (const [name, m] of Object.entries(llvmTimes)) console.log(`  ${name}: ${m.pairs} pairs, median ms: tbbuild wall ${f0(m.tbbuildWall)}, tblaunch wall ${f0(m.tblaunchWall)}, tblaunch launch->built ${f0(m.tblaunchLaunchToBuilt)}, tblaunch doBuild->built ${f0(m.tblaunchDoBuildToBuilt)}`);
  } else console.log("timing: not run, so no medians");
  if (shared) console.log(`LLVM cache server (shared): the harness's own, pid ${server?.pid}, --threads=${ctx.cacheThreads}; listed ${nGuards} time(s) before builds, every listing exactly that one server (a different listing would have stopped the run); ended by pid at the end; foreign at the end ${foreignAtEnd.length}; strays (a cache server or a process under the copies left running) ${nStray}`);
  else if (llvm) console.log(`LLVM cache servers: listed ${nGuards} time(s) before builds and once at the end; foreign at the end ${foreignAtEnd.length}; of this run's own, found after a build: ${cacheLeft.length}, of those still running 5 s later ${cacheLeft.filter((c) => c.runningAfter5s).length}`);
  console.log(`registry: before the run ${(regLog.before.exportMs / 1000).toFixed(1)} s export; ${regLog.checks.length} guarded build check(s), ${regLog.checks.filter((c) => c.protectedCount).length} with a difference under what a registration touches; whole run: ${regLog.end ? `${keyText(regLog.end.keyCounts)}, ${regLog.end.protectedCount} protected` : "not compared"}${stopped ? `; STOPPED ${stopped}` : ""}`);
  const totalMs = performance.now() - runStart;
  console.log(`total wall time of this run: ${(totalMs / 1000).toFixed(0)} s`);
  if (values.out) {
    await writeJsonAtomic(values.out, { mode: llvm ? "build-llvm" : "build", ...(llvm ? { llvm: true, llvmMode: shared ? "shared-server" : "one-lane", ...(shared ? { cacheServer: { pid: server?.pid ?? null, threads: ctx.cacheThreads } } : {}), llvmTimes, nGuards, cacheLeft, foreignAtEnd } : shared ? { cacheServer: { pid: server?.pid ?? null, threads: ctx.cacheThreads }, nGuards } : { cacheLease: { held: !!lease?.held, serverPid: lease?.serverPid ?? null, started: !!lease?.started } }), ide, when: new Date().toISOString(), ...(values.part ? { part: values.part, corpusKeys } : {}), tblaunchSha, tbJobs, tlJobs, loadOracle, loadLaunch, loadTiming, oracleMs, verdictMs, timingMs, totalMs, types: hist, keptRoot, timing: timingSummary, registry: regLog, stopped, nSame, nExplained, nDiff, nSkipped, nNotRun, nStray, report });
    console.log(`results: ${path.relative(LR, path.resolve(values.out))}`);
  }
  console.log(`tblaunch: ${path.relative(LR, TBLAUNCH)}`);
  if (stopped) return 3;
  if (foreignAtEnd.length) return 2;
  return nDiff || nStray ? 1 : 0;
}
