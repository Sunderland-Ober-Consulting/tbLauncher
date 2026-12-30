// The WebSocket client of tblaunch (src/launcher/Sources/WebSocket.twin) against servers that this script
// starts and stops, then against a real compiler.
//
//   echo      `ws` (the docs repo's node_modules) as an echo server on 127.0.0.1: text and binary messages of
//             0, 1, 125, 126, 127, 65535, 65536, 1 MiB and 4 MiB must come back byte for byte, one at a time
//             and all at once (--burst); the server answers a message in 3 or 4 fragments with pings
//             between them (/frag), or writes each frame in tiny pieces (/slow), or pings the client with
//             payloads of 0, 1 and 125 bytes (/ping); the client closes (/echo, /frag, /slow, /ping), or the
//             server does after the last echo (/server-close)
//   raw       a `net` server that answers the upgrade by hand: what the client's request says, a wrong
//             Accept, a missing Upgrade header, an extension or subprotocol nobody asked for, a 404, an end
//             of the connection, a refused connection; frames sent in the same segment as the 101; a ping,
//             an empty fragment and a Close frame without a code between the fragments; and 13 frames that
//             break the protocol, each of which must end the connection with the right code (and the Close
//             frame the client sends must carry it)
//   e2e       the compiler: `tblaunch wsexit` on diag-load, win32 and win64, on a private copy of the
//             install: connect to the root channel, send request 9, the compiler must exit with code 0;
//             the times from the 42 handshake bytes to the 101 reply and to the exit are collected
//
// tblaunch is started only through launchOnDesktop (lib.mjs); nothing polls (waits are process exits and
// socket events); nothing may be left running under the copy afterwards.
//
//   node phase2/ws-check.mjs [--ide <twinBASIC.exe>] [--runs N] [--skip-e2e] [--skip-net] [--only <regex>]
import { AsyncLocalStorage } from "node:async_hooks";
import crypto from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { docsImport } from "../tools/docs-root.mjs";
import { CHECKED_BETAS, LR, installExe, killPids, makeCopy, median, processesUnder, runTblaunch } from "./lib.mjs";

const { removeIdeCopy } = await docsImport("scripts/lib/tb-ide-copy.mjs");
// the documentation repository's own copy of ws
const { WebSocketServer } = await docsImport("node_modules/ws/wrapper.mjs");

const { values } = parseArgs({
  options: {
    ide: { type: "string" },
    runs: { type: "string", default: "5" },
    "skip-e2e": { type: "boolean" },
    "skip-net": { type: "boolean" },
    only: { type: "string" },
  },
});
const only = values.only ? new RegExp(values.only) : null;

let checks = 0;
let failures = 0;
const current = new AsyncLocalStorage(); // the task whose checks these are, for the line printed when it ends
const ok = (cond, msg) => {
  checks++;
  if (!cond) {
    failures++;
    const t = current.getStore();
    if (t) t.failed++;
    console.log(`FAIL ${msg}`);
  }
  return cond;
};

// ---- frames, as a server writes them -----------------------------------------------------------------
function rawFrame(op, payload, { fin = true, mask = false, rsv = 0 } = {}) {
  const n = payload.length;
  const head = [(fin ? 0x80 : 0) | (rsv << 4) | op];
  const m = mask ? 0x80 : 0;
  if (n < 126) head.push(m | n);
  else if (n < 65536) head.push(m | 126, n >> 8, n & 255);
  else {
    const b = Buffer.alloc(8);
    b.writeBigUInt64BE(BigInt(n));
    head.push(m | 127, ...b);
  }
  let body = payload;
  if (mask) {
    const key = crypto.randomBytes(4);
    head.push(...key);
    body = Buffer.from(payload).map((v, i) => v ^ key[i & 3]);
  }
  return Buffer.concat([Buffer.from(head), body]);
}
const closeBody = (code, reason = "") => Buffer.concat([Buffer.from([code >> 8, code & 255]), Buffer.from(reason)]);
const u64 = (n) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(n));
  return b;
};

// ---- the `ws` server -----------------------------------------------------------------------------------
const logs = new Map();
const logOf = (id) => {
  if (!logs.has(id)) logs.set(id, { received: [], pings: [], pongs: [], close: null, errors: [] });
  return logs.get(id);
};

function pieces(buf, k) {
  const n = buf.length;
  const a = Math.floor(n / 3);
  const b = Math.floor((2 * n) / 3);
  const cuts = k % 2 === 0 ? [0, a, b, n] : [0, a, a, b, n]; // an odd message has an empty fragment in the middle
  const out = [];
  for (let i = 0; i < cuts.length - 1; i++) out.push(buf.subarray(cuts[i], cuts[i + 1]));
  return out;
}

async function fragEcho(ws, data, binary, log, k) {
  const ps = pieces(data, k);
  for (let i = 0; i < ps.length; i++) {
    ws.send(ps[i], { binary, fin: i === ps.length - 1 });
    if (i < ps.length - 1) {
      const p = Buffer.from(`mid-${k}-${i}`);
      log.pings.push(p);
      ws.ping(p);
      await sleep(1);
    }
  }
}

async function slowEcho(ws, data, binary) {
  const frame = rawFrame(binary ? 2 : 1, data);
  const sock = ws._socket;
  const head = Math.min(frame.length, 14);
  for (let i = 0; i < head; i++) {
    sock.write(frame.subarray(i, i + 1));
    await sleep(1);
  }
  for (let i = head; i < frame.length; i += 8192) sock.write(frame.subarray(i, Math.min(frame.length, i + 8192)));
}

const wss = new WebSocketServer({ host: "127.0.0.1", port: 0, maxPayload: 64 * 1024 * 1024, perMessageDeflate: false });
await new Promise((r) => wss.on("listening", r));
const wsPort = wss.address().port;

wss.on("connection", (ws, req) => {
  const u = new URL(req.url, "http://x");
  const log = logOf(u.searchParams.get("id") ?? "?");
  const route = u.pathname;
  const after = Number(u.searchParams.get("after") ?? 0);
  ws.on("close", (code, reason) => {
    log.close = { code, reason: reason.toString("utf8") };
  });
  ws.on("error", (e) => log.errors.push(String(e)));
  ws.on("pong", (d) => log.pongs.push(Buffer.from(d)));
  if (route === "/pause") {
    // stops reading for a while: the client's sends fill the pipe and are refused (WSAEWOULDBLOCK),
    // and the rest of its queue has to wait for FD_WRITE
    ws._socket.pause();
    setTimeout(() => ws._socket.resume(), 1500);
  }
  if (route === "/ping") {
    for (const n of [0, 1, 125]) {
      const p = Buffer.alloc(n, 0x50 + n);
      log.pings.push(p);
      ws.ping(p);
    }
  }
  let chain = Promise.resolve();
  let k = 0;
  ws.on("message", (data, isBinary) => {
    log.received.push({ binary: isBinary, bytes: data.length });
    const mine = k++;
    chain = chain.then(async () => {
      if (route === "/frag") await fragEcho(ws, data, isBinary, log, mine);
      else if (route === "/slow") await slowEcho(ws, data, isBinary);
      else ws.send(data, { binary: isBinary });
      if (route === "/ping" && mine === 0) {
        const p = Buffer.from("again");
        log.pings.push(p);
        ws.ping(p);
      }
      if (route === "/server-close" && mine + 1 === after) ws.close(1000, "server says goodbye");
      if (route === "/mute" && mine === 0) ws._socket.pause(); // never reads the client's Close frame
    });
  });
});

// ---- the raw server -------------------------------------------------------------------------------------
const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const acceptOf = (key) => crypto.createHash("sha1").update(key + GUID).digest("base64");
const rawLogs = new Map();
const rawLogOf = (id) => {
  if (!rawLogs.has(id)) rawLogs.set(id, { request: "", frames: [], closeCode: undefined });
  return rawLogs.get(id);
};
const reply = (key, { accept = acceptOf(key), extra = "", upgrade = true } = {}) =>
  `HTTP/1.1 101 Switching Protocols\r\n${upgrade ? "Upgrade: websocket\r\n" : ""}Connection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n${extra}\r\n`;

const protocolErrors = {
  "p-masked": [() => rawFrame(1, Buffer.from("hi"), { mask: true }), 1002],
  "p-rsv": [() => rawFrame(1, Buffer.from("hi"), { rsv: 4 }), 1002],
  "p-opcode": [() => rawFrame(3, Buffer.from("x")), 1002],
  "p-badutf8": [() => rawFrame(1, Buffer.from([0xc3, 0x28])), 1007],
  "p-huge": [() => Buffer.concat([Buffer.from([0x82, 127]), u64(2 ** 32)]), 1009],
  "p-big": [() => Buffer.concat([Buffer.from([0x82, 127]), u64(300 * 1024 * 1024)]), 1009],
  "p-cont": [() => rawFrame(0, Buffer.from("x")), 1002],
  "p-ctlfrag": [() => rawFrame(9, Buffer.from("x"), { fin: false }), 1002],
  "p-ctllong": [() => rawFrame(9, Buffer.alloc(126)), 1002],
  "p-newmsg": [() => Buffer.concat([rawFrame(1, Buffer.from("a"), { fin: false }), rawFrame(1, Buffer.from("b"))]), 1002],
  "p-code1005": [() => rawFrame(8, closeBody(1005)), 1002],
  "p-close1": [() => rawFrame(8, Buffer.from([3])), 1002],
  "p-closeutf": [() => rawFrame(8, Buffer.concat([closeBody(1000), Buffer.from([0xc3, 0x28])])), 1007],
};
const goodFrames = {
  eager: () => Buffer.concat([rawFrame(1, Buffer.from("hello eager")), rawFrame(2, Buffer.from([1, 2, 3])), rawFrame(8, closeBody(1000, "eager done"))]),
  between: () => Buffer.concat([rawFrame(1, Buffer.from("ab"), { fin: false }), rawFrame(9, Buffer.from("pp")), rawFrame(0, Buffer.from("cd")), rawFrame(8, closeBody(1000, "between done"))]),
  emptyfrag: () => Buffer.concat([rawFrame(1, Buffer.alloc(0), { fin: false }), rawFrame(0, Buffer.from("x"), { fin: false }), rawFrame(0, Buffer.alloc(0)), rawFrame(8, closeBody(1000, "empty done"))]),
  nocode: () => rawFrame(8, Buffer.alloc(0)),
  going: () => rawFrame(8, closeBody(1001, "going away")),
};

function onClientBytes(state, sock, log) {
  // masked client frames: opcode, payload
  for (;;) {
    const b = state.rest;
    if (b.length < 2) return;
    let n = b[1] & 127;
    let off = 2;
    if (n === 126) {
      if (b.length < 4) return;
      n = b.readUInt16BE(2);
      off = 4;
    } else if (n === 127) {
      if (b.length < 10) return;
      n = Number(b.readBigUInt64BE(2));
      off = 10;
    }
    const masked = (b[1] & 128) !== 0;
    if (b.length < off + (masked ? 4 : 0) + n) return;
    const key = masked ? b.subarray(off, off + 4) : null;
    const body = b.subarray(off + (masked ? 4 : 0), off + (masked ? 4 : 0) + n);
    const payload = key ? Buffer.from(body).map((v, i) => v ^ key[i & 3]) : Buffer.from(body);
    state.rest = b.subarray(off + (masked ? 4 : 0) + n);
    log.frames.push({ op: b[0] & 15, masked, payload });
    if ((b[0] & 15) === 8) {
      log.closeCode = payload.length >= 2 ? payload.readUInt16BE(0) : null;
      log.closePayload = payload;
      sock.end();
      return;
    }
  }
}

function onUpgrade(sock, text, log) {
  const lines = text.split("\r\n");
  const target = lines[0].split(" ")[1];
  const u = new URL(target, "http://x");
  const key = /^sec-websocket-key:\s*(.*)$/im.exec(text)?.[1]?.trim() ?? "";
  const name = u.pathname.split("/")[2] ?? "";
  log.request = text;
  if (name === "bad-accept") sock.write(reply(key, { accept: "AAAAAAAAAAAAAAAAAAAAAAAAAAA=" }));
  else if (name === "noupgrade") sock.write(reply(key, { upgrade: false }));
  else if (name === "ext") sock.write(reply(key, { extra: "Sec-WebSocket-Extensions: permessage-deflate\r\n" }));
  else if (name === "proto") sock.write(reply(key, { extra: "Sec-WebSocket-Protocol: chat\r\n" }));
  else if (name === "404") sock.end("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
  else if (name === "eof") sock.destroy();
  else if (name === "silent") {
    // reads the request and never answers
  }
  else if (name === "handshake") sock.write(reply(key) + "");
  else if (goodFrames[name]) {
    const frames = goodFrames[name]();
    // a Close frame of the scenario's own is part of it; the others get the plain 1000
    sock.write(Buffer.concat([Buffer.from(reply(key)), frames]));
  } else if (protocolErrors[name]) sock.write(Buffer.concat([Buffer.from(reply(key)), protocolErrors[name][0]()]));
  else sock.destroy();
}

const rawServer = net.createServer((sock) => {
  const state = { head: Buffer.alloc(0), upgraded: false, rest: Buffer.alloc(0) };
  let log = null;
  sock.on("error", () => {});
  sock.on("data", (d) => {
    if (!state.upgraded) {
      state.head = Buffer.concat([state.head, d]);
      const end = state.head.indexOf("\r\n\r\n");
      if (end < 0) return;
      state.upgraded = true;
      const text = state.head.subarray(0, end).toString("latin1");
      state.rest = state.head.subarray(end + 4);
      const id = new URL(text.split("\r\n")[0].split(" ")[1], "http://x").searchParams.get("id") ?? "?";
      log = rawLogOf(id);
      onUpgrade(sock, text, log);
    } else {
      state.rest = Buffer.concat([state.rest, d]);
    }
    if (log) onClientBytes(state, sock, log);
  });
});
await new Promise((r) => rawServer.listen(0, "127.0.0.1", r));
const rawPort = rawServer.address().port;

// ---- running the client ------------------------------------------------------------------------------------
function parseLines(stdout) {
  return stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return { unparsed: l };
      }
    });
}
let idSeq = 0;
async function client(url, args = []) {
  // every run is bounded, so that a hang ends as exit 3 and a summary instead of a minute of waiting
  if (!args.includes("--timeout")) args = [...args, "--timeout", "40000"];
  const r = await runTblaunch(["wstest", url, ...args], { tag: "w" });
  const events = parseLines(r.stdout);
  return { r, events, summary: events.find((e) => e.summary)?.summary, closeEv: events.find((e) => e.event === "close"), errors: events.filter((e) => e.event === "error"), msgs: events.filter((e) => e.event === "message") };
}

const SIZES = [0, 1, 125, 126, 127, 65535, 65536, 1048576, 4194304];
const planOf = (sizes, kinds = ["text", "binary"]) => sizes.flatMap((n) => kinds.map((k) => [k, n]));

/** Checks an echo run: exit code, every message echoed and ok, the close. */
function checkEcho(label, c, sizes, { code = 0, closeReason = "client done", serverLog, kinds } = {}) {
  const want = planOf(sizes, kinds);
  ok(c.r.code === code, `${label}: exit ${c.r.code}, wanted ${code}${c.r.stderr ? ` (${c.r.stderr.trim()})` : ""}`);
  ok(c.r.dialogs.length === 0, `${label}: dialogs ${JSON.stringify(c.r.dialogs)}`);
  ok(c.msgs.length === want.length, `${label}: ${c.msgs.length} echoes, wanted ${want.length}`);
  const bad = c.msgs.filter((m, i) => !(m.ok === true && m.kind === want[i]?.[0] && m.bytes === want[i]?.[1]));
  ok(bad.length === 0, `${label}: wrong echoes ${JSON.stringify(bad.slice(0, 3))}`);
  ok(c.summary && c.summary.bad === 0 && c.summary.errors === 0 && c.summary.echoed === want.length && c.summary.callbackError === "", `${label}: summary ${JSON.stringify(c.summary)}`);
  ok(c.closeEv && c.closeEv.code === 1000 && c.closeEv.clean === true && c.closeEv.reason === closeReason, `${label}: close ${JSON.stringify(c.closeEv)}`);
  if (serverLog) {
    ok(serverLog.received.length === want.length, `${label}: the server saw ${serverLog.received.length} messages, wanted ${want.length}`);
    const wrong = serverLog.received.filter((m, i) => m.binary !== (want[i]?.[0] === "binary") || m.bytes !== want[i]?.[1]);
    ok(wrong.length === 0, `${label}: the server saw other messages than were sent: ${JSON.stringify(wrong.slice(0, 3))}`);
    ok(serverLog.errors.length === 0, `${label}: server errors ${JSON.stringify(serverLog.errors)}`);
  }
}

const tasks = [];
const task = (name, fn) => {
  if (!only || only.test(name)) tasks.push({ name, fn });
};
const url = (route, id, q = "") => `ws://127.0.0.1:${wsPort}${route}?id=${id}${q}`;
const rawUrl = (name, id) => `ws://127.0.0.1:${rawPort}/raw/${name}?id=${id}`;
const sizesArg = ["--sizes", SIZES.join(",")];

if (!values["skip-net"]) {
  for (const [route, burst] of [["/echo", false], ["/echo", true], ["/frag", false], ["/frag", true], ["/slow", false], ["/slow", true]]) {
    const name = `${route.slice(1)}${burst ? "+burst" : ""}`;
    task(name, async () => {
      const id = `${name.replace("+", "-")}-${idSeq++}`;
      const c = await client(url(route, id), [...sizesArg, ...(burst ? ["--burst"] : [])]);
      checkEcho(name, c, SIZES, { serverLog: logOf(id) });
      const log = logOf(id);
      ok(log.close && log.close.code === 1000 && log.close.reason === "client done", `${name}: the server's close ${JSON.stringify(log.close)}`);
      if (route === "/frag") {
        ok(log.pings.length > 0 && log.pongs.length === log.pings.length, `${name}: ${log.pongs.length} pongs for ${log.pings.length} pings`);
        ok(log.pongs.every((p, i) => p.equals(log.pings[i])), `${name}: a pong payload differs from its ping`);
      }
      const big = c.msgs.filter((m) => m.bytes === 4194304).map((m) => m.ms);
      console.log(`     ${name}: 4 MiB echoes ${big.join(" / ")} ms, close ${c.closeEv?.code}`);
    });
  }

  task("ping", async () => {
    const id = `ping-${idSeq++}`;
    const c = await client(url("/ping", id), ["--sizes", "0,1,125,126", "--kinds", "text,binary"]);
    checkEcho("ping", c, [0, 1, 125, 126], { serverLog: logOf(id) });
    const log = logOf(id);
    ok(log.pings.length === 4 && log.pongs.length === 4, `ping: ${log.pongs.length} pongs for ${log.pings.length} pings`);
    ok(log.pongs.every((p, i) => p.equals(log.pings[i])), "ping: a pong payload differs from its ping");
    ok(log.pings.map((p) => p.length).join() === "0,1,125,5", `ping: ping sizes ${log.pings.map((p) => p.length)}`);
  });

  task("server-close", async () => {
    const sizes = [0, 1, 125];
    const id = `sc-${idSeq++}`;
    const c = await client(url("/server-close", id, `&after=${sizes.length * 2}`), ["--sizes", sizes.join(","), "--close", "server"]);
    checkEcho("server-close", c, sizes, { closeReason: "server says goodbye", serverLog: logOf(id) });
    const log = logOf(id);
    ok(log.close && log.close.code === 1000, `server-close: the server's close ${JSON.stringify(log.close)}`);
  });

  task("pause", async () => {
    const id = `pause-${idSeq++}`;
    // Windows takes many megabytes of a paused reader's data on loopback without refusing a send, so
    // it takes 64 MiB to see WSAEWOULDBLOCK
    const big = [16777216, 16777216, 16777216, 16777216];
    const c = await client(url("/pause", id), ["--sizes", big.join(","), "--kinds", "binary", "--burst", "--sndbuf", "4096", "--timeout", "60000"]);
    checkEcho("pause", c, big, { serverLog: logOf(id), kinds: ["binary"] });
    ok(c.summary?.sendBlocked > 0, `pause: no send was refused with WSAEWOULDBLOCK (${c.summary?.sendBlocked}), so FD_WRITE was not needed`);
    console.log(`     pause: ${c.summary?.sendBlocked} sends refused with WSAEWOULDBLOCK, 16 MiB echoes ${c.msgs.map((m) => m.ms).join(" / ")} ms`);
  });

  // the server never reads the Close frame: the client gives up after 3 s, with an error and 1006
  task("mute", async () => {
    const c = await client(url("/mute", `mute-${idSeq++}`), ["--sizes", "1", "--kinds", "text", "--timeout", "20000"]);
    ok(c.r.code === 1 && c.msgs.length === 1 && c.msgs[0].ok === true, `mute: exit ${c.r.code} ${JSON.stringify(c.msgs)}`);
    ok(c.errors.length === 1 && /did not answer the Close frame within 3 s/.test(c.errors[0].why), `mute: ${JSON.stringify(c.errors)}`);
    ok(c.closeEv?.code === 1006 && c.closeEv?.clean === false, `mute: close ${JSON.stringify(c.closeEv)}`);
  });

  // the server reads the upgrade and never answers: 10 s
  task("refuse silent", async () => {
    const c = await client(rawUrl("silent", `silent-${idSeq++}`), ["--listen", "--timeout", "30000"]);
    ok(c.r.code === 1 && c.errors.length === 1 && /did not answer the upgrade within 10 s/.test(c.errors[0].why), `refuse silent: exit ${c.r.code} ${JSON.stringify(c.errors)}`);
    ok(c.closeEv?.code === 1006 && c.closeEv?.clean === false && !c.events.some((e) => e.event === "open"), `refuse silent: ${JSON.stringify(c.closeEv)}`);
  });

  task("close none", async () => {
    const id = `none-${idSeq++}`;
    const c = await client(url("/echo", id), ["--sizes", "1,2", "--close", "none"]);
    ok(c.r.code === 0 && c.summary?.echoed === 4 && c.summary?.opened === true && c.summary?.closed === false, `close none: exit ${c.r.code} ${JSON.stringify(c.summary)}`);
  });

  // The upgrade request itself, checked by hand.
  task("request", async () => {
    const id = `req-${idSeq++}`;
    const c = await client(rawUrl("handshake", id), ["--listen", "--timeout", "1500"]);
    const text = rawLogOf(id).request;
    const lines = text.split("\r\n");
    const key = /^sec-websocket-key:\s*(.*)$/im.exec(text)?.[1] ?? "";
    ok(/^GET \/raw\/handshake\?id=\S+ HTTP\/1\.1$/.test(lines[0]), `request: line 1 ${lines[0]}`);
    ok(lines.includes(`Host: 127.0.0.1:${rawPort}`), "request: Host header");
    ok(lines.includes("Upgrade: websocket") && lines.includes("Connection: Upgrade") && lines.includes("Sec-WebSocket-Version: 13"), "request: Upgrade, Connection, Version");
    ok(Buffer.from(key, "base64").length === 16 && key.length === 24, `request: key ${key.length} chars`);
    ok(!/^origin:/im.test(text) && !/^sec-websocket-(extensions|protocol):/im.test(text), "request: no Origin, no extensions, no subprotocol");
    ok(c.r.code === 3 || c.r.code === 1, `request: exit ${c.r.code}`);
  });

  // A path with braces goes out percent-encoded, as the page does it.
  task("braces", async () => {
    const id = `br-${idSeq++}`;
    await client(`ws://127.0.0.1:${rawPort}/raw/handshake/{12345678-1234-1234-1234-123456789ABC}/root?id=${id}`, ["--listen", "--timeout", "1500"]);
    const first = rawLogOf(id).request.split("\r\n")[0];
    ok(first === `GET /raw/handshake/%7B12345678-1234-1234-1234-123456789ABC%7D/root?id=${id} HTTP/1.1`, `braces: ${first}`);
  });

  for (const [name, why] of [
    ["bad-accept", /Sec-WebSocket-Accept does not match/],
    ["noupgrade", /no Upgrade: websocket header/],
    ["ext", /chose an extension/],
    ["proto", /chose a subprotocol/],
    ["404", /did not switch protocols: HTTP\/1\.1 404 Not Found/],
    ["eof", /closed the connection before the upgrade finished/],
  ]) {
    task(`refuse ${name}`, async () => {
      const c = await client(rawUrl(name, `${name}-${idSeq++}`), ["--listen", "--timeout", "8000"]);
      ok(c.r.code === 1, `refuse ${name}: exit ${c.r.code}`);
      ok(!c.events.some((e) => e.event === "open"), `refuse ${name}: it opened`);
      ok(c.errors.length === 1 && why.test(c.errors[0].why), `refuse ${name}: ${JSON.stringify(c.errors)}`);
      ok(c.closeEv && c.closeEv.code === 1006 && c.closeEv.clean === false, `refuse ${name}: close ${JSON.stringify(c.closeEv)}`);
      const ie = c.events.findIndex((e) => e.event === "error");
      const ic = c.events.findIndex((e) => e.event === "close");
      ok(ie >= 0 && ic > ie, `refuse ${name}: the error is event ${ie}, the close ${ic}`);
    });
  }

  task("refuse connection", async () => {
    const closed = net.createServer();
    await new Promise((r) => closed.listen(0, "127.0.0.1", r));
    const port = closed.address().port;
    await new Promise((r) => closed.close(r));
    const c = await client(`ws://127.0.0.1:${port}/x`, ["--listen", "--timeout", "15000"]);
    ok(c.r.code === 1 && c.errors.length === 1 && /could not connect to the server \(Winsock error 10061\)/.test(c.errors[0].why), `refuse connection: exit ${c.r.code} ${JSON.stringify(c.errors)}`);
    ok(c.closeEv?.code === 1006 && c.closeEv?.clean === false, `refuse connection: close ${JSON.stringify(c.closeEv)}`);
  });

  task("refuse url", async () => {
    for (const bad of ["http://127.0.0.1:1/", "wss://127.0.0.1:1/", "ws://example.com/", "ws://127.0.0.1:99999/", "ws://300.1.1.1/", "ws:///x"]) {
      const c = await client(bad, ["--listen", "--timeout", "2000"]);
      ok(c.r.code === 2 && c.events[0]?.event === "refused", `refuse url ${bad}: exit ${c.r.code} ${JSON.stringify(c.events[0])}`);
    }
  });

  task("eager", async () => {
    const c = await client(rawUrl("eager", `eager-${idSeq++}`), ["--listen", "--timeout", "8000"]);
    ok(c.r.code === 0, `eager: exit ${c.r.code}`);
    ok(c.msgs.length === 2 && c.msgs[0].kind === "text" && c.msgs[0].text === "hello eager" && c.msgs[1].kind === "binary" && c.msgs[1].bytes === 3, `eager: ${JSON.stringify(c.msgs)}`);
    ok(c.closeEv?.code === 1000 && c.closeEv?.reason === "eager done" && c.closeEv?.clean === true, `eager: close ${JSON.stringify(c.closeEv)}`);
  });

  task("between", async () => {
    const id = `between-${idSeq++}`;
    const c = await client(rawUrl("between", id), ["--listen", "--timeout", "8000"]);
    ok(c.r.code === 0, `between: exit ${c.r.code}`);
    ok(c.msgs.length === 1 && c.msgs[0].text === "abcd", `between: ${JSON.stringify(c.msgs)}`);
    const log = rawLogOf(id);
    ok(log.frames.some((f) => f.op === 10 && f.payload.toString() === "pp"), `between: the pong ${JSON.stringify(log.frames.map((f) => [f.op, f.payload.toString()]))}`);
    ok(log.frames.every((f) => f.masked), "between: a frame from the client is not masked");
    ok(log.closeCode === 1000, `between: the client's Close frame ${log.closeCode}`);
  });

  task("emptyfrag", async () => {
    const c = await client(rawUrl("emptyfrag", `ef-${idSeq++}`), ["--listen", "--timeout", "8000"]);
    ok(c.r.code === 0 && c.msgs.length === 1 && c.msgs[0].text === "x" && c.closeEv?.clean === true, `emptyfrag: exit ${c.r.code} ${JSON.stringify(c.msgs)} ${JSON.stringify(c.closeEv)}`);
  });

  task("nocode", async () => {
    const id = `nc-${idSeq++}`;
    const c = await client(rawUrl("nocode", id), ["--listen", "--timeout", "8000"]);
    const log = rawLogOf(id);
    ok(c.r.code === 0 && c.closeEv?.code === 1005 && c.closeEv?.clean === true, `nocode: exit ${c.r.code} ${JSON.stringify(c.closeEv)}`);
    ok(log.closePayload?.length === 0, `nocode: the reply has a payload of ${log.closePayload?.length} bytes`);
  });

  task("going", async () => {
    const id = `go-${idSeq++}`;
    const c = await client(rawUrl("going", id), ["--listen", "--timeout", "8000"]);
    ok(c.r.code === 0 && c.closeEv?.code === 1001 && c.closeEv?.reason === "going away" && c.closeEv?.clean === true, `going: exit ${c.r.code} ${JSON.stringify(c.closeEv)}`);
    ok(rawLogOf(id).closeCode === 1001, `going: the reply carries ${rawLogOf(id).closeCode}`);
  });

  for (const [name, [, code]] of Object.entries(protocolErrors)) {
    task(name, async () => {
      const id = `${name}-${idSeq++}`;
      const c = await client(rawUrl(name, id), ["--listen", "--timeout", "8000"]);
      ok(c.r.code === 1, `${name}: exit ${c.r.code}`);
      ok(c.errors.length === 1, `${name}: errors ${JSON.stringify(c.errors)}`);
      ok(c.closeEv?.code === code && c.closeEv?.clean === false, `${name}: close ${JSON.stringify(c.closeEv)}, wanted ${code}`);
      ok(rawLogOf(id).closeCode === code, `${name}: the Close frame sent to the server carried ${rawLogOf(id).closeCode}, wanted ${code}`);
    });
  }
}

// ---- the error guard (Guard.twin) ---------------------------------------------------------------------------
// `errtest` raises an error where nothing handles it but the guard: on Main's path (a run-time error, and
// Err.Raise), inside WebSocket's window procedure, inside a timer procedure with Session's guard. Each must
// exit 2 with the message on stderr, nothing on stdout, and no box (launchOnDesktop closes and lists every
// dialog). `timer-bare` is the control, a timer procedure with no handler: its box must show, or the other
// checks could not have failed.
{
  const guardCase = (kind, where, text) =>
    task(`guard ${kind}`, async () => {
      const r = await runTblaunch(["errtest", kind], { tag: "g" });
      const label = `guard ${kind}`;
      ok(r.code === 2, `${label}: exit ${r.code}, wanted 2 (stderr ${JSON.stringify(r.stderr.trim())})`);
      ok(r.stderr.startsWith(`tblaunch: internal error in ${where}: `) && text.test(r.stderr), `${label}: stderr ${JSON.stringify(r.stderr)}`);
      ok(r.stdout === "", `${label}: stdout ${JSON.stringify(r.stdout)}`);
      ok(r.dialogs.length === 0, `${label}: dialogs ${JSON.stringify(r.dialogs)}`);
    });
  // vbObjectError is -2147221504: the raised numbers are 4000 and up from it
  guardCase("main", "Main", /\(error -?\d+\)\r?\n$/);
  guardCase("raise", "Main", /test: an error raised below Main \(error -2147217504\)\r?\n$/);
  guardCase("wndproc", "the window procedure (WebSocket.twin)", /test: an error raised inside the window procedure \(error -2147217503\)\r?\n$/);
  guardCase("timer", "the test timer procedure (WsCheck.twin)", /test: an error raised inside a timer procedure \(error -2147217502\)\r?\n$/);

  // BETA 997 shows no box for an error raised in a procedure that Windows calls: it loses the error, the call
  // returns and the run goes on (the verb's loop gives up after 5 s, exit 1). A lost error is a silent wrong
  // result, which is why those procedures have a guard. If a build starts to show a box here instead, this
  // check says so, and the guard still covers both.
  task("guard timer-bare (control)", async () => {
    const r = await runTblaunch(["errtest", "timer-bare"], { tag: "g" });
    ok(r.code === 1 && /errtest timer-bare: the run went on, and nothing ended it/.test(r.stderr) && r.dialogs.length === 0, `guard timer-bare: exit ${r.code}, stderr ${JSON.stringify(r.stderr.trim())}, dialogs ${JSON.stringify(r.dialogs)}`);
  });

  task("guard trace", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "lr-guard-"));
    try {
      for (const kind of ["main", "wndproc"]) {
        const file = path.join(dir, `${kind}.txt`);
        const r = await runTblaunch(["errtest", kind, "--trace", file], { tag: "g" });
        ok(r.code === 2 && r.dialogs.length === 0, `guard trace ${kind}: exit ${r.code}, dialogs ${JSON.stringify(r.dialogs)}`);
        ok(existsSync(file) && /errtest .* begins/.test(readFileSync(file, "utf8")), `guard trace ${kind}: the trace file ${existsSync(file) ? JSON.stringify(readFileSync(file, "utf8")) : "is missing"}`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // the version check's name reading: what CompilerVersion makes of the name of the compiler's thread, which
  // is what the reply to the debugger channel's `threads` request gives ("COMPILER [Win32] v0.15.997")
  task("version text", async () => {
    const betas = CHECKED_BETAS.join(", ");
    const NOT_READ = new RegExp(`^the compiler's version was not read, so it is not known whether it is a build this tblaunch was checked against \\(BETA ${betas}\\)$`);
    const unchecked = (v) => new RegExp(`^the compiler is twinBASIC v${v.replaceAll(".", "\\.")}, BETA ${v.split(".").pop()}, which this tblaunch was not checked against \\(BETA ${betas}\\): its protocol may differ, and the result needs checking$`);
    const cases = [
      // [thread name, version, beta, checked, note]
      ["COMPILER [Win32] v0.15.995", "0.15.995", "995", true, null],
      ["COMPILER [Win32] v0.15.997", "0.15.997", "997", true, null],
      ["COMPILER [Win32] v0.15.1005", "0.15.1005", "1005", true, null],
      ["COMPILER [Win32] v0.15.1007", "0.15.1007", "1007", true, null],
      ["COMPILER [Win32] v0.15.1010", "0.15.1010", "1010", true, null],
      ["COMPILER [Win32] v0.15.1042", "0.15.1042", "1042", true, null],
      ["COMPILER [Win32] v0.15.1052", "0.15.1052", "1052", true, null],
      ["COMPILER [Win32] v0.15.1055", "0.15.1055", "1055", true, null],
      ["COMPILER [Win32] v0.15.1063", "0.15.1063", "1063", true, null],
      ["COMPILER [Win32] v0.15.1064", "0.15.1064", "1064", true, null],
      ["COMPILER [Win32] v0.15.1067", "0.15.1067", "1067", true, null],
      ["COMPILER [Win64] v0.15.997", "0.15.997", "997", true, null],
      ["compiler [win64] v0.15.997", "0.15.997", "997", true, null],
      ["COMPILER [Win32] v0.15.997 [IDLE]", "0.15.997", "997", true, null],
      ["COMPILER v1 v0.15.997", "0.15.997", "997", true, null],
      ["COMPILER [Win32] v0.15.999", "0.15.999", "999", false, unchecked("0.15.999")],
      ["COMPILER [Win32] v0.15.996a", "0.15.996a", "996a", false, unchecked("0.15.996a")],
      ["COMPILER [Win32] v0.15.9970", "0.15.9970", "9970", false, unchecked("0.15.9970")],
      ["COMPILER [Win32] v0.15.99", "0.15.99", "99", false, unchecked("0.15.99")],
      ["COMPILER [Win32] v0.16.1", "0.16.1", "1", false, unchecked("0.16.1")],
      ["COMPILER [Win32] v0.15.", null, null, false, NOT_READ],
      ["COMPILER [Win32] v0.15", null, null, false, NOT_READ],
      ["COMPILER [Win32] vNext", null, null, false, NOT_READ],
      ["COMPILER [Win32] v0.15.x", null, null, false, NOT_READ],
      ["COMPILER [Win32]", null, null, false, NOT_READ],
      ["MAIN_THREAD [IDLE]", null, null, false, NOT_READ],
      ["twinBASIC v0.15.997 by TWINBASIC LTD.", null, null, false, NOT_READ],
      ["hello", null, null, false, NOT_READ],
      ["   ", null, null, false, NOT_READ],
    ];
    const r = await runTblaunch(["versiontest", ...cases.map((c) => c[0])], { tag: "v" });
    ok(r.code === 0 && r.stderr === "" && r.dialogs.length === 0, `version text: exit ${r.code}, stderr ${JSON.stringify(r.stderr)}, dialogs ${JSON.stringify(r.dialogs)}`);
    const lines = parseLines(r.stdout);
    ok(lines.length === cases.length, `version text: ${lines.length} lines for ${cases.length} texts`);
    cases.forEach(([text, version, beta, checked, note], i) => {
      const j = lines[i] ?? {};
      ok(j.text === text && j.version === version && j.beta === beta && j.checked === checked, `version text ${JSON.stringify(text)}: ${JSON.stringify(j)}`);
      ok(note === null ? j.note === null : typeof j.note === "string" && note.test(j.note), `version text ${JSON.stringify(text)}: note ${JSON.stringify(j.note)}`);
    });
  });
}

async function pool(list, n) {
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < list.length) {
        const t = list[next++];
        const mine = { failed: 0 };
        const t0 = Date.now();
        await current.run(mine, async () => {
          try {
            await t.fn();
          } catch (e) {
            ok(false, `${t.name}: ${e.stack ?? e}`);
          }
        });
        console.log(`${mine.failed ? "FAIL" : "ok  "} ${t.name} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
      }
    }),
  );
}

// ---- the compiler -------------------------------------------------------------------------------------------
async function e2e() {
  const ide = installExe(values.ide);
  const copyExe = makeCopy(ide, "lr-p2-ws");
  const root = path.dirname(copyExe);
  const project = path.join(LR, "projects", "diag-load", "diag-load.twinproj");
  const runs = Number(values.runs);
  console.log(`e2e copy: ${root}`);
  const rows = { win32: [], win64: [] };
  try {
    for (const arch of ["win32", "win64"]) {
      for (let n = 0; n < runs; n++) {
        const t0 = Date.now();
        const r = await runTblaunch(["wsexit", project, "--arch", arch, "--ide", copyExe], { tag: "e" });
        const j = parseLines(r.stdout)[0] ?? {};
        const label = `e2e ${arch} #${n + 1}`;
        ok(r.code === 0, `${label}: exit ${r.code} ${r.stderr.trim()} ${r.stdout.trim().slice(0, 300)}`);
        ok(j.exitCode === 0, `${label}: the compiler's exit code is ${j.exitCode}`);
        ok(typeof j.openMs === "number" && typeof j.exitMs === "number" && j.timedOut === false && j.callbackError === "", `${label}: ${JSON.stringify(j)}`);
        ok(r.dialogs.length === 0, `${label}: dialogs ${JSON.stringify(r.dialogs)}`);
        ok(!/[{]?[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}[}]?/.test(r.stdout + r.stderr), `${label}: output holds a GUID`);
        const left = await processesUnder(root);
        if (left.length) {
          ok(false, `${label}: left running under the copy: ${JSON.stringify(left)}`);
          await killPids(left.map((p) => p.pid));
        }
        rows[arch].push(j);
        console.log(`     ${label}: handshake ${j.handshakeMs}  connect ${j.connectMs}  101 reply ${j.openMs}  closed ${j.closeMs}  exit ${j.exitMs} ms (+0 = the 42 bytes), exit code ${j.exitCode}, close code ${j.closeCode}, ${j.messages} messages, ${((Date.now() - t0) / 1000).toFixed(1)} s wall`);
      }
    }
    for (const arch of ["win32", "win64"]) {
      const rs = rows[arch].filter((j) => typeof j.openMs === "number");
      if (!rs.length) continue;
      const col = (k) => median(rs.map((j) => j[k]).filter((v) => typeof v === "number")).toFixed(2);
      console.log(`${arch} median over ${rs.length}: 42 bytes -> TCP connected ${col("connectMs")} ms, -> 101 reply ${col("openMs")} ms, -> closed ${col("closeMs")} ms, -> compiler exit ${col("exitMs")} ms (handshake ${col("handshakeMs")} ms)`);
    }

    // The compiler's version (CompilerVersion.twin), read from the reply to `threads` in a real compile: the
    // install's own beta, and no note, because the betas this tblaunch was checked against include it.
    {
      const beta = /twinBASIC_IDE_BETA_(\w+)/i.exec(ide)?.[1] ?? "?";
      const r = await runTblaunch(["compile", project, "--json", "--ide", copyExe], { tag: "e" });
      let run = {};
      try {
        run = JSON.parse(r.stdout).runs[0];
      } catch {
        /* reported below */
      }
      ok(run.compilerVersion === `0.15.${beta}`, `compile: compilerVersion ${JSON.stringify(run.compilerVersion)}, wanted 0.15.${beta} (stdout ${r.stdout.slice(0, 200)})`);
      ok(Array.isArray(run.notes) && run.notes.length === 0, `compile: notes ${JSON.stringify(run.notes)}`);
      ok(r.dialogs.length === 0, `compile: dialogs ${JSON.stringify(r.dialogs)}`);
      console.log(`     compile: compilerVersion ${JSON.stringify(run.compilerVersion)}, notes ${JSON.stringify(run.notes)}, exit ${r.code}`);
    }

    // The same for Sample 6, the fastest compile of the install's samples: it is done about 170 ms after the
    // handshake, before the stub's banner is written, which is where the version was first read from. Ten runs
    // on each architecture, each with the install's own beta and no note. Skipped (and said so) when the
    // install has no Sample 6.
    {
      const beta = /twinBASIC_IDE_BETA_(\w+)/i.exec(ide)?.[1] ?? "?";
      const sampleDir = path.join(path.dirname(ide), "projects", "Sample 6.    CustomControls");
      if (!existsSync(sampleDir)) {
        console.log(`     sample 6: skipped, the install has no ${sampleDir}`);
      } else {
        const work = mkdtempSync(path.join(os.tmpdir(), "lr-s0b3-s6-"));
        try {
          cpSync(sampleDir, path.join(work, "s6"), { recursive: true });
          const pj = readdirSync(path.join(work, "s6")).find((n) => /\.twinproj$/i.test(n));
          ok(Boolean(pj), "sample 6: no .twinproj in the copy");
          const versions = [];
          for (const arch of ["win32", "win64"]) {
            for (let n = 0; n < 10; n++) {
              const label = `sample 6 ${arch} #${n + 1}`;
              const r = await runTblaunch(["compile", path.join(work, "s6", pj ?? "x.twinproj"), "--arch", arch, "--json", "--ide", copyExe], { tag: "e" });
              let run = {};
              try {
                run = JSON.parse(r.stdout).runs[0];
              } catch {
                /* reported below */
              }
              ok(r.code === 0 && run.compilerVersion === `0.15.${beta}` && Array.isArray(run.notes) && run.notes.length === 0, `${label}: exit ${r.code}, compilerVersion ${JSON.stringify(run.compilerVersion)}, notes ${JSON.stringify(run.notes)} (stdout ${r.stdout.slice(0, 160)})`);
              ok(r.dialogs.length === 0, `${label}: dialogs ${JSON.stringify(r.dialogs)}`);
              versions.push(run.compilerVersion);
            }
          }
          console.log(`     sample 6: ${versions.filter((v) => v === `0.15.${beta}`).length} of ${versions.length} runs gave compilerVersion 0.15.${beta}`);
        } finally {
          rmSync(work, { recursive: true, force: true });
        }
      }
    }

    // An error raised in the window procedure while a real compile runs: exit 2 through Guard.Die, the
    // message on stderr, no box, and neither the compiler nor the work folder is left.
    {
      const tmp = os.tmpdir();
      const work = () => new Set(readdirSync(tmp).filter((n) => /^tblaunch-\d+-\d+$/.test(n)));
      const before = work();
      const r = await runTblaunch(["errtest", "compile", project, "--ide", copyExe], { tag: "e" });
      ok(r.code === 2 && r.dialogs.length === 0, `guard compile: exit ${r.code}, dialogs ${JSON.stringify(r.dialogs)}, stderr ${JSON.stringify(r.stderr.trim())}`);
      ok(r.stderr === "tblaunch: internal error in the window procedure (WebSocket.twin): test: an error raised inside the window procedure (error -2147217503)\r\n", `guard compile: stderr ${JSON.stringify(r.stderr)}`);
      const left = await processesUnder(root);
      ok(left.length === 0, `guard compile: left running under the copy: ${JSON.stringify(left)}`);
      if (left.length) await killPids(left.map((p) => p.pid));
      const folders = [...work()].filter((n) => !before.has(n));
      ok(folders.length === 0, `guard compile: work folders left in the temp folder: ${folders}`);
      for (const f of folders) rmSync(path.join(tmp, f), { recursive: true, force: true });
    }
  } finally {
    const left = await processesUnder(root);
    console.log(left.length ? `LEFT RUNNING under the copy: ${JSON.stringify(left)}` : "nothing left running under the copy");
    if (left.length) await killPids(left.map((p) => p.pid));
    else removeIdeCopy(copyExe);
  }
}

try {
  await pool(tasks, 4);
  if (!values["skip-e2e"] && (!only || only.test("e2e"))) await e2e();
} finally {
  for (const c of wss.clients) c.terminate();
  await new Promise((r) => wss.close(r));
  await new Promise((r) => rawServer.close(r));
}
console.log(failures ? `${failures} FAILED of ${checks} checks` : `${checks} of ${checks} checks passed`);
process.exit(failures ? 1 : 0);
