// Strips every comment from the source files of a twinBASIC project and packs the result into a .twinproj.
//
//   node tools/pack-stripped.mjs <exported tree | in.twinproj> <out.twinproj> [--keep-lines | --banner <file> [--no-banner <path>]...] [--drop-md [--keep-md <pattern>]...] [--dry-run]
//
// The input is either an exported tree (the folder holding Settings and Sources, what impexp exports) or a
// .twinproj file; the output is always a .twinproj. Nothing in the input is changed. A tree is copied, and a
// .twinproj is unpacked with the docs repo's unpackProject (impexp's export), into a folder under the temp
// folder (prefix lr-strip-, removed at the end, on failure too); the stripped files are written there and the
// folder is packed with the docs repo's packTree (impexp's import, which replaces the out file). The input and
// the out path must not be the same file (exit 2). --dry-run unpacks a .twinproj (to read it) and writes no
// output.
//
// A tree that holds a tBLaunch.json in its root (tools/tblaunch-json.mjs: files from elsewhere that are part of the
// project, such as src/shared/Sources/Win32.twin) is copied, the files are put into the copy at the paths the file
// names, tBLaunch.json is left out of it, and the copy is what is stripped and packed. A bad file is exit 2 with a
// message naming it and the entry. A .twinproj input has had its files included already and is not asked.
//
// Files stripped: .twin .bas .cls .frm .ctl .dsr .dob, embedded packages' sources under Packages/ too. Every
// other file is copied byte for byte. A VB6 file (.frm .ctl .dsr .dob, and a .cls or .bas that has a VERSION or
// Begin header) is stripped only after its first `Attribute VB_` line: the designer block before it is never
// touched, and a designer file without such a line is not stripped at all. A file that is not valid UTF-8 is read
// and written as Latin-1, byte for byte. --keep-lines leaves each removed line as an empty one, so that every line
// number is unchanged. --drop-md leaves every .md file (any folder, any case of the extension) out of the packed
// project: the notes beside a project's sources (src/launcher's CONTRACT.md and NOTES.md) are for this repository,
// not for whoever gets the stripped project (the user, 2026-10-18). A licence file (LICENCE.md or LICENSE.md, any
// folder, any case) is always kept, so that an embedded package's licence notice (the MIT notice of the vendored
// WebView2 package) goes with it (the user, 2026-10-18). So is the project's own CHANGELOG.md (at the root only, any
// case: the file impexp's and tblaunch's `changelog <project>` print), so that a stripped pack and a release say what
// each version changed (the user, 2026-10-18); an embedded package's CHANGELOG.md is not. --keep-md <pattern> keeps other .md files as well; it can be
// given more than once and needs --drop-md. A pattern without a / is matched against the file's name in any folder,
// one with a / against its path from the root (/ between folders); * is any run of characters within a name, and
// the match ignores case: --keep-md README.md, --keep-md Packages/*/CHANGELOG.md. --dry-run strips and checks and
// writes nothing.
//
// A project's Resources folder, and an embedded package's (Packages/<name>/Resources), any case, is left untouched
// (the user, 2026-10-19): its files are the program's data, read at run time (tblaunch's usage text is
// Resources/HELP/usage.md), so none is stripped and --drop-md drops none.
//
// --banner <file> puts the file's lines, each a ' comment, and an empty line at the start of every source file once it is
// stripped (the owner, 2026-12-19: the copyright notice of a release, tools/release-banner.txt): after a byte-order mark,
// and after a VB6 file's header and Attribute lines, which must come first. An embedded package's files (under
// Packages/) get none: they are others', under a notice of their own; nor does a file that --no-banner names (its path
// from the root, any case; may be given more than once). It moves every line, so not with --keep-lines.
//
// What a comment is, and how it is removed, is stripComments in the docs repo's scripts/lib/twin-api.mjs (the
// one twinBASIC scanner): `'`, `Rem` as a statement (after a `:` too), `/* ... */` across lines, and a `'` or
// `Rem` comment ending in ` _` going on to the next line, which BETA 1007 does (probed with a compile).
// THIS NEEDS THE DOCS REPO'S staging TO INCLUDE stripComments. The docs repo is found at ../../.. of this file
// (this repo is a worktree under the docs repo's .claude/); PACK_STRIPPED_DOCS names another checkout, for
// testing a change of the scanner before it is merged.
//
// The check: for each stripped file, the logical lines logicalLinesRaw reads of the original and of the stripped
// text (comment-free, white space collapsed outside strings, empty lines dropped) must be the same, or nothing is
// written. The two sides share the lexer, so this is a sanity check on the removal and on the line and blank
// handling, not an independent judge of what a comment is; the compiler is that (compile the original and the
// stripped project and compare the diagnostics). logicalLinesRaw knows neither of two things the compiler does,
// so the comparison accounts for exactly them: a line a comment went on to (stripComments reports them as kind
// `continued`) is blanked in the original, the `Rem` after a `:` in an original logical line is cut off
// there, keeping the colon, `Then Rem c` reads as `Then :` and `Else Rem c` as `Else`, and the two logical lines
// that a block comment spanning lines joined (stripComments marks it `joined`) are joined in the original too.
// A block comment's line break is white space to the compiler, so `z = F(1) /* a` and `b */ + 3` are one
// statement; a `Rem` after `Then` is a statement, and `If x Then` alone would be a block If, so it becomes a `:`.
//
// Exit codes: 0 packed (or checked, with --dry-run), 1 a check failed or the pack failed (nothing written),
// 2 a command-line mistake, an unreadable tree or project, or the input and the out path being the same file.

import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { DOCS } from "./docs-root.mjs";
import { applyIncludes, readIncludes } from "./tblaunch-json.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const docsRoot = path.resolve(process.env.PACK_STRIPPED_DOCS ?? DOCS);
const docsLib = (name) => import(pathToFileURL(path.join(docsRoot, "scripts", "lib", name)).href);
const { stripComments, logicalLinesRaw } = await docsLib("twin-api.mjs").catch((e) => fail2(`the docs repo's scripts/lib/twin-api.mjs does not load from ${docsRoot}: ${e.message}`));
if (typeof stripComments !== "function") fail2(`${docsRoot} has no stripComments in scripts/lib/twin-api.mjs: it needs the docs repo's staging with that change`);
const { packTree, unpackProject } = await docsLib("tb-project.mjs").catch((e) => fail2(`the docs repo's scripts/lib/tb-project.mjs does not load from ${docsRoot}: ${e.message}`));

function fail2(message) {
  console.error(`pack-stripped: ${message}`);
  process.exit(2);
}

const SOURCE = new Set([".twin", ".bas", ".cls", ".frm", ".ctl", ".dsr", ".dob"]);

/** Where the code of a source file starts: after the `Attribute VB_` line that ends a VB6 header, else at 0. */
export function headerLength(ext, text) {
  if (ext === ".twin") return 0;
  const m = /^[ \t]*Attribute[ \t]+VB_/im.exec(text);
  const head = m ? text.slice(0, m.index) : text;
  if (!/^[ \t]*(VERSION[ \t]+\d|Begin[ \t])/im.test(head)) return 0;
  return m ? m.index : text.length;
}

function decode(buf) {
  try {
    return { text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(buf), enc: "utf8" };
  } catch {
    return { text: buf.toString("latin1"), enc: "latin1" };
  }
}

// `text` with each run of white space outside a string literal made one space (the lexer's blanked `text` says
// which characters are inside one), cut from `raw`.
function collapse(text, raw) {
  let out = "";
  let inStr = false;
  let gap = false;
  for (let k = 0; k < text.length; k++) {
    if (text[k] === '"') inStr = !inStr;
    else if (!inStr && " \t\v\f".includes(text[k])) {
      gap = true;
      continue;
    }
    if (gap && out) out += " ";
    gap = false;
    out += raw[k];
  }
  return out;
}

function normalised(src, cutRem) {
  const out = [];
  for (const { text, raw, line } of logicalLinesRaw(src)) {
    let t = text;
    let r = raw;
    if (cutRem) {
      // `x: Rem c` loses the comment and keeps the colon; `Then Rem c` becomes `Then :` and `Else Rem c` loses it.
      const m = /:[ \t]*Rem(?![^\s])/i.exec(t);
      const w = /(?<![A-Za-z0-9_.])(then|else)[ \t]+Rem(?![^\s])/i.exec(t);
      if (m && (!w || m.index < w.index)) {
        t = t.slice(0, m.index + 1);
        r = r.slice(0, m.index + 1);
      } else if (w) {
        const end = w.index + w[1].length;
        const colon = w[1].toLowerCase() === "then" ? " :" : "";
        t = t.slice(0, end) + colon;
        r = r.slice(0, end) + colon;
      }
    }
    const s = collapse(t, r);
    if (s) out.push({ s, line });
  }
  return out;
}

/** The first difference between what logicalLinesRaw reads of `original` and of the stripped text, or null. */
export function firstDifference(original, stripped, comments) {
  const continued = new Set(comments.filter((c) => c.kind === "continued").map((c) => c.line));
  const src = continued.size
    ? original
        .split(/\r?\n/)
        .map((l, i) => (continued.has(i + 1) ? "" : l))
        .join("\n")
    : original;
  const a = normalised(src, true);
  // A block comment that joined two lines of code: logicalLinesRaw ends a logical line at its line break.
  for (const c of comments) {
    if (!c.joined) continue;
    const j = a.findIndex((e) => e.line === c.endLine);
    if (j > 0) a.splice(j - 1, 2, { s: `${a[j - 1].s} ${a[j].s}`, line: a[j - 1].line });
  }
  const b = normalised(stripped, false);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i]?.s !== b[i]?.s) return { line: a[i]?.line ?? b[i]?.line, original: a[i]?.s, stripped: b[i]?.s };
  }
  return null;
}

function walk(dir, base, out) {
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((x, y) => (x.name < y.name ? -1 : 1))) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, base, out);
    else out.push({ abs, rel: path.relative(base, abs) });
  }
  return out;
}

/** The banner of --banner from its file's text: its lines, refused when there is none or one is not a ' comment. */
export function bannerLines(text) {
  const lines = text.replace(/^\u{FEFF}/u, "").replace(/\s+$/, "").split(/\r?\n/);
  // a trailing _ would carry the comment on to the next line
  const bad = lines.find((l) => !/^'/.test(l) || /\s_\s*$/.test(l));
  if (bad !== undefined) throw new Error(`a banner line is not a ' comment of its own: ${JSON.stringify(bad)}`);
  return lines;
}

/** `text`, a source file's whose code starts at `cut` (headerLength), with the banner's `lines` put in (see the header). */
export function withBanner(text, cut, lines) {
  const eol = /\r\n|\n/.exec(text)?.[0] ?? "\r\n";
  const mark = cut === 0 && text.startsWith("\u{FEFF}") ? 1 : 0;
  let at = cut + mark;
  for (let m; (m = /^[ \t]*Attribute[ \t][^\r\n]*(?:\r\n|\n|$)/i.exec(text.slice(at))) && m[0]; ) at += m[0].length;
  return `${text.slice(0, at)}${[...lines, "", ""].join(eol)}${text.slice(at)}`;
}

const slashed = (rel) => rel.split(/[\\/]/).join("/").toLowerCase();

/**
 * Strips the source files of an exported tree in memory.
 *
 * @param {string} tree
 * @param {{keepLines?: boolean, strip?: typeof stripComments, banner?: string[] | null, noBanner?: string[]}} [o]  `strip` replaces
 *   stripComments (for a test); `banner` is --banner's lines,
 *   and `noBanner` the paths of --no-banner
 * @returns {{changed: Map<string, Buffer>, failures: {file: string, line: number, original?: string, stripped?: string}[],
 *   sources: number, files: number, banners: number, comments: number, linesRemoved: number, before: number, after: number}}
 */
export function stripTree(tree, { keepLines = false, strip = stripComments, banner = null, noBanner = [] } = {}) {
  const without = new Set(noBanner.map(slashed));
  const changed = new Map();
  const failures = [];
  const r = { changed, failures, sources: 0, files: 0, banners: 0, comments: 0, linesRemoved: 0, before: 0, after: 0 };
  for (const { abs, rel } of walk(tree, tree, [])) {
    const ext = path.extname(rel).toLowerCase();
    if (!SOURCE.has(ext) || inResources(rel)) continue;
    r.sources++;
    const buf = readFileSync(abs);
    const { text, enc } = decode(buf);
    const cut = headerLength(ext, text);
    const tail = text.slice(cut);
    const s = strip(tail, { keepLines });
    r.before += buf.length;
    const marked = banner && !slashed(rel).startsWith("packages/") && !without.has(slashed(rel)) && cut < text.length;
    if (!s.comments.length && !marked) {
      r.after += buf.length;
      continue;
    }
    const diff = firstDifference(tail, s.text, s.comments);
    if (diff) failures.push({ file: rel, ...diff });
    const bare = text.slice(0, cut) + s.text;
    const out = Buffer.from(marked ? withBanner(bare, cut, banner) : bare, enc);
    changed.set(rel, out);
    if (s.comments.length) r.files++;
    if (marked) r.banners++;
    r.comments += s.comments.filter((c) => c.kind !== "continued").length;
    r.linesRemoved += s.linesRemoved;
    r.after += out.length;
  }
  return r;
}

const USAGE = "usage: node tools/pack-stripped.mjs <exported tree | in.twinproj> <out.twinproj> [--keep-lines | --banner <file> [--no-banner <path>]...] [--drop-md [--keep-md <pattern>]...] [--dry-run]";

/** Whether Rel (a path relative to the tree) is in the project's Resources folder or an embedded package's
 * (Packages/<name>/Resources), any case: such a file is the program's data and is packed as it is. */
export function inResources(rel) {
  return /^(packages\/[^/]+\/)?resources\//i.test(rel.split(path.sep).join("/"));
}

/** The .md files of a tree, as paths relative to it (any folder, any case of the extension). */
export function markdownFiles(tree) {
  return walk(tree, tree, []).filter((f) => path.extname(f.rel).toLowerCase() === ".md").map((f) => f.rel);
}

/** Whether --drop-md keeps the .md file at Rel (a path relative to the tree): a licence file and the root's
 * CHANGELOG.md always, else one that a --keep-md pattern matches (see the header). */
export function keepsMarkdown(rel, patterns = []) {
  if (inResources(rel)) return true;
  const p = rel.split(path.sep).join("/");
  const name = p.slice(p.lastIndexOf("/") + 1);
  if (/^licen[cs]e\.md$/i.test(name)) return true;
  if (/^changelog\.md$/i.test(p)) return true;
  const escape = (s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  return patterns.some((pat) => {
    const re = new RegExp("^" + pat.split("*").map(escape).join("[^/]*") + "$", "i");
    return re.test(pat.includes("/") ? p : name);
  });
}

async function main() {
  let opts;
  try {
    opts = parseArgs({
      allowPositionals: true,
      options: { "keep-lines": { type: "boolean", default: false }, banner: { type: "string" }, "no-banner": { type: "string", multiple: true, default: [] }, "drop-md": { type: "boolean", default: false }, "keep-md": { type: "string", multiple: true, default: [] }, "dry-run": { type: "boolean", default: false }, help: { type: "boolean", short: "h" } },
    });
  } catch (e) {
    console.error(`${e.message}\n${USAGE}`);
    return 2;
  }
  if (opts.values["keep-md"].length && !opts.values["drop-md"]) {
    console.error(`pack-stripped: --keep-md needs --drop-md (without it every .md file is packed)\n${USAGE}`);
    return 2;
  }
  if (opts.values.help) {
    console.log(`${USAGE}\nExit codes: 0 packed, 1 a check or the pack failed (nothing written), 2 a command-line mistake, an unreadable tree or project, or the input and the out path the same file.`);
    return 0;
  }
  if (opts.values.banner !== undefined && opts.values["keep-lines"]) {
    console.error(`pack-stripped: --banner moves every line, so it is not taken with --keep-lines\n${USAGE}`);
    return 2;
  }
  if (opts.values["no-banner"].length && opts.values.banner === undefined) {
    console.error(`pack-stripped: --no-banner needs --banner\n${USAGE}`);
    return 2;
  }
  let banner = null;
  if (opts.values.banner !== undefined) {
    try {
      banner = bannerLines(readFileSync(opts.values.banner, "utf8"));
    } catch (e) {
      console.error(`pack-stripped: --banner ${opts.values.banner}: ${e.message}`);
      return 2;
    }
  }
  if (opts.positionals.length !== 2) {
    console.error(USAGE);
    return 2;
  }
  const input = path.resolve(opts.positionals[0]);
  const out = path.resolve(opts.positionals[1]);
  if (!existsSync(input)) {
    console.error(`pack-stripped: ${input} does not exist`);
    return 2;
  }
  const isFile = statSync(input).isFile();
  if (isFile ? path.extname(input).toLowerCase() !== ".twinproj" : !statSync(input).isDirectory() || !existsSync(path.join(input, "Settings"))) {
    console.error(`pack-stripped: ${input} is neither a .twinproj file nor an exported tree (a folder holding Settings)`);
    return 2;
  }
  if (!existsSync(path.dirname(out))) {
    console.error(`pack-stripped: the folder of ${out} does not exist`);
    return 2;
  }
  if (sameFile(input, out)) {
    console.error(`pack-stripped: the input and the out path are the same file: ${input}`);
    return 2;
  }
  // Every folder this run makes is in `made`, and only those are removed, at the end, on failure too.
  const made = [];
  try {
    let tree = input;
    if (isFile) {
      tree = mkdtempSync(path.join(os.tmpdir(), "lr-strip-"));
      made.push(tree);
      try {
        unpackProject(input, tree);
      } catch (e) {
        console.error(`pack-stripped: cannot read ${input}: ${e.message}`);
        return 2;
      }
    } else {
      // A folder's tBLaunch.json is read and applied to a copy of it, which is what is stripped and packed (a
      // .twinproj has had its files included already).
      try {
        const includes = readIncludes(input);
        tree = mkdtempSync(path.join(os.tmpdir(), "lr-strip-"));
        made.push(tree);
        cpSync(input, tree, { recursive: true });
        applyIncludes(tree, includes);
      } catch (e) {
        console.error(`pack-stripped: ${e.message}`);
        return 2;
      }
    }
    let r;
    try {
      r = stripTree(tree, { keepLines: opts.values["keep-lines"], banner, noBanner: opts.values["no-banner"] });
    } catch (e) {
      console.error(`pack-stripped: cannot read the tree: ${e.message}`);
      return 2;
    }
    // a path that names no file would leave the notice on one that is not to have it
    const missing = opts.values["no-banner"].filter((p) => !existsSync(path.join(tree, p)));
    if (missing.length) {
      console.error(`pack-stripped: --no-banner names no file of the project: ${missing.join(", ")}`);
      return 2;
    }
    if (r.failures.length) {
      for (const f of r.failures.slice(0, 5)) {
        console.error(`pack-stripped: ${f.file}: line ${f.line}: the stripped text reads differently\n  original: ${f.original}\n  stripped: ${f.stripped}`);
      }
      console.error(`pack-stripped: ${r.failures.length} file(s) failed the check; nothing written`);
      return 1;
    }
    const md = opts.values["drop-md"] ? markdownFiles(tree) : [];
    const kept = md.filter((rel) => keepsMarkdown(rel, opts.values["keep-md"]));
    const dropped = md.filter((rel) => !kept.includes(rel));
    const list = (xs) => (xs.length ? ` (${xs.join(", ")})` : "");
    const summary = `pack-stripped: ${r.files} of ${r.sources} source files stripped, ${r.comments} comments, ${r.linesRemoved} lines removed, ${r.before} -> ${r.after} bytes${banner ? `; the banner in ${r.banners}` : ""}${opts.values["drop-md"] ? `; ${dropped.length} .md file(s) left out${list(dropped)}; ${kept.length} kept${list(kept)}` : ""}`;
    if (opts.values["dry-run"]) {
      console.log(`${summary}; dry run, nothing written`);
      return 0;
    }
    try {
      // `tree` is a folder of this run's own, an unpacked project or the copy of the input: ours to change.
      for (const [rel, buf] of r.changed) writeFileSync(path.join(tree, rel), buf);
      for (const rel of dropped) rmSync(path.join(tree, rel));
      packTree(out, tree);
    } catch (e) {
      console.error(`pack-stripped: ${e.message}`);
      return 1;
    }
    console.log(`${summary}; packed ${out}`);
    return 0;
  } finally {
    for (const dir of made) rmSync(dir, { recursive: true, force: true });
  }
}

/** Whether two paths name the same file: the same resolved path (case-insensitive on Windows), or the same real file. */
function sameFile(a, b) {
  const norm = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
  if (norm(a) === norm(b)) return true;
  if (!existsSync(b)) return false;
  try {
    return norm(realpathSync(a)) === norm(realpathSync(b));
  } catch {
    return false;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = await main();
