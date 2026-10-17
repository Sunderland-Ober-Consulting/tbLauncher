// node --test tools/tblaunch-json.test.mjs

import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { applyIncludes, FILE_NAME, readIncludes } from "./tblaunch-json.mjs";

/** <dir>/shared/Win32.twin and <dir>/proj/{Settings, Sources/A.twin}, with proj/tBLaunch.json holding `json`. */
function fixture(json) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lr-tlj-test-"));
  const proj = path.join(dir, "proj");
  mkdirSync(path.join(proj, "Sources"), { recursive: true });
  mkdirSync(path.join(dir, "shared"));
  writeFileSync(path.join(dir, "shared", "Win32.twin"), "Module Win32\nEnd Module\n");
  writeFileSync(path.join(dir, "shared", "Other.twin"), "Module Other\nEnd Module\n");
  writeFileSync(path.join(proj, "Settings"), "{}");
  writeFileSync(path.join(proj, "Sources", "A.twin"), "Module A\nEnd Module\n");
  if (json !== undefined) writeFileSync(path.join(proj, FILE_NAME), typeof json === "string" ? json : JSON.stringify(json));
  return { dir, proj };
}

function refused(json, pattern) {
  const { dir, proj } = fixture(json);
  try {
    assert.throws(() => readIncludes(proj), pattern);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("no file, no includes", () => {
  const { dir, proj } = fixture();
  try {
    assert.deepEqual(readIncludes(proj), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a missing include is an empty list; a BOM is allowed", () => {
  const { dir, proj } = fixture("\u{FEFF}{}");
  try {
    assert.deepEqual(readIncludes(proj), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a valid include: the input is resolved against the JSON's folder, the destination is normalised", () => {
  const { dir, proj } = fixture({ include: [["../shared/Win32.twin", "Sources\\Deep/Win32.twin"]] });
  try {
    const r = readIncludes(proj);
    assert.deepEqual(r, [{ input: path.join(dir, "shared", "Win32.twin"), dest: "Sources/Deep/Win32.twin" }]);
    assert.ok(path.isAbsolute(r[0].input));
    // An absolute input is taken as it is.
    writeFileSync(path.join(proj, FILE_NAME), JSON.stringify({ include: [[path.join(dir, "shared", "Other.twin"), "O.twin"]] }));
    assert.equal(readIncludes(proj)[0].input, path.join(dir, "shared", "Other.twin"));  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("applyIncludes: copies the files, makes the folders, leaves the JSON out", () => {
  const { dir, proj } = fixture({ include: [["../shared/Win32.twin", "Sources/Win32.twin"], ["../shared/Other.twin", "New/Deep/Other.twin"]] });
  try {
    applyIncludes(proj, readIncludes(proj));
    assert.equal(readFileSync(path.join(proj, "Sources", "Win32.twin"), "utf8"), "Module Win32\nEnd Module\n");
    assert.equal(readFileSync(path.join(proj, "New", "Deep", "Other.twin"), "utf8"), "Module Other\nEnd Module\n");
    assert.ok(!existsSync(path.join(proj, FILE_NAME)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("applyIncludes: a destination that exists, in any case, or lies inside a file, is refused", () => {
  const { dir, proj } = fixture({ include: [["../shared/Win32.twin", "sources/a.TWIN"]] });
  try {
    // readIncludes finds it already, so that a caller refuses before it stages anything.
    assert.throws(() => readIncludes(proj), /already exists/);
    assert.throws(() => applyIncludes(proj, [{ input: path.join(dir, "shared", "Win32.twin"), dest: "sources/a.TWIN" }]), /already exists/);
    writeFileSync(path.join(proj, FILE_NAME), JSON.stringify({ include: [["../shared/Win32.twin", "Sources/A.twin/x.twin"]] }));
    assert.throws(() => readIncludes(proj), /is a file/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("refused: invalid JSON, a non-object, an unknown key, a bad include", () => {
  refused("{ not json", /is not valid JSON/);
  refused("[]", /must hold a JSON object/);
  refused("null", /must hold a JSON object/);
  refused({ include: [], extra: 1 }, /unknown key "extra"/);
  refused({ include: "x" }, /must be an array/);
  refused({ include: [["../shared/Win32.twin"]] }, /entry 1 .*pair of two non-empty strings/);
  refused({ include: [["../shared/Win32.twin", ""]] }, /non-empty strings/);
  refused({ include: [["../shared/Win32.twin", 3]] }, /non-empty strings/);
  refused({ include: [["../shared/Win32.twin", "a", "b"]] }, /non-empty strings/);
  refused({ include: [{ from: "x" }] }, /non-empty strings/);
});

test("refused: the input is missing, or a folder, or not relative to the JSON", () => {
  refused({ include: [["../shared/Missing.twin", "M.twin"]] }, /does not exist/);
  refused({ include: [["../shared", "S"]] }, /not a file/);
  // proj/shared does not exist: the path is not looked for relative to the current directory.
  refused({ include: [["shared/Win32.twin", "W.twin"]] }, /does not exist/);
});

test("refused: a bad path within the project", () => {
  for (const to of ["/Win32.twin", "\\Win32.twin", "Sources//W.twin", "Sources/", "./W.twin", "Sources/../W.twin", "..", "C:W.twin", "C:/W.twin", "a/b:c", "a/b*c", "a/b?c"]) {
    refused({ include: [["../shared/Win32.twin", to]] }, /entry 1 /);
  }
});

test("refused: a destination named twice, or one inside another", () => {
  refused({ include: [["../shared/Win32.twin", "Sources/W.twin"], ["../shared/Other.twin", "SOURCES/w.twin"]] }, /entry 2 .*also entry 1's/);
  refused({ include: [["../shared/Win32.twin", "Sources/W.twin"], ["../shared/Other.twin", "Sources/W.twin/x"]] }, /one inside the other/);
});
