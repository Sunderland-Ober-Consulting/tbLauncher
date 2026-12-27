// node --test tools/stage-eol.test.mjs

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { crlfBytes, crlfTree } from "./stage-eol.mjs";

const b = (s) => Buffer.from(s, "utf8");

test("LF becomes CR LF; CR LF and a lone CR stay", () => {
  assert.equal(crlfBytes(b("a\nb\r\nc\rd\n")).toString("utf8"), "a\r\nb\r\nc\rd\r\n");
  assert.equal(crlfBytes(b("\n")).toString("utf8"), "\r\n");
});

test("the LF form and the CR LF form of a file give the same bytes", () => {
  const lf = b("\u{FEFF}line one\nline two é\n");
  const crlf = b("\u{FEFF}line one\r\nline two é\r\n");
  assert.deepEqual(crlfBytes(lf), crlf);
  assert.equal(crlfBytes(crlf), null);
});

test("a file with a NUL byte, or that is not UTF-8, is left as it is", () => {
  assert.equal(crlfBytes(Buffer.from([0x41, 0x0a, 0x00, 0x0a])), null);
  assert.equal(crlfBytes(Buffer.from([0x89, 0x50, 0x0a, 0xff, 0x0a])), null);
});

test("a text file with no LF needs nothing", () => {
  assert.equal(crlfBytes(b("one line")), null);
  assert.equal(crlfBytes(b("")), null);
});

test("crlfTree applies the rule under a folder and counts the files it changed", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lr-eol-test-"));
  try {
    mkdirSync(path.join(dir, "Sources"));
    writeFileSync(path.join(dir, "Settings"), "{\n\t\"a\": 1\n}");
    writeFileSync(path.join(dir, "Sources", "A.twin"), "Module A\r\nEnd Module\r\n");
    writeFileSync(path.join(dir, "icon.bin"), Buffer.from([0x00, 0x0a, 0x0a]));
    assert.equal(crlfTree(dir), 1);
    assert.equal(readFileSync(path.join(dir, "Settings"), "utf8"), "{\r\n\t\"a\": 1\r\n}");
    assert.equal(readFileSync(path.join(dir, "Sources", "A.twin"), "utf8"), "Module A\r\nEnd Module\r\n");
    assert.deepEqual(readFileSync(path.join(dir, "icon.bin")), Buffer.from([0x00, 0x0a, 0x0a]));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
