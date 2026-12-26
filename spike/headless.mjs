#!/usr/bin/env node
// A throwaway headless compile from Node: PLAN-launcher.md, Phase 1b, first part.
//
//   node spike/headless.mjs <project.twinproj> [--variant <stub name>] [--keep-open] [options]
//
// It plays the IDE page's part without the IDE. It starts ONE compiler process, from a private
// copy of the install (never the real one), on a private desktop in a kill-on-close job, with
// `--compiler=0` where the shell passes the decimal handle of one of its own windows. It reads the
// 42-byte handshake (a little-endian DWORD root port and a 38-character braced key) from the
// compiler's stdout file, connects the root channel, and then does what the page does, in the
// page's order:
//
//   root  22 PreInitialize (the licence key, read-only from the registry, in the page's field)
//   root   0 Initialize (the install's built-in packages, the language JSON)
//   root   1 LoadProject (the project's PATH); answer push 243 with 24 and each push 255 with 4
//   root   3 AllProjectsLoaded
//   fs, language, debugger: connect; fs 0 (the folder tree, which names the source files)
//   root  40 StartCompiler (a private common folder, not %APPDATA%\twinBASIC\)
//
// and then waits for the compile with the rule of probe/live.mjs: done when every source .twin file
// (outside References and Packages) has published diagnostics since the latest compilationStarted.
// Nothing says "finished", so there is a timeout. It prints tbbuild's rows, the four counts and a
// timing table, ends the compiler by PID (through its job), and checks that nothing is left.
//
// Not sent, on purpose, unless a flag asks: 41 (the in-memory project, needed for a restart), 31
// (loads add-ins), the page's debugger-channel requests, its fs reads. The messages are decoded for
// the transcript afterwards with probe/applayer.mjs (the decoder library), not on the timed path.
//
// Options (the first three are the task's; the rest are experiments, each off by default):
//   --variant <name>    the stub, e.g. twinBASIC_win32_noDEP_LAA; default from the project's settings
//   --arch win32|win64  which family of stubs to choose from (default win32): twinBASIC_win64[_noDEP] for win64
//   --keep-open         leave the compiler running (prints how to reach it) until Ctrl+C or --keep-seconds
//   --ide <exe>         twinBASIC.exe to copy (default $TB_IDE, else the newest on the Desktop)
//   --copy-dir <dir>    where the private install copy lives (default %TEMP%\lr-headless); two
//                       concurrent runs need two
//   --reuse-copy        do not re-copy the install if the copy is already there
//   --timeout <s>       how long to wait for the compile (default 60)
//   --runs <n>          n compiles, one after another; prints the median of every stage
//   --json              one JSON object instead of text (no licence key, ever)
//   --transcript <f>    write the decoded transcript of every step to f
//   --verbose           log each step as it happens, on stderr
//   --compiler-arg <s>  the --compiler= value (default 0; "none" leaves --compiler= out)
//   --lang page|empty|min   the language JSON of Initialize: the page's, none, or {}
//   --flags <n>         Initialize flags (default 0x10, as the page sent in the captures)
//   --dpi <n>           PreInitialize's dpi factor (default 1.5, as in the captures; 1 makes the compiler
//                       send a 141 KB custom-controls frame on the language channel instead of 39.6 KB)
//   --send-31, --send-41    send LoadAddins / InMemoryFileSystemBase64 as the page does
//   --raw-packages      send package bytes raw, where the page sends base64 text
//   --lazy-packages     read and encode a package when it is asked for, as the page does
//   --frag <bytes>      send each message as WebSocket fragments of this size (needs the `ws` package)
//   --packages all|needed   Initialize lists every built-in package (the page) or only those the project needs
//   --skip-fs           do not connect the fs channel at all (done = publishes, then 300 ms of silence)
//   --arg=<s>           an extra compiler argument, repeatable (e.g. --arg=--pass={GUID} --arg=--rootPort=40000)
//   --origin <s>, --ua <s>  the WebSocket's Origin and User-Agent headers (need the `ws` package)
//   --wait-quiet <pct>  before each run, wait (up to 3 min) until the machine's CPU load over one second is
//                       at most pct; every run reports the load it ran under either way
//   --no-unpack         do not read the project's settings first (no stub choice, no check that it is a project):
//                       for sending the compiler a damaged file. --ignore-dialogs: a dialog the compiler opens
//                       (the launcher presses OK) is recorded, and the run goes on instead of ending
//   --second <project>  after the first compile, load another project into the same compiler and compile it;
//                       repeatable, one project after the other. --poke fs|lsp: when StartCompiler starts no
//                       compile, change the project's first source file (a blank line added), through fs 2 or
//                       the language channel's didChangeV2, to try to start one
//   --after close|op9|op16|kill  once the compile is done: close every socket, or send root request 9 (Shutdown) or
//                       16 (Terminate), or end the compiler by PID (what the page's taskkill /PID /F does), and watch
//                       --after-seconds (10) whether it ends; the time is the root socket's close, an event
//   --wait-licence      after the compile, wait for push 250 and print its result code
//   --community         send an empty licence key in PreInitialize (the registry's key is not read)
//   --fake-key <s>      send <s> as the licence key (a made-up test value; the registry's key is not read)
//   --build [--run-exe] [--build-timeout s]  after the compile: stage the project with an explicit project.buildPath in
//                       the run's folder (as tbbuild does, Standard EXE only, refused with a [RunAfterBuild]), wait for the
//                       licence push, send doBuild on the debugger channel, and report the reply, the [LINKER] line and
//                       root push 236; --run-exe runs the built exe through launchOnDesktop (dialogs closed and recorded)
//   --recheck-ms <n>    the handshake wait's re-check timer (default and minimum 100): fs.watch on the stdout file, the
//                       launcher's exit and a dialog end the wait early; the 3-run tables use the default
//
// No polling anywhere: every wait is an event (WebSocket message or close, the launcher's exit or end, fs.watch, a
// child process's close) or one awaited timer of at least 100 ms; the loops left (handshake, cleanup) await one of
// those per turn and are bounded.
//
// Exit codes, as tbbuild's: 0 compiled without errors, 1 the project has errors, 2 the harness
// failed, 3 the compile never settled, 4 the compiler crashed or its connection closed.
//
// ---------------------------------------------------------------------------------------------------------
// What this established, on BETA 995 (win32 stubs). Each line was run; transcripts/ holds the messages of a
// run in probe/decode-app.mjs's format, cmp-tbbuild.mjs the comparison with tbbuild (the 32 projects of the
// install, and a few of our own, agree on exit code, counts and rows) and diff-run10.mjs the page's messages
// beside these.
//
//   --compiler=0     is accepted: the stub wrote its 42 bytes 130-220 ms after its pid, then its banner (81 bytes
//                    in all), opened no dialog, never exited, and compiled. 12345 and abc are accepted as well.
//                    Without --compiler= the stub prints its banner and serves nothing; --pass= and --rootPort=
//                    change nothing under it. Its stdout may be a file.
//   the stub         project.depAware / largeAddressAware choose twinBASIC_win32[_noDEP][_LAA], right the first
//                    time for all four combinations; a wrong one answers LoadProject -4 (DEP), -5 (LAA), -6 (both).
//   not needed       41, 31, the page's debugger requests and fs reads, the user packages in Initialize, the fs
//                    channel (its folder tree only names the files to wait for), the page's Origin and User-Agent
//                    (any Origin is accepted, or none).
//   needed           the whole language JSON, which is what the page builds from locale\en-gb.lang (byte for byte;
//                    languageData() here): {} or nothing opens a modal "missing locale entry" box, which nobody
//                    answers on a private desktop. 243 is answered with 24, each 255 with 4.
//   accepted         package bytes as base64 text (the page), or raw; in one 3.8 MB frame, or in 64 KB fragments.
//   dpi              PreInitialize's dpi changes the icons in the language channel's custom-controls frame:
//                    141 KB at 96, 39.6 KB at 144 (the captures).
//   the licence      push 250 comes about 1 s after StartCompiler; the compile does not wait for it.
//   ending           closing the sockets leaves the compiler running: under --compiler=0 nothing watches its client.
//                    Root request 9 (Shutdown) or 16 (Terminate), no body, ends it with exit code 0 in about 10 ms,
//                    its native debugger with it. A job (tb-launch.ps1's) ends everything if the client dies.
//   a crash          NATIVE EXCEPTION on the debugger channel's output, then the sockets close (code 1006).
//   a second project (unfinished) a second LoadProject on the same compiler answers in 15-35 ms, and the compiler
//                    compiles at once when the project needed a package it did not have yet. When it needed none,
//                    StartCompiler starts no compile, and a changed source file, written through fs 2 or sent as
//                    didChangeV2, starts none either (didChangeV2 gets no answer). The fs tree then holds every
//                    project loaded so far, and AllProjectsLoaded once answered with the previous build path.
//   timing           the compiler's own work dominates: ~140 ms to start, ~0.3-0.4 s in LoadProject after the last
//                    package (the VB package; LoadProject takes ~0.1 s in all for a project without it), 4-6 ms to
//                    compile. The four packages take ~50-80 ms to send as base64, ~40 ms raw.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, fstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync, watch, writeFileSync } from "node:fs";
import net from "node:net";
import os, { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { AppDecoder, ERR, Reader, ROOT_OPS, ROOT_PUSH, parseServerJson } from "../probe/applayer.mjs";
import { Conn } from "../probe/census.mjs";
import { docsImport } from "../tools/docs-root.mjs";

const { launchOnDesktop, summaryLine } = await docsImport("scripts/lib/tb-ide.mjs");
const { makeIdeCopy } = await docsImport("scripts/lib/tb-ide-copy.mjs");
const { buildNumber, findIde } = await docsImport("scripts/lib/tb-install.mjs");
const { laneProjectId, stageProject, unpackProject } = await docsImport("scripts/lib/tb-project.mjs");

const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

// ---------------------------------------------------------------------------------------------
// What the page computes before it talks to the compiler: the stub, the package list, the
// language JSON. Exported so that a scratch script can check them against a capture.

/**
 * The compiler stub for a project: DEP and LAA are the compiler process's own, and must match. win64 has no LAA
 * variant (a 64-bit process is always large-address-aware): twinBASIC_win64[_noDEP].
 */
export function chooseStub(settings, arch = "win32") {
  const dep = settings["project.depAware"] === true;
  const laa = settings["project.largeAddressAware"] === true;
  if (arch === "win64") return `twinBASIC_win64${dep ? "" : "_noDEP"}`;
  return `twinBASIC_win32${dep ? "" : "_noDEP"}${laa ? "_LAA" : ""}`;
}

/** The page's parseQuotedString2 (main.js), character for character. */
export function parseQuotedString2(e) {
  let t = "";
  let o = false;
  let n = false;
  for (const r of e) {
    if (!o) {
      if (r === '"') {
        o = true;
        if (n) t += r;
      } else if (r === "\r") {
        t += r;
      }
      n = false;
    } else if (r === '"') {
      o = false;
      n = true;
    } else {
      t += r;
    }
  }
  return t;
}

/** The page's applyLanguagePack for en-gb (no inheritance): the .lang text to the key/value object. */
export function languageData(text) {
  const data = {};
  let o = `${text}\r\n`;
  o = o.replace(/\/\*[\s\S]*?\*\//g, "");
  o = o.replace(/; /g, "%;%");
  o = o.replace(/;\t/g, "%;%");
  o = o.replace(/;\n/g, "%;%");
  o = o.replace(/;\r\n/g, "%;%");
  for (const e of o.split("%;%")) {
    const t = e.indexOf(":");
    if (t === -1) continue;
    const k = e.slice(0, t).trim().replace(/^[ \t]+/, "");
    data[k] = parseQuotedString2(e.slice(t + 1));
  }
  return data;
}

/** What the page sends as Initialize's language field: JSON.stringify(activeLanguageData). */
export function languageJson(installRoot) {
  let text = readFileSync(path.join(installRoot, "locale", "en-gb.lang"), "utf8");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return JSON.stringify(languageData(text));
}

/** The built-in package folders of an install, in the order the page lists them: sorted, '.' first. */
export function packageFolders(installRoot) {
  const dir = path.join(installRoot, "packages");
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** The packages string of Initialize: every entry ends in '?'. */
export const packagesString = (folders) => folders.map((f) => `${f}?`).join("");

// The licence key: the page asks the host for IDESettings\LicenceKey and sends it in PreInitialize.
// Read-only. It is never printed, logged, written to a file or put in a JSON result.
async function readLicence() {
  const out = await runText("reg", ["query", "HKCU\\Software\\VB and VBA Program Settings\\twinBASIC_IDE\\IDESettings", "/v", "LicenceKey"]);
  const m = /^\s*LicenceKey\s+REG_SZ\s+(.*?)\s*$/m.exec(out);
  return m ? m[1] : "";
}

// ---------------------------------------------------------------------------------------------
// Message encoders: main.js's request0/1/1a/2/2a, byte for byte.

const i32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeInt32LE(n);
  return b;
};
const enc = (s) => (typeof s === "string" ? Buffer.from(s, "utf8") : s);
const body = {
  none: () => Buffer.alloc(0),
  raw: (p) => enc(p),
  i32raw: (i, p) => Buffer.concat([i32(i), enc(p)]),
  a_b: (a, b) => {
    const A = enc(a);
    return Buffer.concat([i32(A.length), A, enc(b)]);
  },
  ij_a_b: (i, j, a, b) => {
    const A = enc(a);
    return Buffer.concat([i32(i ?? 0), i32(j ?? 0), i32(A.length), A, enc(b)]);
  },
};

// The only timer helper: an awaited, one-shot wait. Nothing here polls: a wait is an event (WebSocket message or
// close, a child process's exit or close, fs.watch) or one awaited timer of at least 100 ms.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Race promises against one timer. Resolves with the first promise's value, or "timer"; the timer is always cleared. */
async function raceTimer(ms, ...promises) {
  let timer;
  try {
    return await Promise.race([...promises, new Promise((res) => (timer = setTimeout(res, ms, "timer")))]);
  } finally {
    clearTimeout(timer);
  }
}

/** A program run to its end without blocking the event loop: its standard output as text. Never rejects; ends it at timeoutMs. */
function runText(cmd, args, timeoutMs = 60000) {
  return new Promise((resolve) => {
    let out = "";
    let p;
    try {
      p = spawn(cmd, args, { windowsHide: true, stdio: ["ignore", "pipe", "ignore"], timeout: timeoutMs });
    } catch {
      resolve("");
      return;
    }
    p.stdout.on("data", (d) => {
      out += d;
    });
    p.on("error", () => resolve(out));
    p.on("close", () => resolve(out)); // "close", not "exit": the last of the output can still be in the pipe at "exit"
  });
}
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const fmt = (ms) => (ms == null ? "-" : ms.toFixed(1));
const utf8 = (b) => Buffer.from(b).toString("utf8");

// ---------------------------------------------------------------------------------------------
// One WebSocket, with a record of every frame on it (kept for the transcript, decoded after the run).

let WS = null; // the WebSocket class: Node's own, or `ws` for --frag

class Chan {
  /**
   * @param {string} name   root | fs | language | debugger
   * @param {object} run    the run's state: run.rec, run.t0, run.cfg
   */
  constructor(name, url, run) {
    this.name = name;
    this.url = url;
    this.run = run;
    this.binary = name === "root" || name === "fs";
    this.nextId = 0;
    this.pending = new Map();
    this.closed = false;
    this.closing = false;
    this.openedAt = null;
    this.onPush = () => {};
    this.onObject = () => {};
    this.onClose = () => {};
  }

  open() {
    return new Promise((resolve, reject) => {
      const c = this.run.cfg;
      // --origin and --ua need the `ws` package: Node's own WebSocket sends no Origin and a fixed User-Agent
      const ws = c.origin || c.ua ? new WS(this.url, { origin: c.origin, headers: c.ua ? { "User-Agent": c.ua } : undefined }) : new WS(this.url);
      this.ws = ws;
      ws.binaryType = "arraybuffer";
      const fail = (e) => reject(new Error(`${this.name}: connect failed (${e?.message ?? e?.code ?? "error"})`));
      ws.onopen = () => {
        this.openedAt = performance.now();
        resolve();
      };
      ws.onerror = (e) => {
        if (this.openedAt == null) fail(e);
      };
      ws.onclose = (e) => {
        this.closed = true;
        for (const [, p] of this.pending) p.reject(new Error(`${this.name}: connection closed (code ${e.code ?? "?"})`));
        this.pending.clear();
        if (!this.closing) this.onClose(e);
      };
      ws.onmessage = (e) => this.#message(e.data);
    });
  }

  #record(dir, opcode, payload) {
    this.run.rec.push({ t: performance.now() * 1000, chan: this.name, dir, opcode, payload });
  }

  #message(data) {
    const isText = typeof data === "string";
    const buf = isText ? Buffer.from(data, "utf8") : Buffer.from(data);
    this.#record("S", isText ? 1 : 2, buf);
    if (this.binary) {
      if (buf.length < 8) return;
      const id = buf.readInt32LE(0);
      const code = buf.readInt32LE(4);
      const payload = buf.subarray(8);
      if (id === -1) {
        try {
          this.onPush(code, payload);
        } catch (e) {
          this.run.notes.push(`${this.name}: the handler of push ${code} failed (${e.message})`);
        }
      } else {
        const p = this.pending.get(id);
        if (p) {
          this.pending.delete(id);
          clearTimeout(p.timer);
          p.resolve({ code, payload });
        }
      }
    } else {
      let objs;
      try {
        objs = parseServerJson(buf).objs;
      } catch (e) {
        this.run.notes.push(`${this.name}: a server frame did not parse (${e.message})`);
        return;
      }
      for (const { o } of objs) {
        try {
          this.onObject(o);
        } catch (e) {
          this.run.notes.push(`${this.name}: a handler failed (${e.message})`);
        }
      }
    }
  }

  #send(buf, isText) {
    this.#record("R", isText ? 1 : 2, this.run.sanitize ? this.run.sanitize(this.name, buf) : buf);
    const frag = this.run.cfg.frag;
    if (frag && !isText && buf.length > frag) {
      for (let off = 0; off < buf.length; off += frag) {
        const last = off + frag >= buf.length;
        this.ws.send(buf.subarray(off, off + frag), { binary: true, fin: last });
      }
    } else this.ws.send(isText ? buf.toString("utf8") : buf);
  }

  /** A client request on a binary channel: u8 opcode, i32 id, body. Resolves with { code, payload }. */
  request(op, bodyBuf, { timeout = 30000 } = {}) {
    const id = this.nextId++;
    const frame = Buffer.concat([Buffer.from([op]), i32(id), bodyBuf]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${this.name}: no reply to request ${id} (op ${op}, ${ROOT_OPS[op]?.[0] ?? "?"}) within ${timeout} ms`));
      }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.#send(frame, false);
      } catch (e) {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(new Error(`${this.name}: send failed (${e.message})`));
      }
    });
  }

  /** A client message on a JSON channel: a text frame. */
  sendObject(o) {
    this.#send(Buffer.from(JSON.stringify(o), "utf8"), true);
  }

  /** The language channel's textDocument/didChangeV2 as the page sends it: ":<length of the JSON>,<JSON><the file's whole text>". */
  sendDidChange(uri, text, version = 1) {
    const params = { textDocument: { uri, version }, contentChanges: "", isActiveEditor: false, caretColumn: 1, caretLine: 1 };
    const json = JSON.stringify({ id: this.nextId++, method: "textDocument/didChangeV2", params });
    this.#send(Buffer.from(`:${Buffer.byteLength(json)},${json}${text}`, "utf8"), true);
  }

  close() {
    this.closing = true;
    try {
      this.ws?.close();
    } catch {}
  }
}

// ---------------------------------------------------------------------------------------------
// The compile-done rule (probe/live.mjs): done when every source file has published since the
// latest compilationStarted.

const NOT_SOURCES = new Set([1, 7]); // specialItemId: References, Packages
const uriOf = (p) => `twinbasic:${p.startsWith("/") ? p : `/${p}`}`;

// From fs 0's tree: `sources` are the .twin files outside References and Packages, which the compile-done
// rule waits for; `files` is every file in the tree, which is what the page's problems panel can show rows for.
function treeSources(tree) {
  const sources = new Set();
  const files = new Set();
  const walk = (e, p, excluded) => {
    const q = `${p}/${e.name}`;
    const out = excluded || NOT_SOURCES.has(e.specialItemId);
    if (e.entries) for (const x of e.entries) walk(x, q, out);
    else {
      files.add(uriOf(q));
      if (!out && /\.twin$/i.test(e.name)) sources.add(uriOf(q));
    }
  };
  for (const x of tree.entries ?? []) walk(x, "", false);
  return { sources, files };
}

class CompileTracker {
  constructor() {
    this.sources = null;
    this.compile = null; // { id, t, published: Map(uri -> params), order: [uri] }
    this.starts = []; // every compilationStarted: { id, t }
    this.done = null; // { at, compile }
    this.listeners = [];
    this.quiet = 0; // --skip-fs: with no file tree, done = publishes, then this many ms of silence
    this.qt = null;
    this.lastAt = null;
  }
  setSources(sources) {
    this.sources = sources;
    this.#check(performance.now());
  }
  setQuiet(ms) {
    this.quiet = ms;
  }
  reset() {
    this.sources = null;
    this.compile = null;
    this.done = null;
    this.listeners = [];
  }
  #arm() {
    if (!this.quiet) return;
    clearTimeout(this.qt);
    this.qt = setTimeout(() => {
      const c = this.compile;
      if (!c || this.done || !c.published.size) return;
      this.done = { at: this.lastAt, compile: c };
      for (const l of this.listeners) l(this.done);
    }, this.quiet);
  }
  started(id, t) {
    this.starts.push({ id, t });
    this.compile = { id, t, published: new Map(), order: [] };
    this.done = null;
    this.#arm();
  }
  published(uri, params, t) {
    if (!this.compile) return;
    if (!this.compile.published.has(uri)) this.compile.order.push(uri);
    this.compile.published.set(uri, params);
    this.lastAt = t;
    this.#check(t);
    this.#arm();
  }
  #check(t) {
    const c = this.compile;
    if (!c || this.done || !this.sources?.size) return;
    for (const s of this.sources) if (!c.published.has(s)) return;
    this.done = { at: t, compile: c };
    for (const l of this.listeners) l(this.done);
  }
  whenDone(timeout) {
    if (this.done) return Promise.resolve(this.done);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const c = this.compile;
        const missing = c && this.sources ? [...this.sources].filter((s) => !c.published.has(s)) : null;
        reject(
          Object.assign(
            new Error(
              `no finished compile within ${timeout} ms (latest compilationStarted ${c?.id ?? "none"}, ${
                this.sources ? `${this.sources.size} source file(s)` : "fs tree not read"
              }${missing?.length ? `, unpublished: ${missing.join(" ")}` : ""})`,
            ),
            { code: "NEVER_SETTLED" },
          ),
        );
      }, timeout);
      this.listeners.push((d) => {
        clearTimeout(timer);
        resolve(d);
      });
    });
  }
}

// tbbuild's rows: {SEVERITY} <path> [line,col]: <TBnnnn message>, from the problems panel. The
// panel keeps a file's diagnostics in the order the compiler published them and sorts the files by
// the lower-cased base name, a file with an equal name going in before the existing one
// (addSubNode in main.js); the caption is `<span>code</span>message`, which tbbuild strips of tags.
const LABEL = { 1: "{ERROR}", 2: "{WARNING}", 3: "{INFO}", 4: "{HINT}" };
const baseName = (uri) => uri.slice(uri.lastIndexOf("/") + 1);

// `known` is the set of file URIs of the fs tree: the page ignores a publish for a file it has no node for (the
// custom-controls package publishes `twinbasic://Sources/Misc.twin`, say), and so does this. Null without a tree.
function buildRows(compile, known) {
  const kept = (u) => !known || known.has(u);
  const arrival = compile.order.filter((u) => kept(u) && (compile.published.get(u).diagnostics ?? []).length);
  const ordered = [];
  for (const file of arrival) {
    const u = baseName(file).toLowerCase();
    let i = 0;
    while (i < ordered.length && u > baseName(ordered[i]).toLowerCase()) i++;
    ordered.splice(i, 0, file);
  }
  const rows = [];
  const counts = [0, 0, 0, 0]; // errors, warnings, hints, infos, from the compiler's own counts
  for (const [uri, params] of compile.published) {
    if (!kept(uri)) continue;
    counts[0] += params.errorCount ?? 0;
    counts[1] += params.warningCount ?? 0;
    counts[2] += params.hintCount ?? 0;
    counts[3] += params.infoCount ?? 0;
  }
  const seen = [0, 0, 0, 0];
  for (const uri of ordered) {
    for (const d of compile.published.get(uri).diagnostics) {
      const caption = `<span>${d.code ? d.code : "TB5000"}</span>${d.message}`;
      const text = caption.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
      const line = (d.range?.start?.line ?? 0) + 1;
      const col = (d.range?.start?.character ?? 0) + 1;
      rows.push(`${LABEL[d.severity] ?? `{SEVERITY${d.severity}}`} ${uri.replace(/^twinbasic:/, "")} [${line},${col}]: ${text}`);
      const k = { 1: 0, 2: 1, 4: 2, 3: 3 }[d.severity];
      if (k !== undefined) seen[k]++;
    }
  }
  return { rows, counts, rowCounts: seen };
}

// ---------------------------------------------------------------------------------------------
// The transcript, in decode-app.mjs's format, from the recorded frames.

function buildTranscript(run) {
  const out = [];
  const byChan = new Map();
  for (const r of run.rec) {
    if (!byChan.has(r.chan)) byChan.set(r.chan, []);
    byChan.get(r.chan).push(r);
  }
  // the transcript's clock starts when the root socket opened, as the captures' starts at the first packet
  const tBase = run.conns.root ? run.conns.root.openedAt * 1000 : run.rec.length ? Math.min(...run.rec.map((r) => r.t)) : 0;
  const ms = (t) => ((t - tBase) / 1000).toFixed(3).padStart(10);
  const stats = [];
  for (const chan of ["root", "fs", "language", "debugger"]) {
    const msgs = byChan.get(chan);
    if (!msgs) continue;
    const info = run.conns[chan];
    if (!info) continue;
    const conn = new Conn(info.id, run.compilerPid, null, info.lport, info.port);
    conn.upgradePath = `GET /%7B${run.key.slice(1, -1)}%7D/${chan} HTTP/1.1`;
    const dec = new AppDecoder(conn, { full: false });
    out.push("=".repeat(110));
    out.push(`conn #${info.id}  pid ${run.compilerPid}  port ${info.port}  channel ${chan}  passkey/id ${run.key}`);
    out.push(`  upgrade: ${conn.upgradePath}   opened ${ms(info.openedAt * 1000).trim()}ms   messages ${msgs.length}`);
    for (const m of msgs) {
      const r = dec.decode({ t: m.t, dir: m.dir, opcode: m.opcode, payload: m.payload });
      const parts = r.text.split("\n");
      const hd = `${ms(m.t)}  ${m.dir === "R" ? "C->S" : "S->C"}  ${chan.padEnd(8)}  `;
      out.push(hd + parts[0]);
      for (const p of parts.slice(1)) out.push(" ".repeat(hd.length) + p);
    }
    const fin = dec.finish();
    if (fin.unrepliedReq.length) out.push(`  requests with no reply in capture: ${fin.unrepliedReq.join(", ")}`);
    out.push("");
    stats.push(dec.st);
  }
  out.push("=".repeat(110));
  out.push("CHECKS");
  for (const s of stats.filter((x) => x.chan === "root")) {
    const cx = s.ctx;
    out.push(`  root: client opcodes in order [${s.opSeq.join(",")}] = [${s.opSeq.map((o) => ROOT_OPS[o]?.[0] ?? `op${o}`).join(", ")}]`);
    out.push(`    request ids in order [${s.reqIds.join(",")}] ${s.reqIds.every((v, i) => v === i) ? "(counter from 0, +1 each)" : "(NOT a plain 0.. counter)"}`);
    out.push(`    server pushes in order [${s.pushSeq.map((p) => `${p}:${ROOT_PUSH[p] ?? "?"}`).join(", ")}]`);
    out.push(`    PreInitialize reply compilerPid=${cx.compilerPid} ${cx.compilerPid === run.compilerPid ? "== the process we started" : "!= the process we started"}`);
  }
  for (const s of stats) out.push(`  ${s.chan}: decoded ${s.ok}, UNPARSED ${s.unparsed}, unspec ${s.unspec}, trailing ${s.trailing}`);
  return `${out.join("\n")}\n`;
}

// ---------------------------------------------------------------------------------------------
// A private copy of the install, the way probe/session.mjs makes one.

function prepareCopy(cfg) {
  const dest = path.resolve(cfg.copyDir);
  const ide = findIde(cfg.ide);
  if (!ide || !existsSync(ide)) throw new Error(`no twinBASIC IDE found${ide ? `: ${ide}` : ""} (pass --ide, set TB_IDE, or unpack one on the Desktop)`);
  const found = buildNumber(ide);
  if (found !== null && found < 1010) throw new Error(`refusing: ${ide} is BETA ${found}; the launcher work runs BETA 1010 or later (before it the compiler did not check the licence). Pass --ide or set TB_IDE naming a newer install.`);
  const build =/twinBASIC_IDE_BETA_(\d+)/.exec(ide)?.[1];
  const existing = build ? path.join(dest, `twinBASIC_IDE_BETA_${build}`) : null;
  if (cfg.reuseCopy && existing && existsSync(path.join(existing, ".tbharness-ide-copy"))) {
    return { exe: path.join(existing, "twinBASIC.exe"), root: existing, dest, build, reused: true };
  }
  const exe = makeIdeCopy({ ide, dest });
  return { exe, root: path.dirname(exe), dest, build, reused: false };
}

// Processes whose image is under the copy: listed, and ended by PID.
async function strayProcesses(root, kill) {
  const script =
    `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '${root.replace(/'/g, "''")}\\*' } | ForEach-Object { ` +
    `${kill ? "Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; " : ""}"$($_.ProcessId) $($_.Name)" }`;
  const out = await runText("powershell", ["-NoProfile", "-NonInteractive", "-Command", script]);
  return out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

// Machine-wide CPU load from os.cpus() deltas. Other sessions run builds and test suites on this machine,
// and a timing taken while it is busy says little about the compiler: every run records the load it ran
// under, and --wait-quiet <pct> holds a run back until the load over the last second is below pct.
const cpuTimes = () => {
  let idle = 0;
  let total = 0;
  for (const c of os.cpus()) {
    idle += c.times.idle;
    total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
  }
  return { idle, total };
};
const loadBetween = (a, b) => (b.total === a.total ? 0 : 100 * (1 - (b.idle - a.idle) / (b.total - a.total)));
async function waitQuiet(maxLoad, maxWaitMs) {
  const until = performance.now() + maxWaitMs;
  let load = 100;
  for (;;) {
    const a = cpuTimes();
    await sleep(1000);
    load = loadBetween(a, cpuTimes());
    if (load <= maxLoad || performance.now() > until) return load;
  }
}

// ---------------------------------------------------------------------------------------------
// One run: one compiler, one compile.

async function runOnce(cfg, prep, runIndex) {
  const run = {
    cfg,
    rec: [],
    notes: [],
    marks: [],
    conns: {},
    t0: performance.now(),
    key: "",
    compilerPid: null,
    sanitize: null,
    dialogs: [],
    pushes: [],
    wake: null, // set while a waitEvent() is pending: the event sources call run.wake("name")
  };
  const log = (s) => {
    if (cfg.verbose) console.error(`[${((performance.now() - run.t0) / 1).toFixed(1).padStart(8)} ms] ${s}`);
  };
  // One wait that several event sources can end: whichever calls run.wake(name) first, or the timer (ms >= 100),
  // settles it with its name. The caller re-checks its condition after each wake, so a missed or late event costs
  // at most one timer period. There is no loop in here and nothing under 100 ms.
  const waitEvent = (ms) =>
    new Promise((resolve) => {
      let timer;
      const settle = (src) => {
        clearTimeout(timer);
        run.wake = null;
        resolve(src);
      };
      timer = setTimeout(settle, Math.max(100, ms), "timer");
      run.wake = settle;
    });
  const mark = (name, extra = {}) => {
    const t = performance.now();
    run.marks.push({ name, t, ...extra });
    log(name + (Object.keys(extra).length ? ` ${JSON.stringify(extra)}` : ""));
    return t;
  };
  const result = { run: runIndex, exit: 2, message: null };
  let handle = null;
  let exited = null;
  const work = mkdtempSync(path.join(tmpdir(), "lr-headless-run-"));
  let abortFlow;
  const aborted = new Promise((_, rej) => {
    abortFlow = rej;
  });
  aborted.catch(() => {}); // a rejection nobody awaits yet is not an unhandled one
  const chans = [];
  let tracker = null;
  let crash = null; // the first NATIVE EXCEPTION line the debugger channel carried
  const onSigint = () => abortFlow(Object.assign(new Error("interrupted"), { code: "SIGINT" }));
  process.on("SIGINT", onSigint);

  try {
    // -- the project's settings, for the stub ------------------------------------------------
    let proj = path.resolve(cfg.project);
    let settings = {};
    if (!cfg.noUnpack) {
      const dir = path.join(work, "unpacked");
      unpackProject(proj, dir);
      let txt = readFileSync(path.join(dir, "Settings"), "utf8");
      if (txt.charCodeAt(0) === 0xfeff) txt = txt.slice(1);
      settings = JSON.parse(txt);
      if (cfg.build) {
        // --build: a build writes where project.buildPath says, and the template's default opens a Save dialog; so
        // the project is staged as tbbuild does it (an explicit file in a folder of this run, a project id of the
        // harness's own, packed again) and the staged copy is what is loaded. Only a Standard EXE with no
        // [RunAfterBuild]: an ActiveX DLL or control registers its classes in HKCU, and the other runs code.
        if (settings["project.buildType"] !== "Standard EXE") throw new Error(`--build refuses a project whose type is ${JSON.stringify(settings["project.buildType"])}: only a Standard EXE`);
        for (const f of readdirSync(path.join(dir, "Sources"), { recursive: true })) {
          if (/\.(twin|tbx|cls|bas|frm)$/i.test(f) && /RunAfterBuild/i.test(readFileSync(path.join(dir, "Sources", f), "utf8"))) throw new Error(`--build refuses a project with a [RunAfterBuild] procedure (${f})`);
        }
        if (!cfg.asIs) {
          const outDir = path.join(work, "out");
          mkdirSync(outDir, { recursive: true });
          proj = path.join(work, "staged.twinproj");
          stageProject({ src: dir, stage: path.join(work, "stage"), project: proj, settings: { "project.buildPath": path.join(outDir, "${ProjectName}_${Architecture}.${FileExtension}"), "project.id": laneProjectId(3, process.pid) } });
          result.staged = proj;
        }
        // --as-is: the project file as given, with the build path it holds (a step-1b replay: the same input
        // as an IDE run's, with --load-op2 and --answer24 choosing how it reaches the compiler)
      }
    }
    const stubName = cfg.variant ?? chooseStub(settings, cfg.arch);
    const stub = path.join(prep.root, "bin", `${stubName}.exe`);
    if (!existsSync(stub)) throw new Error(`no such stub: ${stub}`);
    result.stub = stubName;
    result.settings = { depAware: settings["project.depAware"], largeAddressAware: settings["project.largeAddressAware"] };
    mark("settings read, stub chosen", { stub: stubName });

    // -- the compiler -------------------------------------------------------------------------
    const stdoutFile = path.join(work, "compiler-stdout.bin");
    if (cfg.waitQuiet) result.loadBefore = await waitQuiet(cfg.waitQuiet, 180000);
    const cpu0 = cpuTimes();
    const tLaunch = mark("launch");
    handle = await launchOnDesktop({
      exe: stub,
      args: [...(cfg.compilerArg === "none" ? [] : [`--compiler=${cfg.compilerArg}`]), ...cfg.extraArgs],
      tag: `lr-headless-${process.pid}-${runIndex}`,
      job: true,
      env: { ...process.env },
      stdout: stdoutFile,
      dialogs: "close",
    });
    result.compilerPid = run.compilerPid = handle.pid;
    result.launcherPid = handle.launcher.pid;
    mark("pid known", { pid: handle.pid });
    handle.exited.then((c) => {
      exited = { code: c, at: performance.now() };
      run.wake?.("exited");
    });
    // dialogs the launcher reports on its stdout, live
    let outText = "";
    handle.launcher.stdout.on("data", (d) => {
      outText += d;
      for (const m of outText.matchAll(/^dialog ([A-Za-z0-9+/=]+)\s*$/gm)) {
        try {
          const dlg = JSON.parse(Buffer.from(m[1], "base64").toString("utf8"));
          if (!run.dialogs.some((x) => x.raw === m[1])) {
            run.dialogs.push({ raw: m[1], title: dlg.title, text: dlg.text });
            // the launcher has already pressed OK; the run goes on only under --ignore-dialogs
            if (!cfg.ignoreDialogs) abortFlow(Object.assign(new Error(`the compiler opened a dialog: ${JSON.stringify(dlg.title)} ${JSON.stringify(dlg.text)}`), { code: "DIALOG" }));
            run.wake?.("dialog");
          }
        } catch {}
      }
    });

    // While the compiler starts: read the packages it will ask for (the page reads each when asked;
    // here it is hidden behind the compiler's own start-up), and warm up Node's WebSocket.
    const wanted = new Set();
    const refs = (settings["project.references"] ?? []).filter((r) => r.isCompilerPackage).map((r) => String(r.id).toUpperCase());
    for (const f of prep.folders) {
      const g = /\{[0-9A-Fa-f-]{36}\}/.exec(f)?.[0]?.toUpperCase();
      if (f.startsWith(".") || (g && refs.includes(g))) wanted.add(f);
    }
    const pkgCache = new Map();
    const loadPackage = (id) => {
      let v = pkgCache.get(id);
      if (!v) {
        const file = path.join(prep.root, "packages", id, "package.twinproj");
        if (!existsSync(file)) return null;
        const raw = readFileSync(file);
        v = { raw, b64: cfg.rawPackages ? null : Buffer.from(raw.toString("base64"), "latin1") };
        pkgCache.set(id, v);
      }
      return v;
    };
    if (!cfg.lazyPackages) for (const id of wanted) loadPackage(id);
    mark("packages preloaded", { n: pkgCache.size });
    const warm = warmUp();

    // -- the 42-byte handshake ------------------------------------------------------------------
    // Event-driven, no polling: fs.watch on the stdout file wakes the wait when the file changes, the launcher's
    // exit and a dialog wake it too (run.wake), and one awaited timer of 100 ms makes a re-check in case Windows
    // reports a size change late (the compiler writes the 42 bytes and keeps the file open). The first wake after
    // which the 42 bytes are there is recorded as the source, and every wake is counted.
    const fd = openSync(stdoutFile, "r");
    let hand = null;
    const hsWakes = { "fs.watch": 0, timer: 0, exited: 0, dialog: 0 };
    const hsLog = []; // each wake: its source and the ms since the pid was known
    const tPid = run.marks.find((m) => m.name === "pid known").t;
    let hsSource = null;
    let watcher = null;
    try {
      try {
        watcher = watch(stdoutFile, () => run.wake?.("fs.watch"));
        watcher.on("error", () => {});
      } catch (e) {
        run.notes.push(`fs.watch on the stdout file failed (${e.message}); the handshake wait uses its timer alone`);
      }
      const deadline = performance.now() + cfg.handshakeTimeout;
      let source = "first check";
      for (;;) {
        if (fstatSync(fd).size >= 42) {
          const b = Buffer.alloc(42);
          readSync(fd, b, 0, 42, 0);
          hand = b;
          hsSource = source;
          break;
        }
        if (exited) break;
        if (run.dialogs.length && !cfg.ignoreDialogs) break;
        const left = deadline - performance.now();
        if (left <= 0) break;
        source = await waitEvent(cfg.recheckMs); // an event, or the re-check timer: never a poll
        hsLog.push({ by: source, ms: Math.round(performance.now() - tPid) });
        hsWakes[source] = (hsWakes[source] ?? 0) + 1;
      }
      result.stdoutBytes = fstatSync(fd).size;
    } finally {
      watcher?.close();
      closeSync(fd);
    }
    result.handshakeWait = { seenBy: hsSource, wakes: hsWakes, log: hsLog };
    if (!hand) {
      const why = exited
        ? `the compiler exited with code ${exited.code} (stdout ${result.stdoutBytes} bytes)`
        : run.dialogs.length
          ? `a dialog opened (${run.dialogs.map((d) => JSON.stringify(d.title)).join(", ")})`
          : `no handshake within ${cfg.handshakeTimeout} ms (stdout ${result.stdoutBytes} bytes)`;
      throw new Error(`--compiler=${cfg.compilerArg} was not accepted: ${why}`);
    }
    const port = hand.readUInt32LE(0);
    const key = hand.subarray(4, 42).toString("latin1");
    if (!/^\{[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}\}$/.test(key)) throw new Error(`the handshake does not hold a braced GUID: ${JSON.stringify(key)}`);
    run.key = key;
    result.rootPort = port;
    result.passKey = key; // the compiler's per-process key: not the licence
    mark("handshake", { port, seenBy: hsSource, wakes: hsWakes });
    await warm; // already finished: the compiler takes ~190 ms to start

    // -- the root channel -------------------------------------------------------------------------
    const licence = prep.licence;
    run.sanitize = (chan, buf) => {
      // PreInitialize's frame carries the licence key: the record keeps the same frame with the key
      // blanked, so that nothing decoded from it, ever, holds the key.
      if (chan === "root" && buf[0] === 22 && licence && buf.length > licence.length) {
        const c = Buffer.from(buf);
        c.fill(0x2a, c.length - Buffer.byteLength(licence), c.length);
        return c;
      }
      return buf;
    };
    const mk = (name, p) => {
      const c = new Chan(name, `ws://localhost:${p}/${key}/${name}`, run);
      c.portNumber = p;
      chans.push(c);
      return c;
    };
    const root = mk("root", port);
    let rootClosed = null;
    let rootGoneAt;
    const rootGone = new Promise((res) => (rootGoneAt = res)); // settles when the compiler closes the root socket (not when we do)
    root.onClose = (e) => {
      rootClosed = e;
      rootGoneAt("root closed");
      abortFlow(Object.assign(new Error(`the root connection closed (code ${e.code})`), { code: "CLOSED" }));
    };
    const gotLicence = { result: null, at: null };
    let licencePushed;
    const licenceArrived = new Promise((res) => (licencePushed = res)); // settles on push 250
    let buildCompleted = false;
    root.onPush = (code, payload) => {
      run.pushes.push({ t: performance.now(), code });
      if (code === 243) {
        // MassageSettings: [i32 flags][settings JSON]. The page answers 24; empty keeps the project's own.
        // --answer24 <file>: the file's bytes are the answer (flags 0), as tblaunch's build mode sends its changed copy.
        root.request(24, body.i32raw(0, cfg.answer24 ? readFileSync(cfg.answer24) : ""), { timeout: 30000 }).catch(() => {});
      } else if (code === 255) {
        const id = utf8(payload);
        const t = performance.now();
        const v = loadPackage(id);
        if (!v) {
          abortFlow(Object.assign(new Error(`the compiler asked for package ${JSON.stringify(id)}, which the install copy does not have`), { code: "PACKAGE" }));
          return;
        }
        run.pkgSupplied = (run.pkgSupplied ?? 0) + 1;
        run.pkgBytes = (run.pkgBytes ?? 0) + v.raw.length;
        run.pkgFirst ??= t;
        root.request(4, body.a_b(id, cfg.rawPackages ? v.raw : v.b64), { timeout: 60000 }).then(() => {
          run.pkgLast = performance.now();
        }, () => {});
      } else if (code === 250) {
        gotLicence.result = payload.length >= 4 ? payload.readInt32LE(0) : null;
        gotLicence.at = performance.now();
        licencePushed("push 250");
      } else if (code === 236) {
        buildCompleted = true;
        run.buildPush?.(performance.now()); // --build: root push BuildCompleted
      } else {
        run.notes.push(`unhandled root push ${code} (${ROOT_PUSH[code] ?? "?"}), ${payload.length} bytes`);
      }
    };
    await Promise.race([root.open(), aborted]);
    run.conns.root = { id: 1, port, lport: 0, openedAt: root.openedAt };
    mark("root connected");

    // PreInitialize: dpi*96, then "<trace>,<llvmThreads>,<slowMs>,<keepCache>,<licenceKey>"
    {
      const r = await Promise.race([root.request(22, body.i32raw(Math.round(cfg.dpi * 96), `0,1,10000,1,${licence}`)), aborted]);
      if (r.code !== 0 || r.payload.length < 4) throw new Error(`PreInitialize failed (code ${r.code})`);
      const pid = r.payload.readInt32LE(0);
      if (pid !== handle.pid) run.notes.push(`PreInitialize returned pid ${pid}, not the ${handle.pid} that was started`);
      mark("PreInit reply", { pid });
    }

    // Initialize: flags, 0, the packages string, the language JSON
    let ports;
    {
      const lang = cfg.lang === "empty" ? "" : cfg.lang === "min" ? "{}" : prep.language;
      const initFolders = cfg.packages === "needed" ? prep.folders.filter((f) => wanted.has(f)) : prep.folders;
      run.initPackages = initFolders.length;
      const r = await Promise.race([root.request(0, body.ij_a_b(cfg.flags, 0, packagesString(initFolders), lang)), aborted]);
      if (r.code !== 0) throw new Error(`Initialize failed (code ${r.code}${ERR[r.code] ? `, ${ERR[r.code]}` : ""})`);
      const rd = new Reader(r.payload);
      ports = { fs: rd.i32(), debugger: rd.i32(), language: rd.i32(), formImage: rd.i32(), liveBackup: rd.i32() };
      run.serverID = utf8(rd.rest());
      result.ports = ports;
      mark("Initialize reply", ports);
    }

    // LoadProject: the path. The pushes (243, 255 x n) are answered by root.onPush while this is pending.
    {
      // --load-op2 <container>: LoadProjectFromMemory (op 2), as the page loads after a target switch: the container as
      // base64 text, then the project's path (--op2-path, default the project given).
      const r = await Promise.race([
        cfg.loadOp2
          ? root.request(2, body.a_b(readFileSync(cfg.loadOp2).toString("base64"), cfg.op2Path ?? proj), { timeout: 120000 })
          : root.request(1, body.raw(proj), { timeout: 120000 }),
        aborted,
      ]);
      if (r.code !== 0) {
        throw new Error(`LoadProject replied ${r.code} ${ERR[r.code] ?? "(unknown error)"}${r.code <= -4 && r.code >= -6 ? ` -- the stub ${stubName} does not match the project's DEP/LAA settings` : ""}`);
      }
      const f = utf8(r.payload).split("|||");
      result.projectInfo = { name: f[5], version: f.slice(0, 4).join("."), visibility: f[8] };
      mark("LoadProject reply", { packages: run.pkgSupplied ?? 0, packageBytes: run.pkgBytes ?? 0 });
    }
    if (cfg.send41) {
      const r = await Promise.race([root.request(41, body.none()), aborted]);
      mark("41 reply", { bytes: r.payload.length });
    }
    {
      const r = await Promise.race([root.request(3, body.none()), aborted]);
      if (r.code !== 0) throw new Error(`AllProjectsLoaded failed (code ${r.code})`);
      result.buildPath = utf8(r.payload);
      mark("AllProjectsLoaded reply");
    }

    // The auxiliary sockets, before StartCompiler: a compile can take 4 ms.
    const fsC = cfg.skipFs ? null : mk("fs", ports.fs);
    const langC = mk("language", ports.language);
    const dbgC = mk("debugger", ports.debugger);
    tracker = new CompileTracker();
    if (cfg.skipFs) tracker.setQuiet(300);
    langC.onObject = (o) => {
      if (o.method === "textDocument/publishDiagnostics" && o.params) tracker.published(o.params.uri, o.params, performance.now());
    };
    dbgC.onObject = (o) => {
      run.dbgHook?.(o); // --build: collects the build's output events and its reply
      if (o.type === "event" && o.event === "compilationStarted") tracker.started(o.body?.compileId, performance.now());
      else if (o.type === "event" && o.event === "output" && typeof o.body?.output === "string" && /NATIVE EXCEPTION/.test(o.body.output) && !crash) {
        // The compiler runs user code and the compile in one process: a crash is in the console, and the
        // sockets close a moment later. Give the compile 2 s to finish anyway, then call it a crash.
        crash = o.body.output.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
        setTimeout(() => abortFlow(Object.assign(new Error(`the compiler crashed: ${crash}`), { code: "CRASH" })), 2000);
      }
    };
    for (const c of [fsC, langC, dbgC].filter(Boolean)) {
      c.onClose = (e) => {
        if (!tracker.done) abortFlow(Object.assign(new Error(`the ${c.name} connection closed (code ${e.code})`), { code: "CLOSED" }));
      };
    }
    await Promise.race([Promise.all([fsC?.open(), langC.open(), dbgC.open()]), aborted]);
    if (fsC) run.conns.fs = { id: 2, port: ports.fs, lport: 0, openedAt: fsC.openedAt };
    run.conns.language = { id: 3, port: ports.language, lport: 0, openedAt: langC.openedAt };
    run.conns.debugger = { id: 4, port: ports.debugger, lport: 0, openedAt: dbgC.openedAt };
    mark("fs, language, debugger connected");
    let knownFiles = null; // every file URI of the fs tree
    if (fsC) {
      const r = await Promise.race([fsC.request(0, body.none()), aborted]);
      if (r.code !== 0) throw new Error(`fs DownloadFolderStructure failed (code ${r.code})`);
      const tree = JSON.parse(utf8(r.payload.subarray(8)));
      const { sources, files } = treeSources(tree);
      knownFiles = files;
      result.sources = [...sources].map((u) => u.replace(/^twinbasic:/, ""));
      result.fileCount = files.size;
      tracker.setSources(sources);
      mark("fs tree read", { sources: sources.size, files: files.size });
    } else {
      mark("fs tree read", { skipped: true });
    }

    // StartCompiler: a private common folder (never the user's %APPDATA%\twinBASIC\)
    const common = `${path.join(work, "common")}\\`;
    for (const sub of ["packages", "themes", "locale", "addins\\win32", "addins\\win64"]) mkdirSync(path.join(common, sub), { recursive: true });
    const tStart = mark("StartCompiler sent");
    {
      const r = await Promise.race([root.request(40, body.raw(common)), aborted]);
      if (r.code !== 0) throw new Error(`StartCompiler failed (code ${r.code})`);
      mark("StartCompiler reply");
    }
    if (cfg.send31) {
      const r = await Promise.race([root.request(31, body.raw(common)), aborted]);
      mark("31 reply", { code: r.code });
    }

    // -- the compile ----------------------------------------------------------------------------------
    let done;
    try {
      done = await Promise.race([tracker.whenDone(cfg.timeout * 1000), aborted]);
    } catch (e) {
      if (e.code === "NEVER_SETTLED") {
        result.exit = crash ? 4 : 3;
        result.message = crash ? `the compiler crashed: ${crash}` : e.message;
        throw Object.assign(e, { handled: true });
      }
      throw e;
    }
    run.marks.push({ name: "compile done", t: done.at });
    log("compile done");
    result.cpuLoad = loadBetween(cpu0, cpuTimes()); // machine-wide, launch to compile done
    result.compilationStarts = tracker.starts.map((s) => s.id);
    result.sourcesPublished = done.compile.published.size;
    if (crash) {
      result.exit = 4;
      result.message = `the compiler crashed: ${crash}`;
    }
    const { rows, counts, rowCounts } = buildRows(done.compile, knownFiles);
    result.rows = rows;
    result.counts = counts;
    const unknownUris = [...done.compile.published.keys()].filter((u) => knownFiles && !knownFiles.has(u));
    if (unknownUris.length) run.notes.push(`published for files that are not in the fs tree, left out: ${unknownUris.join(" ")}`);
    if (rowCounts.some((n, i) => n !== counts[i])) run.notes.push(`rows by severity ${rowCounts.join("/")} disagree with the compiler's counts ${counts.join("/")}`);
    if (result.exit === 2) result.exit = counts[0] > 0 ? 1 : 0;
    if (cfg.waitLicence) {
      if (gotLicence.at == null) await raceTimer(3000, licenceArrived);
      result.licenceResult = gotLicence.result;
      result.licenceAfterStartMs = gotLicence.at == null ? null : gotLicence.at - tStart;
    }
    result.stageMarks = stageTable(run, tLaunch);

    // --build: what the page's Build button does (tbBuild_Start): wait for the licence (push 250, at most 5 s, as the
    // page does), then send `doBuild {projectFullPath, cleanOnly:false, ignoreOldBuild:false}` on the debugger channel and
    // watch its output events, the reply and root push 236 (BuildCompleted). --run-exe then runs the built exe on a
    // private desktop (launchOnDesktop: a job, dialogs closed and recorded).
    if (cfg.build) {
      const b = (result.build = { outputLines: [], events: [] });
      if (gotLicence.at == null) await raceTimer(5000, licenceArrived);
      b.licenceResult = gotLicence.result;
      let reply = null;
      let replyAt = null;
      let pushAt = null;
      let linkerAt = null;
      let linkerPath = null;
      let replySignal;
      const replied = new Promise((r) => (replySignal = r));
      let pushSignal;
      const pushed = new Promise((r) => (pushSignal = r));
      const tB = performance.now();
      const rel = (t) => (t == null ? null : Math.round((t - tB) * 10) / 10);
      run.dbgHook = (o) => {
        const now = performance.now();
        if (o.type === "event" && o.event === "output" && typeof o.body?.output === "string") {
          const text = o.body.output.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
          if (b.outputLines.length < 30) b.outputLines.push(`+${rel(now)} ms ${text.slice(0, 220)}`);
          const m = /created output file '([^']+)'/.exec(text);
          if (m && !linkerPath) {
            linkerPath = m[1];
            linkerAt = now;
          }
        } else if (o.type === "event") {
          b.events.push(`+${rel(now)} ms ${o.event}`);
        } else if (o.type === "response" && o.command === "doBuild") {
          reply = { success: o.success, message: o.message ?? null };
          replyAt = now;
          replySignal();
        }
      };
      run.buildPush = (t) => {
        pushAt = t;
        pushSignal();
      };
      dbgC.sendObject({ seq: 0, type: "request", command: "doBuild", arguments: { projectFullPath: proj, cleanOnly: false, ignoreOldBuild: false } });
      mark("doBuild sent");
      const got = await raceTimer(cfg.buildTimeout * 1000, replied, aborted);
      if (got === "timer") b.error = `no doBuild reply within ${cfg.buildTimeout} s`;
      else await raceTimer(3000, pushed); // BuildCompleted follows the reply
      run.dbgHook = null;
      run.buildPush = null;
      Object.assign(b, { reply, replyMs: rel(replyAt), linkerMs: rel(linkerAt), completedPushMs: rel(pushAt), outputPath: linkerPath, loadProjectBuildPath: result.buildPath });
      if (linkerPath && existsSync(linkerPath)) {
        b.exeBytes = statSync(linkerPath).size;
        if (cfg.runExe) {
          const t0 = performance.now();
          const ex = await launchOnDesktop({ exe: linkerPath, tag: `lr-headless-exe-${process.pid}-${runIndex}`, job: true, env: { ...process.env }, dialogs: "close" });
          const how = await raceTimer(20000, ex.exited);
          if (how === "timer") {
            try {
              ex.launcher.kill(); // its job ends the exe
            } catch {}
          }
          const fin = await raceTimer(5000, ex.finished);
          b.run = { pid: ex.pid, timedOut: how === "timer", exitCode: how === "timer" ? null : how, ms: Math.round(performance.now() - t0), dialogs: fin === "timer" ? [] : fin.dialogs };
        }
      }
    }

    // --second: does the same compiler take another project? The page never asks: it ends the compiler
    // (taskkill) and starts a new one for every project it opens. The sequence is the first one's again:
    // LoadProject (243 and 255 answered as before), AllProjectsLoaded, fs 0, StartCompiler.
    if (cfg.second.length && fsC) {
      result.seconds = [];
      for (const p of cfg.second) {
        const proj2 = path.resolve(p);
        const second = { project: proj2, steps: [] };
        result.seconds.push(second);
        const t0 = performance.now();
        const step = (name, extra = {}) => {
          second.steps.push({ name, ms: performance.now() - t0, ...extra });
          log(`next project: ${name} ${JSON.stringify(extra)}`);
        };
        try {
          const asked0 = run.pkgSupplied ?? 0;
          const starts0 = tracker.starts.length;
          tracker.reset();
          const r = await Promise.race([root.request(1, body.raw(proj2), { timeout: 60000 }), aborted]);
          step("LoadProject reply", { code: r.code, packagesAskedAgain: (run.pkgSupplied ?? 0) - asked0 });
          if (r.code !== 0) throw new Error(`LoadProject replied ${r.code} ${ERR[r.code] ?? ""}`);
          const r3 = await Promise.race([root.request(3, body.none()), aborted]);
          step("AllProjectsLoaded reply", { code: r3.code });
          const rf = await Promise.race([fsC.request(0, body.none()), aborted]);
          const tree2 = JSON.parse(utf8(rf.payload.subarray(8)));
          const { sources: all, files: files2 } = treeSources(tree2);
          // the compiler's file tree now holds every project it has loaded: wait for this one's own sources
          const name2 = utf8(r.payload).split("|||")[5];
          const sources = new Set([...all].filter((u) => u.startsWith(`twinbasic:/${name2}/`)));
          tracker.setSources(sources);
          step("fs tree read", { topLevel: (tree2.entries ?? []).map((e) => e.name), sources: sources.size });
          const r40 = await Promise.race([root.request(40, body.raw(common)), aborted]);
          step("StartCompiler reply", { code: r40.code });
          if (cfg.poke) {
            // StartCompiler starts no compile on a later project (unless it needed a package it did not have).
            // Try a text change: the first source file with a blank line added, through fs 2 or the language channel.
            await sleep(300);
            if (!tracker.compile) {
              const first = [...sources][0].replace(/^twinbasic:/, "");
              const rd = await Promise.race([fsC.request(1, body.raw(first)), aborted]);
              const changed = Buffer.concat([rd.payload, Buffer.from("\r\n")]); // an unchanged file starts no compile
              if (cfg.poke === "fs") {
                const wr = await Promise.race([fsC.request(2, body.ij_a_b(0, 0, first, changed)), aborted]);
                step("no compile after StartCompiler: wrote the first source file back with a blank line added (fs 2)", { read: rd.code, write: wr.code, bytes: rd.payload.length });
              } else {
                langC.sendDidChange(`twinbasic:${first}`, changed.toString("utf8"));
                step("no compile after StartCompiler: sent the first source file with a blank line added (didChangeV2)", { read: rd.code, bytes: rd.payload.length });
              }
            }
          }
          const d2 = await Promise.race([tracker.whenDone(Math.min(cfg.timeout, 20) * 1000), aborted]);
          step("compile done", { compilationStarts: tracker.starts.length - starts0 });
          const b = buildRows(d2.compile, files2);
          second.rows = b.rows;
          second.counts = b.counts;
        } catch (e) {
          second.error = e.message;
          break;
        }
      }
    }

    // --after: does the compiler end by itself when its client closes, or on a shutdown request?
    if (cfg.after) {
      const aliveBefore = alive(handle.pid);
      const t = performance.now();
      if (cfg.after === "close") {
        for (const c of chans) c.close();
      } else if (cfg.after === "kill") {
        // what the page does to end a compiler (forceTerminate: `taskkill /PID <pid> /F`): TerminateProcess by PID
        process.kill(handle.pid);
      } else {
        const op = Number(cfg.after.slice(2));
        root.request(op, body.none(), { timeout: 5000 }).catch(() => {});
      }
      // One wait with three ways out: the compiler closing the root socket (closing it ourselves, as `close` does,
      // does not count), the launcher reporting the compiler's exit (it sees it within its own 250 ms poll), or the
      // time. No loop: whichever event comes first ends it.
      const ender = await raceTimer(
        cfg.afterSeconds * 1000,
        rootGone,
        handle.exited.then(() => "exited"),
      );
      const endedAt = performance.now();
      // the root socket closes as the process ends; the launcher's report of the exit code follows within 250 ms
      if (ender === "root closed") await raceTimer(1500, handle.exited);
      const gone = ender !== "timer" || !alive(handle.pid);
      const afterMs = gone ? endedAt - t : null;
      // anything of the copy still running now (its native debugger, say) would have to be ended by someone
      const stillThere = gone ? await strayProcesses(prep.root, false) : [];
      result.after = {
        mode: cfg.after,
        aliveBefore,
        endedByItself: gone,
        endedBy: ender,
        killAt: t, // performance.now() just before the action: with `kill`, the moment a restart starts
        afterMs,
        exitCode: exited?.code ?? null,
        stillRunningUnderTheCopy: stillThere,
        waitedSeconds: cfg.afterSeconds,
      };
    }

    if (cfg.keepOpen) {
      console.log("--keep-open: the compiler is still running");
      console.log(`  compiler pid ${handle.pid}, launcher (PowerShell) pid ${handle.launcher.pid}`);
      console.log(`  root ws://localhost:${port}/${key}/root   ports fs ${ports.fs} debugger ${ports.debugger} lsp ${ports.language}`);
      console.log(`  copy ${prep.root}`);
      console.log(`  Ctrl+C ends it (or ${cfg.keepSeconds} s pass)`);
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, cfg.keepSeconds * 1000);
        process.once("SIGINT", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  } catch (e) {
    if (!e.handled) {
      result.message = e.message;
      if (e.code === "CLOSED" || e.code === "CRASH") {
        result.exit = 4;
        if (crash && e.code === "CLOSED") result.message = `the compiler crashed: ${crash} (${e.message})`;
        else if (e.code === "CLOSED") result.message = `${e.message}: the compiler went away during the load or the compile`;
      }
    }
    if (result.exit === 2 || result.exit === 3 || result.exit === 4) result.failed = true;
  } finally {
    if (tracker) result.compilationStarts = tracker.starts.map((s) => s.id);
    process.off("SIGINT", onSigint);
    // -- end everything: close the sockets, kill the launcher by PID (its job ends the compiler and
    // its native debugger), wait, and look for what is left under the copy.
    for (const c of chans) c.close();
    if (handle) {
      try {
        handle.launcher.kill();
      } catch {}
      // The launcher's end is an event (handle.finished): wait for it, once, at most 5 s. Its job ends the compiler
      // with it, normally before the event is delivered; if the compiler is still there, look again on awaited
      // timers of 100 ms, at most 50 times (5 s), then end it by PID.
      await raceTimer(5000, handle.finished);
      for (let i = 0; i < 50 && alive(handle.pid); i++) await sleep(100);
      if (alive(handle.pid)) {
        run.notes.push(`compiler pid ${handle.pid} outlived its launcher; ended by PID`);
        try {
          process.kill(handle.pid);
        } catch {}
      }
    }
    // What is left under the copy (its native debugger, say): the job ends them with the compiler, so normally
    // nothing. A process still being torn down can show for a moment: look again after an awaited 100 ms, at
    // most 3 times, before ending what remains by PID.
    // (--after kill with several runs measures a restart, kill to the next compile done: the check, a PowerShell
    // start of about a second, waits for the last run so that it stays out of the figure.)
    const skipCheck = cfg.after === "kill" && runIndex < cfg.runs;
    let left = skipCheck ? [] : await strayProcesses(prep.root, false);
    for (let i = 0; i < 3 && left.length; i++) {
      await sleep(100);
      left = await strayProcesses(prep.root, false);
    }
    if (left.length) {
      run.notes.push(`processes left under the copy, ended by PID: ${left.join(", ")}`);
      await strayProcesses(prep.root, true);
    }
    result.leftover = left;
    try {
      rmSync(work, { recursive: true, force: true });
    } catch {}
  }
  result.marks = run.marks;
  result.notes = run.notes;
  result.dialogs = run.dialogs.map((d) => ({ title: d.title, text: d.text }));
  result.exited = exited;
  result.t0 = run.t0;
  result.pkg = { n: run.pkgSupplied ?? 0, bytes: run.pkgBytes ?? 0, firstPush: run.pkgFirst, lastReply: run.pkgLast };
  if (cfg.transcript && run.rec.length && run.key) {
    try {
      writeFileSync(runIndex > 1 ? cfg.transcript.replace(/(\.[^.]*)?$/, `-run${runIndex}$1`) : cfg.transcript, buildTranscript(run));
    } catch (e) {
      result.notes.push(`transcript not written: ${e.message}`);
    }
  }
  if (!result.stageMarks && run.marks.length) {
    try {
      result.stageMarks = stageTable(run, run.marks.find((m) => m.name === "launch")?.t ?? run.t0);
    } catch {}
  }
  return result;
}

// Node's WebSocket loads lazily and its first connection costs ~40 ms; a connection to a throwaway
// local server (which does the WebSocket handshake and nothing else), made while the compiler
// starts, takes that off the critical path. Node-specific: the twinBASIC client has no such cost.
async function warmUp() {
  if (warmUp.done) return;
  warmUp.done = true;
  const server = net.createServer((sock) => {
    let buf = "";
    sock.on("error", () => {});
    sock.on("data", (d) => {
      buf += d.toString("latin1");
      if (!buf.includes("\r\n\r\n")) return;
      const k = /Sec-WebSocket-Key: (.*)\r\n/i.exec(buf)?.[1]?.trim() ?? "";
      const acc = createHash("sha1").update(`${k}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
      sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const p = server.address().port;
  await new Promise((resolve) => {
    const ws = new WS(`ws://localhost:${p}/warm`);
    const end = () => {
      try {
        ws.close();
      } catch {}
      resolve();
    };
    ws.onopen = end;
    ws.onerror = end;
    setTimeout(resolve, 1000);
  });
  server.close();
}

// The stages, as durations: each is the time from the previous mark.
const STAGES = [
  ["launcher (PowerShell) start to pid", "launch", "pid known"],
  ["pid to the 42-byte handshake", "pid known", "handshake"],
  ["root connect", "handshake", "root connected"],
  ["PreInitialize", "root connected", "PreInit reply"],
  ["Initialize", "PreInit reply", "Initialize reply"],
  ["LoadProject (incl. packages)", "Initialize reply", "LoadProject reply"],
  ["AllProjectsLoaded", "LoadProject reply", "AllProjectsLoaded reply"],
  ["fs/language/debugger connect", "AllProjectsLoaded reply", "fs, language, debugger connected"],
  ["fs tree", "fs, language, debugger connected", "fs tree read"],
  ["StartCompiler to compile done", "StartCompiler sent", "compile done"],
];

function stageTable(run, tLaunch) {
  const at = (n) => run.marks.find((m) => m.name === n)?.t;
  const rows = [];
  for (const [label, from, to] of STAGES) {
    const a = at(from);
    const b = at(to);
    rows.push({ stage: label, ms: a != null && b != null ? b - a : null, at: b != null ? b - tLaunch : null });
    if (label.startsWith("LoadProject")) {
      // where LoadProject's time goes: the compiler's start-up on the project, the packages on the wire, the
      // compiler's own work once it has the last one
      const f = run.pkgFirst;
      const l = run.pkgLast;
      rows.push({ stage: "  to the first package request", ms: a != null && f != null ? f - a : null, at: null });
      rows.push({ stage: "  packages: first request to last reply", ms: f != null && l != null ? l - f : null, at: null });
      rows.push({ stage: "  compiler's work after the last package", ms: l != null && b != null ? b - l : null, at: null });
    }
  }
  const done = at("compile done");
  const pid = at("pid known");
  const hs = at("handshake");
  rows.push({ stage: "total, launch to compile done", ms: done != null ? done - tLaunch : null, at: null });
  rows.push({ stage: "total, pid to compile done (no PowerShell)", ms: done != null && pid != null ? done - pid : null, at: null });
  rows.push({ stage: "total, handshake to compile done", ms: done != null && hs != null ? done - hs : null, at: null });
  return rows;
}

// ---------------------------------------------------------------------------------------------

function parseCfg(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      variant: { type: "string" },
      "keep-open": { type: "boolean", default: false },
      "keep-seconds": { type: "string", default: "300" },
      ide: { type: "string" },
      "copy-dir": { type: "string" },
      "reuse-copy": { type: "boolean", default: false },
      timeout: { type: "string", default: "60" },
      runs: { type: "string", default: "1" },
      json: { type: "boolean", default: false },
      transcript: { type: "string" },
      verbose: { type: "boolean", default: false },
      "compiler-arg": { type: "string", default: "0" },
      lang: { type: "string", default: "page" },
      flags: { type: "string", default: "0x10" },
      dpi: { type: "string", default: "1.5" },
      "send-31": { type: "boolean", default: false },
      "send-41": { type: "boolean", default: false },
      "raw-packages": { type: "boolean", default: false },
      "lazy-packages": { type: "boolean", default: false },
      frag: { type: "string" },
      "wait-licence": { type: "boolean", default: false },
      community: { type: "boolean", default: false },
      "fake-key": { type: "string" },
      packages: { type: "string", default: "all" },
      "skip-fs": { type: "boolean", default: false },
      "wait-quiet": { type: "string" },
      "no-unpack": { type: "boolean", default: false },
      "ignore-dialogs": { type: "boolean", default: false },
      second: { type: "string", multiple: true },
      poke: { type: "string" },
      after: { type: "string" },
      "after-seconds": { type: "string", default: "10" },
      arg: { type: "string", multiple: true },
      origin: { type: "string" },
      ua: { type: "string" },
      "handshake-timeout": { type: "string", default: "10" },
      "recheck-ms": { type: "string", default: "100" },
      arch: { type: "string", default: "win32" },
      build: { type: "boolean", default: false },
      "run-exe": { type: "boolean", default: false },
      "build-timeout": { type: "string", default: "60" },
      "as-is": { type: "boolean", default: false },
      "load-op2": { type: "string" },
      "op2-path": { type: "string" },
      answer24: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help || positionals.length !== 1) {
    console.error("usage: node spike/headless.mjs <project.twinproj> [--variant <stub name>] [--keep-open] [--runs n] [--json] [--transcript file] [--timeout s] [--verbose]\n       (more options: see the header of spike/headless.mjs)");
    process.exit(values.help ? 0 : 2);
  }
  if (!["page", "empty", "min"].includes(values.lang)) {
    console.error("--lang must be page, empty or min");
    process.exit(2);
  }
  if (!["win32", "win64"].includes(values.arch)) {
    console.error("--arch must be win32 or win64");
    process.exit(2);
  }
  if (!["all", "needed"].includes(values.packages)) {
    console.error("--packages must be all or needed");
    process.exit(2);
  }
  if (values.poke && !["fs", "lsp"].includes(values.poke)) {
    console.error("--poke must be fs or lsp");
    process.exit(2);
  }
  return {
    project: positionals[0],
    variant: values.variant,
    keepOpen: values["keep-open"],
    keepSeconds: Number(values["keep-seconds"]),
    ide: values.ide,
    copyDir: values["copy-dir"] ?? path.join(tmpdir(), "lr-headless"),
    reuseCopy: values["reuse-copy"],
    timeout: Number(values.timeout),
    runs: Number(values.runs),
    json: values.json,
    transcript: values.transcript ? path.resolve(values.transcript) : null,
    verbose: values.verbose,
    compilerArg: values["compiler-arg"],
    lang: values.lang,
    flags: Number(values.flags),
    dpi: Number(values.dpi),
    send31: values["send-31"],
    send41: values["send-41"],
    rawPackages: values["raw-packages"],
    lazyPackages: values["lazy-packages"],
    frag: values.frag ? Number(values.frag) : 0,
    waitLicence: values["wait-licence"],
    community: values.community,
    fakeKey: values["fake-key"],
    waitQuiet: values["wait-quiet"] ? Number(values["wait-quiet"]) : 0,
    noUnpack: values["no-unpack"],
    ignoreDialogs: values["ignore-dialogs"],
    second: values.second ?? [],
    poke: values.poke,
    after: values.after,
    afterSeconds: Number(values["after-seconds"]),
    extraArgs: values.arg ?? [],
    origin: values.origin,
    ua: values.ua,
    packages: values.packages,
    skipFs: values["skip-fs"],
    handshakeTimeout: Number(values["handshake-timeout"]) * 1000,
    recheckMs: Math.max(100, Number(values["recheck-ms"])),
    arch: values.arch,
    build: values.build,
    runExe: values["run-exe"],
    buildTimeout: Number(values["build-timeout"]),
    asIs: values["as-is"],
    loadOp2: values["load-op2"] ? path.resolve(values["load-op2"]) : null,
    op2Path: values["op2-path"],
    answer24: values.answer24 ? path.resolve(values.answer24) : null,
  };
}

async function main() {
  const cfg = parseCfg(process.argv.slice(2));
  if (!/\.twinproj$/i.test(cfg.project) || !existsSync(cfg.project)) {
    console.error(`not a project file: ${cfg.project}`);
    process.exit(2);
  }
  if (cfg.frag || cfg.origin || cfg.ua) {
    // the `ws` package, from the docs repo's node_modules, can send fragments as the browser does and set headers
    WS = (await import("ws")).WebSocket;
  } else WS = globalThis.WebSocket;
  if (!WS) {
    console.error("no WebSocket in this Node");
    process.exit(2);
  }

  // A hard cap on everything: the compile's timeout, plus time to start and to end.
  const cap = setTimeout(() => {
    console.error("headless.mjs: hard timeout; ending everything under the copy");
    (prep ? strayProcesses(prep.root, true) : Promise.resolve()).catch(() => {}).finally(() => process.exit(2));
  },((cfg.timeout + 60) * 1000 + (cfg.waitQuiet ? 180000 : 0)) * Math.max(1, cfg.runs) + (cfg.keepOpen ? cfg.keepSeconds * 1000 : 0));
  let prep = null;
  const tPrep = performance.now();
  try {
    prep = prepareCopy(cfg);
    prep.folders = packageFolders(prep.root);
    prep.language = languageJson(prep.root);
    prep.licence = cfg.fakeKey != null ? cfg.fakeKey : cfg.community ? "" : await readLicence(); // --community: an empty key, as tblaunch --community sends
  } catch (e) {
    console.error(`headless.mjs: ${e.message}`);
    process.exit(2);
  }
  const prepMs = performance.now() - tPrep;
  if (!prep.licence) console.error("note: no LicenceKey in IDESettings; PreInitialize is sent with an empty one");

  const results = [];
  for (let i = 1; i <= cfg.runs; i++) {
    const r = await runOnce(cfg, prep, i);
    results.push(r);
    if (r.failed) break;
  }
  clearTimeout(cap);

  // --after kill, several runs: a restart is the page's own way to change project (kill the compiler, start a new
  // one): from the kill of run i-1 to the compile done of run i. It includes this harness's PowerShell launcher.
  const restarts = [];
  const markAt = (r, n) => r.marks?.find((m) => m.name === n)?.t;
  for (let i = 1; i < results.length; i++) {
    const kill = results[i - 1].after?.killAt;
    const done = markAt(results[i], "compile done");
    if (kill != null && done != null) {
      restarts.push({ killToLaunch: markAt(results[i], "launch") - kill, launchToPid: markAt(results[i], "pid known") - markAt(results[i], "launch"), killToDone: done - kill, pidToDone: done - markAt(results[i], "pid known") });
    }
  }
  if (cfg.json) {
    console.log(JSON.stringify({ project: cfg.project, copy: prep.root, reusedCopy: prep.reused, prepMs, restarts, runs: results }, null, 2));
  } else {
    printText(cfg, prep, prepMs, results);
    for (const r of restarts) console.log(`restart: kill to compile done ${fmt(r.killToDone)} ms = ${fmt(r.killToLaunch)} (kill to the launcher's start) + ${fmt(r.launchToPid)} (PowerShell start to pid, harness only) + ${fmt(r.pidToDone)} (pid to done)`);
  }
  // exit once stdout has drained
  await new Promise((r) => process.stdout.write("", r));
  process.exit(Math.max(...results.map((r) => r.exit)));
}

function printText(cfg, prep, prepMs, results) {
  const first = results[0];
  console.log(`project: ${path.resolve(cfg.project)}`);
  console.log(`stub: ${first.stub ?? "?"}  (depAware ${first.settings?.depAware}, largeAddressAware ${first.settings?.largeAddressAware})  --compiler=${cfg.compilerArg}`);
  console.log(`copy: ${prep.root}${prep.reused ? " (reused)" : ""}   prepared in ${prepMs.toFixed(0)} ms`);
  if (first.projectInfo) console.log(`loaded: ${first.projectInfo.name} v${first.projectInfo.version} ${first.projectInfo.visibility}; sources ${first.sources?.length ?? "?"}, files ${first.fileCount ?? "?"}; compiles seen ${JSON.stringify(first.compilationStarts)}`);
  for (const r of results) {
    if (r.message) console.log(`run ${r.run}: ${r.message}`);
    if (r.handshakeWait) console.log(`run ${r.run}: the 42 bytes were found after a wake by ${r.handshakeWait.seenBy}; wakes ${JSON.stringify(r.handshakeWait.wakes)}, at ms from the pid ${JSON.stringify(r.handshakeWait.log.map((w) => `${w.by}@${w.ms}`))}`);
    for (const d of r.dialogs ?? []) console.log(`run ${r.run}: dialog ${JSON.stringify(d.title)} ${JSON.stringify(d.text)}`);
    for (const n of r.notes ?? []) console.log(`run ${r.run}: note: ${n}`);
  }
  if (first.rows) {
    for (const row of first.rows) console.log(row);
    console.log(summaryLine(first.counts));
    const same = results.every((r) => JSON.stringify(r.rows) === JSON.stringify(first.rows));
    if (results.length > 1) console.log(`rows ${same ? "identical in all" : "DIFFER between"} ${results.length} runs`);
  }
  if (first.buildPath) console.log(`build path (AllProjectsLoaded): ${first.buildPath}`);
  for (const s of first.seconds ?? []) {
    console.log(`\nanother project on the same compiler: ${s.project}${s.error ? `\n  FAILED: ${s.error}` : ""}`);
    for (const st of s.steps) console.log(`  +${st.ms.toFixed(1).padStart(8)} ms  ${st.name} ${JSON.stringify({ ...st, name: undefined, ms: undefined })}`);
    for (const row of s.rows ?? []) console.log(`  ${row}`);
    if (s.counts) console.log(`  ${summaryLine(s.counts)}`);
  }
  if (first.after) console.log(`after the compile (${first.after.mode}): the compiler ${first.after.endedByItself ? `ended by itself after ${fmt(first.after.afterMs)} ms` : `was still running after ${first.after.waitedSeconds} s`}`);
  if (first.build) {
    const b = first.build;
    console.log(`build: reply ${JSON.stringify(b.reply)} at +${fmt(b.replyMs)} ms after doBuild; [LINKER] line at +${fmt(b.linkerMs)}; BuildCompleted push at +${fmt(b.completedPushMs)}; licence push result ${b.licenceResult}`);
    console.log(`  output file: ${b.outputPath ?? "(none)"} ${b.exeBytes ?? "?"} bytes; AllProjectsLoaded had said ${b.loadProjectBuildPath}`);
    for (const l of b.outputLines) console.log(`  | ${l}`);
    console.log(`  events: ${b.events.join(", ")}`);
    if (b.run) console.log(`  exe run: exit code ${b.run.exitCode}${b.run.timedOut ? " (timed out, ended)" : ""} after ${b.run.ms} ms; dialogs ${JSON.stringify(b.run.dialogs)}`);
    if (b.error) console.log(`  ${b.error}`);
  }
  if (first.licenceResult !== undefined) console.log(`push 250 result ${first.licenceResult} (${{ 4: "pro", 2: "ultimate", 1: "personal", [-1]: "expired/revoked" }[first.licenceResult] ?? "community"}), ${fmt(first.licenceAfterStartMs)} ms after StartCompiler`);
  console.log(`packages supplied: ${first.pkg.n}, ${first.pkg.bytes} bytes${first.pkg.firstPush != null && first.pkg.lastReply != null ? `, first push to last reply ${fmt(first.pkg.lastReply - first.pkg.firstPush)} ms` : ""}`);

  const ok = results.filter((r) => r.stageMarks);
  if (ok.length) {
    console.log(`\ntiming, ms (${ok.length} run${ok.length > 1 ? "s" : ""}${ok.length > 1 ? ", medians; per run in brackets" : ""})`);
    const labels = ok[0].stageMarks.map((s) => s.stage);
    const w = Math.max(...labels.map((l) => l.length));
    console.log(`  ${"stage".padEnd(w)}  ${"+ms".padStart(8)}  ${"at".padStart(8)}${ok.length > 1 ? "  runs" : ""}`);
    labels.forEach((label, i) => {
      const ms = ok.map((r) => r.stageMarks[i].ms).filter((x) => x != null);
      const at = ok.map((r) => r.stageMarks[i].at).filter((x) => x != null);
      console.log(`  ${label.padEnd(w)}  ${fmt(ms.length ? median(ms) : null).padStart(8)}  ${fmt(at.length ? median(at) : null).padStart(8)}${ok.length > 1 ? `  [${ms.map((x) => x.toFixed(1)).join(", ")}]` : ""}`);
    });
  }
  if (ok.length) console.log(`  machine-wide CPU load while each run went, %: [${ok.map((r) => (r.cpuLoad == null ? "-" : r.cpuLoad.toFixed(0))).join(", ")}]`);
  console.log(`\nleft under the copy afterwards: ${results.flatMap((r) => r.leftover ?? []).length ? results.flatMap((r) => r.leftover).join(", ") : "nothing"}`);
}

if (isMain) await main();
