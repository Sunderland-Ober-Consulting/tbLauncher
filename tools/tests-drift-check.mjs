// The case finder of `tblaunch run --tests` (src/launcher/Sources/Tests.twin) against the docs repo's (scripts/lib/tb-tests.mjs):
// they must find the same cases, and use the same modifier list.
//
//   node tools/tests-drift-check.mjs [--tblaunch <exe>] [--jobs N] [--only <regex>] [--out <json>]
//
// 1. MODIFIERS: Tests.twin's constant is compared with `MODIFIERS` in scripts/lib/twin-declarations.mjs, the list the docs
//    repo's own gate (check_twin_parsers.mjs) guards. Needs no exe. A difference is exit 1: change both, in the same commit.
// 2. With --tblaunch: `tblaunch tests-list` over every tree the docs repo's test tools read, against findCases over the same files:
//      * test/package-tests/<Package>/: the project package_tests.mjs stages (Expect.twin and the package's Sources), and its
//        compile/ folder when it has one, each as a folder with a Settings file of its own;
//      * bugs/*/src and bugs/filed/*/src: exported trees;
//      * each bugs/*/<slug>.twinproj and bugs/filed/*/<slug>.twinproj: the packed form, against findCases over the project
//        unpacked with impexp.mjs (decision 6 of plan/PLAN-native-parity.md).
//    The lists must be equal: tests, compile cases (name, file, line, codes, anyError, and inPackage and arch for a package
//    case, as findCases gives them) and problems, in order.
// The docs repo is read, never written; the trees are staged in a temp folder, and tblaunch is started only through
// runTblaunch (a private desktop). Exit codes: 0 equal, 1 a difference, 2 the check could not run.

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { DOCS, LR, runTblaunch, useTblaunch } from "../phase2/lib.mjs";

const { values } = parseArgs({
  options: {
    tblaunch: { type: "string" },
    jobs: { type: "string", default: "4" },
    only: { type: "string" },
    out: { type: "string" },
    help: { type: "boolean", short: "h", default: false },
  },
});
if (values.help) {
  console.log("usage: node tools/tests-drift-check.mjs [--tblaunch <exe>] [--jobs N] [--only <regex>] [--out <json>]\nExit codes: 0 equal, 1 a difference, 2 could not run");
  process.exit(0);
}

const docs = (rel) => pathToFileURL(path.join(DOCS, rel)).href;
const { MODIFIERS } = await import(docs("scripts/lib/twin-declarations.mjs"));
const { findCases } = await import(docs("scripts/lib/tb-tests.mjs"));
const { unpackProject } = await import(docs("scripts/lib/tb-project.mjs"));

let failures = 0;
const say = (ok, name, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "ok    " : "DIFF  "}${name}${detail ? `  -- ${detail}` : ""}`);
};

// ---- 1. the modifier list
const twin = readFileSync(path.join(LR, "src", "launcher", "Sources", "Tests.twin"), "utf8");
const mine = /Public Const MODIFIERS As String = "([^"]*)"/.exec(twin)?.[1];
if (mine === undefined) {
  console.error("tests-drift-check: Tests.twin has no MODIFIERS constant");
  process.exit(2);
}
say(mine === MODIFIERS, "MODIFIERS", mine === MODIFIERS ? `${MODIFIERS.split("|").length} words` : `Tests.twin: ${mine}\n      docs:       ${MODIFIERS}`);

// ---- 2. the finder
if (!values.tblaunch) {
  process.exit(failures ? 1 : 0);
}
useTblaunch(path.resolve(values.tblaunch));
const work = mkdtempSync(path.join(os.tmpdir(), `${process.env.LR_PREFIX ?? "lr-drift"}-drift-`));
const SETTINGS = "{}\n";

/** tbrun's twinFiles: every .twin under <tree>/Sources, sorted by the path with the OS separator, named with `/`. */
function twinFiles(tree) {
  const dir = path.join(tree, "Sources");
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true })
    .filter((rel) => rel.toLowerCase().endsWith(".twin"))
    .sort()
    .map((rel) => ({ name: rel.split(path.sep).join("/"), text: readFileSync(path.join(dir, rel), "utf8") }));
}

/** What findCases finds, in the shape `tests-list` prints. */
function oracle(tree) {
  const c = findCases(twinFiles(tree));
  return {
    tests: c.tests.map((t) => ({ fixture: t.fixture, name: t.name, file: t.file, line: t.line })),
    compiles: c.compiles.map((x) => ({
      name: x.name,
      file: x.file,
      line: x.line,
      codes: x.codes,
      anyError: x.anyError,
      ...(x.inPackage ? { inPackage: true } : {}),
      ...(x.arch ? { arch: x.arch } : {}),
    })),
    problems: c.problems,
  };
}

const items = [];
function stage(label, files) {
  const dir = path.join(work, label.replace(/[^\w.-]/g, "_"));
  mkdirSync(path.join(dir, "Sources"), { recursive: true });
  writeFileSync(path.join(dir, "Settings"), SETTINGS);
  for (const f of files) {
    const out = path.join(dir, "Sources", ...f.name.split("/"));
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, f.text.replace(/\r?\n/g, "\r\n")); // CRLF, as package_tests.mjs stages them
  }
  return dir;
}
const readTree = (root) =>
  existsSync(root)
    ? readdirSync(root, { recursive: true })
        .filter((rel) => rel.toLowerCase().endsWith(".twin"))
        .sort()
        .map((rel) => ({ name: rel.split(path.sep).join("/"), text: readFileSync(path.join(root, rel), "utf8") }))
    : [];

const pt = path.join(DOCS, "test", "package-tests");
for (const pkg of readdirSync(pt, { withFileTypes: true }).filter((e) => e.isDirectory())) {
  const sources = [{ name: "Expect.twin", text: readFileSync(path.join(pt, "Expect.twin"), "utf8") }, ...readTree(path.join(pt, pkg.name, "Sources"))];
  items.push({ label: `package-tests/${pkg.name}`, tree: () => stage(`pt-${pkg.name}`, sources) });
  if (existsSync(path.join(pt, pkg.name, "compile"))) {
    items.push({ label: `package-tests/${pkg.name}/compile`, tree: () => stage(`ptc-${pkg.name}`, readTree(path.join(pt, pkg.name, "compile"))) });
  }
}
const bugsRoots = [path.join(DOCS, "bugs"), path.join(DOCS, "bugs", "filed")];
for (const root of bugsRoots) {
  if (!existsSync(root)) continue;
  for (const e of readdirSync(root, { withFileTypes: true }).filter((x) => x.isDirectory() && x.name !== "filed")) {
    const dir = path.join(root, e.name);
    const rel = path.relative(path.join(DOCS, "bugs"), dir).split(path.sep).join("/");
    if (existsSync(path.join(dir, "src", "Settings"))) items.push({ label: `bugs/${rel}/src`, tree: () => path.join(dir, "src") });
    const proj = path.join(dir, `${e.name}.twinproj`);
    if (existsSync(proj)) {
      items.push({
        label: `bugs/${rel}/${e.name}.twinproj`,
        project: proj,
        expected: () => {
          const out = path.join(work, `unpacked-${rel.replace(/\W/g, "_")}`);
          unpackProject(proj, out);
          return oracle(out);
        },
      });
    }
  }
}
// Lines the corpus does not hold, each of which a regular expression of tb-tests.mjs decides: the finder must decide it the same
// way. One file per group, so that a [TestFixture] left open by one does not reach the next.
const NBSP = "\u00a0";
const SYNTHETIC = {
  "Attributes.twin": [
    "[TestFixture]", "Module M1", "  [TestCase]", "  Sub A()", "  End Sub",
    "  [ TestCase ]", "  Sub B( )", "  End Sub",
    "  [TestCase(False)]", "  Sub C()", "  End Sub",
    "  [TestCase( false )]", "  Sub D()", "  End Sub",
    "  [TestCase(True)]", "  Sub E()", "  End Sub",
    '  [TestCase("a)b")]', "  Sub F()", "  End Sub",
    '  [TestCase("unterminated)]', "  Sub G()", "  End Sub",
    "  [TestCase()]", "  Sub H()", "  End Sub",
    "  [testcase]", "  sub I()", "  End Sub",
    "  [Foo] [TestCase] [Bar(1)]", "  Sub J()", "  End Sub",
    "  [TestCase] [Foo", "  Sub K()", "  End Sub",
    "  [TestCase] ' comment", "  Sub L()", "  End Sub",
    "  [TestCase]", "", "  ' between", "  Rem between", "  Sub M()", "  End Sub",
    "  [TestCase] Sub N(): End Sub",
    "  [TestCase]", "  Public Static Sub O()", "  End Sub",
    "  [TestCase]", "  Private  Overridable   Sub P ()", "  End Sub",
    "  [TestCase]", "  Sub Q", "  End Sub",
    "  [TestCase]", "  Sub R() ' x", "  End Sub",
    "  [TestCase]", "  Sub S(a)", "  End Sub",
    "  [TestCase]", "  Sub T(  )  ", "  End Sub",
    "  [TestCase]", "  Sub U(", "  End Sub",
    "  [TestCase]", "  Sub Caf\u00e9()", "  End Sub",
    "  [TestCase]", "  Function V() As Long", "  End Function",
    "  [TestCase]", "  Property Get W() As Long", "  End Property",
    "  [TestCase]", "  Dim X As Long",
    "  [TestCase]", "  Subroutine Y()",
    "  [TestCase]", "  Bogus Sub Z()",
    "End Module",
    "[TestCase]", "Sub OutsideAModule()", "End Sub",
  ],
  "Modules.twin": [
    "[TestFixture]", "Public Module M2", "  [TestCase] Sub A()", "  End Sub", "End Module",
    "[TestFixture]", "Friend   Partial\tModule  M3", "  [TestCase]", "  Sub A()", "  End Sub", "End   Module",
    "[TestFixture]", "MODULE M4 ' x", "  [TestCase]", "  Sub A()", "  End Sub", "End Module ' x",
    "[TestFixture(False)]", "Module M5", "  [TestCase]", "  Sub A()", "  End Sub", "End Module",
    "[Description(\"x\")] [TestFixture]", "Module M6", "  [TestCase]", "  Sub A()", "  End Sub", "End Modules",
    "  [TestCase]", "  Sub StillInM6()", "  End Sub",
    "Module", "Module M7x", "Class C1", "  [TestCase]", "  Sub InClass()", "  End Sub", "End Class",
    "[TestFixture]", "Module M8", "  Module Nested", "  [TestCase]", "  Sub InNested()", "  End Sub", "  End Module", "  [TestCase]", "  Sub AfterNested()", "  End Sub", "End Module",
    "[TestFixture]", "Module Caf\u00e9Module", "  [TestCase]", "  Sub InCafe()", "  End Sub", "End Module",
    "[TestFixture]", "Module ProtectedX", "  [TestCase]", "  Protected Sub A()", "  End Sub", "End Module",
    "[TestFixture]", "Extern Inline Module M9", "  [TestCase]", "  Sub A()", "  End Sub", "End Module",
    "[TestFixture]", "PublicModule M10", "  [TestCase]", "  Sub A()", "  End Sub", "End Module",
  ],
  "Cases.twin": [
    "x = 1 ' CASE A1: none", "x = 1 'CASE A2:TB1,TB2", "x = 1 ' CASE A3: TB1 ,TB2 ", "x = 1\t'\tCASE\tA4\t:\tNONE\t",
    "x = 1 ' CASE A5:", "x = 1 ' case A6: tb5074", "x = \"it's\" ' CASE A7: none", "x = 1 '' CASE A8: none",
    "x = 1 ' CASE A9: none trailing", "x = 1 ' CASE A10: error", "x = 1 ' CASE A11: ERROR ", "x = 1 ' CASE A12: TB", "x = 1 ' CASE A13: TB1,",
    "x = 1 ' CASE A14: TB1, TB2, TB3", "x = 1 ' CASE A15: TB12 TB13", "' CASE A16: none", "Rem ' CASE A17: none", "x = 1 ' CASE : none",
    "x = 1 ' CASE A18 none", "x = 1 ' CASEA19: none", "x = 1 ' CASE A20 : none", "x = 1 ' CASE A-21: none", "x = 1 ' CASE Caf\u00e9: none",
    "x = 1 ' a ' CASE A22: none", "x = 1 ' CASE A23: none ' CASE A24: error", "x = 1 ' CASE A25: nonexyz", "x = 1 ' CASE A26: errors",
    "x = 1 ' CASE A27: TB5074" + NBSP, "x = 1 ' CASE A28: tb5074, Tb5075",
  ],
  // the package form (contract 19): PACKAGE_CASE_RE
  "PackageCases.twin": [
    "' CASE P1: package TB0003 wdGDIP.twin:3126", "'CASE P2:package	TB1	Libs/cThing.twin:21	", "' case P3: PACKAGE tb5001 a/b-c.d_e.twin:007 ",
    "' CASE P4: win32 package TB1 x.twin:1", "' CASE P5: WIN64	package TB1 x.twin:2", "' CASE P6: win32package TB1 x.twin:3",
    "' CASE P7: win16 package TB1 x.twin:4", "' CASE P8: win32 win64 package TB1 x.twin:5", "' CASE P9: package TB1, TB2 x.twin:6",
    "' CASE P10: package TB1 x.twin", "' CASE P11: package TB1 x.twin:", "' CASE P12: package TB1 x.twin:7 trailing",
    "' CASE P13: package TB x.twin:8", "' CASE P14: package TB1x.twin:9", "' CASE P15: packageTB1 x.twin:10",
    "' CASE P16: package TB1 x y.twin:11", "' CASE P17: package TB1 c:/x.twin:12", "' CASE P18: package TB1 x.twin:0",
    "' CASE P19: package TB1 x.twin:1234567890", "x = 1 ' CASE P20: package TB1 x.twin:13", "Rem ' CASE P21: package TB1 x.twin:14",
    "' a ' CASE P22: package TB1 x.twin:15", "' CASE P23: package TB1 x.twin:16 ' CASE P24: package TB2 y.twin:17",
    "' CASE P25: package TB1 Café.twin:18", "' CASE P26: package TB1 x.twin:19" + NBSP, "' CASE P27 : win64 package TB0003 x.twin:20",
    "' CASE P28: package error x.twin:21", "' CASE P29: package none", "' CASE P30: package TB1 ./x\y.twin:22",
  ],
  "Whitespace.twin": [
    NBSP, "[TestFixture]" + NBSP, "Module M11", NBSP + "[TestCase]", "  Sub A()", "  End Sub", "End Module",
  ],
};
const BOM_FILE = ["\ufeff[TestFixture]", "Module Bom", "  [TestCase]", "  Sub A()", "  End Sub", "End Module"];
const CR_FILE = "[TestFixture]\rModule CrOnly\r  [TestCase]\r  Sub A()\r  End Sub\r  [TestCase]\r  Sub B()\r  End Sub\rEnd Module\r' CASE C1: none\r";
const MIXED_FILE = "[TestFixture]\r\nModule Mixed\n  [TestCase]\r  Sub A()\r\r\n  End Sub\n\r  [TestCase]\n  Sub B()\n  End Sub\r\nEnd Module\r\n";
{
  // DRIFT_SYN=<regex> keeps only the synthetic files whose name matches (a debugging aid: which file makes the finder fail)
  const syn = Object.entries(SYNTHETIC)
    .map(([name, lines]) => ({ name: `Syn/${name}`, text: lines.join("\n") }))
    .filter((f) => !process.env.DRIFT_SYN || new RegExp(process.env.DRIFT_SYN, "i").test(f.name));
  if (!process.env.DRIFT_SYN) syn.push({ name: "Syn/Bom.twin", text: BOM_FILE.join("\n") });
  items.push({
    label: "synthetic lines",
    tree: () => {
      const dir = stage("synthetic", []);
      for (const f of syn) {
        const out = path.join(dir, "Sources", ...f.name.split("/"));
        mkdirSync(path.dirname(out), { recursive: true });
        writeFileSync(out, f.text, "utf8"); // LF, and the BOM as written
      }
      writeFileSync(path.join(dir, "Sources", "Syn", "CrOnly.twin"), CR_FILE);
      writeFileSync(path.join(dir, "Sources", "Syn", "Mixed.twin"), MIXED_FILE);
      writeFileSync(path.join(dir, "Sources", "Syn", "Latin1.twin"), Buffer.from("[TestFixture]\nModule Lat\n  [TestCase]\n  Sub A()\n  End Sub\nEnd Module\n' bad utf8 \xff\xfe CASE L1: none\n", "latin1"));
      writeFileSync(path.join(dir, "Sources", "Syn", "Upper.TWIN"), "[TestFixture]\nModule UpperExt\n  [TestCase]\n  Sub A()\n  End Sub\nEnd Module\n");
      writeFileSync(path.join(dir, "Sources", "Syn", "NotTwin.txt"), "[TestFixture]\nModule NotTwin\n  [TestCase]\n  Sub A()\n  End Sub\nEnd Module\n");
      mkdirSync(path.join(dir, "Sources", "Syn", "a"), { recursive: true });
      writeFileSync(path.join(dir, "Sources", "Syn", "a.twin"), "[TestFixture]\nModule DotAfter\n  [TestCase]\n  Sub A()\n  End Sub\nEnd Module\n");
      writeFileSync(path.join(dir, "Sources", "Syn", "a", "b.twin"), "[TestFixture]\nModule InSub\n  [TestCase]\n  Sub A()\n  End Sub\nEnd Module\n");
      return dir;
    },
  });
}
const only = values.only ? new RegExp(values.only, "i") : null;
const todo = items.filter((i) => !only || only.test(i.label));
console.log(`${todo.length} tree(s)`);

let next = 0;
let compared = 0;
let cases = 0;
const rows = [];
async function lane(id) {
  for (;;) {
    const i = next++;
    if (i >= todo.length) return;
    const it = todo[i];
    try {
      const target = it.project ?? it.tree();
      const want = it.expected ? it.expected() : oracle(target);
      const r = await runTblaunch(["tests-list", target], { tag: `drift-${id}` });
      if (r.code !== 0) {
        rows.push({ label: it.label, ok: false, detail: `tests-list exit ${r.code}: ${r.stderr.trim()}` });
        continue;
      }
      const got = JSON.parse(r.stdout);
      const a = JSON.stringify(want);
      const b = JSON.stringify(got);
      compared++;
      cases += want.tests.length + want.compiles.length;
      rows.push({ label: it.label, ok: a === b, detail: a === b ? `${want.tests.length} test(s), ${want.compiles.length} compile case(s), ${want.problems.length} problem(s)` : `\n      docs:  ${a.slice(0, 600)}\n      mine:  ${b.slice(0, 600)}` });
    } catch (e) {
      rows.push({ label: it.label, ok: false, detail: String(e.message ?? e) });
    }
  }
}
await Promise.all(Array.from({ length: Math.max(1, Number(values.jobs) || 4) }, (_, id) => lane(id)));
rows.sort((x, y) => (x.label < y.label ? -1 : 1));
for (const r of rows) if (!r.ok) say(false, r.label, r.detail);
say(!rows.some((r) => !r.ok), `finder over ${compared} tree(s)`, `${cases} case(s) compared, ${rows.filter((r) => !r.ok).length} differ`);
if (values.out) writeFileSync(path.resolve(values.out), JSON.stringify(rows, null, 1));
rmSync(work, { recursive: true, force: true });
process.exit(failures ? 1 : 0);
