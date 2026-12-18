// The relay's event model (stage 4b) against the same run's --wire log: every "ev" line of tbide.log must be what an
// independent read of the capture (probe/census.mjs, the reference decoder's reader) says the compiler and the page
// sent, in the same order per kind, and the rules' verdicts (compile done, the build's file) must follow from it.
//
//   node experiments/webview-ide/events-check.mjs <tbide.log> <wire capture> [<run stdout with console-after.js's value>]
//
// The kinds: compilationStarted ids, publishDiagnostics (uri and count), root pushes (counted by name), root replies
// with a code other than 0 (counted), doBuild requests and answers, the console lines of each compiler (the event
// model follows the newest one; the others write none), the compiler version from the threads reply, the fs tree's
// source and file counts, the compile rounds (done and settled) and the build's result (its file, or a failure line
// when the console has no success line). Every compiler is checked alike: when the page restarts one, the event model
// followed the first until then.
// With a third argument, the stdout of a run-tbide.mjs run whose --eval was console-after.js: the debug console's
// entries as the page holds them must be the console lines of all the compilers, in order, trimmed, apart from the
// page's own "(time taken: ...)", "(runtime error ...)", "[IDE] ..." and "restarting from MEMORY [...]" entries.
// Exit 0 all agreed, 1 not.
import { readFileSync } from "node:fs";
import { loadCapture } from "../../probe/census.mjs";
import { chanOf, parseServerJson, ROOT_PUSH } from "../../probe/applayer.mjs";

const [logFile, wireFile, pageOut] = process.argv.slice(2);
if (!logFile || !wireFile) {
  console.error("usage: node experiments/webview-ide/events-check.mjs <tbide.log> <wire capture> [<run stdout>]");
  process.exit(2);
}
let bad = 0;
const check = (ok, text) => {
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${text}`);
};

// --- the log -----------------------------------------------------------------------------------
const ev = [];
for (const line of readFileSync(logFile, "utf8").split(/\r?\n/)) {
  const m = /^\s*[\d.]+\s+ev (\d+) (.*)$/.exec(line);
  if (m) ev.push({ pid: Number(m[1]), text: m[2] });
}
const LINE_MAX = 300;
const logged = (t) => (t.length > LINE_MAX ? t.slice(0, LINE_MAX) + "..." : t);

// --- the capture -------------------------------------------------------------------------------
const { conns } = loadCapture(wireFile);
const pids = [];
for (const c of conns) if (!pids.includes(c.pid)) pids.push(c.pid);


// ConsoleText.PlainText: tags dropped, the five named references, nbsp and numeric ones decoded
const ENT = { amp: 38, lt: 60, gt: 62, quot: 34, apos: 39, nbsp: 160 };
function plainText(html) {
  let out = "";
  let i = 0;
  while (i < html.length) {
    const ch = html[i];
    if (ch === "<") {
      const j = html.indexOf(">", i + 1);
      if (j < 0) {
        out += html.slice(i);
        break;
      }
      i = j + 1;
    } else if (ch === "&") {
      const j = html.indexOf(";", i + 1);
      let v = -1;
      if (j > 0 && j - i <= 10) {
        const e = html.slice(i + 1, j);
        if (e in ENT) v = ENT[e];
        else if (/^#x[0-9a-f]+$/i.test(e)) v = parseInt(e.slice(2), 16);
        else if (/^#\d+$/.test(e)) v = Number(e.slice(1));
      }
      if (v > 0) {
        out += String.fromCharCode(v);
        i = j + 1;
      } else {
        out += ch;
        i++;
      }
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}
// ConsoleText.JsTrim: JavaScript's String.prototype.trim
const jsTrim = (s) => s.trim();

const want = new Map(); // pid -> { starts, pubs, pushes, badReplies, builds, console, tree }
const per = (pid) => {
  if (!want.has(pid)) want.set(pid, { starts: [], pubs: [], timeline: [], pushes: {}, badReplies: 0, builds: [], console: [], tree: null, partial: "", building: false, built: "", versions: [], versionConns: new Set() });
  return want.get(pid);
};
const jsonServer = (msg) => {
  try {
    return parseServerJson(msg.payload).objs.map((x) => x.o);
  } catch {
    return [];
  }
};
const jsonClient = (msg) => {
  let s = msg.payload.toString("utf8");
  if (s[0] === ":") {
    const comma = s.indexOf(",");
    s = s.slice(comma + 1, comma + 1 + Number(s.slice(1, comma)));
  }
  try {
    return [JSON.parse(s)];
  } catch {
    return [];
  }
};

// all messages of all connections, in time order, so that a pid's console and builds come in order
const all = [];
for (const c of conns) {
  if (!c.upgradePath) continue;
  const { chan } = chanOf(c);
  for (const msg of c.messages) if (!msg.ctl && !msg.clobbered && !msg.orphan) all.push({ c, chan, msg });
}
all.sort((a, b) => Number(a.msg.t) - Number(b.msg.t));
const fsTreeIds = new Map(); // conn id -> request ids of DownloadFolderStructure

function consoleLine(w, text) {
  w.console.push(text);
  if (w.building && !w.built) {
    const p = "[LINKER] SUCCESS created output file '";
    if (text.startsWith(p) && text.endsWith("'") && text.length > p.length + 1) w.built = text.slice(p.length, -1);
  }
}

for (const { c, chan, msg } of all) {
  const w = per(c.pid);
  const fromPage = msg.dir === "R";
  if (chan === "root" && !fromPage && msg.payload.length >= 8) {
    const id = msg.payload.readInt32LE(0);
    const code = msg.payload.readInt32LE(4);
    if (id === -1) {
      const name = ROOT_PUSH[code] ?? String(code);
      w.pushes[name] = (w.pushes[name] ?? 0) + 1;
    } else if (code !== 0) w.badReplies++;
  } else if (chan === "fs") {
    if (fromPage && msg.payload.length >= 5 && msg.payload[0] === 0) {
      if (!fsTreeIds.has(c.id)) fsTreeIds.set(c.id, new Set());
      fsTreeIds.get(c.id).add(msg.payload.readInt32LE(1));
    } else if (!fromPage && msg.payload.length >= 16 && fsTreeIds.get(c.id)?.has(msg.payload.readInt32LE(0)) && msg.payload.readInt32LE(4) === 0) {
      w.tree = JSON.parse(msg.payload.subarray(16).toString("utf8")).entries;
    }
  } else if (chan === "language" && !fromPage) {
    for (const o of jsonServer(msg)) {
      if (o.method !== "textDocument/publishDiagnostics" || typeof o.params?.uri !== "string") continue;
      const n = Array.isArray(o.params.diagnostics) ? o.params.diagnostics.length : 0;
      w.pubs.push({ uri: o.params.uri, text: `publishDiagnostics ${o.params.uri} (${n} diagnostic(s))` });
      w.timeline.push({ kind: "pub", uri: o.params.uri, n, t: Number(msg.t) / 1000 });
    }
  } else if (chan === "debugger") {
    for (const o of fromPage ? jsonClient(msg) : jsonServer(msg)) {
      if (fromPage) {
        if (o.type === "request" && o.command === "doBuild") {
          w.builds.push(`doBuild requested (seq ${JSON.stringify(o.seq)})`);
          w.building = true;
          w.built = "";
        }
      } else if (o.type === "event" && o.event === "compilationStarted") {
        const sid = o.body && "compileId" in o.body ? JSON.stringify(o.body.compileId) : "null";
        w.starts.push(`compilationStarted ${sid}`);
        w.timeline.push({ kind: "start", id: sid, t: Number(msg.t) / 1000 });
      } else if (o.type === "event" && o.event === "output" && typeof o.body?.output === "string") {
        // the page shows color 15395562's text as HTML, and every other output as it is (debugOutputPartial)
        w.partial += o.body.color === 15395562 ? plainText(o.body.output) : o.body.output;
        let p;
        while ((p = w.partial.indexOf("\n")) >= 0) {
          let ln = w.partial.slice(0, p);
          if (ln.endsWith("\r")) ln = ln.slice(0, -1);
          consoleLine(w, jsTrim(ln));
          w.partial = w.partial.slice(p + 1);
        }
      } else if (o.type === "response" && o.command === "threads" && !w.versionConns.has(c.id)) {
        // CompilerVersion.FromThreadName: "COMPILER ...", the run of letters, digits and dots after the last " v", with
        // at least two dots and a digit after the last; once per connection
        for (const th of o.body?.threads ?? []) {
          const nm = typeof th?.name === "string" ? th.name : "";
          const at = nm.lastIndexOf(" v");
          const v = /^compiler /i.test(nm) && at >= 0 ? (/^[A-Za-z0-9.]*/.exec(nm.slice(at + 2))[0]) : "";
          if ((v.match(/\./g) ?? []).length >= 2 && /\.[^.]*\d[^.]*$/.test(v)) {
            w.versions.push(`compiler version ${v}`);
            w.versionConns.add(c.id);
            break;
          }
        }
      } else if (o.type === "response" && o.command === "doBuild") {
        w.builds.push(`doBuild answered (request_seq ${JSON.stringify(o.request_seq)}, success ${typeof o.success === "boolean" ? o.success : "?"})`);
        if (w.building && jsTrim(w.partial)) {
          let rest = w.partial;
          if (rest.endsWith("\r")) rest = rest.slice(0, -1);
          consoleLine(w, jsTrim(rest));
          w.partial = "";
        }
        w.building = false;
        w.builds.push(w.built ? `build built ${w.built}` : "build not built");
      }
    }
  }
}

// CompileDone's tree walk: sources are .twin, .bas and .cls files (contract 36) outside special items 1 and 7; files
// are unique paths
const SOURCE_RE = /\.(twin|bas|cls)$/i;
function walk(entries, parent, excluded, files, sources) {
  for (const e of entries ?? []) {
    if (typeof e !== "object" || e === null) continue;
    const q = `${parent}/${typeof e.name === "string" ? e.name : ""}`;
    const excl = excluded || e.specialItemId === 1 || e.specialItemId === 7;
    if (Array.isArray(e.entries) || (e.entries && typeof e.entries === "object")) {
      if (Array.isArray(e.entries)) walk(e.entries, q, excl, files, sources);
    } else {
      files.add(`twinbasic:${q}`);
      if (!excl && SOURCE_RE.test(q)) sources.add(`twinbasic:${q}`);
    }
  }
}

// --- compare -----------------------------------------------------------------------------------
const seq = (pid, re) => ev.filter((e) => e.pid === pid && re.test(e.text)).map((e) => e.text);
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const firstDiff = (a, b) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return `at ${i}: log ${JSON.stringify(a[i])}, capture ${JSON.stringify(b[i])}`;
  return "";
};
check(ev.length > 0, `${ev.length} ev line(s) in the log; capture: ${conns.length} connection(s), compilers ${pids.join(", ")}`);

for (const pid of pids) {
  const w = per(pid);

  const tag = `pid ${pid}`;
  const a1 = seq(pid, /^compilationStarted /);
  check(same(a1, w.starts), `${tag}: compilationStarted ${a1.length} in the log, ${w.starts.length} in the capture ${firstDiff(a1, w.starts)}`);
  const a2 = seq(pid, /^publishDiagnostics /);
  const b2 = w.pubs.map((x) => logged(x.text));
  check(same(a2, b2), `${tag}: publishDiagnostics ${a2.length} in the log, ${b2.length} in the capture ${firstDiff(a2, b2)}`);
  const pushes = {};
  for (const t of seq(pid, /^root push /)) {
    const name = /^root push (.*?)(?: \(\d+\))?$/.exec(t)[1];
    pushes[name] = (pushes[name] ?? 0) + 1;
  }
  const pa = JSON.stringify(Object.entries(pushes).sort());
  const pb = JSON.stringify(Object.entries(w.pushes).sort());
  check(pa === pb, `${tag}: root pushes ${pa === pb ? pa : `log ${pa}, capture ${pb}`}`);
  const r = seq(pid, /^root reply /).length;
  check(r === w.badReplies, `${tag}: root replies with a code other than 0: ${r} in the log, ${w.badReplies} in the capture`);
  const av = seq(pid, /^compiler version /);
  check(same(av, w.versions), `${tag}: ${av.length ? av.join(", ") : "no compiler version"} ${firstDiff(av, w.versions)}`);
  const a3 = seq(pid, /^(doBuild |build (built |failed: |refused by LLVM: |did not start))/).map((t) => (/^build (failed|refused|did not start)/.test(t) ? "build not built" : t));
  const b3 = w.builds.map(logged);
  // a build the compiler never answered: logged when the event model saw that compiler end, not when the run ended
  if (w.building && seq(pid, /^the followed compiler ends /).length) b3.push(`${w.builds.at(-1).replace("requested", "not answered")} at the end`);
  check(same(a3, b3), `${tag}: builds ${JSON.stringify(a3)} ${firstDiff(a3, b3)}`);
  const a4 = seq(pid, /^console: /).map((t) => t.slice(9));
  const b4 = w.console.map((t) => logged(`console: ${t}`).slice(9));
  check(same(a4, b4), `${tag}: console lines ${a4.length} in the log, ${b4.length} in the capture ${firstDiff(a4, b4)}`);
  if (w.tree) {
    const files = new Set();
    const sources = new Set();
    walk(w.tree, "", false, files, sources);
    const t = `fs tree: ${sources.size} source(s), ${files.size} file(s)`;
    check(seq(pid, /^fs tree: /)[0] === t, `${tag}: ${t}`);
    // The rounds, by the rule as CompileDone.twin and RelayEvents.twin state it: a compile is done once every source
    // has published since its latest start (what was published before the first start counts for it; a second start
    // before done empties the publishes); a start after the settle is a new round, which counts the publishes read
    // since then. At the settle the problems are the latest publish of each file (late ones included), and the late
    // count is the publishes read after done.
    // When a round settles (contract 25) is the compiler's state, which the capture does not hold: the compiler idle
    // and nothing unread (r58a). So the rule is replayed over the event model's own order of starts, publishes and
    // settles, as the log has them (that order is the capture's: checked just above), and every done and settle line
    // must say what the rule holds at that point. Whether a settle came too early is r58a's question, not this check's.
    const expect = [];
    const expectSettle = [];
    const timeline = [];
    for (const e of ev) {
      if (e.pid !== pid) continue;
      let m;
      if ((m = /^compilationStarted (\S+)/.exec(e.text))) timeline.push({ kind: "start", id: m[1] });
      else if ((m = /^publishDiagnostics (.*) \((\d+) diagnostic\(s\)\)$/.exec(e.text))) timeline.push({ kind: "pub", uri: m[1], n: Number(m[2]) });
      else if ((m = /^compile settled (.*?)\(round /.exec(e.text))) timeline.push({ kind: "settle", how: m[1] });
    }
    const problems = (m) => {
      let d = 0;
      let f = 0;
      for (const [u, n] of m)
        if (files.has(u)) {
          d += n;
          if (n > 0) f++;
        }
      return `${d} diagnostic(s) in ${f} file(s)`;
    };
    let round = 0;
    let cur = new Map();
    let after = new Map();
    let starts = [];
    let done = false;
    let calm = false;
    let late = 0;
    // EC_TIMELINE=1: the starts, publishes and settles as the rule reads them
    if (process.env.EC_TIMELINE) for (const x of timeline) console.log(`   tl ${x.kind} ${x.kind === "start" ? x.id : x.kind === "pub" ? `${x.uri} (${x.n})` : x.how}`);
    for (const x of timeline) {
      if (x.kind === "settle") {
        // a settle before done, or a second one, is the log's mistake: the expected list then lacks it
        if (done && !calm) {
          calm = true;
          after = new Map();
          expectSettle.push(`compile settled ${x.how}(round ${round}): ${late} late publish(es); ${problems(cur)}`);
        }
        continue;
      }
      if (x.kind === "start") {
        if (calm) {
          round++;
          cur = after;
          after = new Map();
          starts = [];
          done = false;
          calm = false;
        } else if (!done && starts.length > 0) {
          // contract 26: id 1 read after id 0 is the same compile (CompileDone.NoteStarted)
          const num = (s) => Number.parseInt(String(s).replace(/"/g, ""), 16);
          if (!(num(starts[starts.length - 1]) === 0 && num(x.id) === 1)) cur = new Map();
        }
        if (!done) starts.push(x.id);
      } else if (calm) after.set(x.uri, x.n);
      else if (done) {
        late++;
        cur.set(x.uri, x.n);
      } else cur.set(x.uri, x.n);
      // CompileDone.CheckDone: a tree with no source is never done
      if (!done && starts.length > 0 && sources.size > 0 && [...sources].every((s) => cur.has(s))) {
        done = true;
        late = 0;
        expect.push(`compile done (round ${round}): ${sources.size} source(s) published since compilationStarted ${starts[starts.length - 1]}; ${problems(cur)}`);
      }
    }
    // a round done and never settled in the log: its compiler ended first (compilerEnded), or the run did
    const doneLines = seq(pid, /^compile done /);
    check(same(doneLines, expect), `${tag}: ${doneLines.length} compile round(s) done in the log, ${expect.length} by the capture ${firstDiff(doneLines, expect)}`);
    for (const d of doneLines) console.log(`       ${d}`);
    const settled = seq(pid, /^compile settled/);
    check(same(settled, expectSettle), `${tag}: ${settled.length} settle(s) in the log, ${expectSettle.length} by the capture ${firstDiff(settled, expectSettle)}`);
    for (const d of settled) console.log(`       ${d}`);
  } else check(seq(pid, /^fs tree: /).length === 0, `${tag}: no fs tree in the capture, none in the log`);
}
if (pageOut) {
  // run-tbide.mjs's --eval line, or s4b/scenario.js's "script: page console:" line
  const m = /(?:eval at \d+ ms over CDP port \d+|script: page console): (\{.*\})/.exec(readFileSync(pageOut, "utf8"));
  const page = m ? JSON.parse(m[1]) : null;
  if (!Array.isArray(page?.lines)) check(false, `the page's console: no console-after.js value in ${pageOut}`);
  else {
    // the page's own entries: a run's time and runtime error (from stopped_execution), its [IDE] notes, and its note
    // that it restarts a compiler that ended
    const own = (t) =>
      /^\(time taken: [\d.e+-]+s\)$/.test(t) || /^\(runtime error -?\d+: .*\)$/.test(t) || /^\[IDE\] /.test(t) || /^restarting from MEMORY \[.*\]$/.test(t);
    const shown = page.lines.map((t) => t.trim()).filter((t) => !own(t));
    const logLines = ev.filter((e) => /^console: /.test(e.text)).map((e) => e.text.slice(9));
    check(same(logLines, shown.map((t) => logged(`console: ${t}`).slice(9))), `the page's console: ${page.lines.length} entries, ${shown.length} compiler lines, ${logLines.length} logged ${firstDiff(logLines, shown)}`);
  }
}
const failed = ev.filter((e) => /event model failed|did not parse|too long to decode|settle check failed/.test(e.text));
check(failed.length === 0, `no event-model failure lines${failed.length ? ": " + failed.map((e) => e.text).join(" | ") : ""}`);
console.log(bad === 0 ? "events-check: all agreed" : `events-check: ${bad} difference(s)`);
process.exit(bad === 0 ? 0 : 1);
