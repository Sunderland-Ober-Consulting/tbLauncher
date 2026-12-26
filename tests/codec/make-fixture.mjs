// Builds the codec test's inputs from four probe captures (run10, run15, run36, run62):
//
//   work/fixture.bin     every compiler-channel message (root, fs, language, debugger), with the licence key scrubbed
//   work/node-canon.txt  the canonical line of every item applayer.mjs decodes from them, in fixture order
//   work/node-json.jsonl the JSON object of every JSON item, one per line (what tB's serialiser must round-trip)
//   work/b64/            the four built-in packages of the install, raw (.bin) and base64 by Node (.b64)
//   work/b64-small.txt   base64 of the inputs of length 0 to 5
//   work/meta.json       counts, scrub counts, Node's decode time
//
//   node tests/codec/make-fixture.mjs [--work <dir>]
//
// Fixture file: "TBCF", u32 version (1), u32 record count, then per record
//   i32 conn (unique across captures), u8 capture (0-3), u8 channel (0 root, 1 fs, 2 language, 3 debugger),
//   u8 dir (0 client to server, 1 server to client), u8 WebSocket opcode, i32 length, the payload.
//
// The licence key is never printed or stored: PreInitialize's tail, push 250's tail and every other occurrence
// of the key (found by a scan) become '*' of the same length, and the finished fixture is scanned again.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { AppDecoder, CHANNELS, chanOf } from "../../probe/applayer.mjs";
import { loadCapture } from "../../probe/census.mjs";
import { docsImport } from "../../tools/docs-root.mjs";
import { canonItem } from "./canon.mjs";

const { findIde } = await docsImport("scripts/lib/tb-install.mjs");
const here = path.dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({ options: { work: { type: "string", default: path.join(here, "work") } } });
const work = path.resolve(values.work);
mkdirSync(path.join(work, "b64"), { recursive: true });

const CAPTURES = ["run10", "run15", "run36", "run62"];
const probeDir = path.join(here, "..", "..", "probe");

// --- the licence key, read-only, never shown --------------------------------------------------
function readKey() {
  const r = spawnSync("reg", ["query", "HKCU\\Software\\VB and VBA Program Settings\\twinBASIC_IDE\\IDESettings", "/v", "LicenceKey"], { encoding: "utf8", windowsHide: true });
  const m = /^\s*LicenceKey\s+REG_SZ\s+(.*?)\s*$/m.exec(r.stdout ?? "");
  return m ? m[1] : "";
}
const key = readKey();
const keyBuf = Buffer.from(key, "utf8");
const scrubbed = { preInit: 0, push250: 0, scan: 0 };

function scrub(chan, dir, payload) {
  const b = Buffer.from(payload); // a copy: the capture's own bytes stay as they are
  if (chan === "root" && dir === "R" && b.length > 5 && b[0] === 22) {
    // i32 dpi*96, then "<trace>,<llvmThreads>,<slowMs>,<keepCache>,<licence key>"
    let at = 5;
    for (let commas = 0; commas < 4; at++) {
      if (at >= b.length) break;
      if (b[at] === 0x2c) commas++;
    }
    if (at < b.length) {
      b.fill(0x2a, at);
      scrubbed.preInit++;
    }
  }
  if (chan === "root" && dir === "S" && b.length > 12 && b.readInt32LE(0) === -1 && b.readInt32LE(4) === 250) {
    b.fill(0x2a, 12);
    scrubbed.push250++;
  }
  if (keyBuf.length >= 8) {
    for (let at = b.indexOf(keyBuf); at >= 0; at = b.indexOf(keyBuf, at)) {
      b.fill(0x2a, at, at + keyBuf.length);
      scrubbed.scan++;
    }
  }
  return b;
}

// --- read the captures ----------------------------------------------------------------------
const records = []; // { conn, capture, chanIdx, dir, wsop, payload, m, c }
let connSeq = 0;
const decoders = new Map();
for (let ci = 0; ci < CAPTURES.length; ci++) {
  const { conns } = loadCapture(path.join(probeDir, `${CAPTURES[ci]}.sock`));
  for (const c of conns) {
    if (!c.upgradePath) continue;
    const { chan } = chanOf(c);
    if (!CHANNELS.includes(chan)) continue; // formImage: not a compiler channel in this sense
    const conn = ++connSeq;
    decoders.set(conn, { dec: new AppDecoder(c, { full: true, inferredQueue: null }), chan, capture: ci });
    const msgs = c.messages.map((m, i) => ({ m, i })).sort((a, b) => Number(a.m.t) - Number(b.m.t) || a.i - b.i).map((x) => x.m);
    for (const m of msgs) {
      if (m.clobbered || m.orphan || m.ctl) throw new Error(`${CAPTURES[ci]} conn #${c.id}: a clobbered, orphan or control frame (the done-when assumes none)`);
      records.push({ conn, capture: ci, chanIdx: CHANNELS.indexOf(chan), chan, dir: m.dir, wsop: m.opcode, payload: scrub(chan, m.dir, m.payload) });
    }
  }
}

// --- the fixture ------------------------------------------------------------------------------
const parts = [];
const head = Buffer.alloc(12);
head.write("TBCF", 0, "latin1");
head.writeUInt32LE(1, 4);
head.writeUInt32LE(records.length, 8);
parts.push(head);
for (const r of records) {
  const h = Buffer.alloc(12);
  h.writeInt32LE(r.conn, 0);
  h[4] = r.capture;
  h[5] = r.chanIdx;
  h[6] = r.dir === "R" ? 0 : 1;
  h[7] = r.wsop;
  h.writeInt32LE(r.payload.length, 8);
  parts.push(h, r.payload);
}
const fixture = Buffer.concat(parts);

// the finished fixture must not hold the key, nor any 8-character piece of it
let keyScan = "skipped (no key readable)";
if (keyBuf.length >= 8) {
  let leak = 0;
  for (let i = 0; i + 8 <= keyBuf.length; i++) if (fixture.includes(keyBuf.subarray(i, i + 8))) leak++;
  if (leak) throw new Error(`the scrubbed fixture still holds ${leak} piece(s) of the licence key`);
  keyScan = "clean (no 8-character piece of the key is in the fixture)";
}
writeFileSync(path.join(work, "fixture.bin"), fixture);

// --- Node's canonical lines ---------------------------------------------------------------------
const lines = [];
const jsonLines = [];
const stats = { items: { request: 0, reply: 0, push: 0, json: 0, unparsed: 0, control: 0 }, byCapture: CAPTURES.map(() => ({ frames: 0, payloadBytes: 0 })) };
const decodeMs = CAPTURES.map(() => 0);
for (const r of records) {
  const { dec, chan } = decoders.get(r.conn);
  const t0 = performance.now();
  const res = dec.decode({ t: 0, dir: r.dir, opcode: r.wsop, payload: r.payload, frags: 1 });
  decodeMs[r.capture] += performance.now() - t0;
  stats.byCapture[r.capture].frames++;
  stats.byCapture[r.capture].payloadBytes += r.payload.length;
  for (const item of res.items) {
    stats.items[item.type] = (stats.items[item.type] ?? 0) + 1;
    let line;
    try {
      line = canonItem(chan, r.dir, item, r.payload);
    } catch {
      line = `${chan} ${r.dir === "R" ? "C>S" : "S>C"} UNPARSED`;
      stats.items.unparsed++;
    }
    lines.push(line);
    if (item.type === "json") jsonLines.push(JSON.stringify(item.obj));
  }
}
writeFileSync(path.join(work, "node-canon.txt"), `${lines.join("\n")}\n`);
writeFileSync(path.join(work, "node-json.jsonl"), `${jsonLines.join("\n")}\n`);

// --- base64 inputs ------------------------------------------------------------------------------
const ide = (() => {
  const d = path.join(process.env.USERPROFILE ?? "", "Desktop", "twinBASIC_IDE_BETA_995", "twinBASIC.exe");
  return existsSync(d) ? d : findIde();
})();
const pkgRoot = path.join(path.dirname(ide), "packages");
const pkgFolders = [/^\.\{[0-9A-F-]+\}_VBA$/i, /^\.\{[0-9A-F-]+\}_VBRUN$/i, /^\{[0-9A-F-]+\}_VB$/i, /^\{[0-9A-F-]+\}_AppGlobalClassObject$/i];
const pkgNames = [];
pkgFolders.forEach((re, i) => {
  const dir = readdirSync(pkgRoot).find((n) => re.test(n));
  if (!dir) throw new Error(`no package folder matches ${re} in ${pkgRoot}`);
  const raw = readFileSync(path.join(pkgRoot, dir, "package.twinproj"));
  writeFileSync(path.join(work, "b64", `pkg${i}.bin`), raw);
  writeFileSync(path.join(work, "b64", `pkg${i}.b64`), raw.toString("base64"), "latin1");
  pkgNames.push(`${dir} ${raw.length}`);
});
const small = [];
const sources = [Buffer.from("foobar"), Buffer.from([0xff, 0xfe, 0xfd, 0xfc, 0xfb])];
for (const src of sources) for (let n = 0; n <= 5; n++) small.push(`${n} ${src.subarray(0, n).toString("hex") || "-"} ${src.subarray(0, n).toString("base64") || "-"}`);
writeFileSync(path.join(work, "b64-small.txt"), `${small.join("\n")}\n`);

const meta = {
  captures: CAPTURES,
  records: records.length,
  fixtureBytes: fixture.length,
  lines: lines.length,
  jsonLines: jsonLines.length,
  items: stats.items,
  byCapture: stats.byCapture,
  nodeAppDecoderMs: Object.fromEntries(CAPTURES.map((c, i) => [c, Number(decodeMs[i].toFixed(1))])),
  scrubbed,
  keyScan,
  packages: pkgNames,
};
writeFileSync(path.join(work, "meta.json"), JSON.stringify(meta, null, 2));
console.log(JSON.stringify(meta));
