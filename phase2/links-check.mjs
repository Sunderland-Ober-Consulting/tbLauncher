// Linked files (BETA 1064) through tblaunch: impexp's verbs, a project file with a link, and a folder with a .links.
//
//   node phase2/links-check.mjs [--tblaunch <exe>] [--ide <twinBASIC.exe>] [--keep]
//
// A linked file is a project entry that holds the path of a file on disk, not its text. The docs repo's impexp
// (docs `bbded5d0`) exports such a file's text in its place and lists the links in `.links` at the tree's top, and
// its import makes them links again. tblaunch's `export` and `import` are impexp's (contract 2.7), and its folder
// mode leaves `.links` out and packs the folder's copies (Pack.DropIncFile). The cases, on a copy of
// projects/serve1 whose Helper.twin is linked:
//   import        `tblaunch import` of the tree with its .links: exit 0
//   export        `tblaunch export` of that project: exit 0, the same .links and the same text
//   file          `tblaunch compile <the project file>`: a clean compile, so the compiler read the link
//   link-is-read  the linked file broken on disk: the same compile has errors, in Helper.twin
//   differs       `tblaunch import` while the disk copy differs from the tree's: exit 5, nothing written
//   folder        `tblaunch compile <the tree>` with the link still broken: a clean compile (the tree's copy is
//                 packed), and no source named .links
//   folder-import `compile <the tree> --import`: the project written holds the file itself, and no .links
//   missing       the linked file gone: `tblaunch export` of the project is exit 4
//
// tblaunch is started only through runTblaunch (a private desktop leased from the broker, phase2/lib.mjs).
// Exit codes: 0 every case passed, 1 a case failed, 2 the check could not run.

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { LR, installExe, runTblaunch, useTblaunch } from "./lib.mjs";

const { values } = parseArgs({
  options: {
    tblaunch: { type: "string" },
    ide: { type: "string" },
    keep: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});
if (values.help) {
  console.log("usage: node phase2/links-check.mjs [--tblaunch <exe>] [--ide <twinBASIC.exe>] [--keep]\nExit codes: 0 every case passed, 1 a case failed, 2 could not run");
  process.exit(0);
}
if (values.tblaunch) useTblaunch(path.resolve(values.tblaunch));

let ide;
try {
  ide = installExe(values.ide);
} catch (e) {
  console.error(`links-check: ${e.message}`);
  process.exit(2);
}

const work = mkdtempSync(path.join(os.tmpdir(), "lr-links-"));
const tree = path.join(work, "tree"); // the exported form: every file, and .links
const home = path.join(work, "home"); // where the project file is written, and the linked file beside it
const linked = path.join(home, "ext", "Helper.twin");
const project = path.join(home, "Linked.twinproj");
const REL = "Sources/Helper.twin";
const LINKS = `${REL}\t\\ext\\Helper.twin\r\n`;

let failed = 0;
const results = [];
function report(name, problems) {
  results.push({ name, problems });
  if (problems.length) failed++;
  console.log(`${problems.length ? "FAIL" : "ok  "}  ${name}${problems.map((p) => `\n        ${p}`).join("")}`);
}
const tail = (r) => `${r.stdout}${r.stderr}`.trim().split(/\r?\n/).slice(-3).join(" | ");
const lf = (s) => s.replace(/\r\n/g, "\n");

/** A compile with --json: the process's result and runs[0]. */
async function compile(target, more = []) {
  const r = await runTblaunch(["compile", target, "--json", "--ide", ide, ...more], { tag: "lk" });
  let run = null;
  try {
    run = JSON.parse(r.stdout.trim())?.runs?.[0] ?? null;
  } catch {
    // reported by the caller: run stays null
  }
  return { r, run };
}
const clean = (c) => {
  const d = [];
  if (!c.run) return [`standard output is not tblaunch's JSON (exit ${c.r.code}): ${tail(c.r)}`];
  if (c.r.code !== 0) d.push(`exit ${c.r.code}, not 0: ${c.run.message ?? ""} ${(c.run.rows ?? []).slice(0, 2).join(" | ")}`);
  if ((c.run.counts ?? [])[0] !== 0) d.push(`counts ${JSON.stringify(c.run.counts)}`);
  return d;
};

try {
  cpSync(path.join(LR, "projects", "serve1", "src"), tree, { recursive: true });
  const good = readFileSync(path.join(tree, "Sources", "Helper.twin"));
  mkdirSync(path.dirname(linked), { recursive: true });
  writeFileSync(linked, good);
  writeFileSync(path.join(tree, ".links"), LINKS);

  // ---- import: the tree with its .links becomes a project with a link
  {
    const r = await runTblaunch(["import", project, tree], { tag: "lk" });
    const d = [];
    if (r.code !== 0) d.push(`exit ${r.code}, not 0: ${tail(r)}`);
    if (!existsSync(project)) d.push("no project file written");
    else if (readFileSync(project).includes(good.subarray(0, 40))) d.push("the project file holds Helper.twin's text: the file was not linked");
    report("import", d);
  }
  if (!existsSync(project)) throw new Error("no linked project to go on with");

  // ---- export: the same .links and text come back
  {
    const out = path.join(work, "exported");
    const r = await runTblaunch(["export", project, out], { tag: "lk" });
    const d = [];
    if (r.code !== 0) d.push(`exit ${r.code}, not 0: ${tail(r)}`);
    else {
      const links = existsSync(path.join(out, ".links")) ? readFileSync(path.join(out, ".links"), "utf8") : null;
      if (links !== LINKS) d.push(`.links is ${JSON.stringify(links)}, not ${JSON.stringify(LINKS)}`);
      const text = existsSync(path.join(out, "Sources", "Helper.twin")) ? readFileSync(path.join(out, "Sources", "Helper.twin"), "utf8") : null;
      if (text === null || lf(text) !== lf(good.toString("utf8"))) d.push("Sources/Helper.twin is not the linked file's text");
    }
    report("export", d);
  }

  // ---- file: the compiler reads the link
  report("file", clean(await compile(project)));

  // ---- link-is-read: the linked file broken on disk
  writeFileSync(linked, `${good.toString("utf8")}\r\nThis is not twinBASIC (\r\n`);
  {
    const c = await compile(project);
    const d = [];
    if (!c.run) d.push(`standard output is not tblaunch's JSON (exit ${c.r.code}): ${tail(c.r)}`);
    else {
      if (c.r.code !== 1) d.push(`exit ${c.r.code}, not 1`);
      if (!(c.run.rows ?? []).some((row) => /Helper\.twin/.test(row))) d.push(`no row names Helper.twin: ${(c.run.rows ?? []).slice(0, 2).join(" | ")}`);
    }
    report("link-is-read", d);
  }

  // ---- differs: import refuses while the disk copy is not the tree's
  {
    const other = path.join(home, "Second.twinproj");
    const r = await runTblaunch(["import", other, tree], { tag: "lk" });
    const d = [];
    if (r.code !== 5) d.push(`exit ${r.code}, not 5: ${tail(r)}`);
    if (existsSync(other)) d.push("a project file was written");
    report("differs", d);
  }

  // ---- folder: the tree's own copy is packed, and .links is no source
  {
    const c = await compile(tree);
    const d = clean(c);
    const named = (c.run?.sources ?? []).filter((s) => /\.links$/i.test(s));
    if (named.length) d.push(`a source is ${named[0]}`);
    report("folder", d);
  }

  // ---- folder-import: what --import writes holds the file, and no .links
  {
    const c = await compile(tree, ["--import", "--overwrite"]);
    const d = clean(c);
    const written = path.join(work, "tree.twinproj");
    if (!existsSync(written)) d.push("no tree.twinproj written beside the folder");
    else {
      const out = path.join(work, "reexported");
      const r = await runTblaunch(["export", written, out], { tag: "lk" });
      if (r.code !== 0) d.push(`export of it: exit ${r.code}: ${tail(r)}`);
      else {
        if (readdirSync(out).some((n) => n.toLowerCase() === ".links")) d.push("the project holds a .links");
        const p = path.join(out, "Sources", "Helper.twin");
        if (!existsSync(p) || lf(readFileSync(p, "utf8")) !== lf(good.toString("utf8"))) d.push("Sources/Helper.twin is not the folder's copy");
      }
    }
    report("folder-import", d);
  }

  // ---- missing: a link that names no file
  rmSync(linked);
  {
    const r = await runTblaunch(["export", project, path.join(work, "exported-missing")], { tag: "lk" });
    report("missing", r.code === 4 ? [] : [`exit ${r.code}, not 4: ${tail(r)}`]);
  }
} catch (e) {
  console.error(`links-check: ${e.stack ?? e.message}`);
  if (!values.keep) rmSync(work, { recursive: true, force: true });
  process.exit(2);
}

if (values.keep) console.log(`kept: ${work}`);
else rmSync(work, { recursive: true, force: true });
console.log(`links-check: ${results.length - failed} of ${results.length} cases passed`);
process.exit(failed ? 1 : 0);
