// tools/stage-eol.mjs: the line endings of a staged project, so that what build.mjs packs is a function of the commit
// and of nothing else: the premise of a release built in CI from a tag alone.
//
// Why: an install packs a staged copy of src/launcher, which the install check requires to be committed. Under
// core.autocrlf a clean working tree still differs from its commit in line endings, file by file: a checkout writes CR
// LF, a tool that rewrites a file may write LF, and git calls both clean. So before this rule the install's
// tblaunch-<version>.twinproj depended on how each file was last written (measured on 63.0: CONTRACT.md and NOTES.md
// were LF in the tree, every other text file CR LF; topics/Building.md, "Releasing"). A CI build, which has the
// commit's blobs alone, could not make the same bytes.
//
// The rule, which tools/repack.py applies the same way to the blobs it packs (jobs/release-check.job.json checks that
// the two agree):
//   a file is text when it holds no NUL byte and is valid UTF-8 (a BOM allowed); every other file is left as it is;
//   in a text file every LF not preceded by CR becomes CR LF; nothing else changes (a lone CR stays).
// It maps a file's LF form and its CR LF form to the same bytes, which is all a clean tree can differ by.
//
//   crlfFile(path)   applies the rule to one file; true when it changed the file
//   crlfTree(dir)    applies it to every file under dir; the number of files changed
//   crlfBytes(buf)   the rule on a Buffer: the Buffer to write, or null when the file is not text or needs no change

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const utf8 = new TextDecoder("utf-8", { fatal: true });

/** The rule on the bytes of one file: the new bytes, or null when nothing is to change. */
export function crlfBytes(buf) {
  if (buf.includes(0)) return null;
  try {
    utf8.decode(buf);
  } catch {
    return null;
  }
  let lone = 0;
  for (let i = 0; i < buf.length; i++) if (buf[i] === 0x0a && (i === 0 || buf[i - 1] !== 0x0d)) lone++;
  if (!lone) return null;
  const out = Buffer.alloc(buf.length + lone);
  let o = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0x0a && (i === 0 || buf[i - 1] !== 0x0d)) out[o++] = 0x0d;
    out[o++] = buf[i];
  }
  return out;
}

/** Applies the rule to one file; true when it changed it. */
export function crlfFile(file) {
  const next = crlfBytes(readFileSync(file));
  if (!next) return false;
  writeFileSync(file, next);
  return true;
}

/** Applies the rule to every file under dir; the number of files changed. */
export function crlfTree(dir) {
  let changed = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) changed += crlfTree(p);
    else if (e.isFile() && crlfFile(p)) changed++;
  }
  return changed;
}
