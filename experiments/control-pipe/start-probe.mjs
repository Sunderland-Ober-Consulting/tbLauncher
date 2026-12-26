// Why `tblaunch ide --control` now and then ends before its pipe is open (RESUME.md: "the program ended before the pipe
// ... was open", and "the control channel closed", seen by the docs repo's shoot_docs through the pipe on a busy machine).
// Many IDEs are started at once, each as the docs repo's tb-ide-control.mjs starts one (a broker slot's desktop, a TEMP
// and a WebView2 profile of its own, no project, the same options), and each start's exit code, standard error and
// tblaunch log (--log) are kept, which shoot_docs keeps none of. An IDE that greets is told to quit at once: the page
// is never loaded.
//
//   LR_WV_OUT=<folder> TB_BETA=<n> node experiments/control-pipe/start-probe.mjs <name> <exe> [--at-once N] [--rounds R] [--streams files|none|both]
//
// --visit: before the client connects, another program looks at the pipe: `stat` (fs.statSync of its path) or `connect`
// (a connection closed at once). For what a start looks like when something else on the machine opens the pipe first.
// From contract 57 such a start greets all the same, its hello's `visitors` 1 or more; a visited start whose hello
// says 0 (or has no `visitors`: an older tblaunch) is not ok here.
// --strict: exit 1 when a start was not ok, for a unit that checks.
// --streams: `files` gives tblaunch files for its standard output and error (so its message is read); `none` gives it
// none, as shoot_docs does; `both` (the default) takes turns, start by start.
//
// Writes into LR_WV_OUT/<name>/: starts.json (every start: its round, streams, outcome, the times, the exit code), and
// for each start that did not greet and quit with exit 0 a folder <round>-<i>/ with log.txt, out.txt and err.txt.
// Prints a line for each such start and a count. Exit 0 when it ran (whatever the starts gave), 1 when it could not.
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { docsImport } from "../../tools/docs-root.mjs";
import { connectControl, controlName } from "../../tools/tb-control.mjs";

const { ADDIN_TEST_ENV, IDE_FLAGS, launchOnDesktop, leaseSlot } = await docsImport("scripts/lib/tb-ide.mjs");
const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    "at-once": { type: "string", default: "12" },
    rounds: { type: "string", default: "10" },
    streams: { type: "string", default: "both" },
    visit: { type: "string", default: "none" },
    strict: { type: "boolean", default: false },
  },
});
const [name, given] = positionals;
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!name || !given || !install || !process.env.LR_WV_OUT || !["files", "none", "both"].includes(values.streams) || !["none", "stat", "connect"].includes(values.visit)) {
  console.error("usage: LR_WV_OUT=<folder> TB_BETA=<n> node start-probe.mjs <name> <exe> [--at-once N] [--rounds R] [--streams files|none|both] [--visit none|stat|connect]");
  process.exit(1);
}
const atOnce = Number(values["at-once"]);
const rounds = Number(values.rounds);
const exe = path.resolve(given);
const OUT = path.join(path.resolve(process.env.LR_WV_OUT), name);
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const text = (file) => (existsSync(file) ? readFileSync(file, "utf8") : null);
const within = (promise, ms) => Promise.race([promise, new Promise((r) => setTimeout(() => r(undefined), ms).unref())]);

// Another program that looks at the pipe before the client does: fs.statSync of its path (which opens it, so the pipe's
// one instance has had a client that left), or a connection that is closed at once. Gives what it saw, and when.
async function visit(pipe, over) {
  const file = `\\\\.\\pipe\\${pipe}`;
  const t0 = performance.now();
  for (;;) {
    if (over()) return { saw: "the program ended first", ms: Math.round(performance.now() - t0) };
    if (performance.now() - t0 > 20000) return { saw: "no pipe in 20 s", ms: 20000 };
    let saw = null;
    if (values.visit === "stat") {
      try {
        statSync(file);
        saw = "stat";
      } catch (e) {
        if (e.code !== "ENOENT") saw = `stat ${e.code}`;
      }
    } else {
      saw = await new Promise((done) => {
        const s = net.connect(file);
        s.once("connect", () => {
          s.destroy();
          done("connected and closed");
        });
        s.once("error", (e) => done(e.code === "ENOENT" ? null : `connect ${e.code}`));
      });
    }
    if (saw) return { saw, ms: Math.round(performance.now() - t0) };
    await new Promise((r) => setTimeout(r, 20));
  }
}

// One start, from the slot's lease to the program's end. Never throws: what went wrong is the outcome.
async function start(round, i) {
  const id = `${round}-${i}`;
  const dir = path.join(OUT, id);
  mkdirSync(dir, { recursive: true });
  const streams = values.streams === "both" ? ((round + i) % 2 ? "files" : "none") : values.streams;
  const r = { id, round, i, streams, outcome: null, error: null, leaseMs: null, launchMs: null, pipeMs: null, quitMs: null, exit: undefined, launcherPid: null, pid: null };
  const t0 = performance.now();
  const ms = () => Math.round(performance.now() - t0);
  let slot = null;
  let run = null;
  const made = [];
  try {
    slot = await leaseSlot({ tag: `start-probe ${name} ${id}` });
    r.leaseMs = ms();
    const temp = path.join(os.tmpdir(), `lr-start-probe-tmp-${process.pid}-${slot.slot}`);
    const profile = path.join(os.tmpdir(), `lr-start-probe-wv2-${process.pid}-${slot.slot}`);
    made.push(temp, profile);
    for (const d of made) {
      try {
        rmSync(d, { recursive: true, force: true });
      } catch {
        // a file the last browser of this slot still holds: the IDE gets the folder as it is, as from the docs tools
      }
    }
    mkdirSync(temp, { recursive: true });
    const env = { ...process.env, TEMP: temp, TMP: temp, [ADDIN_TEST_ENV]: "1" };
    delete env.WEBVIEW2_USER_DATA_FOLDER;
    delete env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS;
    const pipe = controlName();
    r.pipe = pipe;
    const args = ["ide", "--ide", install.exe.split("/").join("\\"), "--udf", profile, ...IDE_FLAGS, "--control", pipe, "--log", path.join(dir, "log.txt")];
    const files = streams === "files" ? { stdout: path.join(dir, "out.txt"), stderr: path.join(dir, "err.txt") } : {};
    const tLaunch = ms();
    run = await launchOnDesktop({ exe, args, desktop: slot.desktop, env, ...files });
    r.launchMs = ms() - tLaunch;
    r.launcherPid = run.launcher.pid;
    r.pid = run.pid;
    let ended = false;
    run.exited.then((code) => {
      ended = true;
      r.exit = code;
      r.exitMs = ms();
    });
    if (values.visit !== "none") r.visit = await visit(pipe, () => ended);
    const tPipe = ms();
    const c = await connectControl(pipe, { over: () => ended });
    r.pipeMs = ms() - tPipe;
    r.hello = c.hello?.version ?? null;
    // the hello can come twice after a visitor (contract 57): the last one counts
    const hellos = c.events().filter((m) => m.event === "hello");
    r.hellos = hellos.length;
    r.visitors = hellos.at(-1)?.visitors ?? null;
    const tQuit = ms();
    await c.quit(0).catch((e) => {
      r.quitError = e.message;
    });
    const code = await within(run.exited, 20000);
    r.quitMs = ms() - tQuit;
    if (code === undefined) throw new Error("the program had not ended 20 s after quit");
    if (code !== 0 || r.quitError) r.outcome = "ended badly";
    else if (values.visit !== "none" && !(r.visitors >= 1)) r.outcome = `greeted, but its hello says visitors ${JSON.stringify(r.visitors)}`;
    else r.outcome = "ok";
  } catch (e) {
    r.outcome = r.outcome ?? "failed";
    r.error = e.message;
    // the exit code of a program that ended by itself, before it is ended here
    if (run && r.exit === undefined) await within(run.exited, 2000);
  } finally {
    try {
      run?.launcher.kill();
    } catch {
      /* already gone */
    }
    if (run) await within(run.exited, 5000);
    await slot?.release().catch(() => {});
    for (const d of made) {
      try {
        rmSync(d, { recursive: true, force: true });
      } catch {
        /* a file still held open */
      }
    }
  }
  r.totalMs = ms();
  if (r.outcome === "ok") rmSync(dir, { recursive: true, force: true });
  else {
    const log = text(path.join(dir, "log.txt"));
    const err = text(path.join(dir, "err.txt"));
    console.log(`${id} [${streams}] ${r.outcome}: ${r.error ?? ""} | exit ${JSON.stringify(r.exit ?? null)} at ${r.exitMs ?? "-"} ms | lease ${r.leaseMs} ms, launch ${r.launchMs} ms | visit ${JSON.stringify(r.visit ?? null)} | stderr ${JSON.stringify(err)} | log ${log === null ? "none" : `${log.split(/\r?\n/).filter(Boolean).length} line(s), last ${JSON.stringify(log.trim().split(/\r?\n/).at(-1) ?? "")}`}`);
  }
  return r;
}

const all = [];
for (let round = 1; round <= rounds; round++) {
  const got = await Promise.all(Array.from({ length: atOnce }, (_, i) => start(round, i + 1)));
  all.push(...got);
  const ok = got.filter((r) => r.outcome === "ok");
  const pipes = ok.map((r) => r.pipeMs).sort((a, b) => a - b);
  console.log(`round ${round}: ${ok.length} of ${got.length} ok; to the pipe and its hello ${pipes[0] ?? "-"} to ${pipes.at(-1) ?? "-"} ms`);
  writeFileSync(path.join(OUT, "starts.json"), JSON.stringify(all, null, 1));
}
const bad = all.filter((r) => r.outcome !== "ok");
console.log(`\n${name}: ${all.length - bad.length} of ${all.length} starts greeted and quit with exit 0; ${bad.length} did not${bad.length ? ` (${bad.map((r) => r.id).join(", ")}); their files are in ${OUT}` : ""}`);
const twice = all.filter((r) => r.hellos > 1).length;
if (twice) console.log(`${twice} start(s) were sent the hello twice`);
process.exit(values.strict && bad.length ? 1 : 0);
