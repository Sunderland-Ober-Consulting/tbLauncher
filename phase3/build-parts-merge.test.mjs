// node --test phase3/build-parts-merge.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "build-parts-merge.mjs");
const CORPUS = ["samples/a|win32", "samples/b|win32", "bugs/c|win32", "bugs/dll|win32"];

/** The result file of one part: every key the same, but those in `differ`. */
function part(name, keys, { differ = [], ...more } = {}) {
  return {
    part: name, corpusKeys: CORPUS, mode: "build", ide: "ide", tblaunchSha: "sha", when: "now", totalMs: 1000,
    nSame: keys.length - differ.length, nExplained: 0, nDiff: differ.length, nSkipped: 0, nNotRun: 0, nStray: 0,
    stopped: null, registry: { checks: [] },
    report: keys.map((key) => (differ.includes(key) ? { key, status: "DIFFER", problems: ["exit 1 vs 0"] } : { key, status: "same", problems: [] })),
    ...more,
  };
}
const whole = () => [part("guarded", [CORPUS[3]]), part("1/2", [CORPUS[0], CORPUS[2]]), part("2/2", [CORPUS[1]])];

/** Runs the merge over `parts`; a null one stands for a part that left no file. */
function merge(parts) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lr-parts-test-"));
  try {
    const files = parts.map((p, i) => {
      const f = path.join(dir, `part-${i}.json`);
      if (p) writeFileSync(f, JSON.stringify(p));
      return f;
    });
    const out = path.join(dir, "out.json");
    const r = spawnSync(process.execPath, [script, "--out", out, ...files], { encoding: "utf8" });
    return { code: r.status, text: r.stdout + r.stderr, out: JSON.parse(readFileSync(out, "utf8")) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("whole parts are one run", () => {
  const r = merge(whole());
  assert.equal(r.code, 0, r.text);
  assert.deepEqual(r.out.report.map((x) => x.key).sort(), [...CORPUS].sort());
  assert.equal(r.out.nSame, 4);
  assert.deepEqual(r.out.faults, []);
});

test("a pair that differs is counted and listed, and is no fault of the parts", () => {
  const parts = whole();
  parts[2] = part("2/2", [CORPUS[1]], { differ: [CORPUS[1]] });
  const r = merge(parts);
  assert.equal(r.code, 0, r.text);
  assert.equal(r.out.nDiff, 1);
  assert.match(r.text, /DIFFER +samples\/b\|win32/);
});

test("a part with no file", () => {
  const r = merge([whole()[0], whole()[1], null]);
  assert.equal(r.code, 1);
  assert.match(r.text, /FAULT part 2\/2 is missing/);
  assert.match(r.text, /FAULT no part has samples\/b\|win32/);
});

test("the guarded part missing", () => {
  const r = merge(whole().slice(1));
  assert.equal(r.code, 1);
  assert.match(r.text, /FAULT part guarded is missing/);
});

test("a pair in two parts", () => {
  const parts = whole();
  parts[2] = part("2/2", [CORPUS[0], CORPUS[1]]);
  const r = merge(parts);
  assert.equal(r.code, 1);
  assert.match(r.text, /FAULT samples\/a\|win32 is in parts 1\/2 and 2\/2/);
});

test("a part that saw another corpus", () => {
  const parts = whole();
  parts[1].corpusKeys = [...CORPUS, "bugs/new|win32"];
  const r = merge(parts);
  assert.equal(r.code, 1);
  assert.match(r.text, /FAULT part 1\/2 saw another corpus/);
  assert.match(r.text, /FAULT no part has bugs\/new\|win32/);
});

test("a part the registry guard stopped", () => {
  const parts = whole();
  parts[0].stopped = "after tblaunch build of bugs/dll|win32";
  const r = merge(parts);
  assert.equal(r.code, 1);
  assert.match(r.text, /FAULT part guarded was stopped after tblaunch build/);
});
