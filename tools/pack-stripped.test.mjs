// node --test tools/pack-stripped.test.mjs
// (PACK_STRIPPED_DOCS=<docs checkout> while the scanner change is not yet in the docs repo's staging.)

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";
import { DOCS } from "./docs-root.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const docsRoot = path.resolve(process.env.PACK_STRIPPED_DOCS ?? DOCS);
const docs = (name) => import(pathToFileURL(path.join(docsRoot, "scripts", "lib", name)).href);
const { stripComments, logicalLines } = await docs("twin-api.mjs");
const { unpackProject, packTree } = await docs("tb-project.mjs");
const { stripTree, headerLength, firstDifference, keepsMarkdown, bannerLines, withBanner } = await import("./pack-stripped.mjs");
const script = path.join(here, "pack-stripped.mjs");

const BOM = "\u{FEFF}";
const strip = (s, o) => stripComments(s, o).text;

const CASES = [
  ["a ' comment goes with the space before it", "x = 1   ' note\n", "x = 1\n"],
  ["a quote in a string", 's = "it\'s" \' c\n', 's = "it\'s"\n'],
  ["an escaped quote in a string", 's = "a""b\'c" \' d\n', 's = "a""b\'c"\n'],
  ["an apostrophe in an attribute", "[Description(\"it's\")] Public Sub X() ' c\n", "[Description(\"it's\")] Public Sub X()\n"],
  ["a date literal", "d = #1/2/2000# ' c\n", "d = #1/2/2000#\n"],
  ["a code line continuation", "x = 1 + _\n    2 ' c\n", "x = 1 + _\n    2\n"],
  ["Rem at the start", "Rem hello\nx\n", "x\n"],
  ["Rem after a colon", "x = 1: Rem note\n", "x = 1:\n"],
  ["Rem inside words", "Remove x\nRemark = 1\nFoo Rem:=1\n", "Remove x\nRemark = 1\nFoo Rem:=1\n"],
  ["a named argument", "Foo a:=1 ' c\n", "Foo a:=1\n"],
  ["a block comment inline", "a /* c */ b\n", "a b\n"],
  ["a block comment before code", "    /* voffset &H00A8*/ Property Get X()\n", "    Property Get X()\n"],
  ["a block comment at the end", "x = 1 /* c */\n", "x = 1\n"],
  ["a block comment across lines joins the code around it", "z = Foo(1) /* a\n    b */ + 3\nc\n", "z = Foo(1) + 3\nc\n"],
  ["code after a block that opened a line", "    /* a\n    b */ x = 1\n", "    x = 1\n"],
  ["Rem after Then keeps the If a single line", "If x = 5 Then Rem foo\nx = 7\n", "If x = 5 Then :\nx = 7\n"],
  ["Rem after Else", "If x Then y = 1 Else Rem foo\n", "If x Then y = 1 Else\n"],
  ["two block comments", "a /* x */ b /* y */ c\n", "a b c\n"],
  ["a continued comment", "x = 1 ' c _\ny = 2\nz = 3\n", "x = 1\nz = 3\n"],
  ["_ in a word does not continue", "' c_\ny = 2\n", "y = 2\n"],
  ["CRLF", "a ' c\r\nb\r\n", "a\r\nb\r\n"],
  ["the BOM", `${BOM}' c\nx\n`, `${BOM}x\n`],
  ["keepLines", "a\n' c\nb\n", "a\n\nb\n", { keepLines: true }],
];
for (const [what, src, want, opts] of CASES) {
  test(`stripComments: ${what}`, () => {
    const got = stripComments(src, opts);
    assert.equal(got.text, want);
    // The scanner reads what is left as it read the original, the compiler-only cases accounted for.
    assert.equal(firstDifference(src, got.text, got.comments), null);
    if (opts?.keepLines) assert.equal(got.text.split("\n").length, src.split("\n").length);
  });
}

test("logicalLines of the stripped text are the original's where the scans agree", () => {
  const src = ["Module M", "  ' c", '  Const S = "a\'b" \' c', "  Rem r", "  /* a", "  b */ Dim x As Long", "End Module", ""].join("\r\n");
  const lines = (s) => logicalLines(s).map((l) => l.text.replace(/\s+/g, " ").trim()).filter(Boolean);
  assert.deepEqual(lines(strip(src)), lines(src));
});

test("headerLength: a designer block is never part of the code", () => {
  const frm = 'VERSION 5.00\r\nBegin VB.Form F\r\n   Caption = "it\'s"\r\nEnd\r\nAttribute VB_Name = "F"\r\n\' c\r\nx = 1\r\n';
  assert.equal(headerLength(".frm", frm), frm.indexOf("Attribute"));
  assert.equal(headerLength(".frm", "VERSION 5.00\r\nBegin VB.Form F\r\nEnd\r\n"), 36);
  assert.equal(headerLength(".twin", frm), 0);
  assert.equal(headerLength(".cls", "Attribute VB_Name = \"C\"\n' c\n"), 0);
});

function makeTree() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lr-strip-test-"));
  const tree = path.join(dir, "tree");
  mkdirSync(path.join(tree, "Sources"), { recursive: true });
  mkdirSync(path.join(tree, "Packages", "P"), { recursive: true });
  writeFileSync(path.join(tree, "Settings"), '{ "project.name": "T" } // not a source\n');
  writeFileSync(path.join(tree, "Sources", "A.twin"), `${BOM}Module A\r\n    ' note\r\n    Public Sub S() ' trailing\r\n    End Sub\r\nEnd Module\r\n`);
  writeFileSync(path.join(tree, "Packages", "P", "B.twin"), "Class B\n    /* block\n    spanning */ Public X As Long ' t\nEnd Class\n");
  const frm = 'VERSION 5.00\r\nBegin VB.Form F\r\n   Caption = "it\'s"\r\n   BackColor = &H8000000F&  \' keep\r\nEnd\r\nAttribute VB_Name = "F"\r\n\' gone\r\nPrivate Sub Form_Load() \' gone too\r\nEnd Sub\r\n';
  writeFileSync(path.join(tree, "Sources", "F.frm"), frm);
  writeFileSync(path.join(tree, "Sources", "L1.bas"), Buffer.from("Attribute VB_Name = \"L\"\r\n' caf\xe9 \x80\r\nDim x ' c\r\n", "latin1"));
  writeFileSync(path.join(tree, "Sources", "data.tbform"), "' not a source file\n");
  writeFileSync(path.join(tree, "Sources", "res.bin"), Buffer.from([0x27, 0x0d, 0x0a, 0x00, 0xff]));
  return { dir, tree, frm };
}

test("stripTree: strips sources only, keeps headers, BOM, endings and other files", () => {
  const { dir, tree, frm } = makeTree();
  try {
    const r = stripTree(tree);
    assert.equal(r.failures.length, 0);
    assert.equal(r.sources, 4);
    assert.equal(r.files, 4);
    assert.equal(r.changed.get(path.join("Sources", "A.twin")).toString(), `${BOM}Module A\r\n    Public Sub S()\r\n    End Sub\r\nEnd Module\r\n`);
    assert.equal(r.changed.get(path.join("Packages", "P", "B.twin")).toString(), "Class B\n    Public X As Long\nEnd Class\n");
    const f = r.changed.get(path.join("Sources", "F.frm")).toString();
    assert.equal(f, `${frm.slice(0, frm.indexOf("' gone"))}Private Sub Form_Load()\r\nEnd Sub\r\n`);
    assert.equal(r.changed.get(path.join("Sources", "L1.bas")).toString("latin1"), 'Attribute VB_Name = "L"\r\nDim x\r\n');
    assert.ok(!r.changed.has(path.join("Sources", "data.tbform")) && !r.changed.has(path.join("Sources", "res.bin")));
    assert.ok(r.after < r.before && r.comments === 8);
    const kept = stripTree(tree, { keepLines: true }).changed.get(path.join("Packages", "P", "B.twin")).toString();
    assert.equal(kept.split("\n").length, 5);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("stripTree: a stripper that loses code fails the check", () => {
  const { dir, tree } = makeTree();
  try {
    const broken = (text, o) => {
      const r = stripComments(text, o);
      return { ...r, text: r.text.replace(/Public Sub S\(\)/, "Public Sub T()") };
    };
    const r = stripTree(tree, { strip: broken });
    assert.equal(r.failures.length, 1);
    assert.equal(r.failures[0].file, path.join("Sources", "A.twin"));
    assert.match(r.failures[0].stripped, /Sub T/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env: process.env });

/** Every file under `dir`: relative path -> bytes. */
function snapshot(dir, base = dir, out = new Map()) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) snapshot(abs, base, out);
    else out.set(path.relative(base, abs), readFileSync(abs));
  }
  return out;
}

const lrStripFolders = () => readdirSync(os.tmpdir()).filter((n) => n.startsWith("lr-strip-") && !n.startsWith("lr-strip-test-"));

test("CLI: a .twinproj input gives the same project as its tree, and leaves no temp folder", () => {
  const { dir, tree } = makeTree();
  try {
    const proj = path.join(dir, "in.twinproj");
    packTree(proj, tree);
    const before = lrStripFolders().join("|");
    const fromTree = path.join(dir, "from-tree.twinproj");
    const fromProj = path.join(dir, "from-proj.twinproj");
    let r = run(tree, fromTree);
    assert.equal(r.status, 0, r.stderr);
    r = run(proj, fromProj);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /4 of 4 source files stripped, 8 comments/);
    const a = path.join(dir, "a");
    const b = path.join(dir, "b");
    unpackProject(fromTree, a);
    unpackProject(fromProj, b);
    const sa = snapshot(a);
    const sb = snapshot(b);
    assert.ok(sa.size > 0);
    assert.deepEqual([...sb.keys()].sort(), [...sa.keys()].sort());
    for (const [rel, buf] of sa) assert.ok(buf.equals(sb.get(rel)), rel);
    assert.ok(!readFileSync(path.join(b, "Sources", "A.twin"), "utf8").includes("note"));
    // --keep-lines works for the project input too.
    const kept = path.join(dir, "kept.twinproj");
    assert.equal(run(proj, kept, "--keep-lines").status, 0);
    const c = path.join(dir, "c");
    unpackProject(kept, c);
    assert.equal(readFileSync(path.join(c, "Packages", "P", "B.twin"), "utf8").split("\n").length, 5);
    assert.equal(lrStripFolders().join("|"), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: --drop-md leaves every .md file out, from a tree and from a .twinproj, and nothing else", () => {
  const { dir, tree } = makeTree();
  try {
    writeFileSync(path.join(tree, "NOTES.md"), "# notes\n");
    writeFileSync(path.join(tree, "Sources", "Readme.MD"), "# readme\n");
    const proj = path.join(dir, "in.twinproj");
    packTree(proj, tree);
    const inputBefore = snapshot(tree);
    const plain = path.join(dir, "plain.twinproj");
    assert.equal(run(tree, plain).status, 0);
    const p = path.join(dir, "p");
    unpackProject(plain, p);
    const sp = snapshot(p);
    assert.ok(sp.has("NOTES.md") && sp.has(path.join("Sources", "Readme.MD")), "without the option the .md files are packed");
    for (const input of [tree, proj]) {
      const out = path.join(dir, "dropped.twinproj");
      const r = run(input, out, "--drop-md");
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /; 2 \.md file\(s\) left out \(/);
      const d = path.join(dir, "d");
      rmSync(d, { recursive: true, force: true });
      unpackProject(out, d);
      const sd = snapshot(d);
      assert.deepEqual([...sd.keys()].sort(), [...sp.keys()].filter((k) => !/\.md$/i.test(k)).sort());
      for (const [rel, buf] of sd) assert.ok(buf.equals(sp.get(rel)), rel);
    }
    // The input tree is as it was.
    const inputAfter = snapshot(tree);
    assert.deepEqual([...inputAfter.keys()].sort(), [...inputBefore.keys()].sort());
    for (const [rel, buf] of inputBefore) assert.ok(buf.equals(inputAfter.get(rel)), rel);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("keepsMarkdown: licence files and the root's CHANGELOG.md always, --keep-md by name in any folder or by path from the root", () => {
  const p = (...xs) => path.join(...xs);
  assert.equal(keepsMarkdown(p("LICENCE.md")), true);
  assert.equal(keepsMarkdown(p("CHANGELOG.md")), true);
  assert.equal(keepsMarkdown(p("changelog.MD")), true);
  assert.equal(keepsMarkdown(p("Sources", "CHANGELOG.md")), false, "only the root's");
  assert.equal(keepsMarkdown(p("Packages", "W", "licence.MD")), true);
  assert.equal(keepsMarkdown(p("Packages", "W", "LICENSE.md")), true);
  assert.equal(keepsMarkdown(p("Packages", "W", "CHANGELOG.md")), false);
  assert.equal(keepsMarkdown(p("NOTES.md")), false);
  assert.equal(keepsMarkdown(p("Packages", "W", "README.md"), ["readme.md"]), true);
  assert.equal(keepsMarkdown(p("Packages", "W", "CHANGELOG.md"), ["Packages/*/CHANGELOG.md"]), true);
  assert.equal(keepsMarkdown(p("Sources", "CHANGELOG.md"), ["Packages/*/CHANGELOG.md"]), false);
  assert.equal(keepsMarkdown(p("Packages", "W", "X", "CHANGELOG.md"), ["Packages/*/CHANGELOG.md"]), false, "* stays within a name");
  assert.equal(keepsMarkdown(p("CONTRACT.md"), ["C*.md"]), true);
  assert.equal(keepsMarkdown(p("NOTES.md"), ["C*.md", "N.md"]), false);
  assert.equal(keepsMarkdown(p("a+b.md"), ["a+b.md"]), true, "regex characters in a pattern are literal");
  assert.equal(keepsMarkdown(p("Resources", "HELP", "usage.md")), true, "the project's Resources");
  assert.equal(keepsMarkdown(p("resources", "notes.MD")), true, "any case");
  assert.equal(keepsMarkdown(p("Packages", "W", "Resources", "X", "a.md")), true, "a package's Resources");
  assert.equal(keepsMarkdown(p("Sources", "Resources", "a.md")), false, "only a project's or a package's");
  assert.equal(keepsMarkdown(p("Packages", "W", "X", "Resources", "a.md")), false);
});

test("stripTree: a Resources folder, the project's or a package's, is never stripped", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lr-strip-test-"));
  const tree = path.join(dir, "tree");
  try {
    for (const f of ["Resources/HELP", "Packages/P/resources/X", "Sources/Resources"]) mkdirSync(path.join(tree, ...f.split("/")), { recursive: true });
    writeFileSync(path.join(tree, "Settings"), "{}\n");
    writeFileSync(path.join(tree, "Resources", "HELP", "a.twin"), "x = 1 ' kept\n");
    writeFileSync(path.join(tree, "Packages", "P", "resources", "X", "b.bas"), "y = 2 ' kept\n");
    writeFileSync(path.join(tree, "Sources", "Resources", "c.twin"), "z = 3 ' gone\n");
    const r = stripTree(tree);
    assert.equal(r.failures.length, 0);
    assert.equal(r.sources, 1, "only Sources/Resources/c.twin is a source to strip");
    assert.deepEqual([...r.changed.keys()], [path.join("Sources", "Resources", "c.twin")]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: --drop-md keeps the root's CHANGELOG.md, from a tree and from a .twinproj, and a package's goes", () => {
  const { dir, tree } = makeTree();
  try {
    writeFileSync(path.join(tree, "CHANGELOG.md"), "# changelog\r\n\r\n## 9.0 (contract 9), 2026-10-18\r\n");
    writeFileSync(path.join(tree, "NOTES.md"), "# notes\n");
    writeFileSync(path.join(tree, "Packages", "P", "CHANGELOG.md"), "# the package's\n");
    const proj = path.join(dir, "in.twinproj");
    packTree(proj, tree);
    for (const input of [tree, proj]) {
      const out = path.join(dir, "out.twinproj");
      const r = run(input, out, "--drop-md");
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /; 2 \.md file\(s\) left out \(.*\); 1 kept \(CHANGELOG\.md\)/);
      const d = path.join(dir, "d");
      rmSync(d, { recursive: true, force: true });
      unpackProject(out, d);
      assert.equal(readFileSync(path.join(d, "CHANGELOG.md"), "utf8"), "# changelog\r\n\r\n## 9.0 (contract 9), 2026-10-18\r\n", "byte for byte");
      assert.ok(!existsSync(path.join(d, "NOTES.md")) && !existsSync(path.join(d, "Packages", "P", "CHANGELOG.md")));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: --drop-md keeps licence files and what --keep-md names; --keep-md alone is refused", () => {
  const { dir, tree } = makeTree();
  try {
    writeFileSync(path.join(tree, "NOTES.md"), "# notes\n");
    writeFileSync(path.join(tree, "Packages", "P", "LICENCE.md"), "MIT\n");
    writeFileSync(path.join(tree, "Packages", "P", "CHANGELOG.md"), "# changes\n");
    const out = path.join(dir, "out.twinproj");
    let r = run(tree, out, "--drop-md");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /; 2 \.md file\(s\) left out \(.*\); 1 kept \(Packages[\\/]P[\\/]LICENCE\.md\)/);
    const d = path.join(dir, "d");
    unpackProject(out, d);
    assert.equal(readFileSync(path.join(d, "Packages", "P", "LICENCE.md"), "utf8"), "MIT\n");
    assert.ok(!existsSync(path.join(d, "NOTES.md")) && !existsSync(path.join(d, "Packages", "P", "CHANGELOG.md")));
    r = run(tree, out, "--drop-md", "--keep-md", "Packages/*/CHANGELOG.md", "--keep-md", "notes.md");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /; 0 \.md file\(s\) left out; 3 kept \(/);
    const e = path.join(dir, "e");
    unpackProject(out, e);
    assert.ok(existsSync(path.join(e, "NOTES.md")) && existsSync(path.join(e, "Packages", "P", "CHANGELOG.md")));
    r = run(tree, path.join(dir, "refused.twinproj"), "--keep-md", "NOTES.md");
    assert.equal(r.status, 2);
    assert.match(r.stderr, /--keep-md needs --drop-md/);
    assert.ok(!existsSync(path.join(dir, "refused.twinproj")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: a .twinproj input with --dry-run writes nothing", () => {
  const { dir, tree } = makeTree();
  try {
    const proj = path.join(dir, "in.twinproj");
    packTree(proj, tree);
    const bytes = readFileSync(proj);
    const out = path.join(dir, "out.twinproj");
    const before = lrStripFolders().join("|");
    const r = run(proj, out, "--dry-run");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /dry run, nothing written/);
    assert.ok(!existsSync(out));
    assert.ok(readFileSync(proj).equals(bytes));
    assert.equal(lrStripFolders().join("|"), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: the input and the out path being the same file is refused", () => {
  const { dir, tree } = makeTree();
  try {
    const proj = path.join(dir, "in.twinproj");
    packTree(proj, tree);
    const bytes = readFileSync(proj);
    assert.equal(run(proj, proj).status, 2);
    assert.equal(run(proj, proj, "--dry-run").status, 2);
    assert.equal(run(proj, path.join(dir, ".", "IN.twinproj")).status, 2);
    assert.ok(readFileSync(proj).equals(bytes));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: a missing file, a file that is not a .twinproj and a broken .twinproj are exit 2", () => {
  const { dir, tree } = makeTree();
  try {
    const out = path.join(dir, "out.twinproj");
    assert.equal(run(path.join(dir, "missing.twinproj"), out).status, 2);
    const text = path.join(dir, "notes.txt");
    writeFileSync(text, "hello");
    assert.equal(run(text, out).status, 2);
    const broken = path.join(dir, "broken.twinproj");
    writeFileSync(broken, "this is not a project");
    const before = lrStripFolders().join("|");
    assert.equal(run(broken, out).status, 2);
    assert.ok(!existsSync(out));
    assert.equal(lrStripFolders().join("|"), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** makeTree's tree with a tBLaunch.json and the file it includes, from a folder beside it. */
function makeIncludeTree(json) {
  const made = makeTree();
  mkdirSync(path.join(made.dir, "shared"));
  writeFileSync(path.join(made.dir, "shared", "Win32.twin"), "Module Win32\n    ' gone\n    Public Const W = 1 ' gone too\nEnd Module\n");
  writeFileSync(path.join(made.tree, "tBLaunch.json"), JSON.stringify(json ?? { include: [["../shared/Win32.twin", "Sources/Win32.twin"]] }));
  return made;
}

test("CLI: tBLaunch.json: the included file is stripped and packed, the JSON is left out, relative to the JSON", () => {
  const { dir, tree } = makeIncludeTree();
  try {
    const out = path.join(dir, "out.twinproj");
    const before = readFileSync(path.join(tree, "tBLaunch.json"));
    // From another folder: the input is relative to the JSON, never to the current directory.
    const r = spawnSync(process.execPath, [script, tree, out], { encoding: "utf8", env: process.env, cwd: os.tmpdir() });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /5 of 5 source files stripped/);
    const back = path.join(dir, "back");
    unpackProject(out, back);
    assert.equal(readFileSync(path.join(back, "Sources", "Win32.twin"), "utf8").replace(/\r/g, ""), "Module Win32\n    Public Const W = 1\nEnd Module\n");
    assert.ok(!existsSync(path.join(back, "tBLaunch.json")));
    // The input tree is as it was.
    assert.ok(readFileSync(path.join(tree, "tBLaunch.json")).equals(before));
    assert.ok(!existsSync(path.join(tree, "Sources", "Win32.twin")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: tBLaunch.json: a .twinproj input does not read it", () => {
  const { dir, tree } = makeIncludeTree({ include: [["../missing.twin", "Sources/Nope.twin"]] });
  try {
    // The packed project holds the JSON as an ordinary file, which a .twinproj input never asks.
    const proj = path.join(dir, "in.twinproj");
    packTree(proj, tree);
    const out = path.join(dir, "out.twinproj");
    const r = run(proj, out);
    assert.equal(r.status, 0, r.stderr);
    const back = path.join(dir, "back");
    unpackProject(out, back);
    assert.ok(!existsSync(path.join(back, "Sources", "Nope.twin")));
    // The same tree as a folder is refused.
    assert.equal(run(tree, path.join(dir, "o2.twinproj")).status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: tBLaunch.json: a refusal is exit 2 naming the file, and nothing is written or left", () => {
  const before = lrStripFolders().join("|");
  for (const [what, json, pattern] of [
    ["a missing input", { include: [["../shared/Nope.twin", "Sources/N.twin"]] }, /does not exist/],
    ["a .. destination", { include: [["../shared/Win32.twin", "Sources/../W.twin"]] }, /must not contain "\.\."/],
    ["a destination in the tree", { include: [["../shared/Win32.twin", "sources/a.twin"]] }, /already exists/],
    ["an unknown key", { include: [], excludes: [] }, /unknown key "excludes"/],
  ]) {
    const { dir, tree } = makeIncludeTree(json);
    try {
      const out = path.join(dir, "out.twinproj");
      const r = run(tree, out);
      assert.equal(r.status, 2, what);
      assert.match(r.stderr, pattern, what);
      assert.match(r.stderr, /tBLaunch\.json/, what);
      assert.ok(!existsSync(out), what);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  assert.equal(lrStripFolders().join("|"), before);
});

test("CLI: dry run, packing, and the refusals", () => {
  const { dir, tree } = makeTree();
  try {
    const out = path.join(dir, "out.twinproj");
    let r = run(tree, out, "--dry-run");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /4 of 4 source files stripped, 8 comments, \d+ lines removed, \d+ -> \d+ bytes; dry run/);
    assert.ok(!existsSync(out));
    r = run(tree, out);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(existsSync(out));
    const back = path.join(dir, "back");
    unpackProject(out, back);
    assert.ok(!readFileSync(path.join(back, "Sources", "A.twin"), "utf8").includes("note"));
    assert.equal(run(path.join(dir, "missing"), out).status, 2);
    assert.equal(run(tree).status, 2);
    assert.equal(run(tree, out, "--bogus").status, 2);
    assert.equal(run(tree, path.join(dir, "no", "such", "out.twinproj")).status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("--banner: at the start of each source file but a package's, after a BOM and a VB6 header, and only comments are taken", () => {
  const lines = ["' Copyright X", "' Licence Y"];
  assert.deepEqual(bannerLines("' Copyright X\r\n' Licence Y\r\n"), lines);
  for (const bad of ["", "Dim x", "' a\n\n' b", "' goes on _\n' b"]) assert.throws(() => bannerLines(bad));
  assert.equal(withBanner("Module M\r\n", 0, lines), "' Copyright X\r\n' Licence Y\r\n\r\nModule M\r\n");
  assert.equal(withBanner(`${BOM}x\n`, 0, lines), `${BOM}' Copyright X\n' Licence Y\n\nx\n`);
  const cls = 'VERSION 1.0 CLASS\nBEGIN\nEND\nAttribute VB_Name = "C"\nAttribute VB_Exposed = False\nOption Explicit\n';
  assert.equal(withBanner(cls, headerLength(".cls", cls), lines), cls.replace("Option", "' Copyright X\n' Licence Y\n\nOption"));

  const dir = mkdtempSync(path.join(os.tmpdir(), "lr-banner-"));
  try {
    const put = (rel, text) => {
      mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      writeFileSync(path.join(dir, rel), text);
    };
    put("Settings", "{}");
    put("Sources/A.twin", "' gone\nModule A\n");
    put("Sources/Plain.twin", "Module P\n");
    put("Sources/F.tbform", "{}");
    put("Packages/P/Sources/B.twin", "' gone\nModule B\n");
    put("Resources/R.twin", "' data\n");
    put("Sources/Impexp/C.twin", "' gone\nModule C\n");
    const r = stripTree(dir, { banner: lines, noBanner: ["sources/impexp/C.twin"] });
    const got = Object.fromEntries([...r.changed].map(([k, v]) => [k.split(path.sep).join("/"), v.toString()]));
    const head = "' Copyright X\n' Licence Y\n\n";
    assert.deepEqual(got, { "Sources/A.twin": `${head}Module A\n`, "Sources/Plain.twin": `${head}Module P\n`, "Packages/P/Sources/B.twin": "Module B\n", "Sources/Impexp/C.twin": "Module C\n" });
    assert.deepEqual([r.sources, r.files, r.banners, r.failures.length], [4, 3, 2, 0]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
