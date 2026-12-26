// tBLaunch.json: the file a project folder of this repo may hold in its root (the folder that holds Settings), read by
// this repo's tools and by tblaunch, never by twinBASIC. It names files from elsewhere that are part of the project:
//
//   { "include": [["../shared/Sources/Win32.twin", "Sources/Win32.twin"]] }
//
// An object; "include" is the only key, an array of pairs [input path, path within the project] (a missing "include"
// is an empty list). The input is a file: absolute, or relative to the folder that holds tBLaunch.json (never the
// current directory); no globs, no folders. The path within the project is relative to the project's root, with `/`
// or `\`, no empty segment, no `.` or `..`, no drive letter, none of the characters Windows refuses in a name. A
// destination that is in the folder already, or named twice (or one inside another), is refused, names compared
// without regard to case as Windows compares them. tBLaunch.json is never part of the packed project.
//
// readIncludes(root) reads and validates the file and gives the list, [{ input, dest }] with the input absolute and
// the destination with `/`, or throws an Error whose message a caller prints and exits 2 on. applyIncludes(stage,
// includes) copies the files into a staged copy of the folder (checking that none lands on something there) and
// removes the staged tBLaunch.json. tblaunch's Pack.twin applies the same rules to a folder input; nothing else in
// Node reads the file.
//
// An input that a relative name takes through the folder two levels above this checkout (src/launcher's
// "../../../../scripts/impexp/...", written for a checkout in the documentation repository's .claude/) is read from the
// documentation repository that tools/docs-root.mjs names (reroot), so that a checkout elsewhere builds too. tblaunch
// itself reads the names as they are written.

import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { reroot } from "./docs-root.mjs";

export const FILE_NAME = "tBLaunch.json";

// The characters Windows refuses in a name; the colon among them is what a drive letter is.
const BAD_NAME = /[<>:"|?*\u0000-\u001f]/;

/** The refusal of an entry, naming the file and the entry. */
function refuse(file, n, entry, why) {
  return new Error(`${file}: include entry ${n} ${JSON.stringify(entry)}: ${why}`);
}

/**
 * Reads `<root>/tBLaunch.json` and returns its include list, or [] when there is no such file.
 *
 * @param {string} root  the folder that holds Settings
 * @returns {{input: string, dest: string}[]}
 */
export function readIncludes(root) {
  const file = path.join(root, FILE_NAME);
  if (!existsSync(file) || !statSync(file).isFile()) return [];
  let doc;
  try {
    doc = JSON.parse(readFileSync(file, "utf8").replace(/^\u{FEFF}/u, ""));
  } catch (e) {
    throw new Error(`${file} is not valid JSON: ${e.message}`);
  }
  if (doc === null || typeof doc !== "object" || Array.isArray(doc)) throw new Error(`${file} must hold a JSON object`);
  for (const key of Object.keys(doc)) {
    if (key !== "include") throw new Error(`${file}: unknown key ${JSON.stringify(key)} (the only key is "include")`);
  }
  if (doc.include === undefined) return [];
  if (!Array.isArray(doc.include)) throw new Error(`${file}: "include" must be an array of [input, path within the project] pairs`);
  const out = [];
  doc.include.forEach((entry, i) => {
    const n = i + 1;
    if (!Array.isArray(entry) || entry.length !== 2 || !entry.every((s) => typeof s === "string" && s)) {
      throw refuse(file, n, entry, "must be a pair of two non-empty strings, [input path, path within the project]");
    }
    const [from, to] = entry;
    const input = /^([A-Za-z]:|[\\/])/.test(from) ? path.resolve(from) : reroot(path.resolve(root, from));
    if (!existsSync(input)) throw refuse(file, n, entry, `the input ${input} does not exist`);
    if (!statSync(input).isFile()) throw refuse(file, n, entry, `the input ${input} is not a file (a folder is not accepted)`);
    const segments = to.split(/[\\/]/);
    for (const s of segments) {
      if (s === "") throw refuse(file, n, entry, "the path within the project must be relative, with no empty segment (no leading, trailing or doubled separator)");
      if (s === "." || s === "..") throw refuse(file, n, entry, `the path within the project must not contain "${s}"`);
      if (BAD_NAME.test(s)) throw refuse(file, n, entry, `the path within the project has a segment ${JSON.stringify(s)} that is not a legal name (a drive letter, for one)`);
    }
    const dest = segments.join("/");
    const low = dest.toLowerCase();
    out.forEach((o, j) => {
      const other = o.dest.toLowerCase();
      if (other === low) throw refuse(file, n, entry, `the destination is also entry ${j + 1}'s`);
      if (other.startsWith(`${low}/`) || low.startsWith(`${other}/`)) throw refuse(file, n, entry, `the destination and entry ${j + 1}'s are one inside the other`);
    });
    out.push({ input, dest });
  });
  // None may land on something the folder holds: found here, so that a caller refuses before it stages anything.
  checkDestinations(root, out, file);
  return out;
}

/** Throws an Error when a destination is, or lies inside, something `tree` already holds. */
function checkDestinations(tree, includes, label) {
  for (const { dest } of includes) {
    const segments = dest.split("/");
    let at = tree;
    segments.forEach((s, k) => {
      at = path.join(at, s);
      if (!existsSync(at)) return;
      if (k === segments.length - 1) throw new Error(`${label}: the destination ${dest} already exists in the project folder`);
      if (!lstatSync(at).isDirectory()) throw new Error(`${label}: the destination ${dest} lies inside ${segments.slice(0, k + 1).join("/")}, which is a file`);
    });
  }
}

/**
 * Puts the included files into `stage`, a staged copy of the folder, and removes the staged tBLaunch.json.
 * Throws an Error when a destination is, or lies inside, something the copy already holds.
 *
 * @param {string} stage
 * @param {{input: string, dest: string}[]} includes
 */
export function applyIncludes(stage, includes) {
  const json = path.join(stage, FILE_NAME);
  if (existsSync(json) && statSync(json).isFile()) rmSync(json);
  checkDestinations(stage, includes, FILE_NAME);
  for (const { input, dest } of includes) {
    const to = path.join(stage, ...dest.split("/"));
    mkdirSync(path.dirname(to), { recursive: true });
    copyFileSync(input, to);
  }
}
