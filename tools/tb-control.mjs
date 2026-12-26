// The Node client of `tblaunch ide --control` (CONTRACT.md 2.8, "The control channel") and of `tblaunch serve` (2.10).
// Ours, not shipped.
//
//   const ide = await startControl({ exe, args: [project, "--no-save"], env, stdout, stderr });
//   await ide.c.send("Page.enable");               // before the page is loaded
//   await ide.c.request("load");
//   const tb = await controlTb(ide.c);             // the runner's tb, tb.page and tb.ide
//   await tb.ide.settled({ since: 0 });
//   await ide.c.quit(0);
//   const { code } = await ide.run.finished;
//
// connectControl's result is what the docs repo's `attach` (scripts/lib/tb-cdp.mjs) gives, so that its tools take it as
// they take a DevTools connection: send, evaluate, on, onClose and close, each call with a time limit. A port sends every
// event of an enabled domain and the channel only those subscribed to, so the names in EVENTS are subscribed to at the
// start, and subscribe() takes more. The rest is the channel's own: request, quit, events, seq, onEvent, hello, exiting.
//
//   const tb = await startServe({ exe, args: ["--ide", ide], onConsole: (e) => ... });
//   const opened = await tb.open("C:\\work\\Thing", { arch: "win64" });    // the run object of `compile --json`
//   const { rows } = await tb.edit({ "/Thing/Sources/Main.twin": text });   // nothing is saved
//   const { run } = await tb.run();                                       // build, evaluate, status and closeProject too
//   await tb.quit(0);
//   const code = await tb.exited;
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import net from "node:net";
import path from "node:path";
import { docsUrl } from "./docs-root.mjs";
import { TB_STD, tbStdSource } from "./tb-std-source.mjs";

// the documentation repository's scripts/lib (tools/docs-root.mjs), for the one module taken from it, when it is needed
const DOCS = docsUrl("scripts", "lib/");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// what the docs repo's tools listen for on a DevTools connection (attachIde, tb-wire.mjs)
const EVENTS = ["Page.javascriptDialogOpening", "Network.webSocketCreated", "Network.webSocketClosed", "Network.webSocketFrameReceived"];

/** A pipe's name nobody can guess, for --control. */
export const controlName = () => `tblaunch-${process.pid}-${randomBytes(8).toString("hex")}`;

// One try after another until the pipe is there: tblaunch makes it before its window. `over` ends the wait early.
async function open(name, timeout, over) {
  for (const end = Date.now() + timeout; ; await sleep(100)) {
    const s = net.connect(`\\\\.\\pipe\\${name}`);
    const why = await new Promise((r) => {
      s.once("connect", () => r(null));
      s.once("error", (e) => r(e.code ?? e.message));
    });
    if (!why) return s;
    if (over?.()) throw new Error(`the program ended before the pipe ${name} was open`);
    if (why !== "ENOENT" || Date.now() >= end) throw new Error(`the pipe ${name} did not open: ${why}`);
  }
}

/**
 * The messages of both programs: a JSON object a line each way, over a pair of streams.
 *
 * @param {import("node:stream").Readable} from   tblaunch's lines
 * @param {import("node:stream").Writable} to     where requests go
 * @param {object} o
 * @param {number} o.timeout       milliseconds a request may take; a request can pass its own, and 0 is no limit
 * @param {string} o.what          the channel's name in messages
 * @param {string} [o.hint]        why a request may have had no answer
 */
function lineClient(from, to, { timeout, what, hint = "" }) {
  const pending = new Map();
  const history = [];
  const onEvents = new Set();
  const onCloses = [];
  let closed = false;
  let nextId = 1;
  let rest = [];
  let greet;
  let refuse;
  const c = { hello: null, exiting: null };
  const hello = new Promise((ok, fail) => {
    greet = ok;
    refuse = fail;
  });

  function take(line) {
    const m = JSON.parse(line);
    if (m.event === undefined) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (!p) return;
      if (m.error === undefined) p.ok(m.result);
      else p.fail(Object.assign(new Error(m.error), { code: m.code }));
      return;
    }
    if (m.event === "hello") greet(m);
    if (m.event === "exiting") c.exiting = m;
    history.push(m);
    for (const f of [...onEvents]) f(m);
  }
  from.on("data", (b) => {
    for (let at = 0; ; ) {
      const end = b.indexOf(10, at);
      if (end < 0) {
        if (at < b.length) rest.push(b.subarray(at));
        return;
      }
      rest.push(b.subarray(at, end));
      const line = Buffer.concat(rest).toString("utf8");
      rest = [];
      at = end + 1;
      take(line);
    }
  });
  for (const s of new Set([from, to])) s.on("error", () => {}); // a close follows
  from.on("close", () => {
    closed = true;
    const why = new Error(`${what} closed${c.exiting ? ` (exit ${c.exiting.code}: ${c.exiting.why})` : ""}`);
    refuse(why);
    for (const p of pending.values()) p.fail(why);
    pending.clear();
    for (const f of onCloses) f();
  });

  c.request = (op, members = {}, { timeout: ms = timeout } = {}) =>
    new Promise((ok, fail) => {
      if (closed) return fail(new Error(`${what} is closed`));
      const id = nextId++;
      const timer = ms
        ? setTimeout(() => {
            pending.delete(id);
            fail(new Error(`${members.method ?? op} had no answer in ${ms / 1000} s${hint}`));
          }, ms)
        : null;
      timer?.unref?.();
      const end = (f) => (v) => {
        clearTimeout(timer);
        f(v);
      };
      pending.set(id, { ok: end(ok), fail: end(fail) });
      to.write(`${JSON.stringify({ id, op, ...members })}\n`);
    });
  c.onClose = (f) => onCloses.push(f);
  c.quit = (code = 0) => c.request("quit", { code });
  c.seq = () => history.length;
  c.events = (since = 0) => history.slice(since);
  c.onEvent = (f) => {
    onEvents.add(f);
    return () => onEvents.delete(f);
  };
  c.greeted = async () => {
    const timer = setTimeout(() => refuse(new Error("no hello in 30 s")), 30000);
    try {
      c.hello = await hello;
    } finally {
      clearTimeout(timer);
    }
  };
  return c;
}

/**
 * Connects to a tblaunch started with --control <name>, and waits for its hello.
 *
 * @param {string} name
 * @param {object} [o]
 * @param {number} [o.timeout]    milliseconds a call may take (default 30000); a call can pass its own
 * @param {string[]} [o.events]   the protocol events subscribed to at once (default EVENTS)
 * @param {() => boolean} [o.over]  whether the program has ended, which ends the wait for its pipe
 */
export async function connectControl(name, { timeout = 30000, events: names = EVENTS, over } = {}) {
  const socket = await open(name, 20000, over);
  const onMethods = [];
  const c = lineClient(socket, socket, { timeout, what: "the control channel", hint: " -- the page may be blocked by a javascript dialog or a synchronous host call" });
  Object.assign(c, { name, socket });
  c.onEvent((m) => {
    if (m.event === "cdp") for (const { f } of [...onMethods]) f({ method: m.name, params: m.params });
  });
  c.send = (method, params = {}, o) => c.request("cdp", { method, params }, o);
  c.subscribe = (n) => c.request("subscribe", { name: n });
  // contract 50: that event no more; a name not subscribed is no error. Over an older tblaunch it fails with code noSuchOp
  c.unsubscribe = (n) => c.request("unsubscribe", { name: n });
  c.evaluate = async (expression, { awaitPromise = false, timeout: ms = timeout } = {}) => {
    const r = await c.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise }, { timeout: ms });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  // returns a function that removes this f (a second call does nothing), as the docs repo's tb-cdp.mjs attach does
  c.on = (f) => {
    const entry = { f };
    onMethods.push(entry);
    return () => {
      const i = onMethods.indexOf(entry);
      if (i >= 0) onMethods.splice(i, 1);
    };
  };
  c.close = () => socket.destroy();
  await c.greeted();
  // contract 57: other programs opened the pipe before this one, which up to 56 ended tblaunch. Said, so that a run's
  // output shows that it happened: who opens another program's pipe is not known.
  if (c.hello.visitors > 0) console.error(`tblaunch: ${c.hello.visitors} other program(s) opened the pipe ${name} and left before this client connected`);
  // not waited for: they are answered once the WebView2 is there, before any request sent after them
  for (const n of names) c.subscribe(n).catch(() => {});
  return c;
}

/**
 * Starts `tblaunch serve`, as a child of this process on this process's desktop, and waits for its hello. It shows no
 * window, and ends with this process, whose end closes its standard input.
 *
 * The result has open, edit, build, run, evaluate, closeProject, status and quit, which give the request's result or throw an
 * Error with the answer's `code`; request, events, onEvent and the rest of the channel; `exited`, a promise of the exit code; `child`.
 * No request has a time limit here unless `timeout` says so: tblaunch has its own.
 *
 * @param {object} o
 * @param {string} o.exe
 * @param {string[]} [o.args]     serve's options
 * @param {object} [o.env]
 * @param {number} [o.timeout]
 * @param {(text: string) => void} [o.onStderr]   its notes and failures; this process's standard error without it
 * @param {(event: object) => void} [o.onConsole] the `console` events
 */
export async function startServe({ exe, args = [], env = process.env, timeout = 0, onStderr, onConsole }) {
  const child = spawn(exe, ["serve", ...args], { env, windowsHide: true, stdio: ["pipe", "pipe", onStderr ? "pipe" : "inherit"] });
  const exited = new Promise((ok) => {
    child.once("error", () => ok(null));
    child.once("close", (code) => ok(code));
  });
  child.stderr?.setEncoding("utf8").on("data", onStderr);
  const c = lineClient(child.stdout, child.stdin, { timeout, what: "tblaunch serve" });
  Object.assign(c, { child, exited });
  if (onConsole)
    c.onEvent((m) => {
      if (m.event === "console") onConsole(m);
    });
  c.open = (project, members = {}) => c.request("open", { project, ...members });
  // { "<file>": text, ... }, or the request's own array
  c.edit = (edits) => c.request("edit", { edits: Array.isArray(edits) ? edits : Object.entries(edits).map(([file, text]) => ({ file, text })) });
  c.build = () => c.request("build");
  c.run = (members = {}) => c.request("run", members);
  c.evaluate = (expression) => c.request("evaluate", { expression });
  c.closeProject = () => c.request("close");
  c.status = () => c.request("status");
  await c.greeted();
  return c;
}

/**
 * Starts `tblaunch ide --control` on a private desktop (the docs repo's launchOnDesktop, whose options `rest` takes) and
 * connects. `verb` is [] for a tblaunch whose file is named twinBASIC.exe.
 *
 * @returns {Promise<{run: object, c: object}>}  launchOnDesktop's result, and connectControl's
 */
export async function startControl({ exe, args = [], verb = ["ide"], name = controlName(), connect = {}, ...rest }) {
  const { launchOnDesktop } = await import(`${DOCS}tb-ide.mjs`);
  const run = await launchOnDesktop({ exe, args: [...verb, ...args, "--control", name], tag: "tblaunch-control", env: process.env, ...rest });
  let ended = false;
  run.exited.then(() => {
    ended = true;
  });
  try {
    return { run, c: await connectControl(name, { ...connect, over: () => ended }) };
  } catch (e) {
    run.launcher.kill();
    throw e;
  }
}

/** The renderer processes (pids) of the browser that has this profile, --udf's folder: the checks end one. */
export function renderers(udf) {
  const q = `Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -like '*--type=renderer*' -and $_.CommandLine -like '*${udf.replace(/'/g, "''")}*' } | ForEach-Object { $_.ProcessId }`;
  const out = execFileSync("powershell", ["-NoProfile", "-Command", q], { encoding: "utf8", windowsHide: true });
  return out.split(/\s+/).filter(Boolean).map(Number);
}

/** The runner's tb over a connection, with tb.page and tb.ide (tb-std.js), but for its files: writeFile takes any path. */
export async function controlTb(c) {
  const { writeFile, mkdir } = await import("node:fs/promises");
  const tb = {
    cdp: (method, params) => c.send(method, params),
    subscribe: c.subscribe,
    unsubscribe: c.unsubscribe,
    evaluate: (expression, o) => c.evaluate(expression, { awaitPromise: !!o?.awaitPromise }),
    log: (...parts) => c.request("log", { text: parts.map((p) => (typeof p === "string" ? p : JSON.stringify(p))).join(" ") }),
    window: (state) => c.request("window", { state }),
    answerDialog: (answer) => c.request("answerDialog", { answer: answer == null ? "" : String(answer) }),
    async writeFile(file, data, encoding = "utf8") {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, Buffer.from(data, encoding));
      return file;
    },
    sleep,
    seq: c.seq,
    events: c.events,
    on: c.onEvent,
    // as the bootstrap's (Runner.twin): a wait on a relay event fails once the event model has stopped
    waitFor(kind, { since = c.seq(), timeout, test } = {}) {
      const wanted = (m) => (kind === "*" || m.event === kind) && (!test || test(m));
      const stopped = (m) => kind !== "cdp" && kind !== "modelStopped" && m.event === "modelStopped";
      const old = c.events(since).find(wanted);
      if (old) return Promise.resolve(old);
      if (c.events().some(stopped)) return Promise.reject(new Error(`no ${kind} event: the event model stopped`));
      return new Promise((ok, fail) => {
        let timer = null;
        const end = (f, v) => {
          off();
          clearTimeout(timer);
          f(v);
        };
        const off = c.onEvent((m) => {
          if (wanted(m)) end(ok, m);
          else if (stopped(m)) end(fail, new Error(`no ${kind} event: the event model stopped (${m.where}: ${m.error})`));
        });
        c.onClose(() => end(fail, new Error(`no ${kind} event: the control channel closed`)));
        if (Number.isFinite(timeout) && timeout > 0) timer = setTimeout(() => end(fail, new Error(`no ${kind} event in ${timeout} ms`)), timeout);
      });
    },
    async poll(check, { timeout = 10000, interval = 200 } = {}) {
      const t0 = Date.now();
      for (;;) {
        const v = await check();
        if (v) return v;
        if (Date.now() - t0 >= timeout) return null;
        await sleep(interval);
      }
    },
  };
  // tb-std.js as the runner's page has it, the docs checkout's modules in its SHARED (tools/tb-std-source.mjs)
  new Function("tb", `${tbStdSource()}\n//# sourceURL=${TB_STD.replace(/\\/g, "/")}`)(tb);
  return tb;
}
