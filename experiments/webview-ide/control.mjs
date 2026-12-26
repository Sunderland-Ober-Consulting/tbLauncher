// Contract 47's checks: `tblaunch ide --control` (CONTRACT.md 2.8), through tools/tb-control.mjs or a bare socket. Each
// run is on a private tbbroker desktop, with a private APPDATA and profile under LR_WV_OUT/<name>/, and writes no IDE state.
//
//   LR_WV_OUT=<folder> TB_BETA=<n> node experiments/webview-ide/control.mjs <name> <exe> <case>...
//
// Cases:
//   ops     each operation and event once, each kind of error, requests before `ready`, a script put in before `load`;
//           unsubscribe (contract 50)
//   ends    each way a run ends, its exit code, its last line, and that its children are gone
//   limits  a client that stops reading, and a line that is too long
//   late    no client within 20 s
//   names   a name in use
//   safe    safeMode, when the target is picked by hand
//   window  the window maximized and back 40 times, the next step asked for as soon as the page shows the last one or a little
//           later: how often the page's size does not follow (jobs/window-toggle.job.json)
//   same    one project opened by a script and through the channel: the same events, and the same page text
// An <exe> named twinBASIC.exe is started with no verb (contract 44).
//
// Exit 0 every check passed, 1 not, 2 a mistake in the command line.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsImport } from "../../tools/docs-root.mjs";
import { connectControl, controlName, controlTb, renderers, startControl } from "../../tools/tb-control.mjs";

const { launchOnDesktop } = await docsImport("scripts/lib/tb-ide.mjs");
const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const E = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(E, "../..");
const [name, given, ...wanted] = process.argv.slice(2);
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
// the client that gets killed (ends, below): it connects, loads, says when the first compiler has started, and stays
if (name === "hold") {
  const c = await connectControl(given);
  await c.request("load");
  c.onEvent((m) => m.event === "compiler" && console.log(`compiler ${m.pid}`));
  await new Promise(() => {});
}
if (!given || !wanted.length || !install || !process.env.LR_WV_OUT) {
  console.error("usage: LR_WV_OUT=<folder> TB_BETA=<n> node control.mjs <name> <exe> <case>...");
  process.exit(2);
}
const exe = path.resolve(given);
const verb = path.basename(exe).toLowerCase() === "twinbasic.exe" ? [] : ["ide"];
const OUT = path.join(path.resolve(process.env.LR_WV_OUT), name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
function check(what, ok, o) {
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok || o !== undefined ? ` ${JSON.stringify(o)}` : ""}`);
}
async function until(f, ms = 30000) {
  for (const end = Date.now() + ms; ; await sleep(50)) {
    const v = await f();
    if (v || Date.now() >= end) return v;
  }
}
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};
// the project's first compile settled (its event alone: tb.ide.settled reads the page's target, which is not there yet so
// early), and the page done opening it
const OPEN = "typeof context !== 'undefined' && !!context.projectLoaded.value && !isRestarting && licenceIsSet && modalDialogs.length === 0";
async function opened(tb) {
  const s = await tb.waitFor("settled", { since: 0, timeout: 60000 });
  if (!(await tb.poll(() => tb.evaluate(OPEN), { timeout: 30000, interval: 50 }))) throw new Error("the page did not open the project in 30 s");
  return s;
}
// what a promise rejected with, or null when it did not
const refusal = (p) => p.then(() => null, (e) => ({ code: e.code, message: e.message }));

let runs = 0;
function setup(project) {
  const dir = path.join(OUT, `run${++runs}`);
  mkdirSync(path.join(dir, "appdata"), { recursive: true });
  mkdirSync(path.join(dir, "temp"), { recursive: true });
  let file = null;
  if (project) {
    file = path.join(dir, `${project}.twinproj`);
    const from = { "diag-load": "projects/diag-load/diag-load.twinproj" }[project];
    if (from) copyFileSync(path.join(ROOT, from), file);
    else copyFileSync(path.join(path.dirname(install.exe), "projects", "Sample 1.    HelloWorld", "projectName.twinproj"), file);
  }
  const log = path.join(dir, "log.txt");
  const env = { ...process.env, APPDATA: path.join(dir, "appdata"), TEMP: path.join(dir, "temp"), TMP: path.join(dir, "temp") };
  delete env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS;
  delete env.WEBVIEW2_USER_DATA_FOLDER;
  // a link must be refused because of --control, not because of the docs tools' variable
  delete env.TB_ADDIN_TEST;
  const args = ["--ide", install.exe, "--settings", "tbide-test", "--no-save", "--default-settings", "--size", "1280x880"];
  args.push("--udf", path.join(dir, "udf"), "--log", log);
  if (file) args.unshift(file);
  return { dir, file, log, options: { exe, env, args, stdout: path.join(dir, "out.txt"), stderr: path.join(dir, "err.txt"), dialogs: "close" } };
}
// a run with a client; `end()` waits for the program and checks the code, exiting, and the children
async function start(project, { more = [], secs = 120, connect } = {}) {
  const s = setup(project);
  if (!more.includes("--exit-after")) more = [...more, "--exit-after", String(secs)];
  const { run, c } = await startControl({ ...s.options, args: [...s.options.args, ...more], verb, connect });
  const end = async (what, code, why) => {
    const cap = setTimeout(() => run.launcher.kill(), 30000);
    const fin = await run.finished;
    clearTimeout(cap);
    const log = readFileSync(s.log, "utf8");
    const pids = [...log.matchAll(/(?:page server|compiler \S+) pid (\d+)/g)].map((m) => Number(m[1]));
    const left = await until(() => !pids.some(alive), 5000);
    check(`${what}: exit ${code}`, fin.code === code, { code: fin.code });
    if (why !== undefined) {
      const x = c.exiting;
      const last = c.events().at(-1);
      check(`${what}: exiting is the last line`, !!x && last === x && x.code === code && (why instanceof RegExp ? why.test(x.why) : x.why === why), { x });
    }
    check(`${what}: no child left, no box`, left && fin.dialogs.length === 0, { pids, dialogs: fin.dialogs });
    return { log, err: readFileSync(s.options.stderr, "utf8") };
  };
  return { ...s, run, c, end };
}

const cases = {
  async window() {
    const r = await start("diag-load");
    await r.c.request("load");
    const tb = await controlTb(r.c);
    await opened(tb);
    const width = () => r.c.evaluate("innerWidth");
    const normal = await width();
    const stuck = { maximized: 0, normal: 0 };
    const lag = [];
    for (let i = 0; i < 40; i++) {
      await tb.window("maximized");
      const t0 = Date.now();
      if (!(await until(async () => (await width()) > normal, 2000))) stuck.maximized++;
      lag.push(Date.now() - t0);
      await sleep((i % 5) * 60);
      await tb.window("normal");
      if (!(await until(async () => (await width()) === normal, 2000))) {
        stuck.normal++;
        const page = await r.c.evaluate("JSON.stringify([innerWidth, innerHeight, document.visibilityState])");
        console.log(`     round ${i}, ${(i % 5) * 60} ms after: the page is still ${page}`);
      }
    }
    console.log(`fact the page showed the maximized width after ${lag.sort((a, b) => a - b)[20]} ms (median), at most ${lag.at(-1)}`);
    check("the page follows the window, 40 times there and back", !stuck.maximized && !stuck.normal, stuck);
    await r.c.quit(0);
    await r.end("window", 0, "quit");
  },
  async ops() {
    const r = await start("diag-load");
    const { c } = r;
    check("hello is the first line", c.events()[0].event === "hello" && c.hello.contractVersion >= 47 && /^\d+\.\d+$/.test(c.hello.version) && c.hello.mode === "ide" && c.hello.pid === r.run.pid, c.hello);
    const order = [];
    c.onEvent((m) => order.push(m.event));
    // sent at once: those that need the WebView2 wait for it, and keep their order
    const EARLY = "window.__early = document.readyState + ' ' + typeof hostAppObject + ' ' + (typeof context)";
    const first = [
      c.send("Page.enable").then(() => order.push("enabled")),
      c.send("Page.addScriptToEvaluateOnNewDocument", { source: EARLY }).then(() => order.push("script")),
    ];
    // the errors, some of them before `ready` too
    const wrong = [
      ["no op", c.request(undefined), "badRequest"],
      ["an unknown op", c.request("fly"), "noSuchOp"],
      ["cdp without a method", c.request("cdp"), "badRequest"],
      ["cdp with an array", c.request("cdp", { method: "Page.enable", params: [] }), "badRequest"],
      ["subscribe without a name", c.request("subscribe"), "badRequest"],
      ["unsubscribe without a name", c.request("unsubscribe"), "badRequest"],
      ["a window state there is not", c.request("window", { state: "sideways" }), "badRequest"],
      ["a quit code that is text", c.request("quit", { code: "7" }), "badRequest"],
      ["an answer that is no text", c.request("answerDialog", { answer: 1 }), "badRequest"],
      ["a method there is not", c.request("cdp", { method: "Page.fly" }), "failed"],
    ];
    for (const [what, p, code] of wrong) {
      const e = await refusal(p);
      check(`${what}: ${code}`, e?.code === code, e);
    }
    await Promise.all(first);
    check("the early requests were answered after ready", order.indexOf("ready") >= 0 && order.indexOf("ready") < order.indexOf("enabled") && order.indexOf("enabled") < order.indexOf("script"), order);
    const before = await c.evaluate("location.href");
    check("nothing is loaded before load", before === "about:blank", before);
    // ids as text, an id that is neither, a member nobody knows, no id at all
    const raw = [];
    c.socket.on("data", (b) => raw.push(b.toString("utf8")));
    c.socket.write('{"id":"a \\"b\\"","op":"log","text":"one","more":[1]}\n{"op":"log","text":"two"}\r\n{"id":{},"op":"log","text":"three"}\n');
    await c.request("log", { text: "four \u00e9 \u{1F600}" });
    const lines = raw.join("").split("\n");
    check("an id that is text comes back", lines.includes('{"id":"a \\"b\\"","result":null}'), lines);
    check("an id that is an object is refused", lines.some((l) => l.startsWith('{"id":null,"error":') && l.endsWith('"code":"badRequest"}')), lines);
    check("a request with no id gets no answer", lines.filter((l) => l.includes('"result":null')).length === 2, lines);

    await c.request("load");
    check("a second load fails", (await refusal(c.request("load")))?.code === "failed");
    const tb = await controlTb(c);
    const settled = await opened(tb);
    check("the compile's events came", ["compiler", "done", "settled", "ev"].every((k) => tb.events().some((m) => m.event === k)), settled);
    const early = await c.evaluate("window.__early");
    check("a script put in before load runs before the page's own", typeof early === "string" && early.startsWith("loading") && early.endsWith("undefined"), { early });

    const width = () => c.evaluate("innerWidth");
    const normal = await width();
    await tb.window("maximized");
    check("window maximized", !!(await until(async () => (await width()) > normal, 5000)), { normal, now: await width() });
    await tb.window("normal");
    check("window normal", !!(await until(async () => (await width()) === normal, 5000)), { normal, now: await width() });
    // the protocol's events, and a box of the page's that the client answers
    const since = tb.seq();
    await c.evaluate("window.__said = 'open'; setTimeout(() => { window.__said = confirm('q'); }, 0)");
    const box = await tb.waitFor("cdp", { since, timeout: 10000, test: (m) => m.name === "Page.javascriptDialogOpening" });
    await c.send("Page.handleJavaScriptDialog", { accept: true });
    check("the page's confirm, answered through cdp", box.params.message === "q" && (await until(() => c.evaluate("window.__said === true"), 5000)) === true);
    // params goes to the page as its own text: characters outside ASCII and the Basic Multilingual Plane, a tab and a
    // quote, five UTF-16 units in the page's string. (A lone surrogate, an escape in the line, WebView2 refuses: "cdp
    // failed: Class not registered".)
    const odd = `'${String.fromCodePoint(0xe9, 0x1f600)}\t"'.length`;
    check("a script's text reaches the page as sent", (await c.evaluate(odd)) === 5);
    // unsubscribe (contract 50): an event no longer comes once unsubscribed, and comes again once subscribed again. That
    // it did not come is shown by a marker of another kind sent after it: events come in the order the page raised them.
    await c.send("Runtime.enable");
    const logged = (text, from) => tb.waitFor("cdp", { since: from, timeout: 10000, test: (m) => m.name === "Runtime.consoleAPICalled" && m.params.args?.[0]?.value === text });
    await c.subscribe("Runtime.consoleAPICalled");
    let at = tb.seq();
    await c.evaluate("console.log('tb-sub-a')");
    check("a subscribed event comes", !!(await logged("tb-sub-a", at).catch(() => null)));
    check("unsubscribe answers null", (await c.unsubscribe("Runtime.consoleAPICalled")) === null);
    check("a second unsubscribe is no error", (await c.unsubscribe("Runtime.consoleAPICalled")) === null);
    check("unsubscribing a name never subscribed is no error", (await c.unsubscribe("Animation.animationStarted")) === null);
    at = tb.seq();
    await c.evaluate("console.log('tb-sub-b')");
    await c.subscribe("Runtime.exceptionThrown");
    await c.evaluate("setTimeout(() => { throw new Error('tb-sub-marker'); }, 0)");
    const marker = await tb
      .waitFor("cdp", { since: at, timeout: 10000, test: (m) => m.name === "Runtime.exceptionThrown" && /tb-sub-marker/.test(m.params.exceptionDetails?.exception?.description ?? "") })
      .catch(() => null);
    const leaked = tb.events(at).some((m) => m.event === "cdp" && m.name === "Runtime.consoleAPICalled");
    check("an unsubscribed event does not come (a later marker did)", !!marker && !leaked, { marker: !!marker, leaked });
    await c.unsubscribe("Runtime.exceptionThrown");
    await c.subscribe("Runtime.consoleAPICalled");
    at = tb.seq();
    await c.evaluate("console.log('tb-sub-c')");
    check("subscribed again, it comes again", !!(await logged("tb-sub-c", at).catch(() => null)));
    await c.unsubscribe("Runtime.consoleAPICalled");
    await c.send("Runtime.disable");
    // a link, and the native dialogs
    const answer = await c.evaluate(`hostAppObject.Shell('cmd.exe /c start "link" "https://example.com/a"')`, { awaitPromise: true });
    check("a link is an event", answer === true && tb.events(since).some((m) => m.event === "link" && m.url === "https://example.com/a"), answer);
    const asked = async (what, act, kind, want, queued) => {
      const from = tb.seq();
      await act();
      const d = await tb.waitFor("dialog", { since: from, timeout: 10000 }).catch((e) => e.message);
      check(what, d.kind === kind && d.answer === want && d.queued === queued && d.title.length > 0, d);
    };
    const open = async () => {
      await tb.ide.resetUi();
      await tb.ide.menu("File", "Open Project");
    };
    await asked("a dialog with nothing queued is cancelled", open, "open", "", false);
    await tb.answerDialog("");
    await asked("a dialog answered as cancelled", open, "open", "", true);
    // the project again, as tb.ide does it: the first compiler ends
    const again = await tb.ide.openProject(r.file);
    check("a project opened with a queued answer", !!again.settled && tb.events().some((m) => m.event === "dialog" && m.answer === r.file && m.queued) && again.events.some((e) => e.startsWith("compilerEnded")), again.events);
    const from = tb.seq();
    await tb.ide.command("tbBuild_Start");
    const build = await tb.waitFor("build", { since: from, timeout: 60000 });
    check("a build and its console lines are events", typeof build.verdict === "string" && tb.events(from).some((m) => m.event === "console" && m.text.length > 0), build);
    await c.quit(7);
    const { log } = await r.end("quit", 7, "quit");
    check("log writes control: lines", ["one", "two", "four"].every((t) => log.includes(` control: ${t}`)) && !log.includes("control: three"));
  },

  async ends() {
    let r = await start(null);
    await r.c.request("load");
    await r.c.quit();
    await r.end("quit with no code", 0, "quit");

    r = await start("hello");
    await r.c.request("load");
    let tb = await controlTb(r.c);
    await opened(tb);
    await r.c.evaluate("setTimeout(() => hostAppObject.Exit(), 0)");
    await r.end("the page's Exit", 0, "page");

    r = await start(null, { more: ["--exit-after", "5"] });
    await r.end("--exit-after", 3, "exit-after");

    r = await start("hello");
    await r.c.request("load");
    tb = await controlTb(r.c);
    await tb.waitFor("compiler", { since: 0, timeout: 30000 });
    r.c.close();
    let said = await r.end("the client closes during a compile", 1);
    check("standard error says why", /^tblaunch ide: the control channel ended: the client closed its end/m.test(said.err), said.err);

    for (const line of ["not json", "[1]", ""]) {
      r = await start(null);
      r.c.socket.write(`${line}\n`);
      await r.end(`the line ${JSON.stringify(line)}`, 1, /^failed: the client sent a line that is not a JSON object/);
    }

    r = await start(null);
    await r.c.request("load");
    // ended, not crashed (Page.crash): a crashed renderer lives on for 2 to more than 12 s, and WebView2 reports it only
    // when it has gone (jobs/control-crash.job.json)
    await until(() => r.c.evaluate("location.href.includes('main.htm') && document.readyState === 'complete'").catch(() => false));
    const pids1 = renderers(path.join(r.dir, "udf"));
    for (const pid of pids1) process.kill(pid);
    check("the page has one process", pids1.length === 1, pids1);
    await r.end("the page's process goes", 1, /^failed: the IDE page's WebView2 process failed \(the render process exited\)/);

    // a client that is killed, in a process of its own
    const s = setup("hello");
    const pipe = controlName();
    const run = await launchOnDesktop({ ...s.options, args: [...verb, ...s.options.args, "--exit-after", "120", "--control", pipe], tag: "tblaunch-control" });
    const client = spawn(process.execPath, [fileURLToPath(import.meta.url), "hold", pipe], { stdio: ["ignore", "pipe", "inherit"], windowsHide: true });
    await new Promise((ok) => {
      client.stdout.on("data", ok);
      client.on("exit", ok);
    });
    check("the client lived until the compiler started", client.exitCode === null);
    client.kill();
    const cap = setTimeout(() => run.launcher.kill(), 30000);
    const fin = await run.finished;
    clearTimeout(cap);
    const pids = [...readFileSync(s.log, "utf8").matchAll(/(?:page server|compiler \S+) pid (\d+)/g)].map((m) => Number(m[1]));
    check("the client is killed during a compile: exit 1, no child left", fin.code === 1 && pids.length >= 2 && !!(await until(() => !pids.some(alive), 5000)), { code: fin.code, pids });

    // a start that fails
    const f = setup(null);
    const args = f.options.args.map((a) => (a === install.exe ? path.join(f.dir, "nothing", "twinBASIC.exe") : a));
    const failed = await launchOnDesktop({ ...f.options, args: [...verb, ...args, "--control", controlName()], tag: "tblaunch-control" });
    const end = await failed.finished;
    check("a start that fails: exit 1 and the message, no box", end.code === 1 && /^tblaunch ide: /.test(readFileSync(f.options.stderr, "utf8")) && end.dialogs.length === 0, { code: end.code });
  },

  async limits() {
    // what the client does not read: 20 answers of 20 MB, over the 256 MB that may wait
    let r = await start(null);
    await r.c.send("Page.enable");
    r.c.socket.pause();
    for (let i = 0; i < 20; i++) r.c.evaluate("'x'.repeat(20e6)").catch(() => {});
    const said = await r.end("a client that stops reading", 1);
    check("standard error says why", /stopped reading/.test(said.err), said.err);

    r = await start(null);
    const part = Buffer.alloc(1 << 20, 120);
    for (let i = 0; i < 66 && !r.c.socket.destroyed; i++) if (!r.c.socket.write(part)) await Promise.race([new Promise((ok) => r.c.socket.once("drain", ok)), new Promise((ok) => r.c.socket.once("close", ok))]);
    await r.end("a line that is too long", 1, /^failed: .*a line of more than/);
  },

  async late() {
    const s = setup(null);
    const t0 = Date.now();
    const run = await launchOnDesktop({ ...s.options, args: [...verb, ...s.options.args, "--control", controlName()], tag: "tblaunch-control" });
    const fin = await run.finished;
    const ms = Date.now() - t0;
    const err = readFileSync(s.options.stderr, "utf8");
    check("no client within 20 s: exit 1", fin.code === 1 && ms >= 20000 && /no client in 20000 ms/.test(err) && fin.dialogs.length === 0, { code: fin.code, ms, err });
  },

  async names() {
    const pipe = controlName();
    const server = net.createServer(() => {});
    await new Promise((ok) => server.listen(`\\\\.\\pipe\\${pipe}`, ok));
    const s = setup(null);
    const run = await launchOnDesktop({ ...s.options, args: [...verb, ...s.options.args, "--control", pipe], tag: "tblaunch-control" });
    const fin = await run.finished;
    server.close();
    const err = readFileSync(s.options.stderr, "utf8");
    const out = readFileSync(s.options.stdout, "utf8");
    check("a name in use: exit 2, before anything starts", fin.code === 2 && err.includes(`--control: the name is in use: ${pipe}`) && out === "", { code: fin.code, err, out });
  },

  async safe() {
    const r = await start("hello");
    await r.c.request("load");
    const tb = await controlTb(r.c);
    await opened(tb);
    const since = tb.seq();
    await tb.ide.setTarget("nocompile");
    const m = await tb.waitFor("safeMode", { since, timeout: 30000 });
    check("safeMode is an event", m.crashed === false && m.pid > 0, m);
    check("a wait for a compile fails in Safe Mode", /Safe Mode/.test((await refusal(tb.ide.settled({ timeout: 10000 })))?.message ?? ""));
    await r.c.quit(0);
    await r.end("Safe Mode ends nothing", 0, "quit");
  },

  async same() {
    // the events without what differs from run to run, process ids and times
    const plain = (list) =>
      list
        .filter((m) => !["cdp", "hello", "ready", "dialog", "link", "exiting", "ev"].includes(m.event))
        // the members by name: the WebView2 sorts a script's
        .map(({ pid, ...m }) => Object.fromEntries(Object.entries(m).sort(([x], [y]) => (x < y ? -1 : 1))));
    const s = setup("diag-load");
    const out = path.join(s.dir, "script-out");
    const script = path.join(s.dir, "same.js");
    writeFileSync(
      script,
      `await tb.waitFor("settled", { since: 0, timeout: 60000 });
if (!(await tb.poll(() => tb.evaluate(${JSON.stringify(OPEN)}), { timeout: 30000, interval: 50 }))) throw new Error("the project did not open");
await tb.writeFile("seen.json", JSON.stringify({ events: tb.events(), text: await tb.page.text() }));
`,
    );
    const run = await launchOnDesktop({ ...s.options, args: [...verb, ...s.options.args, "--exit-after", "120", "--script", script, "--out", out], tag: "tblaunch-control" });
    const fin = await run.finished;
    check("the script ran", fin.code === 0, fin);
    const byScript = JSON.parse(readFileSync(path.join(out, "seen.json"), "utf8"));
    const r = await start("diag-load");
    await r.c.request("load");
    const tb = await controlTb(r.c);
    await opened(tb);
    const [a, b] = [plain(byScript.events), plain(tb.events())].map((x) => JSON.stringify(x));
    check("the same events", a === b, a === b ? undefined : { script: a, channel: b });
    const text = await tb.page.text();
    check("the same page text", text === byScript.text && text.length > 100, text === byScript.text ? undefined : { script: byScript.text, channel: text });
    await r.c.quit(0);
    await r.end("same", 0, "quit");
  },
};

for (const w of wanted) {
  if (!cases[w]) {
    console.error(`no case ${w}; cases: ${Object.keys(cases).join(", ")}`);
    process.exit(2);
  }
  const t0 = Date.now();
  console.log(`-- ${w}`);
  try {
    await cases[w]();
  } catch (e) {
    check(`${w} ran to its end`, false, e.stack);
  }
  console.log(`-- ${w}: ${Date.now() - t0} ms`);
}
console.log(bad ? `${bad} check(s) failed` : "every check passed");
process.exit(bad ? 1 : 0);
