// The control channel's transport under a message loop (plan/PLAN-phase6-channel.md, step 1): builds src/ and runs it.
// jobs/control-pipe.job.json runs it.
//
//   node control-pipe.mjs build <tblaunch.exe> <win32|win64> <folder>    the program, into the folder
//   node control-pipe.mjs run <ControlPipe.exe> <folder> <case>...       these cases; exit 1 when one fails
//   node control-pipe.mjs hold <pipe name>                               a client that connects and stays, to be killed
//
// A finding is a line of the log; a check that fails says FAIL and the run goes on.
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsUrl, requireDocs } from "../../tools/docs-root.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
requireDocs();
const DOCS = docsUrl("scripts", "lib/");
const [verb, ...argv] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MB = 1024 * 1024;

// A client: the lines it has got, and a wait for the next. Connecting is tried again until the pipe is there.
class Client {
  constructor(socket) {
    this.s = socket;
    this.parts = [];
    this.lines = [];
    this.waiters = [];
    this.bytes = 0;
    this.closed = new Promise((r) => socket.once("close", r));
    socket.on("error", (e) => {
      this.error = e.code;
    });
    socket.on("data", (d) => {
      this.bytes += d.length;
      let from = 0;
      for (let i = d.indexOf(10); i >= 0; i = d.indexOf(10, from)) {
        this.parts.push(d.subarray(from, i));
        const line = Buffer.concat(this.parts).toString("utf8");
        this.parts = [];
        from = i + 1;
        const w = this.waiters.shift();
        if (w) w(line);
        else this.lines.push(line);
      }
      if (from < d.length) this.parts.push(d.subarray(from));
    });
    socket.once("close", () => {
      for (const w of this.waiters.splice(0)) w(null);
    });
  }
  next() {
    if (this.lines.length) return Promise.resolve(this.lines.shift());
    if (this.s.destroyed) return Promise.resolve(null);
    return new Promise((r) => this.waiters.push(r));
  }
  async ask(line) {
    this.s.write(`${line}\n`);
    return this.next();
  }
}

async function connect(name) {
  const end = Date.now() + 20000;
  for (;;) {
    const got = await new Promise((resolve) => {
      const s = net.connect(`\\\\.\\pipe\\${name}`);
      s.once("connect", () => resolve(s));
      s.once("error", (e) => resolve(e));
    });
    if (got instanceof net.Socket) return new Client(got);
    if (got.code !== "ENOENT" || Date.now() > end) throw got;
    await sleep(100);
  }
}

if (verb === "hold") {
  const c = await connect(argv[0]);
  await c.next();
  // a line first: a client that has sent nothing when it goes is a visitor (contract 57), which does not end the program
  console.log(await c.ask("ping 1"));
  await c.closed;
  process.exit(0);
}

const { launchOnDesktop } = await import(`${DOCS}tb-ide.mjs`);
const { listIdes } = await import(`${DOCS}tb-install.mjs`);

if (verb === "build") {
  const [tblaunch, arch, out] = argv;
  const ide = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
  if (!ide) throw new Error(`no install of BETA ${process.env.TB_BETA}`);
  mkdirSync(out, { recursive: true });
  const so = path.join(out, "build.txt");
  const se = path.join(out, "build-err.txt");
  const args = ["build", path.join(HERE, "src"), "--arch", arch, "--out", path.resolve(out), "--ide", ide.exe];
  const r = await launchOnDesktop({ exe: path.resolve(tblaunch), args, tag: "control-pipe-build", env: process.env, stdout: so, stderr: se });
  const code = await r.exited;
  console.log(readFileSync(so, "utf8") + readFileSync(se, "utf8"));
  process.exit(code ?? 1);
}

const [exe, folder, ...wanted] = argv;
mkdirSync(folder, { recursive: true });
let failed = 0;
let count = 0;
const say = (what, o = {}) => console.log(JSON.stringify({ what, ...o }));
function check(what, ok, o = {}) {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what} ${JSON.stringify(o)}`);
}

// Starts the program; `end()` gives its exit code and what it said.
async function start({ name = `lr-control-${process.pid}-${randomBytes(6).toString("hex")}`, wait = 20000, cap = 256, line = 64 } = {}) {
  const err = path.join(folder, `stderr-${++count}.txt`);
  const r = await launchOnDesktop({
    exe: path.resolve(exe),
    args: [name, String(wait), String(cap), String(line)],
    tag: "control-pipe",
    env: process.env,
    stderr: err,
    dialogs: "close",
  });
  const end = async () => {
    const { code, dialogs } = await r.finished.then((f) => ({ code: f.code ?? f.exitCode ?? f, dialogs: f.dialogs }));
    return { code, text: readFileSync(err, "utf8").trim(), dialogs: dialogs?.length ?? 0 };
  };
  return { name, pid: r.pid, end };
}

const cases = {
  async talk() {
    const p = await start();
    const c = await connect(p.name);
    check("the first line is the program's", (await c.next()) === "hello");
    check("only this user may open it", (await c.ask("access")) === "D:P(A;;FA;;;ME)", { access: await c.ask("access") });
    const text = "żółć — 漢字 😀 \t \"quoted\"";
    check("text comes back as it was", (await c.ask(`echo ${text}`)) === text);
    check("an empty line", (await c.ask("echo ")) === "");
    // one byte at a time, so that every character is cut
    for (const b of Buffer.from(`echo ${text}\n`)) {
      c.s.write(Buffer.from([b]));
      await new Promise(setImmediate);
    }
    check("a line sent byte by byte", (await c.next()) === text);
    const times = [];
    for (let i = 0; i < 1000; i++) {
      const t = performance.now();
      await c.ask(`ping ${i}`);
      times.push(performance.now() - t);
    }
    times.sort((a, b) => a - b);
    say("round trip, ms", { median: +times[500].toFixed(3), p99: +times[990].toFixed(3), max: +times[999].toFixed(3) });
    c.s.write("quit 7\n");
    const last = await c.next();
    const e = await p.end();
    check("quit", last === "bye" && e.code === 7, e);
  },

  // 100 MB each way at once, every byte compared, and how long a timer waited meanwhile
  async both() {
    const p = await start();
    const c = await connect(p.name);
    await c.next();
    for (const kb of [1, 64, 1024]) {
      const n = Math.round((100 * 1024) / kb);
      await c.ask("gap0");
      const unit = `${kb} ąę漢 `.padEnd(1000, "y");
      const body = unit.repeat(Math.ceil((kb * 1024) / Buffer.byteLength(unit)));
      const t = performance.now();
      const send = (async () => {
        for (let i = 0; i < n; i++) if (!c.s.write(`echo ${i} ${body}\n`)) await new Promise((r) => c.s.once("drain", r));
      })();
      let bad = 0;
      for (let i = 0; i < n; i++) if ((await c.next()) !== `${i} ${body}`) bad++;
      await send;
      const ms = performance.now() - t;
      check(`100 MB each way in lines of ${kb} KB`, bad === 0, { bad, mbPerSecond: +(200000 / ms).toFixed(0), timer: await c.ask("gap") });
    }
    await c.ask("gap0");
    c.s.write(`flood 100 1024\n`);
    let bad = 0;
    for (let i = 0; i < 100; i++) if (!(await c.next())?.startsWith(`f${i} x`)) bad++;
    check("100 MB from the program alone", bad === 0, { bad, timer: await c.ask("gap") });
    c.s.write("quit 0\n");
    await c.next();
    check("quit after the load", (await p.end()).code === 0);
  },

  // the timer's longest wait, again and again, for the two loads in which it was once long; and with no load at all
  async gaps() {
    const p = await start();
    const c = await connect(p.name);
    await c.next();
    for (let k = 0; k < 8; k++) {
      await c.ask("gap0");
      await sleep(1000);
      say("no load", { timer: await c.ask("gap") });
      await c.ask("gap0");
      c.s.write("flood 100 1024\n");
      for (let i = 0; i < 100; i++) await c.next();
      say("100 MB out", { timer: await c.ask("gap") });
      await c.ask("gap0");
      const body = Buffer.from(`echo ${"v".repeat(MB)}\n`);
      for (let i = 0; i < 50; i++) c.s.write(body);
      for (let i = 0; i < 50; i++) await c.next();
      say("50 MB each way", { timer: await c.ask("gap") });
    }
    c.s.write("quit 0\n");
    await c.next();
    await p.end();
  },

  // a client that stops reading for 3 s, then goes on: nothing is lost and the loop is never held up
  async pause() {
    const p = await start();
    const c = await connect(p.name);
    await c.next();
    await c.ask("gap0");
    c.s.pause();
    c.s.write("flood 100 1024\n");
    await sleep(3000);
    c.s.resume();
    let bad = 0;
    for (let i = 0; i < 100; i++) if (!(await c.next())?.startsWith(`f${i} x`)) bad++;
    check("100 MB waited for a client that did not read", bad === 0, { bad, timer: await c.ask("gap") });
    c.s.write("quit 0\n");
    await c.next();
    await p.end();
  },

  // a client that never reads again: the connection ends at the cap
  async cap() {
    const p = await start({ cap: 64 });
    const c = await connect(p.name);
    await c.next();
    await c.ask("gap0");
    c.s.pause();
    c.s.write("flood 300 1024\n");
    const e = await p.end();
    check("the cap ends it", e.code === 1 && e.text.startsWith("end 3 "), e);
    c.s.destroy();
  },

  async line() {
    const p = await start({ line: 2 });
    const c = await connect(p.name);
    await c.next();
    c.s.write(Buffer.alloc(3 * MB, 120));
    const e = await p.end();
    check("a line over the limit ends it", e.code === 1 && e.text.startsWith("end 4 "), e);
  },

  // a main thread that is busy stops the client, not the memory
  async busy() {
    const p = await start();
    const c = await connect(p.name);
    await c.next();
    c.s.write("sleep 2000\n");
    const body = Buffer.from(`ping ${"w".repeat(MB)}\n`);
    for (let i = 0; i < 50; i++) c.s.write(body);
    await sleep(1500);
    const held = c.s.writableLength;
    check("the client's data waits with the client", held > 45 * MB, { heldMb: +(held / MB).toFixed(1) });
    let got = 0;
    for (let i = 0; i < 51; i++) if (await c.next()) got++;
    check("and all of it is answered", got === 51, { got });
    c.s.write("quit 0\n");
    await c.next();
    await p.end();
  },

  async killed() {
    for (const how of ["closed", "killed", "killed while it is sent 200 MB"]) {
      const p = await start();
      let gone;
      if (how === "closed") {
        const c = await connect(p.name);
        await c.next();
        await c.ask("ping 1"); // as in `hold`: not a visitor
        c.s.destroy();
        gone = performance.now();
      } else if (how === "killed") {
        const k = spawn(process.execPath, [fileURLToPath(import.meta.url), "hold", p.name], { stdio: ["ignore", "pipe", "inherit"], windowsHide: true });
        await new Promise((r) => k.stdout.once("data", r));
        execFileSync("taskkill", ["/PID", String(k.pid), "/F"], { stdio: "ignore", windowsHide: true });
        gone = performance.now();
      } else {
        const c = await connect(p.name);
        await c.next();
        c.s.write("flood 200 1024\n");
        while (c.bytes < 20 * MB) await sleep(10);
        c.s.destroy();
        gone = performance.now();
      }
      const e = await p.end();
      check(`the client ${how}: the program ends`, e.code === 1 && e.text.startsWith("end 1 "), { ...e, ms: +(performance.now() - gone).toFixed(0) });
    }
    // contract 57: a program that opens the pipe and leaves without a byte is a visitor, and the client after it is served
    {
      const p = await start();
      const v = await connect(p.name);
      v.s.destroy();
      // (an open that does not wait, as openSync's, is refused with EBUSY until the program has let the first go)
      (await connect(p.name)).s.destroy();
      const c = await connect(p.name);
      const first = await c.next();
      check("after two visitors the client is greeted and answered", first === "hello" && (await c.ask("ping 2")) === "pong 2", { first });
      c.s.write("quit 0\n");
      await c.next();
      check("and the program ends as the client says", (await p.end()).code === 0);
      const q = await start({ wait: 1500 });
      (await connect(q.name)).s.destroy();
      const e = await q.end();
      check("a visitor alone: no client in time, and the visitor is named", e.code === 1 && e.text.startsWith("end 2 ") && e.text.includes("(1 connected and left without sending a byte)"), e);
    }
  },

  async names() {
    const p = await start();
    const c = await connect(p.name);
    await c.next();
    let second = "opened";
    try {
      closeSync(openSync(`\\\\.\\pipe\\${p.name}`, "r+"));
    } catch (e) {
      second = e.code;
    }
    check("a second client is refused", second === "EBUSY", { second });
    const q = await start({ name: p.name });
    const e = await q.end();
    check("a name in use is refused", e.code === 3, e);
    check("the first client is not disturbed", (await c.ask("ping 1")) === "pong 1");
    c.s.write("quit 0\n");
    await c.next();
    await p.end();
    const r = await start({ wait: 1500 });
    const f = await r.end();
    check("no client in time", f.code === 1 && f.text.startsWith("end 2 "), f);
  },

  // the last line is read, though the program ends at once: 20 times, with 5 MB before it
  async last() {
    let lost = 0;
    for (let i = 0; i < 20; i++) {
      const p = await start();
      const c = await connect(p.name);
      await c.next();
      c.s.write(`echo ${"q".repeat(5 * MB)}\nquit 0\n`);
      const a = await c.next();
      const b = await c.next();
      if (a?.length !== 5 * MB || b !== "bye") lost++;
      await p.end();
    }
    check("the last line always arrives", lost === 0, { lost });
  },
};

for (const name of wanted) {
  const run = cases[name];
  if (!run) throw new Error(`no case ${name}`);
  console.log(`--- ${name}`);
  let timer;
  const limit = new Promise((_, no) => {
    timer = setTimeout(() => no(new Error("not done in 120 s")), 120000);
  });
  try {
    await Promise.race([run(), limit]);
  } catch (e) {
    check(name, false, { error: String(e?.stack ?? e) });
  }
  clearTimeout(timer);
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
