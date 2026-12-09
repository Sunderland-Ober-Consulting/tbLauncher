// r58a: reads settle-loop.mjs's traces and answers, per group (<cmd>-<arch>-L<lanes>):
//   - the late publishes: how long after "compile done" the last one came, and how many came after the 150 ms window
//     ("tprobe missed");
//   - the compiler's threads: at each snapshot, how many were not waiting (state 5), and which states they were in;
//   - the rule "settle once every compiler thread is waiting and nothing is unread" (idle): a snapshot taken BEFORE
//     the run's last publish that is idle is a false idle (the rule would have settled early); one with every thread
//     waiting but bytes unread on a channel is the case the unread check is there for; a run whose snapshots after the
//     last publish are never idle is one the rule would not settle (a thread that never rests).
//
//   node experiments/r58a/analyze.mjs <trace-dir> [--json <file>]
//
// Exit 0 always when the traces were read; 2 on a usage error.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const dir = args[0];
if (!dir) {
  console.error("usage: analyze.mjs <trace-dir> [--json <file>]");
  process.exit(2);
}
const jsonAt = args.indexOf("--json");
const jsonOut = jsonAt > 0 ? args[jsonAt + 1] : null;

const LINE = /^\s*(\d+)\.(\d{3}) (.*)$/;
const SNAP = /^tprobe (\S+) pid=\d+ q=(\d+)us (?:threads=(\d+) notWaiting=(\d+) (?:unread ([^|]*))?\|(.*)|gone)$/;
// "unread root=0+0 fs=0+0 language=0+0 debugger=0+0": socket bytes + bytes received and not handled, per channel
const unreadOf = (s) => (s ?? "").trim().split(/\s+/).filter(Boolean).reduce((n, kv) => n + (kv.split("=")[1] ?? "-").split("+").reduce((a, x) => a + (/^\d+$/.test(x) ? Number(x) : 0), 0), 0);

function readRun(file) {
  const ev = [];
  for (const raw of readFileSync(file, "utf8").split("\n")) {
    const m = LINE.exec(raw);
    if (m) ev.push({ t: Number(m[1]) + Number(m[2]) / 1000, text: m[3] });
  }
  const done = ev.find((e) => e.text.startsWith("track compile done"));
  if (!done) return { file, noDone: true };
  const pubs = ev.filter((e) => e.text.startsWith("track publishDiagnostics") && e.t >= done.t && e !== done);
  // the publishes read after "done" (the done line follows the publish that completed the compile)
  const after = pubs.filter((e) => ev.indexOf(e) > ev.indexOf(done));
  const lastPub = after.length ? after[after.length - 1].t : null;
  const missedLine = ev.find((e) => e.text.startsWith("tprobe missed "));
  const missed = missedLine ? Number(/missed (\d+)/.exec(missedLine.text)[1]) : null;
  const snaps = [];
  for (const e of ev) {
    const m = SNAP.exec(e.text);
    if (!m) continue;
    if (!m[3]) {
      snaps.push({ label: m[1], at: e.t - done.t, gone: true });
      continue;
    }
    const threads = m[6].trim().split(/\s+/).map((s) => {
      const [tid, sw, cs, cpu] = s.split(":");
      const [state, wait] = sw.split("/").map(Number);
      return { tid: Number(tid), state, wait, cs: Number(cs), cpu: Number(cpu) };
    });
    snaps.push({ label: m[1], at: e.t - done.t, t: e.t, q: Number(m[2]), n: Number(m[3]), notWaiting: Number(m[4]), unread: unreadOf(m[5]), idle: Number(m[4]) === 0 && unreadOf(m[5]) === 0, states: threads.filter((x) => x.state !== 5).map((x) => x.state), threads });
  }
  const before = lastPub === null ? [] : snaps.filter((s) => !s.gone && s.t < lastPub);
  const falseIdle = before
    .filter((s) => s.idle)
    .map((s) => ({ label: s.label, at: +s.at.toFixed(3) }));
  // all threads waiting while a publish was still unread: the case the unread check is there for
  const waitingWithUnread = before.filter((s) => s.notWaiting === 0 && s.unread > 0).length;
  const afterLast = snaps.filter((s) => !s.gone && (lastPub === null || s.t > lastPub));
  const firstIdle = afterLast.find((s) => s.idle);
  return {
    file: path.basename(file),
    late: after.length,
    lastGapMs: lastPub === null ? null : +(lastPub - done.t).toFixed(3),
    missed,
    falseIdle,
    waitingWithUnread,
    // the rule's settle point: the first all-waiting snapshot after the last publish, from "done"
    idleAtMs: firstIdle ? +firstIdle.at.toFixed(3) : null,
    neverIdle: afterLast.length > 0 && !firstIdle,
    snaps: snaps.map((s) => ({ label: s.label, at: +s.at.toFixed(3), notWaiting: s.notWaiting, unread: s.unread, idle: s.idle, states: s.states, q: s.q, gone: s.gone || undefined })),
  };
}

const groups = new Map();
for (const f of readdirSync(dir).filter((f) => f.endsWith(".txt")).sort()) {
  const key = f.replace(/-run\d+\.txt$/, "");
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(readRun(path.join(dir, f)));
}

const q = (xs, p) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
const out = {};
for (const [key, runs] of groups) {
  const ok = runs.filter((r) => !r.noDone);
  const gaps = ok.map((r) => r.lastGapMs).filter((x) => x !== null);
  const labels = [...new Set(ok.flatMap((r) => r.snaps.map((s) => s.label)))];
  const byLabel = {};
  for (const l of labels) {
    const ss = ok.flatMap((r) => r.snaps.filter((s) => s.label === l && !s.gone));
    const hist = {};
    for (const s of ss) for (const st of s.states) hist[st] = (hist[st] ?? 0) + 1;
    byLabel[l] = { snaps: ss.length, allWaiting: ss.filter((s) => s.notWaiting === 0).length, idle: ss.filter((s) => s.idle).length, notWaitingStates: hist, medianQueryUs: q(ss.map((s) => s.q), 0.5) };
  }
  const g = {
    runs: runs.length,
    noDone: runs.length - ok.length,
    withLate: ok.filter((r) => r.late > 0).length,
    lastGapMs: { median: q(gaps, 0.5), p95: q(gaps, 0.95), max: gaps.length ? Math.max(...gaps) : null },
    missedRuns: ok.filter((r) => r.missed > 0).map((r) => r.file),
    falseIdleRuns: ok.filter((r) => r.falseIdle.length).map((r) => ({ file: r.file, falseIdle: r.falseIdle })),
    waitingWithUnreadRuns: ok.filter((r) => r.waitingWithUnread > 0).length,
    neverIdleRuns: ok.filter((r) => r.neverIdle).map((r) => r.file),
    idleAtMs: { median: q(ok.map((r) => r.idleAtMs).filter((x) => x !== null), 0.5), max: Math.max(...ok.map((r) => r.idleAtMs ?? -1)) },
    byLabel,
  };
  out[key] = { summary: g, runs: ok };
  console.log(`== ${key}: ${g.runs} runs (${g.noDone} without a done line), ${g.withLate} with a late publish`);
  console.log(`   last publish after done: median ${g.lastGapMs.median} ms, p95 ${g.lastGapMs.p95}, max ${g.lastGapMs.max}`);
  console.log(`   publishes after the 150 ms window: ${g.missedRuns.length} run(s) ${g.missedRuns.join(" ")}`);
  console.log(`   idle (all waiting, nothing unread) before the last publish: ${g.falseIdleRuns.length} run(s)`);
  console.log(`   all waiting but a publish unread, before the last publish: ${g.waitingWithUnreadRuns} run(s)`);
  for (const r of g.falseIdleRuns) console.log(`     ${r.file}: ${JSON.stringify(r.falseIdle)}`);
  console.log(`   never idle after the last publish: ${g.neverIdleRuns.length} run(s) ${g.neverIdleRuns.join(" ")}`);
  console.log(`   first idle snapshot after the last publish, from done: median ${g.idleAtMs.median} ms, max ${g.idleAtMs.max}`);
  for (const [l, b] of Object.entries(byLabel)) console.log(`   ${l.padEnd(15)} ${String(b.allWaiting).padStart(3)} of ${String(b.snaps).padStart(3)} all waiting, ${String(b.idle).padStart(3)} idle; not-waiting states ${JSON.stringify(b.notWaitingStates)}; query median ${b.medianQueryUs} us`);
}
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(out, null, 1));
