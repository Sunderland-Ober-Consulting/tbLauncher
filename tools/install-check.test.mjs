// node --test tools/install-check.test.mjs

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { inResources, readState } from "./install-check.mjs";

/** <dir>/src/launcher with Harness.twin, Settings, two notes and the usage text; not a git checkout. */
function fixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lr-ic-test-"));
  const src = path.join(dir, "src", "launcher");
  mkdirSync(path.join(src, "Sources"), { recursive: true });
  mkdirSync(path.join(src, "Resources", "HELP"), { recursive: true });
  mkdirSync(path.join(src, "Packages", "P", "Resources"), { recursive: true });
  writeFileSync(path.join(src, "Sources", "Harness.twin"), 'Module Harness\n    Public Const TBLAUNCH_VERSION As String = "12.0"\n    Public Const CONTRACT_VERSION As Long = 12\nEnd Module\n');
  writeFileSync(path.join(src, "Settings"), '{"project.versionMajor": 12, "project.versionMinor": 0}');
  writeFileSync(path.join(src, "CHANGELOG.md"), "## 12.0 (contract 12), 2026-10-19\n");
  writeFileSync(path.join(src, "NOTES.md"), "notes\n");
  writeFileSync(path.join(src, "Resources", "HELP", "usage.md"), "## tblaunch\n\nhelp\n");
  writeFileSync(path.join(src, "Packages", "P", "Resources", "a.md"), "a\n");
  return { dir, src };
}

test("inResources: the project's Resources folder and an embedded package's, any case", () => {
  assert.equal(inResources("Resources/HELP/usage.md"), true);
  assert.equal(inResources("resources/x.md"), true);
  assert.equal(inResources("Packages/P/Resources/a.md"), true);
  assert.equal(inResources("Sources/Resources/a.md"), false);
  assert.equal(inResources("Packages/P/X/Resources/a.md"), false);
  assert.equal(inResources("CHANGELOG.md"), false);
});

test("readState: an .md file in Resources is a source, a note is not", () => {
  const { dir, src } = fixture();
  try {
    const before = readState(dir);
    assert.ok("Resources/HELP/usage.md" in before.sources);
    assert.ok("Packages/P/Resources/a.md" in before.sources);
    assert.ok(!("NOTES.md" in before.sources) && !("CHANGELOG.md" in before.sources));
    writeFileSync(path.join(src, "NOTES.md"), "other notes\n");
    assert.equal(readState(dir).sourcesHash, before.sourcesHash, "a note changes no source");
    writeFileSync(path.join(src, "Resources", "HELP", "usage.md"), "## tblaunch\n\nother help\n");
    assert.notEqual(readState(dir).sourcesHash, before.sourcesHash, "the usage text alone is a source change");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
