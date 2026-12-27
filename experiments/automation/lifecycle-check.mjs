// Contract 59's checks: `tblaunch ide --automation <name> --profile <dir>` (CONTRACT.md 2.8, "The automation channel"), the
// lifecycle of tbIDEAutomation's SPEC.md section 3, through a bare pipe client. Each run is on a private tbbroker desktop,
// with its profile under LR_AUT_OUT/<case>/, and writes no IDE state.
//
//   LR_AUT_OUT=<folder> TB_BETA=<n> node experiments/automation/lifecycle-check.mjs <tblaunch.exe> <case>...
//
// Cases:
//   lifecycle  hello (protocol 1.0, the install's build, tblaunch's pid, the library's methods); a request before configure
//              refused; configure answered with applied ["onDisconnect"]; ready with the window; ide.get ready; quit 7
//              answered, then exiting {code 7, why quit} as the last line, the pipe closed, and exit 7
//   left       configure, ready, then the client closes its end: exit 1
//   noclient   nobody connects: exit 1 after the 20 s, standard error says so
//   inuse      the pipe's name is taken: exit 2, standard error says so, no window
//   refusals   --automation without --profile, with --control, with --script, --profile without --automation, --profile
//              that is a file: exit 2 each, before anything starts
// Exit 0 every check passed, 1 not, 2 a mistake in the command line.
//
// Rules: processes end by pid (launchOnDesktop's job ends what is left); nothing polls but the pipe's appearance, which has no
// event to wait on (tools/tb-control.mjs does the same).
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { docsImport } from "../../tools/docs-root.mjs";

const { launchOnDesktop } = await docsImport("scripts/lib/tb-ide.mjs");
const [given, ...wanted] = process.argv.slice(2);
if (!given || !wanted.length || !process.env.LR_AUT_OUT || !process.env.TB_BETA) {
  console.error("usage: LR_AUT_OUT=<folder> TB_BETA=<n> node lifecycle-check.mjs <tblaunch.exe> <case>...");
  process.exit(2);
}
const exe = path.resolve(given);
const OUT = path.resolve(process.env.LR_AUT_OUT);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pipeName = () => `tblaunch-aut-${process.pid}-${randomBytes(6).toString("hex")}`;
let bad = 0;
function check(what, ok, o) {
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok || o !== undefined ? ` ${JSON.stringify(o)}` : ""}`);
}
// a promise that rejects after ms: a wall limit that only catches a hang
const within = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: nothing in ${ms} ms`)), ms))]);

// Starts `ide --automation` on a private desktop, standard error to a file of the case's folder.
async function start(caseName, extra = []) {
  const dir = path.join(OUT, caseName);
  const profile = path.join(dir, "profile");
  mkdirSync(profile, { recursive: true });
  const name = pipeName();
  const stderr = path.join(dir, "stderr.txt");
  const run = await launchOnDesktop({
    exe, args: ["ide", "--automation", name, "--profile", profile, ...extra], tag: "tblaunch-automation",
    env: { ...process.env }, stdout: path.join(dir, "stdout.txt"), stderr,
  });
  return { run, name, dir, err: () => { try { return readFileSync(stderr, "utf8"); } catch { return ""; } } };
}

// Connects once the pipe is there; tblaunch makes it before its window.
async function connect(name, run, ms = 15000) {
  let ended = false;
  run.exited.then(() => { ended = true; });
  for (const end = Date.now() + ms; ; await sleep(100)) {
    const s = net.connect(`\\\\.\\pipe\\${name}`);
    const why = await new Promise((r) => { s.once("connect", () => r(null)); s.once("error", (e) => r(e.code ?? e.message)); });
    if (!why) return client(s);
    if (ended) throw new Error(`tblaunch ended before the pipe ${name} was open`);
    if (why !== "ENOENT" || Date.now() >= end) throw new Error(`the pipe ${name} did not open: ${why}`);
  }
}

// One JSON object a line each way (SPEC.md section 2): requests by id, events in order, every line kept.
function client(s) {
  const lines = [];
  const waiters = [];
  let buf = "";
  let closed = false;
  const closedP = new Promise((r) => s.on("close", () => { closed = true; r(); waiters.splice(0).forEach((w) => w.no(new Error("the pipe closed"))); }));
  s.on("error", () => {});
  s.on("data", (d) => {
    buf += d.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, "");
      buf = buf.slice(i + 1);
      const m = JSON.parse(line);
      lines.push(m);
      for (const w of [...waiters]) if (w.test(m)) { waiters.splice(waiters.indexOf(w), 1); w.ok(m); }
    }
  });
  const next = (test) => {
    const seen = lines.find(test);
    if (seen) return Promise.resolve(seen);
    if (closed) return Promise.reject(new Error("the pipe closed"));
    return new Promise((ok, no) => waiters.push({ test, ok, no }));
  };
  let id = 0;
  return {
    lines,
    closed: closedP,
    event: (name, ms = 30000) => within(next((m) => m.event === name), ms, `event ${name}`),
    request: (method, params, ms = 30000) => {
      const myId = ++id;
      s.write(JSON.stringify(params ? { id: myId, method, params } : { id: myId, method }) + "\n");
      return within(next((m) => m.id === myId && !m.event), ms, `answer to ${method}`);
    },
    close: () => s.destroy(),
  };
}

async function lifecycle() {
  const { run, name } = await start("lifecycle");
  try {
    const c = await connect(name, run);
    const hello = await c.event("hello", 10000);
    const p = hello.params ?? {};
    check("hello is the first line", c.lines[0] === hello, c.lines[0]);
    check("hello: protocol 1.0", p.protocol?.major === 1 && p.protocol?.minor === 0, p.protocol);
    check("hello: the install's build", p.ide?.build === Number(process.env.TB_BETA), p.ide);
    check("hello: tblaunch's pid", p.pid === run.pid, { pid: p.pid, run: run.pid });
    check("hello: arch win32", p.arch === "win32", p.arch);
    const caps = p.capabilities ?? [];
    check("hello: configure, quit, ready and exiting in capabilities", ["configure", "quit", "ready", "exiting"].every((n) => caps.includes(n)), caps);
    const early = await c.request("ide.get");
    check("a request before configure is refused", early.error?.code === "refused", early);
    const conf = await c.request("configure", { onDisconnect: "exit" });
    check("configure: applied [onDisconnect]", JSON.stringify(conf.result?.applied) === '["onDisconnect"]', conf);
    const ready = await c.event("ready", 30000);
    const w = ready.params?.window ?? {};
    check("ready: project null", ready.params?.project === null, ready.params);
    check("ready: the window's size and scale", w.clientSize?.w > 0 && w.clientSize?.h > 0 && w.bounds?.w > 0 && w.scale > 0, w);
    const got = await c.request("ide.get");
    check("ide.get after ready: ready true", got.result?.ready === true, got);
    const q = await c.request("quit", { code: 7 });
    check("quit is answered", q.result !== undefined && !q.error, q);
    const exiting = await c.event("exiting", 10000);
    check("exiting {code 7, why quit}", exiting.params?.code === 7 && exiting.params?.why === "quit", exiting);
    await within(c.closed, 10000, "the pipe's close");
    check("exiting is the last line", c.lines[c.lines.length - 1] === exiting, c.lines[c.lines.length - 1]);
    const code = await within(run.exited, 15000, "tblaunch's end");
    check("exit 7", code === 7, code);
  } catch (e) {
    check("lifecycle ran", false, e.message);
    run.launcher.kill();
  }
}

async function left() {
  const { run, name } = await start("left");
  try {
    const c = await connect(name, run);
    await c.event("hello", 10000);
    await c.request("configure", {});
    await c.event("ready", 30000);
    c.close();
    const code = await within(run.exited, 15000, "tblaunch's end");
    check("left: the client closed its end: exit 1", code === 1, code);
  } catch (e) {
    check("left ran", false, e.message);
    run.launcher.kill();
  }
}

async function noclient() {
  const { run, err } = await start("noclient");
  try {
    const code = await within(run.exited, 30000, "tblaunch's end");
    check("noclient: exit 1", code === 1, code);
    check("noclient: standard error says no client in 20000 ms", err().includes("no client in 20000 ms"), err());
  } catch (e) {
    check("noclient ran", false, e.message);
    run.launcher.kill();
  }
}

async function inuse() {
  const name = pipeName();
  const holder = net.createServer(() => {});
  await new Promise((r) => holder.listen(`\\\\.\\pipe\\${name}`, r));
  const dir = path.join(OUT, "inuse");
  const profile = path.join(dir, "profile");
  mkdirSync(profile, { recursive: true });
  const stderr = path.join(dir, "stderr.txt");
  const run = await launchOnDesktop({
    exe, args: ["ide", "--automation", name, "--profile", profile], tag: "tblaunch-automation",
    env: { ...process.env }, stdout: path.join(dir, "stdout.txt"), stderr,
  });
  try {
    const code = await within(run.exited, 15000, "tblaunch's end");
    const text = readFileSync(stderr, "utf8");
    check("inuse: exit 2", code === 2, code);
    check("inuse: standard error says the name is in use", text.includes("is in use"), text);
  } catch (e) {
    check("inuse ran", false, e.message);
    run.launcher.kill();
  } finally {
    holder.close();
  }
}

// Each refusal ends before any window, page server or WebView2 exists (CONTRACT.md 2.8), so it runs as a plain child.
function refusals() {
  const dir = path.join(OUT, "refusals");
  const profile = path.join(dir, "profile");
  mkdirSync(profile, { recursive: true });
  const file = path.join(dir, "a-file.txt");
  writeFileSync(file, "not a folder\n");
  const script = path.join(dir, "s.js");
  writeFileSync(script, "tb.exit(0);\n");
  const cases = [
    ["without --profile", ["--automation", pipeName()], "--automation needs --profile"],
    ["with --control", ["--automation", pipeName(), "--profile", profile, "--control", pipeName()], "not used with --control"],
    ["with --script", ["--automation", pipeName(), "--profile", profile, "--script", script], "not used with --script"],
    ["--profile alone", ["--profile", profile], "--profile needs --automation"],
    ["--profile a file", ["--automation", pipeName(), "--profile", file], "a file, not a folder"],
  ];
  for (const [what, args, says] of cases) {
    const r = spawnSync(exe, ["ide", ...args, "--no-save"], { encoding: "utf8", timeout: 10000 });
    check(`refusals: ${what}: exit 2, "${says}"`, r.status === 2 && (r.stderr ?? "").includes(says), { code: r.status, stderr: r.stderr });
  }
}

const CASES = { lifecycle, left, noclient, inuse, refusals };
for (const w of wanted) {
  if (!CASES[w]) {
    console.error(`no such case: ${w}`);
    process.exit(2);
  }
}
for (const w of wanted) await CASES[w]();
console.log(`SUMMARY lifecycle-check ${path.basename(exe)}: ${bad ? `${bad} check(s) failed` : "every check passed"}`);
process.exit(bad ? 1 : 0);
