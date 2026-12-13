// Native parity step 3: `tblaunch run --raw` (contract version 10), against `tbrun --raw`.
//
//   LR_PREFIX=lr-r45a node phase3/np3-raw-check.mjs [--tblaunch <exe>] [--ide <twinBASIC.exe>] [--arch win32|win64]
//                                                  [--only <regex>] [--no-tbrun] [--out <json>]
//
// One probe project (phase3/np3-probe, a [RunAfterBuild] Sub whose case the check picks by editing its WHICH constant) is
// run once per case and architecture by tblaunch run --raw (text), tblaunch run --raw --json and tbrun --raw, all on a copy
// of the same tree, on both architectures unless --arch says one. The cases:
//   1 entries: a plain line; `Debug.Print "a";` then `Debug.Print "b"` (one entry, one stamp); the same in three parts; an
//     embedded vbCrLf (one stamp, the other lines bare); an empty Debug.Print (a stamp and nothing); a text that ends with
//     vbCrLf (a bare empty line after it); Debug.Cls first;
//   2 Debug.Cls in the middle, a pause of 1.2 s, then two lines. The plan expected the first line to take the Debug.Cls's
//     stamp (the empty entry the page adds at a clear absorbing the next text); the page does not do that: it tells its open
//     entry by the entry's index, and the entry the clear adds is index 0, which is false. So the first line has the stamp of
//     its own event, the same as the second's, and the check says so (tbrun's lines are the evidence, read from the page);
//   3 a line left open (`Debug.Print "open";`), then Debug.Cls and a line: the page's open entry survives the clear, and the
//     text up to its CR LF goes into an entry that no longer exists, so tbrun's console (and its capture, with or without
//     --raw) lacks that line and tblaunch's has it. A page defect outside --raw; the check passes when tbrun's lines are
//     tblaunch's with some left out, and says how many.
// The checks: tblaunch and tbrun print the same lines once every stamp is replaced by T (exit codes equal); every stamp
// matches HH:MM:SS.mmm and lies in the minutes the run took; the stamps do not go back; the lines the plan lists are
// stamped or bare as the page's rules say; --json holds run.output unstamped and run.raw, which is run.output with the stamps
// in front of the first line of each entry; the text output with its stamps stripped is run.output.
//
// tblaunch is started only through runTblaunch (private desktop, a job) on a private copy of the install; tbrun starts its own
// IDE on its own private desktop. Exit 0 every check passed, 1 one failed, 2 the harness failed.

import { spawn } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, LR, installExe, makeCopy, runTblaunch, useTblaunch } from "../phase2/lib.mjs";

const { values } = parseArgs({
  options: {
    tblaunch: { type: "string" },
    ide: { type: "string" },
    arch: { type: "string" },
    only: { type: "string" },
    "no-tbrun": { type: "boolean", default: false },
    out: { type: "string" },
    help: { type: "boolean", short: "h", default: false },
  },
});
if (values.help) {
  console.log(
    "usage: node phase3/np3-raw-check.mjs [--tblaunch <exe>] [--ide <twinBASIC.exe>] [--arch win32|win64] [--only <regex>] [--no-tbrun] [--out <json>]\nExit codes: 0 every check passed, 1 one failed, 2 the harness failed",
  );
  process.exit(0);
}
if (values.arch && values.arch !== "win32" && values.arch !== "win64") {
  console.error("np3-raw-check: --arch is win32 or win64");
  process.exit(2);
}
if (values.tblaunch) useTblaunch(path.resolve(values.tblaunch));
const PFX = process.env.LR_PREFIX ?? "lr-np3";
const work = path.join(os.tmpdir(), `${PFX}-np3-check`);
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const probe = path.join(LR, "phase3", "np3-probe");
const ide = makeCopy(installExe(values.ide), `${PFX}-np3-ide`);
const only = values.only ? new RegExp(values.only, "i") : null;
const archs = values.arch ? [values.arch] : ["win32", "win64"];
const results = [];
let failures = 0;

function check(name, ok, detail = "") {
  if (!ok) failures++;
  results.push({ name, ok, detail });
  console.log(`${ok ? "ok    " : "FAIL  "}${name}${detail ? `  -- ${detail}` : ""}`);
}

const STAMP = /^(\d\d):(\d\d):(\d\d)\.(\d{3})$/;
const STAMP_AT_START = /^(\d\d:\d\d:\d\d\.\d{3})(?= |$)/;
const ms = (s) => {
  const m = STAMP.exec(s);
  return m ? ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]) : NaN;
};
const dayMs = (d) => ((d.getHours() * 60 + d.getMinutes()) * 60 + d.getSeconds()) * 1000 + d.getMilliseconds();
const lines = (text) => {
  const l = text.split(/\r?\n/);
  if (l.length && l[l.length - 1] === "") l.pop();
  return l;
};
/** A printed line as { stamp, text }: the stamp is "" for a line without one. */
const split = (l) => {
  const m = STAMP_AT_START.exec(l);
  return m ? { stamp: m[1], text: l.slice(m[1].length + 1) } : { stamp: "", text: l };
};

const probeModule = readFileSync(path.join(probe, "Sources", "ProbeMod.twin"), "utf8");
/** A copy of the probe tree for case `which`; the module is written with CRLF line ends, as the other probes are. */
function variant(which) {
  const dir = path.join(work, `tree-${which}`);
  cpSync(probe, dir, { recursive: true });
  const text = probeModule.replace(/(Private Const WHICH As Long = )1/, `$1${which}`).replace(/\r?\n/g, "\r\n");
  writeFileSync(path.join(dir, "Sources", "ProbeMod.twin"), text, "utf8");
  return dir;
}

let seq = 0;
async function tl(tree, arch, extra) {
  const id = seq++;
  const out = path.join(work, `out-${id}`);
  mkdirSync(out, { recursive: true });
  const t0 = new Date();
  const r = await runTblaunch(["run", tree, "--arch", arch, "--ide", ide, "--out", out, "--no-register", ...extra], { tag: `np3-${id}` });
  const t1 = new Date();
  let json = null;
  if (extra.includes("--json")) {
    try {
      json = JSON.parse(r.stdout).runs[0];
    } catch {
      /* a refusal prints no JSON */
    }
  }
  return { code: r.code, stdout: r.stdout, stderr: r.stderr, json, t0, t1 };
}

function tbrun(tree, arch) {
  return new Promise((resolve) => {
    const t0 = new Date();
    const p = spawn(process.execPath, [path.join(DOCS, "scripts", "tbrun.mjs"), tree, "--arch", arch, "--raw"], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => {
      out += d;
    });
    p.stderr.on("data", (d) => {
      err += d;
    });
    p.on("close", (code) => resolve({ code, stdout: out, stderr: err, t0, t1: new Date() }));
  });
}

const CASES = [
  { which: 1, name: "entries" },
  { which: 2, name: "Debug.Cls in the middle" },
  { which: 3, name: "an open line, then Debug.Cls" },
];
// What case 1 prints, as the page's rules give it: [text, stamped]
const ENTRIES = [
  ["plain", true],
  ["ab", true],
  ["xyz", true],
  ["line1", true],
  ["line2", false],
  ["line3", false],
  ["", true],
  ["after-empty", true],
  ["ends-with-crlf", true],
  ["", false],
  ["last", true],
];

for (const arch of archs) {
  for (const c of CASES) {
    const label = `${arch} case ${c.which} (${c.name})`;
    if (only && !only.test(label)) continue;
    const tree = variant(c.which);
    const [mine, json, plain, theirs] = await Promise.all([tl(tree, arch, ["--raw"]), tl(tree, arch, ["--raw", "--json"]), tl(tree, arch, ["--json"]), values["no-tbrun"] ? null : tbrun(tree, arch)]);
    console.log(`-- ${label}: tblaunch exit ${mine.code}, json exit ${json.code}${theirs ? `, tbrun exit ${theirs.code}` : ""}`);
    const mineLines = lines(mine.stdout);
    const run = json.json?.run;
    check(`${label}: --json has run.output and run.raw of the same length`, !!run && Array.isArray(run.raw) && run.raw.length === run.output.length, run ? `${run.output?.length} / ${run.raw?.length}` : `exit ${json.code} ${json.stderr.trim().slice(0, 160)}`);
    const parts = mineLines.map(split);
    // the text output, stamps stripped, is run.output; the stamps are as the lines say
    if (run && Array.isArray(run.raw)) {
      check(`${label}: the text output without its stamps is run.output`, JSON.stringify(parts.map((p) => p.text)) === JSON.stringify(run.output), `${JSON.stringify(parts.map((p) => p.text))} / ${JSON.stringify(run.output)}`);
      check(`${label}: run.raw is run.output with a stamp and a space in front of some lines`, run.raw.every((l, i) => split(l).text === run.output[i]), "");
      const plainRun = plain.json?.run;
      check(`${label}: run.output is the same without --raw, which has no run.raw`, !!plainRun && JSON.stringify(plainRun.output) === JSON.stringify(run.output) && !("raw" in plainRun), plainRun ? `${JSON.stringify(plainRun.output)} / ${JSON.stringify(run.output)}` : `exit ${plain.code}`);
    }
    // the stamps: the pattern, the minutes of the run, no going back
    const stamps = parts.filter((p) => p.stamp).map((p) => p.stamp);
    check(`${label}: ${stamps.length} stamp(s), each HH:MM:SS.mmm`, stamps.length > 0 && stamps.every((s) => STAMP.test(s)), stamps.join(" "));
    const lo = dayMs(mine.t0) - 3000;
    const hi = dayMs(mine.t1) + 3000;
    check(`${label}: each stamp lies in the time the run took (+-3 s)`, stamps.every((s) => ms(s) >= lo && ms(s) <= hi), `${stamps.join(" ")}; the run took ${lo + 3000}..${hi - 3000} ms of the day`);
    check(`${label}: the stamps do not go back`, stamps.every((s, i) => i === 0 || ms(s) >= ms(stamps[i - 1])), stamps.join(" "));
    if (theirs) {
      check(`${label}: tblaunch and tbrun exit alike`, mine.code === theirs.code, `tblaunch ${mine.code}, tbrun ${theirs.code}`);
      const norm = (l) => l.replace(STAMP_AT_START, "T");
      const a = lines(mine.stdout).map(norm);
      const b = lines(theirs.stdout).map(norm);
      if (c.which === 3) {
        // the lines of tbrun, in order, among tblaunch's: the page lost the ones that went into the vanished entry
        let k = 0;
        for (const l of a) if (k < b.length && l === b[k]) k++;
        check(`${label}: tbrun's lines are tblaunch's with ${a.length - b.length} left out (the text the page's open entry took when the console was cleared)`, k === b.length && a.length - b.length <= 1, `tblaunch ${JSON.stringify(a)}; tbrun ${JSON.stringify(b)}`);
      } else {
        check(`${label}: tblaunch --raw prints what tbrun --raw prints, every stamp as T`, JSON.stringify(a) === JSON.stringify(b), `tblaunch ${JSON.stringify(a)}; tbrun ${JSON.stringify(b)}`);
      }
      const tp = lines(theirs.stdout).map(split);
      const tstamps = tp.filter((p) => p.stamp).map((p) => p.stamp);
      check(`${label}: tbrun's stamps are in its run's time too (the harness is sound)`, tstamps.length > 0 && tstamps.every((s) => ms(s) >= dayMs(theirs.t0) - 3000 && ms(s) <= dayMs(theirs.t1) + 3000), tstamps.join(" "));
    }
    if (c.which === 1) {
      const got = parts.map((p) => [p.text, !!p.stamp]);
      check(`${label}: the lines and which of them are stamped follow the page's rules`, JSON.stringify(got) === JSON.stringify(ENTRIES), JSON.stringify(got));
    }
    if (c.which === 2) {
      const got = parts.map((p) => [p.text, !!p.stamp]);
      check(`${label}: two stamped lines, first and second`, JSON.stringify(got) === JSON.stringify([["first", true], ["second", true]]), JSON.stringify(got));
      if (parts.length === 2 && parts[0].stamp && parts[1].stamp) {
        const d = ms(parts[1].stamp) - ms(parts[0].stamp);
        check(`${label}: the first line has its own event's stamp, not the Debug.Cls's (the two are ${d} ms apart, the pause was 1200 ms)`, d >= 0 && d < 500, `${parts[0].stamp} ${parts[1].stamp}`);
      }
      if (theirs) {
        const tp = lines(theirs.stdout).map(split);
        if (tp.length === 2 && tp[0].stamp && tp[1].stamp) {
          const d = ms(tp[1].stamp) - ms(tp[0].stamp);
          check(`${label}: tbrun's two stamps are ${d} ms apart too`, d >= 0 && d < 500, `${tp[0].stamp} ${tp[1].stamp}`);
        }
      }
    }
  }
}

console.log(`np3-raw-check: ${results.length} checks, ${failures} failed`);
if (values.out) writeFileSync(path.resolve(LR, values.out), `${JSON.stringify({ archs, results }, null, 1)}\n`, "utf8");
rmSync(work, { recursive: true, force: true });
process.exit(failures ? 1 : 0);
