// Per-channel census of WebSocket message payload shapes from a probe capture.
// Reuses the transport logic of decode-ws.mjs (copied: connection split, HTTP vs
// WebSocket, unmasking) and adds reassembly of fragmented messages.
//
//   node census.mjs <log.sock> [--out file] [--examples N] [--maxgroups N]
//   (--out defaults to census-<capture>.txt beside the capture)

// This module is also imported (Conn, loadCapture) by decode-app.mjs; the census
// itself only runs when this file is the entry point.

import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
let values = {};
let positionals = [];
if (isMain) {
  ({ values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string" },
      examples: { type: "string", default: "2" },
      maxgroups: { type: "string", default: "80" },
    },
  }));
  if (!positionals[0]) {
    console.error("usage: node census.mjs <log.sock> [--out file] [--examples N] [--maxgroups N]");
    process.exit(2);
  }
  // default: census-<capture>.txt beside the capture
  values.out ??= join(dirname(positionals[0]), `census-${basename(positionals[0], ".sock")}.txt`);
}
const NEX = Number(values.examples ?? 2);
const MAXGROUPS = Number(values.maxgroups ?? 80);

export class Conn {
  constructor(id, pid, sock, lport, rport) {
    Object.assign(this, { id, pid, sock, lport, rport });
    this.buf = { R: Buffer.alloc(0), S: Buffer.alloc(0) };
    this.mode = { R: "http", S: "http" };
    this.events = [];
    this.openedAt = null;
    this.closedAt = null;
    this.partial = { R: null, S: null }; // fragmented message under assembly
    this.messages = []; // reassembled WS messages
    this.upgradePath = null;
    this.base = { R: 0, S: 0 }; // stream bytes already consumed per direction
    this.cstarts = { R: new Set(), S: new Set() }; // absolute offsets where a captured chunk began
    this.repairs = [];
  }
  feed(t, dir, hex) {
    this.cstarts[dir].add(this.base[dir]); // base = total bytes fed so far = abs offset of this chunk
    const chunk = Buffer.from(hex, "hex");
    this.base[dir] += chunk.length;
    this.buf[dir] = Buffer.concat([this.buf[dir], chunk]);
    for (;;) {
      if (this.mode[dir] === "http") {
        if (!this.parseHttp(t, dir)) break;
      } else {
        this.parseFrames(t, dir);
        break;
      }
    }
  }
  parseHttp(t, dir) {
    const end = this.buf[dir].indexOf("\r\n\r\n");
    if (end < 0) return false;
    const head = this.buf[dir].slice(0, end).toString("latin1");
    const lines = head.split("\r\n");
    const upgrade = /upgrade:\s*websocket/i.test(head);
    const is101 = /^HTTP\/1\.\d 101\b/.test(lines[0]);
    if ((dir === "R" && upgrade) || (dir === "S" && is101)) {
      this.events.push({ t, dir, kind: "http", head });
      if (dir === "R") this.upgradePath = lines[0];
      this.buf[dir] = this.buf[dir].slice(end + 4);
      this.mode[dir] = "ws";
      return false;
    }
    const cl = /content-length:\s*(\d+)/i.exec(head);
    const bodyLen = cl ? Number(cl[1]) : 0;
    if (this.buf[dir].length < end + 4 + bodyLen) return false;
    this.events.push({ t, dir, kind: "http", head, bodyLen });
    this.buf[dir] = this.buf[dir].slice(end + 4 + bodyLen);
    return true;
  }
  // A header is plausible if reserved bits are clear, the opcode is defined, control
  // frames are final and short, and the mask bit matches the direction (R = client = masked).
  // Returns { hdr, len } or null. `need` flags a header that is plausible so far but truncated.
  hdrAt(b, q, dir) {
    if (b.length - q < 2) return { need: true };
    const b0 = b[q];
    const b1 = b[q + 1];
    const opcode = b0 & 0x0f;
    if (b0 & 0x70) return null;
    if (![0, 1, 2, 8, 9, 10].includes(opcode)) return null;
    const masked = (b1 & 0x80) !== 0;
    if (masked !== (dir === "R")) return null;
    let len = b1 & 0x7f;
    let hdr = 2;
    if (opcode >= 8 && (!(b0 & 0x80) || len > 125)) return null;
    if (len === 126) {
      if (b.length - q < 4) return { need: true };
      len = b.readUInt16BE(q + 2);
      hdr = 4;
    } else if (len === 127) {
      if (b.length - q < 10) return { need: true };
      len = Number(b.readBigUInt64BE(q + 2));
      hdr = 10;
    }
    if (masked) hdr += 4;
    return { hdr, len };
  }
  // The probe logs a send after completion, when the application may already have freed
  // the buffer, and the heap overwrites its first 8 bytes. A frame header there reads as
  // garbage. Recover the frame boundary: the earliest later position that holds a plausible
  // header whose frame ends at the buffer's end, or on another plausible header (or, when
  // it runs past the buffer, starts on a chunk boundary).
  resync(b, off, dir) {
    const absBase = this.base[dir] - b.length;
    for (let q = off + 1; q < b.length - 1; q++) {
      const h = this.hdrAt(b, q, dir);
      if (!h || h.need) continue;
      // a continuation frame is only plausible while a fragmented message is open;
      // without this, runs of zero bytes read as empty "cont" frames
      if ((b[q] & 0x0f) === 0 && !this.partial[dir]) continue;
      const end = q + h.hdr + h.len;
      if (end === b.length) return q;
      if (end < b.length) {
        const h2 = this.hdrAt(b, end, dir);
        if (h2 && !h2.need) return q;
      } else if (this.cstarts[dir].has(absBase + q)) return q;
    }
    return -1;
  }
  parseFrames(t, dir) {
    const b = this.buf[dir];
    const absBase = this.base[dir] - b.length;
    let off = 0;
    for (;;) {
      if (b.length - off < 2) break;
      const hp = this.hdrAt(b, off, dir);
      if (hp && hp.need) break;
      if (!hp) {
        // desynchronised or clobbered header
        const q = this.resync(b, off, dir);
        if (q < 0) break; // wait for more bytes
        const atChunk = this.cstarts[dir].has(absBase + off);
        const skip = atChunk ? Math.min(8, q - off) : 0;
        const lost = b.subarray(off + skip, q);
        this.repairs.push({ t, dir, at: absBase + off, lostHeaderBytes: skip, len: lost.length, atChunk });
        this.messages.push({ t, dir, opcode: -1, payload: Buffer.from(lost), frags: 1, clobbered: true });
        this.nframes = this.nframes || { R: 0, S: 0 };
        this.nframes[dir]++;
        off = q;
        continue;
      }
      const b0 = b[off];
      const b1 = b[off + 1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let p = off + 2;
      if (len === 126) {
        if (b.length - p < 2) break;
        len = b.readUInt16BE(p);
        p += 2;
      } else if (len === 127) {
        if (b.length - p < 8) break;
        len = Number(b.readBigUInt64BE(p));
        p += 8;
      }
      let mask = null;
      if (masked) {
        if (b.length - p < 4) break;
        mask = b.slice(p, p + 4);
        p += 4;
      }
      if (b.length - p < len) break;
      let payload = b.slice(p, p + len);
      if (mask) {
        const u = Buffer.allocUnsafe(len);
        for (let i = 0; i < len; i++) u[i] = payload[i] ^ mask[i % 4];
        payload = u;
      }
      this.onFrame(t, dir, fin, opcode, payload);
      off = p + len;
    }
    this.buf[dir] = b.slice(off);
  }
  // Reassemble: a non-continuation frame with fin=0 starts a message; cont frames append.
  onFrame(t, dir, fin, opcode, payload) {
    this.nframes = this.nframes || { R: 0, S: 0 };
    this.nframes[dir]++;
    if (opcode >= 0x8) {
      this.messages.push({ t, dir, opcode, payload, frags: 1, ctl: true });
      return;
    }
    if (opcode !== 0) {
      if (fin) {
        this.messages.push({ t, dir, opcode, payload, frags: 1 });
      } else {
        this.partial[dir] = { t, dir, opcode, parts: [payload] };
      }
    } else {
      const pm = this.partial[dir];
      if (!pm) {
        this.messages.push({ t, dir, opcode: 0, payload, frags: 1, orphan: true });
        return;
      }
      pm.parts.push(payload);
      if (fin) {
        this.messages.push({ t: pm.t, dir, opcode: pm.opcode, payload: Buffer.concat(pm.parts), frags: pm.parts.length });
        this.partial[dir] = null;
      }
    }
  }
}

// --- load ------------------------------------------------------------------
// A capture fed one record at a time: from a finished .sock file (loadCapture) or
// from the probe's live stream. feedLine returns what the record produced, so a
// live consumer acts on each message as it is reassembled:
//   { conn, opened: true }        an accept started a connection
//   { conn, closed: true }        a close ended one
//   { conn, messages: [...] }     the WS messages this chunk completed (maybe none)
//   null                          anything else: a record for a socket never
//                                 accepted, a blank line, a `#` stream line
// Connection ids count accepts in the order they are fed. The file interleaves
// processes in append order and the stream in arrival order, so the same run can
// number its connections differently in the two.
export class Capture {
  constructor() {
    this.conns = [];
    this.live = new Map();
    this.seq = 0;
  }
  feedLine(line) {
    if (!line || line[0] === "#") return null;
    const [t, pid, sock, kind] = line.split(" ", 4);
    const rest = line.split(" ").slice(4);
    const key = `${pid}:${sock}`;
    if (kind === "A") {
      const [lp, rp] = rest[0].split(":").map(Number);
      const c = new Conn(++this.seq, Number(pid), Number(sock), lp, rp);
      c.openedAt = t;
      this.live.set(key, c);
      this.conns.push(c);
      return { conn: c, opened: true };
    }
    const c = this.live.get(key);
    if (!c) return null;
    if (kind === "C") {
      c.closedAt = t;
      this.live.delete(key);
      return { conn: c, closed: true };
    }
    if (kind !== "R" && kind !== "S") return null;
    const before = c.messages.length;
    c.feed(t, kind, rest[1] || "");
    return { conn: c, messages: c.messages.slice(before) };
  }
}

// Returns { conns, t0, ms } where ms(t) formats a probe timestamp as ms from the first packet.
export function loadCapture(file) {
  const raw = readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean);
  let t0 = Infinity;
  for (const line of raw) {
    const t = Number(line.slice(0, line.indexOf(" ")));
    if (t < t0) t0 = t;
  }
  const ms = (t) => ((Number(t) - t0) / 1000).toFixed(3);
  const cap = new Capture();
  for (const line of raw) cap.feedLine(line);
  return { conns: cap.conns, t0, ms };
}

if (isMain) {
const { conns, ms } = loadCapture(positionals[0]);

// --- analysis helpers --------------------------------------------------------
const OPC = { [-1]: "CLOBBERED-HDR", 0x0: "cont", 0x1: "text", 0x2: "bin", 0x8: "close", 0x9: "ping", 0xa: "pong" };
const DIR = { R: "C->S", S: "S->C" };

function asciiOf(buf) {
  let s = "";
  for (const b of buf) s += b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : ".";
  return s;
}
function sizeClass(n) {
  if (n === 0) return "0";
  if (n < 16) return "1-15";
  if (n < 64) return "16-63";
  if (n < 256) return "64-255";
  if (n < 1024) return "256-1K";
  if (n < 4096) return "1K-4K";
  if (n < 16384) return "4K-16K";
  if (n < 65536) return "16K-64K";
  return "64K+";
}
function tryJson(buf) {
  if (buf.length === 0) return false;
  let s;
  try {
    s = new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return false;
  }
  const f = s.trimStart()[0];
  if (f !== "{" && f !== "[" && f !== '"' && !/^[-\d]/.test(f ?? "") && !/^(true|false|null)/.test(s.trimStart())) return false;
  try {
    JSON.parse(s);
    return true;
  } catch {
    return false;
  }
}
function printableRatio(s) {
  if (!s.length) return 0;
  let ok = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if ((c >= 0x20 && c < 0x7f) || c === 9 || c === 10 || c === 13 || (c >= 0xa0 && c !== 0xfffd && c < 0x2fff)) ok++;
  }
  return ok / [...s].length;
}
function textKind(buf) {
  // "utf8" if strict-valid UTF-8 and >=90% printable; "utf16le" likewise.
  if (buf.length === 0) return "";
  const out = [];
  try {
    const s = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    if (printableRatio(s) >= 0.9) out.push("utf8");
  } catch {}
  if (buf.length >= 2 && buf.length % 2 === 0) {
    const s = buf.toString("utf16le");
    if (printableRatio(s) >= 0.9 && !s.includes("�")) out.push("utf16le");
  }
  return out.join("+");
}
function b64Runs(buf) {
  const s = buf.toString("latin1");
  const m = s.match(/[A-Za-z0-9+/]{24,}={0,2}/g);
  return m ? m.length : 0;
}
// For N in 0..16: where the tail parses as JSON / decodes as text.
function skipScan(buf) {
  const json = [];
  const text = [];
  for (let n = 0; n <= 16 && n <= buf.length; n++) {
    const tail = buf.subarray(n);
    if (tryJson(tail)) json.push(n);
    const tk = textKind(tail);
    if (tk) text.push(`${n}:${tk}`);
  }
  return { json, text };
}
function hex(buf, n) {
  return buf.subarray(0, n).toString("hex").replace(/(..)/g, "$1 ").trim();
}
function u16s(buf) {
  const a = [];
  for (let i = 0; i < 4; i++) a.push(buf.length >= i * 2 + 2 ? buf.readUInt16LE(i * 2) : null);
  return a;
}
function u32s(buf) {
  const a = [];
  for (let i = 0; i < 2; i++) a.push(buf.length >= i * 4 + 4 ? buf.readUInt32LE(i * 4) : null);
  return a;
}
// Which (offset, k) satisfy u32LE@offset == len - k for k in 0..16 (also u32BE).
function lengthMatches(buf) {
  const res = [];
  for (const off of [0, 4]) {
    if (buf.length < off + 4) continue;
    for (const [name, v] of [["LE", buf.readUInt32LE(off)], ["BE", buf.readUInt32BE(off)]]) {
      const k = buf.length - v;
      if (k >= 0 && k <= 16) res.push(`${name}@${off}=len-${k}`);
    }
  }
  return res;
}

// --- build report ------------------------------------------------------------
const out = [];
const P = (s = "") => out.push(s);
const summary = [];

P(`Census of WebSocket messages in ${positionals[0]}`);
P(`Messages are reassembled from fragments. Timestamps are ms from first packet.`);
P(`Size classes: 0, 1-15, 16-63, 64-255, 256-1K, 1K-4K, 4K-16K, 16K-64K, 64K+.`);

for (const c of conns) {
  if (!c.upgradePath) continue;
  const path = (c.upgradePath.split(" ")[1] || "").replace(/%7B/gi, "{").replace(/%7D/gi, "}");
  const channel = path.split("/").filter(Boolean).pop();
  const msgs = c.messages;
  const byDir = { R: msgs.filter((m) => m.dir === "R"), S: msgs.filter((m) => m.dir === "S") };
  const bytes = { R: byDir.R.reduce((a, m) => a + m.payload.length, 0), S: byDir.S.reduce((a, m) => a + m.payload.length, 0) };
  const fr = c.nframes || { R: 0, S: 0 };
  const fragged = msgs.filter((m) => m.frags > 1).length;
  const ctl = msgs.filter((m) => m.ctl).length;
  P();
  P("=".repeat(100));
  P(`conn #${c.id}  pid ${c.pid}  local :${c.lport}  path ${path}  channel "${channel}"`);
  P(`  open ${ms(c.openedAt)}ms  close ${c.closedAt ? ms(c.closedAt) : "open"}`);
  P(`  frames  C->S ${fr.R}  S->C ${fr.S}   messages  C->S ${byDir.R.length}  S->C ${byDir.S.length}   (fragmented ${fragged}, control ${ctl})`);
  if (c.repairs.length) {
    P(`  header repairs: ${c.repairs.length} (first 8 bytes of a captured chunk overwritten by the heap; frame boundary recovered by resync)`);
    for (const r of c.repairs.slice(0, 6)) P(`    ${DIR[r.dir]} t=${ms(r.t)} stream@${r.at} chunkStart=${r.atChunk} lostHdrBytes=${r.lostHeaderBytes} payloadLeft=${r.len}`);
  }
  P(`  payload bytes  C->S ${bytes.R}  S->C ${bytes.S}  total ${bytes.R + bytes.S}`);

  // group
  const groups = new Map();
  for (const m of msgs) {
    const first4 = hex(m.payload, 4) || "(empty)";
    const key = `${DIR[m.dir]} ${OPC[m.opcode] ?? "op" + m.opcode} ${first4} ${sizeClass(m.payload.length)}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, dir: m.dir, opcode: m.opcode, first4, size: sizeClass(m.payload.length), items: [] }));
    g.items.push(m);
  }
  const glist = [...groups.values()].sort((a, b) => b.items.length - a.items.length);
  P(`  distinct groups: ${glist.length}`);
  summary.push({ id: c.id, channel, groups: glist.length, msgs: msgs.length });

  // opcode byte / first-byte histograms per direction
  for (const d of ["R", "S"]) {
    const h = new Map();
    for (const m of byDir[d]) {
      if (m.payload.length === 0) continue;
      const k = m.payload[0].toString(16).padStart(2, "0");
      h.set(k, (h.get(k) || 0) + 1);
    }
    const top = [...h.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k}x${v}`).join(" ");
    P(`  first-byte histogram ${DIR[d]} (top): ${top || "-"}`);
  }
  P();

  let gi = 0;
  for (const g of glist) {
    if (++gi > MAXGROUPS) {
      P(`  ... ${glist.length - MAXGROUPS} more groups omitted (cap ${MAXGROUPS})`);
      break;
    }
    const lens = g.items.map((m) => m.payload.length);
    const minL = Math.min(...lens);
    const maxL = Math.max(...lens);
    // aggregate length-field matches across all items in the group
    const agg = new Map();
    for (const m of g.items) for (const x of lengthMatches(m.payload)) agg.set(x, (agg.get(x) || 0) + 1);
    const aggTxt = [...agg.entries()].filter(([, v]) => v === g.items.length).map(([k]) => k);
    P(`-- [${gi}] ${g.key}  count=${g.items.length}  len ${minL}..${maxL}${aggTxt.length ? `  LENGTH-FIELD(all): ${aggTxt.join(",")}` : ""}`);
    const sample = g.items.slice(0, NEX);
    for (const m of sample) {
      const p = m.payload;
      const sc = skipScan(p);
      const b64 = b64Runs(p);
      P(`   t=${ms(m.t)} size=${p.length}${m.frags > 1 ? ` frags=${m.frags}` : ""}`);
      P(`     hex  ${hex(p, 64)}${p.length > 64 ? " ..." : ""}`);
      P(`     asc  ${asciiOf(p.subarray(0, 64))}${p.length > 64 ? "..." : ""}`);
      P(`     json-skip=[${sc.json.join(",")}]  text-skip=[${sc.text.slice(0, 6).join(" ")}${sc.text.length > 6 ? " ..." : ""}]  base64-runs=${b64}`);
      const u16 = u16s(p);
      const u32 = u32s(p);
      const lm = lengthMatches(p);
      P(`     u16LE ${u16.join(",")}  u32LE ${u32.join(",")}${lm.length ? `  <- ${lm.join(",")}` : ""}`);
    }
  }
}

P();
P("=".repeat(100));
P("SUMMARY");
for (const s of summary) P(`  conn #${s.id} ${s.channel}: ${s.msgs} messages, ${s.groups} distinct groups`);

writeFileSync(values.out, out.join("\n") + "\n");
console.log(`wrote ${values.out} (${out.length} lines)`);
for (const s of summary) console.log(`  conn #${s.id} ${s.channel}: ${s.msgs} messages, ${s.groups} groups`);
}
