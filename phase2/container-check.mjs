// Checks Container (and the stub-choice scanner, Proc.SettingsFlag) against impexp, over:
//   * the install's 32 projects (read from a copy of <install>\projects),
//   * LR/projects/diag-load and diag-load-laa,
//   * the install's packages (<copy>\packages\*\package.twinproj),
//   * containers built here: the cases impexp's own test and the format allow (case of the name, a
//     byte order mark, a repeated Settings, non-ASCII text, a Settings that is a folder, damaged and
//     truncated files), and settings texts that try the key scanner.
//
// For each real file: `tblaunch read-settings` returns the Settings text, which must equal what impexp's
// export writes -- as JSON (deep equal), and also as text with the byte order mark removed -- and
// its dep and laa flags must equal what JSON.parse says (true only for the literal true).
//
//   node phase2/container-check.mjs [--ide <twinBASIC.exe>]
//
// tblaunch runs only through launchOnDesktop (lib.mjs); the install is a private copy.
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { docsImport } from "../tools/docs-root.mjs";
import { LR, installExe, makeCopy, processesUnder, runTblaunch } from "./lib.mjs";

const { exportProject } = await docsImport("scripts/impexp.mjs");
const { removeIdeCopy } = await docsImport("scripts/lib/tb-ide-copy.mjs");

const { values } = parseArgs({ options: { ide: { type: "string" } } });
const ide = installExe(values.ide);
const copyExe = makeCopy(ide, "lr-p2-container");
const copyRoot = path.dirname(copyExe);
const work = mkdtempSync(path.join(os.tmpdir(), "lr-p2-container-"));
let failures = 0;
const fail = (msg) => {
  failures++;
  console.log(`FAIL ${msg}`);
};

// ---- the real files ------------------------------------------------------------------------------
const files = []; // { label, file }
const projects = path.join(path.dirname(ide), "projects");
const projCopy = path.join(work, "projects");
mkdirSync(projCopy);
for (const d of readdirSync(projects).sort()) {
  const inner = readdirSync(path.join(projects, d)).filter((f) => /\.twinproj$/i.test(f));
  if (inner.length !== 1) {
    fail(`${d}: ${inner.length} project files`);
    continue;
  }
  const dest = path.join(projCopy, `${d.replace(/[^A-Za-z0-9]+/g, "_")}.twinproj`);
  copyFileSync(path.join(projects, d, inner[0]), dest); // a copy: nothing is read from the install itself
  files.push({ label: `projects/${d}`, file: dest });
}
const nInstall = files.length;
for (const n of ["diag-load", "diag-load-laa"]) files.push({ label: `LR/projects/${n}`, file: path.join(LR, "projects", n, `${n}.twinproj`) });
for (const d of readdirSync(path.join(copyRoot, "packages")).sort()) {
  files.push({ label: `packages/${d}`, file: path.join(copyRoot, "packages", d, "package.twinproj") });
}
console.log(`${nInstall} install projects, 2 diag-load, ${files.length - nInstall - 2} packages`);

// The oracle: impexp's export, then Settings as text and as JSON.
const stripBom = (t) => (t.charCodeAt(0) === 0xfeff ? t.slice(1) : t);
function oracle(file, tag) {
  const dir = path.join(work, "export", tag);
  exportProject(file, dir, { overwrite: true });
  const text = stripBom(readFileSync(path.join(dir, "Settings"), "utf8"));
  return { text, json: JSON.parse(text) };
}

function parseLines(stdout) {
  const byFile = new Map();
  for (const line of stdout.split(/\r?\n/).filter(Boolean)) {
    const o = JSON.parse(line);
    byFile.set(o.file, o);
  }
  return byFile;
}

try {
  const t0 = Date.now();
  const r = await runTblaunch(["read-settings", ...files.map((f) => f.file)], { tag: "real" });
  console.log(`tblaunch read-settings over ${files.length} files: exit ${r.code}, ${r.stdout.length} chars, ${Date.now() - t0} ms (this includes a PowerShell launch)`);
  if (r.code !== 0) fail(`tblaunch read-settings exited ${r.code}: ${r.stderr.trim()}`);
  const got = parseLines(r.stdout);
  let ok = 0;
  files.forEach((f, i) => {
    const line = got.get(f.file);
    if (!line) return fail(`${f.label}: no line`);
    if (line.error) return fail(`${f.label}: ${line.error}`);
    const o = oracle(f.file, String(i));
    try {
      assert.deepEqual(JSON.parse(line.settings), o.json);
      assert.equal(line.settings, o.text, "text");
      assert.equal(line.dep, o.json["project.depAware"] === true, "dep");
      assert.equal(line.laa, o.json["project.largeAddressAware"] === true, "laa");
      ok++;
    } catch (e) {
      fail(`${f.label}: ${e.message.split("\n")[0]}`);
    }
  });
  console.log(`real files equal to impexp as JSON, as text, and in dep/laa: ${ok} of ${files.length}`);

  // ---- containers built here ---------------------------------------------------------------------
  const u32 = (n) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(n);
    return b;
  };
  const str = (s) => {
    const e = Buffer.from(s, "utf8");
    return Buffer.concat([u32(e.length), e]);
  };
  const head = (kind, name) => {
    const k = Buffer.alloc(2);
    k.writeInt16LE(kind);
    return Buffer.concat([k, str(name), Buffer.alloc(8), u32(0), Buffer.from([0])]);
  };
  const file = (name, content, revs = 0) =>
    Buffer.concat([head(1, name), u32(content.length), content, u32(revs), ...Array.from({ length: revs }, () => u32(7))]);
  const dir = (name, kids) => Buffer.concat([head(2, name), u32(kids.length), ...kids]);
  const container = (kids, { version = 1, magic = [0x1c, 0xa5, 0x0b, 0xea] } = {}) =>
    Buffer.concat([Buffer.from(magic), head(version, "Root"), u32(kids.length), ...kids]);
  const text = (s) => Buffer.from(s, "utf8");
  const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
  const SETTINGS = '{\r\n\t"project.name": "Probe",\r\n\t"project.depAware": true\r\n}\r\n';

  const cases = []; // { name, bytes, expect: { text, dep, laa } | { error: regexp } }
  const good = (name, kids, expectText, o = {}) => cases.push({ name, bytes: container(kids, o), expect: { text: expectText } });
  const bad = (name, bytes, re) => cases.push({ name, bytes, expect: { error: re } });

  good("plain", [file("Settings", text(SETTINGS))], SETTINGS);
  good("lower case name", [file("settings", text(SETTINGS))], SETTINGS);
  good("upper case name", [file("SETTINGS", text(SETTINGS))], SETTINGS);
  good("after folders and files with revisions", [dir("Packages", [dir("P", [file("Settings", text("{\"x\": 1}"))]), file("a", text("zz"), 3)]), file("README.md", text("# r"), 2), dir("Resources", []), file("Settings", text(SETTINGS)), dir("Sources", [])], SETTINGS);
  good("byte order mark removed", [file("Settings", Buffer.concat([BOM, text(SETTINGS)]))], SETTINGS);
  good("first of two", [file("Settings", text('{"project.depAware": true}')), file("settings", text("{}"))], '{"project.depAware": true}');
  good("a folder named Settings is skipped", [dir("Settings", [file("Settings", text("{\"inner\": 1}"))]), file("Settings", text("{\"outer\": 2}"))], '{"outer": 2}');
  good("non-ASCII text", [file("Settings", text('{"n": "ü€😀 é"}'))], '{"n": "ü€😀 é"}');
  good("empty Settings", [file("Settings", Buffer.alloc(0))], "");
  good("a name that only starts like Settings", [file("Settings.bak", text("no")), file("SettingsX", text("no")), file("Setting", text("no")), file("Settings", text("{}"))], "{}");
  const real = readFileSync(files[0].file);
  bad("empty file", Buffer.alloc(0), /empty/);
  bad("bad magic", Buffer.from("this is not a project file at all"), /Bad magic/);
  bad("format version 2", container([file("Settings", text("{}"))], { version: 2 }), /Unsupported file format version: 2/);
  bad("no Settings", container([file("Other", text("{}")), dir("Sources", [])]), /holds no Settings/);
  bad("no children", container([]), /holds no Settings/);
  bad("only the magic", Buffer.from([0x1c, 0xa5, 0x0b, 0xea]), /ends too soon/);
  bad("shorter than the magic", Buffer.from([0x1c, 0xa5]), /ends too soon/);
  for (const cut of [5, 9, 20, Math.floor(real.length / 2), real.length - 7]) {
    // Settings can come before the cut: a project cut after it still has one, and is not refused
    // here (impexp reads the whole file, we stop at Settings). Only cuts before it are expected to fail.
    cases.push({ name: `real project cut at ${cut}`, bytes: real.subarray(0, cut), expect: { cut: true } });
  }

  const caseDir = path.join(work, "cases");
  mkdirSync(caseDir);
  cases.forEach((c, i) => {
    c.file = path.join(caseDir, `case-${String(i).padStart(2, "0")}.twinproj`);
    writeFileSync(c.file, c.bytes);
  });
  const missing = path.join(caseDir, "does-not-exist.twinproj");
  const rc = await runTblaunch(["read-settings", ...cases.map((c) => c.file), missing], { tag: "cases" });
  console.log(`built cases: exit ${rc.code}`);
  const gotc = parseLines(rc.stdout);
  let okc = 0;
  for (const c of cases) {
    const line = gotc.get(c.file);
    if (!line) {
      fail(`case "${c.name}": no line`);
      continue;
    }
    if ("text" in c.expect) {
      if (line.error) fail(`case "${c.name}": refused: ${line.error}`);
      else if (line.settings !== c.expect.text) fail(`case "${c.name}": text ${JSON.stringify(line.settings)} != ${JSON.stringify(c.expect.text)}`);
      else okc++;
    } else if ("cut" in c.expect) {
      // either way is acceptable; a refusal must say the file is damaged, and nothing may crash or hang
      if (line.error && !/damaged|ends too soon|empty/.test(line.error)) fail(`case "${c.name}": odd refusal ${line.error}`);
      else okc++;
    } else if (!line.error) fail(`case "${c.name}": accepted, expected a refusal`);
    else if (!c.expect.error.test(line.error)) fail(`case "${c.name}": refused for another reason: ${line.error}`);
    else okc++;
  }
  const lm = gotc.get(missing);
  if (!lm?.error || !/cannot open/.test(lm.error)) fail(`missing file: ${JSON.stringify(lm)}`);
  else okc++;
  if (rc.code !== 2) fail(`the batch with refusals should exit 2, exited ${rc.code}`);
  console.log(`built containers: ${okc} of ${cases.length + 1} as expected`);

  // ---- the key scanner ---------------------------------------------------------------------------
  const scan = [
    '{"project.depAware": true, "project.largeAddressAware": true}',
    '{"project.depAware": false, "project.largeAddressAware": true}',
    '{\r\n\t"project.depAware"\t:\r\n\ttrue\r\n,\r\n"project.largeAddressAware"   :   false\r\n}',
    '{"a": {"project.depAware": true}, "b": ["project.depAware", true], "c": "x\\"project.depAware\\": true"}',
    '{"project.depAware": true, "project.depAware": false}',
    '{"project.depAware": false, "project.depAware": true}',
    '{"project.depAware": "true", "project.largeAddressAware": 1}',
    '{"x": "a\\\\", "project.largeAddressAware": true}',
    '{"x": "a\\\\\\"b", "project.depAware": true}',
    '{"project.depAware":true,"project.largeAddressAware":true}',
    '{"project.references": [{"project.depAware": true}], "project.depAware": true}',
    '{"project.depAware": null, "project.largeAddressAware": [true]}',
    '{"project.depAware": true',
    '{}',
    '',
    '[{"project.depAware": true}]',
    '{"project.depAwareX": true, "xproject.depAware": true, "project.depAwar": true}',
    '{"project.depAware": truee}',
  ];
  const valid = (s) => {
    try {
      JSON.parse(s);
      return true;
    } catch {
      return false;
    }
  };
  const scanCases = scan.map((s, i) => ({ s, file: path.join(caseDir, `scan-${i}.twinproj`) }));
  for (const c of scanCases) writeFileSync(c.file, container([file("Settings", text(c.s))]));
  const rs = await runTblaunch(["read-settings", ...scanCases.map((c) => c.file)], { tag: "scan" });
  const gots = parseLines(rs.stdout);
  let oks = 0;
  for (const c of scanCases) {
    const line = gots.get(c.file);
    if (!line || line.error) {
      fail(`scan ${JSON.stringify(c.s)}: ${line?.error ?? "no line"}`);
      continue;
    }
    if (!valid(c.s)) {
      // not JSON: only the flags a reader would still find are checked, by hand
      const expectDep = c.s === '{"project.depAware": true' ? true : false;
      if (line.dep !== expectDep) fail(`scan (invalid JSON) ${JSON.stringify(c.s)}: dep ${line.dep}, expected ${expectDep}`);
      else oks++;
      continue;
    }
    const o = JSON.parse(c.s);
    const dep = o["project.depAware"] === true;
    const laa = o["project.largeAddressAware"] === true;
    // JSON.parse sees an array at the top as an array: no key at all
    if (line.dep !== dep || line.laa !== laa) fail(`scan ${JSON.stringify(c.s)}: dep/laa ${line.dep}/${line.laa}, JSON.parse says ${dep}/${laa}`);
    else oks++;
  }
  console.log(`key scanner agrees with JSON.parse: ${oks} of ${scanCases.length}`);
} finally {
  const left = await processesUnder(copyRoot);
  console.log(left.length ? `LEFT RUNNING under the copy: ${JSON.stringify(left)}` : "nothing left running under the copy");
  if (!left.length) removeIdeCopy(copyExe);
  rmSync(work, { recursive: true, force: true });
}
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
