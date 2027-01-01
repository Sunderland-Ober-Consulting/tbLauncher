// Contracts 59 and 60's checks: `tblaunch ide --automation <name> --profile <dir>` (CONTRACT.md 2.8, "The automation
// channel"), the lifecycle of tbIDEAutomation's SPEC.md section 3, through a bare pipe client. Each run is on a private
// tbbroker desktop, with its profile under LR_AUT_OUT/<case>/, and writes no IDE state.
//
//   LR_AUT_OUT=<folder> TB_BETA=<n> node experiments/automation/lifecycle-check.mjs <tblaunch.exe> <case>...
//
// Cases:
//   lifecycle  hello (protocol 1.16 from tbIDEAutomation 0.59.0, the install's build, tblaunch's pid, the library's methods and the registry's); a
//              request before configure refused; configure answered with applied ["onDisconnect"]; ready with the window;
//              ide.get ready; quit 7 answered, then exiting {code 7, why quit} as the last line, the pipe closed, and exit 7
//   left       configure, ready, then the client closes its end: exit 1
//   input      (contract 81, plan/PLAN-elements.md) the pointer, the keyboard, element.click, hover and scrollIntoView, what keeps a
//              press from its target, a press that opens a native picker, and drags: a splitter, a tab, a file, a panel
//   menus      (contract 83, plan/PLAN-menus.md) the bar, menus and submenus opened, walked and closed by path, a context menu, a
//              picker from the File menu, a menu added to the bar, and the commands' captions; menuslow, in a low window
//   quickfind  (contract 83) Quick Find's widget among the elements
//   inputleft  (contract 81) the client gone in the middle of a drag, under onDisconnect stay: nothing dropped, no button held
//   noclient   nobody connects: exit 1 after the 20 s, standard error says so
//   inuse      the pipe's name is taken: exit 2, standard error says so, no window
//   refusals   --automation without --profile, with --control, with --script, a project with --no-relay, --profile that is
//              a file: each names a good pipe, so its client gets hello and then exiting {code 2, why commandLine,
//              message}, the pipe closes, and exit 2 with the message on standard error (contract 60); --profile without
//              --automation names none: exit 2 at once
//   registry   (contract 60) configure with a registry tree that holds the window's rectangle: applied has "registry",
//              registry.read gives the tree back, and ready's window has the tree's size (the IDE read it from the tree)
//   holdstart  (contract 77) the command line's open held: let go, cancelled before it is held, a folder's cancelled, a project
//              that cannot be loaded (holdjunk, also a case of its own), and the client gone; five IDEs beside each other
//   projecthold (contract 77) opens held after the start: by request, from the menu's and the start page's calls, a second
//              one, a restart and a change of target meanwhile, a request whose time runs out, and honour again
//   window     (contract 60) configure's window.clientSize: applied has "window", ready's clientSize is the one asked; with
//              scale too, window is not in applied
//   project    (contract 60) a project on the command line: ready names it, and comes after the compiler's file tree
//              (the log's order); wait.idle for io holds after ready
//   compile    (contract 61) hello lists compiler.get, the compile events, the tap and the holds; a project's first
//              compile: compile.started then compile.ended, seq 1, its rows as many as tblaunch's own settle counted (the
//              log's "compile settled (round 1): ... N diagnostic(s)"), files named; wait.idle for compiler holds;
//              compiler.get says idle, the main compiler's pid, win32, lastCompile seq 1; the tap gives each
//              compiler.request its compiler.response
//   hold       (contract 61) test.holdResponse for fs ReadFileContent right after configure (the library applies it as
//              ready goes, before the page's reads of the project's files): test.responseHeld names it, with the id of a
//              request the tap saw; test.releaseResponses releases 1, and the log says the relay held 1 message before
//              the release and none after; the compile then settles (wait.idle for compiler)
//   problems   (contract 63, plan/PLAN-compiler-model.md step 1) projects/problems-facts, packed by `tblaunch import`:
//              hello lists problems.get and compiler.get and none of the names withheld; after the first compile,
//              problems.get has the 12 rows plan/PLAN-pin-0.25.md's "Measured" found, in the panel's order (alpha.twin,
//              Other.twin, Startup.twin, Zulu.twin, each file's rows as the compiler gave them), counts 7, 3, 1, 1, the
//              filters as the page hook reports them and the rows following them, compile.ended's seq, and the same
//              rows as compile.ended's; compiler.get as in compile; problems.setFilters (step 3) both ways, the rows
//              following, the counts not, the version growing
//   restart    (contract 63, step 3) compiler.restart three times: each {pid} a new compiler's, whose compile.ended
//              comes, and compiler.get names it, idle; the counts the project's after. Step 4: the first compiler's
//              compiler.restarted is why start, each restart's why request, and no compiler.crashed or safeMode
//   target     (contract 63, step 3) compiler.setTarget win32 when it is so: the same pid at once; win64, nocompile and
//              win32: each a new compiler, compiler.get's arch and state (safeMode for nocompile, its rows kept). Step 4:
//              each compiler.restarted is why target, and no compiler.crashed or safeMode
//   crash      (contract 63, step 4) test.killCompiler until Safe Mode: each {pid} the main compiler's, then
//              compiler.crashed {pid, file null, restarts n} and compiler.restarted {why crash}; compiler.safeMode once,
//              at the third kill (the page's count); compiler.get then safeMode. crash-load is the same, its unit
//              holding system-load. crash-gap (contract 66): one kill, then 65 s, then kills with restarts 1, 2, 3, 4,
//              Safe Mode at the fourth after the gap
//   compiler   (contract 63, step 2) the same project: the page's services badge (operational, its text, its tooltip's
//              four lines) in compiler.get and compiler.services; the licence set with the badge's edition, in
//              compiler.get and compiler.licence (a machine with a licence key; only the edition is printed); the
//              add-ins by name; from contract 67 addinsRoot empty, since no add-in loads without --addins, and from 69
//              addinsRoots []
//   addins     (contract 67, plan/PLAN-addins.md step 2) with no --addins, no add-in (the private APPDATA's included);
//              with two, exactly their add-ins for each compiler, win32 and win64, across compiler.restart; nothing
//              left in the private TEMP (addins, above); refusals has --addins' mistakes
//   filterslate problems.setFilters asked for before the page has restored the project's state (a document script,
//              TBLAUNCH_TEST_PAGE_SCRIPT, starts the restore 3 s late): the filters asked for hold after it. Up to
//              71.0's fix the request was answered at once, and the restore undid it
//   evaluate   (contract 76, plan/PLAN-evaluate.md) projects/evaluate-facts: debugger.evaluate in the test context, on win32
//              and win64: a pass, a failed assertion, a run-time error, an access violation, a Stop, a Sub that is not
//              there; no run event; one that hangs answered timeout, the actions busy, and ended by compiler.restart;
//              the compiler killed during a case, and during a console.execute, and the next case answered
//   consolebusy console.execute 40 times with the page's thread kept busy (a document script, TBLAUNCH_TEST_PAGE_SCRIPT,
//              spinning 120 ms in each 140): each echoes its own text. Up to 71.0's fix the Enter could overtake the text
//              and an empty line went in
//   console    (the console model, plan/PLAN-console-model.md) projects/console-facts, packed by `tblaunch import`: hello
//              lists section 5.11's names but console.input (withheld); console.execute of Hello, Partial, Padded,
//              Markup, ?1+1 and ClsTwice, each answered with the echo, the lines as the page shows them and the time
//              taken, the appends as console.appended, Debug.Cls's clears by program and "last" lost; console.wait for a
//              held line and for quiet; console.clear by command; setTimestamps both ways; Flood 20000's lines;
//              Hello ended (paused false, reason null); Fails answered at its error, paused, reason error, with its line
//              before the error (protocol 1.3)
//   conditions (the build model's step 2, plan/PLAN-build-model.md) projects/build-facts, built by LLVM: wait.idle's
//              licence and unlocked against the page's own lockUICount and licenceIsSet: after the open, with a dialog, a
//              menu and a progress box that replaces itself, the licence flag cleared and set, two restarts, an LLVM
//              build's "Compiling...", and a box opened over it, which leaves the page locked (the page's own fault)
//   build-plain, build-errors, build-llvm, build-rab, build-rab-ends (the build model, plan/PLAN-build-model.md step 3)
//              projects/build-facts and its variants, an IDE for each: build.start's answer and events, build.get, the
//              log against console.lines, the output on disk, the refusals of build.start, a build the page starts, a
//              clean, a failure, an exe held open, LLVM's refusals, a [RunAfterBuild] procedure's end of the build, the
//              compiler killed; and `tblaunch build`'s verdict on the same project
//   runs, build-rab-stops (step 4) run.started and run.ended: F5, F6, one run through a break and a continue, a stop, the
//              compiler killed, none for console.execute; and a [RunAfterBuild] procedure that pauses, stopped
//   projectmodel (the project model, plan/PLAN-project-model.md step 3) project.get and project.files against the page's own
//              state and tree, through an edit, files made, moved and deleted, a save, a restart, a crash, a Save As, a close
//              and opens from the page's lists, with their events; and the same of a project folder
//   projectread (step 4) project.readFile and project.settings: text and bytes against the files on disk, an edit read at
//              once, many reads at once, reads asked for as the compiler is lost and as the project closes
//   projectopen (contract 74, plan/PLAN-project-open.md step 2) project.open and project.close: each answer after its event,
//              what is refused and that nothing changed then, over an open project, with the start page or Safe Mode's box up,
//              in a restart and as the compiler is lost, and one open told for a project the page loads twice
//   projecttree (contract 74, step 3) project folders opened by request, one after another, with --export and without: what
//              is written into each, the folder free for another run once it is closed, one changed by something else
//   projectsave (the same) project.saveAll, and a close that saves, against the file on disk: refused by Windows, the
//              compiler lost, nothing to save; and a project folder, written back or changed by something else
//   boxes      (contract 78, plan/PLAN-commands-boxes.md) the page's boxes and notifications: listed, answered by a caption,
//              closed, one over another, the start page, a progress box, the page's alert
//   pickers, pickerlate (the same) the nine file pickers answered, cancelled and queued, the compiler and the page going on
//              meanwhile, the client gone while one waits; and one nobody answers, cancelled after 60 s
//   saveprompt (the same) each button of the save prompt of project.close and project.open, a save that fails, and a request
//              whose time runs out with the prompt up
//   commands   (the same, step 5) command.list against the page's table, command.get, and command.execute: unknown, disabled, a
//              program run and stopped, an argument, boxes, a picker, one that throws, one that holds the page, one too late
//   mends      (contract 88, plan/PLAN-mends.md) a box's greyed buttons, an add-in's ticked menu entries, Enabled Libraries' ticks, and the controls
//              that say what they are by an attribute, an add-in's and the Object Browser's
//   clipboard, clipboardframes (contract 89, plan/PLAN-outside.md) the private clipboard by each way the IDE copies and pastes, and that a
//              frame and the web panel can do neither; on a window station of their own (experiments/outside-facts/station.py)
//   links      (contract 89) shell.requested for a link, another command and a window, and test.openLink
//   tree       (contract 68, plan/PLAN-tree-profile.md) a project folder: ready and ide.get name it; a second run on it is
//              refused; the work folder is in the profile, nothing in LOCALAPPDATA; a run ended by its pid frees it
//              (tree, above)
// Exit 0 every check passed, 1 not, 2 a mistake in the command line.
//
// Rules: processes end by pid (launchOnDesktop's job ends what is left); nothing polls but the pipe's appearance, which has no
// event to wait on (tools/tb-control.mjs does the same).
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, closeSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { docsImport } from "../../tools/docs-root.mjs";
import { COPIER_ARGS, copierPage, pressInPanel } from "../outside-facts/copier.mjs";

// under station.py the IDE starts on the desktop this runs on, which is the station's, and no broker is asked
const launchOnDesktop = process.env.LR_STATION === "1" ? launchHere : (await docsImport("scripts/lib/tb-ide.mjs")).launchOnDesktop;
async function launchHere({ exe, args, env, stdout, stderr }) {
  const [o, e] = [openSync(stdout, "w"), openSync(stderr, "w")];
  const child = spawn(exe, args, { env, stdio: ["ignore", o, e] });
  return { pid: child.pid, exited: new Promise((ok) => child.on("exit", (code) => { closeSync(o); closeSync(e); ok(code); })), launcher: { kill: () => child.kill() } };
}
const [given, ...wanted] = process.argv.slice(2);
if (!given || !wanted.length || !process.env.LR_AUT_OUT || !process.env.TB_BETA) {
  console.error("usage: LR_AUT_OUT=<folder> TB_BETA=<n> node lifecycle-check.mjs <tblaunch.exe> <case>...");
  process.exit(2);
}
const exe = path.resolve(given);
// every IDE and build is the install of TB_BETA: with none named, tblaunch takes the newest on the Desktop
const INSTALL = (await docsImport("scripts/lib/tb-install.mjs")).listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!INSTALL) {
  console.error(`lifecycle-check: no install of BETA ${process.env.TB_BETA} on the Desktop`);
  process.exit(2);
}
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
async function start(caseName, extra = [], env = {}) {
  const dir = path.join(OUT, caseName);
  const profile = path.join(dir, "profile");
  mkdirSync(profile, { recursive: true });
  const name = pipeName();
  const stderr = path.join(dir, "stderr.txt");
  const run = await launchOnDesktop({
    exe, args: ["ide", "--automation", name, "--profile", profile, "--ide", INSTALL.exe, ...extra], tag: "tblaunch-automation",
    env: { ...process.env, ...env }, stdout: path.join(dir, "stdout.txt"), stderr,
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
    // the first line, seen or to come, that test holds for
    when: (test, ms, what) => within(next(test), ms, what),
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
    // 1.0 up to tbIDEAutomation 0.31.0 (contract 64), 1.1 from 0.32.0, 1.2 from 0.34.0 (contract 69), 1.3 from 0.35.0,
    // 1.4 from 0.42.0 (contract 76), 1.6 from 0.46.0 (contract 79), 1.7 from 0.48.0, 1.9 from 0.50.0, 1.10 from 0.51.0 (contract 81), 1.11 from 0.52.0, 1.12 from 0.54.0, 1.13 from 0.55.0 (contract 84), 1.14 from 0.56.0 (contract 85), 1.15 from 0.57.0 (contract 86), 1.16 from 0.59.0 (contract 88)
    check("hello: protocol 1.16", p.protocol?.major === 1 && p.protocol?.minor === 16, p.protocol);
    check("hello: the install's build", p.ide?.build === Number(process.env.TB_BETA), p.ide);
    check("hello: tblaunch's pid", p.pid === run.pid, { pid: p.pid, run: run.pid });
    check("hello: arch win32", p.arch === "win32", p.arch);
    const caps = p.capabilities ?? [];
    check("hello: configure, quit, ready and exiting in capabilities", ["configure", "quit", "ready", "exiting"].every((n) => caps.includes(n)), caps);
    check("hello: the registry's in capabilities, not registry.addins", ["registry", "registry.read", "registry.write", "registry.changed"].every((n) => caps.includes(n)) && !caps.includes("registry.addins"), caps);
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

// Each refusal ends before any window, page server or WebView2 exists (CONTRACT.md 2.8), so it runs as a plain child. One
// that names a good pipe makes it, and tells its client (contract 60); one that names none ends at once.
async function refusals() {
  const dir = path.join(OUT, "refusals");
  const profile = path.join(dir, "profile");
  mkdirSync(profile, { recursive: true });
  const file = path.join(dir, "a-file.txt");
  writeFileSync(file, "not a folder\n");
  const script = path.join(dir, "s.js");
  writeFileSync(script, "tb.exit(0);\n");
  const cases = [
    ["without --profile", (n) => ["--automation", n], "--automation needs --profile"],
    ["with --control", (n) => ["--automation", n, "--profile", profile, "--control", pipeName()], "not used with --control"],
    ["with --script", (n) => ["--automation", n, "--profile", profile, "--script", script], "not used with --script"],
    ["a project with --no-relay", (n) => [path.join(dir, "p.twinproj"), "--automation", n, "--profile", profile, "--no-relay"], "needs the relay"],
    ["--profile a file", (n) => ["--automation", n, "--profile", file], "a file, not a folder"],
    // contract 67
    ["--addins no such folder", (n) => ["--automation", n, "--profile", profile, "--addins", path.join(dir, "no-such")], "--addins: no such folder"],
    ["--addins a file", (n) => ["--automation", n, "--profile", profile, "--addins", file], "--addins: a file, not a folder"],
    ["--addins a folder twice", (n) => ["--automation", n, "--profile", profile, "--addins", profile, "--addins", profile + "\\"], "--addins: a folder given twice"],
  ];
  for (const [what, args, says] of cases) {
    const name = pipeName();
    let stderr = "";
    const child = spawn(exe, ["ide", ...args(name), "--no-save"], { stdio: ["ignore", "ignore", "pipe"] });
    child.stderr.on("data", (d) => { stderr += d.toString("utf8"); });
    const run = { pid: child.pid, launcher: child, exited: new Promise((r) => child.on("exit", (code) => r(code))) };
    try {
      const c = await connect(name, run, 10000);
      const hello = await c.event("hello", 10000);
      const ex = await c.event("exiting", 10000);
      const p = ex.params ?? {};
      check(`refusals: ${what}: hello, then exiting {code 2, why commandLine, "${says}"}`, c.lines[0] === hello && p.code === 2 && p.why === "commandLine" && (p.message ?? "").includes(says), c.lines);
      await within(c.closed, 10000, "the pipe's close");
      check(`refusals: ${what}: exiting is the last line`, c.lines[c.lines.length - 1] === ex, c.lines[c.lines.length - 1]);
      const code = await within(run.exited, 10000, "tblaunch's end");
      check(`refusals: ${what}: exit 2, standard error says "${says}"`, code === 2 && stderr.includes(says), { code, stderr });
    } catch (e) {
      check(`refusals: ${what} ran`, false, e.message);
      child.kill();
    }
  }
  const r = spawnSync(exe, ["ide", "--profile", profile, "--no-save"], { encoding: "utf8", timeout: 10000 });
  check(`refusals: --profile alone: exit 2 at once, "--profile needs --automation"`, r.status === 2 && (r.stderr ?? "").includes("--profile needs --automation"), { code: r.status, stderr: r.stderr });
  const ra = spawnSync(exe, ["ide", "--addins", profile, "--no-save"], { encoding: "utf8", timeout: 10000 });
  check(`refusals: --addins alone: exit 2 at once, "--addins needs --automation"`, ra.status === 2 && (ra.stderr ?? "").includes("--addins needs --automation"), { code: ra.status, stderr: ra.stderr });
}

// The window's rectangle as the shipped shell keeps it, in physical pixels (IdeSettings, the GetSetting store).
const SETTINGS_KEY = ["HKEY_CURRENT_USER", "Software", "VB and VBA Program Settings", "twinBASIC_IDE", "Window"];
const WIN_W = 1000, WIN_H = 750;

async function registry() {
  const { run, name } = await start("registry");
  try {
    const c = await connect(name, run);
    await c.event("hello", 10000);
    let tree = { "": { Left: "0", Top: "0", Width: String(WIN_W), Height: String(WIN_H), State: "0" } };
    for (const k of [...SETTINGS_KEY].reverse()) tree = { [k]: tree };
    const conf = await c.request("configure", { registry: { tree } });
    check("registry: applied has registry", (conf.result?.applied ?? []).includes("registry"), conf);
    const read = await c.request("registry.read", { key: SETTINGS_KEY.join("\\") });
    check("registry: registry.read gives the window's key back", read.result?.tree?.[""]?.Width === String(WIN_W), read);
    const ready = await c.event("ready", 30000);
    const w = ready.params?.window ?? {};
    const pw = (w.bounds?.w ?? 0) * (w.scale ?? 1), ph = (w.bounds?.h ?? 0) * (w.scale ?? 1);
    check(`registry: ready's window is the tree's ${WIN_W}x${WIN_H} pixels`, Math.abs(pw - WIN_W) <= 2 && Math.abs(ph - WIN_H) <= 2, { pw, ph, w });
    await c.request("quit", { code: 0 });
    const code = await within(run.exited, 15000, "tblaunch's end");
    check("registry: exit 0", code === 0, code);
  } catch (e) {
    check("registry ran", false, e.message);
    run.launcher.kill();
  }
}

async function windowCase() {
  const size = { w: 900, h: 600 };
  {
    const { run, name } = await start("window");
    try {
      const c = await connect(name, run);
      await c.event("hello", 10000);
      const conf = await c.request("configure", { window: { clientSize: size, state: "normal" } });
      check("window: applied has window", (conf.result?.applied ?? []).includes("window"), conf);
      const ready = await c.event("ready", 30000);
      const cs = ready.params?.window?.clientSize;
      check(`window: ready's clientSize is ${size.w}x${size.h}`, cs?.w === size.w && cs?.h === size.h, ready.params?.window);
      await c.request("quit", { code: 0 });
      await within(run.exited, 15000, "tblaunch's end");
    } catch (e) {
      check("window ran", false, e.message);
      run.launcher.kill();
    }
  }
  {
    const { run, name } = await start("window-scale");
    try {
      const c = await connect(name, run);
      await c.event("hello", 10000);
      const conf = await c.request("configure", { window: { clientSize: size, scale: 1 } });
      check("window: with scale, window is not in applied", Array.isArray(conf.result?.applied) && !conf.result.applied.includes("window"), conf);
      await c.request("quit", { code: 0 });
      await within(run.exited, 15000, "tblaunch's end");
    } catch (e) {
      check("window with scale ran", false, e.message);
      run.launcher.kill();
    }
  }
}

async function project() {
  const dir = path.join(OUT, "project");
  const proj = path.join(dir, "bas-only");
  cpSync(path.resolve("projects/bas-only"), proj, { recursive: true });
  const file = path.join(proj, "bas-only.twinproj");
  const log = path.join(dir, "ide.log");
  const { run, name } = await start("project", [file, "--log", log]);
  try {
    const c = await connect(name, run);
    await c.event("hello", 10000);
    await c.request("configure", {});
    const ready = await c.event("ready", 60000);
    check("project: ready names the project", ready.params?.project === file, ready.params);
    const text = readFileSync(log, "utf8");
    const tree = text.indexOf("fs tree:"), said = text.indexOf("automation: ready");
    check("project: ready comes after the compiler's file tree (the log's order)", tree >= 0 && said > tree, { tree, ready: said });
    const idle = await c.request("wait.idle", { for: ["io"], timeout: 10000 });
    check("project: wait.idle for io holds after ready", idle.result?.idle === true, idle);
    await c.request("quit", { code: 0 });
    const code = await within(run.exited, 15000, "tblaunch's end");
    check("project: exit 0", code === 0, code);
  } catch (e) {
    check("project ran", false, e.message);
    run.launcher.kill();
  }
}

// A copy of projects/bas-only under the case's folder, and `ide --automation` on it with a log.
async function startProject(caseName) {
  const dir = path.join(OUT, caseName);
  const proj = path.join(dir, "bas-only");
  cpSync(path.resolve("projects/bas-only"), proj, { recursive: true });
  const file = path.join(proj, "bas-only.twinproj");
  const log = path.join(dir, "ide.log");
  const s = await start(caseName, [file, "--log", log]);
  return { ...s, file, log };
}

// The IDE log's lines about the compiler link and the settle, printed when a case of it failed (the job's folder goes).
function logLines(log, from) {
  if (bad === from) return;
  let text = "";
  try { text = readFileSync(log, "utf8"); } catch { return; }
  const keep = text.split(/\r?\n/).filter((l) => /automation:|add-ins:|page hook:|compile settled|fs tree|relay: .*reply hold|compile not done|call (CreateCompilerInstance|StartCompiler|AutomationView)|compiler twinBASIC|error|exception|failed/i.test(l));
  console.log(`  log ${path.basename(path.dirname(log))}: ${keep.length} line(s)`);
  for (const l of keep.slice(0, 80)) console.log(`  | ${l.trim().slice(0, 300)}`);
  const all = text.split(/\r?\n/).filter((l) => l.trim());
  console.log(`  log's last ${Math.min(40, all.length)} line(s):`);
  for (const l of all.slice(-40)) console.log(`  : ${l.trim().slice(0, 300)}`);
}

async function compile(caseName = "compile") {
  const from = bad;
  const { run, name, log } = await startProject(caseName);
  try {
    const c = await connect(name, run);
    const hello = await c.event("hello", 10000);
    const caps = hello.params?.capabilities ?? [];
    const want = ["compiler.get", "compile.started", "compile.ended", "compiler.tap", "compiler.tapDetail", "compiler.request", "compiler.response", "test.holdResponse", "test.releaseResponses", "test.responseHeld"];
    check("compile: hello lists the compiler link's names", want.every((n) => caps.includes(n)), want.filter((n) => !caps.includes(n)));
    await c.request("configure", {});
    const sub = await c.request("subscribe", { events: ["compile.started", "compile.ended", "compiler.request", "compiler.response"] });
    check("compile: subscribe is answered", sub.result !== undefined && !sub.error, sub);
    const ended = await c.event("compile.ended", 60000);
    const started = c.lines.find((m) => m.event === "compile.started");
    const e = ended.params ?? {};
    check("compile: compile.started {seq 1} came before compile.ended", !!started && started.params?.seq === 1 && c.lines.indexOf(started) < c.lines.indexOf(ended), started);
    check("compile: compile.ended seq 1, counts, rows, files", e.seq === 1 && typeof e.counts === "object" && Array.isArray(e.rows) && Array.isArray(e.files) && e.files.length > 0, { seq: e.seq, counts: e.counts, rows: e.rows?.length, files: e.files });
    const idle = await c.request("wait.idle", { for: ["compiler"], timeout: 10000 });
    check("compile: wait.idle for compiler holds", idle.result?.idle === true, idle);
    // tblaunch's own settle of the same round, logged by then
    // tblaunch's own rounds count from 0, the protocol's seq from 1
    const m = /compile settled [^\r\n]*\(round 0\):[^\r\n]*; (\d+) diagnostic\(s\) in (\d+) file\(s\)/.exec(readFileSync(log, "utf8"));
    check("compile: compile.ended's rows are as many as tblaunch's own settle counted", !!m && Number(m[1]) === e.rows?.length, { log: m?.[0], rows: e.rows?.length });
    const cg = await c.request("compiler.get");
    const g = cg.result ?? {};
    check("compile: compiler.get idle, a pid, win32, lastCompile seq 1, a version", g.state === "idle" && Number.isInteger(g.pid) && g.arch === "win32" && g.lastCompile?.seq === 1 && Number.isInteger(g.version), g);
    const reqs = c.lines.filter((l) => l.event === "compiler.request").map((l) => l.params);
    const resps = c.lines.filter((l) => l.event === "compiler.response").map((l) => l.params);
    const paired = reqs.filter((q) => resps.some((r) => r.channel === q.channel && JSON.stringify(r.id) === JSON.stringify(q.id)));
    check("compile: the tap gave requests, and their responses", reqs.length > 0 && paired.length > 0, { requests: reqs.length, responses: resps.length, paired: paired.length });
    // the page's requests after ready, by channel and method, answered or not: what a hold can be set on after ready
    const readyAt = c.lines.findIndex((l) => l.event === "ready");
    const after = {};
    for (const l of c.lines.slice(readyAt + 1)) {
      if (l.event !== "compiler.request") continue;
      const k = `${l.params.channel} ${l.params.method}`;
      const answered = resps.some((r) => r.channel === l.params.channel && JSON.stringify(r.id) === JSON.stringify(l.params.id));
      after[k] = after[k] ?? { n: 0, answered: 0 };
      after[k].n++;
      if (answered) after[k].answered++;
    }
    console.log(`  requests after ready: ${JSON.stringify(after)}`);
    await c.request("quit", { code: 0 });
    const code = await within(run.exited, 15000, "tblaunch's end");
    check("compile: exit 0", code === 0, code);
  } catch (e) {
    check("compile ran", false, e.message);
    run.launcher.kill();
  }
  logLines(log, from);
}

async function hold() {
  const from = bad;
  const { run, name, log } = await startProject("hold");
  try {
    const c = await connect(name, run);
    await c.event("hello", 10000);
    await c.request("configure", {});
    const sub = await c.request("subscribe", { events: ["test.responseHeld", "compiler.request"] });
    check("hold: subscribe is answered", sub.result !== undefined && !sub.error, sub);
    // asked before ready: the library applies it as ready goes, before the page reads the project's files
    const h = await c.request("test.holdResponse", { channel: "fs", method: "ReadFileContent" }, 60000);
    check("hold: test.holdResponse is answered {}", h.result !== undefined && !h.error, h);
    const held = await c.event("test.responseHeld", 60000);
    const asked = c.lines.find((l) => l.event === "compiler.request" && l.params?.channel === "fs" && JSON.stringify(l.params?.id) === JSON.stringify(held.params?.id));
    check("hold: test.responseHeld names fs ReadFileContent, a request the tap saw", held.params?.channel === "fs" && held.params?.method === "ReadFileContent" && asked?.params?.method === "ReadFileContent", { held: held.params, asked: asked?.params });
    const rel = await c.request("test.releaseResponses");
    check("hold: test.releaseResponses released 1", rel.result?.released === 1, rel);
    const idle = await c.request("wait.idle", { for: ["compiler"], timeout: 30000 }, 40000);
    check("hold: the compile settles after the release (wait.idle for compiler)", idle.result?.idle === true, idle);
    // From tbIDEAutomation 0.29.0 the library serves the holds itself (IaTests), so the relay's own lines say it
    const text = readFileSync(log, "utf8");
    const heldN = (text.match(/relay: fs connection \d+: a message held \(handle/g) || []).length;
    const goneN = (text.match(/relay: fs connection \d+: a held message let go \(handle/g) || []).length;
    check("hold: the relay's log says it held 1 message and let go of it", heldN === 1 && goneN === 1, { held: heldN, letGo: goneN });
    await c.request("quit", { code: 0 });
    const code = await within(run.exited, 15000, "tblaunch's end");
    check("hold: exit 0", code === 0, code);
  } catch (e) {
    check("hold ran", false, e.message);
    run.launcher.kill();
    await run.exited;
  }
  logLines(log, from);
}

// The rows of projects/problems-facts in the panel's order, as the facts measured them: [file, line, column, severity, code].
const PROBLEM_ROWS = [
  ["alpha.twin", 4, 15, 2, "TB0001"], ["alpha.twin", 8, 13, 1, "TB5098"],
  ["Other.twin", 4, 15, 2, "TB0001"], ["Other.twin", 8, 13, 1, "TB5098"],
  ["Startup.twin", 6, 13, 1, "TB0012"], ["Startup.twin", 7, 15, 4, "TB0003"], ["Startup.twin", 7, 15, 3, "TB0016"],
  ["Startup.twin", 8, 9, 1, "TB5079"], ["Startup.twin", 9, 9, 1, "TB5079"],
  ["Zulu.twin", 4, 15, 2, "TB0001"], ["Zulu.twin", 8, 13, 1, "TB5098"], ["Zulu.twin", 9, 9, 1, "TB5079"],
];
// the compiler model's names a step withheld until it was built (contract 63: none from step 3)
const ACTIONS = ["problems.setFilters", "compiler.restart", "compiler.setTarget"];
// the rows the panel shows under the filters: severity 4 hints, 3 infos
const shownRows = (f) => PROBLEM_ROWS.filter((r) => (r[3] !== 4 || f?.hints) && (r[3] !== 3 || f?.infos));

async function problems() {
  const from = bad;
  const dir = path.join(OUT, "problems");
  const tree = path.join(dir, "ProblemsFacts");
  cpSync(path.resolve("projects/problems-facts/src"), tree, { recursive: true });
  const file = path.join(dir, "problems-facts.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) {
    check("problems: tblaunch import", false, { code: imp.status, out: (imp.stdout || "") + (imp.stderr || "") });
    return;
  }
  const log = path.join(dir, "ide.log");
  const { run, name } = await start("problems", [file, "--log", log]);
  try {
    const c = await connect(name, run);
    const hello = await c.event("hello", 10000);
    const caps = hello.params?.capabilities ?? [];
    check("problems: hello lists problems.get and compiler.get", caps.includes("problems.get") && caps.includes("compiler.get"), caps.filter((n) => /^(problems|compiler)\./.test(n)));
    check("problems: hello lists the actions", ACTIONS.every((n) => caps.includes(n)), ACTIONS.filter((n) => !caps.includes(n)));
    await c.request("configure", {});
    await c.request("subscribe", { events: ["compile.ended"] });
    const ended = await c.event("compile.ended", 60000);
    const idle = await c.request("wait.idle", { for: ["compiler"], timeout: 10000 });
    check("problems: wait.idle for compiler holds", idle.result?.idle === true, idle);
    const pg = await c.request("problems.get");
    const p = pg.result ?? {};
    const rows = p.rows ?? [];
    const got = rows.map((r) => [r.file.slice(r.file.lastIndexOf("/") + 1), r.line, r.column, r.severity, r.code]);
    // the page shows every row until its first resync, and then what the project's saved state says: the rows follow
    // whatever filters problems.get reports
    check("problems: the filters are booleans", typeof p.filters?.hints === "boolean" && typeof p.filters?.infos === "boolean", p.filters);
    check("problems: the rows the filters show, in the panel's order", JSON.stringify(got) === JSON.stringify(shownRows(p.filters)), { filters: p.filters, rows: got });
    check("problems: each row's file is the project's path", rows.every((r) => /^\/ProblemsFacts\/Sources\/[^/]+\.twin$/.test(r.file)), rows.map((r) => r.file));
    check("problems: counts 7, 3, 1, 1, the filters aside", JSON.stringify(p.counts) === JSON.stringify({ errors: 7, warnings: 3, infos: 1, hints: 1 }), p.counts);
    check("problems: seq is compile.ended's, and a version", p.seq === ended.params?.seq && Number.isInteger(p.version), { seq: p.seq, ended: ended.params?.seq, version: p.version });
    const key = (r) => JSON.stringify([r.file, r.line, r.column, r.severity, r.code, r.message]);
    const a = rows.map(key).sort();
    const b = (ended.params?.rows ?? []).filter((r) => (r.severity !== 4 || p.filters?.hints) && (r.severity !== 3 || p.filters?.infos)).map(key).sort();
    check("problems: the same rows as compile.ended's, under the filters", JSON.stringify(a) === JSON.stringify(b), { problems: a.length, ended: b.length });
    const cg = await c.request("compiler.get");
    const g = cg.result ?? {};
    check("problems: compiler.get idle, a pid, win32, lastCompile, a version", g.state === "idle" && Number.isInteger(g.pid) && g.arch === "win32" && g.lastCompile?.seq === ended.params?.seq && Number.isInteger(g.version), g);
    // the filters both ways, by the panel's own commands: the rows follow, the counts do not, the version grows
    let version = p.version;
    for (const want of [{ hints: true, infos: true }, { hints: false, infos: false }, { hints: true, infos: false }]) {
      const sf = await c.request("problems.setFilters", want);
      const q = (await c.request("problems.get")).result ?? {};
      const qrows = (q.rows ?? []).map((r) => [r.file.slice(r.file.lastIndexOf("/") + 1), r.line, r.column, r.severity, r.code]);
      check(`problems: setFilters ${JSON.stringify(want)} answered, the rows follow, the counts stay`, sf.result !== undefined && !sf.error &&
        q.filters?.hints === want.hints && q.filters?.infos === want.infos && JSON.stringify(qrows) === JSON.stringify(shownRows(want)) &&
        JSON.stringify(q.counts) === JSON.stringify(p.counts), { answer: sf, filters: q.filters, rows: qrows.length });
      if (want.hints !== p.filters?.hints || want.infos !== p.filters?.infos) {
        check(`problems: the version grew`, q.version > version, { before: version, after: q.version });
      }
      version = q.version;
      p.filters = q.filters;
    }
    await c.request("quit", { code: 0 });
    const code = await within(run.exited, 15000, "tblaunch's end");
    check("problems: exit 0", code === 0, code);
  } catch (e) {
    check("problems ran", false, e.message);
    run.launcher.kill();
    await run.exited;
  }
  logLines(log, from);
}

// projects/problems-facts packed by `tblaunch import` under the case's folder, and `ide --automation` on it with a log.
async function startFacts(caseName, extra = [], env = {}) {
  const dir = path.join(OUT, caseName);
  const tree = path.join(dir, "ProblemsFacts");
  cpSync(path.resolve("projects/problems-facts/src"), tree, { recursive: true });
  const file = path.join(dir, "problems-facts.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) throw new Error(`tblaunch import exited ${imp.status}: ${(imp.stdout || "") + (imp.stderr || "")}`);
  const log = path.join(dir, "ide.log");
  return { ...(await start(caseName, [file, "--log", log, ...extra], env)), log };
}

// compiler.get until test(it) holds, each wait a wait.change on its version (no polling), or the deadline
async function compilerGetUntil(c, test, ms) {
  const end = Date.now() + ms;
  let g = (await c.request("compiler.get")).result ?? {};
  while (!test(g) && Date.now() < end) {
    const w = await c.request("wait.change", { view: "compiler.get", from: g.version, timeout: Math.max(1, end - Date.now()) }, ms + 5000);
    if (!w.result?.changed) break;
    g = (await c.request("compiler.get")).result ?? {};
  }
  return g;
}

async function compiler() {
  const from = bad;
  let s;
  try {
    s = await startFacts("compiler");
  } catch (e) {
    check("compiler: set up", false, e.message);
    return;
  }
  const { run, name, log } = s;
  try {
    const c = await connect(name, run);
    const hello = await c.event("hello", 10000);
    const caps = hello.params?.capabilities ?? [];
    check("compiler: hello lists compiler.services and compiler.licence", caps.includes("compiler.services") && caps.includes("compiler.licence"), caps.filter((n) => /^compiler\./.test(n)));
    await c.request("configure", {});
    await c.request("subscribe", { events: ["compile.ended", "compiler.services", "compiler.licence"] });
    await c.event("compile.ended", 60000);
    // the licence comes 0.5 to 5 s after the first settle; from contract 67 no add-in loads without --addins (the
    // addins case checks them)
    const g = await compilerGetUntil(c, (g) => g.services?.state === "operational" && g.licence?.set, 20000);
    const sv = g.services ?? {};
    const lines = String(sv.tooltip ?? "").split("\n");
    check("compiler: services operational, the badge's text and its four lines", sv.state === "operational" && sv.text === "tB Services: OPERATIONAL" &&
      lines.length === 4 && ["COMPILER", "FS", "LSP", "DEBUGGER"].every((n, i) => lines[i].startsWith(`${n}: `)), sv);
    const sevs = c.lines.filter((l) => l.event === "compiler.services").map((l) => l.params);
    check("compiler: compiler.services events, the last operational", sevs.length > 0 && sevs[sevs.length - 1].state === "operational" && sevs[sevs.length - 1].text === sv.text, sevs);
    // on a machine with a licence key: only the edition is printed, never the key
    check("compiler: the licence set, its edition the badge's", g.licence?.set === true && /EDITION$/.test(g.licence?.edition ?? ""), g.licence);
    const lev = c.lines.filter((l) => l.event === "compiler.licence").map((l) => l.params);
    check("compiler: compiler.licence says the same", lev.length > 0 && lev[lev.length - 1].set === true && lev[lev.length - 1].edition === g.licence?.edition, lev);
    const ad = g.addins ?? [];
    check("compiler: the add-ins by name, no file, loaded", Array.isArray(ad) && ad.every((a) => typeof a.name === "string" && a.file === "" && a.loaded === true && a.error === undefined), ad);
    check("compiler: addinsRoot is empty without --addins (contract 67)", g.addinsRoot === "", g.addinsRoot);
    check("compiler: addinsRoots is [] without --addins (contract 69)", Array.isArray(g.addinsRoots) && g.addinsRoots.length === 0, g.addinsRoots);
    await c.request("quit", { code: 0 });
    const code = await within(run.exited, 15000, "tblaunch's end");
    check("compiler: exit 0", code === 0, code);
  } catch (e) {
    check("compiler ran", false, e.message);
    run.launcher.kill();
    await run.exited;
  }
  logLines(log, from);
}

async function restart() {
  const from = bad;
  let s;
  try {
    s = await startFacts("restart");
  } catch (e) {
    check("restart: set up", false, e.message);
    return;
  }
  const { run, name, log } = s;
  try {
    const c = await connect(name, run);
    await c.event("hello", 10000);
    await c.request("configure", {});
    // before the page starts its first compiler: its compiler.restarted is why "start"
    await c.request("subscribe", { events: ["compile.ended", "compiler.restarted", "compiler.crashed", "compiler.safeMode"] });
    await c.event("compile.ended", 60000);
    let pid = (await c.request("compiler.get")).result?.pid;
    const first = c.lines.find((l) => l.event === "compiler.restarted");
    check("restart: the first compiler's compiler.restarted is why start, its pid, win32", first?.params?.why === "start" && first?.params?.pid === pid && first?.params?.arch === "win32", first?.params);
    for (let n = 1; n <= 3; n++) {
      const r = await c.request("compiler.restart", {}, 30000);
      const np = r.result?.pid;
      check(`restart ${n}: {pid} a new compiler's`, Number.isInteger(np) && np !== pid, { answer: r, before: pid });
      const rs = c.lines.find((l) => l.event === "compiler.restarted" && l.params?.pid === np);
      check(`restart ${n}: compiler.restarted {pid, win32, why request} came before the answer`, rs?.params?.why === "request" && rs?.params?.arch === "win32" && c.lines.indexOf(rs) < c.lines.indexOf(r), rs?.params);
      // the link's compile.ended and tblaunch's own settle, which answers the restart, are two: either may come first
      const ended = await c.when((l) => l.event === "compile.ended" && l.params?.pid === np, 10000, "the new compiler's compile.ended").catch(() => null);
      check(`restart ${n}: the new compiler's compile.ended came`, !!ended, ended?.params?.seq);
      const g = (await c.request("compiler.get")).result ?? {};
      check(`restart ${n}: compiler.get names it, idle, win32`, g.pid === np && g.state === "idle" && g.arch === "win32", g);
      pid = np;
    }
    const p = (await c.request("problems.get")).result ?? {};
    check("restart: the counts are the project's after the restarts", JSON.stringify(p.counts) === JSON.stringify({ errors: 7, warnings: 3, infos: 1, hints: 1 }), p.counts);
    const odd = c.lines.filter((l) => l.event === "compiler.crashed" || l.event === "compiler.safeMode");
    check("restart: no compiler.crashed and no compiler.safeMode", odd.length === 0, odd);
    await c.request("quit", { code: 0 });
    const code = await within(run.exited, 15000, "tblaunch's end");
    check("restart: exit 0", code === 0, code);
  } catch (e) {
    check("restart ran", false, e.message);
    run.launcher.kill();
    await run.exited;
  }
  logLines(log, from);
}

async function target() {
  const from = bad;
  let s;
  try {
    s = await startFacts("target");
  } catch (e) {
    check("target: set up", false, e.message);
    return;
  }
  const { run, name, log } = s;
  try {
    const c = await connect(name, run);
    await c.event("hello", 10000);
    await c.request("configure", {});
    await c.request("subscribe", { events: ["compile.ended", "compiler.restarted", "compiler.crashed", "compiler.safeMode"] });
    await c.event("compile.ended", 60000);
    let pid = (await c.request("compiler.get")).result?.pid;
    const same = await c.request("compiler.setTarget", { target: "win32" });
    check("target: win32 already: {pid} the same compiler, at once", same.result?.pid === pid, same);
    for (const [want, state] of [["win64", "idle"], ["nocompile", "safeMode"], ["win32", "idle"]]) {
      const r = await c.request("compiler.setTarget", { target: want }, 30000);
      const np = r.result?.pid;
      const g = (await c.request("compiler.get")).result ?? {};
      check(`target ${want}: {pid} a new compiler's, compiler.get ${state}, ${want === "win64" ? "win64" : "win32"}`,
        Number.isInteger(np) && np !== pid && g.pid === np && g.state === state && g.arch === (want === "win64" ? "win64" : "win32"), { answer: r, compiler: g });
      const rs = c.lines.find((l) => l.event === "compiler.restarted" && l.params?.pid === np);
      check(`target ${want}: compiler.restarted {pid, why target}`, rs?.params?.why === "target" && rs?.params?.arch === g.arch, rs?.params);
      if (want === "nocompile") {
        const p = (await c.request("problems.get")).result ?? {};
        check("target nocompile: the rows are kept in Safe Mode", JSON.stringify(p.counts) === JSON.stringify({ errors: 7, warnings: 3, infos: 1, hints: 1 }), p.counts);
      }
      pid = np;
    }
    const odd = c.lines.filter((l) => l.event === "compiler.crashed" || l.event === "compiler.safeMode");
    check("target: no compiler.crashed and no compiler.safeMode (nocompile asked on purpose)", odd.length === 0, odd);
    await c.request("quit", { code: 0 });
    const code = await within(run.exited, 15000, "tblaunch's end");
    check("target: exit 0", code === 0, code);
  } catch (e) {
    check("target ran", false, e.message);
    run.launcher.kill();
    await run.exited;
  }
  logLines(log, from);
}

// The page's count (main.js, autoRestartHistory, BETA 1064): each crash counts for 60 s, and Safe Mode comes when four
// entries fall within 60 s, its own start's one among them while that is recent. So quick kills give restarts 1, 2, 3
// and Safe Mode at the third (plan/PLAN-pin-0.25.md, "Measured"); a kill more than 60 s after the last gives 1 again
// (contract 66, SPEC.md 3.6), and Safe Mode then comes at the fourth kill after the gap. Each plan lists the restarts of
// each kill, a gap before one marked; more kills than the plan's are a failure, not a wait.
const GAP_MS = 65000;
const CRASH_PLANS = {
  crash: [{ restarts: 1 }, { restarts: 2 }, { restarts: 3 }],
  "crash-load": [{ restarts: 1 }, { restarts: 2 }, { restarts: 3 }],
  "crash-gap": [{ restarts: 1 }, { restarts: 1, gap: true }, { restarts: 2 }, { restarts: 3 }, { restarts: 4 }],
};

async function crashCase(caseName) {
  const plan = CRASH_PLANS[caseName];
  const SAFE_AT = plan.length;
  const from = bad;
  let s;
  try {
    s = await startFacts(caseName);
  } catch (e) {
    check(`${caseName}: set up`, false, e.message);
    return;
  }
  const { run, name, log } = s;
  try {
    const c = await connect(name, run);
    const hello = await c.event("hello", 10000);
    const caps = hello.params?.capabilities ?? [];
    const want = ["compiler.crashed", "compiler.restarted", "compiler.safeMode", "test.killCompiler"];
    check(`${caseName}: hello lists the crash events and test.killCompiler`, want.every((n) => caps.includes(n)), want.filter((n) => !caps.includes(n)));
    await c.request("configure", {});
    await c.request("subscribe", { events: ["compile.ended", "compiler.restarted", "compiler.crashed", "compiler.safeMode"] });
    await c.event("compile.ended", 60000);
    let pid = (await c.request("compiler.get")).result?.pid;
    let safeAt = 0;
    for (let n = 1; n <= SAFE_AT + 1 && !safeAt; n++) {
      const want = plan[n - 1]?.restarts ?? n;
      // the time passing is what this kill measures, so a timer and not an event
      if (plan[n - 1]?.gap) await new Promise((r) => setTimeout(r, GAP_MS));
      const k = await c.request("test.killCompiler", {}, 10000);
      check(`${caseName} kill ${n}: {pid} the main compiler's`, k.result?.pid === pid, { answer: k, main: pid });
      const cr = await c.when((l) => l.event === "compiler.crashed" && l.params?.pid === pid, 20000, `compiler.crashed for ${pid}`);
      check(`${caseName} kill ${n}${plan[n - 1]?.gap ? `, ${GAP_MS / 1000} s after the last` : ""}: compiler.crashed {pid, file null, restarts ${want}}`, cr.params?.file === null && cr.params?.restarts === want, cr.params);
      const rs = await c.when((l) => l.event === "compiler.restarted" && c.lines.indexOf(l) > c.lines.indexOf(cr), 20000, "the next compiler.restarted");
      check(`${caseName} kill ${n}: then compiler.restarted {why crash}, a new pid`, rs.params?.why === "crash" && Number.isInteger(rs.params?.pid) && rs.params.pid !== pid, rs.params);
      const np = rs.params?.pid;
      // Safe Mode's start or the new compiler's compile, whichever this crash brings
      const next = await c.when((l) => (l.event === "compiler.safeMode" && c.lines.indexOf(l) > c.lines.indexOf(rs)) ||
        (l.event === "compile.ended" && l.params?.pid === np), 30000, "Safe Mode or the new compiler's compile.ended");
      if (next.event === "compiler.safeMode") safeAt = n;
      pid = np;
    }
    check(`${caseName}: compiler.safeMode at kill ${SAFE_AT}, the page's count`, safeAt === SAFE_AT, { safeAt });
    const safes = c.lines.filter((l) => l.event === "compiler.safeMode");
    check(`${caseName}: one compiler.safeMode, {}`, safes.length === 1 && JSON.stringify(safes[0].params ?? {}) === "{}", safes);
    if (safeAt) {
      const g = await compilerGetUntil(c, (g) => g.state === "safeMode" && g.pid === pid, 10000);
      check(`${caseName}: compiler.get says safeMode, the Safe Mode compiler's pid`, g.state === "safeMode" && g.pid === pid, g);
    }
    await c.request("quit", { code: 0 });
    const code = await within(run.exited, 15000, "tblaunch's end");
    check(`${caseName}: exit 0`, code === 0, code);
  } catch (e) {
    check(`${caseName} ran`, false, e.message);
    run.launcher.kill();
    await run.exited;
  }
  logLines(log, from);
}

// The add-ins each compiler reported, from the IDE log's AutomationView lines (the page hook asks the compiler once its
// services read operational): [{pid, names}], in the log's order. The log was written by the IDE that has ended.
function reportedAddins(log) {
  let text = "";
  try { text = readFileSync(log, "utf8"); } catch { return []; }
  const out = [];
  for (const l of text.split(/\r?\n/)) {
    const m = /call AutomationView\("\{"addins":\{"pid":(\d+),"names":(\[[^\]]*\])/.exec(l.replace(/""/g, '"'));
    if (m) out.push({ pid: Number(m[1]), names: JSON.parse(m[2]) });
  }
  return out;
}

// every reparse point under dir, entered never: the walk stops at each
function reparsePoints(dir) {
  const found = [];
  const walk = (d) => {
    let es = [];
    try { es = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      const p = path.join(d, e.name);
      if (lstatSync(p).isSymbolicLink()) found.push(p);
      else if (e.isDirectory()) walk(p);
    }
  };
  walk(dir);
  return found;
}

// (contract 67, plan/PLAN-addins.md step 2) projects/problems-facts with a private APPDATA whose twinBASIC\addins\win32
// holds an add-in (the install's Diff Compare, copied), and a private TEMP:
//   none  no --addins: compiler.get lists no add-in, addinsRoot "", addinsRoots [] (contract 69); every compiler's
//         report in the log is empty
//   two   --addins A --addins B, A holding the install's Hex Editor and B its ICO Editor (copies, win32\ and win64\):
//         compiler.get lists exactly those two, addinsRoot A\win32, addinsRoots [A, B]; after compiler.restart and after
//         compiler.setTarget win64 the same two (addinsRoot A\win64, addinsRoots [A, B]), each new compiler's report
//         in the log the same two; after quit, no tblaunch-addins-* folder and no reparse point left in the private
//         TEMP, and the install's addins as before
async function addins() {
  const from = bad;
  const install = (await docsImport("scripts/lib/tb-install.mjs")).listIdes().find((i) => String(i.build) === process.env.TB_BETA);
  if (!install) {
    check("addins: the install of TB_BETA", false, process.env.TB_BETA);
    return;
  }
  const shipped = path.join(path.dirname(install.exe), "addins");
  const shippedCount = () => ["win32", "win64"].reduce((n, a) => n + readdirSync(path.join(shipped, a)).length, 0);
  const before = shippedCount();
  const put = (dir, name) => {
    for (const arch of ["win32", "win64"]) {
      mkdirSync(path.join(dir, arch), { recursive: true });
      copyFileSync(path.join(shipped, arch, name), path.join(dir, arch, name));
    }
  };
  for (const kind of ["none", "two"]) {
    const caseName = `addins-${kind}`;
    const dir = path.join(OUT, caseName);
    const appdata = path.join(dir, "appdata");
    const temp = path.join(dir, "temp");
    mkdirSync(path.join(appdata, "twinBASIC", "addins", "win32"), { recursive: true });
    mkdirSync(temp, { recursive: true });
    copyFileSync(path.join(shipped, "win32", "tbDiffCompareAddin.dll"), path.join(appdata, "twinBASIC", "addins", "win32", "tbDiffCompareAddin.dll"));
    const A = path.join(dir, "A");
    const B = path.join(dir, "B");
    const extra = [];
    if (kind === "two") {
      put(A, "tbHexEditorAddin.dll");
      put(B, "tbIcoDesignerAddIn.dll");
      extra.push("--addins", A, "--addins", B);
    }
    extra.push("--wire", path.join(dir, "wire.txt"));
    const want = kind === "two" ? ["Hex Editor", "ICO Editor"] : [];
    const same = (names) => JSON.stringify([...(names ?? [])].sort()) === JSON.stringify(want);
    let s;
    try {
      s = await startFacts(caseName, extra, { APPDATA: appdata, TEMP: temp, TMP: temp });
    } catch (e) {
      check(`${caseName}: set up`, false, e.message);
      continue;
    }
    const { run, name, log } = s;
    const pids = [];
    try {
      const c = await connect(name, run);
      await c.event("hello", 10000);
      await c.request("configure", {});
      await c.request("subscribe", { events: ["compile.ended"] });
      await c.event("compile.ended", 60000);
      const names = (g) => (g.addins ?? []).map((a) => a.name);
      let g = await compilerGetUntil(c, (g) => g.services?.state === "operational" && (kind === "none" || same(names(g))), 20000);
      pids.push(g.pid);
      check(`${caseName}: compiler.get lists ${JSON.stringify(want)}`, same(names(g)), g.addins);
      check(`${caseName}: addinsRoot ${kind === "two" ? "A\\win32" : "empty"}`, g.addinsRoot === (kind === "two" ? path.join(A, "win32") : ""), g.addinsRoot);
      const wantRoots = JSON.stringify(kind === "two" ? [A, B] : []);
      const rootsOk = (g) => JSON.stringify(g.addinsRoots) === wantRoots;
      check(`${caseName}: addinsRoots ${kind === "two" ? "[A, B]" : "[]"} (contract 69)`, rootsOk(g), g.addinsRoots);
      // the page's report is what the check below reads, and compiler.get lists none before it too
      for (let i = 0; i < 100 && !reportedAddins(log).some((r) => r.pid === g.pid); i++) await sleep(100);
      if (kind === "two") {
        const r = await c.request("compiler.restart", {}, 30000);
        const np = r.result?.pid;
        g = await compilerGetUntil(c, (g) => g.pid === np && g.state === "idle" && same(names(g)), 30000);
        pids.push(np);
        check(`${caseName}: after compiler.restart, the new compiler lists the same two`, g.pid === np && same(names(g)), { pid: g.pid, np, addins: g.addins });
        check(`${caseName}: after compiler.restart, addinsRoots [A, B]`, rootsOk(g), g.addinsRoots);
        const t = await c.request("compiler.setTarget", { target: "win64" }, 30000);
        const tp = t.result?.pid;
        g = await compilerGetUntil(c, (g) => g.pid === tp && g.arch === "win64" && g.state === "idle" && same(names(g)), 30000);
        pids.push(tp);
        check(`${caseName}: win64: the same two, addinsRoot A\\win64`, g.pid === tp && same(names(g)) && g.addinsRoot === path.join(A, "win64"), { pid: g.pid, tp, addins: g.addins, root: g.addinsRoot });
        check(`${caseName}: win64: addinsRoots [A, B]`, rootsOk(g), g.addinsRoots);
      }
      await c.request("quit", { code: 0 });
      const code = await within(run.exited, 15000, "tblaunch's end");
      check(`${caseName}: exit 0`, code === 0, code);
    } catch (e) {
      check(`${caseName} ran`, false, e.message);
      run.launcher.kill();
      await run.exited;
    }
    // the root requests 40 and 31 the page sent, from the run's --wire capture (keys masked; no other line is read):
    // for each compiler's connection, its LoadAddins folders in order
    const d = spawnSync(exe, ["decode", path.join(dir, "wire.txt"), "--channel", "root", "--full"], { encoding: "utf8", windowsHide: true, maxBuffer: 1 << 28 });
    const byConn = new Map();
    for (const l of (d.stdout || "").split(/\r?\n/)) {
      const m = /^\S+\s+#(\d+)\s+C->S\s+root\s+REQUEST (StartCompiler|LoadAddins)\(\d+\)[^"]*(?:body="(.*)")?\s*$/.exec(l.trim());
      if (!m) continue;
      if (!byConn.has(m[1])) byConn.set(m[1], { start: 0, loads: [] });
      const e = byConn.get(m[1]);
      if (m[2] === "StartCompiler") e.start++;
      else e.loads.push((m[3] ?? "").replace(/\\\\/g, "\\"));
    }
    const conns = [...byConn.values()].filter((e) => e.start > 0);
    const rootsWanted = kind === "two" ? ["1", "2"] : [];
    const loadsRight = (e) => e.loads.length === rootsWanted.length && e.loads.every((f, i) => /\\tblaunch-addins-\d+-\d+\\roots\\(\d+)\\$/.exec(f)?.[1] === rootsWanted[i]);
    check(`${caseName}: the wire: each compiler (${kind === "two" ? 3 : 1}) sent ${kind === "two" ? "a 31 for root 1 and then root 2" : "no 31"}, and no other`,
      conns.length === (kind === "two" ? 3 : 1) && conns.every(loadsRight), conns);
    const reports = reportedAddins(log);
    const each = pids.filter(Boolean).map((pid) => ({ pid, reports: reports.filter((r) => r.pid === pid) }));
    // the last report is the one kept: AutomationHookSource's own can go before the 31s are answered (empty), and the
    // add-ins hook's after them
    check(`${caseName}: each compiler's last add-ins report in the log is ${JSON.stringify(want)}`,
      each.length > 0 && each.every((e) => e.reports.length > 0 && same(e.reports[e.reports.length - 1].names)), each);
    const leftDirs = readdirSync(temp).filter((n) => /^tblaunch-addins-/i.test(n));
    const links = reparsePoints(temp);
    check(`${caseName}: nothing of the add-ins left in TEMP: no tblaunch-addins-* folder, no reparse point`, leftDirs.length === 0 && links.length === 0, { leftDirs, links });
  }
  check("addins: the install's addins folders hold what they held", shippedCount() === before, { before, after: shippedCount() });
  logLines(path.join(OUT, "addins-two", "ide.log"), from);
}

// (contract 68, plan/PLAN-tree-profile.md) a project folder, a tree: a copy of projects/problems-facts/src, with a
// private LOCALAPPDATA so that what is written there is seen:
//   ready's and ide.get's project are the folder, not the packed file; the first compile's counts are the project's
//   a second run on the tree with another profile, while the first holds it: exit 2, exiting {why commandLine}
//   after quit, the work folder is <profile>\tblaunch\trees\<key> with the packed project and state.json, and the
//   private LOCALAPPDATA has no tblaunch\trees
//   a run ended by its pid, then another with another profile: not refused (the dead run's mutex is taken as free)
async function tree() {
  const from = bad;
  const dir = path.join(OUT, "tree");
  const src = path.join(dir, "ProblemsFacts");
  cpSync(path.resolve("projects/problems-facts/src"), src, { recursive: true });
  const local = path.join(dir, "localappdata");
  mkdirSync(local, { recursive: true });
  const env = { LOCALAPPDATA: local };
  const log = path.join(dir, "ide.log");
  // a run on the tree up to ready: {run, c, ready, pid}
  const open = async (caseName, extra = []) => {
    const s = await start(caseName, [src, ...extra], env);
    const c = await connect(s.name, s.run);
    const hello = await c.event("hello", 10000);
    await c.request("configure", {});
    await c.request("subscribe", { events: ["compile.ended"] });
    const ready = await c.event("ready", 60000);
    return { ...s, c, ready, pid: hello.params?.pid };
  };
  let first = null;
  try {
    first = await open("tree", ["--log", log]);
    check("tree: ready names the folder given", first.ready.params?.project === src, first.ready.params?.project);
    const ig = await first.c.request("ide.get", {});
    check("tree: ide.get names the folder given", ig.result?.project === src, ig.result?.project);
    await first.c.event("compile.ended", 60000);
    const p = (await first.c.request("problems.get")).result ?? {};
    check("tree: the first compile's counts are the project's", JSON.stringify(p.counts) === JSON.stringify({ errors: 7, warnings: 3, infos: 1, hints: 1 }), p.counts);
    // a second run on the same tree, with a profile of its own, while the first holds it
    const second = await start("tree-second", [src], env);
    try {
      const c2 = await connect(second.name, second.run, 10000);
      await c2.event("hello", 10000);
      const ex = await c2.event("exiting", 15000);
      check("tree: a second run on the tree: exiting {code 2, why commandLine}, the folder open elsewhere",
        ex.params?.code === 2 && ex.params?.why === "commandLine" && /another tblaunch ide has the project folder/.test(ex.params?.message ?? ""), ex.params);
      const code2 = await within(second.run.exited, 15000, "the second run's end");
      check("tree: the second run: exit 2", code2 === 2, code2);
    } catch (e) {
      check("tree: the second run ran", false, e.message);
      second.run.launcher.kill();
    }
    await first.c.request("quit", { code: 0 });
    const code = await within(first.run.exited, 15000, "tblaunch's end");
    check("tree: exit 0", code === 0, code);
  } catch (e) {
    check("tree ran", false, e.message);
    first?.run.launcher.kill();
  }
  // where the work folder is
  const trees = path.join(OUT, "tree", "profile", "tblaunch", "trees");
  let keys = [];
  try { keys = readdirSync(trees); } catch {}
  const work = keys.length === 1 ? path.join(trees, keys[0]) : null;
  let held = [];
  try { held = work ? readdirSync(work) : []; } catch {}
  check("tree: the work folder is <profile>\\tblaunch\\trees\\<key>, with the packed project and state.json",
    keys.length === 1 && held.includes("ProblemsFacts.twinproj") && held.includes("state.json"), { keys, held });
  let localTrees = false;
  try { localTrees = readdirSync(path.join(local, "tblaunch")).includes("trees"); } catch {}
  check("tree: nothing in LOCALAPPDATA\\tblaunch\\trees", !localTrees, local);
  // a run ended by its pid: the next run on the tree takes the mutex it left
  try {
    const killed = await open("tree-killed");
    const k = spawnSync("taskkill", ["/PID", String(killed.pid), "/F"], { encoding: "utf8", windowsHide: true });
    check("tree: the run to end was ended by its pid", k.status === 0, (k.stdout || "") + (k.stderr || ""));
    await within(killed.run.exited, 15000, "the ended run's end");
    const after = await open("tree-after");
    check("tree: after a run ended by its pid, the next is not refused, ready names the folder", after.ready.params?.project === src, after.ready.params);
    await after.c.request("quit", { code: 0 });
    const code = await within(after.run.exited, 15000, "tblaunch's end");
    check("tree: the run after: exit 0", code === 0, code);
  } catch (e) {
    check("tree: the run after an ended one ran", false, e.message);
  }
  logLines(log, from);
}

// The console model (plan/PLAN-console-model.md, step 1): projects/console-facts, packed by `tblaunch import`, each
// procedure run by console.execute; the lines, appends and clears as the page shows them (its "Measured").
const CONSOLE_SERVED = ["console.lines", "console.clear", "console.execute", "console.setTimestamps", "console.wait", "console.line", "console.appended", "console.cleared"];
const TAKEN = /^\(time taken: [\d.]+s\)$/;
async function consoleCase() {
  const from = bad;
  // a folder of its own for each exe: the job's console and console-64 units share LR_AUT_OUT
  const caseName = `console-${path.basename(exe, ".exe")}`;
  const dir = path.join(OUT, caseName);
  const tree = path.join(dir, "ConsoleFacts");
  cpSync(path.resolve("projects/console-facts/src"), tree, { recursive: true });
  const file = path.join(dir, "console-facts.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) {
    check("console: tblaunch import", false, { code: imp.status, out: (imp.stdout || "") + (imp.stderr || "") });
    return;
  }
  const log = path.join(dir, "ide.log");
  const { run, name } = await start(caseName, [file, "--log", log]);
  try {
    const c = await connect(name, run);
    const hello = await c.event("hello", 10000);
    const caps = hello.params?.capabilities ?? [];
    check("console: hello lists the console's names", CONSOLE_SERVED.every((n) => caps.includes(n)), CONSOLE_SERVED.filter((n) => !caps.includes(n)));
    check("console: hello does not list console.input (withheld)", !caps.includes("console.input"), caps.filter((n) => n.startsWith("console.")));
    await c.request("configure", {});
    await c.request("subscribe", { events: ["compile.ended", "console.*"] });
    const ready = await c.event("ready", 60000);
    check("console: ready names the project", typeof ready.params?.project === "string" && ready.params.project.length > 0, ready.params);
    await c.event("compile.ended", 60000);
    const idle = await c.request("wait.idle", { for: ["compiler"], timeout: 10000 });
    check("console: wait.idle for compiler holds", idle.result?.idle === true, idle);
    const lines = async (p = {}) => (await c.request("console.lines", p)).result ?? {};
    const v0 = await lines();
    check("console: console.lines has first, last, cleared and version", ["first", "last", "cleared", "version"].every((k) => Number.isInteger(v0[k])) && Array.isArray(v0.lines), v0);
    // runs a procedure: its answer's lines, as [kind, text], and the console.line events it raised
    const exec = async (text, ms = 15000) => {
      const at = c.lines.length;
      const r = await c.request("console.execute", { text }, ms);
      const got = (r.result?.lines ?? []).map((l) => [l.kind, l.text]);
      const raised = c.lines.slice(at).filter((m) => m.event === "console.line").map((m) => m.params.line.id);
      return { r, got, ids: (r.result?.lines ?? []).map((l) => l.id), raised, events: c.lines.slice(at).filter((m) => m.event && m.event.startsWith("console.")) };
    };
    const tail = (got) => got.length && got[got.length - 1][0] === "ide" && TAKEN.test(got[got.length - 1][1]);
    const body = (got) => got.slice(1, -1);
    {
      const x = await exec("Hello");
      check("console: Hello: the echo, the print, the time taken", x.got[0]?.[0] === "input" && x.got[0]?.[1] === "Hello" && JSON.stringify(body(x.got)) === JSON.stringify([["print", "Hello"]]) && tail(x.got), x.r);
      check("console: Hello: each line raised as console.line", x.ids.every((id) => x.raised.includes(id)), { ids: x.ids, raised: x.raised });
      check("console: Hello: ended, not paused (protocol 1.3)", x.r.result?.paused === false && x.r.result?.reason === null, { paused: x.r.result?.paused, reason: x.r.result?.reason });
      const ls = x.r.result?.lines ?? [];
      check("console: Hello: ids grow by one, each with a time", ls.every((l, i) => i === 0 || l.id === ls[i - 1].id + 1) && ls.every((l) => typeof l.time === "string" && l.time.length > 0), ls);
    }
    {
      const x = await exec("Partial");
      const app = x.events.filter((m) => m.event === "console.appended").map((m) => m.params.text);
      check("console: Partial: a, b and c on one line, then d", JSON.stringify(body(x.got)) === JSON.stringify([["print", "abc"], ["print", "d"]]) && tail(x.got), x.got);
      check("console: Partial: b and c raised as console.appended", JSON.stringify(app) === JSON.stringify(["b", "c"]), app);
    }
    {
      const x = await exec("Padded");
      check("console: Padded: white space kept, the empty line a line", JSON.stringify(body(x.got)) === JSON.stringify([["print", "  two before, three after   "], ["print", ""], ["print", "    a tab"]]), x.got);
    }
    {
      const x = await exec("Markup");
      check("console: Markup: markup and references as printed", JSON.stringify(body(x.got)) === JSON.stringify([["print", "<b>&amp; <r/> &copy;"]]), x.got);
    }
    {
      const x = await exec("?1+1");
      check("console: ?1+1: its result printed", JSON.stringify(body(x.got)) === JSON.stringify([["print", " 2 "]]) && x.got[0]?.[0] === "input", x.got);
    }
    {
      const before = (await lines()).cleared;
      const x = await exec("ClsTwice");
      const cl = x.events.filter((m) => m.event === "console.cleared");
      // a Debug.Cls leaves an empty row, a line of kind other, unless a line was open: then the page updates the entry it
      // erased, and shows no row. After the first clear that row, "after" and "open"; the second erases them, and "last",
      // which went into the open line, the page loses (Measured, fact 4)
      const erased2 = (cl[1]?.params?.lines ?? []).map((l) => [l.kind, l.text]);
      check("console: ClsTwice: two clears by program, the first erasing before", cl.length === 2 && cl.every((m) => m.params.by === "program") &&
        (cl[0].params.lines ?? []).some((l) => l.text === "before"), cl.map((m) => m.params));
      check("console: ClsTwice: the second clear erases the empty row, after and open", JSON.stringify(erased2) === JSON.stringify([["other", ""], ["print", "after"], ["print", "open"]]), erased2);
      check("console: ClsTwice: the answer holds the time taken alone", x.got.length === 1 && tail(x.got), x.got);
      const after = await lines();
      check("console: ClsTwice: cleared counts both", after.cleared === before + 2, { before, after: after.cleared });
      check("console: ClsTwice: last is not shown", !(after.lines ?? []).some((l) => l.text === "last"), after.lines);
    }
    {
      const v = await lines();
      const w = await c.request("console.wait", { since: v.first - 1, pattern: "time taken" }, 10000);
      check("console: console.wait answers a held line", TAKEN.test(w.result?.line?.text ?? "") && w.result?.quiet === false, w);
      const q = await c.request("console.wait", { since: v.last, quietMs: 300, timeout: 5000 }, 10000);
      check("console: console.wait is quiet once no line comes", q.result?.line === null && q.result?.quiet === true, q);
    }
    {
      const v = await lines();
      const at = c.lines.length;
      const r = await c.request("console.clear", {});
      const cl = c.lines.slice(at).find((m) => m.event === "console.cleared");
      const after = await lines();
      check("console: console.clear: cleared by command, nothing held, first is last + 1", !r.error && cl?.params?.by === "command" &&
        (after.lines ?? []).length === 0 && after.first === after.last + 1 && after.last === v.last && after.cleared === v.cleared + 1, { r, cleared: cl?.params, after });
    }
    for (const on of [false, true]) {
      const r = await c.request("console.setTimestamps", { on }, 10000);
      check(`console: setTimestamps ${on} answered`, r.result !== undefined && !r.error, r);
    }
    {
      // 20,000 lines in the library's own timeout. 200,000 took 35.9 s (20261228-231919-82036-aa6e): about 0.1 ms a line
      // in the library's AddLine with a console.* subscriber, and 3.8 s for the answer (plan/PLAN-console-model.md)
      const t = Date.now();
      const r = await c.request("console.execute", { text: "Flood 20000" }, 40000);
      const got = r.result?.lines ?? [];
      const prints = got.filter((l) => l.kind === "print");
      check("console: Flood 20000: every line, flood done last", prints.length === 20001 && prints.at(-1)?.text === "flood done",
        { error: r.error, lines: got.length, prints: prints.length, last: prints.at(-1), ms: Date.now() - t });
    }
    {
      // protocol 1.3: a run answers at its first pause, paused with debugger.stopped's reason, and stays paused; tblaunch
      // cannot yet ask for a stop, so this is the last run
      const x = await exec("Fails");
      const res = x.r.result ?? {};
      check("console: Fails: answered at the error, paused, reason error", res.paused === true && res.reason === "error", { paused: res.paused, reason: res.reason, error: x.r.error });
      check("console: Fails: the echo and the line before the error, no time taken", JSON.stringify(x.got) === JSON.stringify([["input", "Fails"], ["print", "failing next"]]), x.got);
    }
    await c.request("quit", { code: 0 });
    const code = await within(run.exited, 15000, "tblaunch's end");
    check("console: exit 0", code === 0, code);
  } catch (e) {
    check("console ran", false, e.message);
    run.launcher.kill();
    await run.exited;
  }
  logLines(log, from);
}

async function filtersLateCase() {
  const from = bad;
  const dir = path.join(OUT, "filterslate");
  const tree = path.join(dir, "ProblemsFacts");
  cpSync(path.resolve("projects/problems-facts/src"), tree, { recursive: true });
  const file = path.join(dir, "problems-facts.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) {
    check("filterslate: tblaunch import", false, { code: imp.status, out: (imp.stdout || "") + (imp.stderr || "") });
    return;
  }
  const script = path.join(dir, "late.js");
  writeFileSync(script, "if (/main\\.htm$/i.test(location.pathname)) document.addEventListener('DOMContentLoaded', () => { const f = window.loadProjectMetaState; window.loadProjectMetaState = function () { setTimeout(() => f.apply(this, arguments), 3000); }; });");
  const log = path.join(dir, "ide.log");
  const { run, name } = await start("filterslate", [file, "--log", log], { TBLAUNCH_TEST_PAGE_SCRIPT: script });
  try {
    const c = await connect(name, run);
    await c.event("hello", 10000);
    await c.request("configure", {});
    await c.request("subscribe", { events: ["compile.ended"] });
    await c.event("compile.ended", 60000);
    const filters = async () => (await c.request("problems.get")).result?.filters;
    const early = await filters();
    check("filterslate: before the restore the panel shows every row", early?.hints === true && early?.infos === true, early);
    const t = Date.now();
    const sf = await c.request("problems.setFilters", { hints: true, infos: true }, 15000);
    const ms = Date.now() - t;
    const now = await filters();
    check("filterslate: setFilters answered, and the filters are those asked for", sf.result !== undefined && now?.hints === true && now?.infos === true, { answer: sf, ms, now });
    // past the late restore, wherever the answer came
    await sleep(4000);
    const later = await filters();
    check("filterslate: they still are 4 s on, the project's state restored", later?.hints === true && later?.infos === true, later);
    await c.request("quit", { code: 0 });
    const code = await within(run.exited, 15000, "tblaunch's end");
    check("filterslate: exit 0", code === 0, code);
  } catch (e) {
    check("filterslate ran", false, e.message);
    run.launcher.kill();
    await run.exited;
  }
  logLines(log, from);
}

// debugger.evaluate in the test context (contract 76): evaluate, in the list above.
async function evaluateCase() {
  const from = bad;
  const caseName = `evaluate-${path.basename(exe, ".exe")}-${process.pid}`; // its own, for `drover run --repeat`
  const dir = path.join(OUT, caseName);
  const tree = path.join(dir, "EvaluateFacts");
  cpSync(path.resolve("projects/evaluate-facts/src"), tree, { recursive: true });
  const file = path.join(dir, "evaluate-facts.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) {
    check("evaluate: tblaunch import", false, { code: imp.status, out: (imp.stdout || "") + (imp.stderr || "") });
    return;
  }
  const log = path.join(dir, "ide.log");
  const { run, name } = await start(caseName, [file, "--log", log]);
  try {
    const c = await connect(name, run, 30000);
    const caps = (await c.event("hello", 10000)).params?.capabilities ?? [];
    const mine = caps.filter((n) => /^debugger\./.test(n));
    check("evaluate: hello lists debugger.evaluate", mine.includes("debugger.evaluate"), mine);
    await c.request("configure", {});
    await c.event("ready", 60000);
    await c.request("subscribe", { events: ["run.started", "run.ended", "console.line", "compiler.crashed", "compiler.restarted"] });
    const idle = () => c.request("wait.idle", { for: ["compiler"], timeout: 30000 }, 35000);
    const send = (sub, more = {}) => c.request("debugger.evaluate", { expression: `Cases.${sub}`, context: "test", ...more }, 20000);
    // a case the compiler was too busy to take did not run, and is sent again
    const run1 = async (sub, more) => {
      for (let again = 5; ; again--) {
        const r = await send(sub, more);
        if (!/busy/i.test(r.result?.message ?? "") || !again) return r;
        await sleep(300);
      }
    };
    const same = (r, want) => JSON.stringify(r.result) === JSON.stringify(want);
    const passes = async (label) => {
      const r = await run1("Passes");
      check(`evaluate: ${label}`, same(r, { ok: true }), r);
    };
    const failsAt = (label, r, re, line) => check(`evaluate: ${label}`, r.result?.ok === false && re.test(r.result.error?.description ?? "") && r.result.error.lineNumber === line && !("message" in r.result), r);
    // the request's time runs out, and the case goes on: the actions are busy
    const hangs = async (label, sub) => {
      // on a busy machine the time can run out before the case has begun: the library then drops it, and the next
      // one runs. That one passes, and the case is sent again
      for (let again = 5; ; again--) {
        const r = await run1(sub, { timeout: 500 });
        const b = await send("Passes");
        if (r.error?.code === "timeout" && same(b, { ok: true }) && again) continue;
        check(`evaluate: ${label}: timeout`, r.error?.code === "timeout", r);
        check(`evaluate: ${label}: the next is busy, with its id`, b.error?.code === "busy" && b.error.data?.id === r.id, b);
        return;
      }
    };
    for (const arch of ["win32", "win64"]) {
      if (arch === "win64") {
        const t = await c.request("compiler.setTarget", { target: arch }, 60000);
        check("evaluate: the target win64", !!t.result, t);
      }
      await idle();
      const at = c.lines.length;
      await passes(`${arch}: a case that passes`);
      failsAt(`${arch}: a failed assertion`, await run1("Asserts"), /./, 18);
      failsAt(`${arch}: a run-time error`, await run1("Raises"), /runtime error 5/, 25);
      const v = await run1("Violates");
      check(`evaluate: ${arch}: an access violation, with no line`, v.result?.ok === false && /ACCESS_VIOLATION/.test(v.result.error?.description ?? "") && !("lineNumber" in v.result.error), v);
      await idle();
      const s = await run1("Stops");
      check(`evaluate: ${arch}: a Stop does not pause a case`, same(s, { ok: true }), s);
      const n = await run1("NoSuchCase");
      check(`evaluate: ${arch}: a Sub that is not there: a message, no error`, n.result?.ok === false && /NoSuchCase/.test(n.result.message ?? "") && !("error" in n.result), n);
      const p = await c.request("debugger.evaluate", { expression: "1+1", context: "repl" });
      check(`evaluate: ${arch}: the repl context is unsupported`, p.error?.code === "unsupported", p);
      await passes(`${arch}: one that passes after them`);
      await sleep(300);
      const got = c.lines.slice(at);
      check(`evaluate: ${arch}: no run event`, !got.some((m) => /^run\./.test(m.event ?? "")), got.filter((m) => /^run\./.test(m.event ?? "")));
      const texts = got.filter((m) => m.event === "console.line").map((m) => m.params.line.text);
      check(`evaluate: ${arch}: what the cases print`, ["case: passes", "case: raises", "case: after the stop"].every((x) => texts.includes(x)) && !texts.includes("case: after the error"), texts);
      for (const sub of ["Hangs", "HangsHard"]) {
        await hangs(`${arch}: ${sub}`, sub);
        const r = await c.request("compiler.restart", { timeout: 40000 }, 45000);
        check(`evaluate: ${arch}: compiler.restart ends ${sub}`, r.result?.pid > 0, r);
        await passes(`${arch}: a case in the compiler after ${sub}`);
      }
    }
    // the compiler gone by itself while a case, and then a line of the console, runs: neither holds the actions after
    for (const [label, begin] of [
      ["a case", () => run1("Hangs", { timeout: 500 })],
      ["a console run", () => c.request("console.execute", { text: "Cases.Hangs", timeout: 500 }, 20000)],
    ]) {
      await idle();
      const r = await begin();
      check(`evaluate: ${label} that hangs: timeout`, r.error?.code === "timeout", r);
      const at = c.lines.length;
      // test.killCompiler is an action, and so busy now: the process ended as a crash would end it
      const pid = (await c.request("compiler.get")).result?.pid;
      check(`evaluate: a compiler to end during ${label}`, pid > 0, pid);
      process.kill(pid);
      await c.when((m) => m.event === "compiler.restarted" && c.lines.indexOf(m) >= at, 30000, "compiler.restarted");
      await idle();
      await passes(`a case after a crash during ${label}`);
    }
    run.launcher.kill();
    await run.exited;
  } catch (e) {
    check("evaluate ran", false, e.message);
    run.launcher.kill();
    await run.exited;
  }
  logLines(log, from);
}

async function consoleBusyCase() {
  const from = bad;
  const caseName = `consolebusy-${path.basename(exe, ".exe")}`;
  const dir = path.join(OUT, caseName);
  const tree = path.join(dir, "ConsoleFacts");
  cpSync(path.resolve("projects/console-facts/src"), tree, { recursive: true });
  const file = path.join(dir, "console-facts.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) {
    check("consolebusy: tblaunch import", false, { code: imp.status, out: (imp.stdout || "") + (imp.stderr || "") });
    return;
  }
  const script = path.join(dir, "busy.js");
  writeFileSync(script, "if (/main\\.htm$/i.test(location.pathname)) setInterval(() => { const t = performance.now(); while (performance.now() - t < 120); }, 140);");
  const log = path.join(dir, "ide.log");
  const { run, name } = await start(caseName, [file, "--log", log], { TBLAUNCH_TEST_PAGE_SCRIPT: script });
  try {
    const c = await connect(name, run, 30000);
    await c.event("hello", 10000);
    await c.request("configure", {});
    await c.event("ready", 60000);
    await c.request("wait.idle", { for: ["compiler"], timeout: 30000 }, 35000);
    const RUNS = 40;
    let ran = 0;
    let wrong = null;
    for (; ran < RUNS && !wrong; ran++) {
      const text = ran % 2 ? `?${ran}+1` : "Hello";
      const r = await c.request("console.execute", { text }, 15000).catch((e) => ({ error: { message: e.message } }));
      const first = (r.result?.lines ?? [])[0];
      if (r.error || first?.kind !== "input" || first.text !== text) wrong = { run: ran + 1, text, first, error: r.error };
    }
    check(`consolebusy: ${RUNS} runs with the page busy, each its own text`, !wrong, wrong ?? { ran });
    run.launcher.kill();
    await run.exited;
  } catch (e) {
    check("consolebusy ran", false, e.message);
    run.launcher.kill();
    await run.exited;
  }
  logLines(log, from);
}

// A page the check can run code in, under --automation, which has no such request: a document script
// (TBLAUNCH_TEST_PAGE_SCRIPT) takes each piece of code from an event stream of this process's and posts what it gave.
// Before it posts, an empty report goes to the host and is answered, by the way the page hooks' reports go: so once
// evaluate has answered, tblaunch has taken the conditions' report the code caused (HostApp.AutomationView).
async function pageDriver(dir) {
  const asked = new Map();
  let stream = null;
  let connected;
  const open = new Promise((r) => { connected = r; });
  const server = http.createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (req.method === "GET") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
      res.write(": open\n\n");
      stream = res;
      connected();
      return;
    }
    let text = "";
    req.on("data", (d) => { text += d; });
    req.on("end", () => {
      res.end();
      const { id, value, error } = JSON.parse(text);
      const a = asked.get(id);
      asked.delete(id);
      if (a) error === undefined ? a.ok(value) : a.no(new Error("in the page: " + error));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = "http://127.0.0.1:" + server.address().port + "/";
  const script = path.join(dir, "driver.js");
  writeFileSync(script, "if (/main\\.htm$/i.test(location.pathname)) new EventSource('" + url + "').onmessage = async (e) => {\n" +
    "  const { id, code } = JSON.parse(e.data);\n  let r;\n" +
    "  try { r = { id, value: await (0, eval)(code) }; } catch (x) { r = { id, error: String(x) }; }\n" +
    "  await hostAppObject.AutomationView('{}');\n" +
    "  fetch('" + url + "', { method: 'POST', body: JSON.stringify(r) });\n};\n");
  let id = 0;
  return {
    script,
    evaluate: async (code, ms = 15000) => {
      await within(open, ms, "the page's event stream");
      const myId = ++id;
      const answer = new Promise((ok, no) => asked.set(myId, { ok, no }));
      stream.write("data: " + JSON.stringify({ id: myId, code }) + "\n\n");
      return within(answer, ms, "the page's answer to " + code.slice(0, 60));
    },
    close: () => { server.close(); server.closeAllConnections(); },
  };
}

// The build model's step 2 (plan/PLAN-build-model.md): wait.idle's licence and unlocked, against the page's own state.
async function conditionsCase() {
  const from = bad;
  const caseName = "conditions-" + path.basename(exe, ".exe");
  const dir = path.join(OUT, caseName);
  const tree = path.join(dir, "BuildFacts");
  cpSync(path.resolve("projects/build-facts/src"), tree, { recursive: true });
  const settingsFile = path.join(tree, "Settings");
  const settings = JSON.parse(readFileSync(settingsFile, "utf8"));
  settings["compiler.buildOptions"] = "+llvm";
  writeFileSync(settingsFile, JSON.stringify(settings, null, "\t"));
  const file = path.join(dir, "build-facts.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) {
    check("conditions: tblaunch import", false, { code: imp.status, out: (imp.stdout || "") + (imp.stderr || "") });
    return;
  }
  const page = await pageDriver(dir);
  const log = path.join(dir, "ide.log");
  const { run, name } = await start(caseName, [file, "--log", log], { TBLAUNCH_TEST_PAGE_SCRIPT: page.script });
  try {
    const c = await connect(name, run);
    await c.event("hello", 10000);
    await c.request("configure", {});
    await c.event("ready", 60000);
    const BOTH = ["licence", "unlocked"];
    const idle = async (timeout, conditions = BOTH) => (await c.request("wait.idle", { for: conditions, quietMs: 0, timeout }, timeout + 10000)).result;
    const pageState = () => page.evaluate("({ lock: lockUICount, licence: !!licenceIsSet, modals: modalDialogs.length })");
    const free = (s) => s?.lock === 0 && s?.licence === true;
    // checks that the conditions named, and no other, do not hold now
    const pending = async (what, names) => {
      const r = await idle(0);
      const ok = r?.idle === (names.length === 0) && JSON.stringify([...(r?.pending ?? [])].sort()) === JSON.stringify(names);
      check("conditions: " + what + ": pending " + JSON.stringify(names), ok, { r, page: await pageState() });
    };
    {
      const r = await idle(30000);
      const s = await pageState();
      check("conditions: after the open both hold, and the page's lock is 0 and its licence set", r?.idle === true && free(s), { r, page: s });
    }
    const DIALOG = (text) => "showModalDialog(createDOMElement(undefined, 'div', 'simpleMsgBox', '" + text + "'), [{ caption: 'OK', onclick: hideModalDialog, isDefaultCancelAction: true }]); 0";
    await page.evaluate(DIALOG("a dialog of the check"));
    await pending("a modal dialog up", ["unlocked"]);
    {
      // a wait that is open as the dialog goes is answered by that
      const w = idle(20000);
      await page.evaluate("hideModalDialog(); 0");
      const r = await w;
      check("conditions: a wait open as the dialog closes is answered idle", r?.idle === true, r);
    }
    await page.evaluate("showFileMenu(); 0");
    await pending("the File menu open", ["unlocked"]);
    await page.evaluate("hideContextMenu(); 0");
    await pending("the menu closed", []);
    await page.evaluate("licenceIsSet = false; 0");
    await pending("the page's licence flag cleared", ["licence"]);
    await page.evaluate("licenceIsSet = true; 0");
    await pending("the flag set again", []);
    {
      // the box replaces itself within a turn of the page: the count touches 0, and no report says unlocked
      const at = await page.evaluate("showModalProgressIndicator(false, true, true, 'a box of the check'); showModalProgressIndicator(false, true, true, 'another'); lockUICount");
      await pending("a progress box that replaced itself (lock " + at + ")", ["unlocked"]);
      await page.evaluate("hideModalProgressIndicator(); 0");
      await pending("the box gone", []);
    }
    for (const n of [1, 2]) {
      const r = await c.request("compiler.restart", {}, 60000);
      const w = await idle(30000);
      const s = await pageState();
      check("conditions: restart " + n + ": both hold again, and the page agrees", r.result?.pid > 0 && w?.idle === true && free(s), { r: r.result ?? r.error, w, page: s });
    }
    {
      // an LLVM build puts its "Compiling..." box up and takes it down
      await page.evaluate("window.__locks = 0; { const f = window.lockUI; window.lockUI = function () { window.__locks++; return f.apply(this, arguments); }; } 0");
      const v = (await c.request("console.lines", {})).result;
      await page.evaluate("executeIdeCommand('tbBuild_Start'); 0");
      const l = await c.request("console.wait", { since: v.last, pattern: "[LINKER] SUCCESS", timeout: 20000 }, 30000);
      const w = await idle(20000);
      const locks = await page.evaluate("window.__locks");
      check("conditions: an LLVM build locked the page, and both hold after it", /SUCCESS/.test(l.result?.line?.text ?? "") && locks > 0 && w?.idle === true && free(await pageState()), { line: l.result?.line?.text, error: l.error, locks, w });
    }
    {
      // a box opened over "Compiling..." is closed in its place, and "Compiling..." stays (the documentation's
      // bugs/llvm-build-box-closes-other): the page is locked for good, and unlocked says so. Last, as nothing undoes it
      const progress = (percent) => "debugSocket.event_setBuildProgress({ body: { percent10: " + percent * 10 + " } }); 0";
      await page.evaluate(progress(0));
      await page.evaluate(DIALOG("a box over Compiling"));
      await pending("a box over Compiling...", ["unlocked"]);
      await page.evaluate(progress(-1));
      const s = await pageState();
      const r = await idle(1000);
      check("conditions: the build's end closed the other box: unlocked follows the page's count", r?.idle === (s.lock === 0), { r, page: s });
    }
    await c.request("quit", { code: 0 });
    const code = await within(run.exited, 15000, "tblaunch's end");
    check("conditions: exit 0", code === 0, code);
  } catch (e) {
    check("conditions ran", false, e.message);
    run.launcher.kill();
    await run.exited;
  } finally {
    page.close();
  }
  logLines(log, from);
}

// ---- the build model (plan/PLAN-build-model.md, step 3) ----
// A copy of projects/build-facts with its lines "' @NAME text" made code, packed, and an IDE on it, ready for a build.
// The IDE's own page can be driven (pageDriver). then(ctx) makes the checks; the IDE is quit after it.
const LLVM_EXE = { "compiler.buildOptions": "+llvm" };
const LLVM_RUN = { "compiler.debugOptions": "+llvm" };
async function onBuildFacts(variant, { on = [], settings = {} }, then) {
  const from = bad;
  const caseName = variant + "-" + path.basename(exe, ".exe") + "-" + process.pid; // its own, for `drover run --repeat`
  const dir = path.join(OUT, caseName);
  const tree = path.join(dir, "BuildFacts");
  cpSync(path.resolve("projects/build-facts/src"), tree, { recursive: true });
  const code = path.join(tree, "Sources", "Startup.twin");
  let text = readFileSync(code, "utf8");
  for (const name of on) {
    const line = new RegExp("^([ \\t]*)' @" + name + " (.*)$", "m");
    if (!line.test(text)) throw new Error("projects/build-facts has no line for @" + name);
    text = text.replace(line, "$1$2");
  }
  writeFileSync(code, text);
  const settingsFile = path.join(tree, "Settings");
  writeFileSync(settingsFile, JSON.stringify({ ...JSON.parse(readFileSync(settingsFile, "utf8")), ...settings }, null, "\t"));
  const file = path.join(dir, "build-facts.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) {
    check(variant + ": tblaunch import", false, { code: imp.status, out: (imp.stdout || "") + (imp.stderr || "") });
    return;
  }
  const page = await pageDriver(dir);
  const log = path.join(dir, "ide.log");
  const { run, name } = await start(caseName, [file, "--log", log], { TBLAUNCH_TEST_PAGE_SCRIPT: page.script });
  try {
    const c = await connect(name, run);
    const hello = await c.event("hello", 10000);
    await c.request("configure", {});
    await c.request("subscribe", { events: ["build.*", "run.*", "console.*"] });
    await c.event("ready", 60000);
    // a restart's gap with no compiler is waited out first, as onProject's does: wait.idle ends at once in it (SPEC.md section 6)
    const settled = async () => {
      const g = await compilerGetUntil(c, (s) => s.state !== "down", 30000);
      const r = await c.request("wait.idle", { for: ["compiler", "licence", "unlocked"], timeout: 30000 }, 40000);
      if (!r.result?.idle) throw new Error("not idle: " + JSON.stringify({ r, state: g.state }));
    };
    await settled();
    const output = path.join(dir, "Build", "BuildFacts_win32.exe");
    const ctx = {
      c, page, hello, dir, file, output, settled,
      // the first line named after the client's line at
      after: (at, event, ms = 20000) => c.when((m) => m.event === event && c.lines.indexOf(m) >= at, ms, event),
      startBuild: (kind) => c.request("build.start", kind ? { kind } : {}, 15000),
      // build.start, its answer and both events, in their order
      build: async (kind) => {
        const at = c.lines.length;
        const r = await ctx.startBuild(kind);
        if (!r.result?.started) throw new Error("build.start: " + JSON.stringify(r));
        const started = await ctx.after(at, "build.started");
        const ended = await ctx.after(at, "build.ended");
        check(variant + ": started before the end, of kind " + (kind ?? "build"), started.params.kind === (kind ?? "build") && ended.params.kind === (kind ?? "build") && c.lines.indexOf(started) < c.lines.indexOf(ended), { started, ended: ended.params.kind });
        return ended.params;
      },
      // the builds' and the runs' events from the client's line at on
      order: (at) => c.lines.slice(at).filter((m) => /^(run|build)\./.test(m.event ?? "")).map((m) => m.event + " " + (m.params.what ?? m.params.kind)),
      last: async () => (await c.request("build.get", {})).result?.last,
      console: async () => (await c.request("console.lines", {})).result.lines.map((l) => l.text),
      // the log is the console's lines from the last "[BUILD] Starting...", as many as it has
      sameLog: async (p) => {
        const all = await ctx.console();
        const at = all.lastIndexOf("[BUILD] Starting...");
        check(variant + ": the log is the console's own lines", at >= 0 && JSON.stringify(all.slice(at, at + p.log.length)) === JSON.stringify(p.log), { log: p.log, console: all.slice(at) });
      },
      wait: (pattern, ms = 20000) => c.request("console.wait", { since: 0, pattern, timeout: ms }, ms + 5000),
    };
    await then(ctx);
    await c.request("quit", { code: 0 });
    const ended = await within(run.exited, 15000, "tblaunch's end");
    check(variant + ": exit 0", ended === 0, ended);
    // the same project by tblaunch build: the same verdict and the same file
    if (ctx.verdict) {
      const b = spawnSync(exe, ["build", file, "--arch", "win32", "--no-register", "--ide", INSTALL.exe], { encoding: "utf8", windowsHide: true, timeout: 60000 });
      const says = (b.stdout || "") + (b.stderr || "");
      const built = /^built: (.*)$/m.exec(says)?.[1]?.trim() ?? null;
      check(variant + ": tblaunch build has the same verdict", (b.status === 0) === ctx.verdict.ok && (!ctx.verdict.ok || built?.toLowerCase() === ctx.verdict.output.toLowerCase()), { code: b.status, built, ended: { ok: ctx.verdict.ok, output: ctx.verdict.output } });
    }
  } catch (e) {
    check(variant + " ran", false, e.message);
    run.launcher.kill();
    await run.exited;
  } finally {
    page.close();
  }
  logLines(log, from);
}
const refusedStart = (r, code) => r.error?.code === code;
const RAB_ORDER = ["build.started build", "build.ended build", "run.started runAfterBuild", "run.ended runAfterBuild"];

async function buildPlain() {
  await onBuildFacts("build-plain", {}, async (x) => {
    const caps = x.hello.params?.capabilities ?? [];
    const names = ["build.start", "build.get", "build.started", "build.ended", "run.started", "run.ended"];
    check("build-plain: hello lists the build's names and the runs'", names.every((n) => caps.includes(n)), caps.filter((n) => /^(build|run)\./.test(n)));
    check("build-plain: build.get's last is null before any", (await x.last()) === null);
    const p = await x.build();
    check("build-plain: a build: ok, its file, no refusal", p.ok && p.output === x.output && existsSync(p.output) && p.refusal === null, p);
    await x.sameLog(p);
    const { phases, ...rest } = await x.last();
    check("build-plain: build.get's last is build.ended's, with its phases", JSON.stringify(rest) === JSON.stringify(p) && JSON.stringify(phases.map((h) => h.name)) === '["start","build"]' && phases.every((h) => Number.isInteger(h.ms) && h.ms >= 0 && h.ms < 20000), phases);
    x.verdict = p;
    // the page's own Build: no build.start, and the same events
    const at = x.c.lines.length;
    await x.page.evaluate("executeIdeCommand('tbBuild_Start'); 0");
    const own = await x.after(at, "build.ended");
    check("build-plain: a build the page starts raises both events", (await x.after(at, "build.started")).params.kind === "build" && own.params.ok, own.params);
    const cl = await x.build("clean");
    check("build-plain: a clean: ok, no output, the file gone", cl.ok && cl.output === null && cl.refusal === null && !existsSync(x.output) && cl.log.some((l) => l.startsWith("[BUILD-CLEAN]")), cl);
    await x.page.evaluate("showModalDialog(createDOMElement(undefined, 'div', 'simpleMsgBox', 'a dialog of the check'), [{ caption: 'OK', onclick: hideModalDialog, isDefaultCancelAction: true }]); 0");
    const up = await x.startBuild();
    check("build-plain: with a dialog up, uiLocked", refusedStart(up, "uiLocked"), up);
    await x.page.evaluate("hideModalDialog(); licenceIsSet = false; 0");
    const lic = await x.startBuild();
    check("build-plain: with the licence not set, licencePending", refusedStart(lic, "licencePending"), lic);
    // a project the page has no file for: its box, and no build
    await x.page.evaluate("licenceIsSet = true; window.__path = projectFilePath; projectFilePath = undefined; 0");
    const none = await x.startBuild();
    check("build-plain: a project with no file is refused", refusedStart(none, "refused"), none);
    await x.page.evaluate("projectFilePath = window.__path; hideModalDialog(); 0");
    // the compiler killed with doBuild's reply held: the file was written, so the build stands (58.4)
    await x.c.request("test.holdResponse", { channel: "debugger", method: "doBuild" });
    const at2 = x.c.lines.length;
    const r = await x.startBuild();
    await x.after(at2, "test.responseHeld").catch(() => null);
    const second = await x.startBuild();
    check("build-plain: a second build.start while one runs is refused", r.result?.started === true && refusedStart(second, "refused"), { r, second });
    await x.c.request("test.killCompiler", {});
    const lost = await x.after(at2, "build.ended");
    check("build-plain: the compiler lost after the file: ok, with the file, the log its own lines", lost.params.ok && lost.params.output === x.output && lost.params.log.length === p.log.length, lost.params);
    await x.c.request("test.releaseResponses", {});
    await x.settled();
    check("build-plain: and a build after that works", (await x.build()).ok);
  });
}

async function buildErrors() {
  await onBuildFacts("build-diag", { on: ["DIAG", "MAINDIAG"] }, async (x) => {
    const p = await x.build();
    check("build-diag: an error in code that is called: not ok, no output, no refusal, its line in the log", !p.ok && p.output === null && p.refusal === null && p.log.some((l) => l.includes("compilation (codegen) error")) && p.log.at(-1) === "[BUILD] failed", p);
    await x.sameLog(p);
    x.verdict = p;
  });
  await onBuildFacts("build-held", {}, async (x) => {
    mkdirSync(path.dirname(x.output), { recursive: true });
    writeFileSync(x.output, "held");
    // held with no sharing until this script closes the holder's standard input
    const holder = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "$f = [IO.File]::Open($env:BF_HELD, 'Open', 'ReadWrite', 'None'); [Console]::Out.WriteLine('held'); [void][Console]::In.ReadToEnd(); $f.Close()"],
    { env: { ...process.env, BF_HELD: x.output }, windowsHide: true, stdio: ["pipe", "pipe", "inherit"] });
    try {
      await within(new Promise((r) => holder.stdout.once("data", r)), 20000, "the exe's holder");
      const p = await x.build();
      check("build-held: an exe held open: not ok, no output", !p.ok && p.output === null && p.log.some((l) => l.includes("FAILED to create output file")), p);
    } finally {
      holder.stdin.end();
      await new Promise((r) => (holder.exitCode === null ? holder.once("exit", r) : r()));
    }
    check("build-held: and once it is free the build works", (await x.build()).ok);
  });
}

async function buildLlvm() {
  await onBuildFacts("build-llvm", { settings: LLVM_EXE }, async (x) => {
    const p = await x.build();
    check("build-llvm: an LLVM build: ok, its file", p.ok && p.output === x.output && p.refusal === null, p);
    x.verdict = p;
  });
  await onBuildFacts("build-llvm-refused", { settings: LLVM_EXE, on: ["MID", "MAINMID"] }, async (x) => {
    const p = await x.build();
    check("build-llvm-refused: not ok, the refusal once, the file it still wrote", !p.ok && p.refusal?.startsWith("LLVM compilation error in 'Startup.PutText'") && !p.refusal.includes(" | ") && p.output === x.output && existsSync(p.output), p);
    x.verdict = p;
  });
}

async function buildRab() {
  await onBuildFacts("build-rab", { on: ["RABPRINT"] }, async (x) => {
    const at = x.c.lines.length;
    const p = await x.build();
    check("build-rab: ok, its file, and none of the procedure's lines in the log", p.ok && p.output === x.output && p.log.at(-1)?.startsWith("[BUILD] Executing '") && !p.log.some((l) => l.startsWith("after:")), p);
    check("build-rab: build.ended came before the procedure's end", !(await x.console()).includes("after: last"));
    const second = await x.startBuild();
    check("build-rab: a build.start while the procedure runs is refused", refusedStart(second, "refused"), second);
    await x.after(at, "run.ended");
    const lastLine = x.c.lines.findIndex((m) => m.event === "console.line" && m.params.line.text === "after: last");
    check("build-rab: the run's events follow the build's, and its end its last line", JSON.stringify(x.order(at)) === JSON.stringify(RAB_ORDER) && lastLine > 0 && lastLine < x.c.lines.findIndex((m) => m.event === "run.ended"), x.order(at));
    // a build is taken again from run.ended on
    check("build-rab: and taken once it has ended", (await x.build()).ok);
    await x.wait("after: last");
  });
  await onBuildFacts("build-rab-cls", { on: ["RABCLS"] }, async (x) => {
    const p = await x.build();
    check("build-rab-cls: ok, the log kept though the console was cleared", p.ok && p.log[0] === "[BUILD] Starting..." && p.log.at(-1)?.startsWith("[BUILD] Executing '"), p);
  });
}

async function buildRabEnds() {
  await onBuildFacts("build-rab-refused", { settings: LLVM_RUN, on: ["MID", "RABMIDLATE"] }, async (x) => {
    const p = await x.build();
    await x.wait("LLVM compilation error in");
    await sleep(1500);
    check("build-rab-refused: a refused build raises no run event", !x.c.lines.some((m) => /^run\./.test(m.event ?? "")));
    check("build-rab-refused: LLVM refuses what the procedure reaches: not ok, the refusal, the file", !p.ok && p.refusal?.startsWith("LLVM compilation error in 'Startup.PutText'") && p.output === x.output, p);
    x.verdict = p;
  });
  await onBuildFacts("build-rab-endless", { on: ["RABENDLESS"] }, async (x) => {
    const at = x.c.lines.length;
    const r = await x.startBuild();
    // nothing tells that the build stands: no build.ended until the procedure's end (decision 1)
    const early = await x.after(at, "build.ended", 3000).catch(() => null);
    check("build-rab-endless: started, and no build.ended while the procedure prints nothing", r.result?.started === true && early === null, { r, early });
    // the page's own Build meanwhile: the compiler prints that it is busy, which is not the procedure's output
    await x.page.evaluate("executeIdeCommand('tbBuild_Start'); 0");
    const busy = await x.wait("ERROR: main thread is busy.", 5000);
    check("build-rab-endless: a second build is told busy, and ends nothing", busy.result?.line !== null && !x.c.lines.slice(at).some((m) => m.event === "build.ended"), busy);
    await x.c.request("test.killCompiler", {});
    const p = (await x.after(at, "build.ended")).params;
    check("build-rab-endless: the compiler killed: ended, ok, with the file", p.ok && p.output === x.output, p);
    await x.after(at, "run.ended");
    check("build-rab-endless: the run's events follow the build's end", JSON.stringify(x.order(at)) === JSON.stringify(RAB_ORDER), x.order(at));
    check("build-rab-endless: one build.started and one build.ended in all", x.c.lines.slice(at).filter((m) => m.event === "build.started").length === 1 && x.c.lines.slice(at).filter((m) => m.event === "build.ended").length === 1);
  });
}

// The runs' events (plan/PLAN-build-model.md, step 4), each driven by the page's own commands as F5, F6, Break and Stop are.
async function runsCase() {
  await onBuildFacts("runs", {}, async (x) => {
    const { c, page } = x;
    const command = (id) => page.evaluate("executeIdeCommand('" + id + "'); 0");
    const runs = (at) => c.lines.slice(at).filter((m) => /^(run|build)\./.test(m.event ?? "")).map((m) => m.event + " " + (m.params.what ?? m.params.kind));
    const ONE = JSON.stringify(["run.started debug", "run.ended debug"]);
    // puts the editor's cursor in a procedure of Startup.twin, for F6
    const source = readFileSync(path.join(x.dir, "BuildFacts", "Sources", "Startup.twin"), "utf8").split(/\r?\n/);
    const cursorIn = async (name) => {
      const line = source.findIndex((l) => l.includes("Sub " + name + "()")) + 2;
      await page.evaluate("openEditors.openFile(fs.tree.resolvePath('twinbasic:/BuildFacts/Sources/Startup.twin'), false, false, false, " + line + ", 9); " +
        "new Promise((r) => { const t = setInterval(() => { const p = openEditors.selectedEditorNode && editor.getPosition(); if (p && p.lineNumber === " + line + ") { clearInterval(t); r(0); } }, 100); })");
    };
    const lineOf = async (text) => c.lines.findIndex((m) => m.event === "console.line" && m.params.line.text.startsWith(text));
    let at = c.lines.length;
    await command("tbDebug_StartOrContinue");
    await x.after(at, "run.ended");
    check("runs: F5: one debug run, started and ended, no pid and no exit code", JSON.stringify(runs(at)) === ONE && c.lines.slice(at).filter((m) => /^run\./.test(m.event ?? "")).every((m) => Object.keys(m.params).length === 1), runs(at));
    const ran = await lineOf("main ran");
    check("runs: F5: the program's line comes between the two", ran > c.lines.findIndex((m) => m.event === "run.started") && ran < c.lines.findIndex((m) => m.event === "run.ended"), ran);
    at = c.lines.length;
    const e = await c.request("console.execute", { text: "Hello" }, 15000);
    // a run's events would be in the batch of its lines, which the answer follows
    check("runs: a console.execute raises none", e.result?.paused === false && runs(at).length === 0, { e: e.error, runs: runs(at) });
    await cursorIn("Hello");
    at = c.lines.length;
    await command("tbDebug_RunOrPreview");
    await x.after(at, "run.ended");
    check("runs: F6 in code: one debug run", JSON.stringify(runs(at)) === ONE, runs(at));
    // a run broken into and continued by F5 is the same run
    await cursorIn("AfterEndless");
    at = c.lines.length;
    await command("tbDebug_RunOrPreview");
    await x.after(at, "run.started");
    const second = await x.startBuild();
    check("runs: a build.start while a program runs is refused", refusedStart(second, "refused"), second);
    const paused = (on) => page.evaluate("new Promise((r) => { const t = setInterval(() => { if (!!context.atBreakpoint.value === " + on + ") { clearInterval(t); r(0); } }, 100); })");
    await command("tbDebug_BreakInto");
    await paused(true);
    // the break lands in DoEvents, and the first continue takes it to the user's code (PROTOCOL-verified.md, P4)
    await command("tbDebug_StartOrContinue");
    await sleep(500);
    check("runs: broken into and continued: started, and not ended", JSON.stringify(runs(at)) === JSON.stringify(["run.started debug"]), runs(at));
    await command("tbDebug_Stop");
    await x.after(at, "run.ended");
    check("runs: and stopped: one run in all", JSON.stringify(runs(at)) === ONE, runs(at));
    // the compiler lost while the program runs
    at = c.lines.length;
    await command("tbDebug_RunOrPreview");
    await x.after(at, "run.started");
    await c.request("test.killCompiler", {});
    await x.after(at, "run.ended");
    check("runs: the compiler killed: the run ended", JSON.stringify(runs(at)) === ONE, runs(at));
    await x.settled();
    at = c.lines.length;
    await command("tbDebug_StartOrContinue");
    await x.after(at, "run.ended");
    check("runs: and F5 with the next compiler is a run again", JSON.stringify(runs(at)) === ONE, runs(at));
  });
}

// A [RunAfterBuild] procedure that pauses: at an unhandled error, and at code that does not compile.
async function buildRabStops() {
  for (const [variant, on] of [["build-rab-error", ["RABERROR"]], ["build-rab-gen", ["GEN", "RABGEN"]]]) {
    await onBuildFacts(variant, { on }, async (x) => {
      const at = x.c.lines.length;
      const p = await x.build();
      check(variant + ": the build stands, its log without the procedure's lines", p.ok && p.output === x.output && p.log.at(-1)?.startsWith("[BUILD] Executing '"), p);
      await x.after(at, "run.started");
      await x.page.evaluate("new Promise((r) => { const t = setInterval(() => { if (context.atBreakpoint.value) { clearInterval(t); r(0); } }, 100); })");
      check(variant + ": paused, the run is not over", !x.c.lines.slice(at).some((m) => m.event === "run.ended"));
      // contract 79: the debugger's state at that pause, and after it
      const calm = async () => (await x.c.request("wait.idle", { for: ["debugger"], quietMs: 0, timeout: 10000 }, 15000)).result?.idle;
      const isIdle = await calm();
      const g = (await x.c.request("debugger.get", {})).result;
      check(variant + ": debugger.get: running, paused for an error, in the project's file", isIdle && g.running && g.paused && g.reason === "error" && g.place?.file.startsWith("/BuildFacts/Sources/"), g);
      await x.page.evaluate("executeIdeCommand('tbDebug_Stop'); 0");
      await x.after(at, "run.ended");
      const end = (await x.c.request("debugger.get", {})).result;
      check(variant + ": and at rest after its end", (await calm()) && atRest(end), end);
      check(variant + ": stopped: the events in their order", JSON.stringify(x.order(at)) === JSON.stringify(RAB_ORDER), x.order(at));
    });
  }
}

// The project model (plan/PLAN-project-model.md, step 3), against the page's own state and its Project Explorer. The
// project is the suite's DesignerDemo with a .bas that has an error, a .cls and a resource; packed, and as a folder.
const PROJECT_SERVED = ["project.get", "project.settings", "project.files", "project.readFile", "project.open", "project.close", "project.saveAll", "project.proceed", "project.cancel", "project.opening", "project.opened", "project.closed", "project.saved", "project.dirtyChanged"];
const PROJECT_ID = "{7D9C5B1E-3F64-4B0A-9C52-0E6A1D7F2B38}";
function projectTree(dir, name) {
  const tree = path.join(dir, name);
  cpSync(path.resolve("modules/tbIDEAutomation/test/conformance/fixture/DesignerDemo"), tree, { recursive: true });
  const s = path.join(tree, "Settings");
  writeFileSync(s, JSON.stringify({ ...JSON.parse(readFileSync(s, "utf8")), "project.name": name, "project.id": PROJECT_ID }, null, "\t"));
  writeFileSync(path.join(tree, "Sources", "Plain.bas"), 'Attribute VB_Name = "Plain"\r\nPublic Sub Wrong()\r\n    Call NoSuchProcedure\r\nEnd Sub\r\n');
  writeFileSync(path.join(tree, "Sources", "Thing.cls"), 'VERSION 1.0 CLASS\r\nBEGIN\r\n  MultiUse = -1\r\nEND\r\nAttribute VB_Name = "Thing"\r\nPublic Value As Long\r\n');
  mkdirSync(path.join(tree, "Resources", "NOTES"), { recursive: true });
  writeFileSync(path.join(tree, "Resources", "NOTES", "note.txt"), "a note\r\n");
  // every byte value, and text past ASCII with a character outside the basic plane
  writeFileSync(path.join(tree, "Resources", "NOTES", "bytes.bin"), Buffer.from(Array.from({ length: 70000 }, (_, i) => i % 256)));
  writeFileSync(path.join(tree, "Resources", "NOTES", "words.txt"), "za\u017c\u00f3\u0142\u0107 \"\\ \u{1F600}\n");
  return tree;
}
// `configure` is its params, and `before(c, x)` runs once project.* is subscribed to, with ready still to come
async function onProject(variant, given, then, { args = [], exit = 0, configure = {}, before = null } = {}) {
  const from = bad;
  const caseName = variant + "-" + path.basename(exe, ".exe");
  const dir = path.join(OUT, caseName);
  mkdirSync(dir, { recursive: true });
  const file = given(dir);
  const page = await pageDriver(dir);
  const log = path.join(dir, "ide.log");
  const { run, name } = await start(caseName, [...(file ? [file] : []), "--log", log, ...args], { TBLAUNCH_TEST_PAGE_SCRIPT: page.script });
  try {
    const c = await connect(name, run);
    const hello = await c.event("hello", 10000);
    const configured = await c.request("configure", configure);
    await c.request("subscribe", { events: ["project.*"] });
    if (before) await before(c, { page, dir, file, log, configured });
    const ready = await c.event("ready", 60000);
    // in a restart there is no compiler between the old one's end and the next one's start, and wait.idle ends at once then, with
    // idle false (SPEC.md section 6), so that is waited out first
    const settled = async () => {
      const g = await compilerGetUntil(c, (s) => s.state !== "down", 30000);
      const r = await c.request("wait.idle", { for: ["compiler", "licence", "unlocked"], timeout: 30000 }, 40000);
      if (!r.result?.idle) throw new Error("not idle: " + JSON.stringify({ r, state: g.state }));
    };
    if (file && ready.params.project) await settled();
    await then({
      c, page, hello, ready, dir, file, log, settled,
      get: async () => (await c.request("project.get", {})).result,
      files: async (folder) => (await c.request("project.files", folder ? { folder } : {})),
      events: (at) => c.lines.slice(at).filter((m) => /^project\./.test(m.event ?? "")),
      after: (at, event, ms = 30000) => c.when((m) => m.event === event && c.lines.indexOf(m) >= at, ms, event),
    });
    await c.request("quit", { code: 0 });
    const ended = await within(run.exited, 15000, "tblaunch's end");
    check(variant + ": exit " + exit, ended === exit, ended);
  } catch (e) {
    check(variant + " ran", false, e.message);
    run.launcher.kill();
    await run.exited;
  } finally {
    page.close();
  }
  logLines(log, from);
}
function packProject(dir, name) {
  const file = path.join(dir, name + ".twinproj");
  const imp = spawnSync(exe, ["import", file, projectTree(dir, name)], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) throw new Error("tblaunch import exited " + imp.status + ": " + (imp.stdout || "") + (imp.stderr || ""));
  return file;
}
// the page's tree as project.files' paths, folders and files, sorted
const PAGE_TREE = "(() => { const out = []; const walk = (f, p) => { for (const e of Object.values(f.entries || {})) { out.push(p + '/' + e.name); if (e.isFolder) walk(e, p + '/' + e.name); } }; walk(fs.tree.rootFolder, ''); return out.sort(); })()";

// project.readFile and project.settings (step 4)
async function projectRead() {
  let tree;
  await onProject("projectread", (dir) => { const file = packProject(dir, "FirstDemo"); tree = path.join(dir, "FirstDemo"); return file; }, async (x) => {
    const { c, page } = x;
    const read = async (q, ms) => { const r = await c.request("project.readFile", { path: "/FirstDemo/" + q }, ms); return r.result ?? r.error; };
    const lf = (s) => s?.replaceAll("\r\n", "\n");
    for (const q of ["Sources/Main.twin", "Sources/Form1.twin", "Sources/Form1.tbform", "Resources/NOTES/note.txt", "Resources/NOTES/words.txt"]) {
      const r = await read(q);
      check("projectread: " + q + ": its text", r.data === undefined && lf(r.text) === lf(readFileSync(path.join(tree, ...q.split("/")), "utf8")), { got: r.text?.slice(0, 60) ?? r });
    }
    const bytes = await read("Resources/NOTES/bytes.bin");
    check("projectread: a file that is not text: its bytes", bytes.text === undefined && Buffer.from(bytes.data ?? "", "base64").equals(readFileSync(path.join(tree, "Resources", "NOTES", "bytes.bin"))), { size: Buffer.from(bytes.data ?? "", "base64").length });
    const spelt = await c.request("project.readFile", { path: "/firstdemo/sources/MAIN.twin" });
    check("projectread: in any letter case", lf(spelt.result?.text)?.startsWith("Module Main"), spelt.error ?? "read");
    for (const no of ["/FirstDemo/Sources/Nope.twin", "/FirstDemo/Sources"]) {
      const r = await c.request("project.readFile", { path: no });
      check("projectread: " + no + " is no file", r.error?.code === "noSuchElement" && r.error.data?.path === no, r);
    }
    const pack = (await x.files()).result.items.find((i) => i.path.includes("/Packages/") && i.type === "twin");
    const inPack = await c.request("project.readFile", { path: pack.path });
    check("projectread: a package's file", inPack.result?.text?.length > 0, { path: pack.path, size: inPack.result?.text?.length ?? inPack.error });
    const s = (await c.request("project.settings", {})).result?.settings;
    check("projectread: the Settings, an object", s?.["project.name"] === "FirstDemo" && s["project.id"] === PROJECT_ID && Array.isArray(s["project.references"]), Object.keys(s ?? {}).length);
    // many at once, each its own answer
    const names = ["Main.twin", "Form1.twin", "Plain.bas", "Thing.cls", "Form1.tbform"];
    const all = await Promise.all([...names, ...names, ...names].map((n) => read("Sources/" + n)));
    const one = await Promise.all(names.map((n) => read("Sources/" + n)));
    check("projectread: fifteen reads open at once", all.every((r, i) => r.text !== undefined && r.text === one[i % names.length].text), all.length);
    // an edit, read by a request sent in the same breath: the page has not sent it to the compiler yet
    await page.evaluate("new Promise((ok) => openEditors.openFile(fs.tree.resolvePath('twinbasic:/FirstDemo/Sources/Main.twin'), false, false, false, 1, 1, undefined, () => ok(0)))");
    let late = null;
    for (let i = 1; i <= 20 && !late; i++) {
      await page.evaluate("editor.executeEdits('check', [{ range: new monaco.Range(1, 1, 1, 1), text: \"' edit " + i + "\\n\" }]); 0");
      const r = await read("Sources/Main.twin");
      if (!r.text?.startsWith("' edit " + i + "\n") && !r.text?.startsWith("' edit " + i + "\r\n")) late = { i, got: r.text?.slice(0, 40) ?? r };
    }
    check("projectread: each of twenty edits read at once", !late, late);
    await page.evaluate("executeIdeCommand('tbProject_SaveAllChanges'); 0");
    await c.when((m) => m.event === "project.saved", 15000, "project.saved");
    check("projectread: and after the save", (await read("Sources/Main.twin")).text?.startsWith("' edit 20"));
    // asked for as the compiler goes: it waits for the next one, unsaved edits or none
    await c.request("test.killCompiler", {});
    const over = await Promise.all([read("Sources/Plain.bas", 40000), read("Sources/Main.twin", 40000), c.request("project.settings", {}, 40000)]);
    check("projectread: reads asked for as the compiler was lost are answered by the next", over[0].text?.includes("NoSuchProcedure") && over[1].text?.startsWith("' edit 20") && over[2].result?.settings?.["project.name"] === "FirstDemo", over.map((r) => r.text?.slice(0, 30) ?? r.code ?? "settings"));
    await x.settled();
    // a close with reads open: each is answered, by its text or by noProject
    await c.request("test.killCompiler", {});
    const open = [read("Sources/Plain.bas"), read("Sources/Thing.cls")];
    await page.evaluate("executeIdeCommand('tbProject_Close'); 0");
    const ends = await Promise.all(open);
    check("projectread: a close with reads open answers them", ends.every((r) => r.text !== undefined || r.code === "noProject"), ends.map((r) => r.code ?? "text"));
  });
}

async function projectModel() {
  let other;
  await onProject("projectmodel", (dir) => { other = packProject(dir, "OtherDemo"); return packProject(dir, "FirstDemo"); }, async (x) => {
    const { c, page, get, files, events, after, file } = x;
    const caps = x.hello.params?.capabilities ?? [];
    check("projectmodel: hello lists the names served, and none of the others", PROJECT_SERVED.every((n) => caps.includes(n)) && !caps.some((n) => /^(project|explorer)\./.test(n) && !PROJECT_SERVED.includes(n)) && caps.includes("projectOpens.hold") && caps.includes("ide.setProjectOpens"), caps.filter((n) => /^(project|explorer|projectOpens)/.test(n)));
    const names = (at) => JSON.stringify(events(at).map((m) => m.event));
    const first = events(0);
    check("projectmodel: opening from the command line, then opened, before ready", names(0) === '["project.opening","project.opened"]' && first[0].params.source === "commandLine" && first.every((m) => m.params.path === file) && c.lines.indexOf(first[1]) < c.lines.indexOf(x.ready), first);
    const p = await get();
    check("projectmodel: project.get", p.path === file && p.id === PROJECT_ID && p.loaded && !p.dirty && !p.closing && !p.traceMode && p.target === "win32" && p.unsavedTransactions === 0, p);
    const sameTree = async (what) => {
      const items = (await files()).result.items;
      const theirs = await page.evaluate(PAGE_TREE);
      const mine = items.map((i) => i.path).sort();
      check("projectmodel: " + what + ": project.files is the page's tree", JSON.stringify(mine) === JSON.stringify(theirs), { items: mine.length, page: theirs.length, twice: mine.filter((q, i) => mine[i + 1] === q).slice(0, 5), only: mine.filter((q) => !theirs.includes(q)).slice(0, 5), missing: theirs.filter((q) => !mine.includes(q)).slice(0, 5) });
      return items;
    };
    const items = await sameTree("as opened");
    const typeOf = (q) => items.find((i) => i.path === "/FirstDemo/" + q);
    const TYPES = { Sources: "folder", "Sources/Main.twin": "twin", "Sources/Plain.bas": "bas", "Sources/Thing.cls": "cls", "Sources/Form1.tbform": "designer", Settings: "json", "Resources/NOTES": "folder", "Resources/NOTES/note.txt": "resource", References: "folder", Packages: "folder" };
    const wrong = Object.entries(TYPES).filter(([q, t]) => typeOf(q)?.type !== t).map(([q, t]) => [q, t, typeOf(q)?.type ?? null]);
    check("projectmodel: the types, by place and name", !wrong.length && typeOf("Packages").packagesFolder === true && items.filter((i) => i.packagesFolder).length === 1 && items.some((i) => i.type === "package") && items.some((i) => i.type === "reference"), { wrong, packages: items.filter((i) => i.type === "package").map((i) => i.name) });
    const own = await files("/firstdemo/SOURCES");
    check("projectmodel: a folder's own files, in any letter case, in the project's spelling", JSON.stringify(own.result?.items.map((i) => i.path).sort()) === JSON.stringify(["Form1.tbform", "Form1.twin", "Main.twin", "Plain.bas", "Thing.cls"].map((n) => "/FirstDemo/Sources/" + n)), own);
    for (const no of ["/FirstDemo/Nope", "/FirstDemo/Sources/Main.twin"]) {
      const r = await files(no);
      check("projectmodel: " + no + " is no folder", r.error?.code === "noSuchElement" && r.error.data?.folder === no, r);
    }
    // an edit and its undo
    let at = c.lines.length;
    await page.evaluate("new Promise((ok) => openEditors.openFile(fs.tree.resolvePath('twinbasic:/FirstDemo/Sources/Main.twin'), false, false, false, 1, 1, undefined, () => ok(0)))");
    const EDIT = "editor.executeEdits('check', [{ range: new monaco.Range(1, 1, 1, 1), text: \"' edited\\n\" }]); 0";
    await page.evaluate(EDIT);
    const edited = await get();
    check("projectmodel: an edit: dirty, the version moved, no transaction", edited.dirty && edited.version > p.version && edited.unsavedTransactions === 0, edited);
    await page.evaluate("editor.trigger('check', 'undo'); 0");
    check("projectmodel: undone: not dirty, two dirtyChanged", !(await get()).dirty && JSON.stringify(events(at).map((m) => m.params)) === '[{"dirty":true},{"dirty":false}]', events(at));
    // files made, renamed, moved, deleted: each applied before the page's own callback runs
    const op = (js) => page.evaluate("new Promise((ok) => " + js.replace("CB", "(code) => ok(code)") + ")");
    const S = "/FirstDemo/Sources/";
    await op("fs.createFolder('" + S + "Sub', CB)");
    await op("fs.createFile('" + S + "Sub/New.twin', 'Module NewOne\\nEnd Module\\n', false, CB)");
    await op("fs.moveItem('" + S + "Sub/New.twin', '" + S + "Sub/Renamed.twin', CB)");
    await op("fs.moveItem('" + S + "Sub', '" + S + "Moved', CB)");
    const moved = await sameTree("a folder and a file made, renamed and moved");
    check("projectmodel: they are where they went", moved.some((i) => i.path === S + "Moved/Renamed.twin" && i.type === "twin") && !moved.some((i) => i.path.startsWith(S + "Sub")), moved.filter((i) => /Moved|Sub/.test(i.path)));
    await op("fs.deleteItem('" + S + "Moved/Renamed.twin', CB)");
    await sameTree("a file deleted");
    const five = await get();
    check("projectmodel: five transactions not saved", five.unsavedTransactions === 5 && five.dirty, five);
    at = c.lines.length;
    await page.evaluate("executeIdeCommand('tbProject_SaveAllChanges'); 0");
    const saved = await after(at, "project.saved");
    await after(at, "project.dirtyChanged");
    const clean = await get();
    check("projectmodel: saved: the event names the project, nothing unsaved", JSON.stringify(saved.params.files) === JSON.stringify([file]) && !clean.dirty && clean.unsavedTransactions === 0, { saved: saved.params, clean });
    // a restart and a crash with an edit unsaved are no open, close or change; the edit's own event is waited for, since it can come after its answer
    at = c.lines.length;
    await page.evaluate(EDIT);
    await after(at, "project.dirtyChanged");
    at = c.lines.length;
    await c.request("compiler.restart", {}, 60000);
    await x.settled();
    await c.request("test.killCompiler", {});
    await c.when((m) => m.event === "x", 1500, "").catch(() => null);
    await x.settled();
    check("projectmodel: a restart and a crash with an edit unsaved raise no project event", events(at).length === 0 && (await get()).dirty && (await get()).loaded, events(at));
    await sameTree("after them");
    // Save As: the project is the new file from then on
    at = c.lines.length;
    const copy = path.join(x.dir, "Copy.twinproj");
    await page.evaluate("new Promise((ok) => root.saveProjectAs(" + JSON.stringify(copy) + ", () => ok(0)))");
    const as = await after(at, "project.saved");
    check("projectmodel: Save As: saved and project.get name the new file, no open or close", as.params.files[0] === copy && (await get()).path === copy && !names(at).includes("opening") && !names(at).includes("closed"), { events: events(at), get: await get() });
    await page.evaluate("editor.trigger('check', 'undo'); executeIdeCommand('tbProject_SaveAllChanges'); 0");
    await c.when((m) => m.event === "x", 1500, "").catch(() => null);
    // a File > Open whose picker the client cancels, then a close
    at = c.lines.length;
    await c.request("dialog.queueAnswer", { picker: "openProject", answer: "" });
    await page.evaluate("openProject(); 0");
    await c.when((m) => m.event === "x", 700, "").catch(() => null);
    check("projectmodel: an Open that was cancelled raises nothing", events(at).length === 0, events(at));
    await page.evaluate("executeIdeCommand('tbProject_Close'); 0");
    const closed = await after(at, "project.closed");
    const none = await get();
    const rows = (await c.request("problems.get", {})).result;
    check("projectmodel: closed: the event names it; no path, id or tree; the problems emptied", closed.params.path === copy && none.path === null && none.id === null && !none.loaded && rows.rows.length === 0 && (await files()).error?.code === "noProject" && (await c.request("ide.get", {})).result.project === null, { closed: closed.params, none, rows: rows.rows.length });
    // the page's lists: a recent project, and one over an open project from the start page
    for (const [source, list, target, before] of [["recent", "showRecentProjects", other, []], ["startPage", "", file, ["project.closed"]]]) {
      at = c.lines.length;
      await page.evaluate("showFrontPageDialog(" + list + "); hideModalDialog(); frontPageOpenProject({ projectPath: " + JSON.stringify(target) + " }); 0");
      const opened = await after(at, "project.opened", 60000);
      const opening = events(at).find((m) => m.event === "project.opening");
      check("projectmodel: an open from " + source, names(at) === JSON.stringify([...before, "project.opening", "project.opened"]) && opening.params.source === source && opening.params.path === target && opened.params.path === target && (await get()).path === target && (await get()).loaded, events(at));
      await x.settled();
      await sameTree("opened from " + source);
    }
    check("projectmodel: the id is the open project's", (await get()).id === PROJECT_ID, await get());
  });
  await onProject("projectfolder", (dir) => projectTree(dir, "FolderDemo"), async (x) => {
    const p = await x.get();
    const first = x.events(0);
    check("projectfolder: project.get, the events and ready name the folder given", p.path === x.file && p.loaded && first.length === 2 && first.every((m) => m.params.path === x.file) && x.ready.params.project === x.file && (await x.c.request("ide.get", {})).result.project === x.file, { p, first, ready: x.ready.params.project });
    const items = (await x.files("/FolderDemo/Sources")).result.items;
    check("projectfolder: its files", items.length === 5, items);
  });
  // no project on the command line: one opened later is saved as any other
  let later;
  await onProject("projectnone", (dir) => { later = packProject(dir, "LaterDemo"); return null; }, async (x) => {
    const { c, page, get } = x;
    const none = await get();
    check("projectnone: no project", x.ready.params.project === null && none.path === null && !none.loaded && x.events(0).length === 0, { ready: x.ready.params.project, none });
    // the page's own start page, which comes some seconds after ready (a splash is shown first)
    const there = await page.evaluate("new Promise((ok) => { let n = 0; const look = () => { if (document.getElementById('fp2root')) ok(true); else if (++n > 130) ok(false); else setTimeout(look, 100); }; look(); })");
    check("projectnone: the page shows its start page", there === true, there);
    let at = c.lines.length;
    await page.evaluate("frontPageOpenProject({ projectPath: " + JSON.stringify(later) + " }); 0");
    await x.after(at, "project.opened", 60000);
    const opening = x.events(at).find((m) => m.event === "project.opening");
    check("projectnone: its open is from startPage", opening?.params.source === "startPage" && opening.params.path === later, x.events(at));
    await x.settled();
    await page.evaluate("new Promise((ok) => openEditors.openFile(fs.tree.resolvePath('twinbasic:/LaterDemo/Sources/Main.twin'), false, false, false, 1, 1, undefined, () => ok(0)))");
    await page.evaluate("editor.executeEdits('check', [{ range: new monaco.Range(1, 1, 1, 1), text: \"' edited\\n\" }]); 0");
    at = c.lines.length;
    await page.evaluate("executeIdeCommand('tbProject_SaveAllChanges'); 0");
    const saved = await x.after(at, "project.saved", 15000);
    check("projectnone: a project opened later raises project.saved", JSON.stringify(saved.params.files) === JSON.stringify([later]), saved.params);
  });
}

// project.open, close and saveAll (contract 74, plan/PLAN-project-open.md, step 2)
const EDIT_AT = (path) => "new Promise((ok) => openEditors.openFile(fs.tree.resolvePath('twinbasic:" + path + "'), false, false, false, 1, 1, undefined, () => ok(0)))";
const EDIT_LINE = (text) => "editor.executeEdits('check', [{ range: new monaco.Range(1, 1, 1, 1), text: \"' " + text + "\\n\" }]); 0";
const refusedWith = (r, text) => r.error?.code === "refused" && r.error.message.includes(text);
// the save prompt of a request under way, answered by a button's caption (contract 78): the box and dialog.answer's answer
async function answerPrompt(c, button) {
  const w = await c.request("dialog.wait", { kind: "messageBox", timeout: 20000 }, 25000);
  if (!w.result) throw new Error("no save prompt: " + JSON.stringify(w));
  const box = w.result.dialog;
  return { box, answer: await c.request("dialog.answer", { handle: box.handle, button }) };
}
// a file held open with no sharing by another process, until the function it gives is called
async function holdFile(file) {
  const c = spawn("powershell.exe", ["-NoProfile", "-Command", "$f = [IO.File]::Open($env:HOLD_FILE, 'Open', 'ReadWrite', 'None'); 'held'; [Console]::In.ReadLine() | Out-Null; $f.Close()"], { windowsHide: true, env: { ...process.env, HOLD_FILE: file }, stdio: ["pipe", "pipe", "inherit"] });
  await within(new Promise((ok) => c.stdout.on("data", (d) => { if (String(d).includes("held")) ok(); })), 15000, "the holder");
  return async () => { const end = new Promise((ok) => c.on("close", ok)); c.stdin.end("\n"); await end; };
}
// Main.twin as the project file on disk has it
function onDisk(file, dir) {
  const out = path.join(dir, "out-" + randomUUID().slice(0, 8));
  const r = spawnSync(exe, ["export", file, out], { encoding: "utf8", windowsHide: true });
  if (r.status !== 0 && r.status !== 6) throw new Error("tblaunch export exited " + r.status + ": " + r.stdout + r.stderr);
  return readFileSync(path.join(out, "Sources", "Main.twin"), "utf8");
}
function packAware(dir, name, aware) {
  const tree = projectTree(dir, name);
  const s = path.join(tree, "Settings");
  writeFileSync(s, JSON.stringify({ ...JSON.parse(readFileSync(s, "utf8")), "project.depAware": aware, "project.largeAddressAware": aware }, null, "\t"));
  const file = path.join(dir, name + ".twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) throw new Error("tblaunch import exited " + imp.status);
  return file;
}
async function projectOpen() {
  let other, junk, plain;
  const given = (dir) => {
    other = packAware(dir, "OtherDemo", true);
    plain = packAware(dir, "PlainDemo", false);
    junk = path.join(dir, "Junk.twinproj");
    writeFileSync(junk, "this is no project\r\n".repeat(50));
    return packAware(dir, "FirstDemo", true);
  };
  await onProject("projectopen", given, async (x) => {
    const { c, page, get, events, file } = x;
    const say = (n, ok, d) => check("projectopen: " + n, ok, d);
    const open = (p, params = {}) => c.request("project.open", { path: p, ...params }, 60000);
    const close = (params = {}) => c.request("project.close", params, 60000);
    const names = (at) => events(at).map((m) => m.event.slice(8));
    const still = async (p) => { const g = await get(); return g.loaded && g.path === p; };
    const unlocked = async () => (await c.request("wait.idle", { for: ["unlocked"], timeout: 5000 }, 10000)).result?.idle === true;
    // an answer {}, after its event
    const answered = (r, at, event) => JSON.stringify(r.result) === "{}" && c.lines.findIndex((m, i) => i >= at && m.event === event) < c.lines.indexOf(r) && c.lines.some((m, i) => i >= at && m.event === event);
    let at = c.lines.length;
    const missing = path.join(x.dir, "Nope.twinproj");
    let r = await open(missing);
    say("no such file: refused", refusedWith(r, "no such file") && r.error.message.includes(missing), r);
    r = await open(x.dir);
    say("a folder that is no project's: refused", refusedWith(r, "not a project folder"), r);
    const release = await holdFile(other);
    r = await open(other);
    say("a file held by another process: refused, as what it is", refusedWith(r, "error 32"), r);
    await release();
    say("each with nothing changed", events(at).length === 0 && await still(file), events(at));
    at = c.lines.length;
    r = await open(other);
    say("over a project with nothing unsaved: closed, opening from api, opened, then the answer", answered(r, at, "project.opened") && JSON.stringify(names(at)) === '["closed","opening","opened"]' && events(at)[1].params.source === "api" && events(at)[1].params.path === other && await still(other), { r, events: events(at) });
    await x.settled();
    await page.evaluate(EDIT_AT("/OtherDemo/Sources/Main.twin"));
    await page.evaluate(EDIT_LINE("dropped"));
    at = c.lines.length;
    let prompted = open(file);
    await answerPrompt(c, "Cancel");
    r = await prompted;
    say("over unsaved changes, its save prompt cancelled: refused", refusedWith(r, "cancelled"), r);
    prompted = close();
    await answerPrompt(c, "Cancel");
    r = await prompted;
    say("a close of them with no discard, its prompt cancelled: refused", refusedWith(r, "cancelled"), r);
    say("both with no box, no event, and the change still there", events(at).length === 0 && (await get()).dirty && await unlocked(), events(at));
    const before = readFileSync(other);
    r = await close({ discard: true });
    say("discard true: closed, then the answer", answered(r, at, "project.closed") && (await get()).path === null, { r, events: events(at) });
    say("and the file on disk as it was", readFileSync(other).equals(before));
    r = await close();
    say("a close of none: noProject", r.error?.code === "noProject", r);
    at = c.lines.length;
    r = await open(junk);
    say("a file that is no project: refused with the page's reason", refusedWith(r, "ERROR_BAD_FILE_FORMAT") && !/recently/.test(r.error.message), r);
    say("which leaves none open, and no box", (await get()).path === null && JSON.stringify(names(at)) === '["opening","closed"]' && await unlocked(), names(at));
    await page.evaluate("showFrontPageDialog(); 0");
    at = c.lines.length;
    r = await open(file);
    await x.settled();
    say("with the start page up: opened, and the page's box gone", answered(r, at, "project.opened") && JSON.stringify(names(at)) === '["opening","opened"]' && await page.evaluate("modalDialogs.length") === 0, { r, names: names(at) });
    // the page reloads a project whose compiler was started for other settings; under --no-update-recent-files it does not
    // say which project comes next, so the hook does
    await page.evaluate("window.__loads = 0; { const p = Object.getPrototypeOf(root), f = p.loadProjectNow; p.loadProjectNow = function () { window.__loads++; return f.apply(this, arguments); }; } 0");
    at = c.lines.length;
    r = await open(plain);
    await x.settled();
    say("another DEP and large address setting: one load, one open", answered(r, at, "project.opened") && JSON.stringify(names(at)) === '["closed","opening","opened"]' && await page.evaluate("window.__loads") === 1, { r, names: names(at), loads: await page.evaluate("window.__loads") });
    // and when the page does load it twice, a client is told of one open
    await page.evaluate("window.__loads = 0; window.__host = hostAppObject; hostAppObject = new Proxy(hostAppObject, { get: (t, k) => k === 'AutomationView' ? (s) => String(s).startsWith('{\"next\"') ? 0 : t.AutomationView(s) : typeof t[k] === 'function' ? (...a) => t[k](...a) : t[k] }); 0");
    at = c.lines.length;
    r = await open(other);
    await page.evaluate("hostAppObject = window.__host; 0");
    await x.settled();
    say("a project the page loads twice: one open all the same", answered(r, at, "project.opened") && JSON.stringify(names(at)) === '["closed","opening","opened"]' && await page.evaluate("window.__loads") === 2 && await still(other), { r, names: names(at), loads: await page.evaluate("window.__loads") });
    // while the compiler restarts: the page breaks when it is closed then
    const RESTART = "executeIdeCommand('tbCompiler_Restart'); 0";
    await page.evaluate(RESTART);
    r = await close({ timeout: 150 });
    say("a close in a restart, with no time for it: timeout", r.error?.code === "timeout", r);
    await x.settled();
    await c.when((m) => m.event === "x", 1000, "").catch(() => null);
    say("which closes nothing later", await still(other));
    at = c.lines.length;
    await page.evaluate(RESTART);
    r = await close();
    await c.when((m) => m.event === "x", 2500, "").catch(() => null);
    say("a close in a restart waits for it, and holds", answered(r, at, "project.closed") && JSON.stringify(names(at)) === '["closed"]' && (await get()).path === null && await unlocked() && await page.evaluate("!context.projectLoaded.value && !isClosingProject"), { r, names: names(at) });
    r = await open(file);
    await x.settled();
    await c.request("test.killCompiler", {});
    at = c.lines.length;
    r = await open(other);
    say("an open as the compiler is lost", answered(r, at, "project.opened") && JSON.stringify(names(at)) === '["closed","opening","opened"]' && await still(other), { r, names: names(at) });
    await x.settled();
    // Safe Mode's box stands over the page
    await c.request("compiler.setTarget", { target: "nocompile" }, 60000);
    const boxes = await page.evaluate("modalDialogs.length");
    at = c.lines.length;
    r = await close();
    say("in Safe Mode, its box up: closed", boxes > 0 && answered(r, at, "project.closed") && (await get()).path === null && await unlocked(), { boxes, r });
  }, { args: ["--no-update-recent-files"] });
}
async function projectSave() {
  await onProject("projectsave", (dir) => packProject(dir, "FirstDemo"), async (x) => {
    const { c, page, get, events, file, dir } = x;
    const say = (n, ok, d) => check("projectsave: " + n, ok, d);
    const save = () => c.request("project.saveAll", {}, 60000);
    const names = (at) => JSON.stringify(events(at).map((m) => m.event.slice(8)));
    const edit = async (text) => { await page.evaluate(EDIT_LINE(text)); if (!(await get()).dirty) throw new Error("not dirty after an edit"); };
    const unlocked = async () => (await c.request("wait.idle", { for: ["unlocked"], timeout: 5000 }, 10000)).result?.idle === true;
    await page.evaluate(EDIT_AT("/FirstDemo/Sources/Main.twin"));
    let at = c.lines.length;
    await edit("one");
    let r = await save();
    const saved = c.lines.findIndex((m, i) => i >= at && m.event === "project.saved");
    say("saveAll: project.saved, then the answer; on disk, not dirty", JSON.stringify(r.result) === "{}" && saved > 0 && saved < c.lines.indexOf(r) && onDisk(file, dir).startsWith("' one") && !(await get()).dirty, { r, names: names(at) });
    r = await save();
    say("with nothing to save: {}", JSON.stringify(r.result) === "{}", r);
    await edit("two");
    // a dialog left up: a request waits for it until its time is out, and the next is not refused as busy
    await page.evaluate("showModalDialog(createDOMElement(undefined, 'div', 'simpleMsgBox', 'a dialog of the check'), [{ caption: 'OK', onclick: hideModalDialog, isDefaultCancelAction: true }]); 0");
    at = c.lines.length;
    const waits = [];
    for (const [m, params] of [["project.saveAll", { timeout: 300 }], ["project.close", { discard: true, timeout: 300 }]]) {
      waits.push((await c.request(m, params, 10000)).error?.code);
      await c.when((l) => l.event === "x", 1000, "").catch(() => null);
    }
    const boxes = await page.evaluate("modalDialogs.length");
    await page.evaluate("hideModalDialog(); 0");
    await c.when((l) => l.event === "x", 700, "").catch(() => null);
    say("with a dialog up: each times out, leaves the dialog, and does nothing once it is gone", JSON.stringify(waits) === '["timeout","timeout"]' && boxes === 1 && events(at).length === 0 && (await get()).dirty, { waits, boxes, events: events(at) });
    chmodSync(file, 0o444);
    r = await save();
    const closing = await c.request("project.close", { discard: false }, 60000);
    chmodSync(file, 0o666);
    say("a read-only file: refused, with Windows' reason", refusedWith(r, "ERROR_ACCESS_DENIED"), r);
    say("and so is a close that saves, which leaves it open", refusedWith(closing, "ERROR_ACCESS_DENIED") && (await get()).loaded && (await get()).dirty && await unlocked(), closing);
    const release = await holdFile(file);
    r = await save();
    await release();
    say("a file held by another process: refused", refusedWith(r, "ERROR_SHARING_VIOLATION"), r);
    r = await save();
    say("and saved once it is free", JSON.stringify(r.result) === "{}" && onDisk(file, dir).startsWith("' two"), r);
    // the compiler lost with the save's answer under way
    await edit("three");
    await c.request("subscribe", { events: ["project.*", "test.*"] });
    await c.request("test.holdResponse", { channel: "fs", method: "SaveProject", count: 1 });
    const pending = save();
    await c.event("test.responseHeld", 15000);
    const lostAt = Date.now();
    await page.evaluate("hostAppObject.Shell('taskkill /PID ' + root.compilerProcessId + ' /F', 0); 0");
    r = await pending;
    say("the compiler lost meanwhile: compilerDown, within seconds", r.error?.code === "compilerDown" && Date.now() - lostAt < 5000, { r, ms: Date.now() - lostAt });
    // down until the page has started the next one, for which wait.idle does not wait
    await c.when((m) => m.event === "x", 1500, "").catch(() => null);
    await x.settled();
    r = await save();
    say("and the next compiler saves", JSON.stringify(r.result) === "{}" && onDisk(file, dir).startsWith("' three"), r);
    at = c.lines.length;
    await c.when((m) => m.event === "x", Math.max(0, 22000 - (Date.now() - lostAt)), "").catch(() => null);
    say("the page's own time-out does not come up over it", await page.evaluate("modalDialogs.length") === 0 && await unlocked());
    await edit("four");
    r = await c.request("project.close", { discard: false }, 60000);
    say("close with discard false: saved, closed, and then the answer", JSON.stringify(r.result) === "{}" && names(at).endsWith('"closed"]') && names(at).includes('"saved"') && c.lines.findIndex((m, i) => i >= at && m.event === "project.closed") < c.lines.indexOf(r) && onDisk(file, dir).startsWith("' four"), { r, names: names(at) });
    r = await save();
    say("saveAll of none: noProject", r.error?.code === "noProject", r);
  });
  // a project folder, written back, and then changed by something else
  await onProject("projectsavefolder", (dir) => projectTree(dir, "FolderDemo"), async (x) => {
    const { c, page } = x;
    const main = path.join(x.file, "Sources", "Main.twin");
    await page.evaluate(EDIT_AT("/FolderDemo/Sources/Main.twin"));
    await page.evaluate(EDIT_LINE("one"));
    let r = await c.request("project.saveAll", {}, 60000);
    check("projectsave: a folder: written back when the answer comes", JSON.stringify(r.result) === "{}" && readFileSync(main, "utf8").startsWith("' one"), r);
    writeFileSync(main, "' outside\r\n" + readFileSync(main, "utf8"));
    await page.evaluate(EDIT_LINE("two"));
    r = await c.request("project.saveAll", {}, 60000);
    check("projectsave: a folder changed by something else: refused, and not written", refusedWith(r, "changed by something else") && readFileSync(main, "utf8").startsWith("' outside"), r);
  }, { args: ["--export"], exit: 9 });
}

// project folders opened by request (contract 74, plan/PLAN-project-open.md, step 3), one after another
async function projectTrees() {
  let a, b;
  const say = (n, ok, d) => check("projecttree: " + n, ok, d);
  const work = (x) => { const t = path.join(x.dir, "profile", "tblaunch", "trees"); return existsSync(t) ? readdirSync(t) : []; };
  const names = (x, at) => JSON.stringify(x.events(at).map((m) => m.event.slice(8) + (m.params.path ? " " + path.basename(m.params.path) : "")));
  const open = (x, p) => x.c.request("project.open", { path: p }, 60000);
  const main = (tree) => path.join(tree, "Sources", "Main.twin");
  const held = async (x, tree) => (await x.c.request("project.readFile", { path: "/" + path.basename(tree) + "/Sources/Main.twin" })).result?.text;
  const edit = async (x, tree, text) => { await x.page.evaluate(EDIT_AT("/" + path.basename(tree) + "/Sources/Main.twin")); await x.page.evaluate(EDIT_LINE(text)); };
  // another run on the folder: whether it gets it, by ready or by exiting
  const other = async (tag, tree) => {
    const s = await start(tag + "-" + path.basename(exe, ".exe"), [tree]);
    const c = await connect(s.name, s.run);
    await c.event("hello", 10000);
    // a refusal follows hello at once and closes the pipe, and a line sent into that would lose it
    let m = await c.event("exiting", 1500).catch(() => null);
    if (!m) {
      await c.request("configure", {});
      m = await c.event("ready", 60000);
    }
    return { m, end: async () => { if (m.event === "ready") await c.request("quit", { code: 0 }); await within(s.run.exited, 15000, "the other run's end"); } };
  };
  await onProject("projecttree", (dir) => { a = projectTree(dir, "TreeA"); b = projectTree(dir, "TreeB"); return null; }, async (x) => {
    const { c, page, get } = x;
    let at = c.lines.length;
    let r = await open(x, a);
    let g = await get();
    say("--export with no folder is taken, and a folder opens: opening and opened name it", JSON.stringify(r.result) === "{}" && names(x, at) === '["opening TreeA","opened TreeA"]' && g.path === a && g.loaded && work(x).length === 1, { r, names: names(x, at), path: g.path, work: work(x) });
    await x.settled();
    const second = await other("projecttree-second", a);
    say("another run is refused the folder", second.m.event === "exiting" && /another tblaunch ide has/.test(second.m.params.message ?? ""), second.m);
    await second.end();
    await edit(x, a, "one");
    r = await c.request("project.saveAll", {}, 60000);
    say("a save is written into it", JSON.stringify(r.result) === "{}" && readFileSync(main(a), "utf8").startsWith("' one"), r);
    at = c.lines.length;
    r = await open(x, b);
    say("a second folder over it: closed, opening, opened", JSON.stringify(r.result) === "{}" && names(x, at) === '["closed TreeA","opening TreeB","opened TreeB"]' && (await get()).path === b && work(x).length === 1, { r, names: names(x, at), work: work(x) });
    await x.settled();
    const third = await other("projecttree-third", a);
    say("the first is free for another run", third.m.event === "ready" && third.m.params.project === a, third.m);
    at = c.lines.length;
    r = await open(x, a);
    say("and refused here while that run has it, with nothing closed", refusedWith(r, "another tblaunch ide has") && x.events(at).length === 0 && (await get()).path === b, r);
    await third.end();
    writeFileSync(main(a), "' outside\r\n" + readFileSync(main(a), "utf8"));
    r = await open(x, a);
    say("opened again: as it is on disk now", JSON.stringify(r.result) === "{}" && (await held(x, a))?.startsWith("' outside"), r);
    await x.settled();
    // changed by something else under the IDE: kept beside, and refused later in this run too; the other folder is not touched by it
    writeFileSync(main(a), "' again\r\n" + readFileSync(main(a), "utf8"));
    await edit(x, a, "two");
    r = await c.request("project.saveAll", {}, 60000);
    say("changed by something else: the save refused", refusedWith(r, "changed by something else"), r);
    r = await c.request("project.close", {}, 60000);
    r = await open(x, a);
    say("and the folder refused while its conflict is kept", refusedWith(r, "conflict") && (await get()).path === null, r);
    r = await open(x, b);
    await x.settled();
    await edit(x, b, "three");
    const s = await c.request("project.saveAll", {}, 60000);
    say("another folder is still written", JSON.stringify([r.result, s.result]) === "[{},{}]" && readFileSync(main(b), "utf8").startsWith("' three") && readFileSync(main(a), "utf8").startsWith("' again"), { r, s });
    // the page asks the host to add each project it loads to the recent ones; not a work folder's, but a file's
    const plain = packProject(x.dir, "FirstDemo");
    r = await open(x, plain);
    const added = readFileSync(path.join(x.dir, "ide.log"), "utf8").split(/\r?\n/).filter((l) => l.includes("AddRecentsList:"));
    say("no work folder goes in the recent list, and a file opened by request does", r.result && added.length === 1 && added[0].includes("FirstDemo.twinproj"), added);
  }, { args: ["--export"], exit: 9 });
  // no --export, from a project file, and the command line's own folder closed and opened again by the path project.get gave
  let file;
  await onProject("projecttreeplain", (dir) => { a = projectTree(dir, "TreeA"); file = packProject(dir, "FirstDemo"); return a; }, async (x) => {
    const { c, get } = x;
    const was = readFileSync(main(a), "utf8");
    const given = (await get()).path;
    let r = await c.request("project.close", {}, 60000);
    const shut = await get();
    r = await open(x, given);
    say("the command line's folder, closed and opened again", shut.path === null && JSON.stringify(r.result) === "{}" && (await get()).path === a, r);
    await x.settled();
    await edit(x, a, "kept");
    r = await c.request("project.saveAll", {}, 60000);
    const staged = path.join(x.dir, "profile", "tblaunch", "trees", work(x)[0], "staged", "Sources", "Main.twin");
    say("without --export: the save is in staged, and the folder as it was", JSON.stringify(r.result) === "{}" && readFileSync(main(a), "utf8") === was && readFileSync(staged, "utf8").startsWith("' kept"), r);
    const at = c.lines.length;
    r = await open(x, file);
    say("a file over a folder", JSON.stringify(r.result) === "{}" && names(x, at) === '["closed TreeA","opening FirstDemo.twinproj","opened FirstDemo.twinproj"]' && (await get()).path === file, { r, names: names(x, at) });
  });
}

// The hold of opens (contract 77, plan/PLAN-project-hold.md)
const HOLD = { projectOpens: "hold" };
const pause = (c, ms) => c.when((m) => m.event === "x", ms, "").catch(() => null);
const sayStart = (n, ok, d) => check("holdstart: " + n, ok, d);
const isEmpty = (r) => JSON.stringify(r.result) === "{}";
const compilersIn = (log) => readFileSync(log, "utf8").split(/\r?\n/).filter((l) => /call (CreateCompilerInstance|StartCompiler)/.test(l)).length;
const namesOf = (lines) => JSON.stringify(lines.filter((m) => /^project\./.test(m.event ?? "")).map((m) => m.event.slice(8)));
// a command line's project that cannot be loaded: 76.0 and before never gave ready for one
const holdJunk = () => onProject("holdjunk", (dir) => { const f = path.join(dir, "Junk.twinproj"); writeFileSync(f, "this is no project\r\n".repeat(50)); return f; }, async (x) => {
  const { c, page, get } = x;
  sayStart("a project that cannot be loaded, not held: ready with none", x.ready.params.project === null && (await get()).path === null, x.ready.params);
  sayStart("opening and closed before it", namesOf(c.lines.slice(0, c.lines.indexOf(x.ready))) === '["opening","closed"]', namesOf(c.lines));
  const idle = await c.request("wait.idle", { for: ["io", "unlocked"], timeout: 5000 }, 10000);
  sayStart("its box is not left up, and io holds", idle.result?.idle === true && await page.evaluate("modalDialogs.length") === 0, idle);
  const good = packProject(x.dir, "FirstDemo");
  const r = await c.request("project.open", { path: good }, 60000);
  sayStart("and another opens", isEmpty(r) && (await get()).path === good, r);
});
// the command line's open: let go, cancelled before it is held, a folder's cancelled, one that fails, and the client gone
async function holdStart() {
  const runs = [
    () => onProject("holdgo", (dir) => packProject(dir, "FirstDemo"), async (x) => {
      const opened = x.c.lines.findIndex((m) => m.event === "project.opened");
      sayStart("let go: opened, and then ready names it", opened > 0 && opened < x.c.lines.indexOf(x.ready) && x.ready.params.project === x.file && (await x.get()).loaded, x.ready.params);
    }, { configure: HOLD, before: async (c, { file, log, configured }) => {
      sayStart("configure applies projectOpens", JSON.stringify(configured.result?.applied) === '["projectOpens"]', configured);
      const m = await c.event("project.opening", 30000);
      sayStart("the command line's project is held", m.params.source === "commandLine" && m.params.path === file, m.params);
      await pause(c, 1500);
      const view = await c.request("ide.get", {});
      sayStart("ready waits, and no compiler is started", view.result?.ready === false && view.result.project === null && !c.lines.some((l) => l.event === "ready") && compilersIn(log) === 0, view);
      const r = await c.request("project.proceed", {});
      sayStart("project.proceed is answered", isEmpty(r), r);
    } }),
    () => onProject("holdcancel", (dir) => packProject(dir, "FirstDemo"), async (x) => {
      const { c, page, get } = x;
      const g = await get();
      sayStart("cancelled by a request sent before it was held: ready with no project", x.ready.params.project === null && g.path === null && !g.loaded, { ready: x.ready.params, g });
      const io = await c.request("wait.idle", { for: ["io"], timeout: 5000 }, 10000);
      sayStart("io holds, and no compiler was started", io.result?.idle === true && compilersIn(x.log) === 0, io);
      await pause(c, 4500);
      sayStart("the start page comes up, as with no project", await page.evaluate("modalDialogs.length === 1 && !!document.querySelector('.frontPageXButton, .fp2-root, [class*=frontPage], [class*=fp2]')"), await page.evaluate("modalDialogs.map((d) => d.innerText.slice(0, 60))"));
      sayStart("no event but the opening", namesOf(c.lines) === '["opening"]', namesOf(c.lines));
      const none = await c.request("project.cancel", {});
      sayStart("with none held: refused", refusedWith(none, "no open is held"), none);
      const opening = c.request("project.open", { path: x.file }, 60000);
      await c.when((m) => m.event === "project.opening" && m.params.source === "api", 20000, "the api's opening");
      const go = await c.request("project.proceed", {});
      const r = await opening;
      sayStart("the same project opens by request after it", isEmpty(go) && isEmpty(r) && (await get()).path === x.file, { go, r });
    }, { configure: HOLD, before: async (c) => {
      const r = await c.request("project.cancel", { timeout: 60000 }, 60000);
      sayStart("project.cancel waits for the open", isEmpty(r), r);
    } }),
    () => onProject("holdfolder", (dir) => projectTree(dir, "TreeA"), async (x) => {
      const { c, get } = x;
      sayStart("a folder cancelled: ready with no project", x.ready.params.project === null && (await get()).path === null, x.ready.params);
      const s = await start("holdfolder-other-" + path.basename(exe, ".exe"), [x.file]);
      const o = await connect(s.name, s.run);
      await o.event("hello", 10000);
      const refused = await o.event("exiting", 1500).catch(() => null);
      if (!refused) {
        await o.request("configure", {});
        const ready = await o.event("ready", 60000);
        sayStart("another run gets the folder", ready.params.project === x.file, ready.params);
        await o.request("quit", { code: 0 });
      } else sayStart("another run gets the folder", false, refused);
      await within(s.run.exited, 15000, "the other run's end");
      const again = c.request("project.open", { path: x.file }, 60000);
      const m = await c.when((l) => l.event === "project.opening" && l.params.source === "api", 20000, "the api's opening");
      const go = await c.request("project.proceed", {});
      const r = await again;
      sayStart("and it opens here after that, named as the folder", m.params.path === x.file && isEmpty(go) && isEmpty(r) && (await get()).path === x.file, { m: m.params, go, r });
    }, { configure: HOLD, before: async (c, { file }) => {
      const m = await c.event("project.opening", 30000);
      sayStart("a folder is held, named as given", m.params.path === file, m.params);
      const r = await c.request("project.cancel", {});
      sayStart("and cancelled", isEmpty(r), r);
    } }),
    holdJunk,
    async () => {
      const caseName = "holdgone-" + path.basename(exe, ".exe");
      const dir = path.join(OUT, caseName);
      mkdirSync(dir, { recursive: true });
      const log = path.join(dir, "ide.log");
      const { run, name } = await start(caseName, [packProject(dir, "FirstDemo"), "--log", log]);
      try {
        const c = await connect(name, run);
        await c.event("hello", 10000);
        await c.request("configure", { ...HOLD, onDisconnect: "stay" });
        await c.request("subscribe", { events: ["project.*"] });
        await c.event("project.opening", 30000);
        c.close();
        let seen = false;
        for (let i = 0; i < 100 && !seen; i++) { await sleep(200); seen = readFileSync(log, "utf8").includes("automation: project.opened"); }
        sayStart("the client gone, under stay: the open goes on", seen);
      } catch (e) {
        sayStart("the client gone ran", false, e.message);
      }
      run.launcher.kill();
      await run.exited;
    },
  ];
  await Promise.all(runs.map((f) => f()));
}
// opens held after the start: by request, from the menu's and the start page's calls, a second one, and what the page does meanwhile
async function projectHold() {
  let other;
  await onProject("projecthold", (dir) => { other = packProject(dir, "SecondDemo"); return packProject(dir, "FirstDemo"); }, async (x) => {
    const { c, page, get, events, after, file } = x;
    const say = (n, ok, d) => check("projecthold: " + n, ok, d);
    const names = (at) => namesOf(c.lines.slice(at));
    const proceed = () => c.request("project.proceed", {});
    const cancel = () => c.request("project.cancel", {});
    const menu = (p) => page.evaluate("closeProjectSafely(() => root.loadProject(" + JSON.stringify(p) + ")); 0");
    const projects = () => page.evaluate("Object.keys(fs.tree.rootFolder.entries || {}).length");
    say("hello lists the hold", ["ide.setProjectOpens", "project.proceed", "project.cancel", "projectOpens.hold"].every((n) => JSON.stringify(x.hello.params).includes('"' + n + '"')));
    let r = await c.request("ide.setProjectOpens", { projectOpens: "hold" });
    say("ide.setProjectOpens hold", isEmpty(r), r);
    let at = c.lines.length;
    let opening = c.request("project.open", { path: other }, 60000);
    let m = await after(at, "project.opening");
    let g = await get();
    const compilers = compilersIn(x.log);
    say("project.open over a project: closed, and held", names(at) === '["closed","opening"]' && m.params.source === "api" && m.params.path === other && g.path === null && !g.loaded, { names: names(at), g });
    await page.evaluate("executeIdeCommand('tbCompiler_Restart'); 0");
    await page.evaluate("executeIdeCommand('tbBuild_SwitchToWin64'); executeIdeCommand('tbBuild_SwitchToWin32'); 0");
    await pause(c, 1500);
    say("a restart and a change of target meanwhile: no event, no compiler", names(at) === '["closed","opening"]' && compilersIn(x.log) === compilers, { names: names(at) });
    r = await proceed();
    let o = await opening;
    say("let go: opened, then the answer", isEmpty(r) && isEmpty(o) && names(at) === '["closed","opening","opened"]' && c.lines.findIndex((l, i) => i >= at && l.event === "project.opened") < c.lines.indexOf(o) && (await get()).path === other, { r, o, names: names(at) });
    await x.settled();
    at = c.lines.length;
    opening = c.request("project.open", { path: file }, 60000);
    await after(at, "project.opening");
    r = await cancel();
    o = await opening;
    await pause(c, 1500);
    g = await get();
    say("cancelled: project.open refused, and no event of it", isEmpty(r) && refusedWith(o, "cancelled") && names(at) === '["closed","opening"]' && g.path === null && !g.loaded, { r, o, names: names(at) });
    say("an empty IDE, not locked", await page.evaluate("modalDialogs.length === 0 && lockUICount === 0"));
    r = await proceed();
    say("nothing held then: refused", refusedWith(r, "no open is held"), r);
    // a second open while one is held
    at = c.lines.length;
    await menu(file);
    m = await after(at, "project.opening");
    await menu(other);
    await pause(c, 1000);
    say("from the menu's call, and a second is not told of yet", m.params.source === "menu" && names(at) === '["opening"]', { m: m.params, names: names(at) });
    let from = c.lines.length;
    await cancel();
    m = await after(from, "project.opening");
    say("the first cancelled: the second is held", m.params.path === other, m.params);
    await proceed();
    await after(from, "project.opened");
    await x.settled();
    say("and let go", (await get()).path === other && await projects() === 1, names(at));
    at = c.lines.length;
    await menu(file);
    await after(at, "project.opening");
    await menu(other);
    from = c.lines.length;
    await proceed();
    m = await after(from, "project.opening");
    say("the first let go: opened, then closed for the second", names(at) === '["closed","opening","opened","closed","opening"]' && m.params.path === other, names(at));
    await proceed();
    await c.when((l) => l.event === "project.opened" && c.lines.indexOf(l) > c.lines.indexOf(m), 30000, "the second's opened");
    await x.settled();
    say("one project in the end", (await get()).path === other && await projects() === 1, { projects: await projects(), names: names(at) });
    // the start page's
    await page.evaluate("showFrontPageDialog(); 0");
    at = c.lines.length;
    await page.evaluate("frontPageOpenProject({ projectPath: " + JSON.stringify(file) + " }); 0");
    m = await after(at, "project.opening");
    await cancel();
    await pause(c, 500);
    say("from the start page, cancelled: no box left", m.params.source === "startPage" && await page.evaluate("modalDialogs.length") === 0 && (await get()).path === null, m.params);
    // the request's time out while it is held
    at = c.lines.length;
    o = await c.request("project.open", { path: file, timeout: 1500 }, 20000);
    r = await c.request("project.open", { path: other }, 20000);
    say("held past its time: timeout, and other actions busy", o.error?.code === "timeout" && r.error?.code === "busy" && names(at) === '["opening"]', { o, r, names: names(at) });
    await proceed();
    await after(at, "project.opened");
    await x.settled();
    say("its answer still counts", (await get()).path === file, names(at));
    r = await c.request("ide.setProjectOpens", { projectOpens: "honour" });
    at = c.lines.length;
    o = await c.request("project.open", { path: other }, 60000);
    say("honour again: an open goes by itself", isEmpty(r) && isEmpty(o) && names(at) === '["closed","opening","opened"]', { r, o, names: names(at) });
  });
}

// The dialog domain (contract 78, plan/PLAN-commands-boxes.md): the page's own boxes and its notifications
async function boxesCase() {
  await onProject("boxes", (dir) => packProject(dir, "FirstDemo"), async (x) => {
    const { c, page } = x;
    const say = (n, ok, d) => check("boxes: " + n, ok, d);
    const caps = x.hello.params?.capabilities ?? [];
    const list = async () => (await c.request("dialog.list", {})).result.dialogs;
    const after = (at, event) => x.after(at, event, 15000);
    say("hello lists the domain", ["dialog.setField", "dialog.list", "dialog.wait", "dialog.answer", "dialog.close", "dialog.queueAnswer", "dialog.opened", "dialog.closed", "notification.list", "notification.press", "notification.dismiss", "notification.shown"].every((n) => caps.includes(n)));
    await c.request("subscribe", { events: ["dialog.*", "notification.*"] });
    say("none up", (await list()).length === 0);
    let at = c.lines.length;
    await page.evaluate("executeIdeCommand('tbHelp_ShowAboutWindow', true); 0");
    let d = (await after(at, "dialog.opened")).params.dialog;
    say("About: opened, a dialog with its title, its text, its button and its place", d.kind === "dialog" && d.title === "About twinBASIC..." && d.text.includes("BETA") && JSON.stringify(d.buttons.map((b) => [b.caption, b.default, b.enabled])) === '[["Close",true,true]]' && d.modal && d.fields.length === 0 && d.bounds.w > 0 && d.buttons[0].bounds.w > 0, { ...d, text: d.text.slice(0, 80) });
    const l = await list();
    say("and listed", l.length === 1 && l[0].handle === d.handle);
    let r = await c.request("dialog.answer", { handle: d.handle, button: "Nope" });
    say("a button it does not have: noSuchElement", r.error?.code === "noSuchElement", r);
    r = await c.request("dialog.answer", { handle: d.handle, button: "Close" });
    let m = await after(at, "dialog.closed");
    say("answered: closed, with the caption", isEmpty(r) && JSON.stringify(m.params) === JSON.stringify({ handle: d.handle, answer: "Close" }) && (await list()).length === 0, m);
    r = await c.request("dialog.close", { handle: d.handle });
    say("closed again: stale", r.error?.code === "stale", r);
    // two over one another
    await page.evaluate("window.__said = []; showModalNotification('the first', () => window.__said.push(1)); showModalNotification('the second', () => window.__said.push(2)); 0");
    await c.when((e) => e.event === "dialog.opened" && e.params.dialog.text === "the second", 15000, "the second box");
    let two = await list();
    say("two boxes, bottom to top, the lower one's button disabled", two.map((b) => b.text).join() === "the first,the second" && !two[0].buttons[0].enabled && two[1].buttons[0].enabled && two[0].kind === "messageBox", two.map((b) => [b.text, b.buttons]));
    r = await c.request("dialog.answer", { handle: two[0].handle, button: "OK" });
    say("the lower one pressed: disabled", r.error?.code === "disabled", r);
    at = c.lines.length;
    await c.request("dialog.answer", { handle: two[1].handle, button: "OK" });
    await after(at, "dialog.closed");
    two = await list();
    at = c.lines.length;
    await c.request("dialog.close", { handle: two[0].handle });
    await after(at, "dialog.closed");
    say("then the lower one closes, each by its own", two.length === 1 && two[0].buttons[0].enabled && JSON.stringify(await page.evaluate("window.__said")) === "[2,1]", two);
    // the start page and a progress box
    at = c.lines.length;
    await page.evaluate("showFrontPageDialog(); 0");
    d = (await after(at, "dialog.opened")).params.dialog;
    await c.request("dialog.close", { handle: d.handle });
    await after(at, "dialog.closed");
    say("the start page: its kind, and closed", d.kind === "startPage" && (await list()).length === 0, { kind: d.kind, title: d.title });
    at = c.lines.length;
    await page.evaluate("showModalProgressIndicator(true); 0");
    d = (await after(at, "dialog.opened")).params.dialog;
    r = await c.request("dialog.close", { handle: d.handle });
    await pause(c, 500);
    const stays = (await list()).length;
    await page.evaluate("hideModalProgressIndicator(); 0");
    await after(at, "dialog.closed");
    say("a progress box: its kind, no button, and dialog.close leaves it", d.kind === "progress" && d.buttons.length === 0 && isEmpty(r) && stays === 1, { d, r, stays });
    // the page's alert
    at = c.lines.length;
    await page.evaluate("setTimeout(() => alert('an alert of the check'), 0); 0");
    d = (await after(at, "dialog.opened")).params.dialog;
    m = await after(at, "dialog.closed");
    say("an alert: told as a message box opened and closed", d.kind === "native" && d.picker === "messageBox" && d.text === "an alert of the check" && m.params.handle === d.handle, { d, m: m.params });
    // notifications
    const notes = async () => (await c.request("notification.list", {})).result.notifications;
    at = c.lines.length;
    await page.evaluate("window.__pressed = null; msgBox('note one'); msgBox('note two', ['Yes please', 'No'], (v) => { window.__pressed = v; }); 0");
    await c.when((e) => e.event === "notification.shown" && e.params.text === "note two", 15000, "the second notification");
    let n = await notes();
    say("two notifications, oldest first, with their buttons", n.map((e) => e.text).join() === "note one,note two" && JSON.stringify(n[1].buttons) === '["Yes please","No"]' && n[0].buttons.length === 0, n);
    const one = n[0].handle;
    r = await c.request("notification.press", { handle: n[1].handle, button: "Yes please" });
    await pause(c, 1200);
    n = await notes();
    say("the second pressed: its answer, and it goes; the first keeps its handle", isEmpty(r) && await page.evaluate("window.__pressed") === "Yes please" && n.length === 1 && n[0].handle === one, n);
    r = await c.request("notification.dismiss", { handle: one });
    await pause(c, 1200);
    say("the first dismissed", isEmpty(r) && (await notes()).length === 0 && (await c.request("notification.dismiss", { handle: one })).error?.code === "stale");
  });
}
// the pickers: each answered by the client, with the page and the compiler going on meanwhile
async function pickersCase() {
  let other;
  const runs = [
    // its own folder, for `drover run --repeat`
    () => onProject("pickers-" + process.pid, (dir) => { other = packProject(dir, "SecondDemo"); return packProject(dir, "FirstDemo"); }, async (x) => {
      const { c, page, dir } = x;
      const say = (n, ok, d) => check("pickers: " + n, ok, d);
      await c.request("subscribe", { events: ["dialog.*", "compile.*"] });
      const picker = async () => (await c.request("dialog.wait", { kind: "native", timeout: 15000 }, 20000)).result.dialog;
      const answer = (d, params = {}) => c.request("dialog.answer", { handle: d.handle, ...params });
      const call = (code) => page.evaluate(code, 30000);
      // a compiler started just before: its compile ends while the picker waits
      let at = c.lines.length;
      await page.evaluate("executeIdeCommand('tbCompiler_Restart'); setTimeout(() => openProject(), 100); 0");
      let d = await picker();
      say("File > Open's: a native dialog with its picker and what it was asked with", d.picker === "openProject" && d.title === "Open Project..." && d.pickerArgs.filter.includes("*.twinproj") && d.pickerArgs.multi === false && d.bounds === null, d);
      const ended = await x.after(at, "compile.ended", 30000);
      const still = await c.request("dialog.list", {});
      say("the compiler starts and compiles while it waits", ended && still.result.dialogs.some((e) => e.handle === d.handle), ended?.params);
      say("the page goes on, its host calls too", await call("hostAppObject.GetIDESetting('GENERAL').then(() => 'answered')") === "answered");
      let r = await c.request("ide.get", {});
      const idle = await c.request("wait.idle", { for: ["unlocked"], timeout: 500 }, 5000);
      say("ide.get answers, and unlocked does not hold", r.result?.responsive !== false && idle.result?.idle === false, { r, idle });
      at = c.lines.length;
      r = await answer(d, { path: other });
      const closed = await x.after(at, "dialog.closed");
      const opening = await x.after(at, "project.opening");
      await x.after(at, "project.opened");
      say("answered: the project opens as from the menu", isEmpty(r) && JSON.stringify(closed.params) === JSON.stringify({ handle: d.handle, answer: other }) && opening.params.path === other && opening.params.source === "menu", opening.params);
      await x.settled();
      const asked = async (code, params, seen) => { const v = call("promiseCefWrapper(" + code + ")"); const p = await picker(); if (seen) seen(p); const a = await answer(p, params); return { v: await v, p, a }; };
      let o = await asked("hostAppObject.OpenProjectVBP('ignoreMe')", {});
      say("cancelled by an empty answer", o.v === "" && o.p.picker === "openProjectVBP", o);
      const [a, b] = [path.join(dir, "a.txt"), path.join(dir, "b.txt")];
      o = await asked("hostAppObject.OpenFiles('Import File(s)...', 'All Files (*.*)|*.*')", { paths: [a, b] });
      say("several files of one folder, as the page takes them", o.v === dir + "?a.txt?b.txt" && o.p.pickerArgs.multi === true, o);
      o = await asked("hostAppObject.OpenFiles('Import File(s)...', 'All Files (*.*)|*.*')", { paths: [a, path.join(dir, "deeper", "c.txt")] });
      say("of different folders: a cancel", o.v === "", o);
      o = await asked("hostAppObject.ChooseFolder('Select folder...', 'C:\\\\Somewhere')", { path: dir });
      say("a folder, and the first folder told", o.v === dir && o.p.picker === "chooseFolder" && o.p.pickerArgs.initialFolder === "C:\\Somewhere", o);
      const names = [];
      for (const [fn, name] of [["OpenPackage", "openPackage"], ["OpenImage", "openImage"], ["OpenIconCursor", "openIconCursor"], ["OpenTypeLibrary", "openTypeLibrary"]]) {
        o = await asked("hostAppObject." + fn + "('ignoreMe')", { path: a });
        names.push(o.p.picker === name && o.v === a);
      }
      say("the other four by their names", names.every(Boolean), names);
      // an answer queued before the call: Save As, whose name has no extension
      const named = path.join(dir, "Renamed");
      r = await c.request("dialog.queueAnswer", { picker: "saveProjectAs", answer: named });
      at = c.lines.length;
      await page.evaluate("executeIdeCommand('tbProject_SaveAs', true); 0");
      const saved = await x.after(at, "project.saved");
      const events = c.lines.slice(at).filter((m) => m.event?.startsWith("dialog.")).map((m) => m.event);
      const there = existsSync(named + ".twinproj");
      const told = Date.now();
      while (!existsSync(named + ".twinproj") && Date.now() - told < 5000) await sleep(100);
      say("a queued answer: taken at once, saved with the extension added", isEmpty(r) && JSON.stringify(events.slice(0, 2)) === '["dialog.opened","dialog.closed"]' && saved.params.files[0] === named + ".twinproj" && there, { r, events, saved: saved.params, there, thereLater: existsSync(named + ".twinproj"), waitedMs: Date.now() - told });
    }),
    async () => {
      const caseName = "pickergone-" + path.basename(exe, ".exe") + "-" + process.pid;
      const dir = path.join(OUT, caseName);
      mkdirSync(dir, { recursive: true });
      const page = await pageDriver(dir);
      const { run, name } = await start(caseName, [packProject(dir, "FirstDemo")], { TBLAUNCH_TEST_PAGE_SCRIPT: page.script });
      try {
        const c = await connect(name, run);
        await c.event("hello", 10000);
        await c.request("configure", {});
        await c.event("ready", 60000);
        await page.evaluate("openProject(); 0");
        await c.request("dialog.wait", { kind: "native", timeout: 15000 }, 20000);
        c.close();
        const code = await within(run.exited, 15000, "tblaunch's end");
        check("pickers: the client gone while one waits: exit 1", code === 1, code);
      } catch (e) {
        check("pickers: the client gone ran", false, e.message);
        run.launcher.kill();
        await run.exited;
      } finally {
        page.close();
      }
    },
  ];
  await Promise.all(runs.map((f) => f()));
}
// a picker nobody answers: 60 s, and then cancelled
async function pickerLate() {
  await onProject("pickerlate", (dir) => packProject(dir, "FirstDemo"), async (x) => {
    const { c, page } = x;
    await c.request("subscribe", { events: ["dialog.*"] });
    const at = c.lines.length;
    const t0 = Date.now();
    const v = page.evaluate("promiseCefWrapper(hostAppObject.OpenProjectVBP('ignoreMe'))", 75000);
    const closed = await x.after(at, "dialog.closed", 75000);
    const ms = Date.now() - t0;
    check("pickerlate: cancelled after 60 s", closed.params.answer === "" && ms >= 59000 && ms < 70000 && await v === "", { ms, params: closed.params });
  });
}
// the commands (contract 78, plan/PLAN-commands-boxes.md step 5), against the page's own table
async function commandsCase() {
  await onBuildFacts("commands", {}, async (x) => {
    const { c, page } = x;
    const say = (n, ok, d) => check("commands: " + n, ok, d);
    const caps = x.hello.params?.capabilities ?? [];
    const list = async () => (await c.request("command.list", {})).result;
    const get = (id) => c.request("command.get", { id });
    const run = (id, params = {}) => c.request("command.execute", { id, ...params }, 20000);
    const ran = (r) => JSON.stringify(r.result) === '{"dispatched":true}';
    const until = async (id, on) => {
      for (let i = 0; i < 100; i++) {
        if ((await get(id)).result.enabled === on) return;
        await sleep(100);
      }
      throw new Error(id + " did not become " + (on ? "enabled" : "disabled") + " in 10 s");
    };
    say("hello lists the three", ["command.list", "command.get", "command.execute"].every((n) => caps.includes(n)));
    // the whole table, against the page
    const PAGE = "Object.keys(ideCommands).map((id) => { const c = ideCommands[id]; return [id, !c.defaultContext || !!evaluateExpression(c.defaultContext), GetIdeCommandShortcutDescription(id) || '']; })";
    const l = await list();
    const own = await page.evaluate(PAGE);
    const wrong = own.filter(([id, on, keys], i) => { const m = l.commands[i]; return m?.id !== id || !m.caption || m.enabled !== on || m.keys.join(" / ") !== keys; });
    say("command.list is the page's table: ids, order, enabled, keys", l.commands.length === own.length && own.length > 500 && wrong.length === 0, { mine: l.commands.length, page: own.length, wrong: wrong.slice(0, 3) });
    say("some have keys, some are disabled", l.commands.some((m) => m.keys.length) && l.commands.some((m) => !m.enabled) && l.commands.some((m) => m.enabled), l.commands.find((m) => m.id === "tbProject_SaveAllChanges"));
    let r = await get("tbProject_SaveAllChanges");
    say("command.get: one of them", JSON.stringify(r.result) === JSON.stringify(l.commands.find((m) => m.id === "tbProject_SaveAllChanges")), r);
    say("the same list again has the same version", (await list()).version === l.version);
    for (const id of ["tbNoSuchCommand", "toString"]) {
      const [g, e] = [await get(id), await run(id)];
      say(id + ": unknownCommand for both", [g, e].every((a) => a.error?.code === "unknownCommand" && a.error.data?.id === id), { g, e });
    }
    // disabled: nothing is run
    let stop = await run("tbDebug_Stop");
    say("a disabled one: disabled, with its id", stop.error?.code === "disabled" && stop.error.data?.id === "tbDebug_Stop", stop);
    // a program started and stopped
    let at = c.lines.length;
    r = await run("tbDebug_StartOrContinue");
    await x.after(at, "run.ended");
    say("F5's: the program ran", ran(r) && c.lines.slice(at).some((m) => m.event === "console.line" && m.params.line.text.startsWith("main ran")), r);
    // the one that takes an argument
    at = c.lines.length;
    r = await run("tbDebugConsole_ExecuteCode", { args: ["Hello"] });
    await c.when((m) => c.lines.indexOf(m) >= at && m.event === "console.line" && m.params.line.text.startsWith("(time taken"), 15000, "the end of the console's run");
    say("an argument reaches the command", ran(r) && c.lines.slice(at).some((m) => m.event === "console.line" && m.params.line.kind === "print"), c.lines.slice(at).filter((m) => m.event === "console.line").map((m) => m.params.line.text));
    r = await run("tbDebugConsole_ExecuteCode", { args: ["AfterEndless"] });
    await until("tbDebug_Stop", true);
    stop = await run("tbDebug_Stop");
    await until("tbDebug_Stop", false);
    say("enabled while something runs, and stopped by it", ran(r) && ran(stop), { r, stop });
    // a box, and a command over a box
    r = await run("tbHelp_ShowAboutWindow");
    const about = (await c.request("dialog.wait", { kind: "dialog", timeout: 15000 }, 20000)).result.dialog;
    await run("tbHelp_ShowAboutWindow");
    let two = await c.request("dialog.list", {});
    for (let i = 0; i < 50 && two.result.dialogs.length < 2; i++) {
      await sleep(100);
      two = await c.request("dialog.list", {});
    }
    say("a command's box, and one over it", ran(r) && about.title === "About twinBASIC..." && two.result.dialogs.length === 2, two.result.dialogs.map((d) => d.title));
    for (const d of [...two.result.dialogs].reverse()) await c.request("dialog.close", { handle: d.handle });
    // a command whose picker waits for the client
    r = await run("tbProject_Open");
    const pick = (await c.request("dialog.wait", { kind: "native", timeout: 15000 }, 20000)).result.dialog;
    const cancel = await c.request("dialog.close", { handle: pick.handle });
    say("a command that asks for a file is answered before its picker", ran(r) && pick.picker === "openProject" && isEmpty(cancel), { r, pick: pick.picker });
    // commands of the check's own: one that throws, one that holds the page
    await page.evaluate("ideCommands.tbCheckThrows = { internalAction: () => { throw new Error('the check threw'); } }; " +
      "ideCommands.tbCheckHolds = { internalAction: () => { const t = performance.now(); while (performance.now() - t < 3000); window.__held = 1; } }; " +
      "window.__late = 0; ideCommands.tbCheckLate = { internalAction: () => { window.__late++; } }; 0");
    const more = await list();
    say("a table that differs has a new version", more.version > l.version && more.commands.length === own.length + 3, { from: l.version, to: more.version });
    r = await run("tbCheckThrows");
    say("one that throws is answered", ran(r), r);
    let t0 = Date.now();
    r = await run("tbCheckHolds");
    let ms = Date.now() - t0;
    say("one that holds the page for 3 s is answered as it starts", ran(r) && ms < 2000, { r, ms });
    // the page is held still: the request's time runs out, and it runs after all; then the next action goes on
    r = await run("tbCheckLate", { timeout: 300 });
    const late = await page.evaluate("[window.__held, window.__late]", 20000);
    say("one whose time ran out before the page took it: timeout, and it still ran once", r.error?.code === "timeout" && JSON.stringify(late) === "[1,1]", { r, late });
    // the page's own answer can come here before tblaunch has taken the late command's line: busy until it has
    let busy = 0;
    r = await run("tbCheckLate");
    for (; r.error?.code === "busy" && busy < 100; busy++) {
      await sleep(100);
      r = await run("tbCheckLate");
    }
    say("and the next one goes on", ran(r) && await page.evaluate("window.__late") === 2, { r, busy });
  });
}
// the save prompt of project.close and project.open, each of its buttons
async function savePrompt() {
  let other;
  await onProject("saveprompt", (dir) => { other = packProject(dir, "SecondDemo"); return packProject(dir, "FirstDemo"); }, async (x) => {
    const { c, page, get, dir, file } = x;
    const say = (n, ok, d) => check("saveprompt: " + n, ok, d);
    const close = (params = {}) => c.request("project.close", params, 60000);
    const open = (p, params = {}) => c.request("project.open", { path: p, ...params }, 60000);
    const edit = async (project, text) => { await x.settled(); await page.evaluate(EDIT_AT("/" + project + "/Sources/Main.twin")); await page.evaluate(EDIT_LINE(text)); if (!(await get()).dirty) throw new Error("not dirty after an edit"); };
    const main = (f) => onDisk(f, dir).split("\n")[0].trim();
    await edit("FirstDemo", "one");
    let p = close();
    let a = await answerPrompt(c, "Cancel");
    let r = await p;
    say("project.close with changes: the IDE's prompt", JSON.stringify(a.box.buttons.map((b) => b.caption)) === '["Save","Discard Changes","Cancel"]' && a.box.buttons[0].default && a.box.text.includes("changes"), a.box);
    say("Cancel: refused, the project as it was", refusedWith(r, "cancelled") && (await get()).dirty && (await get()).loaded, r);
    r = await close({ timeout: 1500 });
    const busy = await open(other);
    a = await answerPrompt(c, "Cancel");
    await pause(c, 500);
    say("not answered: timeout, other actions busy, and the box still the client's", r.error?.code === "timeout" && busy.error?.code === "busy" && isEmpty(a.answer), { r, busy });
    p = close();
    await answerPrompt(c, "Save");
    r = await p;
    say("Save: saved, then closed", isEmpty(r) && (await get()).path === null && main(file) === "' one", { r, main: main(file) });
    await open(file);
    await edit("FirstDemo", "two");
    p = close();
    await answerPrompt(c, "Discard Changes");
    r = await p;
    say("Discard Changes: closed, the file as it was", isEmpty(r) && (await get()).path === null && main(file) === "' one", { r, main: main(file) });
    await open(file);
    await edit("FirstDemo", "three");
    p = open(other);
    await answerPrompt(c, "Save");
    r = await p;
    say("project.open over changes, Save: saved, and the other open", isEmpty(r) && (await get()).path === other && main(file) === "' three", { r, main: main(file) });
    await edit("SecondDemo", "four");
    const tree = projectTree(dir, "TreeA");
    p = open(tree);
    await answerPrompt(c, "Discard Changes");
    r = await p;
    say("a folder over changes, Discard Changes: the folder open", isEmpty(r) && (await get()).path === tree && main(other) !== "' four", { r, main: main(other) });
    r = await open(file);
    await edit("FirstDemo", "five");
    chmodSync(file, 0o444);
    p = close();
    await answerPrompt(c, "Save");
    r = await p;
    chmodSync(file, 0o666);
    say("a save that fails: refused with the reason, the project open", refusedWith(r, "ERROR_ACCESS_DENIED") && (await get()).loaded && (await get()).dirty, r);
    r = await close({ timeout: 1500 });
    await answerPrompt(c, "Save");
    await c.when((m) => m.event === "project.closed" && c.lines.indexOf(m) > c.lines.indexOf(r), 30000, "the late close");
    say("Save pressed after the request's time: saved and closed all the same", r.error?.code === "timeout" && main(file) === "' five", { main: main(file) });
  });
}

// Contract 79 (plan/PLAN-debugger.md): debugger.get, its events and wait.idle's debugger condition over projects/debugger-facts,
// each kind of pause by the client's commands, with its reason, its place and its events in order. The breakpoints are put in by the
// page's own toggle.
function packDebuggerFacts(dir) {
  const tree = path.join(dir, "src");
  cpSync(path.resolve("projects/debugger-facts/src"), tree, { recursive: true });
  const file = path.join(dir, "DebuggerFacts.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) throw new Error("tblaunch import: " + (imp.stdout || "") + (imp.stderr || ""));
  return file;
}
const MAIN = "/DebuggerFacts/Sources/Startup.twin";
const OTHER = "/DebuggerFacts/Sources/Other.twin";
async function onDebuggerFacts(variant, then, pack = packDebuggerFacts) {
  await onProject(variant, pack, async (x) => {
    const { c, page } = x;
    const sub = await c.request("subscribe", { events: ["debugger.*", "run.*", "console.line"] });
    if (sub.error) throw new Error(JSON.stringify(sub));
    const get = async () => (await c.request("debugger.get", {})).result;
    const idle = async () => { const r = await c.request("wait.idle", { for: ["debugger"], quietMs: 0, timeout: 15000 }, 20000); if (!r.result?.idle) throw new Error("the debugger is not idle: " + JSON.stringify({ r, g: await get() })); return get(); };
    // a command, and the state once the debugger condition holds: no wait of its own between the two
    const go = async (id) => { const r = await c.request("command.execute", { id }); if (!r.result?.dispatched) throw new Error(id + ": " + JSON.stringify(r)); return idle(); };
    const openAt = (file, line) => page.evaluate("new Promise((ok) => openEditors.openFile(fs.tree.resolvePath('twinbasic:" + file + "'), false, false, false, " + line + ", 9, undefined, () => setTimeout(ok, 800)))");
    await then({ ...x, get, idle, go, openAt,
      toggle: (line) => page.evaluate("toggleBreakpointAtLine(" + line + "); new Promise((ok) => setTimeout(ok, 200))"),
      clear: () => page.evaluate("executeIdeCommand('tbDebug_BreakpointsClear'); new Promise((ok) => setTimeout(ok, 200))"),
      runAt: async (file, line) => { await openAt(file, line); return go("tbDebug_RunOrPreview"); },
      told: (at) => c.lines.slice(at).filter((m) => /^debugger\./.test(m.event ?? "")).map((m) => m.event === "debugger.stopped" ? "stopped " + m.params.reason + " " + m.params.place?.line : m.event === "debugger.errorPanel" ? "panel " + m.params.shown : "changed " + (m.params.paused ? "paused " + m.params.place?.line : m.params.running ? "running" : "ended")).join(", "),
    });
  });
}
const atPlace = (g, file, line, reason) => g.running && g.paused && g.stackReady && g.reason === reason && g.place?.file === file && g.place.line === line && g.place.column === 1 && g.callStack[0]?.frame === 0 && g.callStack[0].place?.line === line;
const atRest = (g) => !g.running && !g.paused && g.place === null && g.reason === null && g.errorPanel === null && g.callStack.length === 0 && g.stackReady;

async function debuggerStops() {
  await onDebuggerFacts("debugger", async (x) => {
    const { c, get, go, told } = x;
    const say = (n, ok, d) => check("debugger: " + n, ok, d);
    const caps = x.hello.params?.capabilities ?? [];
    say("hello lists what is served, and not the rest", ["debugger.get", "debugger.changed", "debugger.stopped", "debugger.errorPanel", "debugger.errorPanel.press", "debugger.evaluate", "debugger.breakpoints", "debugger.setBreakpoint", "debugger.clearBreakpoint", "debugger.clearBreakpoints"].every((n) => caps.includes(n)) && !caps.includes("debugger.variables") && !caps.includes("debugger.memory.get"), caps.filter((n) => /^debugger/.test(n)));
    let g = await get();
    say("at rest", atRest(g), g);
    const v = g.version;
    await x.openAt(MAIN, 11);
    await x.toggle(11);
    const step = async (what, id, line, reason, stack, events) => {
      const at = c.lines.length;
      const s = await go(id);
      say(what, atPlace(s, MAIN, line, reason) && s.callStack.map((f) => f.text).join() === stack && told(at) === events, { told: told(at), s });
      return s;
    };
    g = await step("F5 to a breakpoint", "tbDebug_StartOrContinue", 11, "breakpoint", "Main", "changed running, changed paused 11, stopped breakpoint 11");
    say("the version has grown", g.version > v, { v, now: g.version });
    await step("Step Into", "tbDebug_StepInto", 19, "step", "Square,Main", "changed running, changed paused 19, stopped step 19");
    await step("Step Over", "tbDebug_StepOver", 21, "step", "Square,Main", "changed running, changed paused 21, stopped step 21");
    await step("Step Out", "tbDebug_StepOut", 12, "step", "Main", "changed running, changed paused 12, stopped step 12");
    await step("continued to the breakpoint", "tbDebug_StartOrContinue", 11, "breakpoint", "Main", "changed running, changed paused 11, stopped breakpoint 11");
    await x.clear();
    await step("continued to a Stop statement", "tbDebug_StartOrContinue", 13, "stop", "Main", "changed running, changed paused 13, stopped stop 13");
    // a console line while paused (decision 4)
    let at = c.lines.length;
    let e = await c.request("console.execute", { text: "? total" }, 15000);
    g = await x.idle();
    say("a console line while paused: no event, the same pause", e.result?.paused === false && told(at) === "" && atPlace(g, MAIN, 13, "stop"), { e, told: told(at), g });
    // one whose Sub has a breakpoint: a pause of its own, and back
    await x.toggle(21);
    at = c.lines.length;
    e = await c.request("console.execute", { text: "? Square(4)" }, 15000);
    g = await x.idle();
    say("a breakpoint inside a console line's run: a pause of its own", e.result?.paused === true && e.result.reason === "breakpoint" && told(at) === "changed running, changed paused 21, stopped breakpoint 21" && atPlace(g, MAIN, 21, "breakpoint"), { e, told: told(at), g });
    at = c.lines.length;
    g = await go("tbDebug_StartOrContinue");
    say("continued: back at the first pause, for its reason", told(at) === "changed running, changed paused 13, stopped stop 13" && atPlace(g, MAIN, 13, "stop"), { told: told(at), g });
    await x.clear();
    at = c.lines.length;
    g = await go("tbDebug_StartOrContinue");
    say("continued to the end", told(at) === "changed running, changed ended" && atRest(g), { told: told(at), g });
    // a disabled command leaves the condition as it was
    const off = await c.request("command.execute", { id: "tbDebug_StepInto" });
    say("a disabled command: idle all the same", off.error?.code === "disabled" && atRest(await x.idle()), off);
    // console.execute to a Stop, stopped there
    e = await c.request("console.execute", { text: "Main" }, 15000);
    g = await x.idle();
    say("console.execute to a Stop statement: paused, stop", e.result?.paused === true && e.result.reason === "stop" && atPlace(g, MAIN, 13, "stop"), { e, g });
    at = c.lines.length;
    g = await go("tbDebug_Stop");
    say("Stop ends it", told(at) === "changed running, changed ended" && atRest(g), { told: told(at), g });
    // Break Into, in a loop and in DoEvents
    const spin = async (line) => {
      await x.openAt(MAIN, line);
      at = c.lines.length;
      await c.request("command.execute", { id: "tbDebug_RunOrPreview" });
      await x.after(at, "run.started");
      const w = await c.request("wait.idle", { for: ["debugger"], quietMs: 0, timeout: 1000 }, 5000);
      const running = await get();
      await sleep(300);
      return { idle: w.result?.idle, running, s: await go("tbDebug_BreakInto") };
    };
    let b = await spin(27);
    say("Break Into a loop: not idle while it runs, then paused, break", b.idle === false && b.running.running && !b.running.paused && b.s.paused && b.s.reason === "break" && b.s.callStack[0].text === "Spin" && [28, 29, 30].includes(b.s.place.line) && told(at).endsWith("stopped break " + b.s.place.line), b);
    // an edit while paused ends the run
    at = c.lines.length;
    await x.page.evaluate("editor.executeEdits('check', [{ range: new monaco.Range(3, 1, 3, 1), text: '\\n' }]); 0");
    await x.after(at, "run.ended");
    say("an edit while paused ends the run", atRest(await x.idle()), told(at));
    await x.settled();
    // a break lands in DoEvents nearly always, and now and then on the loop's own lines: then once more
    const spinIdle = async () => {
      const r = await spin(38);
      for (let i = 0; i < 20 && r.s.place?.file === MAIN; i++) {
        await c.request("command.execute", { id: "tbDebug_StartOrContinue" });
        await sleep(150);
        r.s = await go("tbDebug_BreakInto");
      }
      return r;
    };
    b = await spinIdle();
    say("Break Into DoEvents: the package's file, with the program's own below", b.s.reason === "break" && b.s.place.file.includes("/Packages/VB/") && b.s.callStack[1]?.text === "SpinIdle", b.s);
    g = await go("tbDebug_StartOrContinue");
    say("continued: the break takes effect in the program's own code", g.paused && g.reason === "break" && g.place.file === MAIN, g);
    // the compiler lost while paused
    at = c.lines.length;
    await c.request("test.killCompiler", {});
    await x.after(at, "run.ended");
    say("the compiler killed while paused: at rest", atRest(await get()) && told(at) === "changed ended", { told: told(at) });
    await x.settled();
    say("and a run with the next compiler", (await go("tbDebug_StartOrContinue")).reason === "stop");
    await go("tbDebug_Stop");
    // a program that ends by an access violation at a pause, where the page goes on showing it paused
    b = await spinIdle();
    at = c.lines.length;
    e = await c.request("console.execute", { text: "? 1" }, 5000);
    await x.after(at, "run.ended");
    say("an evaluation inside DoEvents ends the program: answered, at rest, whatever the page shows", b.s.place.file !== MAIN && e.result?.paused === false && atRest(await x.idle()), { told: told(at), page: await x.page.evaluate("context.atBreakpoint.value") });
    // a test case raises nothing
    at = c.lines.length;
    await c.request("debugger.evaluate", { expression: "Startup.Fails", context: "test" }, 15000);
    say("a test case raises no event of the debugger's", told(at) === "" && atRest(await get()), told(at));
  });
}

// The breakpoints by request (contract 79), and wait.idle's editor condition.
async function breakpointsCase() {
  await onDebuggerFacts("breakpoints", async (x) => {
    const { c, page, get, go, told } = x;
    const say = (n, ok, d) => check("breakpoints: " + n, ok, d);
    const at = (r) => (r.result?.breakpoints ?? [r.error?.code]).map((b) => (typeof b === "string" ? b : path.posix.basename(b.file, ".twin") + b.line + (b.column === 1 ? "" : "?"))).join();
    const set = (file, line) => c.request("debugger.setBreakpoint", { file, line }, 20000);
    const off = (file, line) => c.request("debugger.clearBreakpoint", { file, line }, 20000);
    const all = async () => at(await c.request("debugger.breakpoints", {}));
    const editor = (ms = 15000) => c.request("wait.idle", { for: ["editor"], quietMs: 0, timeout: ms }, ms + 5000);
    const compilerHas = (file) => page.evaluate("new Promise((ok) => lspSocket.request('textDocument/getDecorations', { textDocument: { uri: 'twinbasic:" + file + "', version: 0 } }, (r) => ok(r.result.breakpoints.map((b) => b.line).join())))");
    const margin = () => page.evaluate("currentBreakpointDecorations.map((d) => editor.getModel().getDecorationRange(d).startLineNumber).sort((a, b) => a - b).join()");
    say("none at first, and the editor at rest", (await all()) === "" && (await editor()).result?.idle === true);
    // in a file never opened
    let r = await set(OTHER, 4);
    say("one in a file never opened", at(r) === "Other4" && (await compilerHas(OTHER)) === "4", r);
    r = await set(OTHER, 4);
    say("again: answered, one still", at(r) === "Other4", r);
    for (const [what, file, line] of [["a comment", MAIN, 2], ["a blank line", MAIN, 3], ["past the end", MAIN, 9999], ["no such file", "/DebuggerFacts/Sources/None.twin", 1], ["a folder", "/DebuggerFacts/Sources", 1]]) {
      r = await set(file, line);
      say(what + ": refused", r.error?.code === "refused", r.error ?? r);
    }
    say("the refused left none", (await all()) === "Other4");
    let g = await go("tbDebug_StartOrContinue");
    say("the program stops at its Stop first", g.reason === "stop", g.place);
    g = await go("tbDebug_StartOrContinue");
    say("and at the breakpoint, the file opened with it in the margin", atPlace(g, OTHER, 4, "breakpoint") && (await editor()).result?.idle === true && (await margin()) === "4", { g, margin: await margin() });
    r = await off(OTHER, 4);
    say("cleared while paused there", at(r) === "" && r.result && (await margin()) === "", r);
    await go("tbDebug_Stop");
    // in the active file
    await x.openAt(MAIN, 9);
    r = await set(MAIN, 14);
    r = await set(MAIN, 11);
    say("two in the active file, in the margin", at(r) === "Startup11,Startup14" && (await margin()) === "11,14", { r, margin: await margin() });
    r = await set(OTHER, 5);
    say("one in a file open behind it", at(r).split(",").sort().join() === "Other5,Startup11,Startup14", r);
    await x.openAt(OTHER, 1);
    say("in its margin once it is shown", (await editor()).result?.idle === true && (await margin()) === "5", await margin());
    await x.openAt(MAIN, 9);
    r = await off(MAIN, 11);
    r = await off(MAIN, 11);
    say("one cleared, and once more", at(r).split(",").sort().join() === "Other5,Startup14", r);
    // an edit, and a breakpoint at once after it: neither is lost (the documentation repository's BUGS-TO-REPORT.md)
    await page.evaluate("editor.executeEdits('check', [{ range: new monaco.Range(1, 1, 1, 1), text: \"' one\\n' two\\n\" }]); 0");
    r = await set(MAIN, 13);
    await editor();
    say("one set straight after an edit that moved another", at(r).split(",").sort().join() === "Other5,Startup13,Startup16" && (await margin()) === "13,16" && (await compilerHas(MAIN)) === "13,16", { r, margin: await margin(), compiler: await compilerHas(MAIN) });
    // the editor condition: not while a file is on its way
    await page.evaluate("openEditors.openFile(fs.tree.resolvePath('twinbasic:" + OTHER + "'), false, false, false, 9, 1); 0");
    const t = Date.now();
    const early = await editor(200);
    const late = await editor();
    say("wait.idle editor: not while an open reveals its line, and then", early.result?.idle === false && late.result?.idle === true && Date.now() - t >= 500, { early, late, ms: Date.now() - t });
    // a restart: what the new compiler has is told
    await c.request("compiler.restart", {}, 30000);
    await x.settled();
    await sleep(1000);
    const kept = (await all()).split(",").sort().join();
    say("a restart: those of the new compiler", kept === ["Other5", ...(await compilerHas(MAIN)).split(",").map((l) => "Startup" + l)].sort().join(), kept);
    r = await c.request("debugger.clearBreakpoints", {}, 20000);
    say("all cleared, in every file", JSON.stringify(r.result) === '{"breakpoints":[]}' && (await compilerHas(MAIN)) === "" && (await compilerHas(OTHER)) === "", r);
    // saved with one, closed and opened again: read at the open
    r = await set(OTHER, 4);
    const saved = await c.request("project.saveAll", {}, 30000);
    const closed = await c.request("project.close", {}, 30000);
    const none = await all();
    const opened = await c.request("project.open", { path: x.file }, 60000);
    await x.settled();
    await sleep(1000);
    say("a saved project's is there at its next open", !saved.error && !closed.error && none === "" && !opened.error && (await all()) === "Other4", { saved, closed, none, opened, now: await all() });
  });
  logScan("breakpoints");
}

function logScan(variant) {
  const log = readFileSync(path.join(OUT, variant + "-" + path.basename(exe, ".exe"), "ide.log"), "utf8");
  for (const l of log.split(/\r?\n/)) if (l.includes("automation: the breakpoints of")) console.log("  scan: " + l.trim());
}

// The same in a project of .bas and .cls files, whose header lines (VERSION, BEGIN, Attribute) could put the lines out: each
// place is checked by the text of its line too. projects/bas-only with these two files in place of its own.
const BAS_LINES = ['Attribute VB_Name = "Module1"', "Option Explicit", "", "' a comment", "", "Public Sub Main()", "    Dim c As New Cls1", '    Debug.Print "main"', "    c.Touch", '    Debug.Print "end"', "End Sub"];
const CLS_LINES = ["VERSION 1.0 CLASS", "BEGIN", "  MultiUse = -1  'True", "END", 'Attribute VB_Name = "Cls1"', "Attribute VB_GlobalNameSpace = False", "Attribute VB_Creatable = True", "Attribute VB_PredeclaredId = False",
  "Attribute VB_Exposed = False", "Option Explicit", "", "' a comment", "Public Sub Touch()", '    Debug.Print "touch"', "End Sub"];
function packBasOnly(dir) {
  const tree = path.join(dir, "src");
  cpSync(path.resolve("projects/bas-only/src"), tree, { recursive: true });
  writeFileSync(path.join(tree, "Sources", "Module1.bas"), BAS_LINES.join("\r\n") + "\r\n");
  writeFileSync(path.join(tree, "Sources", "Cls1.cls"), CLS_LINES.join("\r\n") + "\r\n");
  const file = path.join(dir, "BasOnly.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) throw new Error("tblaunch import: " + (imp.stdout || "") + (imp.stderr || ""));
  return file;
}
async function breakpointsBas() {
  await onDebuggerFacts("breakpointsbas", async (x) => {
    const { c, page, go, openAt } = x;
    const say = (n, ok, d) => check("breakpointsbas: " + n, ok, d);
    const files = (await c.request("project.files", {}, 20000)).result?.items ?? [];
    const BAS = files.find((e) => /Module1\.bas$/.test(e.path))?.path;
    const CLS = files.find((e) => /Cls1\.cls$/.test(e.path))?.path;
    say("the two files are the project's", !!BAS && !!CLS, { BAS, CLS, files: files.slice(0, 5) });
    const at = (r) => (r.result?.breakpoints ?? [r.error?.code]).map((b) => (typeof b === "string" ? b : path.posix.basename(b.file) + ":" + b.line)).sort().join();
    const set = (file, line) => c.request("debugger.setBreakpoint", { file, line }, 20000);
    const off = (file, line) => c.request("debugger.clearBreakpoint", { file, line }, 20000);
    const all = async () => at(await c.request("debugger.breakpoints", {}));
    const compilerHas = (file) => page.evaluate("new Promise((ok) => lspSocket.request('textDocument/getDecorations', { textDocument: { uri: 'twinbasic:" + file + "', version: 0 } }, (r) => ok(r.result.breakpoints.map((b) => b.line).join())))");
    // the margin's lines, each with the text the editor shows there
    const margin = () => page.evaluate("JSON.stringify(currentBreakpointDecorations.map((d) => { const m = editor.getModel(); const n = m.getDecorationRange(d).startLineNumber; return [n, m.getLineContent(n)]; }).sort((a, b) => a[0] - b[0]))");
    const shows = async (lines, ...at) => (await margin()) === JSON.stringify(at.map((n) => [n, lines[n - 1]]));
    const resting = () => c.request("wait.idle", { for: ["editor"], quietMs: 0, timeout: 15000 }, 20000);

    // in files never opened
    let r = await set(BAS, 8);
    r = await set(CLS, 14);
    say("one in each, neither ever opened", at(r) === "Cls1.cls:14,Module1.bas:8" && (await compilerHas(BAS)) === "8" && (await compilerHas(CLS)) === "14", { r, bas: await compilerHas(BAS), cls: await compilerHas(CLS) });
    for (const [what, file, line] of [["a comment in the .bas", BAS, 4], ["a blank line in the .bas", BAS, 3], ["past the end of the .bas", BAS, 999], ["a comment in the .cls", CLS, 12], ["a blank line in the .cls", CLS, 11], ["past the end of the .cls", CLS, 999]]) {
      r = await set(file, line);
      say(what + ": refused", r.error?.code === "refused", r.error ?? r);
    }
    say("the refused left none", (await all()) === "Cls1.cls:14,Module1.bas:8", await all());
    let g = await go("tbDebug_StartOrContinue");
    await resting();
    say("the program stops in the .bas, on that line", atPlace(g, BAS, 8, "breakpoint") && (await shows(BAS_LINES, 8)), { g, margin: await margin() });
    g = await go("tbDebug_StartOrContinue");
    await resting();
    say("and in the .cls", atPlace(g, CLS, 14, "breakpoint") && (await shows(CLS_LINES, 14)), { g, margin: await margin() });
    r = await off(CLS, 14);
    say("cleared while paused there", at(r) === "Module1.bas:8" && (await margin()) === "[]", { r, margin: await margin() });
    await go("tbDebug_Stop");

    // in the active file, and after an edit above
    await openAt(CLS, 14);
    r = await set(CLS, 14);
    say("one in the active .cls, in the margin", at(r) === "Cls1.cls:14,Module1.bas:8" && (await shows(CLS_LINES, 14)), { r, margin: await margin() });
    await page.evaluate("editor.executeEdits('check', [{ range: new monaco.Range(12, 1, 12, 1), text: \"' one\\n' two\\n\" }]); 0");
    r = await set(CLS, 15);
    await resting();
    say("lines put in above move it, and one is set at once after", at(r) === "Cls1.cls:15,Cls1.cls:16,Module1.bas:8" && (await compilerHas(CLS)) === "15,16", { r, margin: await margin(), compiler: await compilerHas(CLS) });
    r = await off(CLS, 15);

    // saved, closed and opened again
    const saved = await c.request("project.saveAll", {}, 30000);
    const closed = await c.request("project.close", {}, 30000);
    const none = await all();
    const opened = await c.request("project.open", { path: x.file }, 60000);
    await x.settled();
    await sleep(1000);
    say("saved ones are there at the next open", !saved.error && !closed.error && none === "" && !opened.error && (await all()) === "Cls1.cls:16,Module1.bas:8", { saved, closed, none, opened, now: await all() });
    r = await c.request("debugger.clearBreakpoints", {}, 20000);
    say("all cleared", JSON.stringify(r.result) === '{"breakpoints":[]}' && (await compilerHas(BAS)) === "" && (await compilerHas(CLS)) === "", r);

    // the header's lines: what comes of them is told, and only that one that is taken can be cleared is judged
    for (const [what, file, line] of [["Attribute in the .bas", BAS, 1], ["VERSION", CLS, 1], ["END", CLS, 4], ["Attribute in the .cls", CLS, 6]]) {
      r = await set(file, line);
      console.log("  header: " + what + ": " + (r.error ? r.error.code + ", " + r.error.message : "taken, " + at(r)));
      const back = r.error ? null : await off(file, line);
      say("a header line, " + what + ": refused, or taken and cleared", r.error?.code === "refused" || (r.result && at(back) === ""), { r, back });
    }
  }, packBasOnly);
}

// Contract 80 (plan/PLAN-elements.md): the IDE's controls over the protocol, each request a reading of the page of its own.
async function elementsCase() {
  await onDebuggerFacts("elements", async (x) => {
    const { c, page, openAt } = x;
    const say = (n, ok, d) => check("elements: " + n, ok, d);
    const ask = async (method, params = {}) => { const r = await c.request("element." + method, params, 30000); return r.result ?? { error: r.error?.code, data: r.error?.data }; };
    const find = async (selector) => (await ask("find", { selector })).nodes?.[0] ?? null;
    const caps = x.hello.params?.capabilities ?? [];
    const names = ["find", "describe", "tree", "items", "bounds", "hitTest", "wait", "destroyed"].map((n) => "element." + n);
    say("hello lists the element names", names.every((n) => caps.includes(n)), caps.filter((n) => /^(element|input)\./.test(n)));
    await c.request("subscribe", { events: ["element.destroyed"] });
    const gone = (from) => c.lines.slice(from).filter((m) => m.event === "element.destroyed").map((m) => m.params.handle);

    // the whole tree
    let t = Date.now();
    const all = await ask("tree");
    const ms = Date.now() - t;
    const kids = all.children ?? {};
    const by = new Map((all.nodes ?? []).map((n) => [n.handle, n]));
    const under = (h) => (kids[h] ?? []).flatMap((k) => [k, ...under(k)]);
    say("element.tree: the window first, every other once beneath it", all.nodes?.[0]?.role === "window" && all.nodes.length > 200 && new Set(under(all.nodes[0].handle)).size === all.nodes.length - 1, { count: all.nodes?.length, ms, error: all.error });
    const twice = [...by.values()].map((n) => n.id).filter((id, i, a) => a.indexOf(id) !== i);
    say("each id is one element's", twice.length === 0 && [...by.values()].every((n) => n.id), twice.slice(0, 5));
    const roles = {};
    for (const n of by.values()) roles[n.role] = (roles[n.role] ?? 0) + 1;
    console.log("  roles: " + JSON.stringify(roles));
    console.log("  buttons with no command: " + [...by.values()].filter((n) => n.role === "button" && !n.properties.command && n.visible).map((n) => n.id + (n.name ? " " + n.name : "")).join(" | ").slice(0, 1500));
    console.log("  tab strips, trees and lists: " + [...by.values()].filter((n) => /^(tree|list|toolWindow|tabStrip|editor)$/.test(n.role)).map((n) => n.role + " " + n.id + " " + (n.properties.itemCount ?? "")).join(" | "));
    say("no container's text is its children's", [...by.values()].every((n) => { const u = (kids[n.handle] ?? []).map((h) => by.get(h).text.trim()).filter(Boolean); return u.length < 2 || !u.every((s) => n.text.includes(s)); }));

    // a control by its command, and what is at its centre
    const build = await find({ command: "tbBuild_Start" });
    say("the Build icon by its command", build?.role === "button" && build.visible && build.enabled && build.bounds.w > 0 && build.properties.command === "tbBuild_Start", build);
    const centre = { x: build.bounds.x + build.bounds.w / 2, y: build.bounds.y + build.bounds.h / 2 };
    let hit = await ask("hitTest", centre);
    say("the hit test there is it, and the path ends at the window", hit.node?.handle === build.handle && hit.path?.at(-1) === all.nodes[0].handle, hit);
    say("a point outside the window is invalidParams", (await ask("hitTest", { x: -5, y: 10 })).error === "invalidParams");
    say("the same handle, described again", (await ask("describe", { handle: build.handle })).node?.id === build.id);
    const b = await ask("bounds", { handle: build.handle });
    say("its bounds, not clipped", b.clipped === false && JSON.stringify(b.bounds) === JSON.stringify(build.bounds), b);
    say("nothing matches: noSuchElement", (await ask("find", { selector: { id: "no.such" } })).error === "noSuchElement");

    // the project tree: its rows as elements and as items, once their folder is unfolded
    await openAt(MAIN, 9);
    await page.evaluate("fs.tree.resolvePath('twinbasic:/DebuggerFacts/Sources').expand(); 0");
    await sleep(300);
    const drawn = (await ask("find", { selector: { role: "treeItem" }, all: true })).nodes ?? [];
    say("the rows of the project tree", drawn.some((n) => n.text === "Startup.twin"), drawn.map((n) => [n.text, n.states.join(), n.properties.path, n.visible]));
    const row = await find({ role: "treeItem", text: "Startup.twin" });
    const rowTree = await (async () => { const path = (await ask("hitTest", { x: row.bounds.x + 5, y: row.bounds.y + row.bounds.h / 2 })).path ?? []; for (const h of path) if ((await ask("describe", { handle: h })).node?.role === "tree") return h; return 0; })();
    say("a file's row in the project tree", row?.properties.path === MAIN && row.visible, row);
    const treeAt = (await ask("find", { selector: { role: "tree" }, all: true })).nodes?.find((n) => n.handle === rowTree);
    const items = await ask("items", { handle: treeAt?.handle ?? 0 });
    const flat = (l) => (l ?? []).flatMap((i) => [i.text, ...flat(i.children)]);
    say("the tree's items, nested", flat(items.items).includes("Startup.twin") && flat(items.items).includes("Sources") && items.total === items.items.length && items.items.every((i, n) => i.index === n), { error: items.error, total: items.total, texts: flat(items.items) });
    say("a part of them", (await ask("items", { handle: treeAt?.handle ?? 0, from: 0, count: 1 })).items?.length === 1);
    say("a button has none: invalidParams", (await ask("items", { handle: build.handle })).error === "invalidParams");

    // the editor and its caret, a tab
    const ed = await find({ role: "editor" });
    const caret = await find({ role: "caret" });
    const tab = await find({ role: "tab" });
    say("the code editor, its caret inside it, and the file's tab", ed?.visible && ed.focused && caret?.visible && caret.bounds.x > ed.bounds.x && caret.bounds.y >= ed.bounds.y && tab?.properties.file === MAIN && tab.states.includes("selected"), { ed, caret, tab });

    // the rows drawn anew by a compile, and by a restart
    let at = c.lines.length;
    await page.evaluate("editor.executeEdits('check', [{ range: new monaco.Range(1, 1, 1, 1), text: \"' an edit\\n\" }]); 0");
    await sleep(500);
    await x.settled();
    await sleep(500);
    let again = await find({ role: "treeItem", text: "Startup.twin" });
    say("a row keeps its handle over a compile", again?.handle === row.handle && again.id === row.id && !gone(at).includes(row.handle), { row: row.handle, again, gone: gone(at).length });
    await c.request("compiler.restart", {}, 30000);
    await x.settled();
    await sleep(500);
    again = await find({ role: "treeItem", text: "Startup.twin" });
    console.log("  the row over a restart: " + (again?.handle === row.handle ? "the same handle" : "another handle") + ", " + gone(at).length + " destroyed");
    say("and is there after a restart", !!again && (again.handle === row.handle || gone(at).includes(row.handle)), { row: row.handle, again });

    // a box: awaited, over the rest, and gone
    at = c.lines.length;
    t = Date.now();
    const waiting = c.request("element.wait", { selector: { role: "dialog" }, state: "visible", timeout: 20000 }, 25000);
    await sleep(200);
    await c.request("command.execute", { id: "tbProject_ShowSettings" });
    const box = (await waiting).result?.node;
    say("element.wait sees the settings come", box?.role === "dialog" && box.states.includes("modal"), { box, ms: Date.now() - t });
    hit = await ask("hitTest", centre);
    say("the hit test sees what covers the Build icon", hit.node && hit.node.handle !== build.handle, hit.node);
    t = Date.now();
    const large = await ask("tree");
    console.log("  the settings open: " + large.nodes?.length + " elements in " + (Date.now() - t) + " ms");
    say("the whole tree with the settings open", large.nodes?.length > all.nodes.length, large.error);
    const list = (await c.request("dialog.list", {})).result?.dialogs ?? [];
    say("its handle in dialog.list is its element's", list.at(-1)?.handle === box?.handle, { list: list.map((d) => [d.handle, d.kind, d.title]), box: box?.handle });
    await c.request("dialog.close", { handle: list.at(-1)?.handle }, 20000);
    const end = await c.request("element.wait", { selector: { role: "dialog" }, state: "gone", timeout: 20000 }, 25000);
    await sleep(400);
    say("and go, told once", end.result?.node === null && gone(at).filter((h) => h === box?.handle).length === 1, { end, list: list.length, gone: gone(at).length });
    say("its handle is stale", (await ask("describe", { handle: box?.handle ?? 0 })).error === "stale");
    const none = await c.request("element.wait", { selector: { role: "dialog" }, timeout: 500 }, 5000);
    say("a wait for what does not come: null at its timeout", none.result?.node === null, none);

    // the References page: its ticks are the page's own drawing
    await c.request("command.execute", { id: "tbProject_ShowReferences" });
    const refs = (await c.request("dialog.wait", { kind: "dialog", timeout: 15000 }, 20000)).result?.dialog;
    await c.request("element.wait", { selector: { role: "checkBox", within: refs?.handle }, state: "visible", timeout: 10000 }, 15000);
    const ticks = async () => ((await ask("find", { selector: { role: "checkBox", within: refs.handle }, all: true })).nodes ?? []).filter((n) => n.visible);
    const told = await ticks();
    const good = (n) => typeof n.properties.checked === "boolean" && n.states.includes("checked") === n.properties.checked;
    const drawnTicks = await page.evaluate("(() => { const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }; return ['.tickIcon2', '.tickIcon2empty'].map((c) => [...document.querySelectorAll('.referencesListNew ' + c)].filter((e) => shown(e.parentElement)).length); })()");
    say("the References page's ticks are check boxes, in the dialog by its handle", told.length > 0 && told.every(good) && told.length >= drawnTicks[0] + drawnTicks[1] && told.some((n) => n.properties.checked), { count: told.length, checked: told.filter((n) => n.properties.checked).length, drawnTicks, first: told[0] });
    // of the first column of the libraries that are not enabled (one enabled has a handle beside its tick, and leaves its list when it is turned off: `mends`), the lowest; brought into view first, since a click that scrolls would move its place
    // the page draws the list anew as the references load, and what was read is stale then: chosen again
    let free = null;
    for (let i = 0; i < 20 && !free; i++) {
      const all = (await ticks()).filter((n) => n.childCount === 0);
      const lowest = all.filter((n) => n.bounds.x === Math.min(...all.map((t) => t.bounds.x))).at(-1);
      await ask("scrollIntoView", { handle: lowest?.handle ?? 0 });
      free = (await ask("describe", { handle: lowest?.handle ?? 0 })).node ?? null;
      if (!free) await sleep(100);
    }
    const flip = async (n) => { const from = n.properties.checked; const k = (await ticks()).findIndex((t) => t.bounds.x === n.bounds.x && t.bounds.y === n.bounds.y); await c.request("element.click", { handle: (await ticks())[k]?.handle ?? 0 }, 20000); for (let i = 0; i < 30; i++) { const t = (await ticks()).find((t) => t.bounds.x === n.bounds.x && t.bounds.y === n.bounds.y); if (t && t.properties.checked === !from) return t; await sleep(100); } return null; };
    const turned = await flip(free);
    say("a click turns one", !!turned && good(turned), { free, turned });
    say("and another turns it back", !!turned && !!(await flip(turned)));
    await c.request("dialog.close", { handle: refs.handle }, 20000);
    for (let i = 0; i < 20; i++) { const up = (await c.request("dialog.list", {})).result?.dialogs ?? []; if (!up.length) break; console.log("  after the References page: " + JSON.stringify(up.map((d) => [d.kind, d.title, d.text.slice(0, 80), d.buttons.map((b) => b.caption)]))); await c.request("dialog.close", { handle: up.at(-1).handle }, 20000); await sleep(200); }
    say("the Build icon has been the same all along", (await find({ command: "tbBuild_Start" }))?.handle === build.handle && !gone(0).includes(build.handle));
  });
  const log = readFileSync(path.join(OUT, "elements-" + path.basename(exe, ".exe"), "ide.log"), "utf8");
  for (const l of log.split(/\r?\n/)) if (l.includes("automation: a reading of")) console.log("  " + l.trim());
}

// Contract 81 (plan/PLAN-elements.md): the pointer and the keyboard over the protocol, and the element actions that use them.
function packInput(dir) {
  const tree = path.join(dir, "src");
  cpSync(path.resolve("projects/debugger-facts/src"), tree, { recursive: true });
  const sources = path.join(tree, "Sources");
  // enough files for the project tree to scroll, a file to drop on a folder, and one long enough for the editor to scroll
  for (let i = 1; i <= 70; i++) writeFileSync(path.join(sources, `Extra${String(i).padStart(2, "0")}.twin`), `Module Extra${i}\r\nEnd Module\r\n`);
  mkdirSync(path.join(sources, "Inner"));
  writeFileSync(path.join(sources, "Inner", "Within.twin"), "Module Within\r\nEnd Module\r\n");
  writeFileSync(path.join(sources, "Along.twin"), "Module Along\r\nEnd Module\r\n");
  writeFileSync(path.join(sources, "Long.twin"), "Module LongModule\r\n" + "    ' a word to pick\r\n".repeat(300) + "End Module\r\n");
  const file = path.join(dir, "DebuggerFacts.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) throw new Error("tblaunch import: " + (imp.stdout || "") + (imp.stderr || ""));
  return file;
}
async function inputCase() {
  await onDebuggerFacts("input", async (x) => {
    const { c, page, openAt } = x;
    const say = (n, ok, d) => check("input: " + n, ok, d);
    const ask = async (method, params = {}) => { const r = await c.request(method, params, 30000); return r.result ?? { error: r.error?.code, message: r.error?.message, data: r.error?.data }; };
    const find = async (selector) => (await ask("element.find", { selector })).nodes?.[0] ?? null;
    const mid = (n) => ({ x: n.bounds.x + n.bounds.w / 2, y: n.bounds.y + n.bounds.h / 2 });
    const caps = x.hello.params?.capabilities ?? [];
    const names = ["input.pointer", "input.drag", "input.key", "input.text", "input.lastPress", "element.click", "element.hover", "element.scrollIntoView"];
    say("hello lists the input names", names.every((n) => caps.includes(n)), caps.filter((n) => /^(element|input)\./.test(n)));
    say("no press yet: input.lastPress is all null", Object.values(await ask("input.lastPress")).every((v) => v === null));
    const LONG = "/DebuggerFacts/Sources/Long.twin";
    await openAt(LONG, 20);
    const lineAt = (line, column) => page.evaluate(`(() => { const v = editor.getScrolledVisiblePosition({ lineNumber: ${line}, column: ${column} }); const r = editor.getDomNode().getBoundingClientRect(); return { x: r.x + v.left + 2, y: r.y + v.top + v.height / 2 }; })()`);
    const cursor = () => page.evaluate("(() => { const p = editor.getPosition(); return [p.lineNumber, p.column, editor.getModel().getLineContent(p.lineNumber)]; })()");
    const picked = () => page.evaluate("editor.getModel().getValueInRange(editor.getSelection())");

    // the pointer in the editor
    let r = await ask("input.pointer", { action: "click", ...(await lineAt(22, 5)) });
    let last = await ask("input.lastPress");
    say("a click in the editor puts the caret there, and lands on the editor", !r.error && (await cursor())[0] === 22 && last.landedOn?.role === "editor" && last.when > 0, { r, last, at: await cursor() });
    r = await ask("input.pointer", { action: "doubleClick", ...(await lineAt(24, 10)) });
    say("a double click selects the word", (await picked()) === "word", { r, picked: await picked() });

    // the keyboard
    await ask("input.pointer", { action: "click", ...(await lineAt(26, 3)) });
    await ask("input.key", { action: "press", key: "End", code: "End" });
    r = await ask("input.text", { text: "Ab 1_,;?\n' zY" });
    await sleep(300);
    const typed = await page.evaluate("[26, 27].map((n) => editor.getModel().getLineContent(n).trim())");
    say("a text with capitals, signs and a line end", !r.error && typed[0] === "' a word to pickAb 1_,;?" && typed[1] === "' zY", { r, typed });
    await ask("input.key", { action: "press", key: "Home", code: "Home", modifiers: { shift: true } });
    say("Shift+Home selects", (await picked()) === "' zY", await picked());
    await ask("input.key", { action: "press", key: "Delete", code: "Delete" });
    say("and Delete deletes", (await page.evaluate("editor.getModel().getLineContent(27).trim()")) === "");
    await ask("input.key", { action: "press", key: "a", code: "KeyA", modifiers: { ctrl: true } });
    say("Ctrl+A selects all", (await picked()).length > 5000, (await picked()).length);
    say("a character that no key types is invalidParams", (await ask("input.text", { text: "ż" })).error === "invalidParams");
    await openAt(MAIN, 11);
    const at = (await x.get()).version;
    await ask("input.key", { action: "press", key: "F9", code: "F9" });
    let g = null;
    for (let i = 0; i < 50 && !g; i++) { const b = (await ask("debugger.breakpoints")).breakpoints ?? []; if (b.length) g = b; else await sleep(100); }
    say("F9 is the IDE's: a breakpoint", g?.length === 1 && g[0].line === 11, { g, at });

    // element.click: a tab, a file's row two presses, one out of view
    const tab = await find({ role: "tab", name: "Long.twin" });
    r = await ask("element.click", { handle: tab.handle });
    last = await ask("input.lastPress");
    say("element.click on a tab shows its file, and says what the press landed on", r.node?.handle === tab.handle && !!r.landedOn && last.landedOn?.handle === r.landedOn.handle && (await page.evaluate("openEditors.selectedEditorNode.fileNode.getFullPath()")) === LONG, r);
    // the first row and the last: the tree shows the open file's by itself, and one of the two is out of view then
    const clipped = async (n) => (await ask("element.bounds", { handle: n.handle })).clipped;
    const ends = [await find({ role: "treeItem", text: "Along.twin" }), await find({ role: "treeItem", text: "Startup.twin" })];
    const before = (await clipped(ends[0])) ? ends[0] : ends[1];
    const was = await ask("element.bounds", { handle: before.handle });
    r = await ask("element.scrollIntoView", { handle: before.handle });
    const now = await ask("element.bounds", { handle: before.handle });
    say("element.scrollIntoView brings a row of the project tree into view", was.clipped && !now.clipped && JSON.stringify(r.bounds) === JSON.stringify(now.bounds), { was, r, now });
    const where = now.bounds;
    r = await ask("element.scrollIntoView", { handle: before.handle });
    say("and moves nothing when it is in view", JSON.stringify(r.bounds) === JSON.stringify(where), r);
    const other = before === ends[0] ? ends[1] : ends[0];
    const hidden = await clipped(other);
    r = await ask("element.click", { handle: other.handle, clickCount: 2 });
    await sleep(800);
    say("a double click on a row out of view: scrolled to, and its file opened", hidden && r.node?.id === other.id && (await page.evaluate("openEditors.selectedEditorNode.fileNode.getFullPath()")).endsWith("/" + other.text), { hidden, r });
    await openAt("/DebuggerFacts/Sources/Along.twin", 1);
    await x.settled();
    // the caret of a line scrolled away
    await openAt(LONG, 250);
    await page.evaluate("editor.setScrollTop(0); editor.render(true); 0");
    const caret = await find({ role: "caret" });
    r = await ask("element.scrollIntoView", { handle: caret.handle });
    await sleep(300);
    const ed = await find({ role: "editor" });
    const cb = (await ask("element.bounds", { handle: caret.handle })).bounds;
    say("the editor's caret is scrolled back into view", !r.error && cb.y >= ed.bounds.y && cb.y + cb.h <= ed.bounds.y + ed.bounds.h, { r, cb, ed: ed.bounds });
    const scrollTop = () => page.evaluate("editor.getScrollTop()");
    const t0 = await scrollTop();
    r = await ask("input.pointer", { action: "wheel", ...mid(ed), deltaY: -300 });
    await sleep(500);
    say("the wheel scrolls the editor up", !r.error && (await scrollTop()) < t0, { t0, now: await scrollTop() });

    // element.hover, and what keeps a press from its target
    const build = await find({ command: "tbBuild_Start" });
    // :hover does not hold over the icons (plan/PLAN-elements.md, fact 15)
    await page.evaluate("window.__entered = 0; document.getElementById('buildIcon').addEventListener('mouseenter', () => { window.__entered++; }); 0");
    const presses = JSON.stringify(await ask("input.lastPress"));
    r = await ask("element.hover", { handle: build.handle });
    say("element.hover: the pointer over the Build icon, no press", r.at?.x === mid(build).x && (await page.evaluate("window.__entered")) === 1 && JSON.stringify(await ask("input.lastPress")) === presses, r);
    await page.evaluate("(() => { const e = document.createElement('div'); e.id = 'aCover'; Object.assign(e.style, { position: 'fixed', left: 0, top: 0, width: '100vw', height: '100vh', zIndex: 1e6 }); document.body.append(e); })()");
    r = await ask("element.click", { handle: build.handle, waitMs: 400 });
    say("a target under another element is covered, by that one", r.error === "covered" && r.data?.by?.id === "aCover", r);
    // the cover comes as the pointer moves over the target, after the aim
    await page.evaluate("(() => { const e = document.getElementById('aCover'); e.style.display = 'none'; window.addEventListener('mousemove', () => { e.style.display = ''; }, { capture: true, once: true }); })()");
    r = await ask("element.click", { handle: build.handle, waitMs: 400 });
    say("one that something covers between the aim and the press is landedElsewhere", r.error === "landedElsewhere" && r.data?.on?.id === "aCover", r);
    await page.evaluate("document.getElementById('aCover').remove()");
    await sleep(200);
    say("nothing matches: noSuchElement", (await ask("element.click", { selector: { id: "no.such" }, waitMs: 200 })).error === "noSuchElement");
    say("a handle that is gone: stale", (await ask("element.click", { handle: 99999999, waitMs: 200 })).error === "stale");

    // a right press, and a key that closes what it opened
    await ask("input.pointer", { action: "click", ...(await lineAt((await cursor())[0], 3)), button: "right" });
    let menu = (await ask("element.wait", { selector: { id: "contextMenu" }, state: "visible", timeout: 5000 })).node;
    say("a right press opens the editor's menu", menu?.role === "menu", menu);
    await ask("input.key", { action: "press", key: "Escape", code: "Escape" });
    say("and Escape closes it", (await ask("element.wait", { selector: { id: "contextMenu" }, state: "gone", timeout: 5000 })).node === null || !(await find({ id: "contextMenu" }))?.visible);
    // a menu's item that opens a native picker: the press ends once the client has answered it
    r = await ask("element.click", { selector: { id: "rootMenuFile" } });
    menu = (await ask("element.wait", { selector: { id: "contextMenu" }, state: "visible", timeout: 5000 })).node;
    const rows = ((await ask("element.find", { selector: { role: "menuItem", within: menu?.handle }, all: true })).nodes ?? []).map((n) => n.name || n.text);
    say("element.click opens the File menu", !r.error && rows.length > 3, { r, rows });
    const opens = ask("element.click", { selector: { role: "menuItem", within: menu?.handle, textStartsWith: "Open Project" } });
    const native = (await ask("dialog.wait", { kind: "native", timeout: 10000 })).dialog;
    say("a click on Open Project brings its picker", !!native, { native, rows });
    if (native) await ask("dialog.answer", { handle: native.handle });
    r = await opens;
    say("and the click is answered once the picker is", !r.error && !!r.node, r);
    await sleep(500);

    // drags: a splitter, a tab, a file, a panel
    const width = async () => (await find({ role: "editor" })).bounds.w;
    const wide = await width();
    const edge = (await find({ role: "editor" })).bounds.x;
    const splits = (await ask("element.find", { selector: { role: "splitter" }, all: true })).nodes.filter((n) => n.visible && n.bounds.w < 20 && n.bounds.h > 100 && n.bounds.x <= edge);
    const split = splits.sort((a, b) => b.bounds.x - a.bounds.x)[0];
    r = await ask("input.drag", { from: mid(split), to: { x: mid(split).x + 60, y: mid(split).y } });
    await sleep(400);
    say("input.drag moves the splitter beside the editor", !r.error && Math.abs(wide - (await width()) - 60) < 12, { r, wide, now: await width(), split: split?.bounds });
    const tabs = async () => ((await ask("element.find", { selector: { role: "tab" }, all: true })).nodes ?? []).filter((n) => n.visible).sort((a, b) => a.bounds.x - b.bounds.x);
    let strip = await tabs();
    const order = strip.map((n) => n.name);
    const spot = (n, f) => ({ x: n.bounds.x + n.bounds.w * f, y: n.bounds.y + n.bounds.h / 2 });
    r = await ask("input.drag", { from: spot(strip[0], 0.3), to: spot(strip.at(-1), 0.7) });
    await sleep(400);
    say("a tab dropped behind the last", !r.error && (await tabs()).map((n) => n.name).join() === [...order.slice(1), order[0]].join(), { r, order, now: (await tabs()).map((n) => n.name) });
    strip = await tabs();
    r = await ask("input.drag", { from: spot(strip[0], 0.3), to: spot(strip.at(-1), 0.7), steps: 1 });
    await sleep(400);
    say("and with a single move", !r.error && (await tabs()).at(-1).handle === strip[0].handle, { r, was: strip.map((n) => n.name), now: (await tabs()).map((n) => n.name) });

    const innerRow = await find({ role: "treeItem", text: "Inner" });
    await ask("element.scrollIntoView", { handle: innerRow.handle });
    const inner = await find({ role: "treeItem", text: "Inner" });
    const along = await find({ role: "treeItem", text: "Along.twin" });
    const pointer = (action, p, more = {}) => ask("input.pointer", { action, ...p, ...more });
    await pointer("move", spot(along, 0.3));
    await pointer("down", spot(along, 0.3));
    await pointer("move", { x: spot(along, 0.3).x, y: spot(along, 0.3).y - 6 });
    await pointer("move", spot(inner, 0.3));
    let marked = (await ask("element.tree")).nodes.filter((n) => n.states.includes("dropTarget")).map((n) => [n.role, n.text || n.name]);
    say("a file held over a folder: the folder's row is the dropTarget", JSON.stringify(marked) === JSON.stringify([["treeItem", "Inner"]]), marked);
    await pointer("up", spot(inner, 0.3));
    const held = () => page.evaluate("Object.keys(fs.tree.resolvePath('twinbasic:/DebuggerFacts/Sources/Inner').entries)");
    for (let i = 0; i < 30 && (await held()).length < 2; i++) await sleep(100);
    say("and dropped there it is in the folder", (await held()).some((n) => /^along\.twin$/i.test(n)), await held());
    marked = (await ask("element.tree")).nodes.filter((n) => n.states.includes("dropTarget"));
    say("nothing is marked after the drop", marked.length === 0, marked);

    const grip = await page.evaluate("(() => { const r = debugConsolePanel.sectionHeader.gripIcon.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()");
    const panelAt = () => page.evaluate("(() => { const r = debugConsolePanel.sectionRoot.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; })()");
    const edNow = await find({ role: "editor" });
    const stood = await panelAt();
    await pointer("move", grip);
    await pointer("down", grip);
    await pointer("move", { x: grip.x + 5, y: grip.y - 5 });
    await pointer("move", { x: edNow.bounds.x + edNow.bounds.w * 0.95, y: edNow.bounds.y + edNow.bounds.h / 2 });
    marked = (await ask("element.tree")).nodes.filter((n) => n.states.includes("dropTarget")).map((n) => [n.role, n.id]);
    say("a panel held over the editor's: that is the dropTarget", marked.length === 1, marked);
    await pointer("up", { x: edNow.bounds.x + edNow.bounds.w * 0.95, y: edNow.bounds.y + edNow.bounds.h / 2 });
    await sleep(500);
    say("and dropped there it stands beside it", (await panelAt())[1] < stood[1] - 100, { stood, now: await panelAt() });
    // the pointer is a plain one again
    strip = await tabs();
    r = await ask("element.click", { handle: strip[0].handle });
    say("a click after the drags", !r.error && (await find({ role: "tab", name: strip[0].name })).states.includes("selected"), r);
  }, packInput);
}

// Contract 83 (plan/PLAN-menus.md): the menu bar, the open menus, a path walked by the library, and the commands' captions.
async function menusCase() {
  await onDebuggerFacts("menus", async (x) => {
    const { c, page, openAt } = x;
    const say = (n, ok, d) => check("menus: " + n, ok, d);
    const ask = async (method, params = {}) => { const r = await c.request(method, params, 30000); return r.result ?? { error: r.error?.code, message: r.error?.message, data: r.error?.data }; };
    const texts = (l) => (l ?? []).map((i) => i.text);
    const named = (l, t) => (l ?? []).find((i) => i.text === t);
    const caps = x.hello.params?.capabilities ?? [];
    say("hello lists the menus", ["menu.bar", "menu.items", "menu.open", "menu.invoke", "menu.close", "menu.changed"].every((n) => caps.includes(n)), caps.filter((n) => /^menu\./.test(n)));
    await c.request("subscribe", { events: ["menu.changed"] });
    const changes = (at) => c.lines.slice(at).filter((m) => m.event === "menu.changed").length;
    let r = await ask("menu.bar");
    say("the bar, File to Help", texts(r.items).join() === "File,Edit,View,Project,Format,Debug,Run,Tools,Add-Ins,Window,Help" && r.items.every((i) => i.enabled && i.submenu && i.bounds.w > 0 && /^rootMenu/.test(i.id)), r.items);
    say("nothing open", JSON.stringify(await ask("menu.items")) === '{"open":[]}');

    let at = c.lines.length;
    r = await ask("menu.open", { path: ["File"] });
    const open = named(r.items, "Open Project...");
    say("menu.open File", open?.command === "tbProject_Open" && open.keys === "CTRL+O" && open.enabled && !open.submenu && r.items.some((i) => i.separator) && changes(at) > 0, r);
    say("menu.items says the same", JSON.stringify((await ask("menu.items")).open) === JSON.stringify([r.items]));
    const el = (await ask("element.find", { selector: { role: "menuItem", text: "Open Project..." } })).nodes?.[0];
    say("the item as an element has its command too", el?.properties.command === "tbProject_Open" && el.enabled, el);
    say("menu.close", JSON.stringify(await ask("menu.close")) === "{}" && JSON.stringify(await ask("menu.items")) === '{"open":[]}');
    let t = Date.now();
    r = await ask("menu.open", { path: ["window", "&Panel Features"] });
    say("a submenu, its path in any case, its ticks", r.items?.length === 6 && r.items.filter((i) => i.checked === true).length === 5 && (await ask("menu.items")).open?.length === 2, { ms: Date.now() - t, r });
    // the menu that is open is closed first
    r = await ask("menu.invoke", { path: ["Window", "Theme", "Light"] });
    for (let i = 0; i < 30 && (await page.evaluate("liveIDEOptions.colorTheme")).toLowerCase() !== "light"; i++) await sleep(100);
    say("menu.invoke Window > Theme > Light", !r.error && (await page.evaluate("liveIDEOptions.colorTheme")).toLowerCase() === "light" && (await ask("menu.items")).open.length === 0, r);
    r = await ask("menu.open", { path: ["Window", "Theme"] });
    say("the theme's tick, and none on the other", named(r.items, "Light")?.checked === true && named(r.items, "Dark")?.checked === false, r.items);
    await ask("menu.close");

    // Edit has each name twice, one hidden: with the focus in the editor the editor's is the one there
    await openAt(MAIN, 11);
    await page.evaluate("editor.focus(); 0");
    r = await ask("menu.open", { path: ["Edit"] });
    const shown = texts(r.items).filter(Boolean);
    say("no name twice in Edit", new Set(shown).size === shown.length && named(r.items, "Select All")?.command === "tbEditor_SelectAll", shown);
    // a menu closed by Escape does not give the focus back to the editor (as for a person), so the editor's items are off in the next
    await ask("menu.close");
    const back = await page.evaluate("editor.hasTextFocus()");
    r = await ask("menu.open", { path: ["Edit"] });
    say("after a menu closed by Escape the editor has no focus, and Edit is another", back === false && named(r.items, "Select All")?.command !== "tbEditor_SelectAll", { back, item: named(r.items, "Select All") });
    await ask("menu.close");
    await page.evaluate("editor.focus(); 0");
    r = await ask("menu.invoke", { path: ["Edit", "Select All"] });
    for (let i = 0; i < 20 && (await page.evaluate("editor.getSelection().endLineNumber")) < 5; i++) await sleep(100);
    say("Edit > Select All selects the editor's text", !r.error && (await page.evaluate("editor.getModel().getValueInRange(editor.getSelection()).length")) > 100, r);

    // what a path cannot do
    r = await ask("menu.invoke", { path: ["Format", "Align"], waitMs: 300 });
    say("an item that is off: disabled", r.error === "disabled" && r.data?.path?.join() === "Format,Align", r);
    r = await ask("menu.open", { path: ["File", "No Such"], waitMs: 300 });
    say("no such item: noSuchElement", r.error === "noSuchElement", r);
    r = await ask("menu.open", { path: ["File", "Close Project"], waitMs: 1000 });
    say("one with no submenu: invalidParams", r.error === "invalidParams", r);
    await ask("menu.close");

    // a context menu
    const line = await page.evaluate("(() => { const v = editor.getScrolledVisiblePosition({ lineNumber: 11, column: 9 }); const r = editor.getDomNode().getBoundingClientRect(); return { x: r.x + v.left + 2, y: r.y + v.top + v.height / 2 }; })()");
    await ask("input.pointer", { action: "click", ...line, button: "right" });
    for (let i = 0; i < 20; i++) { r = await ask("menu.items"); if (r.open.length) break; await sleep(100); }
    say("the editor's context menu by a right press", r.open.length === 1 && named(r.open[0], "Go To Definition")?.command === "tbEditor_GoToDefinition", texts(r.open[0]));
    say("and closed", JSON.stringify(await ask("menu.close")) === "{}");

    // File > Open Project...: the picker answered, and the click ends
    const invoking = ask("menu.invoke", { path: ["File", "Open Project..."] });
    const native = (await ask("dialog.wait", { kind: "native", timeout: 10000 })).dialog;
    if (native) await ask("dialog.answer", { handle: native.handle });
    r = await invoking;
    say("File > Open Project... brings its picker, and ends once it is answered", native?.picker === "openProject" && !r.error, { native, r });

    // a menu put on the bar, as an add-in's is
    at = c.lines.length;
    await page.evaluate("(() => { const e = createDOMElement(undefined, 'div', 'menuItem'); e.innerText = 'My Add-in'; e.onmousedown = () => showContextMenu(e, e.offsetLeft, 25, [{ name: 'Do It', action: () => {} }]); customMenusStart.parentNode.insertBefore(e, customMenusStart); window.__mine = e; })()");
    for (let i = 0; i < 20 && !changes(at); i++) await sleep(100);
    r = await ask("menu.open", { path: ["My Add-in"] });
    say("a menu added to the bar is told and opens", changes(at) > 0 && texts(r.items).join() === "Do It" && r.items[0].command === undefined, r);
    await ask("menu.close");
    await page.evaluate("window.__mine.remove()");

    // the commands' names
    r = await ask("command.list");
    const withName = r.commands.filter((k) => k.caption !== k.id);
    say("captions for the commands that the menus name", withName.length > 200 && withName.length < r.commands.length, { named: withName.length, of: r.commands.length });
    const cap = async (id) => (await ask("command.get", { id })).caption;
    const got = [await cap("tbProject_Open"), await cap("tbEditor_GoToDefinition"), await cap("tbDebugConsole_ExecuteCode")];
    say("one from the bar, one with two names, and one in no menu", got.join("|") === "Open Project...|Definition|tbDebugConsole_ExecuteCode", got);
  });
}

// Contract 83: menus in a window too low for them: what cannot be reached has no bounds, and no press goes astray.
async function menusLow() {
  await onProject("menuslow", packDebuggerFacts, async (x) => {
    const { c } = x;
    const say = (n, ok, d) => check("menuslow: " + n, ok, d);
    const ask = async (method, params = {}) => { const r = await c.request(method, params, 30000); return r.result ?? { error: r.error?.code, data: r.error?.data }; };
    const h = x.ready.params.window.clientSize.h ?? x.ready.params.window.clientSize.height;
    let r = await ask("menu.open", { path: ["View"] });
    const items = (r.items ?? []).filter((i) => !i.separator);
    const drawn = items.filter((i) => i.bounds);
    console.log("  the window is " + JSON.stringify(x.ready.params.window.clientSize) + "; " + drawn.length + " of " + items.length + " items can be reached");
    say("some items of View are out of reach, and have no bounds", drawn.length > 0 && drawn.length < items.length && drawn.every((i) => i.bounds.y + i.bounds.h / 2 < h), { h, first: items[0], last: items.at(-1) });
    const out = items.find((i) => !i.bounds && i.enabled);
    r = await ask("menu.invoke", { path: ["View", out?.text ?? "none"], waitMs: 400 });
    say("such an item is notVisible", r.error === "notVisible", { out, r });
    await ask("menu.close");
    const near = drawn.find((i) => i.enabled && /_ShowPanel$/.test(i.command ?? ""));
    if (near) { r = await ask("menu.invoke", { path: ["View", near.text] }); say("one in reach is run", !r.error, { near, r }); }
  }, { configure: { window: { clientSize: { w: 1000, h: 420 } } } });
}

// Contract 83: Quick Find's widget among the elements, in the editor.
async function quickFind() {
  await onDebuggerFacts("quickfind", async (x) => {
    const { c, page, openAt } = x;
    const say = (n, ok, d) => check("quickfind: " + n, ok, d);
    const ask = async (method, params = {}) => { const r = await c.request(method, params, 30000); return r.result ?? { error: r.error?.code, message: r.error?.message, data: r.error?.data }; };
    await openAt(MAIN, 11);
    await page.evaluate("editor.focus(); 0");
    const ed = (await ask("element.find", { selector: { role: "editor" } })).nodes[0];
    const within = async (selector) => (await ask("element.find", { selector: { within: ed.handle, ...selector }, all: true })).nodes ?? [];
    say("the editor has the focus, and no Find box is visible", ed.focused && !(await within({ role: "textBox", name: "Find" })).some((n) => n.visible), ed);
    await ask("command.execute", { id: "tbFindWidget_ShowReplace" });
    const find = (await ask("element.wait", { selector: { within: ed.handle, role: "textBox", name: "Find" }, state: "visible", timeout: 5000 })).node;
    say("Quick Replace's Find box, in the editor", find?.bounds.w > 50 && find.properties.value === "", find);
    const all = (await within({})).filter((n) => /^(textBox|button|checkBox|label)$/.test(n.role) && n.visible);
    console.log("  the widget: " + all.map((n) => n.role + " " + (n.name || n.text)).join(" | "));
    say("its controls by name", ["textBox Find", "textBox Replace", "button Replace All", "button Replace", "button Next Match", "button Previous Match", "button Close", "button Toggle Replace", "checkBox Match Case", "checkBox Match Whole Word", "checkBox Use Regular Expression", "checkBox Find in Selection", "checkBox Preserve Case"].every((k) => all.some((n) => n.role + " " + n.name === k)));
    await ask("element.click", { handle: find.handle });
    await ask("input.text", { text: "sub" });
    await sleep(400);
    const now = (await ask("element.describe", { handle: find.handle })).node;
    const count = (await within({ role: "label" })).find((n) => n.visible && / of /.test(n.text));
    say("typed into: its value, the focus in it and not the editor's, and the count", now.properties.value === "sub" && now.focused && !(await ask("element.describe", { handle: ed.handle })).node.focused && !!count, { now, count });
    const box = (await within({ role: "checkBox", name: "Match Case" }))[0];
    await ask("element.click", { handle: box.handle });
    await sleep(200);
    const ticked = (await ask("element.describe", { handle: box.handle })).node;
    say("Match Case, clicked, is checked", box.properties.checked === false && ticked.properties.checked === true && ticked.states.includes("checked"), { box, ticked });
    const press = await ask("element.click", { selector: { within: ed.handle, role: "button", name: "Close" } });
    let still = true;
    for (let i = 0; i < 30 && still; i++) { await sleep(100); still = (await ask("element.describe", { handle: find.handle })).node?.visible ?? false; }
    say("a press on Close lands on it, and the widget is hidden", press.landedOn?.name === "Close" && !still, press);
  });
}

// Contract 81: the client leaves with a file held over a folder, and the IDE goes on.
async function inputLeft() {
  const dir = path.join(OUT, "inputleft-" + path.basename(exe, ".exe"));
  mkdirSync(dir, { recursive: true });
  const file = packInput(dir);
  const page = await pageDriver(dir);
  const { run, name } = await start("inputleft", [file, "--log", path.join(dir, "ide.log")], { TBLAUNCH_TEST_PAGE_SCRIPT: page.script });
  const say = (n, ok, d) => check("inputleft: " + n, ok, d);
  try {
    const c = await connect(name, run);
    await c.request("configure", { onDisconnect: "stay" });
    await c.event("ready", 60000);
    await page.evaluate("fs.tree.resolvePath('twinbasic:/DebuggerFacts/Sources').expand(); 0");
    await sleep(500);
    const row = async (text) => (await c.request("element.wait", { selector: { role: "treeItem", text }, state: "visible", timeout: 10000 }, 15000)).result.node;
    const spot = (n) => ({ x: n.bounds.x + n.bounds.w * 0.3, y: n.bounds.y + n.bounds.h / 2 });
    await c.request("element.scrollIntoView", { handle: (await row("Inner")).handle });
    const [from, to] = [spot(await row("Along.twin")), spot(await row("Inner"))];
    await page.evaluate("window.__told = []; for (const t of ['dragstart', 'drop', 'dragend', 'mouseup']) window.addEventListener(t, (e) => { if (e.isTrusted) window.__told.push(t); }, true); 0");
    await c.request("input.pointer", { action: "move", ...from });
    await c.request("input.pointer", { action: "down", ...from });
    await c.request("input.pointer", { action: "move", x: from.x, y: from.y - 6 });
    await c.request("input.pointer", { action: "move", ...to });
    say("the file is held over the folder", (await row("Inner")).states.includes("dropTarget"));
    c.close();
    let told = [];
    for (let i = 0; i < 50 && !told.includes("dragend"); i++) { await sleep(100); told = await page.evaluate("window.__told"); }
    say("the drag ends with nothing dropped", told.join() === "dragstart,dragend", told);
    const held = await page.evaluate("Object.keys(fs.tree.resolvePath('twinbasic:/DebuggerFacts/Sources/Inner').entries)");
    say("the file is where it was", held.length === 1, held);
    say("tblaunch goes on", run.exited && !(await Promise.race([run.exited.then(() => true), sleep(500).then(() => false)])));
  } catch (e) {
    say("ran", false, e.message);
  } finally {
    run.launcher.kill();
    await run.exited;
    page.close();
  }
}

// Contract 80: what add-ins put in the page, several of the install's loaded: their toolbar buttons and tool windows.
async function elementAddins() {
  const install = (await docsImport("scripts/lib/tb-install.mjs")).listIdes().find((i) => String(i.build) === process.env.TB_BETA);
  const shipped = path.join(path.dirname(install.exe), "addins");
  const A = path.join(OUT, "elementaddins-given-" + path.basename(exe, ".exe"));
  for (const arch of ["win32", "win64"]) {
    mkdirSync(path.join(A, arch), { recursive: true });
    for (const n of ["tbGlobalSearchAddIn1.dll", "tbDataExplorerAddin.dll", "tbDiffCompareAddin.dll", "tbHexEditorAddin.dll"]) copyFileSync(path.join(shipped, arch, n), path.join(A, arch, n));
  }
  await onProject("elementaddins", packDebuggerFacts, async (x) => {
    const { c, page } = x;
    const say = (n, ok, d) => check("elementaddins: " + n, ok, d);
    const tree = async () => (await c.request("element.tree", {}, 30000)).result ?? { nodes: [], children: {} };
    const wait = async (selector, state) => (await c.request("element.wait", { selector, state, timeout: 20000 }, 25000)).result?.node ?? null;
    // the page is not told whose a button is, and with several add-ins loaded its id leaves the name out
    const button = await wait({ id: "addin//GlobalSearchAddInButton" }, "visible");
    say("Global Search's button on the toolbar, its add-in not named among four", button?.role === "button" && button.name === "Global Search", button);
    const hidden = (await tree()).nodes.find((n) => n.id === "toolWindow/GlobalSearchAddInData");
    say("its tool window, hidden", hidden?.role === "toolWindow" && !hidden.visible && hidden.text === "", hidden);
    await page.evaluate("document.getElementById('addinButton-GlobalSearchAddInButton').onclick(); 0");
    const input = await wait({ id: "toolWindow/GlobalSearchAddInData/searchBarInput" }, "visible");
    say("shown by the button: its search box, by the add-in's own id", input?.role === "textBox" && input.bounds.w > 0, input);
    const hit = (await c.request("element.hitTest", { x: input.bounds.x + input.bounds.w / 2, y: input.bounds.y + input.bounds.h / 2 }, 20000)).result;
    say("the hit test finds it, inside the tool window", hit?.node.handle === input.handle && hit.path.includes(hidden.handle), hit);
    const t = await tree();
    const shown = t.nodes.find((n) => n.handle === hidden.handle);
    say("the tool window's name is its title", shown?.visible && /global search/i.test(shown.name), shown);
    say("what is not drawn is not visible, and the text behind the window is not told", !t.nodes.some((n) => /myRoot/.test(n.text) || (/currently unavailable/.test(n.text) && n.visible)), t.nodes.filter((n) => /unavailable|myRoot/.test(n.text)));
  }, { args: ["--addins", A] });
}

// Contract 88 (plan/PLAN-mends.md): a box's greyed buttons, an add-in's ticked menu entries, the ticks of Enabled Libraries, and the controls
// that only say what they are, in an add-in's tool window and in the Object Browser. The add-in is experiments/mends-facts/addin.
async function mendsCase() {
  const A = path.join(OUT, "mends-addins-" + path.basename(exe, ".exe"));
  for (const arch of ["win32", "win64"]) {
    const b = spawnSync(exe, ["build", path.resolve("experiments/mends-facts/addin/MendsAddin"), "--arch", arch, "--out", path.join(A, arch), "--ide", INSTALL.exe], { encoding: "utf8", windowsHide: true });
    if (b.status !== 0) { check("mends: the add-in builds for " + arch, false, (b.stdout || "") + (b.stderr || "")); return; }
  }
  await onProject("mends", packDebuggerFacts, async (x) => {
    const { c, page } = x;
    const say = (n, ok, d) => check("mends: " + n, ok, d);
    const ask = async (method, params = {}) => { const r = await c.request(method, params, 30000); return r.result ?? { error: r.error?.code, message: r.error?.message }; };
    const under = async (root) => (await ask("element.find", { selector: { within: root, visibleFirst: false }, all: true })).nodes ?? [];
    await ask("console.wait", { since: 0, pattern: "[MendsAddin] registered", timeout: 20000 });
    await page.evaluate("new Promise((ok) => openEditors.openFile(fs.tree.resolvePath('twinbasic:" + MAIN + "'), false, false, false, 1, 1, undefined, () => setTimeout(ok, 500)))");

    // ---- an add-in's menu entries
    const ticks = (r) => Object.fromEntries((r.items ?? []).filter((i) => !i.separator).map((i) => [i.text, i.checked ?? "none"]));
    let r = ticks(await ask("menu.open", { path: ["Mends"] }));
    say("an add-in's entries, each ticked or not, but one with a submenu", JSON.stringify(r) === JSON.stringify({ Ticked: true, Plain: false, Cleared: false, Pictured: false, "Ticked picture": true, Greyed: false, "Ticked greyed": true, More: "none" }), r);
    r = ticks(await ask("menu.open", { path: ["Mends", "More"] }));
    say("in a submenu of its", r["Ticked inside"] === true, r);
    r = ticks(await ask("menu.open", { path: ["File"] }));
    say("in the IDE's own menu, whose other items have none", r["Mends ticked"] === true && r["Mends plain"] === false && r["Open Project..."] === "none", r);
    await ask("menu.close");

    // ---- the controls an add-in made
    const win = (await ask("toolWindow.list")).windows?.find((w) => w.id === "MendsControls");
    let all = await under(win?.root ?? 0);
    const named = (l, name) => l.find((n) => n.name === name);
    const row = named(all, "Mends row");
    say("a row that says it is one: its state, its tooltip, no text of its own", row?.role === "listItem" && row.text === "" && row.states.join() === "collapsed" && row.properties.tooltip === "A row of the facts'", row);
    const parts = row ? (await under(row.handle)).map((n) => [n.text, n.properties.tooltip ?? null]) : [];
    say("and holds its parts", JSON.stringify(parts) === '[["First",null],["Second","From the facts"]]', parts);
    const text = (l, t) => l.find((n) => n.text === t);
    say("a button that is pressed, and one greyed", text(all, "Toggle")?.states.includes("pressed") && text(all, "Toggle").enabled && text(all, "Greyed")?.role === "button" && !text(all, "Greyed").enabled, [text(all, "Toggle"), text(all, "Greyed")]);
    say("a group and what takes the focus are elements, what only lays out is not", named(all, "A group")?.role === "panel" && all.length === 12, all.map((n) => [n.role, n.name, n.text]));

    // ---- a button half below the tool window's lower edge: scrolled to and pressed (tbIDEAutomation 0.59.2)
    const cut = await page.evaluate(`(() => {
      const host = [...document.querySelectorAll('*')].find((e) => e.shadowRoot && e.persistenceId === 'MendsControls');
      const box = host.shadowRoot.querySelector('#mendsBox');
      const pad = document.createElement('div'), b = document.createElement('button'), after = document.createElement('div');
      b.textContent = 'Half hidden'; b.style.cssText = 'display:block;height:24px;width:120px'; after.style.height = '200px'; window.__halfHits = 0; b.onclick = () => { window.__halfHits++; };
      box.append(pad, b, after);
      let holds = host; while (holds && !/auto|scroll/.test(getComputedStyle(holds).overflowY)) holds = holds.parentElement;
      const edge = (holds || host).getBoundingClientRect().bottom; pad.style.height = Math.max(0, edge - 8 - b.getBoundingClientRect().top) + 'px';
      const r = b.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { top: r.top, bottom: r.bottom, edge, scrolls: !!holds, over: at && (at.id || at.className) };
    })()`);
    all = await under(win?.root ?? 0);
    r = await ask("element.click", { handle: text(all, "Half hidden")?.handle ?? 0 });
    say("a button half below the edge of its tool window is scrolled to and pressed", !r.error && (await page.evaluate("window.__halfHits")) === 1, { r, cut });

    // ---- a box's greyed button, and the ticks under Enabled Libraries
    const open = async (id) => { await ask("command.execute", { id }); return (await ask("dialog.wait", { kind: "dialog", timeout: 15000 })).dialog; };
    const shut = async () => { for (let i = 0; i < 10; i++) { const up = (await ask("dialog.list")).dialogs ?? []; if (!up.length) return; await ask("dialog.close", { handle: up.at(-1).handle }); await sleep(200); } };
    const enabled = async (caption) => (await ask("dialog.list")).dialogs?.at(-1)?.buttons.find((b) => b.caption === caption)?.enabled;
    let box = await open("tbProject_ShowReferences");
    say("Apply Changes is greyed, Cancel is not", (await enabled("Apply Changes")) === false && (await enabled("Cancel")) === true, box?.buttons);
    r = await ask("dialog.answer", { handle: box?.handle ?? 0, button: "Apply Changes" });
    say("an answer with the greyed one is disabled, and the box stays", r.error === "disabled" && (await ask("dialog.list")).dialogs.length === 1, r);
    await c.request("element.wait", { selector: { role: "checkBox", within: box?.handle }, state: "visible", timeout: 10000 }, 15000);
    const LIST = ".referencesListNew > .referencesListRow";
    let rows = 0;
    for (let i = 0; i < 50 && !rows; i++) { await sleep(100); rows = await page.evaluate("document.querySelectorAll('" + LIST + " .tbpsRefDragIcon').length"); }
    // each row's own tick, where the page draws it
    const drawn = () => page.evaluate("[...document.querySelectorAll('" + LIST + "')].map((w) => { const t = w.querySelector('.referencesListColEnabled').lastElementChild; const r = t.getBoundingClientRect(); return { x: r.x, y: r.y, on: t.className === 'tickIcon2', free: !w.querySelector('.tbpsRefDragDisabled'), name: w.innerText.replace(/\\s+/g, ' ').slice(0, 60) }; })");
    const told = async () => { const t = (await ask("element.find", { selector: { role: "checkBox", within: box.handle, visibleFirst: false }, all: true })).nodes ?? []; return (await drawn()).map((d) => ({ d, n: t.find((n) => Math.abs(n.bounds.x - d.x) < 1 && Math.abs(n.bounds.y - d.y) < 1) })); };
    let list = await told();
    say("every library enabled has its tick, a check box as the page draws it", rows > 0 && list.length === rows && list.every(({ d, n }) => n && n.properties.checked === d.on), { rows, list: list.map(({ d, n }) => [d.name, d.on, d.free, n?.role, n?.properties]) });
    say("and the handle beside it, with its tooltip", (await under(box.handle)).some((n) => n.text === "\u283f" && n.properties.tooltip === "Drag to reorder"));
    const free = list.find(({ d, n }) => d.free && n);
    r = await ask("element.click", { handle: free?.n.handle ?? 0 });
    let turned = false;
    for (let i = 0; i < 30 && !turned; i++) { await sleep(100); list = await told(); turned = list.length === rows - 1 && !list.some(({ d }) => d.name === free?.d.name); }
    say("a click on one turns it off: it leaves the list, whose other ticks are as they were", !r.error && turned && list.every(({ d, n }) => n && n.properties.checked === d.on), { r, free, now: (await drawn()).map((d) => [d.name, d.on]) });
    let on = false;
    for (let i = 0; i < 30 && !on; i++) { on = await enabled("Apply Changes"); if (!on) await sleep(100); }
    say("and Apply Changes is greyed no more", on === true);
    await shut();

    // ---- the Object Browser
    box = await open("tbShowObjectBrowser");
    await c.request("element.wait", { selector: { role: "listItem", within: box?.handle }, state: "visible", timeout: 15000 }, 20000);
    all = await under(box?.handle ?? 0);
    const lists = all.filter((n) => n.role === "list");
    say("the Object Browser's three lists, by name", lists.map((n) => n.name).join() === "Components,Members,Search results", lists);
    const items = async (name) => (await under(lists.find((n) => n.name === name)?.handle ?? 0)).filter((n) => n.role === "listItem");
    let comps = await items("Components");
    say("its components are rows, one selected", comps.length >= 2 && comps.filter((n) => n.states.includes("selected")).length === 1, comps);
    const other = comps.find((n) => !n.states.includes("selected"));
    const inRow = (await under(other?.handle ?? 0)).map((n) => n.text);
    say("a row holds its glyph and its name", inRow.length === 2 && /^(Startup|Other)$/.test(inRow[1]), inRow);
    await ask("element.click", { handle: other?.handle ?? 0 });
    let chosen = null;
    for (let i = 0; i < 30 && !chosen; i++) { await sleep(100); comps = await items("Components"); chosen = comps.find((n) => n.name === other?.name && n.states.includes("selected")); }
    say("a press chooses another, and it alone is selected", !!chosen && comps.filter((n) => n.states.includes("selected")).length === 1, comps);
    const press = async () => Object.fromEntries((await under(box.handle)).filter((n) => ["Browse", "Results", "Aa"].includes(n.text)).map((n) => [n.text, n]));
    let b = await press();
    say("Browse is pressed, Results and Aa are not", b.Browse?.states.includes("pressed") && !b.Results?.states.includes("pressed") && !b.Aa?.states.includes("pressed"), b);
    await ask("element.click", { handle: b.Results?.handle ?? 0 });
    for (let i = 0; i < 30 && !b.Results?.states.includes("pressed"); i++) { await sleep(100); b = await press(); }
    say("and the other way round after a press on Results", b.Results?.states.includes("pressed") && !b.Browse?.states.includes("pressed"), b);
    say("the splitter between the lists has its tooltip as its name", (await under(box.handle)).some((n) => n.name === "Drag to resize component and member panes" && n.properties.tooltip === n.name));
    await shut();
  }, { args: ["--addins", A] });
}

// Contract 86: the panels, Global Search's tool window and the layouts, each change made by the page's own functions or by a press.
async function layoutCase() {
  const install = (await docsImport("scripts/lib/tb-install.mjs")).listIdes().find((i) => String(i.build) === process.env.TB_BETA);
  const shipped = path.join(path.dirname(install.exe), "addins");
  const A = path.join(OUT, "layout-given-" + path.basename(exe, ".exe"));
  for (const arch of ["win32", "win64"]) {
    mkdirSync(path.join(A, arch), { recursive: true });
    copyFileSync(path.join(shipped, arch, "tbGlobalSearchAddIn1.dll"), path.join(A, arch, "tbGlobalSearchAddIn1.dll"));
  }
  await onProject("layout", packDebuggerFacts, async (x) => {
    const { c, page } = x;
    const say = (n, ok, d) => check("layout: " + n, ok, d);
    const caps = x.hello.params?.capabilities ?? [];
    say("hello lists the domain", ["layout.get", "layout.show", "layout.hide", "layout.float", "layout.dock", "layout.set", "layout.reset", "layout.changed", "toolWindow.list", "toolWindow.show", "toolWindow.hide"].every((n) => caps.includes(n)), caps.filter((n) => /^(layout|toolWindow)\./.test(n)));
    await c.request("subscribe", { events: ["layout.changed"] });
    const changes = (at) => c.lines.slice(at).filter((m) => m.event === "layout.changed").length;
    const layout = async () => (await c.request("layout.get", {}, 20000)).result;
    const windows = async () => (await c.request("toolWindow.list", {}, 20000)).result.windows;
    const of = (l, id) => l.panels.find((p) => p.id === id);
    const run = (js) => page.evaluate(js + "; 0");
    // the layout once it is as asked, or as it is after 5 s
    const until = async (ok) => { let l; for (let i = 0; i < 50; i++) { l = await layout(); if (ok(l, await windows())) return l; await sleep(100); } return l; };
    let l = await until((_, w) => w.length === 1);
    const sides = (l) => Object.fromEntries(l.panels.filter((p) => p.docked).map((p) => [p.id, p.side ?? null]));
    const DEFAULT = { TOOLBAR: "top", TOOLBOX: "left", EDITOR: null, "DEBUG CONSOLE": "bottom", PROBLEMS: "bottom", "CALL STACK": "bottom", VARIABLES: "bottom", "PROJECT EXPLORER": "right", PROPERTIES: "right" };
    const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
    say("the default layout: 18 panels of the IDE's and one of an add-in's, and each docked one's side", l.panels.length === 19 && same(sides(l), DEFAULT) && l.active === "<DEFAULT>" && l.saved.join() === "<DEFAULT>,<FULLSCREEN>", { sides: sides(l), active: l.active, saved: l.saved });
    say("a title is what the header says, and the id where it says nothing", of(l, "PROBLEMS").title === "DIAGNOSTICS" && of(l, "TOOLBAR").title === "TOOLBAR" && of(l, "FIND REPLACE").title === "FIND / REPLACE", l.panels.map((p) => [p.id, p.title]));
    say("a docked one has a place and no stacking, a closed one no place", of(l, "EDITOR").bounds.w > 0 && of(l, "EDITOR").z === 0 && of(l, "EDITOR").shown && !of(l, "WATCHES").shown && of(l, "WATCHES").bounds === null, [of(l, "EDITOR"), of(l, "WATCHES")]);
    let w = (await windows())[0];
    const node = (await c.request("element.find", { selector: { id: "toolWindow/GlobalSearchAddInData" } }, 20000)).result.nodes[0];
    say("the tool window, hidden, its root the element's handle, its add-in the only one", w.id === "GlobalSearchAddInData" && w.title === "GLOBAL SEARCH" && !w.visible && w.root === node?.handle && w.addin !== "" && of(l, "ADDIN_GlobalSearchAddInData").addin === w.addin && !of(l, "ADDIN_GlobalSearchAddInData").shown, { w, node, panel: of(l, "ADDIN_GlobalSearchAddInData") });

    let at = c.lines.length, was = l.version;
    await run("executeIdeCommand('tbDebugConsole_HidePanel')");
    l = await until((l) => !of(l, "DEBUG CONSOLE").shown);
    say("a panel closed: an event, a new version, and no layout in use", !of(l, "DEBUG CONSOLE").shown && l.active === "" && changes(at) > 0 && l.version > was, { p: of(l, "DEBUG CONSOLE"), active: l.active, events: changes(at) });
    await run("executeIdeCommand('tbDebugConsole_ShowPanel'); executeIdeCommand('tbWatches_ShowPanel')");
    l = await until((l) => of(l, "WATCHES").shown);
    const [d, e] = [of(l, "DEBUG CONSOLE"), of(l, "WATCHES")];
    say("two shown: they float, the later in front", d.shown && !d.docked && d.side === undefined && e.bounds.x === 100 && e.bounds.y === 100 && e.z > d.z && d.z > 0, [d, e]);
    await run("Object.assign(document.getElementById('WATCHES').style, { left: '250px', top: '300px' })");
    // the lower one's own edge, which the other does not cover
    await c.request("input.pointer", { action: "click", x: d.bounds.x + 50, y: d.bounds.y + d.bounds.h - 1 }, 20000);
    l = await until((l) => of(l, "DEBUG CONSOLE").z > of(l, "WATCHES").z);
    say("a press brings the other to the front", of(l, "DEBUG CONSOLE").z > of(l, "WATCHES").z && of(l, "WATCHES").bounds.x === 250, [of(l, "DEBUG CONSOLE"), of(l, "WATCHES")]);

    // the box that asks for its name, filled and answered with Enter at once: twenty names, and the one used from here on last
    const wrong = [];
    await run("window.__busy = setInterval(() => { const t = performance.now(); while (performance.now() - t < 120); }, 140)");
    for (let i = 0; i <= 20; i++) {
      const name = i < 20 ? "Name \"" + i + "'" : "Mine";
      const from = c.lines.length;
      await run("executeIdeCommand('tbPanels_SaveCurrentPanelLayoutAs')");
      const box = (await c.request("dialog.wait", { title: "Save current IDE panel layout...", timeout: 10000 }, 15000)).result?.dialog;
      if (i === 0) {
        say("the box that asks for its name has one text field", box?.fields.length === 1 && box.fields[0].kind === "text" && box.fields[0].label === "Name:" && box.fields[0].value === "" && box.fields[0].bounds.w > 0, box);
        const no = await c.request("dialog.setField", { handle: box.handle, field: "nope", value: "x" }, 10000);
        say("a field it does not have: noSuchElement", no.error?.code === "noSuchElement", no);
        await c.request("dialog.setField", { handle: box.handle, field: box.fields[0].id, value: "first" }, 10000);
        let v; for (let k = 0; k < 30 && v !== "first"; k++) { await sleep(100); v = (await c.request("dialog.list", {})).result.dialogs[0]?.fields[0]?.value; }
        say("dialog.list has its new value", v === "first", v);
      }
      const set = await c.request("dialog.setField", { handle: box.handle, field: box.fields[0].id, value: name }, 10000);
      const key = await c.request("input.key", { action: "press", key: "Enter", code: "Enter" }, 10000);
      const l2 = await until((l) => l.active === name);
      if (set.error || key.error || l2.active !== name) { wrong.push([name, l2.active, set.error ?? null, key.error ?? null]); await run("cancelAllModalDialogs()"); if (wrong.length > 2) break; }
    }
    await run("clearInterval(window.__busy)");
    say("each of 21 saved under the name its box was given, the page busy", wrong.length === 0, wrong);
    await run("for (const n of Object.keys(customPanelLayouts)) if (n !== 'Mine') delete customPanelLayouts[n]; savePanelsConfiguration(); setActivePanelLayoutName('Mine')");
    l = await until((l) => l.active === "Mine" && l.saved.length === 3);
    say("a layout saved is in use, after the two built in", l.active === "Mine" && l.saved.join() === "<DEFAULT>,<FULLSCREEN>,Mine", { active: l.active, saved: l.saved });
    await run("setActivePanelLayoutName('<FULLSCREEN>')");
    l = await until((l) => l.active === "<FULLSCREEN>");
    say("the full screen layout: what it does not have is not shown", same(sides(l), { TOOLBAR: "top", TOOLBOX: "left", EDITOR: null, PROPERTIES: "right" }) && !of(l, "PROJECT EXPLORER").shown, sides(l));
    await run("setActivePanelLayoutName('Mine')");
    l = await until((l) => l.active === "Mine");
    say("the saved one again, its floating panel where it was", of(l, "WATCHES").bounds.x === 250 && of(l, "WATCHES").bounds.y === 300, of(l, "WATCHES"));
    await run("closePanelBySectionHeader(codeEditorDockablePanel._this.sectionHeader)");
    l = await until((l) => !of(l, "EDITOR").shown);
    say("with the editor closed no panel has a side", !of(l, "EDITOR").shown && Object.values(sides(l)).every((s) => s === null) && of(l, "TOOLBOX").docked, sides(l));
    await run("setActivePanelLayoutName('<DEFAULT>')");
    l = await until((l, w) => l.active === "<DEFAULT>" && w.length === 1);
    say("the default again", same(sides(l), DEFAULT), sides(l));

    await until((_, w) => w.length === 1 && !w[0].visible);
    await sleep(500);
    await run("document.getElementById('addinButton-GlobalSearchAddInButton').onclick()");
    // the panels are asked for before the windows: both are waited for, or the panels could be those of before
    l = await until((l, w) => w[0]?.visible && of(l, "ADDIN_GlobalSearchAddInData")?.shown);
    w = (await windows())[0];
    const p = of(l, "ADDIN_GlobalSearchAddInData");
    say("the tool window shown by its add-in, where its panel is", w.visible && !w.docked && p.shown && JSON.stringify(p.bounds) === JSON.stringify(w.bounds) && p.bounds.w > 200, { w, p });
    // the IDE's own fault, kept (plan/PLAN-layout.md, decision 4)
    await run("setActivePanelLayoutName('<DEFAULT>')");
    await until((l, w) => l.active === "<DEFAULT>" && w[0] && !w[0].visible);
    await sleep(500);
    const lost = (await windows())[0];
    const tree = (await c.request("element.tree", {}, 30000)).result.nodes;
    say("a layout used while it floats: the IDE loses it; listed still, with its root, which is no element any more", lost?.root === w.root && lost.title === "GLOBAL SEARCH" && !lost.visible && lost.bounds === null && !tree.some((n) => n.handle === w.root), lost);
  }, { args: ["--addins", A] });
}

// Contract 86: the eight actions on the panels, the tool window and the layouts, and those that are refused.
async function layoutActs() {
  const install = (await docsImport("scripts/lib/tb-install.mjs")).listIdes().find((i) => String(i.build) === process.env.TB_BETA);
  const shipped = path.join(path.dirname(install.exe), "addins");
  const A = path.join(OUT, "layoutacts-given-" + path.basename(exe, ".exe"));
  for (const arch of ["win32", "win64"]) {
    mkdirSync(path.join(A, arch), { recursive: true });
    copyFileSync(path.join(shipped, arch, "tbGlobalSearchAddIn1.dll"), path.join(A, arch, "tbGlobalSearchAddIn1.dll"));
  }
  await onProject("layoutacts", packDebuggerFacts, async (x) => {
    const { c, page } = x;
    const say = (n, ok, d) => check("layoutacts: " + n, ok, d);
    const ask = async (method, params = {}) => { const t = Date.now(); const r = await c.request(method, { timeout: 8000, ...params }, 15000); return { ...(r.result ?? { error: r.error?.code, message: r.error?.message, data: r.error?.data }), ms: Date.now() - t }; };
    const layout = async () => (await c.request("layout.get", {}, 20000)).result;
    const tool = async () => (await c.request("toolWindow.list", {}, 20000)).result.windows[0];
    // what layout.get says right after an answer: nothing is waited for
    const of = async (id) => (await layout()).panels.find((p) => p.id === id);
    const at = (p, x0, y, w, h) => p.shown && !p.docked && [p.bounds.x, p.bounds.y, p.bounds.w, p.bounds.h].every((v, i) => Math.abs(v - [x0, y, w, h][i]) < 1);
    const ID = "GlobalSearchAddInData", PANEL = "ADDIN_" + ID;
    for (let i = 0; i < 100 && !(await tool()); i++) await sleep(100);

    let r = await ask("layout.hide", { panel: "PROBLEMS" });
    let p = await of("PROBLEMS");
    say("hide: answered with no bounds, and it is closed", r.bounds === null && !p.shown, { r, p });
    r = await ask("layout.hide", { panel: "PROBLEMS" });
    say("hide of a closed one: nothing to do", r.bounds === null, r);
    r = await ask("layout.show", { panel: "PROBLEMS" });
    p = await of("PROBLEMS");
    say("show: it floats, where the answer says, and does not flash", JSON.stringify(r.bounds) === JSON.stringify(p.bounds) && at(p, 100, 100, p.bounds.w, p.bounds.h) && !(await page.evaluate("problemsPanel.tree.sectionRoot.classList.contains('flashElement')")), { r, p });
    await ask("layout.show", { panel: "WATCHES" });
    r = await ask("layout.float", { panel: "PROBLEMS", rect: { x: 220, y: 140, w: 400, h: 250 } });
    p = await of("PROBLEMS");
    say("float of one that floats: moved, and in front", !r.error && at(p, 220, 140, 400, 250) && p.z > (await of("WATCHES")).z, { r, p });
    await ask("layout.float", { panel: "VARIABLES", rect: { x: 300, y: 200, w: 320, h: 240 } });
    p = await of("VARIABLES");
    say("float of a docked one", at(p, 300, 200, 320, 240), p);
    await ask("layout.float", { panel: "OUTLINE", rect: { x: 340, y: 220, w: 300, h: 260 } });
    p = await of("OUTLINE");
    say("float of a closed one", at(p, 340, 220, 300, 260), p);

    const editor = async () => (await of("EDITOR")).bounds;
    for (const side of ["left", "right", "top", "bottom"]) {
      r = await ask("layout.dock", { panel: "PROBLEMS", target: "EDITOR", side });
      p = await of("PROBLEMS");
      const e = await editor();
      const there = { left: p.bounds.x + p.bounds.w <= e.x + 1, right: p.bounds.x >= e.x + e.w - 1, top: p.bounds.y + p.bounds.h <= e.y + 1, bottom: p.bounds.y >= e.y + e.h - 1 }[side];
      say("dock " + side + " of the editor", !r.error && p.docked && p.side === side && p.z === 0 && there, { r, p, e });
    }
    r = await ask("layout.dock", { panel: "HISTORY", target: "PROJECT EXPLORER", side: "bottom" });
    p = await of("HISTORY");
    say("dock of a closed one", !r.error && p.docked && p.side === "right", { r, p });

    const before = JSON.stringify((await layout()).panels);
    const refused = [];
    for (const [target, side] of [["EDITOR", "tab"], ["OUTLINE", "left"], ["CALL STACK", "left"]]) {
      if (target === "CALL STACK") await ask("layout.hide", { panel: target });
      const was = target === "CALL STACK" ? JSON.stringify((await layout()).panels) : before;
      r = await ask("layout.dock", { panel: "PROBLEMS", target, side });
      refused.push([target, side, r.error, r.message, r.ms, JSON.stringify((await layout()).panels) === was]);
    }
    say("dock as a tab, beside a floating one and beside a closed one: refused at once, nothing changed", refused.every(([, , code, why, ms, same]) => code === "refused" && why && ms < 3000 && same), refused);
    say("and the page is whole", await page.evaluate("!!document.body && !!document.getElementById('rootTop')"));
    r = await ask("layout.show", { panel: "NOPE" });
    say("a panel it does not have: noSuchElement", r.error === "noSuchElement" && r.data.panel === "NOPE", r);

    r = await ask("layout.reset");
    let l = await layout();
    say("reset: the default layout", !r.error && l.active === "<DEFAULT>" && l.panels.filter((q) => q.docked).length === 9 && !l.panels.some((q) => q.shown && !q.docked), { r, active: l.active });
    r = await ask("layout.set", { name: "<FULLSCREEN>" });
    l = await layout();
    say("set of a built-in one", !r.error && l.active === "<FULLSCREEN>" && l.panels.filter((q) => q.docked).length === 4, { r, active: l.active });
    r = await ask("layout.set", { name: "Nope" });
    say("set of one that is not saved: noSuchElement", r.error === "noSuchElement", r);
    await ask("layout.reset");

    // the add-in makes its window again after each layout used
    const made = async () => { let w; for (let i = 0; i < 50; i++) { w = await tool(); if (w && (await c.request("element.find", { selector: { id: "toolWindow/" + ID } }, 20000)).result.nodes[0]?.handle === w.root) break; await sleep(100); } await sleep(300); return tool(); };
    await made();
    r = await ask("toolWindow.show", { id: ID });
    let w = await tool();
    say("toolWindow.show", !r.error && w.visible && !w.docked && w.bounds.w > 200, { r, w });
    r = await ask("toolWindow.hide", { id: ID });
    w = await tool();
    say("toolWindow.hide", !r.error && !w.visible && w.bounds === null, { r, w });
    await ask("layout.float", { panel: PANEL, rect: { x: 200, y: 130, w: 420, h: 380 } });
    p = await of(PANEL);
    say("its panel floated while it is hidden: shown there", at(p, 200, 130, 420, 380) && (await tool()).visible, p);
    r = await ask("layout.dock", { panel: PANEL, target: "DEBUG CONSOLE", side: "right" });
    w = await tool();
    say("docked", !r.error && w.visible && w.docked, { r, w });
    await ask("toolWindow.hide", { id: ID });
    w = await tool();
    say("hidden while docked: it keeps its place", !w.visible && w.docked && w.bounds.w > 0, w);
    await ask("toolWindow.show", { id: ID });
    say("and shown in it", (await tool()).visible);
    const root = (await tool()).root;
    r = await ask("layout.hide", { panel: PANEL });
    w = await made();
    say("its panel hidden is its close box: the add-in makes another", !r.error && r.bounds === null && w.root !== root && !w.visible, { r, w, root });

    // the IDE's own fault (plan/PLAN-layout.md, decision 4): lost, and then a saved layout that docks it fails half applied
    await ask("layout.dock", { panel: PANEL, target: "EDITOR", side: "right" });
    await page.evaluate("saveCurrentPanelLayoutAs('WithTool'); 0");
    for (let i = 0; i < 50 && (await layout()).active !== "WithTool"; i++) await sleep(100);
    await ask("layout.reset");
    await made();
    await ask("toolWindow.show", { id: ID });
    await ask("layout.reset");
    w = await tool();
    r = await ask("toolWindow.show", { id: ID });
    const f = await ask("layout.float", { panel: PANEL, rect: { x: 200, y: 130, w: 420, h: 380 } });
    say("a lost one cannot be shown or floated: refused", !w.visible && r.error === "refused" && f.error === "refused" && /lost/.test(r.message), { w, r, f });
    r = await ask("layout.set", { name: "WithTool" });
    say("a layout that docks the lost one: refused, as the IDE fails at it", r.error === "refused" && r.ms < 3000, r);
    r = await ask("layout.reset");
    l = await layout();
    say("the default after that is whole", !r.error && l.active === "<DEFAULT>" && l.panels.filter((q) => q.docked).length === 9, { r, active: l.active, docked: l.panels.filter((q) => q.docked).map((q) => q.id) });
  }, { args: ["--addins", A] });
}

// Contract 80: the form designer open. Its controls are the designer domain's, not served: this says what a reading gives of it.
async function elementForm() {
  const pack = (dir) => {
    const file = path.join(dir, "form.twinproj");
    const imp = spawnSync(exe, ["import", file, path.resolve("projects/form-ocx/src")], { encoding: "utf8", windowsHide: true });
    if (imp.status !== 0) throw new Error("tblaunch import: " + (imp.stdout || "") + (imp.stderr || ""));
    return file;
  };
  await onProject("elementform", pack, async (x) => {
    const { c, page } = x;
    const say = (n, ok, d) => check("elementform: " + n, ok, d);
    await x.settled();
    const items = (await c.request("project.files", {}, 20000)).result?.items ?? [];
    let form = items.find((i) => i.type === "designer")?.path;
    for (const i of items.filter((i) => i.type === "folder")) form ??= (await c.request("project.files", { folder: i.path }, 20000)).result?.items?.find((e) => e.type === "designer")?.path;
    say("the project has a form", !!form, items.map((i) => i.path));
    const before = (await c.request("element.tree", {}, 30000)).result.nodes;
    await page.evaluate("openEditors.openFile(fs.tree.resolvePath('twinbasic:" + form + "'), false, false, false, 1, 1); 0");
    const tab = (await c.request("element.wait", { selector: { role: "tab", name: path.posix.basename(form) }, state: "visible", timeout: 20000 }, 25000)).result?.node;
    await sleep(2500);
    const t0 = Date.now();
    const r = (await c.request("element.tree", {}, 30000)).result;
    const had = new Set(before.map((n) => n.handle));
    const more = r.nodes.filter((n) => !had.has(n.handle));
    say("its tab, and the tree read with the designer open", tab?.properties.file === form && r.nodes[0].role === "window", { tab, count: r.nodes.length, ms: Date.now() - t0 });
    const roles = {};
    for (const n of more) roles[n.role] = (roles[n.role] ?? 0) + 1;
    console.log("  new: " + JSON.stringify(roles));
    for (const n of more.filter((n) => n.visible).slice(0, 40)) console.log("  element: " + JSON.stringify([n.id, n.role, n.name, n.text.slice(0, 40), Object.values(n.bounds).map(Math.round)]));
  });
}

// What reading every file's breakpoints costs at the open of tblaunch's own project, the one the job's build packed.
async function breakpointsOwn() {
  await onProject("breakpointsown", (dir) => { const f = path.join(dir, "tblaunch.twinproj"); copyFileSync(path.join(path.dirname(exe), "tblaunch.twinproj"), f); return f; }, async (x) => {
    await x.c.when(() => /automation: the breakpoints of/.test(readFileSync(x.log, "utf8")), 1, "").catch(() => null);
    let m = null;
    for (let i = 0; i < 200 && !m; i++) { await sleep(100); m = /the breakpoints of \{"files":(\d+),"ms":(\d+)\}/.exec(readFileSync(x.log, "utf8")); }
    check("breakpointsown: tblaunch's own sources read", Number(m?.[1]) > 80, m?.[0]);
    const t = Date.now();
    const r = await x.c.request("debugger.setBreakpoint", { file: "/" + (await x.page.evaluate("Object.keys(fs.tree.rootFolder.entries)[0]")) + "/Sources/Session.twin", line: 700 }, 20000);
    check("breakpointsown: one asked for in its largest file is answered", !!(r.result || r.error?.code === "refused"), { r, ms: Date.now() - t });
  });
}

async function debuggerErrors() {
  await onDebuggerFacts("debuggererrors", async (x) => {
    const { c, get, go, told } = x;
    const say = (n, ok, d) => check("debuggererrors: " + n, ok, d);
    const press = (button) => c.request("debugger.errorPanel.press", { button }, 15000);
    const isPanel = (p, header, text) => p?.header === header && p.text === text && p.frame === 0 && p.buttons.join("|") === "Try Again (Resume)|Ignore (Resume Next)|Stop|Search Online" && p.bounds?.w > 0 && p.bounds.h > 0;
    const NINE = ["Run-time error 9 (00000009)", "Subscript out of range"];
    let r = await press("Stop");
    say("no panel: refused", r.error?.code === "refused", r);
    let at = c.lines.length;
    let g = await x.runAt(MAIN, 46);
    const panel = async () => { for (let i = 0; i < 50 && !g.errorPanel; i++) { await sleep(100); g = await get(); } return g; };
    await panel();
    const printed = c.lines.findIndex((m, i) => i >= at && m.event === "console.line" && m.params.line.text === "failing");
    say("an error: paused, error, its panel, the line printed first", atPlace(g, MAIN, 46, "error") && isPanel(g.errorPanel, ...NINE) && printed >= 0 && printed < c.lines.findIndex((m, i) => i >= at && m.event === "debugger.stopped"), { g, told: told(at) });
    say("one stop and one panel told", (told(at).match(/stopped error 46/g) ?? []).length === 1 && (told(at).match(/panel true/g) ?? []).length === 1 && !told(at).includes("panel false"), told(at));
    r = await press("Nope");
    say("a button it has not: noSuchElement", r.error?.code === "noSuchElement" && r.error.data?.button === "Nope", r);
    // another file shown: the panel goes, and comes back with the file
    at = c.lines.length;
    await x.openAt(OTHER, 1);
    g = await get();
    const away = { panel: g.errorPanel, ok: atPlace(g, MAIN, 46, "error") };
    await x.openAt(MAIN, 46);
    g = await get();
    await panel();
    say("another file shown and back: the panel gone and back, the pause the same", away.panel === null && away.ok && isPanel(g.errorPanel, ...NINE) && !told(at).includes("stopped"), { away, told: told(at) });
    at = c.lines.length;
    r = await press("Try Again (Resume)");
    g = await x.idle();
    await panel();
    say("Try Again: the same error again, told as a stop", isEmpty(r) && atPlace(g, MAIN, 46, "error") && told(at).includes("stopped error 46"), { r, told: told(at) });
    at = c.lines.length;
    r = await press("Ignore (Resume Next)");
    g = await x.idle();
    say("Ignore: the program goes on to its end", isEmpty(r) && atRest(g) && told(at).includes("panel false") && c.lines.slice(at).some((m) => m.event === "console.line" && m.params.line.text === "after the error"), { r, told: told(at), g });
    g = await x.runAt(MAIN, 57);
    await panel();
    say("an error with a source: the description alone", isPanel(g.errorPanel, "Run-time error -2147220991 (80040201)", "a described error"), g.errorPanel);
    // Search Online opens no browser
    r = await press("Search Online");
    g = await x.idle();
    say("Search Online: taken, and still paused", isEmpty(r) && g.paused && g.reason === "error", { r, g });
    r = await press("Stop");
    g = await x.idle();
    say("Stop: ended", isEmpty(r) && atRest(g), { r, g });
    // an error in another file, four calls deep, by console.execute
    const e = await c.request("console.execute", { text: "FailsInOther" }, 15000);
    g = await x.idle();
    await panel();
    say("an error in another file: its place and the whole stack", e.result?.reason === "error" && atPlace(g, OTHER, 13, "error") && g.callStack.map((f) => f.text + " " + f.place.line).join() === "Deep 13,Deep 10,Deep 10,FailsInOther 52", { e, g });
    await x.page.evaluate("document.querySelector('.errorWidget .codicon-close').click(); new Promise((ok) => setTimeout(ok, 300))");
    g = await get();
    say("the panel closed by its cross: null, still paused for the error", g.errorPanel === null && atPlace(g, OTHER, 13, "error"), g);
    say("the stop command ends it", atRest(await go("tbDebug_Stop")));
    g = await x.runAt(MAIN, 61);
    say("a failed Debug.Assert is an error", atPlace(g, MAIN, 61, "error"), g);
    await go("tbDebug_Stop");
  });
}

// ---- the editor (contract 84, plan/PLAN-editor.md)
const LONG = "/DebuggerFacts/Sources/Long.twin";
const BIG = "/DebuggerFacts/Sources/Big.twin";
function packEditor(dir) {
  const tree = path.join(dir, "src");
  cpSync(path.resolve("projects/debugger-facts/src"), tree, { recursive: true });
  const sources = path.join(tree, "Sources");
  const code = (n) => Array.from({ length: n }, (_, i) => `    Public Function Number${i}() As Long\r\n        Dim value As Long\r\n        value = ${i}\r\n        Number${i} = value\r\n    End Function\r\n`).join("");
  writeFileSync(path.join(sources, "Long.twin"), `Module LongModule\r\n${code(119)}End Module\r\n`);
  writeFileSync(path.join(sources, "Big.twin"), `Module BigModule\r\n${code(1600).replaceAll("Number", "Big")}End Module\r\n`);
  mkdirSync(path.join(tree, "Resources"), { recursive: true });
  writeFileSync(path.join(tree, "Resources", "words.txt"), "some words\r\n");
  const file = path.join(dir, "DebuggerFacts.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) throw new Error("tblaunch import: " + (imp.stdout || "") + (imp.stderr || ""));
  return file;
}
async function onEditor(variant, then, pack = packEditor) {
  await onProject(variant, pack, async (x) => {
    const { c } = x;
    await c.request("subscribe", { events: ["editor.*"] });
    const ask = async (method, params = {}) => { const r = await c.request("editor." + method, params, 30000); return r.result ?? { error: r.error?.code, message: r.error?.message, data: r.error?.data }; };
    const told = (from, event) => c.lines.slice(from).filter((m) => m.event === "editor." + event).map((m) => m.params);
    await then({ ...x, ask, told, say: (n, ok, d) => check(variant + ": " + n, ok, d), tab: async (file) => (await ask("tabs")).tabs.find((t) => t.file === file) });
  });
}
const place = (line, column) => ({ line, column });

// Contract 87: the compiler's language service by request. Lang.twin is never opened but where it says so.
const LANG = "/DebuggerFacts/Sources/Lang.twin";
const LANG_TEXT = ["Module LangModule", '    [Description("Adds two numbers.")]', "    Public Function AddTwo(ByVal first As Long, Optional ByVal second As Long = 2) As Long", "        AddTwo = first + second", "    End Function", "    Public Sub UseIt()",
  "        Dim thing As Collection", "        Dim n As Long", "        n = AddTwo(1, 2)", "        Set thing = New Collection", "        thing.Add n", '        MsgBox "x", vbOKOnly', "        n = AddTwo(AddTwo(3, 4), 5)", "        ' a comment", "    End Sub", "End Module", ""];
function packLang(dir) {
  const tree = path.join(dir, "src");
  cpSync(path.resolve("projects/debugger-facts/src"), tree, { recursive: true });
  writeFileSync(path.join(tree, "Sources", "Lang.twin"), LANG_TEXT.join("\r\n"));
  mkdirSync(path.join(tree, "Resources"), { recursive: true });
  writeFileSync(path.join(tree, "Resources", "words.txt"), "some words\r\n");
  const file = path.join(dir, "DebuggerFacts.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) throw new Error("tblaunch import: " + (imp.stdout || "") + (imp.stderr || ""));
  return file;
}
// the place right after `before` in the line that begins with `start`
const langAt = (start, before) => { const i = LANG_TEXT.findIndex((l) => l.trim().startsWith(start)); return { file: LANG, line: i + 1, column: LANG_TEXT[i].indexOf(before) + before.length + 1 }; };
// everything the page sends the language connection from here on
const RECORD = `(() => { window.__sent = []; const p = Object.getPrototypeOf(lspSocket), r = p.request; p.request = function (m, a) { window.__sent.push([m, JSON.parse(JSON.stringify(a ?? null))]); return r.apply(this, arguments); }; })(); 0`;
async function languageCase() {
  await onEditor("language", async (x) => {
    const { c, page, ask: editor, say } = x;
    const caps = x.hello.params?.capabilities ?? [];
    say("hello lists the domain", ["hover", "definition", "completion", "signatureHelp", "pending"].every((n) => caps.includes("language." + n)), caps.filter((n) => /^language\./.test(n)));
    await page.evaluate(RECORD);
    const key = await page.evaluate("compilerPassKey");
    const ask = async (method, params = {}) => { const t = Date.now(); const r = await c.request("language." + method, { timeout: 8000, ...params }, 15000); return { ...(r.result ?? { error: r.error?.code, message: r.error?.message, data: r.error?.data }), ms: Date.now() - t }; };
    let r = await ask("hover", langAt("n = AddTwo(1", "AddT"));
    say("a hover in a file never opened, with its documentation", /^Function AddTwo/.test(r.markdown) && /Adds two numbers\./.test(r.markdown), r);
    const none = [];
    for (const p of [langAt("Dim n", "Di"), langAt("' a comment", "' a c"), { file: LANG, line: 9, column: 2 }, { file: LANG, line: 999, column: 1 }]) none.push((await ask("hover", p)).markdown);
    say("null for a keyword, a comment, a blank place and past the end", none.every((m) => m === null), none);
    r = await ask("definition", langAt("n = AddTwo(1", "AddT"));
    say("a definition", JSON.stringify(r.places) === JSON.stringify([{ file: LANG, line: 3, column: 5 }]), r);
    r = await ask("definition", langAt("MsgBox", "MsgB"));
    say("one in a package, whose text can be read there", r.places?.length === 1 && /\/Packages\/VBA\/Sources\/Interaction\.twin$/.test(r.places[0].file) && /MsgBox/.test((await editor("text", { file: r.places[0].file })).text?.split(/\r?\n/)[r.places[0].line - 1]), r);
    say("none for a keyword", (await ask("definition", langAt("Dim n", "Di"))).places?.length === 0);

    r = await ask("completion", langAt("thing.Add", "thing."));
    say("a completion, without the details", r.items?.length === 11 && r.incomplete === false && r.items.some((i) => i.label === "Add" && i.kind === "function" && i.insertText === "Add" && i.detail === "" && i.declaredAt === null), r.items?.slice(0, 3));
    r = await ask("completion", { ...langAt("n = AddTwo(1", "n = "), lazy: true });
    const item = (l) => r.items?.find((i) => i.label === l);
    say("lazy: each of " + r.items?.length + " with its type and where it is declared, a keyword with neither", r.items?.length > 1000 && item("AddTwo")?.detail === "Long" && JSON.stringify(item("AddTwo").declaredAt) === JSON.stringify({ file: LANG, line: 3, column: 1 }) && item("thing")?.detail === "Collection" && item("thing").kind === "variable" && item("True")?.kind === "keyword" && item("True").declaredAt === null && r.ms < 3000,
      { ms: r.ms, AddTwo: item("AddTwo"), thing: item("thing"), True: item("True") });
    const many = await Promise.all(Array.from({ length: 6 }, () => ask("completion", { ...langAt("n = AddTwo(1", "n = "), lazy: true })));
    say("six at once: each has its details, or is refused with the reason", many.every((m) => (m.items ? m.items.find((i) => i.label === "AddTwo").detail === "Long" : m.error === "refused" && /another list/.test(m.message))), many.map((m) => m.error ?? m.items.length));
    r = await ask("signatureHelp", langAt("n = AddTwo(1", "AddTwo(1, "));
    say("the signature as the editor words it, its documentation, the parameter from 0", r.signatures?.length === 1 && r.signatures[0].startsWith("Function AddTwo(ByVal first As Long") && /Adds two numbers\./.test(r.documentation[0]) && r.active === 0 && r.parameter === 1, r);
    r = await ask("signatureHelp", langAt("MsgBox", "MsgBox "));
    say("one without brackets, of a package's", r.signatures?.[0]?.startsWith("Function MsgBox(") && /in VBA\.Interaction/.test(r.documentation[0]) && r.parameter === 0, { s: r.signatures, p: r.parameter });
    r = await ask("signatureHelp", langAt("Dim n", "Dim "));
    say("none outside a call", r.signatures?.length === 0 && r.documentation.length === 0, r);

    r = await ask("hover", { file: "/DebuggerFacts/Sources/Nope.twin", line: 1, column: 1 });
    say("a file that is not there: noSuchElement", r.error === "noSuchElement" && r.data.file === "/DebuggerFacts/Sources/Nope.twin", r);
    const words = [];
    for (const m of ["hover", "definition", "completion", "signatureHelp"]) words.push(await ask(m, { file: "/DebuggerFacts/Resources/words.txt", line: 1, column: 1 }));
    say("one that is no code: refused at once", words.every((w) => w.error === "refused" && w.ms < 2000), words);

    // typed, and asked before the compiler can have it: answered for the new text
    await editor("open", { file: LANG, line: 9, column: 1 });
    const stale = [];
    for (let i = 0; i < 10; i++) {
      await page.evaluate("editor.executeEdits('x', [{ range: new monaco.Range(9, 1, 9, 1), text: '        Dim fresh" + i + " As Double\\n        fresh" + i + " = 1\\n' }]); 0");
      const h = await ask("hover", { file: LANG, line: 10, column: 11 });
      const k = await ask("completion", { file: LANG, line: 10, column: 9 });
      if (!/fresh\d As Double/.test(h.markdown ?? "") || !h.markdown.includes("fresh" + i) || !k.items?.some((q) => q.label === "fresh" + i)) stale.push([i, h, k.items?.length ?? k]);
    }
    say("ten times an edit with a hover and a completion right after it: each knows the new text", stale.length === 0, stale);

    // the count
    for (let i = 0; i < 50 && (await ask("pending")).count; i++) await sleep(100);
    say("at rest nothing is out", (await ask("pending")).count === 0);
    // an answer held by the client, on this channel from tbIDEAutomation 0.59.1 on
    await c.request("subscribe", { events: ["test.responseHeld"] });
    const hold = await c.request("test.holdResponse", { channel: "language", method: "textDocument/hover" });
    const from = c.lines.length;
    const held = ask("hover", langAt("Module", "Mod"));
    const ended = await Promise.race([held.then(() => "the hover"), sleep(700).then(() => "the release")]);
    const heldNow = (await ask("pending")).count;
    await c.request("test.releaseResponses", {});
    const after = await held;
    say("an answer held on the channel language: counted meanwhile, and given once released", !hold.error && ended === "the release" && heldNow === 1 && after.markdown !== undefined && c.lines.slice(from).some((m) => m.event === "test.responseHeld"), { hold, ended, heldNow, after, events: c.lines.slice(from).filter((m) => m.event) });
    // the compiler's answers kept from the page by the page itself
    const counted = async () => { let n = 0; for (let i = 0; i < 30 && !n; i++) { await sleep(50); n = (await ask("pending")).count; } return n; };
    await page.evaluate("window.__kept = []; lspSocket.onReceivedObject = function (o) { window.__kept.push(o); }; editor.executeEdits('x', [{ range: new monaco.Range(1, 1, 1, 1), text: ' ' }]); 0");
    let count = await counted();
    const waits = ask("hover", langAt("Module", "Mod"));
    const first = await Promise.race([waits.then(() => "the hover"), sleep(700).then(() => "the release")]);
    const still = (await ask("pending")).count;
    await page.evaluate("delete lspSocket.onReceivedObject; for (const o of window.__kept) lspSocket.onReceivedObject(o); 0");
    await waits;
    await sleep(500);
    say("an edit that has no answer yet is counted, and a hover waits for it", count > 0 && still > 0 && first === "the release" && (await ask("pending")).count === 0, { count, still, first });
    const calls = [];
    for (const [line, before] of [['        MsgBox("x")', '        MsgBox('], ['        Call MsgBox("x")', '        Call MsgBox('], ['        thing.Add(n)', '        thing.Add('], ['        AddTwo(1)', '        AddTwo(']]) {
      await editor("replace", { range: { start: { file: LANG, line: 9, column: 1 }, end: { file: LANG, line: 10, column: 1 } }, text: line + "\n" });
      const s = await ask("signatureHelp", { file: LANG, line: 9, column: before.length + 1 });
      if (!s.signatures?.length || s.documentation.length !== s.signatures.length) calls.push([line, s]);
    }
    say("a signature for a call that is a statement, just put in", calls.length === 0, calls);
    await c.request("test.holdResponse", { channel: "debugger", method: "completions" });
    await page.evaluate("debugConsoleEntry.focus(); debugConsoleEntry.value = '? Lang'; debugConsoleEntry.setSelectionRange(6, 6); showIntellisenseNow(); 0");
    count = await counted();
    await c.request("test.releaseResponses", {});
    await sleep(200);
    say("the DEBUG CONSOLE's list is counted", count === 1 && (await ask("pending")).count === 0, { count });
    await page.evaluate("debugConsoleEntry.value = ''; 0");

    // the forms that end the compiler
    const sent = await page.evaluate("window.__sent");
    const of = (m) => sent.filter(([k]) => k === "textDocument/" + m).map(([, a]) => a);
    say("every completion was sent with the version and the caret's place, and no row without a number was asked about", of("completion").length > 20 && of("completion").every((a) => Number.isInteger(a.textDocument.version) && Number.isInteger(a.origCaretLine) && Number.isInteger(a.origCaretColumn))
      && of("lazyCompletion").length > 0 && of("lazyCompletion").every((a) => a.requests.every((q) => Number.isInteger(q.i))), { completions: of("completion").length, details: of("lazyCompletion").length });
    say("and the compiler lives", key === (await page.evaluate("compilerPassKey")));
  }, packLang);
}
// with the compiler restarted in the middle: no request is left without its answer
async function languageLate() {
  await onEditor("languagelate", async (x) => {
    const { c, say } = x;
    const all = [];
    let going = true;
    const asker = (async () => { while (going) { const t = Date.now(); all.push(c.request(["language.hover", "language.completion", "language.signatureHelp"][all.length % 3], { ...langAt("n = AddTwo(1", "AddTwo("), timeout: 8000 }, 15000).then((r) => [r.error?.code ?? "answered", Date.now() - t, r.error?.message])); await sleep(25); } })();
    await sleep(300);
    const r = await c.request("compiler.restart", {}, 30000);
    await c.request("wait.idle", { for: ["compiler"], timeout: 30000 }, 40000);
    await sleep(500);
    going = false;
    await asker;
    const got = await Promise.all(all);
    const by = {};
    for (const [k] of got) by[k] = (by[k] || 0) + 1;
    say("asked all through a restart: each answered, or compilerDown", r.result && got.every(([k]) => k === "answered" || k === "compilerDown") && by.answered > 5 && by.compilerDown > 0, { by, slowest: Math.max(...got.map((g) => g[1])), said: [...new Set(got.map((g) => g[2]))] });
    const h = await c.request("language.hover", langAt("n = AddTwo(1", "AddT"), 15000);
    say("and after it", /AddTwo/.test(h.result?.markdown ?? ""), h);
    say("nothing is left in the count", (await c.request("language.pending", {})).result?.count === 0);
  }, packLang);
}
const at = (g, file, line, column) => g.file === file && g.kind === "code" && g.line === line && g.column === column && g.focused === true;

async function editorCase() {
  await onEditor("editor", async (x) => {
    const { c, page, ask, told, say, tab } = x;
    const caps = x.hello.params?.capabilities ?? [];
    const names = ["get", "text", "tabs", "open", "setCursor", "setSelection", "replace", "setText", "undoTo", "closeTab", "selectTab", "revealLine", "positionRect", "find", "changed", "editAcknowledged", "revealed", "tabsChanged"].map((n) => "editor." + n);
    say("hello lists the editor's names, and none of what is withheld", names.every((n) => caps.includes(n)) && !caps.some((n) => /^editor\.(setHiddenRanges|hiddenRanges)$/.test(n)), caps.filter((n) => /^(editor|language)\./.test(n)));
    let g = await ask("get");
    say("with no file open: file and kind null", g.file === null && g.kind === null && g.selections.length === 0, g);

    // the cursor of an open is final, and one put right after it stays, although the page puts its own back for 700 ms
    let from = c.lines.length;
    g = await ask("open", { file: LONG, line: 300, column: 5 });
    say("a file opened for the first time at a place", at(g, LONG, 300, 5) && g.lineText === "        Number59 = value" && g.lineCount === 598 && g.visibleRange.firstLine <= 300 && g.visibleRange.lastLine >= 300 && g.selection === null, g);
    say("editor.revealed tells of it", told(from, "revealed").some((p) => p.file === LONG && p.line === 300), told(from, "revealed"));
    await ask("open", { file: OTHER });
    g = await ask("open", { file: LONG, line: 200 });
    say("another, and back at a line with no column", at(g, LONG, 200, 1), g);
    g = await ask("setCursor", place(210, 3));
    await sleep(900);
    say("a cursor put at once after an open is still there 0.9 s later", at(g, LONG, 210, 3) && at(await ask("get"), LONG, 210, 3), await ask("get"));
    await page.evaluate("debugConsoleEntry.focus(); 0");
    for (const end = Date.now() + 3000; (await ask("get")).focused && Date.now() < end; ) await sleep(50);
    say("the focus elsewhere: focused false", (await ask("get")).focused === false);
    g = await ask("setSelection", { range: { start: { file: LONG, ...place(210, 9) }, end: { file: LONG, ...place(210, 17) } } });
    say("a selection takes the focus back", g.focused && g.selectedText === "Number41" && g.selections.length === 1 && g.selection.start.column === 9, g);
    g = await ask("setCursor", place(9999, 9999));
    say("a place past the end is the last", g.line === 598, { line: g.line, column: g.column });

    // the view
    await ask("revealLine", { line: 100, at: "top" });
    g = await ask("get");
    say("revealLine at the top, the cursor where it was", g.visibleRange.firstLine === 100 && g.line === 598, g.visibleRange);
    let r = await ask("positionRect", place(100, 5));
    say("positionRect of a place in view", r.visible && r.rect.w > 3 && r.rect.h > 10, r);
    r = await ask("positionRect", place(400, 5));
    say("one out of view: visible false", r.visible === false && !r.error, r);
    await ask("revealLine", { line: 400, at: "center" });
    say("and revealed: true", (await ask("positionRect", place(400, 5))).visible === true);
    say("a place outside the text is invalidParams", (await ask("positionRect", place(9999, 1))).error === "invalidParams");
    r = await ask("find", { text: "Number41" });
    say("find: every place", r.places?.length === 2 && r.places[0].file === LONG && r.places[0].line === 207 && r.places[1].line === 210, r);
    await page.evaluate("editor.setPosition({ lineNumber: 2, column: 1 }); editor.focus(); executeIdeCommand('tbEditor_Fold'); new Promise((ok) => setTimeout(ok, 600))");
    await ask("revealLine", { line: 2, at: "top" });
    r = [await ask("positionRect", place(2, 5)), await ask("positionRect", place(4, 5)), await ask("positionRect", place(8, 5))];
    say("a line in a fold is not visible, those about it are", r[0].visible && !r[1].visible && r[2].visible, r);

    // the tabs
    let t = await ask("tabs");
    say("the tabs", t.tabs.length === 2 && t.tabs.every((y) => y.name && y.closeBounds?.w > 0 && y.bounds.w > 0 && !y.loading && !y.dirty) && t.tabs.find((y) => y.file === LONG).selected, t);
    from = c.lines.length;
    const other = await tab(OTHER);
    say("selectTab", JSON.stringify(await ask("selectTab", { handle: other.handle })) === "{}" && (await ask("get")).file === OTHER && told(from, "tabsChanged").length > 0);
    say("closeTab of a clean one", JSON.stringify(await ask("closeTab", { handle: other.handle })) === "{}");
    t = await ask("tabs");
    g = await ask("get");
    say("it is gone, first of the closed, and the other is active", t.tabs.length === 1 && t.recentlyClosed[0] === OTHER && g.file === LONG, { t, file: g.file });

    // what is no code, and what is not opened
    g = await ask("open", { file: "/DebuggerFacts/Resources/words.txt" });
    say("a text file", g.file === "/DebuggerFacts/Resources/words.txt" && g.lineText === "some words" && g.focused, g);
    r = await ask("open", { file: LONG + ".nope" });
    say("a file that is not there", r.error === "noSuchElement" && r.data?.file === LONG + ".nope", r);
    r = await ask("open", { file: "/DebuggerFacts/Settings" });
    say("the Settings are refused, and no box is up", r.error === "refused" && (await c.request("dialog.list", {})).result.dialogs.length === 0, r);
    const own = await page.evaluate("(() => { let out = null; const go = (n) => { for (const e of Object.values(n.entries || {})) { if (out) return; if (e.isFolder) go(e); else if (/\\.twin$/.test(e.name) && /\\/Packages\\//.test(e.getFullPath())) out = e.getFullPath(); } }; go(fs.tree.rootFolder); return out; })()");
    g = await ask("open", { file: own, line: 1 });
    const node = async () => (await c.request("element.find", { selector: { role: "editor" } }, 30000)).result?.nodes?.[0];
    say("a package's file opens, and the editor is readOnly", g.file === own && (await node())?.states.includes("readOnly"), { own, g, states: (await node())?.states });
    r = await ask("setText", { text: "x" });
    say("it takes no edit", r.error === "refused", r);
    await ask("open", { file: LONG });
    say("nor is the editor readOnly with another", !(await node()).states.includes("readOnly"));
  });
}

async function editorEdits() {
  await onEditor("editoredit", async (x) => {
    const { c, ask, told, say, tab } = x;
    const idle = async () => (await c.request("wait.idle", { for: ["editor"], quietMs: 0, timeout: 15000 }, 20000)).result?.idle;
    const range = (l, k, l2 = l, k2 = k) => ({ start: place(l, k), end: place(l2, k2) });
    const type = (text) => c.request("input.text", { text }, 30000);
    const text = async (file = LONG) => ask("text", { file });

    let r = await text(OTHER);
    say("the text of a file that is not open", /^Module Other/.test(r.text) && Number.isInteger(r.version), { version: r.version, start: r.text?.slice(0, 20) });
    say("a file the project has not", (await text(LONG + ".nope")).error === "noSuchElement");

    // an edit soon after an open: the cursor stays, and the compiler has it when it is answered
    await ask("open", { file: LONG, line: 240, column: 1 });
    await ask("setCursor", place(245, 1));
    const first = (await text()).version;
    let from = c.lines.length;
    r = await ask("replace", { range: range(245, 1), text: "' " });
    const v2 = r.version;
    const acked = told(from, "editAcknowledged"), changed = told(from, "changed");
    say("replace: a new version, told as changed and then as acknowledged, before the answer", v2 === first + 1 && changed.length === 1 && changed[0].version === v2 && changed[0].file === LONG && acked.length === 1 && acked[0].version === v2, { r, changed, acked });
    say("the editor is idle then", (await idle()) === true);
    await sleep(900);
    let g = await ask("get");
    say("and the page has not put the cursor back", g.line === 245, { line: g.line, column: g.column });
    r = await ask("undoTo", { version: first });
    say("undoTo the version before", r.version === first && (await text()).version === first && !(await text()).text.includes("' "), r);
    r = await ask("undoTo", { version: v2 });
    say("and forward again", r.version === v2 && (await text()).text.includes("' "), r);
    await ask("undoTo", { version: first });

    // the compiler formats a line once the cursor has left it, which the page makes one undo with the edit before
    await ask("setCursor", place(245, 1));
    r = await ask("replace", { range: range(245, 1), text: "        dim z as long\n" });
    await ask("setCursor", place(300, 1));
    const line = async () => (await text()).text.split("\r\n")[244];
    for (const end = Date.now() + 5000; (await line()).includes("dim z") && Date.now() < end; ) await sleep(100);
    const formatted = [await line(), (await text()).version];
    from = c.lines.length;
    const raw = await ask("undoTo", { version: r.version });
    await sleep(500);
    const since = told(from, "changed").map((p) => p.version);
    say("a line the compiler has formatted since: the version before that is reached", formatted[0].includes("Dim z As Long") && formatted[1] > r.version && raw.version === r.version && since[0] === r.version, { formatted, r, raw, since, line: await line() });
    console.log("  the compiler formats it again: " + JSON.stringify({ since, line: await line() }));
    await ask("undoTo", { version: first });

    // typing: the versions a client was given can be gone back to, those between them not
    await ask("setCursor", place(245, 1));
    await type("ab");
    const ab = await text();
    from = c.lines.length;
    await type("cdef");
    const after = await text();
    const between = told(from, "changed").map((p) => p.version).find((v) => v !== after.version);
    r = await ask("undoTo", { version: between });
    say("a version between two letters is refused, and the text is as it was", r.error === "refused" && (await text()).version === after.version, { r, between });
    r = await ask("undoTo", { version: ab.version });
    say("one given to the client while typing", r.version === ab.version && (await text()).text === ab.text, r);
    r = await ask("undoTo", { version: first });
    say("and the first", r.version === first, r);
    say("a version it never had is invalidParams", (await ask("undoTo", { version: 99999 })).error === "invalidParams");

    // the whole text; line ends; a range in another file
    const whole = await text();
    r = await ask("setText", { text: "Module LongModule\nEnd Module\n" });
    say("setText, its line ends the file's", (await text()).text === "Module LongModule\r\nEnd Module\r\n", r);
    await ask("undoTo", { version: whole.version });
    say("undone", (await text()).text === whole.text);
    r = await ask("replace", { range: { start: { file: OTHER, ...place(1, 1) }, end: { file: OTHER, ...place(1, 1) } }, text: "x" });
    say("an edit of a file that is not the active one is refused", r.error === "refused", r);

    // several edits sent without waiting: each is answered with its own version
    const many = await Promise.all([1, 2, 3].map((n) => c.request("editor.replace", { range: range(10, 1), text: "' " + n + "\n" }, 30000)));
    const done = many.filter((m) => m.result).map((m) => m.result.version);
    say("edits sent at once: answered in turn or busy", done.length >= 1 && new Set(done).size === done.length && many.every((m) => m.result || m.error.code === "busy"), many.map((m) => m.result ?? m.error.code));

    // an edit as the compiler restarts: the page sends it again to the next one
    const pid = (await c.request("compiler.get", {})).result.pid;
    await x.page.evaluate("executeIdeCommand('tbCompiler_Restart'); new Promise((ok) => setTimeout(ok, 60))");
    r = await c.request("editor.replace", { range: range(5, 1), text: "' r\n" }, 40000);
    const next = (await c.request("compiler.get", {})).result.pid;
    say("an edit made as the compiler restarts is answered by the next one", Number.isInteger(r.result?.version) && next !== pid && next !== null, { r, pid, next });
    await x.settled();
    say("the text has it", (await text()).text.split("\r\n")[4] === "' r");

    // an edited tab closed: the save box
    const close = async (button) => { const h = (await tab(LONG)).handle; const p = c.request("editor.closeTab", { handle: h }, 40000); const a = await answerPrompt(c, button); return { r: await p, a: a.answer, text: a.box.text }; };
    say("its tab is dirty", (await tab(LONG)).dirty === true);
    let k = await close("Cancel");
    say("closeTab cancelled: refused, and it is there", k.r.error?.code === "refused" && !!(await tab(LONG)), k);
    k = await close("Discard Changes");
    say("discarded: closed, and the text is the saved one's again, under a new version", JSON.stringify(k.r.result) === "{}" && !(await tab(LONG)) && (await text()).text === whole.text && (await text()).version > after.version, k);
    await ask("open", { file: LONG, line: 3 });
    r = await ask("undoTo", { version: first });
    say("a version from before the close is refused", r.error === "refused", r);
    await ask("replace", { range: range(1, 1), text: "' kept\n" });
    k = await close("Save");
    say("saved: closed, the text kept", JSON.stringify(k.r.result) === "{}" && (await text()).text.startsWith("' kept\r\n"), k);

    // a text file, whose edits the page sends with no answer
    await ask("open", { file: "/DebuggerFacts/Resources/words.txt", line: 1 });
    r = await ask("replace", { range: range(1, 1), text: "more " });
    say("an edit of a text file", (await ask("text", {})).text.startsWith("more some words") && Number.isInteger(r.version), r);
  });
}

// a file of 8,000 lines: what an open, an edit and typing cost there
async function editorBig() {
  await onEditor("editorbig", async (x) => {
    const { c, ask, say } = x;
    const timed = async (act) => { const t = Date.now(); const r = await act(); return [r, Date.now() - t]; };
    const [g, open] = await timed(() => ask("open", { file: BIG, line: 6000, column: 1 }));
    say("opened at line 6000", at(g, BIG, 6000, 1) && g.lineCount === 8003, g);
    const before = await ask("text", {});
    const [r, edit] = await timed(() => ask("replace", { range: { start: place(6000, 1), end: place(6000, 1) }, text: "' " }));
    const letters = "the quick brown fox jumps over";
    await ask("setCursor", place(6000, 3));
    const [typed, typing] = await timed(() => c.request("input.text", { text: letters }, 60000));
    const [idle, calm] = await timed(() => c.request("wait.idle", { for: ["editor"], quietMs: 0, timeout: 60000 }, 70000));
    const after = await ask("text", {});
    say("edited and typed into", Number.isInteger(r.version) && !typed.error && idle.result?.idle && after.text.split("\r\n")[5999].startsWith("' " + letters), { r, typed, idle, line: after.text.split("\r\n")[5999] });
    const [u, undo] = await timed(() => ask("undoTo", { version: before.version }));
    say("undone whole", u.version === before.version && (await ask("text", {})).text === before.text, u);
    console.log(`  ms: open ${open}, edit ${edit}, ${letters.length} letters ${typing}, idle after ${calm}, undo ${undo}`);
  });
}

// a file asked for at once when project.opened comes, before the page has its own tree of the project's files
async function editorEarly() {
  await onEditor("editorearly", async (x) => {
    const { c, file, say } = x;
    const got = [];
    for (let i = 0; i < 6; i++) {
      await c.request("project.close", { discard: true }, 30000);
      const from = c.lines.length;
      const opening = c.request("project.open", { path: file }, 60000);
      await x.after(from, "project.opened");
      const [text, open] = await Promise.all([c.request("editor.text", { file: OTHER }, 30000), i % 2 ? c.request("editor.text", { file: LONG }, 30000) : opening.then(() => c.request("editor.open", { file: LONG, line: 7 }, 30000))]);
      got.push([text.result ? "text" : text.error, open.result ? open.result.line ?? "text" : open.error]);
      await opening;
    }
    say("six times, each answered", got.every(([a, b]) => a === "text" && (b === 7 || b === "text")), got);
  });
}

// typing into that file with no more than 83.0 serves, so that an installed tblaunch can be run beside a build (jobs/editor-big.job.json):
// what the letters cost, which edits the compiler never answers, and whether the editor comes to rest
async function bigTyping() {
  await onProject("bigtyping", packEditor, async (x) => {
    const { c, page } = x;
    await page.evaluate("new Promise((ok) => openEditors.openFile(fs.tree.resolvePath('twinbasic:" + BIG + "'), false, false, false, 6000, 1, undefined, () => setTimeout(ok, 1500)))");
    await page.evaluate("(() => { window.__asks = []; const p = Object.getPrototypeOf(lspSocket), f = p.request; p.request = function (m, a, done) { if (!/didChangeV2/.test(m)) return f.apply(this, arguments); const o = { at: performance.now(), ms: null }; window.__asks.push(o); return f.call(this, m, a, function () { o.ms = performance.now() - o.at; return done && done.apply(this, arguments); }); }; editor.focus(); return 0; })()");
    const t = Date.now();
    const typed = await c.request("input.text", { text: "' the quick brown fox jumps" }, 60000);
    const typing = Date.now() - t;
    const idle = await c.request("wait.idle", { for: ["editor"], quietMs: 0, timeout: 25000 }, 30000);
    const rest = Date.now() - t - typing;
    const asks = JSON.parse(await page.evaluate("JSON.stringify(window.__asks.map((a) => a.ms === null ? null : Math.round(a.ms)))"));
    console.log(`  bigtyping: 27 letters ${typing} ms, at rest after ${rest} ms more; ${asks.length} edits sent, never answered ${asks.filter((a) => a === null).length}: ${JSON.stringify(asks)}; awaiting ${await page.evaluate("String(awaitingDocumentDecorations)")}`);
    check("bigtyping: typed, and the editor at rest within 25 s", !typed.error && idle.result?.idle === true, { typed, idle });
  });
}

async function editorForm() {
  const pack = (dir) => {
    const file = path.join(dir, "form.twinproj");
    const imp = spawnSync(exe, ["import", file, path.resolve("projects/form-ocx/src")], { encoding: "utf8", windowsHide: true });
    if (imp.status !== 0) throw new Error("tblaunch import: " + (imp.stdout || "") + (imp.stderr || ""));
    return file;
  };
  await onEditor("editorform", async (x) => {
    const { c, page, ask, say, tab } = x;
    const FORM = "/FormOcx/Sources/ChildBlue.tbform", CODE = "/FormOcx/Sources/ChildBlue.twin";
    const vars = "openEditors.selectedEditorNode.domContainer.globalVars";
    const all = async () => { await c.request("input.key", { action: "press", key: "a", code: "KeyA", modifiers: { ctrl: true } }, 30000); return page.evaluate(vars + ".selectedControls.length"); };
    for (const [when, before] of [["the first time", null], ["after its code", CODE]]) {
      if (before) say("its code", (await ask("open", { file: before, line: 3 })).kind === "code");
      const g = await ask("open", { file: FORM });
      say("a form opened " + when + ": its designer, with the focus", g.file === FORM && g.kind === "designer" && g.focused === true && g.line === 0 && g.lineCount === 0 && g.selections.length === 0 && g.lineText === "", g);
      const controls = await page.evaluate(vars + ".designer.children.length");
      const selected = await all();
      say("a key pressed next reaches it: Ctrl+A selects its controls", controls > 0 && selected > 0, { controls, selected });
    }
    say("setCursor and setText are refused", (await ask("setCursor", place(1, 1))).error === "refused" && (await ask("setText", { text: "" })).error === "refused");
    say("its tab", (await tab(FORM))?.selected === true);
    const r = await ask("open", { file: "/FormOcx/Packages/VB/Sources/DESIGNERS/tbObjectDesigner_FORM.tbform" });
    say("a form of a package is refused, and no box is up", r.error === "refused" && (await c.request("dialog.list", {})).result.dialogs.length === 0, r);
  }, pack);
}

// the box a tree's row is edited in: a new watch's, a variable's value, a file's name
async function rowBox() {
  await onDebuggerFacts("rowbox", async (x) => {
    const { c, page, go } = x;
    const say = (n, ok, d) => check("rowbox: " + n, ok, d);
    const boxes = async () => (await c.request("element.tree", {}, 30000)).result.nodes.filter((n) => n.role === "textBox" && /renameInput/.test(n.id));
    const appears = async (what) => { for (const end = Date.now() + 5000; Date.now() < end; await sleep(100)) { const b = await boxes(); if (b.length) return b; } throw new Error("no box for " + what); };
    const key = (k) => c.request("input.key", { action: "press", key: k, code: k }, 30000);
    say("none at first", (await boxes()).length === 0);
    await c.request("command.execute", { id: "tbWatches_Add" }, 30000);
    let [b, ...more] = await appears("a watch");
    say("a new watch's: a textBox with the focus, in its row", more.length === 0 && b.visible && b.focused === true && b.properties.value !== undefined && b.bounds.w > 0, b);
    const hit = (await c.request("element.hitTest", { x: b.bounds.x + b.bounds.w / 2, y: b.bounds.y + b.bounds.h / 2 }, 30000)).result;
    say("the hit test there is the box, its parent the row", hit?.node?.handle === b.handle, hit?.node);
    await c.request("input.text", { text: "total" }, 30000);
    say("its value is what is typed", (await boxes())[0]?.properties.value.endsWith("total"), (await boxes())[0]?.properties);
    await key("Enter");
    // a variable's value, at a pause
    await x.runAt(MAIN, 6);
    const spot = await page.evaluate("(() => { const n = Object.values(variablesPanel.tree.rootFolder.entries).flatMap((e) => [e, ...Object.values(e.entries || {})]).find((e) => /^total\\b/.test(e.name)); const r = n && n.innerDiv && n.innerDiv.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2, n.innerDiv.innerText] : null; })()");
    say("the variable's row is drawn", !!spot, spot);
    await c.request("input.pointer", { action: "doubleClick", x: spot[0], y: spot[1] }, 30000);
    [b, ...more] = await appears("a variable");
    say("a variable's, by a double-click", more.length === 0 && b.focused === true && b.properties.value === "5", b);
    await key("Escape");
    for (const end = Date.now() + 3000; (await boxes()).length && Date.now() < end; ) await sleep(100);
    say("Escape, and it has gone", (await boxes()).length === 0);
    await go("tbDebug_Stop");
  });
}

// Contract 85: what is drawn in the editor, and its own commands.
const MARKED = "/DebuggerFacts/Sources/Marked.twin";
function packMarked(dir) {
  const tree = path.join(dir, "src");
  cpSync(path.resolve("projects/debugger-facts/src"), tree, { recursive: true });
  writeFileSync(path.join(tree, "Sources", "Marked.twin"), ["Module Marked", "    #If False Then", "    Public Sub LeftOut()", "    End Sub", "    #End If", "    Public Sub One()", "        Dim unused As Long", "        NoSuchThing 1", "    End Sub", "", "    Public Sub Two()", "        Dim a As Long", "        a = 1", "    End Sub", "", "    Public Sub Three()", "    End Sub", "End Module", ""].join("\r\n"));
  const file = path.join(dir, "DebuggerFacts.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) throw new Error("tblaunch import: " + (imp.stdout || "") + (imp.stderr || ""));
  return file;
}
async function editorDrawn() {
  await onEditor("editordrawn", async (x) => {
    const { c, page, ask, say } = x;
    const caps = x.hello.params?.capabilities ?? [];
    say("hello lists the three names", ["widgets", "decorations", "command"].every((n) => caps.includes("editor." + n)), caps.filter((n) => /^editor\./.test(n)));
    const type = (text) => c.request("input.text", { text }, 30000);
    const press = (key, modifiers = {}) => c.request("input.key", { action: "press", key, code: key === " " ? "Space" : key, modifiers }, 30000);
    const run = (id) => c.request("command.execute", { id }, 30000);
    // the widgets once they are as asked, or as they are after 10 s
    const widgets = async (fits) => { for (const end = Date.now() + 10000; ; await sleep(100)) { const w = await ask("widgets"); if (w.error || fits(w) || Date.now() > end) return w; } };
    const empty = (w) => !w.hover && !w.completion && !w.signatureHelp && w.addin?.length === 0;
    say("with no file open: no widget and no line", empty(await ask("widgets")) && (await ask("decorations")).lines?.length === 0);

    // ---- the lines
    await ask("open", { file: MARKED, line: 1 });
    await c.request("debugger.setBreakpoint", { file: MARKED, line: 6 }, 20000);
    await ask("setCursor", place(7, 5));
    await page.evaluate("executeIdeCommand('tbEditor_ToggleBookmark'); 0");
    await ask("setCursor", place(11, 1));
    await page.evaluate("executeIdeCommand('tbEditor_Fold'); 0");
    let d = [];
    for (const end = Date.now() + 10000; Date.now() < end; await sleep(100)) { d = (await ask("decorations")).lines ?? []; if (d[5]?.breakpoint && d[6]?.bookmark && d[11]?.folded && d[7]?.marker && d[2]?.excluded) break; }
    const lines = (k) => d.filter((l) => l[k]).map((l) => l.line).join();
    say("decorations: every line once", d.length === 19 && d.every((l, i) => l.line === i + 1), d.length);
    say("the breakpoint, the bookmark, the fold's lines and the code left out", lines("breakpoint") === "6" && lines("bookmark") === "7" && lines("folded") === "12,13,14" && lines("excluded") === "3,4", ["breakpoint", "bookmark", "folded", "excluded"].map(lines));
    say("the error's marker, alone", lines("marker") === "8" && d[7].marker.severity === 1 && /NoSuchThing/.test(d[7].marker.message), d[7]);
    say("classes: the page's, and no word's colour", d[4].classes.includes("procSplitterBar") && d[5].classes.includes("breakpointActiveGlyph") && !d.some((l) => l.classes.some((n) => /^basic/.test(n))), d.map((l) => l.classes.join(" ")));
    say("a part of them", (await ask("decorations", { firstLine: 6, lastLine: 7 })).lines.map((l) => l.line).join() === "6,7");
    await c.request("debugger.clearBreakpoints", {}, 20000);

    // ---- the commands
    let r = await ask("command", { id: "tblaunch.noSuchCommand" });
    say("an unknown command is unknownCommand, with its id", r.error === "unknownCommand" && r.data?.id === "tblaunch.noSuchCommand", r);
    await ask("open", { file: OTHER, line: 2, column: 1 });
    say("a command of the cursor's", JSON.stringify(await ask("command", { id: "cursorDown" })) === "{}" && (await ask("get")).line === 3);
    await ask("command", { id: "editor.action.selectAll" });
    say("an action: all selected", (await ask("get")).selectedText.length > 200);
    await ask("setCursor", place(5, 1));
    await ask("command", { id: "type", args: [{ text: "'" }] });
    say("one with an argument", (await ask("get")).lineText.startsWith("'"));
    await ask("command", { id: "deleteLeft" });
    await page.evaluate("monaco.editor.registerCommand('check.own', (_, ...n) => { window.__given = n; }); monaco.editor.registerCommand('check.bad', () => { throw new Error('no good'); }); 0");
    await ask("command", { id: "check.own", args: ["again", 2] });
    say("one registered in the page has its arguments one by one", JSON.stringify(await page.evaluate("window.__given")) === '["again",2]', await page.evaluate("window.__given"));
    await ask("command", { id: "check.own" });
    say("and none when none are given", JSON.stringify(await page.evaluate("window.__given")) === "[]", await page.evaluate("window.__given"));
    r = await ask("command", { id: "check.bad" });
    say("one that fails is refused, and says why", r.error === "refused" && /no good/.test(r.message), r);

    // ---- the completion list and the signature help
    const line = async (text) => { await press("Escape"); const g = await ask("get"); await ask("replace", { range: { start: { file: OTHER, ...place(5, 1) }, end: { file: OTHER, ...place(5, g.line === 5 ? g.lineText.length + 1 : 9) } }, text: "        " }); await ask("setCursor", place(5, 9)); await type(text); };
    await ask("replace", { range: { start: { file: OTHER, ...place(5, 1) }, end: { file: OTHER, ...place(5, 1) } }, text: "        \n" });
    await ask("setCursor", place(5, 9));
    await line("twice = ");
    let w = await widgets((v) => v.completion);
    say("after =, the one row that is a hint", w.completion?.rows.length === 1 && w.completion.rows[0].kind === "info" && w.completion.rows[0].label === "[datatype: Long]" && w.completion.selected === -1 && w.completion.bounds.w > 50, w);
    await type("t");
    w = await widgets((v) => v.completion?.rows.length > 1);
    const twice = w.completion?.rows.find((y) => y.label === "twice");
    say("a letter: the variable with its type, in the first answer that has it", twice?.kind === "variable" && twice.detail === "Long", { twice, rows: w.completion?.rows.slice(0, 4) });
    say("each row has a kind", w.completion?.rows.every((y) => y.kind), w.completion?.rows.filter((y) => !y.kind));
    await press("ArrowDown");
    w = await widgets((v) => v.completion?.selected === 0);
    say("an arrow key selects the first", w.completion?.selected === 0, w.completion?.selected);
    await press("Escape");
    say("Escape closes it", !(await widgets((v) => !v.completion)).completion);

    await line("twice = Outer(");
    w = await widgets((v) => v.signatureHelp);
    say("a call: its signature, the first parameter", w.signatureHelp?.signatures[0] === "Function Outer(ByVal n As Long) As Long" && w.signatureHelp.active === 0 && w.signatureHelp.parameter === 0, w.signatureHelp);
    await line('MsgBox "a", ');
    w = await widgets((v) => v.signatureHelp?.parameter === 1 && v.completion?.rows.length > 1);
    say("MsgBox: its second parameter", /^Function MsgBox\(/.test(w.signatureHelp?.signatures[0]) && w.signatureHelp.parameter === 1, w.signatureHelp);
    say("with the values that it takes", w.completion?.rows.some((y) => y.label === "vbCritical" && y.kind === "enumMember"), w.completion?.rows.slice(0, 3));
    const was = w.signatureHelp?.expanded;
    await run("tbHelp_ToggleExpandSignatureHelp");
    const unfolded = (await widgets((v) => v.signatureHelp?.expanded === !was)).signatureHelp?.expanded;
    await run("tbHelp_ToggleExpandSignatureHelp");
    const back = (await widgets((v) => v.signatureHelp?.expanded === was)).signatureHelp?.expanded;
    say("the command folds and unfolds it", was === false && unfolded === true && back === false, { was, unfolded, back });

    // ---- the DEBUG CONSOLE's, which is not the editor's
    await press("Escape");
    await page.evaluate("(() => { window.__told = []; const r = debugSocket.request; debugSocket.request = function (c, a, done) { return r.call(this, c, a, c !== 'completions' ? done : (x) => { window.__told.push([a.text, x.success, ((x.body || {}).targets || []).length, ((x.body || {}).signatures || []).length]); done(x); }); }; })(); debugConsoleEntry.focus(); debugConsoleEntry.value = ''; 0");
    for (const end = Date.now() + 5000; (await ask("get")).focused && Date.now() < end; ) await sleep(50);
    await type("? Outer(");
    const shown = () => page.evaluate("context.activeDebugConsoleIntellisense.value || context.activeSignatureHelp.value");
    for (const end = Date.now() + 3000; !(await shown()) && Date.now() < end; ) await sleep(100);
    // typed fast, the page now and then shows nothing though the compiler gave a signature: 2 of 20 on 86.0 and on 87.0 (jobs/debugger-control.job.json)
    for (let i = 0; i < 4 && !(await shown()); i++) {
      console.log("note: the DEBUG CONSOLE showed nothing; typed again");
      await page.evaluate("debugConsoleEntry.value = ''; 0");
      await type("? Outer(");
      for (const end = Date.now() + 3000; !(await shown()) && Date.now() < end; ) await sleep(100);
    }
    w = await ask("widgets");
    say("the DEBUG CONSOLE's list or help is open, and is not among the editor's", (await shown()) === true && empty(w), { w, entry: await page.evaluate("[debugConsoleEntry.value, document.activeElement === debugConsoleEntry, context.focusedDebugConsoleEntry.value, window.__told.slice(-4), debugConsoleIntellisenseRequestId, debugIntellisenseIsInvalidated, context.activeDebugConsoleIntellisense.value, context.activeSignatureHelp.value]") });
    await press("Escape");
    await page.evaluate("debugConsoleEntry.value = ''; 0");

    // ---- the hover
    await ask("replace", { range: { start: { file: OTHER, ...place(5, 1) }, end: { file: OTHER, ...place(6, 1) } }, text: "" });
    await ask("setCursor", place(1, 1));
    const over = async (l, col) => { const { rect } = await ask("positionRect", place(l, col)); await c.request("input.pointer", { action: "move", x: rect.x - 30, y: rect.y + rect.h / 2 }, 20000); await c.request("input.pointer", { action: "move", x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }, 20000); };
    await over(4, 11);
    w = await widgets((v) => v.hover);
    say("a hover over a variable", /local variable\s+Dim twice As Long/.test(w.hover?.text) && w.hover.links.length === 0 && w.hover.bounds.w > 50, w);
    await c.request("input.pointer", { action: "move", x: 700, y: 20 }, 20000);
    say("gone with the pointer", !(await widgets((v) => !v.hover)).hover);
    await c.request("debugger.setBreakpoint", { file: OTHER, line: 4 }, 20000);
    const e = await c.request("console.execute", { text: "? Outer(255)" }, 20000);
    await over(4, 17);
    w = await widgets((v) => /255/.test(v.hover?.text));
    say("and at a breakpoint the value", /^n:\s+255\s+\(&HFF\)/.test(w.hover?.text), { w, e });
    d = (await ask("decorations", { firstLine: 4, lastLine: 4 })).lines;
    say("the line where the program stands", d[0]?.breakpoint && d[0].classes.includes("activeDebugLineClass"), d);
    await c.request("input.pointer", { action: "move", x: 700, y: 20 }, 20000);
    await run("tbDebug_Stop");
    const still = (await c.request("wait.idle", { for: ["debugger", "editor", "compiler"], timeout: 15000 }, 20000)).result?.idle;
    say("stopped, and at rest", still === true);

    // ---- a link in a hover: the page's hovers have none of their own, so a hover of Monaco's own is given one
    await page.evaluate("window.__pressed = 0; monaco.editor.registerCommand('check.link', () => { window.__pressed++; }); monaco.languages.registerHoverProvider(editor.getModel().getLanguageId(), { provideHover: () => ({ contents: [{ value: '[Press me](command:check.link)', isTrusted: true }] }) }); 0");
    await over(3, 14);
    w = await widgets((v) => v.hover?.links.length > 0);
    const found = (await c.request("element.find", { selector: { role: "link", text: "Press me" } }, 20000)).result?.nodes?.[0];
    say("a hover's link, by its label and its target", w.hover?.links.some((l) => /check\.link/.test(l)) && found?.visible, { hover: w.hover, found });
    if (found) {
      const k = await c.request("element.click", { handle: found.handle }, 20000);
      for (let i = 0; i < 30 && !(await page.evaluate("window.__pressed")); i++) await sleep(100);
      say("pressed by element.click, which lands on it", (await page.evaluate("window.__pressed")) === 1 && !k.error, { k, hover: (await ask("widgets")).hover ?? null });
    }
  }, packMarked);
}

// The CodeLens entries (protocol 1.14): the page's own above a procedure, and what a provider of Monaco's gives, as an add-in's does.
const LENS = "/DebuggerFacts/Sources/Lens.twin";
function packLens(dir) {
  const tree = path.join(dir, "src");
  cpSync(path.resolve("projects/debugger-facts/src"), tree, { recursive: true });
  const far = Array.from({ length: 120 }, (_, i) => "    ' line " + i);
  writeFileSync(path.join(tree, "Sources", "Lens.twin"), ["Module LensModule", "    Public Sub Hello()", '        Debug.Print "the lens ran"', "    End Sub", ...far, "    Public Sub Further()", "    End Sub", "End Module", ""].join("\r\n"));
  const file = path.join(dir, "DebuggerFacts.twinproj");
  const imp = spawnSync(exe, ["import", file, tree], { encoding: "utf8", windowsHide: true });
  if (imp.status !== 0) throw new Error("tblaunch import: " + (imp.stdout || "") + (imp.stderr || ""));
  return file;
}
async function editorLens() {
  await onEditor("editorlens", async (x) => {
    const { c, page, ask, say } = x;
    const wait = async (selector) => (await c.request("element.wait", { selector, state: "visible", timeout: 10000 }, 15000)).result?.node ?? null;
    const all = async (role) => { const ed = (await c.request("element.find", { selector: { role: "editor" } }, 20000)).result?.nodes?.[0]; return (await c.request("element.find", { selector: { role, within: ed.handle }, all: true }, 20000)).result?.nodes ?? []; };
    await ask("open", { file: LENS, line: 1 });
    const own = await wait({ role: "link" });
    say("the IDE's own entry above a procedure, by its title", /run\s+LensModule\.Hello$/.test(own?.text) && own.bounds.w > 20, own);
    const hit = (await c.request("element.hitTest", { x: own.bounds.x + own.bounds.w / 2, y: own.bounds.y + own.bounds.h / 2 }, 20000)).result;
    say("the hit test finds it, in the editor", hit?.node.handle === own.handle, hit);
    const from = c.lines.length;
    await c.request("subscribe", { events: ["console.*"] });
    const k = await c.request("element.click", { handle: own.handle }, 20000);
    const ran = await c.when((m) => m.event === "console.line" && m.params.line.text === "the lens ran" && c.lines.indexOf(m) >= from, 15000, "the lens's line").catch(() => null);
    say("element.click runs its command", !k.error && !!ran, k);
    await c.request("wait.idle", { for: ["debugger", "editor", "compiler"], timeout: 15000 }, 20000);
    await page.evaluate("window.__lens = []; monaco.editor.registerCommand('check.lens', (_, ...n) => window.__lens.push(n)); monaco.languages.registerCodeLensProvider(editor.getModel().getLanguageId(), { provideCodeLenses: () => ({ lenses: [['first', 1], ['second', 2], ['no command', 0]].map(([title, n]) => ({ range: new monaco.Range(1, 1, 1, 1), command: { id: n ? 'check.lens' : '', title, arguments: ['lens', n] } })), dispose() {} }) }); 0");
    const second = await wait({ role: "link", text: "second" });
    const links = (await all("link")).map((n) => n.text), labels = (await all("label")).map((n) => n.text);
    say("entries side by side are an element each, and one with no command is a label", links.includes("first") && links.includes("second") && labels.includes("no command") && !labels.some((t) => /^\W*$/.test(t)), { links, labels });
    // by its title: Monaco draws the entries anew when they are asked for again, and the elements are then others
    const p = await c.request("element.click", { selector: { role: "link", text: "second" } }, 20000);
    let got = [];
    for (let i = 0; i < 30 && !got.length; i++) { await sleep(100); got = await page.evaluate("window.__lens"); }
    say("a click on the second runs it with its arguments", JSON.stringify(got) === '[["lens",2]]' && !p.error, { got, p });
    await ask("revealLine", { line: 125, at: "center" });
    const far = await wait({ role: "link", text: (await all("link")).find((n) => /Further/.test(n.text))?.text ?? "none" });
    say("one further down, once its line is in view", !!far && far.bounds.y > 0, far);
  }, packLens);
}

// ---- what leaves the IDE (contract 89, plan/PLAN-outside.md). The clipboard belongs to the window station, and a private desktop shares the
// user's: these two run on one of their own, by experiments/outside-facts/station.py, and refuse to begin anywhere else. The system's
// clipboard is then the station's, read and written by PowerShell beside the IDE.
function stationClipboard() {
  if (process.env.LR_STATION !== "1") throw new Error("this case runs under experiments/outside-facts/station.py alone: it would use the user's clipboard");
  const ps = (script) => { const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-Command", script], { encoding: "utf8", windowsHide: true, timeout: 20000 }); if (r.status !== 0) throw new Error("the clipboard: " + r.stderr); return r.stdout.replace(/\r?\n$/, ""); };
  return { set: () => ps("Set-Clipboard -Value 'SYSTEM'"), get: () => ps("Get-Clipboard -Raw") };
}
const CTRL = (k) => ({ action: "press", key: k, code: "Key" + k.toUpperCase(), modifiers: { ctrl: true } });

async function clipboardCase() {
  const system = stationClipboard();
  await onDebuggerFacts("clipboard", async (x) => {
    const { c, page, openAt } = x;
    const say = (n, ok, d) => check("clipboard: " + n, ok, d);
    const ask = async (method, params = {}) => { const r = await c.request(method, params, 30000); return r.result ?? { error: r.error?.code, message: r.error?.message, data: r.error?.data }; };
    const key = (k) => ask("input.key", CTRL(k));
    const now = async () => { const r = await ask("clipboard.get"); return r.formats?.length === 0 && r.text === null ? null : r.text; };
    const caps = x.hello.params?.capabilities ?? [];
    say("hello lists the clipboard's names", ["clipboard.private", "clipboard.get", "clipboard.set", "ide.setClipboard"].every((n) => caps.includes(n)), caps.filter((n) => /lipboard/.test(n)));
    system.set();
    const empty = await ask("clipboard.get");
    say("nothing in it at first, though the system's has a text", empty.text === null && empty.formats?.length === 0, empty);
    const entry = (v, from, to) => page.evaluate(`debugConsoleEntry.focus(); debugConsoleEntry.value = ${JSON.stringify(v)}; debugConsoleEntry.setSelectionRange(${from}, ${to}); 0`);
    const entryNow = () => page.evaluate("debugConsoleEntry.value");
    await entry("[]", 1, 1); await key("v");
    say("a paste of nothing leaves the box as it is", await entryNow() === "[]", await entryNow());

    await openAt(MAIN, 1);
    const pick = (line) => page.evaluate(`editor.focus(); editor.setSelection(new monaco.Range(${line}, 1, ${line}, 12)); editor.getModel().getValueInRange(editor.getSelection())`);
    const lineNow = (n) => page.evaluate(`editor.getModel().getLineContent(${n})`);
    const undo = () => page.evaluate("editor.trigger('x', 'undo'); 0");
    const word = await pick(1);
    await key("c");
    say("Ctrl+C in the code editor: clipboard.get has it at once", await now() === word, { word, now: await now() });
    await ask("clipboard.set", { text: "' from the client " });
    const second = await lineNow(2);
    await page.evaluate("editor.setPosition({ lineNumber: 2, column: 1 }); 0"); await key("v");
    const pasted = await page.evaluate(`new Promise((ok) => { let n = 0; const t = setInterval(() => { const l = editor.getModel().getLineContent(2); if (l !== ${JSON.stringify(second)} || ++n > 30) { clearInterval(t); ok(l); } }, 100); })`);
    say("clipboard.set, and Ctrl+V in the code editor at once after it", pasted === "' from the client " + second, { second, pasted });
    await undo();
    await pick(1); await key("x");
    const cut = await page.evaluate(`new Promise((ok) => { let n = 0; const t = setInterval(() => { const l = editor.getModel().getLineContent(1); if (!l.startsWith(${JSON.stringify(word)}) || ++n > 30) { clearInterval(t); ok(l); } }, 100); })`);
    say("Ctrl+X in the code editor", await now() === word && !cut.startsWith(word), { now: await now(), cut });
    await undo();

    await entry("console words", 0, 7); await key("c");
    say("Ctrl+C in a text box", await now() === "console" && await entryNow() === "console words", await now());
    await entry("console words", 0, 8); await key("x");
    say("Ctrl+X in it", await now() === "console " && await entryNow() === "words", { now: await now(), entry: await entryNow() });
    await ask("clipboard.set", { text: "é € 漢 \"x\"" });
    await entry("[]", 1, 1); await key("v");
    const inBox = await entryNow();
    await key("z");
    say("clipboard.set and Ctrl+V in it, and one undo takes it back", inBox === "[é € 漢 \"x\"]" && await entryNow() === "[]", { inBox, after: await entryNow() });
    await page.evaluate("(() => { const h = document.createElement('div'); h.id = 'shadowBox'; h.style.cssText = 'position:fixed;left:0;top:0;z-index:99999'; h.attachShadow({ mode: 'open' }).innerHTML = '<input value=\"shadow words\">'; document.body.append(h); const i = h.shadowRoot.querySelector('input'); i.focus(); i.setSelectionRange(0, 6); })()");
    await key("c");
    const shadow = await now();
    await page.evaluate("document.getElementById('shadowBox').shadowRoot.querySelector('input').setSelectionRange(12, 12)"); await key("v");
    say("a box in a shadow root, as an add-in's", shadow === "shadow" && await page.evaluate("document.getElementById('shadowBox').shadowRoot.querySelector('input').value") === "shadow wordsshadow", shadow);
    await page.evaluate("document.getElementById('shadowBox').remove()");
    await entry("by a command", 0, 2);
    await page.evaluate("document.execCommand('copy')");
    say("document.execCommand('copy'), as the Object Browser's", await now() === "by", await now());

    const files = () => page.evaluate("Object.keys(fs.tree.resolvePath('twinbasic:/DebuggerFacts/Sources').entries)");
    await page.evaluate(`fs.tree.resolvePath('twinbasic:${MAIN}').select(); ideCommands.tbProjectExplorer_SelectedItemsClipboardCopy.internalAction(); new Promise((ok) => setTimeout(ok, 500))`);
    const copied = await ask("clipboard.get");
    say("a file copied in the Project Explorer: no text and no format", copied.text === null && copied.formats?.length === 0, copied);
    const before = (await files()).length;
    const count = (n) => page.evaluate(`new Promise((ok) => { ideCommands.tbProjectExplorer_ClipboardPaste.internalAction(); let i = 0; const t = setInterval(() => { const k = Object.keys(fs.tree.resolvePath('twinbasic:/DebuggerFacts/Sources').entries).length; if (k === ${n} || ++i > 50) { clearInterval(t); ok(k); } }, 100); })`);
    say("and its Paste makes the file", await count(before + 1) === before + 1, await files());
    await page.evaluate("ideCommands.tbProjectExplorer_SelectedItemsClipboardCopyName.internalAction(); 0");
    say("its Copy Name", /^startup/i.test(await now() ?? ""), await now());
    say("the system's clipboard has kept its text through all of it", system.get() === "SYSTEM", system.get());

    const toSystem = await ask("ide.setClipboard", { clipboard: "system" });
    await entry("SYSTEM too", 0, 10); await key("c");
    const refused = await ask("clipboard.get");
    say("ide.setClipboard system: a copy goes to the system's, and clipboard.get is unsupported", JSON.stringify(toSystem) === "{}" && system.get() === "SYSTEM too" && refused.error === "unsupported", { toSystem, system: system.get(), refused });
    system.set();
    await entry("", 0, 0); await key("v");
    say("and a paste comes from it", await entryNow() === "SYSTEM", await entryNow());
    await pick(1); await key("c");
    const theirs = await page.evaluate("new Promise((ok) => setTimeout(ok, 500))").then(() => system.get());
    say("and so does the code editor's copy", theirs === word, theirs);
    system.set();
    await ask("ide.setClipboard", { clipboard: "private" });
    say("private again: the store as it was", /^startup/i.test(await now() ?? ""), await now());
    await entry("once more", 0, 4); await key("c");
    say("and copies go to it", await now() === "once" && system.get() === "SYSTEM", { now: await now(), system: system.get() });
  });
}

// The web panel's own WebView2 is pressed in over its debugging port; nothing of tblaunch's reaches it
async function clipboardFrames() {
  const system = stationClipboard();
  const said = [];
  const server = http.createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (req.url.startsWith("/said/")) { said.push(decodeURIComponent(req.url.slice(6))); return res.end(); }
    if (!req.url.startsWith("/copier")) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" });
    res.end(copierPage(req.url));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const at = `http://127.0.0.1:${server.address().port}/copier`;
  let over = false;
  process.env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = COPIER_ARGS;
  try {
    await onDebuggerFacts("clipboardframes", async (x) => {
      const { c, page, dir } = x;
      const say = (n, ok, d) => check("clipboardframes: " + n, ok, d);
      const pressing = pressInPanel(path.join(dir, "profile", "webpanel"), () => over).catch((e) => said.push("the panel was not pressed in: " + e.message));
      const done = async (who) => { for (let i = 0; i < 75 && !said.includes(who + "-done"); i++) await sleep(200); return said.splice(0); };
      const turned = (l, who) => l.includes(who + "-done") && l.some((t) => t.startsWith("api write refused")) && l.some((t) => t.startsWith("api read refused"));
      const passed = (l, who) => l.includes("api written") && l.includes(`api read ${who} api`);
      const press = async () => { for (const action of ["down", "up"]) await c.request("input.pointer", { action, x: 100, y: 100, button: "left" }); };
      const show = async (q) => { await page.evaluate(`(() => { document.getElementById('copier')?.remove(); const i = document.createElement('iframe'); i.id = 'copier'; i.allow = 'clipboard-read; clipboard-write'; i.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:200px;z-index:99999;background:#fff'; const shown = new Promise((ok) => { i.onload = () => setTimeout(ok, 300); }); i.src = '${at}?${q}&who=frame'; document.body.append(i); return shown; })()`); };
      const panel = (q) => page.evaluate(`hostAppObject.SetAdditionalWebview2Url('${at}?${q}&who=panel'); hostAppObject.SetAdditionalWebview2Pos(400, 100, 400, 300); hostAppObject.SetAdditionalWebview2Visibility(true); 0`);
      system.set();
      await show("1"); await press();
      let l = await done("frame");
      say("private: a page in a frame can neither copy nor paste", turned(l, "frame") && system.get() === "SYSTEM", { l, system: system.get() });
      await panel("1");
      l = await done("panel");
      say("private: nor can a site in the web panel", turned(l, "panel") && system.get() === "SYSTEM", { l, system: system.get() });
      say("and the store has nothing of either", (await c.request("clipboard.get", {})).result?.text === null);
      // the frame is there before the change; the panel's next site is not
      await show("2");
      await c.request("ide.setClipboard", { clipboard: "system" });
      await sleep(500);
      await press();
      l = await done("frame");
      say("system: a frame that was there before can", passed(l, "frame"), l);
      await panel("2");
      l = await done("panel");
      say("system: and a site opened after", passed(l, "panel"), l);
      system.set();
      await c.request("ide.setClipboard", { clipboard: "private" });
      await show("3"); await press();
      l = await done("frame");
      say("private again: a frame made after it cannot", turned(l, "frame") && system.get() === "SYSTEM", { l, system: system.get() });
      await page.evaluate("document.getElementById('copier').remove(); hostAppObject.SetAdditionalWebview2Visibility(false); 0");
      over = true;
      await pressing;
    });
  } finally { over = true; server.close(); server.closeAllConnections(); system.set(); }
}

// No link is opened for real: shell stays "intercept" but for a request that is checked to be taken
async function linksCase() {
  await onProject("links", () => null, async (x) => {
    const { c, page } = x;
    const say = (n, ok, d) => check("links: " + n, ok, d);
    const caps = x.hello.params?.capabilities ?? [];
    const names = ["test.openLink", "shell.requested", "shell.intercept", "ide.setShell"];
    say("hello lists the links' names", names.every((n) => caps.includes(n)), caps.filter((n) => /shell|link/i.test(n)));
    await c.request("subscribe", { events: ["shell.requested"] });
    const told = (from) => c.lines.slice(from).filter((m) => m.event === "shell.requested").map((m) => m.params);
    const url = "https://twinbasic.com/a?b=1&c=%20d";
    let from = c.lines.length;
    const r = await c.request("test.openLink", { url });
    say("test.openLink: told before the answer", JSON.stringify(r.result) === "{}" && JSON.stringify(told(from)) === JSON.stringify([{ url }]) && c.lines.indexOf(r) > c.lines.findIndex((m) => m.event === "shell.requested"), { r, told: told(from) });
    from = c.lines.length;
    for (const bad of [undefined, 5, "", "ftp://x/", "file:///c:/x", "C:\\x.exe", "javascript:1"]) { const b = await c.request("test.openLink", { url: bad }); say(`test.openLink ${JSON.stringify(bad)}: invalidParams`, b.error?.code === "invalidParams" && b.error.data?.member === "url", b); }
    const spaced = await c.request("test.openLink", { url: "https://x/ \"calc" });
    say("one with a space and a quote is refused", spaced.error?.code === "refused", spaced);
    say("and none of them was told", told(from).length === 0, told(from));
    const shell = (cmd) => page.evaluate(`hostAppObject.Shell(${JSON.stringify(cmd)}).then((v) => v ?? null)`);
    from = c.lines.length;
    const answer = await shell(`cmd.exe /c start "link" "${url}"`);
    say("a link of the page's own", answer === true && JSON.stringify(told(from)) === JSON.stringify([{ url }]), { answer, told: told(from) });
    from = c.lines.length;
    const other = await shell("notepad.exe x.txt");
    say("another command: told, not run", other === false && JSON.stringify(told(from)) === JSON.stringify([{ command: "notepad.exe x.txt" }]), { other, told: told(from) });
    from = c.lines.length;
    await shell("taskkill /PID 999999999 /F");
    say("the page's own ending of a compiler is none", told(from).length === 0, told(from));
    const opened = await page.evaluate(`(() => { const w = window.open(${JSON.stringify(url)}); return w ? 'a window' : 'none'; })()`);
    await c.when((m) => m.event === "shell.requested" && c.lines.indexOf(m) >= from, 5000, "shell.requested for a window").catch(() => null);
    say("a window the page would open", JSON.stringify(told(from)) === JSON.stringify([{ url }]), { opened, told: told(from) });
    const run = await c.request("ide.setShell", { shell: "run" });
    const back = await c.request("ide.setShell", { shell: "intercept" });
    say("ide.setShell is answered", JSON.stringify([run.result, back.result]) === "[{},{}]", { run, back });
  }, { configure: { shell: "intercept", clipboard: "private" }, before: async (c, { configured }) => check("links: configure applied both", ["clipboard", "shell"].every((n) => configured.result?.applied?.includes(n)), configured) });
}

const CASES = { clipboard: clipboardCase, clipboardframes: clipboardFrames, links: linksCase, language: languageCase, languagelate: languageLate, editor: editorCase, editordrawn: editorDrawn, editorlens: editorLens, editoredit: editorEdits, editorbig: editorBig, editorearly: editorEarly, bigtyping: bigTyping, editorform: editorForm, rowbox: rowBox, elements: elementsCase, input: inputCase, inputleft: inputLeft, menus: menusCase, menuslow: menusLow, quickfind: quickFind, elementaddins: elementAddins, mends: mendsCase, layout: layoutCase, layoutacts: layoutActs, elementform: elementForm, breakpoints: breakpointsCase, breakpointsbas: breakpointsBas, breakpointsown: breakpointsOwn, debugger: debuggerStops, debuggererrors: debuggerErrors, commands: commandsCase, boxes: boxesCase, pickers: pickersCase, pickerlate: pickerLate, saveprompt: savePrompt, holdstart: holdStart, holdjunk: holdJunk, projecthold: projectHold, projecttree: projectTrees, projectopen: projectOpen, projectsave: projectSave, projectmodel: projectModel, projectread: projectRead, runs: runsCase, "build-rab-stops": buildRabStops, "build-plain": buildPlain, "build-errors": buildErrors, "build-llvm": buildLlvm, "build-rab": buildRab, "build-rab-ends": buildRabEnds,
  conditions: conditionsCase, filterslate: filtersLateCase, consolebusy: consoleBusyCase, evaluate: evaluateCase, lifecycle, left, noclient, inuse, refusals, registry, window: windowCase, project, compile: () => compile(), "compile-load": () => compile("compile-load"), hold, problems, compiler, restart, target, addins, tree, console: consoleCase,
  crash: () => crashCase("crash"), "crash-load": () => crashCase("crash-load"), "crash-gap": () => crashCase("crash-gap") };
for (const w of wanted) {
  if (!CASES[w]) {
    console.error(`no such case: ${w}`);
    process.exit(2);
  }
}
for (const w of wanted) await CASES[w]();
console.log(`SUMMARY lifecycle-check ${path.basename(exe)}: ${bad ? `${bad} check(s) failed` : "every check passed"}`);
process.exit(bad ? 1 : 0);
