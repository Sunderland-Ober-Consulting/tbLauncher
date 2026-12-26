// The install check: what build.mjs asks before it installs tblaunch into out/launcher/, and the record it writes
// after (out/launcher/installed.json). The owner's rule (2026-10-18; CONTRACT.md section 9): every install bumps
// tblaunch's version when the sources changed and adds a CHANGELOG.md section. An install is refused unless
//
//   a. src/launcher/, and the files of this repository its tBLaunch.json includes (src/shared/...), have no
//      uncommitted changes, tracked or untracked, so that the installed build always matches a commit. A file from a
//      submodule (modules/tbIDEAutomation/...) is checked by its submodule's path: no changes in it, and at the commit
//      this repository records. installed.json records each such submodule's commit (moduleCommits);
//   b. the version differs from the last install's when the sources differ from that install's. The sources are
//      every file of src/launcher/ but the .md files (notes and the changelog, which no exe is built from; an .md file in
//      a Resources folder, the project's or an embedded package's, is a source: the usage text is one) and every
//      file tBLaunch.json includes, the docs repository's among them, compared by content (sha1); installed.json
//      records each. With no installed.json (the first install under the rule) b is skipped, and the check says so;
//   c. CHANGELOG.md's newest heading is `## <TBLAUNCH_VERSION> (contract <CONTRACT_VERSION>), <yyyy-mm-dd>`, and
//      TBLAUNCH_VERSION is `<CONTRACT_VERSION>.<n>`;
//   d. Settings' version is <contract>.<n>.0.0 with no auto-increment (absent or "None"), so the exe's file version is
//      the version and a rebuild of the same sources gives the same one.
//
// An included file of the docs repository that has uncommitted changes there is not a refusal: its content is in
// the record, and the check names it. Everything here reads; only writeInstalled writes, and only the file it is
// given. `node build.mjs --check-install` prints checkInstall's lines and writes nothing.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DOCS } from "./docs-root.mjs";
import { readIncludes } from "./tblaunch-json.mjs";

export const RECORD = "installed.json";

const sha1 = (buf) => createHash("sha1").update(buf).digest("hex");
// A source file's hash, with each CRLF read as LF: git gives each checkout the line ends its settings ask for (one
// checkout's ChildErr.twin has LF, another's CRLF), and the packed project gets CRLF either way, so the same commit
// is the same sources in every checkout.
const sourceHash = (buf) => sha1(Buffer.from(buf.toString("latin1").replaceAll("\r\n", "\n"), "latin1"));

function git(cwd, args) {
  try {
    return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

function walk(dir, base, out) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, base, out);
    else out.push(path.relative(base, abs).split(path.sep).join("/"));
  }
  return out;
}

/** Whether Rel (relative to src/launcher, / between folders) is in the project's Resources folder or an embedded
 * package's: the exe is built from those, so an .md file there is a source (the usage text, Resources/HELP/usage.md). */
export function inResources(rel) {
  return /^(packages\/[^/]+\/)?resources\//i.test(rel);
}

/** The value of a `Public Const <name> As <type> = <value>` in a .twin text, or null. */
function constOf(text, name) {
  const m = new RegExp(`^\\s*Public\\s+Const\\s+${name}\\s+As\\s+\\w+\\s*=\\s*("([^"]*)"|\\d+)`, "mi").exec(text);
  if (!m) return null;
  return m[2] ?? Number(m[1]);
}

/**
 * Reads everything the check decides on. `root` is the tbLauncher checkout (build.mjs's folder).
 *
 * @param {string} root
 */
export function readState(root) {
  const src = path.join(root, "src", "launcher");
  const harness = readFileSync(path.join(src, "Sources", "Harness.twin"), "utf8");
  const version = constOf(harness, "TBLAUNCH_VERSION");
  const contract = constOf(harness, "CONTRACT_VERSION");
  const settings = JSON.parse(readFileSync(path.join(src, "Settings"), "utf8").replace(/^\u{FEFF}/u, ""));
  const changelogFile = path.join(src, "CHANGELOG.md");
  const heading = existsSync(changelogFile) ? (/^## .*$/m.exec(readFileSync(changelogFile, "utf8"))?.[0].trim() ?? null) : null;
  const includes = readIncludes(src);
  const sources = {};
  for (const rel of walk(src, src, []).sort()) {
    if (/\.md$/i.test(rel) && !inResources(rel)) continue;
    sources[rel] = sourceHash(readFileSync(path.join(src, rel)));
  }
  const ownIncludes = [];
  const docsIncludes = [];
  for (const { input, dest } of includes) {
    const from = path.relative(root, input).split(path.sep).join("/");
    sources[`include:${dest}`] = sourceHash(readFileSync(input));
    (from.startsWith("../") ? docsIncludes : ownIncludes).push({ from, dest, input });
  }
  const sourcesHash = sha1(
    Object.keys(sources)
      .sort()
      .map((k) => `${k}\0${sources[k]}\n`)
      .join(""),
  );
  // a: this repository's uncommitted changes in src/launcher and the files it includes from this repository. A file
  // from a submodule (modules/<name>/..., the IDE automation library) is checked by its submodule's own path: git
  // says nothing about a path inside a submodule, and the submodule's path shows both changes in it and a commit
  // other than the one this repository records.
  const modules = [...new Set(ownIncludes.map((i) => /^modules\/[^/]+(?=\/)/.exec(i.from)?.[0]).filter(Boolean))].sort();
  const ownPaths = ["src/launcher", ...ownIncludes.filter((i) => !/^modules\//.test(i.from)).map((i) => i.from), ...modules];
  const status = git(root, ["status", "--porcelain", "--untracked-files=all", "--", ...ownPaths]);
  const moduleCommits = Object.fromEntries(modules.map((m) => [m, git(path.join(root, m), ["rev-parse", "HEAD"])]));
  const docsRoot = DOCS;
  const docsCommit = git(docsRoot, ["rev-parse", "HEAD"]);
  let docsDirty = [];
  if (docsCommit && docsIncludes.length) {
    const s = git(docsRoot, ["status", "--porcelain", "--untracked-files=all", "--", ...docsIncludes.map((i) => path.relative(docsRoot, i.input).split(path.sep).join("/"))]);
    docsDirty = s ? s.split(/\r?\n/).filter(Boolean) : [];
  }
  return {
    version,
    contract,
    settingsVersion: {
      major: settings["project.versionMajor"],
      minor: settings["project.versionMinor"],
      build: settings["project.versionBuild"],
      revision: settings["project.versionRevision"],
      autoIncrement: settings["project.versionAutoIncrement"],
    },
    heading,
    commit: git(root, ["rev-parse", "HEAD"]),
    dirty: status === null ? null : status.split(/\r?\n/).filter(Boolean),
    moduleCommits,
    docsCommit,
    docsDirty,
    includes: [...ownIncludes, ...docsIncludes].map(({ from, dest }) => ({ from, dest, sha1: sources[`include:${dest}`] })),
    sources,
    sourcesHash,
  };
}

/** The last install's record in `dir` (out/launcher/), or null when there is none. Throws when it cannot be read. */
export function readRecord(dir) {
  const f = path.join(dir, RECORD);
  if (!existsSync(f)) return null;
  try {
    return JSON.parse(readFileSync(f, "utf8"));
  } catch (e) {
    throw new Error(`${f} cannot be read: ${e.message}`);
  }
}

/**
 * Decides an install from the state and the last record: { ok, lines, refusals }. `lines` say what was found, one
 * per rule; `refusals` are the reasons, empty when the install may go ahead.
 */
export function decide(state, record) {
  const lines = [];
  const refusals = [];
  const refuse = (rule, why) => {
    refusals.push(`${rule}. ${why}`);
    lines.push(`  ${rule}. REFUSED: ${why}`);
  };
  const v = state.version;
  lines.push(`install check: tblaunch ${v ?? "?"} (contract ${state.contract ?? "?"}), tbLauncher ${state.commit?.slice(0, 8) ?? "?"}, sources ${state.sourcesHash.slice(0, 8)}`);
  // a
  if (state.dirty === null) refuse("a", "git cannot read this checkout's status");
  else if (state.dirty.length) {
    const shown = state.dirty.slice(0, 10).join("; ") + (state.dirty.length > 10 ? `; ... ${state.dirty.length - 10} more` : "");
    refuse("a", `src/launcher (or a file of this repository it includes) has uncommitted changes, so the build would match no commit: ${shown}. Commit them first.`);
  } else lines.push("  a. ok: src/launcher and the files of this repository it includes have no uncommitted changes");
  if (state.docsDirty.length) lines.push(`     note: included files with uncommitted changes in the docs repository (recorded by content): ${state.docsDirty.join("; ")}`);
  // b
  if (!record) {
    lines.push(`  b. skipped: no ${RECORD} in out/launcher (the first install under the rule)`);
  } else {
    const changed = Object.keys({ ...record.sources, ...state.sources })
      .filter((k) => record.sources?.[k] !== state.sources[k])
      .sort();
    if (record.sourcesHash === state.sourcesHash) {
      lines.push(`  b. ok: the sources are the last install's (${record.version}, tbLauncher ${record.commit?.slice(0, 8)})`);
    } else if (record.version === v) {
      const shown = changed.slice(0, 10).join(", ") + (changed.length > 10 ? `, ... ${changed.length - 10} more` : "");
      refuse("b", `the sources differ from the last install's (${record.version}, tbLauncher ${record.commit?.slice(0, 8)}) in ${changed.length} file(s) (${shown}), and the version is still ${v}. Bump TBLAUNCH_VERSION, Settings' version and add a CHANGELOG.md section.`);
    } else {
      lines.push(`  b. ok: the sources differ from the last install's in ${changed.length} file(s), and the version moves from ${record.version} to ${v}`);
    }
  }
  // c
  const vm = typeof v === "string" ? /^(\d+)\.(\d+)$/.exec(v) : null;
  if (!vm) refuse("c", `Harness.twin's TBLAUNCH_VERSION is ${JSON.stringify(v)}, not "<contract>.<n>"`);
  else if (Number(vm[1]) !== state.contract) refuse("c", `TBLAUNCH_VERSION ${v} does not start with CONTRACT_VERSION ${state.contract}`);
  else {
    const want = new RegExp(`^## ${vm[1]}\\.${vm[2]} \\(contract ${state.contract}\\), \\d{4}-\\d{2}-\\d{2}$`);
    if (!state.heading) refuse("c", "src/launcher/CHANGELOG.md has no section (a line starting `## `)");
    else if (!want.test(state.heading)) refuse("c", `CHANGELOG.md's newest heading is "${state.heading}", not "## ${v} (contract ${state.contract}), <yyyy-mm-dd>". Add the section for ${v}.`);
    else lines.push(`  c. ok: CHANGELOG.md's newest heading is "${state.heading}"`);
  }
  // d
  const s = state.settingsVersion;
  const sv = `${s.major}.${s.minor}.${s.build}.${s.revision}`;
  if (vm && (s.major !== Number(vm[1]) || s.minor !== Number(vm[2]) || s.build !== 0 || s.revision !== 0)) {
    refuse("d", `Settings' version is ${sv}, not ${v}.0.0 (project.versionMajor, versionMinor, versionBuild, versionRevision)`);
  } else if (s.autoIncrement !== undefined && s.autoIncrement !== "None") {
    refuse("d", `Settings' project.versionAutoIncrement is ${JSON.stringify(s.autoIncrement)}: it must be absent or "None"`);
  } else if (vm) lines.push(`  d. ok: Settings' version is ${sv}, no auto-increment`);
  lines.push(refusals.length ? `install check: refused (${refusals.length} rule(s)); nothing written` : "install check: the install may go ahead");
  return { ok: refusals.length === 0, lines, refusals };
}

/** The whole check: the state, the last record in `installDir`, the decision. */
export function checkInstall(root, installDir) {
  const state = readState(root);
  const record = readRecord(installDir);
  return { state, record, ...decide(state, record) };
}

/** Whether two states are the same sources and commit: build.mjs compares the state after the builds with the one
 * before, so that nothing changed while it built. */
export function sameSources(a, b) {
  return a.sourcesHash === b.sourcesHash && a.commit === b.commit && (b.dirty?.length ?? 1) === 0;
}

/** Writes the record of an install: `files` maps each installed file's name to its path. */
export function writeInstalled(installDir, state, files, ide) {
  const record = {
    version: state.version,
    contract: state.contract,
    date: new Date().toISOString().slice(0, 10),
    commit: state.commit,
    moduleCommits: state.moduleCommits,
    docsCommit: state.docsCommit,
    docsDirty: state.docsDirty,
    ide,
    files: Object.fromEntries(Object.entries(files).map(([name, p]) => [name, sha1(readFileSync(p))])),
    sourcesHash: state.sourcesHash,
    includes: state.includes,
    sources: state.sources,
  };
  writeFileSync(path.join(installDir, RECORD), `${JSON.stringify(record, null, "\t")}\n`);
  return record;
}
