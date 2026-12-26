// Step 3 check: `tblaunch run` over the docs repo's `check_run` samples (PLAN-launcher.md, Phase 3, step 3).
//
//   node phase3/3-run-check.mjs --list                    no IDE, no compiler: the run samples and their batches
//   node phase3/3-run-check.mjs [--only <regex>] [--arch win32|win64] [--llvm] [--batch N] [--out result.json]
//
// It collects the samples as scripts/check_examples.mjs does, stages them the way its stageBatch does (the
// template project, each sample wrapped by wrapFence, one dispatcher Sub that calls them in turn), runs
// `tblaunch run --json` on each staged folder, and judges the capture as check_examples' judgeRun does: the
// oracle is the output each sample's page states (expectedOutput, judgeOutput), not tbrun and not tbbuild (the
// user, 2026-10-13). The docs repo is only read; its modules are imported, never copied, except for the
// three things check_examples.mjs does not export (below, "mirrored"), because that file runs its main() on import.
//
// MIRRORED from check_examples.mjs, and to be checked against it when either changes: `select` (reduced to what
// a run unit needs), `defaultProject`, `stageBatch` (without the canaries, which check the compiler's
// diagnostics and not a run). `--list` prints the count to compare with `examples.bat --census` (88 run samples at
// the last count, 2026-10-13; the census needs no compiler).
//
// tblaunch.exe is started only through phase2/lib.mjs's runTblaunch (launchOnDesktop: a private desktop, a job),
// on a private copy of the install, one batch at a time. Run on BETA 1005: see NOTES.md, Step 3. A bad batch (exit 4, 5 or a tblaunch fault) is bisected by unit (see "isolation").
//
// --exe (step 8a): the exe-mode sample check. The same batches and the same judge, but each batch is built as an
// exe and the exe's output is what is judged: every sample's Debug.Print / Debug.Cls (outside strings and comments)
// is rewritten to TbRun.Print / TbRun.Cls, where TbRun is the predeclared class implementing VB.IVBPrint that
// `tblaunch run --exe --print-sink` adds to the packed copy (and with it overrideSymbol *VB on the VB reference),
// the dispatcher is the same one with the same markers, called from `Sub Main` (tbxMain) and not from a
// [RunAfterBuild] Sub, and the lines it writes to TBRUN_OUT (`exe.lines` of tblaunch's JSON) are split by the
// markers and judged against each page. The IDE run that `run --exe` makes first only prints one line. A batch
// that declares its own Sub Main (an `alone` batch) is skipped: the exe starts there, not at the dispatcher.
//
// Exit: 0 every run sample printed what its page states, 1 a finding (a mismatch, an error, a sample that did
// not return, a batch tblaunch could not run), 2 the harness failed (no install, no tblaunch, an unreadable
// result).

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { DOCS, LR, installExe, makeCopy, runTblaunch, useTblaunch } from "../phase2/lib.mjs";
import { docsImport } from "../tools/docs-root.mjs";
import { takeCacheLease } from "./r20a-lease.mjs";
import { rebaselineFile } from "./rebaseline-lib.mjs";

const { removeIdeCopy } = await docsImport("scripts/lib/tb-ide-copy.mjs");
import { recheckVerdict, secondEntry } from "./recheck-lib.mjs";

const { values } = parseArgs({
  options: {
    list: { type: "boolean", default: false },
    only: { type: "string" }, // a regex over the pages' paths
    ids: { type: "string" }, // 2026-12-19: a regex over the samples' ids ("Reference/Data-Types/Single.md#4"), with or without --only
    arch: { type: "string", default: "win32" },
    llvm: { type: "boolean", default: false },
    exe: { type: "boolean", default: false },
    raw: { type: "boolean", default: false }, // r45a: run with --raw and check that run.raw is run.output once the stamps are stripped (the judging reads run.output as ever)
    batch: { type: "string", default: "120" },
    ide: { type: "string" },
    tblaunch: { type: "string" },
    out: { type: "string" },
    keep: { type: "boolean", default: false },
    "no-bisect": { type: "boolean", default: false },
    "no-cache-lease": { type: "boolean", default: false },
    expect: { type: "string" },
    "write-expect": { type: "string" },
    "skip-expected": { type: "boolean" }, // 2026-10-18 (the user): the default with --expect, see skipExpected below
    full: { type: "boolean", default: false }, // with --expect: run the expected failures too (what finds GONE entries)
    "no-recheck": { type: "boolean", default: false }, // r35a: with --expect, do not run a NEW sample again before it counts
    rebaseline: { type: "string" }, // r33a: write only this run's new/gone samples into this expect file's entry for the mode
    "rebaseline-ids": { type: "string" }, // r33a: with --rebaseline, the ids to write (a regex over the judged samples' ids)
    shard: { type: "string" }, // 2026-12-14: "i/n", this run's share of the units (see SHARD below)
    "stage-to": { type: "string" }, // 2026-12-14: stage the batches into this folder and stop (see below)
    "harness-file": { type: "string" }, // r27a: read the exclusions (and, contract 18, tblaunch's limits) from this harness.json instead of staging's test/harness.json
    "no-exclusions": { type: "boolean", default: false }, // r26a: do not read the docs repo's test/harness.json (nor give it to tblaunch)
    "no-canaries": { type: "boolean", default: false }, // r26a: leave the exclusions' canaries out of this run (15a-llvm-loop does, but for its final run)
    // 2026-10-18 (the user: never longer timeouts): no defaults. Unless given, tblaunch's own limits apply, which equal
    // the docs repo's test/harness.json; this script used to pass 180 s runs and 120 s compiles and builds. From contract
    // 18 tblaunch is given the file and the batch's package (harnessArgs), so a package's packageTimeouts entry applies.
    quiet: { type: "string" }, // ms: tblaunch --compiler-run-quiet
    "run-timeout": { type: "string" }, // s: tblaunch --compiler-run-timeout and, with --exe, --exe-run-timeout
    help: { type: "boolean", short: "h", default: false },
  },
});
if (values.help) {
  console.log(
    "usage: node phase3/3-run-check.mjs [--list] [--only <page regex>] [--ids <sample id regex>] [--arch win32|win64] [--llvm] [--exe] [--raw] [--batch N]\n" +
      "         [--ide <twinBASIC.exe>] [--tblaunch <exe>] [--out <result.json>] [--keep] [--quiet ms] [--run-timeout s]\n" +
      "         [--no-cache-lease]   with --llvm the run holds a lease on the machine's LLVM cache server for its whole length (tools/llvm-cache); this turns it off\n" +
      "         [--no-bisect]   a batch that fails is not rerun: the samples that ended before the failure are judged, the one that began and never ended is named, the rest are not run\n" +
      "         [--expect <file>]        judge against a baseline of expected failures (expected / gone / new); exit 0 only when nothing is new and every sample ran or was skipped\n" +
      "         [--write-expect <file>]  write the baseline from this run (the mode's entry is replaced; other modes in the file stay)\n" +
      "         [--skip-expected]        with --expect: leave out of the run the samples the baseline lists as dying and the samples of its buildFails groups.\n" +
      "                                  The default with --expect (a regression run) unless --write-expect is given: rebuilding and bisecting known failures was most of a run's time\n" +
      "         [--full]                 with --expect: run every sample, the expected failures too, which is the only way a GONE entry (a fixed failure) shows\n" +
      "         [--no-recheck]           with --expect: a sample reported NEW is run again once (its whole unit) before it counts, in case the machine was loaded (the owner, 2026-10-18).\n" +
      "                                  One that then passes or matches the baseline is listed as flaky and is not new; this turns the re-run off\n" +
      "         [--rebaseline <file>]    with --expect (normally the same file): write into <file>'s entry for this mode only the samples THIS run judged and found NEW (added or replaced,\n" +
      "                                  as this run saw them) or GONE (removed). Everything else in the file stays as it was: samples left out, excluded or not run, other modes, format.\n" +
      "                                  Implies --full (a known-dying sample must run to be rebaselined), so select the pages with --only. Exit 2 with --write-expect, --skip-expected,\n" +
      "                                  without --expect, or when <file> has no entry for this mode\n" +
      "         [--rebaseline-ids <re>]  with --rebaseline: write only the judged samples whose id matches <re> (default: all new and gone). buildFails: a group changes only by the ids\n" +
      "                                  selected (they leave it or join one, an emptied group is dropped); a group none of whose ids is selected is kept as it was\n" +
      "         [--no-exclusions]        do not read the docs repo's test/harness.json (git show staging:...), whose samples are otherwise left out, whose canaries run,\n" +
      "                                  and whose limits tblaunch is given with each batch's package (--harness and --package, contract 18)\n" +
      "         [--no-canaries]          read the list and leave its samples out, but run no canary (a loop of runs takes them in its last run)\n" +
      "         [--shard i/n]            run, judge and write only shard i of n of the units (units dealt by weight, a package whole); the excluded samples and the\n" +
      "                                  canaries are shard 1's. phase3/merge-expect.mjs joins the shards' --write-expect files",
  );
  process.exit(0);
}
// --shard i/n: shard i (1 to n) of n, n at most 64. With --rebaseline it is refused: that writes into one file the
// samples of one run, and a shard's file is joined with the others' by phase3/merge-expect.mjs instead.
let SHARD = null;
if (values.shard !== undefined) {
  const m = /^(\d+)\/(\d+)$/.exec(values.shard);
  const i = m ? Number(m[1]) : 0;
  const n = m ? Number(m[2]) : 0;
  if (!m || n < 1 || n > 64 || i < 1 || i > n) {
    console.error(`3-run-check: --shard is i/n, 1 <= i <= n <= 64, not ${values.shard}`);
    process.exit(2);
  }
  if (values.rebaseline) {
    console.error("3-run-check: --shard and --rebaseline cannot be given together");
    process.exit(2);
  }
  SHARD = { i, n };
}
if (values["skip-expected"] && !values.expect) {
  console.error("3-run-check: --skip-expected needs --expect");
  process.exit(2);
}
if (values["no-recheck"] && !values.expect) {
  console.error("3-run-check: --no-recheck needs --expect");
  process.exit(2);
}
if (values.full && (!values.expect || values["skip-expected"])) {
  console.error(`3-run-check: --full ${values.expect ? "and --skip-expected cannot be given together" : "needs --expect"}`);
  process.exit(2);
}
{
  const refuse = (m) => {
    console.error(`3-run-check: ${m}`);
    process.exit(2);
  };
  if (values["rebaseline-ids"] && !values.rebaseline) refuse("--rebaseline-ids needs --rebaseline");
  if (values.rebaseline) {
    if (!values.expect) refuse("--rebaseline needs --expect (the baseline to judge against, normally the same file)");
    if (values["write-expect"]) refuse("--rebaseline and --write-expect cannot be given together (one replaces the mode's entry, the other changes only this run's samples)");
    if (values["skip-expected"]) refuse("--rebaseline and --skip-expected cannot be given together (--rebaseline implies --full)");
  }
  if (values["rebaseline-ids"]) {
    try {
      new RegExp(values["rebaseline-ids"]);
    } catch (e) {
      refuse(`--rebaseline-ids is not a regular expression: ${e.message}`);
    }
  }
}
// A regression run (--expect) leaves the expected failures out unless --full or --write-expect asks for every sample (the user, 2026-10-18).
// --rebaseline runs them too: a dying sample must run to be rebaselined (r33a).
const skipExpected = values["skip-expected"] ?? (!!values.expect && !values.full && !values["write-expect"] && !values.rebaseline);
if (values.arch !== "win32" && values.arch !== "win64") {
  console.error("3-run-check: --arch is win32 or win64");
  process.exit(2);
}

// ------------------------------------------------------------------ the docs repo's modules
const lib = (p) => import(pathToFileURL(path.join(DOCS, "scripts", "lib", p)).href);
const fencesLib = await lib("tb-fences.mjs");
const batchesLib = await lib("example-batches.mjs");
const runLib = await lib("example-run.mjs");
const { collectFences, classify, moduleName, wrapFence, MARKER, HIDDEN_MARKER, CLASS_SLOTS } = fencesLib;
const { joinConcatGroups, makeBatches, templateChain, templateResolves, templateSettingsPath, embeddedPackages } =
  batchesLib;
const { applyExclusions, exclusionProblems, exclusionPackage, canaryVerdict } = batchesLib; // r26a: the docs repo's exclusion list (test/harness.json)
const { packageTimeoutProblems } = await lib("harness-settings.mjs"); // contract 18: test/harness.json version 2's packageTimeouts
const { RUN_DONE, RUN_FILE, dispatcherText, expectedOutput, isRunFence, judgeOutput, parseRun, partitionRun, runRefusal } =
  runLib;
const { DOCS_DIR } = await import(pathToFileURL(path.join(DOCS, "lib", "repo-paths.mjs")).href);

const TEMPLATES = path.join(DOCS, "test", "example-projects");
// The docs tools' TWINSERV package cache, read here and never filled (2026-12-18: moved to %LOCALAPPDATA%\tb-twinserv,
// each tree with a manifest of its files beside it). Its folder and its test of a complete tree are the docs repo's own
// (scripts/lib/twinserv-cache.mjs, twinservCacheDir and treeComplete): a tree with no manifest, or whose files differ
// from it, counts as missing. Before anything runs, every package the batches' templates embed is checked, and the run
// is refused (exit 2) when one is missing: on 2026-12-17 half the trees had been emptied, and the run skipped their
// batches and could make no baseline (packagesMissing, below).
const cacheLib = await lib("twinserv-cache.mjs");
const TWINSERV_CACHE = cacheLib.twinservCacheDir();
const packageReady = (key) => {
  const p = cacheLib.cachePaths(key, TWINSERV_CACHE);
  return cacheLib.treeComplete(p.tree, p.manifest);
};
const only = values.only ? new RegExp(values.only) : null;
const idsRe = values.ids ? new RegExp(values.ids) : null;
const DECLARES_MAIN = /^[ \t]*(?:(?:Public|Private|Friend)[ \t]+)?Sub[ \t]+Main[ \t]*\(/im; // mirrored
const PROMOTE_TO_CLASS = { module: "class", sub: "method" }; // mirrored

// MIRRORED from scripts/lib/vb6.mjs rewriteLine (the Debug.Print rewrite vb6run.mjs uses): the same tokenizer (strings
// with "" inside, a ' comment, a Rem at the start of a statement, `Foo.Debug.Print` a member of Foo's, a line number
// before a statement), but the target is `TbRun.Print` / `TbRun.Cls`, and the bare statement stays bare.
const WORD = /[A-Za-z_][A-Za-z0-9_]*/y;
const MEMBER = /^\s*\.\s*(Print|Cls)(?![A-Za-z0-9_])/i;
const rewriteStats = { print: 0, cls: 0 };
function rewriteLine(line, target = "TbRun") {
  let out = "";
  let i = 0;
  let statement = true;
  let afterDot = false;
  while (i < line.length) {
    const c = line[i];
    if (c === '"') {
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '"') {
          if (line[j + 1] === '"') {
            j += 2;
            continue;
          }
          break;
        }
        j++;
      }
      out += line.slice(i, j + 1);
      i = j + 1;
      statement = false;
      afterDot = false;
    } else if (c === "'") {
      out += line.slice(i);
      break;
    } else if (c === ":") {
      out += c;
      i++;
      statement = true;
      afterDot = false;
    } else if (c === " " || c === "\t") {
      out += c;
      i++;
    } else if (/[A-Za-z_]/.test(c)) {
      WORD.lastIndex = i;
      const word = WORD.exec(line)[0];
      const rest = line.slice(i + word.length);
      if (statement && /^rem$/i.test(word)) {
        out += line.slice(i);
        break;
      }
      const m = !afterDot && /^debug$/i.test(word) ? MEMBER.exec(rest) : null;
      if (m) {
        const which = m[1].toLowerCase();
        out += `${target}.${which === "print" ? "Print" : "Cls"}`;
        rewriteStats[which]++;
        i += word.length + m[0].length;
        statement = false;
      } else {
        out += word;
        i += word.length;
        statement = /^(?:then|else)$/i.test(word);
      }
      afterDot = false;
    } else if (/[0-9]/.test(c) && statement && out.trim() === "") {
      const m = /^[0-9]+/.exec(line.slice(i))[0];
      out += m;
      i += m.length;
    } else {
      out += c;
      i++;
      statement = false;
      afterDot = c === ".";
    }
  }
  return out;
}
const rewritePrint = (src, target = "TbRun") =>
  src
    .split(/\r?\n/)
    .map((l) => rewriteLine(l, target))
    .join("\n");

// Packages (exe mode): a package compiles on its own and cannot name the project's TbRun, so each embedded package
// that prints with Debug.Print gets a sink class of its own (the project's, under another name, same file, same
// open-append-close per line) and its .twin files go through rewritePrint with that name.
const PKG_SINK = "tbrun_PkgSink";
const PKG_SINK_TEXT = [
  "' Added by 3-run-check --exe to the staged copy of a package: the sink its Debug.Print is rewritten to (a built exe",
  "' writes nothing for Debug.Print). Same as the project's TbRun: appends each finished line to the file TBRUN_OUT",
  "' names (open, append, close), so package and sample lines come out in the order printed.",
  "[PredeclaredId]",
  `Class ${PKG_SINK}`,
  "",
  "    Implements VB.IVBPrint",
  "",
  '    Private Declare PtrSafe Function WideCharToMultiByte Lib "kernel32" (ByVal CodePage As Long, ByVal dwFlags As Long, ByVal lpWideCharStr As LongPtr, ByVal cchWideChar As Long, ByVal lpMultiByteStr As LongPtr, ByVal cbMultiByte As Long, ByVal lpDefaultChar As LongPtr, ByVal lpUsedDefaultChar As LongPtr) As Long',
  "",
  "    Private m_line As String",
  "    Private m_col As Long",
  "",
  "    Private Sub IVBPrint_WriteText(ByVal Value As String) Implements VB.IVBPrint.WriteText",
  "        Dim i As Long = 1",
  "        Dim n As Long = Len(Value)",
  "        Dim start As Long = 1",
  "        Do While i <= n",
  "            Dim c As String = Mid$(Value, i, 1)",
  "            If c = vbCr Or c = vbLf Then",
  "                m_line = m_line & Mid$(Value, start, i - start)",
  "                FlushLine",
  "                If c = vbCr And i < n Then",
  "                    If Mid$(Value, i + 1, 1) = vbLf Then i = i + 1",
  "                End If",
  "                start = i + 1",
  "            End If",
  "            i = i + 1",
  "        Loop",
  "        If start <= n Then",
  "            Dim tail As String = Mid$(Value, start)",
  "            m_line = m_line & tail",
  "            m_col = m_col + Len(tail)",
  "        End If",
  "    End Sub",
  "",
  "    Private Property Get IVBPrint_Column() As Long Implements VB.IVBPrint.Column",
  "        Return m_col",
  "    End Property",
  "",
  "    Private Property Let IVBPrint_Column(ByVal Value As Long) Implements VB.IVBPrint.Column",
  "        If Value < m_col Then FlushLine",
  "        If Value > m_col Then",
  "            m_line = m_line & Space$(Value - m_col)",
  "            m_col = Value",
  "        End If",
  "    End Property",
  "",
  "    Public Sub Cls()",
  '        m_line = "<<CLS>>"',
  "        FlushLine",
  "    End Sub",
  "",
  "    Private Sub FlushLine()",
  '        Dim file As String = Environ$("TBRUN_OUT")',
  "        If Len(file) = 0 Then",
  "            Debug.Print m_line",
  "        Else",
  "            Dim text As String = m_line & vbCrLf",
  "            Dim n As Long = WideCharToMultiByte(65001, 0, StrPtr(text), Len(text), 0, 0, 0, 0)",
  "            Dim bytes() As Byte",
  "            ReDim bytes(n - 1)",
  "            WideCharToMultiByte 65001, 0, StrPtr(text), Len(text), VarPtr(bytes(0)), n, 0, 0",
  "            Dim f As Integer = FreeFile",
  "            Open file For Binary Access Write As #f",
  "            Put #f, LOF(f) + 1, bytes",
  "            Close #f",
  "        End If",
  '        m_line = ""',
  "        m_col = 0",
  "    End Sub",
  "",
  "End Class",
  "",
].join("\r\n");
const pkgStats = { packages: 0, print: 0, cls: 0, files: 0 };
const twinFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === "Packages" ? [] : twinFiles(path.join(dir, e.name))) : e.name.toLowerCase().endsWith(".twin") ? [path.join(dir, e.name)] : [],
  );
// Rewrite the Debug.Print / Debug.Cls of one staged package; a package that prints nothing is left as it is.
function rewritePackage(pkgDir) {
  const srcDir = path.join(pkgDir, "Sources");
  if (!existsSync(srcDir)) return;
  const before = { print: rewriteStats.print, cls: rewriteStats.cls };
  let changed = 0;
  for (const file of twinFiles(srcDir)) {
    const text = readFileSync(file, "utf8");
    if (!/debug\s*\.\s*(print|cls)/i.test(text)) continue;
    const body = rewritePrint(text, PKG_SINK).replace(/\n/g, "\r\n");
    if (body !== text.replace(/\r\n?/g, "\n").replace(/\n/g, "\r\n")) {
      writeFileSync(file, body, "utf8");
      changed++;
    }
  }
  if (!changed) return;
  pkgStats.packages++;
  pkgStats.files += changed;
  pkgStats.print += rewriteStats.print - before.print;
  pkgStats.cls += rewriteStats.cls - before.cls;
  writeFileSync(path.join(srcDir, `${PKG_SINK}.twin`), PKG_SINK_TEXT, "utf8");
  // the package's Settings: the VB reference with overrideSymbol *VB (added from vb-private's when the package lists none)
  const settingsFile = path.join(pkgDir, "Settings");
  const s = JSON.parse(readFileSync(settingsFile, "utf8").replace(/^\u{FEFF}/u, ""));
  s["project.references"] ??= [];
  let vb = s["project.references"].find((r) => r.symbolId === "VB");
  if (!vb) {
    const own = JSON.parse(readFileSync(path.join(TEMPLATES, "vb-private", "Settings"), "utf8"));
    vb = structuredClone(own["project.references"].find((r) => r.symbolId === "VB"));
    s["project.references"].push(vb);
  }
  vb.overrideSymbol ??= "*VB";
  writeFileSync(settingsFile, `${JSON.stringify(s, null, "\t")}\n`, "utf8");
}

// mirrored: check_examples.mjs defaultProject
function defaultProject(rel) {
  if (/^(Tutorials|Reference\/Built-In)\/CEF\//.test(rel)) return "cef";
  if (/^(Tutorials|Reference\/Built-In)\/WebView2\//.test(rel)) return "webview2";
  if (/^Reference\/Built-In\//.test(rel)) return "packages";
  const contributed = /^Reference\/Contributed\/([^/]+)\//.exec(rel);
  if (contributed) return `contributed-${contributed[1]}`;
  if (/^Tutorials\/CustomControls\//.test(rel)) return "packages";
  if (/^Tutorials\/Testing-with-Assert\.md$/.test(rel)) return "packages";
  return "console";
}

// mirrored: check_examples.mjs select(), reduced to the units a run needs. A fence that select() would report as
// a finding is skipped here (examples.bat reports it).
function selectRunUnits(fences) {
  const chosen = [];
  for (const fence of joinConcatGroups(fences)) {
    if (only && !only.test(fence.rel)) continue;
    if (fence.bad.length) continue;
    if (fence.isResource) {
      fence.project = fence.keys.get("project") ?? defaultProject(fence.rel);
      fence.resourceRel = fencesLib.resourcePath(fence.keys.get("resource"));
      if (fence.resourceRel) chosen.push(fence);
      continue;
    }
    if (!fence.flags.has(MARKER) || fence.keys.has("inert")) continue;
    const inferred = classify(fence.content);
    const stated = fence.keys.get("slot");
    let slot = stated ?? inferred.slot;
    fence.base = fence.keys.get("inherits") ?? null;
    if (fence.base && slot) slot = PROMOTE_TO_CLASS[slot] ?? slot;
    fence.slot = slot;
    fence.inferred = inferred;
    fence.project = fence.keys.get("project") ?? defaultProject(fence.rel);
    if (!slot || !templateResolves(TEMPLATES, fence.project)) continue;
    if (runRefusal(fence)) continue;
    if (CLASS_SLOTS.has(slot) && DECLARES_MAIN.test(fence.content)) continue;
    chosen.push(fence);
  }
  return chosen;
}

const fences = await collectFences(DOCS_DIR);
const selected = selectRunUnits(fences);
// `arch=` (the docs repo's fence key), mirrored from example-run.mjs splitArches: it applies to run samples only. A win32
// run leaves out a run sample that names win64 alone (its page shows the 64-bit output: Data-Types/Double.md's
// double-text-win64 prints "0" for -0 on win32) and keeps everything else; a win64 run keeps the run samples that name
// win64, and the hidden fences and resource files of their pages (the helpers they call). Up to 2026-12-14 the filter was
// applied to every fence, so a win64 run lost those helpers and their batches did not compile. The ids stay as they are
// (check_examples gives a win64 copy `<id>@win64`).
const { run: runParted } = partitionRun(selected);
const runAll = (() => {
  const inArch = (f) => isRunFence(f) && fencesLib.archesOf(f).includes(values.arch) && (!idsRe || idsRe.test(f.id));
  if (values.arch === "win32") return runParted.filter((f) => !isRunFence(f) || inArch(f));
  const hidden = (f) => f.flags.has(HIDDEN_MARKER) || f.isResource;
  const pages = new Set(runParted.filter(inArch).map((f) => f.rel));
  return runParted.filter((f) => inArch(f) || (hidden(f) && pages.has(f.rel)));
})();

// ---- expectations (--expect / --write-expect / --skip-expected). The baseline file holds one entry per mode:
// { format: 1, modes: { "<exe|plain>[+llvm]+<arch>": { buildFails: { "<template>: <error>": { samples: [id...] } },
//   samples: { "<id>": { kind: "dies", box?, exit?, fault?, timeout?, detail? } | { kind: "mismatch", findings: [text...] } } } } }
const modeKey = `${values.exe ? "exe" : "plain"}${values.llvm ? "+llvm" : ""}+${values.arch}`;
const canon = (v) => JSON.stringify(sortKeys(v));
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
  return v;
}
function readExpectFile(file) {
  if (!existsSync(file)) return { format: 1, modes: {} };
  const j = JSON.parse(readFileSync(file, "utf8").replace(/^\u{FEFF}/u, ""));
  if (j.format !== 1 || typeof j.modes !== "object") throw new Error(`${file}: not an expectations file of format 1`);
  return j;
}
if (values.rebaseline) {
  // refused before anything is built: the file to write into must exist and already have this mode's entry
  const rfile = path.resolve(LR, values.rebaseline);
  const have = existsSync(rfile) ? readExpectFile(rfile).modes[modeKey] : null;
  if (!have) {
    console.error(`3-run-check: --rebaseline ${values.rebaseline}: ${existsSync(rfile) ? `the file has no entry for ${modeKey}` : "no such file"} (write the mode's entry whole with --write-expect first)`);
    process.exit(2);
  }
  if (!only) console.log("  note: --rebaseline without --only runs every sample, the expected failures too; select the pages to check with --only");
}
let baseline = null; // this mode's entry, with an index: sample id -> entry
if (values.expect) {
  const file = readExpectFile(path.resolve(LR, values.expect));
  const m = file.modes[modeKey] ?? {};
  baseline = { samples: m.samples ?? {}, buildFails: m.buildFails ?? {}, byId: new Map() };
  for (const [id, e] of Object.entries(baseline.samples)) baseline.byId.set(id, e);
  for (const [group, g] of Object.entries(baseline.buildFails)) for (const id of g.samples) baseline.byId.set(id, { kind: "buildFails", group });
}
const unitKey = (f) => (f.keys.get("projname") ? `@${f.keys.get("projname")}` : `#${f.id}`);
const travels = (f) => f.flags.has(HIDDEN_MARKER) || f.isResource;
const allRunIds = runAll.filter(isRunFence).map((f) => f.id);

// ---- the docs repo's sample exclusion list (r26a). test/harness.json is the docs repo's, read here with
// `git show staging:...` and never written. Mode: `llvm` with --llvm, else `build`. Stages: the compiler's own run
// (no --exe) is `compiler-run`; --exe judges `build` and `exe-run`. A sample excluded at the stage this run judges is
// left out of the batches (a projname group whole) and counted apart; each package and stage has a canary, run
// after the batches (below). applyExclusions is the docs repo's own, so the rules (build wins, groups go whole, the
// canary's units, the unknown ids) are check_examples'. It knows two stages, `build` and `compiler-run`: for --exe the
// list's `exe-run` is handed to it as `compiler-run` and the canary's stage is named back.
const EXMODE = values.llvm ? "llvm" : "build";
const EXSTAGE = values.exe ? "exe-run" : "compiler-run";
const exFail = (m) => {
  console.error(`3-run-check: ${m}`);
  process.exit(2);
};
// The exclusions are the `exclusions` of the docs repo's test/harness.json (version 1: version, exclusions, timeouts;
// version 2 adds packageTimeouts), from --harness-file or `git show staging:test/harness.json` (on staging since
// 5eae80eb; the old example-exclusions.json is gone). From contract 18 the same text is also tblaunch's: it is written to
// HARNESS_FILE, and every batch is run with `--harness HARNESS_FILE --package <its package>` (harnessArgs), so that
// tblaunch applies the file's timeouts and the package's entry in packageTimeouts, under an option of this command
// line or a TB_<PHASE> variable. The package is named as the exclusions name it (the docs repo's exclusionPackage).
// With --no-exclusions no file is read and tblaunch's built-in limits apply, with no package entries.
let HARNESS_FILE = null;
function readExclusions() {
  let text;
  let from = "test/harness.json";
  if (values["harness-file"]) {
    from = values["harness-file"];
    try {
      text = readFileSync(path.resolve(from), "utf8");
    } catch (e) {
      exFail(`cannot read ${from}: ${e.message}`);
    }
  } else {
    try {
      text = execFileSync("git", ["-C", DOCS, "show", "staging:test/harness.json"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      exFail(`cannot read test/harness.json from the docs repo's staging branch: ${String(e.stderr || e.message).trim()}`);
    }
  }
  let list;
  try {
    list = JSON.parse(text.replace(/^﻿/u, ""));
  } catch (e) {
    exFail(`${from} is not JSON: ${e.message}`);
  }
  if (!Number.isInteger(list?.version) || list.version < 1 || list.version > 2) exFail(`${from}: version ${list?.version} is not one this reader knows (1, 2)`);
  const version = list.version;
  const pkgTimeouts = list.packageTimeouts;
  list = list.exclusions ?? {};
  const problems = exclusionProblems(list);
  const resolves = (pkg) => templateResolves(TEMPLATES, `contributed-${pkg}`) || templateResolves(TEMPLATES, pkg);
  for (const packages of problems.length ? [] : Object.values(list)) {
    for (const pkg of Object.keys(packages)) {
      if (!resolves(pkg)) problems.push(`${pkg}: neither a contributed package with a template nor a template`);
    }
  }
  if (pkgTimeouts !== undefined) {
    // the docs repo's own check (harness-settings.mjs); tblaunch checks the same again and refuses with exit 2
    if (version < 2) problems.push("packageTimeouts: version 1 has no packageTimeouts (it came in version 2)");
    const pp = packageTimeoutProblems(pkgTimeouts);
    for (const p of pp) problems.push(`packageTimeouts: ${p}`);
    if (!pp.length) for (const pkg of Object.keys(pkgTimeouts)) if (!resolves(pkg)) problems.push(`packageTimeouts.${pkg}: neither a contributed package with a template nor a template`);
  }
  if (problems.length) exFail(`${from}:\n${problems.map((p) => `  ${p}`).join("\n")}`);
  const dir = mkdtempSync(path.join(tmpdir(), "lr-rc-harness-"));
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  HARNESS_FILE = path.join(dir, "harness.json");
  writeFileSync(HARNESS_FILE, text, "utf8");
  return list;
}
/** tblaunch's --harness and --package for a batch of template `project` (none with --no-exclusions). */
const harnessArgs = (project) => (HARNESS_FILE ? ["--harness", HARNESS_FILE, "--package", exclusionPackage({ project })] : []);
function exclusionRules(list) {
  const out = {};
  for (const [pkg, stages] of Object.entries(list[EXMODE] ?? {})) {
    const r = {};
    if (stages.build) r.build = stages.build;
    if (stages[EXSTAGE]) r["compiler-run"] = stages[EXSTAGE];
    if (Object.keys(r).length) out[pkg] = r;
  }
  return out;
}
let ex = { kept: runAll, notBuilt: new Set(), notRun: new Set(), canaries: [], unknown: [] };
if (!values["no-exclusions"]) {
  const list = readExclusions();
  ex = applyExclusions(runAll, exclusionRules(list));
  // a listed id that matches no sample is a note (checked on the whole selection only, since --only shrinks it)
  if (!only && !idsRe) ex.unknown = applyExclusions(runAll, list[EXMODE] ?? {}).unknown;
}
const runIdSet = new Set(allRunIds);
const excludedIds = new Set([...ex.notBuilt, ...ex.notRun].filter((id) => runIdSet.has(id))); // canaries' samples included
let baseList = ex.kept.filter((f) => travels(f) || !(ex.notBuilt.has(f.id) || ex.notRun.has(f.id)));
{
  // the hidden fences and resource files of a page that has no sample left go with it
  const pages = new Set(baseList.filter((f) => !travels(f)).map((f) => f.rel));
  baseList = baseList.filter((f) => !travels(f) || pages.has(f.rel));
}
// --shard i/n (2026-12-14): this run takes the units (a projname group, or one sample: unitKey; a contributed package's
// samples all together) dealt to shard i of n, and judges, reports and writes only their samples (scopeIds); the
// excluded samples are counted in shard 1, and its canaries run there. Units are dealt, not batches, so that a unit stays
// in its shard when --skip-expected leaves others out and the batches are packed again. phase3/merge-expect.mjs joins the
// shards' files.
let scopeIds = allRunIds;
if (SHARD) {
  // The whole selection is packed into batches as a whole run packs it (makeBatches, the same options), and those batches
  // are dealt out, heaviest first, each to the lightest shard (ties by the batch's order, then by shard number). A batch
  // weighs SHARD_BATCH_COST (a compiler started, a project and its packages loaded, a build) and one for each run sample.
  // A unit belongs to the shard its batch was dealt to. The deal is made from this whole selection, before
  // --skip-expected leaves anything out, so it is the same in every run of a loop; a shard then packs its own units.
  // 180: in the run of 2026-12-14 (BETA 1055, exe win32, 8 shards) a batch took about 3 s with 1 sample and 5 s with 120,
  // so its fixed cost is worth about 180 samples; with 30, a shard was dealt 18 small batches (54 s) against 9 or 10
  // (25 to 31 s) for the others.
  const SHARD_BATCH_COST = 180;
  const whole = makeBatches(baseList, {
    batchSize: Number(values.batch),
    jobs: 1,
    alone: (members) => members.some((f) => DECLARES_MAIN.test(f.content)),
  });
  const order = whole
    .map((b, j) => ({ j, units: new Set(b.fences.filter((f) => !travels(f)).map(unitKey)), w: SHARD_BATCH_COST + b.fences.filter(isRunFence).length }))
    .sort((a, b) => b.w - a.w || a.j - b.j);
  const load = new Array(SHARD.n).fill(0);
  const shardOfUnit = new Map();
  for (const b of order) {
    let s = 0;
    for (let t = 1; t < SHARD.n; t++) if (load[t] < load[s]) s = t;
    for (const u of b.units) if (!shardOfUnit.has(u)) shardOfUnit.set(u, s);
    load[s] += b.w;
  }
  const inShard = (f) => shardOfUnit.get(unitKey(f)) === SHARD.i - 1;
  baseList = baseList.filter((f) => travels(f) || inShard(f));
  const pages = new Set(baseList.filter((f) => !travels(f)).map((f) => f.rel));
  baseList = baseList.filter((f) => !travels(f) || pages.has(f.rel));
  const kept = new Set(baseList.filter(isRunFence).map((f) => f.id));
  scopeIds = allRunIds.filter((id) => kept.has(id) || (SHARD.i === 1 && excludedIds.has(id)));
}
if (!SHARD || SHARD.i === 1) for (const id of ex.unknown) console.log(`  note: test/harness.json lists ${id} under ${EXMODE}, which is no sample`);

const skippedIds = new Set(); // left out by --skip-expected
let runList = baseList;
if (skipExpected) {
  // a unit (a projname group, or one sample) goes out whole when any of its samples is a dying one or in a buildFails group
  const deadUnits = new Set();
  for (const f of baseList) if (!travels(f) && baseline.byId.get(f.id)?.kind !== undefined && ["dies", "buildFails"].includes(baseline.byId.get(f.id).kind)) deadUnits.add(unitKey(f));
  const kept = baseList.filter((f) => travels(f) || !deadUnits.has(unitKey(f)));
  for (const f of baseList) if (isRunFence(f) && !kept.includes(f)) skippedIds.add(f.id);
  // the hidden fences and resource files of a page that has no sample left go with it
  const pages = new Set(kept.filter((f) => !travels(f)).map((f) => f.rel));
  runList = kept.filter((f) => !travels(f) || pages.has(f.rel));
}
const batches = makeBatches(runList, {
  batchSize: Number(values.batch),
  jobs: 1,
  alone: (members) => members.some((f) => DECLARES_MAIN.test(f.content)),
}).map((b) => ({ ...b, run: true }));
const nRun = scopeIds.length;
if (!nRun && (only || idsRe) && !SHARD) {
  console.error("3-run-check: --only or --ids selects no run sample");
  process.exit(2);
}
console.log(
  `3-run-check: ${nRun} run samples in ${batches.length} batches (compare with: examples.bat --census)` +
    (excludedIds.size ? `; ${excludedIds.size} excluded by test/harness.json [${EXMODE}, ${values.exe ? "build/exe-run" : "build/compiler-run"}], ${ex.canaries.length} canar${ex.canaries.length === 1 ? "y" : "ies"}${values["no-canaries"] ? " (not run: --no-canaries)" : ""}` : "") +
    (skippedIds.size ? `; ${skippedIds.size} left out as expected failures (--skip-expected)` : ""),
);
if (values.list) {
  for (const c of ex.canaries) console.log(`  canary ${c.pkg} ${c.stage === "compiler-run" && values.exe ? "exe-run" : c.stage}: ${c.ids.size} sample(s), ${c.count} counted`);
  for (const [i, b] of batches.entries()) {
    console.log(`  batch ${i}: template ${b.project}, ${b.fences.filter(isRunFence).length} run sample(s)${b.noMain ? ", alone" : ""}`);
    for (const f of b.fences.filter(isRunFence)) console.log(`      docs/${f.rel}:${f.line}  (${f.id})`);
  }
  process.exit(0);
}

// ------------------------------------------------------------------ staging (mirrored: stageBatch)
// The temp names are this run's own (the process id), so that runs at once by several sessions never share a work folder
// or an install copy; LR_PREFIX names them instead. Both are removed when the process exits, unless --keep.
const PREFIX = process.env.LR_PREFIX ?? `lr-3b-${process.pid}`;
const work = path.join(tmpdir(), `${PREFIX}-run-check`);
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });

/** The packages a template embeds: [{folder, key}], none when it has no Settings of its own. */
function embeddedOf(project) {
  const settingsOf = templateSettingsPath(TEMPLATES, project);
  return settingsOf ? embeddedPackages(JSON.parse(readFileSync(settingsOf, "utf8"))) : [];
}

function stageBatch(batch, index) {
  const dir = path.join(work, `b${index}`);
  const embedded = embeddedOf(batch.project);
  // checked for the whole run before it starts (packagesMissing); this catches a tree that went while it ran
  for (const p of embedded) {
    if (!packageReady(p.key)) {
      return { skip: `needs the embedded package ${p.folder} (${p.key}) in ${TWINSERV_CACHE}; examples.bat caches it` };
    }
  }
  for (const name of templateChain(batch.project)) cpSync(path.join(TEMPLATES, name), dir, { recursive: true });
  for (const p of embedded) cpSync(path.join(TWINSERV_CACHE, p.key), path.join(dir, "Packages", p.folder), { recursive: true });
  if (values.exe) for (const p of embedded) rewritePackage(path.join(dir, "Packages", p.folder));
  if (batch.noMain) rmSync(path.join(dir, "Sources", "tbxMain.twin"), { force: true });

  const settingsPath = path.join(dir, "Settings");
  const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
  const name = `DocSamples${index}`;
  settings["project.name"] = name;
  settings["project.id"] = `{7B247500-0000-4000-9000-7B2475${String(index).padStart(6, "0")}}`;
  // an explicit path, as stageBatch: the default template opens a Save dialog; the build goes into the work folder
  settings["project.buildPath"] = path.join(dir, `${name}.exe`).split("/").join("\\");
  writeFileSync(settingsPath, `${JSON.stringify(settings, null, "\t")}\n`, "utf8");

  for (const fence of batch.fences) {
    if (fence.isResource) {
      const dest = path.join(dir, ...fence.resourceRel.split("/"));
      mkdirSync(path.dirname(dest), { recursive: true });
      writeFileSync(dest, fence.content.replace(/\r\n?/g, "\n"), "utf8");
      continue;
    }
    const mod = moduleName(fence.id);
    const { text } = wrapFence(fence, fence.slot, mod, fence.base);
    const body = values.exe ? rewritePrint(text) : text;
    writeFileSync(path.join(dir, "Sources", `${mod}.twin`), body.replace(/\r\n?/g, "\n").replace(/\n/g, "\r\n"), "utf8");
  }
  const runs = batch.fences.filter(isRunFence);
  let dispatcher = dispatcherText(runs.map((f) => moduleName(f.id)));
  if (values.exe) {
    // the same dispatcher (markers, error trap, form unloading), called from Sub Main, printing through TbRun; the
    // IDE run that `run --exe` makes first runs a Sub that prints one line and returns
    dispatcher = rewritePrint(dispatcher.replace("    [RunAfterBuild]\n", ""));
    dispatcher = dispatcher.replace(
      "End Module",
      "    [RunAfterBuild]\n    Public Sub tbxIde()\n        Debug.Print \"tbx-ide\"\n    End Sub\nEnd Module",
    );
    writeFileSync(
      path.join(dir, "Sources", "tbxMain.twin"),
      "Module tbxMain\r\n    Public Sub Main()\r\n        tbxRun.tbxRunAll\r\n    End Sub\r\nEnd Module\r\n",
      "utf8",
    );
  }
  writeFileSync(path.join(dir, "Sources", RUN_FILE), dispatcher.replace(/\n/g, "\r\n"), "utf8");
  return { dir, runs, outDir: path.join(work, `o${index}`) };
}

// packagesMissing (2026-12-18): every package that this run's batches, and its canaries when they run, embed is complete
// in the cache, or the run is refused before anything is built (exit 2), with each missing package named. A batch whose
// package was missing used to be skipped, and its samples counted as not run.
{
  const projects = new Set(batches.map((b) => b.project));
  if (!values["no-canaries"] && (!SHARD || SHARD.i === 1)) for (const c of ex.canaries) for (const f of c.fences ?? []) projects.add(f.project);
  const missing = new Map(); // key -> {folder, templates}
  for (const project of projects) {
    for (const p of embeddedOf(project)) {
      if (packageReady(p.key)) continue;
      const m = missing.get(p.key) ?? { folder: p.folder, templates: new Set() };
      m.templates.add(project);
      missing.set(p.key, m);
    }
  }
  if (missing.size) {
    console.error(`3-run-check: ${missing.size} package(s) this run embeds are missing or incomplete in ${TWINSERV_CACHE}:`);
    for (const [key, m] of missing) console.error(`  ${m.folder} (${key}), for ${[...m.templates].sort().join(", ")}`);
    console.error("3-run-check: the docs tools fill the cache: run the docs repo's examples.bat (or check_examples --only over a page of each template)");
    rmSync(work, { recursive: true, force: true });
    process.exit(2);
  }
}

// --stage-to <dir> (2026-12-14): the batches staged as this run would stage them, copied to <dir>/b<i>, with
// <dir>/index.json ([{batch, project, samples, dir}]); nothing is built or run. For measuring one batch's build by itself
// (experiments/r7-llvm/vbccr-build.mjs).
if (values["stage-to"]) {
  const to = path.resolve(values["stage-to"]);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  const index = [];
  for (const [i, b] of batches.entries()) {
    const s = stageBatch(b, i);
    if (s.skip) {
      console.log(`  batch ${i} (${b.project}) not staged: ${s.skip}`);
      continue;
    }
    cpSync(s.dir, path.join(to, `b${i}`), { recursive: true });
    index.push({ batch: i, project: b.project, samples: s.runs.length, dir: path.join(to, `b${i}`) });
  }
  writeFileSync(path.join(to, "index.json"), `${JSON.stringify(index, null, 1)}\n`, "utf8");
  rmSync(work, { recursive: true, force: true });
  console.log(`3-run-check: staged ${index.length} batch(es) in ${to}`);
  process.exit(0);
}

// ------------------------------------------------------------------ running and judging
if (values.tblaunch) useTblaunch(values.tblaunch);
const ide = makeCopy(installExe(values.ide), `${PREFIX}-run-ide`); // a private copy of the install, as the phase 2 checks use
process.on("exit", () => {
  if (values.keep) return;
  try {
    removeIdeCopy(ide);
    rmSync(path.dirname(path.dirname(ide)), { recursive: true, force: true });
  } catch (e) {
    console.log(`  note: the install copy was not removed: ${e.message}`);
  }
  rmSync(work, { recursive: true, force: true });
});
// A lease on the LLVM cache server for the whole run (r20a): the server is then never one that belongs to a tblaunch's job.
const cacheLease = await takeCacheLease({ ide: values.ide, enabled: values.llvm && !values["no-cache-lease"], tag: "3-run-check" });
const findings = [];
const notes = [];
const stats = { ran: 0, matched: 0, unrun: 0, batches: 0, batchFailures: 0, compilerRunFailed: 0 };
const results = [];
const where = (f) => `docs/${f.rel}:${f.line}`;
const metaOf = new Map(); // sample id -> { kind: "dies" ... } | { kind: "buildFails", group } for the expectations
const matchedIds = new Set();
const unrunIds = new Set();
const addFinding = (fence, message, detail, meta = null) => {
  findings.push({ where: where(fence), id: fence.id, message, detail });
  if (meta) metaOf.set(fence.id, meta);
};
// how a batch's exe died, as the baseline stores it (a timeout has no stable exit code, so it stores none)
function diesMeta(obj, why) {
  const e = values.exe ? obj?.exe : null;
  if (e) {
    if (e.timedOut) return { kind: "dies", timeout: true };
    const m = { kind: "dies", exit: e.exitCode };
    if (e.fault) m.fault = e.fault.code;
    if (e.dialogs?.length) m.box = e.dialogs.map((d) => `${d.title}: ${d.text}`).join(" | ");
    return m;
  }
  return { kind: "dies", detail: String(why).replace(/\s+/g, " ").slice(0, 200) };
}
// a batch that could not be built or run at all: grouped by template and the error's module, not by sample
function buildMeta(template, why) {
  const m = /LLVM compilation error in '([^']+)'/.exec(why);
  const err = m ? `LLVM compilation error in '${m[1]}'` : String(why).replace(/\s+/g, " ").slice(0, 120);
  return { kind: "buildFails", group: `${template}: ${err}` };
}

// ---- isolation (mirrored from scripts/lib/example-batches.mjs: unitKey l.208, unitsOf l.420, batchOf l.435; the
// ---- halving is its splitBatch/takeOut/together rules, simplified: a unit is a projname group or one sample, the
// ---- page's hidden fences and resource files travel with the units of their page, never split between them).
function unitsOf(batch) {
  const units = new Map();
  for (const f of batch.fences) {
    if (travels(f)) continue;
    const key = unitKey(f);
    if (!units.has(key)) units.set(key, []);
    units.get(key).push(f);
  }
  return { list: [...units.values()], hidden: batch.fences.filter(travels) };
}
function batchOf(batch, units, hidden) {
  const fences = units.flat();
  const pages = new Set(fences.map((f) => f.rel));
  return { ...batch, fences: [...fences, ...hidden.filter((h) => pages.has(h.rel))], pages };
}
const idsOf = (units) => units.flat().filter(isRunFence).map((f) => f.id);

// A run is "bad" when the compiler crashed (4), tblaunch itself did (a negative or other unexpected code) or the
// dispatcher did not return (5): what bisecting can narrow. 1 (compile errors), 2 (refused or the build failed: an
// LLVM "feature not supported" is the project's, not a sample's) and 3 (no output) are the batch's, reported once.
const isBad = (code) => code === 4 || code === 5 || (values.exe && code === 1) || (code !== 0 && code !== 1 && code !== 2 && code !== 3);
let runNo = 0;
// r26a: where the compiler's codegen / LLVM error lines sit in a run's console (the capture since the build's start, which an
// exe batch's Sub never clears): before "[LINKER] SUCCESS", between it and "[BUILD] Executing", or after Executing.
function llvmLinePositions(obj) {
  // the build log (it stops at the Executing line; a plain run's capture holds only the debuggee's lines after it), then
  // what the capture holds after its own Executing line, or all of it when it has none
  const captured = [...(obj?.run?.erased ?? []), ...(obj?.run?.output ?? [])];
  const capExec = captured.findIndex((l) => /^\[BUILD\] Executing '/.test(l));
  const lines = [...(obj?.buildLog ?? []).map((l) => l.trim()), ...(obj?.buildLog?.length && capExec >= 0 ? captured.slice(capExec + 1) : obj?.buildLog?.length ? captured : captured)];
  if (!lines.length) return null;
  const link = lines.findIndex((l) => /^\[LINKER\] SUCCESS/.test(l));
  const exec = lines.findIndex((l) => /^\[BUILD\] Executing '/.test(l));
  const pos = { linkerSuccessAt: link, executingAt: exec, lines: lines.length, beforeLinkerSuccess: 0, betweenLinkerAndExecuting: 0, afterExecuting: 0, first: null, firstAfterExecuting: null };
  for (const [i, l] of lines.entries()) {
    if (!/codegen error occurred when compiling |LLVM compilation error in /.test(l)) continue;
    if (exec >= 0 && i > exec) {
      pos.afterExecuting++;
      pos.firstAfterExecuting ??= l.slice(0, 160);
    } else if (link >= 0 && i > link) pos.betweenLinkerAndExecuting++;
    else {
      pos.beforeLinkerSuccess++;
      pos.first ??= l.slice(0, 160);
    }
  }
  return pos;
}
const isolation = []; // what the bisect found, for the JSON

/** The run limits passed to tblaunch: only those given on this command line; otherwise tblaunch's own (harness.json's). */
function timeoutArgs(exe) {
  const a = [];
  if (values.quiet !== undefined && !exe) a.push("--compiler-run-quiet", String(Number(values.quiet) / 1000));
  if (values["run-timeout"] !== undefined) {
    a.push("--compiler-run-timeout", values["run-timeout"]);
    if (exe) a.push("--exe-run-timeout", values["run-timeout"]);
  }
  return a;
}

// --raw: run.raw holds the lines of run.output, each either as it is or with a stamp and a space in front; stripped, they are
// the output (the raw column never changes the checked content). A stamp is HH:MM:SS.mmm.
const rawStats = { runs: 0, lines: 0, stamped: 0, bad: 0 };
function checkRaw(run, index) {
  rawStats.runs++;
  const out = run.output ?? [];
  const raw = run.raw;
  if (!Array.isArray(raw) || raw.length !== out.length) {
    rawStats.bad++;
    findings.push({ where: "--raw", id: `run ${index}`, message: `run.raw is ${Array.isArray(raw) ? `${raw.length} lines, run.output ${out.length}` : "missing"}`, detail: "" });
    return;
  }
  for (let i = 0; i < out.length; i++) {
    rawStats.lines++;
    if (raw[i] === out[i]) continue;
    const m = /^(\d\d:\d\d:\d\d\.\d{3}) /.exec(raw[i]);
    if (m && raw[i].slice(13) === out[i]) {
      rawStats.stamped++;
      continue;
    }
    rawStats.bad++;
    findings.push({ where: "--raw", id: `run ${index} line ${i}`, message: "run.raw is not run.output with a stamp in front", detail: `raw ${JSON.stringify(raw[i])}; output ${JSON.stringify(out[i])}` });
    return;
  }
}

async function execute(batch, label) {
  const index = runNo++;
  const staged = stageBatch(batch, index);
  if (staged.skip) return { skip: staged.skip };
  // A template whose package builds for one target alone is built for that one, whatever --arch says, as the docs
  // repo's check_examples does (TEMPLATE_ARCH in example-batches.mjs: tbSkiaPackage stops a win32 build with #Error).
  const arch = batchesLib.TEMPLATE_ARCH?.[batch.project] ?? values.arch;
  const args = values.exe
    ? [
        "run", staged.dir, "--exe", "--print-sink", "--out", staged.outDir, "--no-register", "--arch", arch, "--json",
        ...timeoutArgs(true), ...harnessArgs(batch.project), "--ide", ide,
        ...(values.llvm ? ["--llvm"] : []),
      ]
    : [
        "run",
        staged.dir,
        "--arch",
        arch,
        "--json",
        "--sentinel",
        RUN_DONE,
        "--expect-sentinel",
        ...(values.raw ? ["--raw"] : []),
        ...timeoutArgs(false),
        ...harnessArgs(batch.project),
        "--ide",
        ide,
        ...(values.llvm ? ["--llvm"] : []),
      ];
  if (values.exe) mkdirSync(staged.outDir, { recursive: true });
  const t0 = Date.now();
  const r = await runTblaunch(args, { tag: `rc${index}` });
  const ms = Date.now() - t0;
  let obj = null;
  let limits = null; // the limits tblaunch applied, in seconds (its top-level timeouts)
  try {
    const top = JSON.parse(r.stdout);
    limits = top.timeouts ?? null;
    obj = top.runs[0];
  } catch {
    // an exit before the JSON (a refused command line): stderr says why
  }
  // A folder Windows will not let go of yet (EPERM, EBUSY: on 2026-12-14 a batch's output folder, under LLVM, ended a run)
  // is tried again for about a second, then left for the run's own end to remove, with a note: never fatal.
  const tidy = (dir) => {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (e) {
      notes.push(`run ${index}: ${dir} could not be removed yet (${e.code ?? e.message}); the run's end removes it`);
    }
  };
  if (!values.keep) tidy(staged.dir);
  if (!values.keep && values.exe) tidy(staged.outDir);
  if (values.raw && !values.exe && obj?.run) checkRaw(obj.run, index);
  let code = r.code;
  let exeInfo = null;
  if (values.exe && obj?.exe) {
    // map tblaunch's exit to the plain mode's: 5 when the exe did not get to the dispatcher's `done` line (it faulted,
    // opened a box, timed out, ended early), else 0 -- the samples are judged, and a fault or box after `done` is noted
    const e = obj.exe;
    exeInfo = { exitCode: e.exitCode, timedOut: e.timedOut, dialogs: e.dialogs, fault: e.fault };
    const parsed = parseRun(e.lines ?? [], staged.runs.length);
    // r26a: exit 2 with run.compilerRun.failed is the compiler's own run failing after the build linked (tbRegExp under
    // LLVM): tblaunch ran the exe all the same, and the exe's result is what this mode judges. The failure is the
    // compiler-run stage's, which --exe does not judge, so it is a note, never a finding.
    // run.buildLogFailure is the same kind of failure line sitting in the build log before the Executing line, in a build
    // that went on to link (tbRegExp under LLVM writes its AppendStr error both before and after it, BETA 1010).
    const compilerRunFailed = code === 2 && (obj.run?.compilerRun?.failed === true || !!obj.run?.buildLogFailure);
    if (compilerRunFailed) {
      stats.compilerRunFailed++;
      const cr = obj.run.compilerRun;
      notes.push(`run ${index} (${batch.project}): the run's console holds a failure (${cr?.failed ? "after the Executing line: stage compiler-run" : "in the build log, before the Executing line; the build linked"}), the exe ran: ${String(cr?.failed ? cr.message : obj.run.buildLogFailure).slice(0, 160)}`);
    }
    if (code === 0 || code === 6 || code === 3 || compilerRunFailed) code = parsed.done ? 0 : 5;
    if (parsed.done && (e.fault || e.dialogs?.length || e.timedOut || e.exitCode)) {
      notes.push(`run ${index} (${batch.project}): the exe finished the dispatcher but ${e.timedOut ? "timed out" : `exited ${e.exitCode}`}${e.fault ? `, fault ${e.fault.code}` : ""}${e.dialogs?.length ? `, box: ${e.dialogs.map((d) => d.title).join("; ")}` : ""}`);
    }
  } else if (values.exe && code === 6) code = 5;
  const why = values.exe && exeInfo && code !== r.code
    ? `the exe did not reach the dispatcher's end: exit ${exeInfo.exitCode}${exeInfo.timedOut ? ", timed out" : ""}${exeInfo.fault ? `, fault ${exeInfo.fault.code}` : ""}${exeInfo.dialogs?.length ? `, box: ${exeInfo.dialogs.map((d) => `${d.title}: ${d.text}`).join(" | ")}` : ""}`
    : `tblaunch run exited ${r.code}: ${obj?.message ?? (r.code === 1 && obj?.rows?.length ? `${obj.rows.length} diagnostic row(s), the first: ${obj.rows[0]}` : r.stderr.trim())}`;
  results.push({
    run: index,
    label,
    template: batch.project,
    package: HARNESS_FILE ? exclusionPackage({ project: batch.project }) : null,
    timeouts: limits,
    samples: staged.runs.map((f) => f.id),
    exit: r.code,
    mapped: code,
    exe: exeInfo,
    compilerRun: obj?.run?.compilerRun ?? null,
    built: obj?.built ?? null,
    runInfo: obj?.run ? { buildLogFailure: obj.run.buildLogFailure ?? null, executing: obj.run.executing, returned: obj.run.returned, clears: obj.run.clears, output: obj.run.output.slice(0, 6), erased: obj.run.erased.slice(-6) } : null,
    buildLogTail: obj?.buildLog?.slice(-8) ?? null,
    llvmLinePositions: llvmLinePositions(obj),
    ms,
    message: obj?.message ?? null,
    stderr: r.stderr.trim(),
    // exit 1 (compile errors): the compiler's rows, which say why the batch could not be run
    ...(r.code === 1 ? { rows: obj?.rows?.slice(0, 40) ?? null } : {}),
  });
  return { staged, r, obj, code, why };
}

// Judge a run that returned (exit 0): every sample of it against its page. With `why` (a failed batch under
// --no-bisect), the samples that ended before the failure are judged as usual, the one that began and never ended is
// the one that died, and `why` says how.
function judge(staged, obj, why = null) {
  const nSamples = staged.runs.length;
  const lines = values.exe ? [...obj.exe.lines] : [...obj.run.output];
  if (!values.exe && obj.run.returned === true) lines.push(RUN_DONE); // tblaunch removes the sentinel line; parseRun wants it
  const parsed = parseRun(lines, nSamples);
  if (values.exe) {
    // TbRun.Cls writes <<CLS>>: the console's clear, which drops what the sample printed before it
    for (const item of parsed.items) {
      const k = item.output.lastIndexOf("<<CLS>>");
      if (k >= 0) item.output = item.output.slice(k + 1);
    }
  }
  const culprit = staged.runs[parsed.items.findIndex((i) => i.began && !i.ended)] ?? null;
  for (const [i, fence] of staged.runs.entries()) {
    const out = parsed.items[i];
    if (!out.began) {
      stats.unrun++;
      unrunIds.add(fence.id);
      notes.push(`${where(fence)} (${fence.id}) was not run: ${culprit ? `${where(culprit)} did not return` : "the run ended before it"}`);
      continue;
    }
    stats.ran++;
    const before = findings.length;
    if (!out.ended) addFinding(fence, "did not return", why ?? "the run saw this sample begin and never saw it end", diesMeta(obj, why ?? "did not return"));
    else if (out.error) addFinding(fence, `raised error ${out.error.number}: ${out.error.description}`);
    else for (const p of judgeOutput(expectedOutput(fence), out.output)) addFinding(fence, p.message, p.detail);
    if (findings.length === before) {
      stats.matched++;
      matchedIds.add(fence.id);
    }
  }
}

// Run a batch; when it is bad, split it by unit until the units that crash are isolated. A part that runs clean is
// judged as a whole. Neither part bad on its own: the crash needs several units, so ddmin-style `shrink` names them.
async function solve(batch, label) {
  if (values.exe && batch.noMain) {
    const n = batch.fences.filter(isRunFence).length;
    notes.push(`${label} (${batch.project}) not run in an exe: it declares its own Sub Main, where the exe starts (${n} sample(s))`);
    stats.unrun += n;
    for (const f of batch.fences.filter(isRunFence)) unrunIds.add(f.id);
    stats.ownMain = (stats.ownMain ?? 0) + n;
    return;
  }
  const x = await execute(batch, label);
  if (x.skip) {
    notes.push(`${label} (${batch.project}) not run: ${x.skip}`);
    stats.unrun += batch.fences.filter(isRunFence).length;
    for (const f of batch.fences.filter(isRunFence)) unrunIds.add(f.id);
    return;
  }
  stats.batches++;
  if (x.code === 0 && x.obj) return judge(x.staged, x.obj);
  const { list, hidden } = unitsOf(batch);
  // Errors only inside an embedded package (Generics on win32, BETA 1052 to 1055: six TB0003 in WinDevLib): nothing was
  // built, and no sample is the cause, so the batch is never split, in --exe either (where exit 1 is otherwise bad and
  // each sample was built alone for the same rows). It is one buildFails group, named by the template and the first row
  // with the project's own name taken out (it differs from batch to batch), so that a regression run leaves it out.
  // That is only where a baseline is read or written: with none (the landing job's run), a finding fails the run, so
  // such samples are not run, as check_examples counts them ("compiled clean, but its project had errors elsewhere").
  const errorRows = (x.obj?.rows ?? []).filter((r) => typeof r === "string" && /^\{ERROR\}/i.test(r));
  if (x.code === 1 && errorRows.length && errorRows.every((r) => /^\{ERROR\} \/[^/]+\/Packages\//i.test(r))) {
    notes.push(`${label} (${batch.project}, ${x.staged.runs.length} sample(s)) not built: its ${errorRows.length} error(s) are all inside an embedded package`);
    stats.unrun += x.staged.runs.length;
    if (!baseline && !values["write-expect"]) {
      for (const f of x.staged.runs) unrunIds.add(f.id);
      return;
    }
    stats.batchFailures++;
    const first = errorRows[0].replace(/^\{ERROR\} \/[^/]+\//i, "{ERROR} /");
    for (const f of x.staged.runs) addFinding(f, "its batch could not be built", `errors only inside an embedded package: ${first}`, { kind: "buildFails", group: `${batch.project}: errors only inside an embedded package: ${first.slice(0, 120)}` });
    return;
  }
  if (!isBad(x.code) || values["no-bisect"]) {
    stats.batchFailures++;
    notes.push(`${label} (${batch.project}, ${x.staged.runs.length} sample(s)): ${x.why}`);
    // under --no-bisect, what the batch printed before it failed still judges the samples that ran
    const captured = values.exe ? x.obj?.exe?.lines : x.obj?.run?.output;
    if (values["no-bisect"] && captured?.length) return judge(x.staged, x.obj, x.why);
    stats.unrun += x.staged.runs.length;
    for (const f of x.staged.runs) addFinding(f, "its batch could not be run", x.why, buildMeta(batch.project, x.why));
    return;
  }
  stats.batchFailures++;
  notes.push(`${label} (${batch.project}, ${x.staged.runs.length} sample(s)): ${x.why}`);
  if (list.length === 1) return leaf(batch, x, "alone");
  // an exit 5 names the sample that began and never ended: take its unit out first, then halve what is left
  let parts = null;
  if (x.code === 5 && (x.obj?.run || x.obj?.exe)) {
    const parsed = parseRun(values.exe ? [...(x.obj.exe?.lines ?? [])] : [...x.obj.run.output], x.staged.runs.length);
    const culprit = x.staged.runs[parsed.items.findIndex((i) => i.began && !i.ended)];
    const cu = culprit && list.find((u) => u.includes(culprit));
    if (cu && list.length > 1) parts = [[cu], list.filter((u) => u !== cu)];
  }
  if (!parts) {
    const half = Math.ceil(list.length / 2);
    parts = [list.slice(0, half), list.slice(half)];
  }
  const bad = [];
  for (const [k, part] of parts.entries()) bad.push(await solveUnits(part, hidden, batch, `${label}.${k}`));
  if (bad.some(Boolean)) return;
  // neither part is bad on its own
  const members = await shrink([], list, hidden, batch, `${label}.t`);
  const ids = idsOf(members);
  isolation.push({ kind: "combination", template: batch.project, members: ids, code: x.code });
  for (const f of members.flat().filter(isRunFence)) {
    addFinding(
      f,
      x.code === 5 ? "does not return, only together with the others named" : "crashes the compiler, only together with the others named",
      `a combination of ${ids.length} sample(s) (${ids.join(", ")}); each part runs clean alone; exit ${x.code}`,
      { kind: "dies", detail: x.code === 5 ? "does not return, only together with others" : "crashes the compiler, only together with others" },
    );
  }
}

// A part of a bad batch. Returns true when it was bad (its own findings are made), false when it ran clean.
async function solveUnits(units, hidden, batch, label) {
  const sub = batchOf(batch, units, hidden);
  const n0 = stats.batchFailures;
  await solve(sub, label);
  return stats.batchFailures > n0;
}

function leaf(batch, x, how) {
  const ids = x.staged.runs.map((f) => f.id);
  isolation.push({ kind: how, template: batch.project, members: ids, code: x.code, message: x.obj?.message ?? x.r.stderr.trim() });
  stats.unrun += x.staged.runs.length;
  for (const f of x.staged.runs) {
    addFinding(
      f,
      x.code === 5 ? "does not return when run alone" : x.code === 4 ? "crashes the compiler when run alone" : `makes tblaunch exit ${x.code} when run alone`,
      x.why,
      diesMeta(x.obj, x.why),
    );
  }
}

// ddmin: a minimal sub-list of `cands` that, with `fixed`, is bad. Assumes fixed+cands is bad.
async function shrink(fixed, cands, hidden, batch, label) {
  if (cands.length <= 1) return cands;
  const h = Math.ceil(cands.length / 2);
  const L = cands.slice(0, h);
  const R = cands.slice(h);
  const isBadRun = async (units, tag) => {
    const x = await execute(batchOf(batch, units, hidden), `${label}${tag}`);
    return !x.skip && isBad(x.code);
  };
  if (await isBadRun([...fixed, ...L], "L")) return shrink(fixed, L, hidden, batch, `${label}L`);
  if (await isBadRun([...fixed, ...R], "R")) return shrink(fixed, R, hidden, batch, `${label}R`);
  const l = await shrink([...fixed, ...R], L, hidden, batch, `${label}l`);
  const r = await shrink([...fixed, ...l], R, hidden, batch, `${label}r`);
  return [...l, ...r];
}

for (const [index, batch] of batches.entries()) await solve(batch, `batch ${index}`);

// ---- the canaries of the exclusion list (r26a). Each package and stage the list excludes is taken to that stage once:
// for a list, its first id alone in a project of its own; for "*", all of the package's samples, batched as the run
// batches them (the template's), with no halving and no retry. It is expected to fail AT the stage: a fail there is one
// summary line, a pass or a failure at `build` is a finding and exit 1. Wrong output is never a failure.
const canaryLines = [];
const canaryFindings = [];
const canaryRuns = [];
// The stage one canary batch failed at, from tblaunch's JSON (null: it got through): `build` for compile errors and a
// build that failed, `compiler-run` for the compiler's own run failing (the plain mode), `exe-run` for the exe
// crashing, opening a box, never returning or exiting non-zero (--exe).
function canaryStageOf(x) {
  const o = x.obj;
  const code = x.r.code;
  const harness = () => {
    throw new Error(`canary batch ${x.staged.dir}: tblaunch run exited ${code} with no stage to read: ${o?.message ?? x.r.stderr.trim()}`);
  };
  if (!o) return harness();
  // r27a (contract 2): an LLVM refusal anywhere is a build failure, exit 5, the lines in `message`, and no exe is run
  if (code === 5 && /(^| \| )(\[LLVM\] )?(LLVM compilation error in |codegen error occurred when compiling )/.test(o.message ?? "")) return "build";
  if (values.exe) {
    const e = o.exe;
    if (e) {
      const parsed = parseRun(e.lines ?? [], x.staged.runs.length);
      return parsed.done && !e.timedOut && !e.fault && !e.dialogs?.length && e.exitCode === 0 ? null : "exe-run";
    }
    if (code === 1 || !o.built) return "build";
    return harness();
  }
  const run = o.run;
  if (code === 0) return run?.returned === true ? null : "compiler-run";
  if (code === 1) return "build";
  if (code === 2) return run?.compilerRun?.failed ? "compiler-run" : "build"; // a failure line only in the build log sits at the build
  if (code === 3 || code === 4 || code === 5) return run?.executing ? "compiler-run" : "build";
  return harness();
}
async function runCanary(c) {
  const stage = values.exe && c.stage === "compiler-run" ? "exe-run" : c.stage;
  const cb = makeBatches(c.fences, {
    batchSize: Number(values.batch),
    jobs: 1,
    alone: (members) => members.some((f) => DECLARES_MAIN.test(f.content)),
  }).map((b) => ({ ...b, run: true }));
  const failedAt = [];
  for (const [i, b] of cb.entries()) {
    const label = `canary ${c.pkg} ${stage} ${i}`;
    if (values.exe && b.noMain) {
      notes.push(`${label} (${b.project}) not run in an exe: it declares its own Sub Main`);
      continue;
    }
    const x = await execute(b, label);
    if (x.skip) {
      notes.push(`${label} (${b.project}) not run: ${x.skip}`);
      continue;
    }
    const at = canaryStageOf(x);
    failedAt.push(at);
    canaryRuns.push({ package: c.pkg, stage, batch: i, samples: x.staged.runs.length, exit: x.r.code, failedAt: at });
  }
  const v = canaryVerdict({ pkg: c.pkg, stage, count: c.count }, failedAt);
  console.log(v.finding ? `FINDING  ${v.text}` : `  canary: ${v.text}`);
  (v.finding ? canaryFindings : canaryLines).push(v.text);
}
if (!values["no-canaries"] && (!SHARD || SHARD.i === 1)) {
  try {
    for (const c of ex.canaries) await runCanary(c);
  } catch (e) {
    if (!values.keep) rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    await cacheLease.release();
    exFail(`a canary batch could not be read: ${e.message}`);
  }
}

// ---- what each sample came to (outcomes), from the state of this run: findings, metaOf, matchedIds
function computeOutcomes() {
  const msgsById = new Map();
  for (const f of findings) {
    if (!msgsById.has(f.id)) msgsById.set(f.id, new Set());
    msgsById.get(f.id).add(f.message);
  }
  const out = new Map(); // id -> { state: skipped | fail | matched | notRun | excluded | flaky, entry? } (entry as the baseline stores it)
  for (const id of scopeIds) {
    if (excludedIds.has(id)) out.set(id, { state: "excluded" });
    else if (skippedIds.has(id)) out.set(id, { state: "skipped" });
    else if (metaOf.has(id)) out.set(id, { state: "fail", entry: metaOf.get(id) });
    else if (msgsById.has(id)) out.set(id, { state: "fail", entry: { kind: "mismatch", findings: [...msgsById.get(id)].sort() } });
    else if (matchedIds.has(id)) out.set(id, { state: "matched" });
    else out.set(id, { state: "notRun" });
  }
  return out;
}
const outcomes = computeOutcomes();

// ---- the confirmation re-run (r35a; the owner, 2026-10-18). With --expect, a sample the run reports as NEW (failing, and not in
// the baseline as it failed) is run again once, its whole unit (a projname group whole), batched as the run batches, with the
// bisect as usual. recheckVerdict decides: the same failure again confirms it; a pass, or the baseline's own entry, makes it
// flaky (not new); another failure keeps it new, with both results shown. A GONE sample is not run again: a fix is not load.
const flaky = []; // { id, first, second }
const secondOf = new Map(); // id -> the second result of a sample that stays NEW but failed differently
const recheckStats = { new: 0, units: 0, confirmed: 0, different: 0, flaky: 0, ms: 0 };
if (baseline && !values["no-recheck"]) {
  const newIds = [];
  for (const id of scopeIds) {
    const o = outcomes.get(id);
    const b = baseline.byId.get(id) ?? null;
    if (o.state === "fail" && !(b && canon(b) === canon(o.entry))) newIds.push(id);
  }
  if (newIds.length) {
    const t0 = Date.now();
    const keys = new Set(runList.filter((f) => !travels(f) && newIds.includes(f.id)).map(unitKey));
    const rlist = runList.filter((f) => travels(f) || keys.has(unitKey(f)));
    const pages = new Set(rlist.filter((f) => !travels(f)).map((f) => f.rel));
    const rbatches = makeBatches(rlist.filter((f) => !travels(f) || pages.has(f.rel)), {
      batchSize: Number(values.batch),
      jobs: 1,
      alone: (members) => members.some((f) => DECLARES_MAIN.test(f.content)),
    }).map((b) => ({ ...b, run: true }));
    // the first pass's state is put aside, the re-run fills the same containers, and the first pass's state comes back
    const savedFindings = [...findings];
    const savedMeta = new Map(metaOf);
    const savedMatched = new Set(matchedIds);
    const savedUnrun = new Set(unrunIds);
    const savedStats = { ...stats };
    findings.length = 0;
    metaOf.clear();
    matchedIds.clear();
    unrunIds.clear();
    for (const [i, b] of rbatches.entries()) await solve(b, `recheck ${i}`);
    const second = computeOutcomes();
    findings.length = 0;
    findings.push(...savedFindings);
    metaOf.clear();
    for (const [k, v] of savedMeta) metaOf.set(k, v);
    matchedIds.clear();
    for (const v of savedMatched) matchedIds.add(v);
    unrunIds.clear();
    for (const v of savedUnrun) unrunIds.add(v);
    for (const k of Object.keys(stats)) delete stats[k];
    Object.assign(stats, savedStats);
    for (const id of newIds) {
      const first = outcomes.get(id).entry;
      const s = second.get(id);
      const verdict = recheckVerdict(first, s, baseline.byId.get(id) ?? null);
      if (verdict === "flaky") {
        flaky.push({ id, first, second: secondEntry(s) });
        outcomes.set(id, { state: "flaky", first, second: secondEntry(s) });
        recheckStats.flaky++;
      } else {
        recheckStats.confirmed++;
        if (verdict === "different") {
          recheckStats.different++;
          secondOf.set(id, secondEntry(s));
        }
      }
    }
    recheckStats.new = newIds.length;
    recheckStats.units = keys.size;
    recheckStats.ms = Date.now() - t0;
    console.log(
      `recheck: ${recheckStats.new} new sample(s) in ${recheckStats.units} unit(s) rerun, ${recheckStats.confirmed} confirmed${recheckStats.different ? ` (${recheckStats.different} of them failing differently)` : ""}, ${recheckStats.flaky} flaky, ${(recheckStats.ms / 1000).toFixed(1)} s`,
    );
  }
}

// the run's end: a folder Windows holds on to is noted, so that the results below are still written
if (!values.keep) {
  try {
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch (e) {
    console.log(`  note: ${work} was not removed (${e.code ?? e.message})`);
  }
}
for (const n of notes) console.log(`  note: ${n}`);
if (!baseline) {
  for (const f of findings) {
    console.log(`FAIL  ${f.where}  (${f.id})`);
    console.log(`        ${f.message}`);
    if (f.detail) console.log(`        ${f.detail}`);
  }
}

// ---- expectations: what each sample came to, then judged against the baseline and/or written as a new one
const describe = (e) => {
  if (!e) return "(not in the baseline)";
  if (e.kind === "matched") return "matches the page";
  if (e.kind === "notJudged") return `not judged (${e.state})`;
  if (e.kind === "dies") return `dies: ${e.timeout ? "timeout" : [e.box, e.exit !== undefined ? `exit ${e.exit}` : null, e.fault ? `fault ${e.fault}` : null, e.detail].filter(Boolean).join(", ")}`;
  if (e.kind === "buildFails") return `batch does not build: ${e.group}`;
  return `mismatch: ${e.findings.join(" | ").slice(0, 300)}`;
};
let report = null;
if (baseline) {
  report = { mode: modeKey, file: values.expect, expected: [], gone: [], new: [], matched: [], skipped: [...skippedIds].sort(), excluded: [...excludedIds].sort(), notRun: [], flaky: [] };
  for (const id of scopeIds) {
    const o = outcomes.get(id);
    const b = baseline.byId.get(id) ?? null;
    if (o.state === "skipped" || o.state === "excluded") continue;
    if (o.state === "flaky") report.flaky.push({ id, first: o.first, second: o.second });
    else if (o.state === "notRun") report.notRun.push(id);
    else if (o.state === "matched") {
      report.matched.push(id);
      if (b) report.gone.push({ id, was: b });
    } else if (b && canon(b) === canon(o.entry)) report.expected.push(id);
    else report.new.push({ id, entry: o.entry, was: b, ...(secondOf.has(id) ? { second: secondOf.get(id) } : {}) });
  }
  for (const n of report.new) console.log(`NEW   ${n.id}\n        ${describe(n.entry)}${n.second ? `\n        second run: ${describe(n.second)}` : ""}${n.was ? `\n        baseline had: ${describe(n.was)}` : ""}`);
  for (const f of report.flaky) console.log(`FLAKY ${f.id}\n        first run: ${describe(f.first)}\n        second run: ${describe(f.second)}`);
  for (const g of report.gone) console.log(`GONE  ${g.id}  (matches the page now; baseline had: ${describe(g.was)})`);
  for (const id of report.notRun.slice(0, 20)) console.log(`NOTRUN ${id}`);
  if (report.notRun.length > 20) console.log(`NOTRUN ... and ${report.notRun.length - 20} more (see "expect.notRun" in the --out JSON)`);
  console.log(
    `3-run-check --expect ${values.expect} [${modeKey}]: ${report.expected.length} expected, ${report.gone.length} gone, ${report.new.length} new, ${report.flaky.length} flaky; ` +
      `${report.skipped.length} left out as expected, ${report.excluded.length} excluded by the docs list, ${report.notRun.length} not run`,
  );
}
let rebaselined = new Set(); // ids this run wrote into the --rebaseline file: they no longer make the run fail
if (values.rebaseline) {
  const rfile = path.resolve(LR, values.rebaseline);
  const raw = readFileSync(rfile, "utf8");
  const r = rebaselineFile(readExpectFile(rfile), modeKey, report, values["rebaseline-ids"] ? new RegExp(values["rebaseline-ids"]) : null);
  if (r.changes.length) writeFileSync(rfile, JSON.stringify(sortKeys(r.file), null, 1).replace(/\n/g, raw.includes("\r\n") ? "\r\n" : "\n") + (raw.includes("\r\n") ? "\r\n" : "\n"), "utf8");
  for (const c of r.changes) console.log(`  ${c.op.padEnd(8)} ${c.id}${c.entry ? `  (${describe(c.entry)})` : ""}${c.was && c.op !== "removed" ? ` was: ${describe(c.was)}` : ""}`);
  console.log(`rebaseline ${values.rebaseline} [${modeKey}]: ${r.added} added, ${r.replaced} replaced, ${r.removed} removed, ${r.untouched} untouched by this run`);
  rebaselined = new Set(r.changes.map((c) => c.id));
}
if (values["write-expect"]) {
  const wfile = path.resolve(LR, values["write-expect"]);
  mkdirSync(path.dirname(wfile), { recursive: true });
  const file = readExpectFile(wfile);
  const samples = {};
  const groups = {};
  for (const id of scopeIds) {
    const o = outcomes.get(id);
    // a sample not examined in this run (left out, or not reached) keeps the baseline's entry
    const e = o.state === "fail" ? o.entry : o.state === "skipped" || o.state === "excluded" || o.state === "notRun" || o.state === "flaky" ? (baseline?.byId.get(id) ?? null) : null;
    if (!e) continue;
    if (e.kind === "buildFails") (groups[e.group] ??= { samples: [] }).samples.push(id);
    else samples[id] = e;
  }
  for (const g of Object.values(groups)) g.samples.sort();
  file.modes[modeKey] = { buildFails: groups, samples };
  writeFileSync(wfile, `${JSON.stringify(sortKeys(file), null, 1)}\n`, "utf8");
  console.log(`3-run-check: wrote ${wfile}: ${Object.keys(samples).length} sample entr${Object.keys(samples).length === 1 ? "y" : "ies"}, ${Object.keys(groups).length} buildFails group(s) for ${modeKey}`);
}
console.log(
  `3-run-check: ${nRun} run samples, ${stats.batches} batches run (${stats.batchFailures} not clean): ` +
    `${stats.ran} ran, ${stats.matched} matched the page, ${stats.unrun} not run, ${findings.length} finding(s)` +
    (excludedIds.size ? `; ${excludedIds.size} excluded by the docs list, ${canaryLines.length} canar${canaryLines.length === 1 ? "y" : "ies"} failed as expected, ${canaryFindings.length} canary finding(s)` : "") +
    (stats.compilerRunFailed ? `; ${stats.compilerRunFailed} batch(es) whose compiler run failed and whose exe ran` : ""),
);
if (values.raw && !values.exe) console.log(`3-run-check --raw: ${rawStats.runs} run(s), ${rawStats.lines} output line(s), ${rawStats.stamped} stamped, ${rawStats.bad} run(s) where run.raw is not run.output with the stamps stripped`);
if (values.exe) console.log(`3-run-check --exe: Debug.Print rewritten ${rewriteStats.print} time(s), Debug.Cls ${rewriteStats.cls} (of those, in ${pkgStats.packages} package batch copies: ${pkgStats.files} file(s), Print ${pkgStats.print}, Cls ${pkgStats.cls})`);
if (values.out) mkdirSync(path.dirname(path.resolve(LR, values.out)), { recursive: true });
if (values.out) writeFileSync(path.resolve(LR, values.out),`${JSON.stringify({ mode: values.exe ? "exe" : "run", arch: values.arch, llvm: values.llvm, bisect: !values["no-bisect"], rewriteStats, pkgStats, stats, exclusions: { mode: EXMODE, stage: EXSTAGE, enabled: !values["no-exclusions"], excluded: [...excludedIds].sort(), unknown: ex.unknown, canaryLines, canaryFindings, canaryRuns }, results, isolation, notes, findings, ...(report ? { expect: report } : {}) }, null, 1)}\n`, "utf8");
await cacheLease.release();
// With no baseline a batch that failed fails the run even when no sample is blamed: under --no-bisect one that ended
// before its first sample began has no finding, only samples not run (2026-12-19).
process.exit(canaryFindings.length || rawStats.bad ? 1 : report ? (report.new.some((n) => !rebaselined.has(n.id)) || report.notRun.length ? 1 : 0) : findings.length || stats.batchFailures ? 1 : 0);
