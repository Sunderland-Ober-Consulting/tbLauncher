// The guarded check of `tblaunch build --no-register`: an ActiveX DLL project built with registration off must
// change nothing in the registry that a registration would touch. The project is the install copy's own
// `_ActiveX DLL` template (win32), built into a temp folder, tblaunch only (never tbbuild, and never an ActiveX
// project without --no-register).
//
//   node phase3/build-regcheck.mjs [--ide <twinBASIC.exe>] [--out <json>] [--keep-copy]
//
// Before the build, HKCU\Software\Classes, HKCU\Software\Microsoft\VBA and HKCU\Software\Microsoft\Office are
// exported with reg.exe (run from Node with an argument array: Git Bash rewrites a /y argument into a path);
// after it, again. The two exports are compared here, key by key and value line by value line. It passes if
// nothing differs under Classes\CLSID, TypeLib, Interface, AppID, Record or Component Categories (also under
// Classes\WOW6432Node), under a key named like one of the project's ProgIDs, or anywhere in the VBA or Office
// exports. Anything else that differs (Local Settings\...\MuiCache, a file association) is listed as noise.
//
// IF IT FAILS this script does nothing about it: it deletes, imports and repairs nothing in the registry (it
// only ever runs `reg export`). It prints the differing keys and exits 1.
//
// Exit 0 passed, 1 failed (a key a registration touches differs), 2 the harness failed.

import { createHash } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { CHECKED_BETAS, DOCS, LR, installExe, killPids, makeCopy, processesUnder, runTblaunch } from "../phase2/lib.mjs";
import { exportKey } from "./build-lib.mjs";

const { values } = parseArgs({ options: { ide: { type: "string" }, out: { type: "string" }, "keep-copy": { type: "boolean", default: false } } });
const ide = installExe(values.ide);
const beta = /twinBASIC_IDE_BETA_(\w+)/i.exec(ide)?.[1] ?? "?";
console.log(`twinBASIC IDE: BETA ${beta} (${ide})`);
if (!CHECKED_BETAS.includes(beta) && !values.ide && !process.env.TB_BETA) {
  console.error(`refusing: TB_IDE does not name a checked BETA (${CHECKED_BETAS.join(", ")})`);
  process.exit(2);
}
const tag = `lr-p3r-${process.pid}`;
const work = path.join(os.tmpdir(), tag);
const copyName = `${tag}-copy`;
const drop = () => {
  if (values["keep-copy"]) return;
  for (const d of [work, path.join(os.tmpdir(), copyName)]) {
    try {
      rmSync(d, { recursive: true, force: true });
    } catch (e) {
      console.error(`could not remove ${d}: ${e.message}`);
    }
  }
};
process.on("exit", drop);
mkdirSync(work, { recursive: true });
const sha1 = (f) => createHash("sha1").update(readFileSync(f)).digest("hex");

const KEYS = [
  { id: "classes", key: "HKCU\\Software\\Classes" },
  { id: "vba", key: "HKCU\\Software\\Microsoft\\VBA" },
  { id: "office", key: "HKCU\\Software\\Microsoft\\Office" },
];

// exportKey (build-lib.mjs): a key that does not exist exports as nothing, and a failed export of a key that exists
// is tried again, then throws, so it never reads as every key removed.
const exportAll = (when) => {
  const files = {};
  for (const k of KEYS) {
    const f = path.join(work, `${when}-${k.id}.reg`);
    files[k.id] = exportKey(k, f) ? f : null;
  }
  return files;
};

/** A .reg file (UTF-16LE) as Map(key -> sorted value lines); hex values wrapped with a trailing backslash are joined. */
async function parseReg(file) {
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

// -- the project: the install copy's own template, and the names a registration would use
const tlExe = makeCopy(ide, copyName);
const copyRoot = path.dirname(tlExe);
// The install copy has no projects folder: the template comes from a copy of <install>\projects\_ActiveX DLL.
const samplesDir = path.join(path.dirname(ide), "projects");
const sampleName = readdirSync(samplesDir).find((n) => /^_ActiveX DLL$/i.test(n));
if (!sampleName) {
  console.error(`the install has no _ActiveX DLL template in ${samplesDir} (its _ folders: ${readdirSync(samplesDir).filter((n) => n.startsWith("_")).join(", ")})`);
  process.exit(2);
}
const projDir = path.join(work, "proj");
(await import("node:fs")).cpSync(path.join(samplesDir, sampleName), projDir, { recursive: true });
const projFile = path.join(projDir, readdirSync(projDir).find((n) => /\.twinproj$/i.test(n)) ?? "");
const projSha = sha1(projFile);
const { unpackProject } = await import(`file:///${path.join(DOCS, "scripts", "lib", "tb-project.mjs").replace(/\\/g, "/")}`);
const unpacked = path.join(work, "unpacked");
unpackProject(projFile, unpacked);
let settingsText = readFileSync(path.join(unpacked, "Settings"), "utf8");
if (settingsText.charCodeAt(0) === 0xfeff) settingsText = settingsText.slice(1);
const settings = JSON.parse(settingsText);
const projName = String(settings["project.name"] ?? "");
const progIds = new Set();
for (const f of readdirSync(path.join(unpacked, "Sources"), { recursive: true })) {
  if (!/\.(cls|twin|bas)$/i.test(f)) continue;
  const text = readFileSync(path.join(unpacked, "Sources", f), "utf8");
  if (/\.cls$/i.test(f)) progIds.add(`${projName}.${path.basename(f).replace(/\.cls$/i, "")}`);
  for (const m of text.matchAll(/ProgId\(\s*"([^"]+)"/gi)) progIds.add(m[1]);
  for (const m of text.matchAll(/^\s*(?:Public\s+|Private\s+)?(?:Class|CoClass)\s+(\w+)/gim)) progIds.add(`${projName}.${m[1]}`);
}
console.log(`project ${projName} (${settings["project.buildType"]}), win32; ProgID candidates: ${JSON.stringify([...progIds])}; dllRegisterAfterBuild in the file: ${JSON.stringify(settings["project.dllRegisterAfterBuild"])}, LocalMachine ${JSON.stringify(settings["project.dllRegisterLocalMachine"])}`);

// -- before, the build with --no-register, after
console.log("registry export before:");
const before = exportAll("before");
const outDir = path.join(work, "out");
mkdirSync(outDir, { recursive: true });
const tb = await runTblaunch(["build", projFile, "--arch", "win32", "--no-register", "--out", outDir, "--json", "--ide", tlExe], { tag: "r" }); // no --timeout (2026-10-18): tblaunch's own limits apply
let tj = null;
try {
  tj = JSON.parse(tb.stdout).runs[0];
} catch {}
console.log(`tblaunch build --no-register: exit ${tb.code}; built ${tj?.built}; buildPath ${tj?.buildPath}; reply ${JSON.stringify(tj?.buildReply)}; log ${JSON.stringify(tj?.buildLog)}; notes ${JSON.stringify(tj?.notes)}${tb.stderr ? `; stderr ${tb.stderr.slice(0, 300)}` : ""}`);
console.log("registry export after:");
const after = exportAll("after");
const left = await processesUnder(copyRoot);
if (left.length) {
  console.log(`LEFT RUNNING under the copy, ended by pid: ${left.map((p) => `${p.pid} ${p.name}`).join(", ")}`);
  await killPids(left.map((p) => p.pid));
}

// -- compare
const protectedTops = new Set(["clsid", "typelib", "interface", "appid", "record", "component categories"]);
const classify = (key) => {
  const low = key.toLowerCase();
  if (low.startsWith("hkey_current_user\\software\\microsoft\\vba") || low.startsWith("hkey_current_user\\software\\microsoft\\office")) return "protected (VBA or Office)";
  const m = /^hkey_current_user\\software\\classes\\(.+)$/i.exec(key);
  if (!m) return "noise";
  const seg = m[1].split("\\");
  let top = seg[0].toLowerCase();
  if (top === "wow6432node" && seg[1]) top = seg[1].toLowerCase();
  if (protectedTops.has(top)) return `protected (Classes\\${top})`;
  if ([...progIds].some((p) => top === p.toLowerCase()) || (projName && top.startsWith(`${projName.toLowerCase()}.`))) return "protected (a ProgID of the project)";
  return "noise";
};
const diffs = [];
for (const k of KEYS) {
  const a = await parseReg(before[k.id]);
  const b = await parseReg(after[k.id]);
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(key);
    const y = b.get(key);
    if (!x) diffs.push({ key, kind: "added", before: null, after: y });
    else if (!y) diffs.push({ key, kind: "removed", before: x, after: null });
    else if (JSON.stringify(x) !== JSON.stringify(y)) diffs.push({ key, kind: "changed", before: x, after: y });
  }
  console.log(`  ${k.key}: ${a.size} keys before, ${b.size} after`);
}
for (const d of diffs) d.category = classify(d.key);
const prot = diffs.filter((d) => d.category !== "noise");
const noise = diffs.filter((d) => d.category === "noise");
console.log(`${diffs.length} key(s) differ: ${prot.length} under what a registration touches, ${noise.length} noise`);
for (const d of prot) console.log(`  PROTECTED ${d.kind} ${d.key} [${d.category}]\n    before ${JSON.stringify(d.before)}\n    after  ${JSON.stringify(d.after)}`);
for (const d of noise.slice(0, 40)) console.log(`  noise ${d.kind} ${d.key}`);
if (noise.length > 40) console.log(`  ... and ${noise.length - 40} more noise key(s)`);
const unchanged = sha1(projFile) === projSha;
console.log(`project file sha1 ${unchanged ? "unchanged" : "CHANGED"}`);
if (values.out) writeFileSync(values.out, JSON.stringify({ beta, exit: tb.code, built: tj?.built, buildPath: tj?.buildPath, progIds: [...progIds], protectedDiffs: prot, noiseKeys: noise.map((d) => [d.kind, d.key]) }, null, 1));
const built = tj?.built && existsSync(tj.built);
console.log(`built file ${built ? "exists" : "does NOT exist"} in the temp folder`);
if (prot.length) {
  console.log("FAILED: STOP. Nothing was deleted, imported or repaired in the registry. The differing keys are above.");
  process.exit(1);
}
console.log(tb.code === 0 && built && unchanged ? "PASSED: with --no-register nothing a registration touches differs." : "NOT CONCLUSIVE: the registry is unchanged, but the build did not complete cleanly (see above).");
process.exit(tb.code === 0 && built && unchanged ? 0 : 2);
