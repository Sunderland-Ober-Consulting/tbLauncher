// tools/docs-root.mjs: where the twinBASIC documentation repository is, for every script of this checkout that uses it
// (its scripts/lib modules, impexp and broker, test/, bugs/filed/, its samples).
//
// In this order:
//   1. TB_DOCS, an environment variable;
//   2. docs.path in the checkout's root, not committed: its first line that is neither empty nor a # comment, a path
//      absolute or relative to the checkout;
//   3. the folder two levels above the checkout, where it is when the checkout sits in the documentation repository's
//      .claude/.
// The first that is given is taken, whether or not it holds the repository: requireDocs() and docsImport() refuse one
// that does not, naming where it came from.
//
//   DOCS             the folder (absolute; may not exist)
//   DOCS_FROM        "TB_DOCS", "docs.path" or "nesting"
//   CHECKOUT         this checkout's root
//   docsPath(...p)   a path in the repository
//   docsUrl(...p)    its file URL (a trailing "/" kept, for a folder to resolve names against)
//   docsImport(rel)  import() of a module of the repository, after requireDocs()
//   requireDocs()    DOCS, or throws an Error saying where it was looked for and how to set it
//   reroot(p)        a path that a relative name reached through the folder two levels above the checkout (as
//                    tBLaunch.json's includes do), moved to DOCS; any other path as it was
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const CHECKOUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NESTED = path.resolve(CHECKOUT, "..", "..");
const FILE = path.join(CHECKOUT, "docs.path");

function find() {
  const env = process.env.TB_DOCS?.trim();
  if (env) return { dir: path.resolve(CHECKOUT, env), from: "TB_DOCS" };
  if (existsSync(FILE)) {
    const line = readFileSync(FILE, "utf8")
      .replace(/^\u{FEFF}/u, "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith("#"));
    if (line) return { dir: path.resolve(CHECKOUT, line), from: "docs.path" };
  }
  return { dir: NESTED, from: "nesting" };
}
const found = find();
export const DOCS = found.dir;
export const DOCS_FROM = found.from;

// What marks a checkout of the documentation repository.
const MARK = path.join("scripts", "lib", "tb-install.mjs");

export function requireDocs() {
  if (existsSync(path.join(DOCS, MARK))) return DOCS;
  const how = { TB_DOCS: "from TB_DOCS", "docs.path": `from ${FILE}`, nesting: "two levels above the checkout, as nothing names it" }[DOCS_FROM];
  throw new Error(`the documentation repository is not at ${DOCS} (${how}): it has no ${MARK}. Name its checkout in TB_DOCS or in ${FILE}`);
}

export function docsPath(...parts) {
  return path.join(DOCS, ...parts);
}

export function docsUrl(...parts) {
  const href = pathToFileURL(docsPath(...parts)).href;
  return /[\\/]$/.test(parts.at(-1) ?? "") && !href.endsWith("/") ? `${href}/` : href;
}

export function docsImport(rel) {
  requireDocs();
  return import(docsUrl(rel));
}

const inside = (dir, p) => {
  const r = path.relative(dir, p);
  return r === "" || (!r.startsWith("..") && !path.isAbsolute(r));
};
export function reroot(p) {
  const abs = path.resolve(p);
  if (DOCS === NESTED || inside(CHECKOUT, abs) || !inside(NESTED, abs)) return abs;
  return path.join(DOCS, path.relative(NESTED, abs));
}
