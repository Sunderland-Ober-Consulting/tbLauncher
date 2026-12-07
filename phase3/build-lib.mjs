// Helpers of `cmp-corpus --build` (phase3/corpus-build-mode.mjs): the masks a build log is compared through, a built
// file's facts and their comparison, the registry exports and their classification. Nothing here starts a program
// except reg.exe (`reg export`, from Node with an argument array: Git Bash rewrites a /y argument into a path) and
// pe-flags.mjs; nothing deletes, imports or repairs anything in the registry. The registry part is
// phase3/build-regcheck.mjs's (copied, so that script stays as it passed).

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { DOCS, LR } from "../phase2/lib.mjs";

// The docs repo's own functions, imported and never changed: impexp unpack and pack.
const tbProject = await import(`file:///${path.join(DOCS, "scripts", "lib", "tb-project.mjs").replace(/\\/g, "/")}`);
export const { unpackProject, packTree } = tbProject;

export const sha1File = (f) => createHash("sha1").update(readFileSync(f)).digest("hex");

/** A folder name for a pair: the key made safe, cut, and a short hash of the whole key. */
export const pairDir = (key) => `${key.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 90)}-${createHash("sha1").update(key).digest("hex").slice(0, 6)}`;

// ---------------------------------------------------------------------------------------------------
// masks: paths and times differ between the sides by construction
export const maskPaths = (s) => s.replace(/'[A-Za-z]:\\[^']*'/g, "'<path>'").replace(/[A-Za-z]:\\[^\s'"<>|]*/g, "<path>");
export const maskLine = (l) => maskPaths(l).replace(/\b\d+(\.\d+)?\s*(ms|s)\b/gi, "<t>").replace(/\b\d{1,2}:\d{2}:\d{2}(\.\d+)?\b/g, "<time>");
/** A build log as compared: empty lines dropped, each line masked. */
export const maskedLog = (lines) => (lines ?? []).filter((l) => l.length > 0).map(maskLine);

// ---------------------------------------------------------------------------------------------------
// a built file's facts
const peFlags = path.join(LR, "pe-flags.mjs");
export const isPe = (f) => /\.(exe|dll|ocx)$/i.test(f);
export const peText = (f) => execFileSync(process.execPath, [peFlags, f], { encoding: "utf8" }).split(f).join("<file>");

/** A package (or any container) unpacked into `scratch`: relative path -> { size, sha1 }. The scratch folder is removed. */
export function packageEntries(file, scratch) {
  rmSync(scratch, { recursive: true, force: true });
  try {
    unpackProject(file, scratch);
    const m = {};
    for (const e of readdirSync(scratch, { recursive: true, withFileTypes: true })) {
      if (!e.isFile()) continue;
      const p = path.join(e.parentPath ?? e.path, e.name);
      m[path.relative(scratch, p).split(path.sep).join("/")] = { size: statSync(p).size, sha1: sha1File(p) };
    }
    return m;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** Copies a built file into <keptRoot>\<pair>\<side>\ (that side's folder replaced) and returns the copy's path. */
export function keepFile(keptRoot, key, side, src) {
  const dir = path.join(keptRoot, pairDir(key), side);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, path.basename(src));
  copyFileSync(src, dest);
  return dest;
}

/** What is compared of a built file: base name, size, sha1, pe-flags text (exe, DLL, OCX) or the entries of a package. */
export function builtFacts(file, scratch) {
  const f = { name: path.basename(file), size: statSync(file).size, sha1: sha1File(file) };
  try {
    if (isPe(file)) f.pe = peText(file);
    else if (/\.twinpack$/i.test(file)) f.pkg = packageEntries(file, scratch);
  } catch (e) {
    f.error = String(e.message).split("\n")[0].slice(0, 300);
  }
  return f;
}

/** The problems between the built file of tbbuild (o) and of tblaunch (t): name, size (not for a package), pe-flags, package entries other than Settings. */
export function compareFacts(o, t) {
  const problems = [];
  if (o.error || t.error) problems.push(`built file not read: tblaunch ${t.error ?? "ok"}, tbbuild ${o.error ?? "ok"}`);
  if (o.name !== t.name) problems.push(`built base name ${t.name} vs tbbuild ${o.name}`);
  if (o.pkg || t.pkg) {
    if (!o.pkg || !t.pkg) problems.push("one built file is a package and the other is not");
    else {
      const lines = [];
      for (const k of new Set([...Object.keys(o.pkg), ...Object.keys(t.pkg)])) {
        if (k === "Settings") continue;
        const x = t.pkg[k];
        const y = o.pkg[k];
        if (!x) lines.push(`only in tbbuild's: ${k}`);
        else if (!y) lines.push(`only in tblaunch's: ${k}`);
        else if (x.sha1 !== y.sha1) lines.push(`differs: ${k} (${x.size} vs ${y.size} bytes)`);
      }
      if (lines.length) problems.push(`package entries other than Settings differ: ${lines.slice(0, 10).join("; ")}`);
    }
  } else if (o.size !== t.size) problems.push(`built size ${t.size} vs tbbuild ${o.size}`);
  if ((o.pe != null || t.pe != null) && o.pe !== t.pe) problems.push(`pe-flags differ:\n--- tblaunch\n${t.pe}\n--- tbbuild\n${o.pe}`);
  return problems;
}

// ---------------------------------------------------------------------------------------------------
// the registry: reg export of the three keys a registration touches (or the ones the IDE's VBA/Office settings live in)
export const REG_KEYS = [
  { id: "classes", key: "HKCU\\Software\\Classes" },
  { id: "vba", key: "HKCU\\Software\\Microsoft\\VBA" },
  { id: "office", key: "HKCU\\Software\\Microsoft\\Office" },
];

/** Whether a registry key exists: reg query of the key alone (its values and its direct subkeys). */
function keyExists(key) {
  try {
    execFileSync("reg.exe", ["query", key], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
    return true;
  } catch {
    return false;
  }
}

const regOutput = (e) => `${e.stdout ?? ""}${e.stderr ?? ""}`.trim() || "no output";

/**
 * reg export of one key into a file; false when the key does not exist.
 *
 * reg.exe exits 1 for every failure, so its status says nothing about the key. An export can also fail while the key
 * exists: on 2026-10-06 one corpus run and one folder-check run each got a failed export of
 * HKCU\Software\Microsoft\Office (2,555 keys, 78 MB). Read as a missing key, that made every key under it look
 * removed and stopped both runs. So whether the key exists is asked separately, a failed export of a key that exists
 * is tried again after a quarter of a second, and the fourth failure throws: the harness failed, which must never
 * read as a registration.
 */
export function exportKey(k, file) {
  let last = null;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      execFileSync("reg.exe", ["export", k.key, file, "/y"], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      if (attempt > 1) console.warn(`reg export ${k.key}: succeeded on try ${attempt}`);
      return true;
    } catch (e) {
      if (!keyExists(k.key)) return false;
      last = e;
      console.warn(`reg export ${k.key}: try ${attempt} failed with the key present (status ${e.status}): ${regOutput(e)}`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
  throw new Error(`reg export ${k.key} failed four times while the key exists (status ${last.status}): ${regOutput(last)}`);
}

/** The three keys exported into <dir>\<seq>-<id>.reg. Returns { label, files, ms }. */
export function exportSet(dir, seq, label) {
  mkdirSync(dir, { recursive: true });
  const t0 = performance.now();
  const files = {};
  for (const k of REG_KEYS) {
    const f = path.join(dir, `${String(seq).padStart(3, "0")}-${k.id}.reg`);
    files[k.id] = exportKey(k, f) ? f : null;
  }
  return { label, files, ms: performance.now() - t0 };
}

/** The export files of a set removed (our own files, each named). */
export function dropSet(set) {
  for (const f of Object.values(set?.files ?? {})) if (f) rmSync(f, { force: true });
}

/** The number of keys in a .reg file (UTF-16LE): the lines that open a key. */
export function countKeys(file) {
  if (!file) return 0;
  const text = readFileSync(file, "utf16le");
  let n = 0;
  for (let i = text.indexOf("\n["); i !== -1; i = text.indexOf("\n[", i + 1)) n++;
  return n;
}

/** A .reg file (UTF-16LE) as Map(key -> sorted value lines); hex values wrapped with a trailing backslash are joined. */
export async function parseReg(file) {
  const map = new Map();
  if (!file) return map;
  const rl = createInterface({ input: createReadStream(file, { encoding: "utf16le" }), crlfDelay: Number.POSITIVE_INFINITY });
  let cur = null;
  let pending = null;
  for await (const raw of rl) {
    const line = raw.replace(/^﻿/, "");
    if (pending !== null) {
      const t = line.trim();
      if (t.endsWith("\\")) pending += t.slice(0, -1);
      else {
        map.get(cur).push(pending + t);
        pending = null;
      }
      continue;
    }
    if (line.startsWith("[") && line.endsWith("]")) {
      cur = line.slice(1, -1);
      map.set(cur, []);
    } else if (cur !== null && line.trim() && !line.startsWith("Windows Registry Editor")) {
      if (line.endsWith("\\")) pending = line.slice(0, -1);
      else map.get(cur).push(line);
    }
  }
  for (const v of map.values()) v.sort();
  return map;
}

/**
 * The classifier build-regcheck.mjs uses: a key under Classes\CLSID, TypeLib, Interface, AppID, Record or Component
 * Categories (also under WOW6432Node), under a top-level key named like a ProgID or a project of the corpus, anywhere in the
 * VBA export, or in the Office export under an `Addins` key or a key named like a ProgID of the corpus, is "protected" (what a
 * registration touches); anything else is "noise".
 * Office: an Office COM add-in registers under `Office\<App>\Addins\<ProgID>` (Sample 5). The rest of the Office export is
 * Office's own state, which it rewrites in the background (SessionId, telemetry, ExperimentConfigs, WebServiceCache): counted
 * as protected, it stopped two LLVM corpus runs with no registration (the user, 2026-10-12: protect only the add-in keys).
 * names: { projNames: Set<string>, progIds: Set<string> }, both lower case.
 */
export function makeClassifier(names) {
  const protectedTops = new Set(["clsid", "typelib", "interface", "appid", "record", "component categories"]);
  return (key) => {
    const low = key.toLowerCase();
    if (low.startsWith("hkey_current_user\\software\\microsoft\\vba")) return "protected (VBA)";
    if (low.startsWith("hkey_current_user\\software\\microsoft\\office")) {
      const segs = low.split("\\");
      if (segs.includes("addins")) return "protected (an Office Addins key)";
      if (segs.some((s) => names.progIds.has(s))) return "protected (an Office key named like a ProgID of a project)";
      return "noise"; // Office's own state; callers test for exactly "noise"
    }
    const m = /^hkey_current_user\\software\\classes\\(.+)$/i.exec(key);
    if (!m) return "noise";
    const seg = m[1].split("\\");
    let top = seg[0].toLowerCase();
    if (top === "wow6432node" && seg[1]) top = seg[1].toLowerCase();
    if (protectedTops.has(top)) return `protected (Classes\\${top})`;
    if (names.progIds.has(top) || [...names.projNames].some((p) => p && top.startsWith(`${p}.`))) return "protected (a ProgID of a project)";
    return "noise";
  };
}

/**
 * Two export sets compared, hive by hive. A hive whose two files have the same sha1 is not parsed. Returns
 * { keyCounts: { <id>: [before, after] }, diffs: [{ key, kind, before, after, category }] }.
 */
export async function diffSets(a, b, classify) {
  const diffs = [];
  const keyCounts = {};
  for (const k of REG_KEYS) {
    const fa = a.files[k.id];
    const fb = b.files[k.id];
    if (fa && fb && sha1File(fa) === sha1File(fb)) {
      const n = countKeys(fb);
      keyCounts[k.id] = [n, n];
      continue;
    }
    const ma = await parseReg(fa);
    const mb = await parseReg(fb);
    keyCounts[k.id] = [ma.size, mb.size];
    for (const key of new Set([...ma.keys(), ...mb.keys()])) {
      const x = ma.get(key);
      const y = mb.get(key);
      if (!x) diffs.push({ key, kind: "added", before: null, after: y });
      else if (!y) diffs.push({ key, kind: "removed", before: x, after: null });
      else if (JSON.stringify(x) !== JSON.stringify(y)) diffs.push({ key, kind: "changed", before: x, after: y });
    }
  }
  for (const d of diffs) d.category = classify(d.key);
  return { keyCounts, diffs };
}

/** The ProgID candidates of an unpacked project, as build-regcheck.mjs finds them. */
export function progIdsOf(dir, projName) {
  const ids = new Set();
  const src = path.join(dir, "Sources");
  if (!existsSync(src)) return ids;
  for (const f of readdirSync(src, { recursive: true })) {
    if (!/\.(cls|twin|bas)$/i.test(f)) continue;
    let text = "";
    try {
      text = readFileSync(path.join(src, f), "utf8");
    } catch {
      continue;
    }
    if (/\.cls$/i.test(f)) ids.add(`${projName}.${path.basename(f).replace(/\.cls$/i, "")}`);
    for (const m of text.matchAll(/ProgId\(\s*"([^"]+)"/gi)) ids.add(m[1]);
    for (const m of text.matchAll(/^\s*(?:Public\s+|Private\s+)?(?:Class|CoClass)\s+(\w+)/gim)) ids.add(`${projName}.${m[1]}`);
  }
  return ids;
}
