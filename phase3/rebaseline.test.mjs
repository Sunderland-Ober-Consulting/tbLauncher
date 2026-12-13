// node --test phase3/rebaseline.test.mjs  (r33a: --rebaseline's merge, and its refusals; no IDE, nothing is built)
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { rebaselineEntry, rebaselineFile, sortKeys } from "./rebaseline-lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(path.join(tmpdir(), "lr-r33a-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const dies = { kind: "dies", exit: 1 };
const mm = (t) => ({ kind: "mismatch", findings: [t] });
const base = () => ({
  buildFails: { "T: err A": { samples: ["a#1", "a#2"] }, "T: err B": { samples: ["b#1"] } },
  samples: { "s#1": dies, "s#2": mm("x"), "s#3": mm("y") },
});
const empty = { expected: [], gone: [], new: [], matched: [] };

describe("rebaselineEntry", () => {
  it("default selection: new and gone ids only; a new one is added or replaced, a gone one removed", () => {
    const report = { ...empty, expected: ["s#3"], new: [{ id: "s#1", entry: mm("z"), was: dies }, { id: "n#1", entry: dies, was: null }], gone: [{ id: "s#2", was: mm("x") }] };
    const r = rebaselineEntry(base(), report);
    assert.deepEqual([r.added, r.replaced, r.removed], [1, 1, 1]);
    assert.deepEqual(r.entry.samples, sortKeys({ "s#1": mm("z"), "s#3": mm("y"), "n#1": dies }));
    assert.deepEqual(r.entry.buildFails, sortKeys(base().buildFails));
    assert.equal(r.untouched, 3 + 3 - 2); // listed after the merge (n#1, s#1, s#3 + 3 group ids) less the two written
  });
  it("an explicit regex narrows the selection", () => {
    const report = { ...empty, new: [{ id: "s#1", entry: mm("z"), was: dies }, { id: "n#1", entry: dies, was: null }], gone: [{ id: "s#2", was: mm("x") }] };
    const r = rebaselineEntry(base(), report, /^n#/);
    assert.deepEqual([r.added, r.replaced, r.removed], [1, 0, 0]);
    assert.deepEqual(r.entry.samples["s#1"], dies);
    assert.ok("s#2" in r.entry.samples);
  });
  it("an id this run did not judge is never touched, whatever the regex says", () => {
    const report = { ...empty, new: [{ id: "n#1", entry: dies, was: null }] };
    const r = rebaselineEntry(base(), report, /./);
    assert.deepEqual(Object.keys(r.entry.samples).sort(), ["n#1", "s#1", "s#2", "s#3"]);
    assert.deepEqual(r.entry.samples["s#2"], mm("x"));
    assert.deepEqual(r.entry.buildFails, sortKeys(base().buildFails));
  });
  it("an expected or matched id changes nothing", () => {
    const r = rebaselineEntry(base(), { ...empty, expected: ["s#1"], matched: ["m#1", "s#2"] }, /./);
    assert.deepEqual(r.entry, sortKeys(base()));
    assert.deepEqual([r.added, r.replaced, r.removed, r.untouched], [0, 0, 0, 6]);
  });
  it("buildFails: only the selected ids leave or join a group; a group none of whose ids is selected is kept", () => {
    const report = {
      ...empty,
      new: [
        { id: "a#1", entry: mm("w"), was: { kind: "buildFails", group: "T: err A" } }, // leaves A for samples
        { id: "s#1", entry: { kind: "buildFails", group: "T: err C" }, was: dies }, // leaves samples for a new group
        { id: "b#1", entry: { kind: "buildFails", group: "T: err A" }, was: { kind: "buildFails", group: "T: err B" } }, // moves B -> A
      ],
    };
    const r = rebaselineEntry(base(), report);
    assert.deepEqual(r.entry.buildFails, sortKeys({ "T: err A": { samples: ["a#2", "b#1"] }, "T: err C": { samples: ["s#1"] } }));
    assert.deepEqual(r.entry.samples, sortKeys({ "a#1": mm("w"), "s#2": mm("x"), "s#3": mm("y") }));
    assert.deepEqual([r.added, r.replaced, r.removed], [0, 3, 0]);
  });
  it("buildFails: a gone group id is removed from its group, and an emptied group is dropped", () => {
    const r = rebaselineEntry(base(), { ...empty, gone: [{ id: "b#1", was: { kind: "buildFails", group: "T: err B" } }, { id: "a#2", was: {} }] });
    assert.deepEqual(r.entry.buildFails, { "T: err A": { samples: ["a#1"] } });
    assert.equal(r.removed, 2);
  });
  it("does not change its input", () => {
    const b = base();
    rebaselineEntry(b, { ...empty, gone: [{ id: "a#1", was: {} }], new: [{ id: "s#1", entry: mm("z"), was: dies }] });
    assert.deepEqual(b, base());
  });
});

describe("rebaselineFile", () => {
  it("replaces only the one mode", () => {
    const file = { format: 1, modes: { m1: base(), m2: base() } };
    const r = rebaselineFile(file, "m1", { ...empty, gone: [{ id: "s#1", was: dies }] });
    assert.deepEqual(r.file.modes.m2, base());
    assert.equal(r.file.format, 1);
    assert.ok(!("s#1" in r.file.modes.m1.samples));
    assert.ok("s#1" in file.modes.m1.samples);
  });
  it("refuses a mode the file lacks", () => {
    assert.throws(() => rebaselineFile({ format: 1, modes: {} }, "m1", empty), /no entry for m1/);
  });
});

describe("a real run: r30a-llvm-exe-win32.json against llvm-exe-win32-1010.expect.json", () => {
  const mode = "exe+llvm+win32";
  const run = JSON.parse(readFileSync(path.join(here, "r30a-llvm-exe-win32.json"), "utf8"));
  // The baseline as r30a judged against it: 1f84335 then wrote those 25 entries into the file (with --rebaseline).
  const file = JSON.parse(spawnSync("git", ["show", "1f84335~1:phase3/llvm-exe-win32-1010.expect.json"], { cwd: here, encoding: "utf8", maxBuffer: 1 << 26 }).stdout);
  it("adds the 25 new ones, removes the 1 gone one and leaves every other sample as it was", () => {
    assert.equal(run.expect.new.length, 25);
    assert.equal(run.expect.gone.length, 1);
    const r = rebaselineFile(file, mode, run.expect);
    assert.equal(r.added + r.replaced, 25);
    assert.equal(r.added, 25);
    assert.equal(r.removed, 1);
    const before = file.modes[mode].samples;
    const after = r.file.modes[mode].samples;
    const added = new Set(run.expect.new.map((n) => n.id));
    const gone = run.expect.gone[0].id;
    assert.ok(gone in before);
    assert.ok(!(gone in after));
    assert.equal(Object.keys(after).length, Object.keys(before).length + 25 - 1);
    for (const [id, e] of Object.entries(before)) if (id !== gone) assert.deepEqual(after[id], e, id);
    for (const n of run.expect.new) assert.deepEqual(after[n.id], n.entry, n.id);
    for (const id of Object.keys(after)) assert.ok(id in before || added.has(id), id);
    assert.deepEqual(r.file.modes[mode].buildFails, file.modes[mode].buildFails);
  });
});

describe("command line refusals (exit 2, before anything is built)", () => {
  const script = path.join(here, "3-run-check.mjs");
  const src = path.join(here, "exe-win32-1010.expect.json");
  const copy = path.join(tmp, "copy.expect.json");
  cpSync(src, copy);
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8", timeout: 100000 });
  const refused = (r, re) => {
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, re);
  };
  it("without --expect", () => refused(run("--rebaseline", copy), /--rebaseline needs --expect/));
  it("with --write-expect", () => refused(run("--rebaseline", copy, "--expect", copy, "--write-expect", copy), /cannot be given together/));
  it("with --skip-expected", () => refused(run("--rebaseline", copy, "--expect", copy, "--skip-expected"), /cannot be given together/));
  it("--rebaseline-ids without --rebaseline", () => refused(run("--rebaseline-ids", "x", "--expect", copy), /--rebaseline-ids needs --rebaseline/));
  it("a bad --rebaseline-ids regex", () => refused(run("--rebaseline", copy, "--expect", copy, "--rebaseline-ids", "("), /not a regular expression/));
  it("a file with no entry for the run's mode", () => refused(run("--rebaseline", copy, "--expect", copy, "--llvm", "--arch", "win64", "--list"), /no entry for plain\+llvm\+win64|no entry for/));
  it("a file that does not exist", () => refused(run("--rebaseline", path.join(tmp, "none.json"), "--expect", copy, "--list"), /no such file/));
});
