// Liveness R7 (plan/PLAN-liveness.md section 4): how an LLVM build's progress events are spaced, from the traces of
// settle-loop.mjs --cmd build --llvm (tblaunch's trace line "build progress percent10=<n>", from contract 37's sources
// on). For each group of traces (the file name up to "-L<lanes>-run<NN>"), and in all:
//   first  doBuild sent -> the first progress event
//   gap    the longest time between two progress events of one build
//   tail   the last progress event -> the build's end (the doBuild reply, else the last traced line)
//   build  doBuild sent -> the build's end
//   events progress events per build
// as count, median, 90th percentile and maximum, in ms. A trace with doBuild and no progress event is counted under
// "none" and listed: an LLVM build that reported nothing, or one that was not an LLVM build.
//
//   node experiments/r7-llvm/progress.mjs <trace folder> [--json <file>]
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [dir, ...rest] = process.argv.slice(2);
if (!dir) {
  console.error("usage: progress.mjs <trace folder> [--json <file>]");
  process.exit(2);
}
const jsonOut = rest[0] === "--json" ? rest[1] : null;

// the time is right-aligned: "   2465.645 tx debugger doBuild"
const LINE = /^\s*(\d+(?:\.\d+)?) (.*)$/;
function readTrace(text) {
  let start = null;
  let end = null;
  let last = null;
  const events = [];
  for (const raw of text.split(/\r?\n/)) {
    const m = LINE.exec(raw);
    if (!m) continue;
    const t = Number(m[1]);
    const s = m[2];
    last = t;
    if (s === "tx debugger doBuild") start = t;
    else if (start !== null && s.startsWith("build progress percent10=")) events.push({ t, p: s.slice(25) });
    else if (start !== null && end === null && s.startsWith("rx debugger doBuild reply")) end = t;
  }
  if (start === null) return null;
  const stop = end ?? last;
  let gap = 0;
  for (let i = 1; i < events.length; i++) gap = Math.max(gap, events[i].t - events[i - 1].t);
  return {
    events: events.length,
    first: events.length ? events[0].t - start : null,
    gap: events.length > 1 ? gap : null,
    tail: events.length ? stop - events.at(-1).t : null,
    build: stop - start,
    replied: end !== null,
  };
}

const q = (xs, f) => {
  const s = xs.filter((x) => x !== null).sort((a, b) => a - b);
  if (!s.length) return null;
  return Math.round(s[Math.min(s.length - 1, Math.floor(f * s.length))]);
};
const stats = (xs) => {
  const v = xs.filter((x) => x !== null);
  return v.length ? { n: v.length, median: q(v, 0.5), p90: q(v, 0.9), max: Math.round(Math.max(...v)) } : { n: 0 };
};
const KEYS = ["first", "gap", "tail", "build", "events"];

const groups = {};
const none = [];
for (const f of readdirSync(dir).filter((x) => x.endsWith(".txt")).sort()) {
  const r = readTrace(readFileSync(path.join(dir, f), "utf8"));
  if (!r) continue;
  const g = f.replace(/^(FAIL|VPROBE)-/, "").replace(/-L\d+-run\d+\.txt$/, "");
  if (!r.events) none.push(`${f} (build ${Math.round(r.build)} ms, ${r.replied ? "replied" : "no reply"})`);
  (groups[g] ??= []).push(r);
  (groups["(all)"] ??= []).push(r);
}
const out = {};
for (const [g, rs] of Object.entries(groups)) {
  out[g] = { runs: rs.length, noReply: rs.filter((r) => !r.replied).length };
  for (const k of KEYS) out[g][k] = stats(rs.map((r) => r[k]));
}
for (const [g, o] of Object.entries(out)) {
  console.log(`${g}: ${o.runs} build(s), ${o.noReply} with no doBuild reply`);
  for (const k of KEYS) {
    const s = o[k];
    console.log(`  ${k.padEnd(6)} ${s.n ? `n=${s.n} median ${s.median} p90 ${s.p90} max ${s.max}` : "none"}`);
  }
}
console.log(`no progress event: ${none.length ? none.join("; ") : "none"}`);
if (jsonOut) writeFileSync(jsonOut, `${JSON.stringify({ groups: out, none }, null, 2)}\n`);
