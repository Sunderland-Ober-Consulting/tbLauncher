// node --test tools/ia-library.test.mjs

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { checkIaLibrary, LIBRARY_DEST, stringConst } from "./ia-library.mjs";

/** A target folder that wants `wanted`, and a library file at `have` (none when null): the includes and the folder. */
function fixture(wanted, have) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lr-ia-test-"));
  const target = path.join(dir, "launcher");
  mkdirSync(path.join(target, "Sources", "Automation"), { recursive: true });
  if (wanted !== null) {
    writeFileSync(path.join(target, "Sources", "Automation", "AutomationLib.twin"), `Module AutomationLib\n    Public Const IA_LIBRARY_WANTED As String = "${wanted}"\nEnd Module\n`);
  }
  const lib = path.join(dir, "lib", "IaLibrary.twin");
  mkdirSync(path.dirname(lib), { recursive: true });
  if (have !== null) writeFileSync(lib, `Module IaLibrary\n    Public Const IaLibraryMajor As Long = 0\n    Public Const IaLibraryVersion As String = "${have}"\nEnd Module\n`);
  return { dir, target, includes: [{ input: lib, dest: LIBRARY_DEST }] };
}

test("stringConst: a string constant, not a Long of a similar name", () => {
  assert.equal(stringConst('    Public Const IaLibraryVersion As String = "0.5.0"\n', "IaLibraryVersion"), "0.5.0");
  assert.equal(stringConst("    Public Const IaLibraryMajor As Long = 0\n", "IaLibraryMajor"), null);
  assert.equal(stringConst('    Public Const IaLibraryVersionX As String = "1"\n', "IaLibraryVersion"), null);
});

test("checkIaLibrary: the same version passes", () => {
  const f = fixture("0.5.0", "0.5.0");
  try {
    assert.deepEqual(checkIaLibrary(f.includes, f.target), { version: "0.5.0", wanted: "0.5.0" });
  } finally {
    rmSync(f.dir, { recursive: true, force: true });
  }
});

test("checkIaLibrary: another version is refused, naming both", () => {
  const f = fixture("0.5.0", "0.6.0");
  try {
    assert.throws(() => checkIaLibrary(f.includes, f.target), /is 0\.6\.0, and tblaunch is written against 0\.5\.0/);
  } finally {
    rmSync(f.dir, { recursive: true, force: true });
  }
});

test("checkIaLibrary: a missing library says how to fetch the submodule", () => {
  const f = fixture("0.5.0", null);
  try {
    assert.throws(() => checkIaLibrary(f.includes, f.target), /git submodule update --init modules\/tbIDEAutomation/);
  } finally {
    rmSync(f.dir, { recursive: true, force: true });
  }
});

test("checkIaLibrary: a target with no wanted version is refused", () => {
  const f = fixture(null, "0.5.0");
  try {
    assert.throws(() => checkIaLibrary(f.includes, f.target), /names no library version it wants/);
  } finally {
    rmSync(f.dir, { recursive: true, force: true });
  }
});

test("checkIaLibrary: a target that includes no library is not checked", () => {
  assert.equal(checkIaLibrary([{ input: "x", dest: "Sources/Win32.twin" }], "nowhere"), null);
});
