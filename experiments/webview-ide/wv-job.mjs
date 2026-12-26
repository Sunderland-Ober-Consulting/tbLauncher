// The steps of jobs/webview-ide.job.json, the webview-ide check set under Drover (s5/checks.sh's checks, and
// s4b-suite.sh's scenarios, one plain process each). Each step judges itself and exits 0 or 1; s5/checks.sh and
// s4b-suite.sh stay for a run by hand.
//
//   LR_WV_OUT=<folder> TB_BETA=<n> node experiments/webview-ide/wv-job.mjs <step> ...
//
// Every run's files go under LR_WV_OUT (run-tbide.mjs and s6/crash-inject.mjs read it too): the job empties it first
// (`prepare`) and leaves it for a look afterwards. Each step's own log is LR_WV_OUT/<name>.txt, and its output is
// also on standard output, for Drover's log. Every project a run opens is staged or packed for that run alone, so no
// two runs share a file. The install is TB_BETA's (TB_IDE is set from it for the docs repo's tools).
//
// A picture that never settled leaves its last captures in the run's output folder (shoot-lib's plainCapture:
// _unsettled-a.png, _unsettled-b.png, _unsettled.json). `run` and `oracle` copy them, with the step's log, to
// <LR_WV_OUT>-kept/<date-time>-<name>/, which `prepare` never empties, and say where.
//
// Steps:
//   prepare                         LR_WV_OUT emptied
//   run <name> <exe> <secs> <script> [--stage <key>=<setup>]... [--pack <key>=<folder>]... [--slow <key>] [--inject]
//       [--expect script|edges] [-- <tblaunch ide arguments>]
//                                   run-tbide.mjs with --script (under s5/), --out <name>-out, --size 1280x880.
//                                   --stage: s5/stage-sample.mjs's <setup> into <name>-<key>; --pack: a project
//                                   folder (from the repository's root) packed into <name>-<key>; --slow: s6/make-slow
//                                   with 8000 procedures; in the arguments @key is that project's file, @key:dir its
//                                   folder, and @E, @S5, @DOCS, @OUT the folders. --inject: s6/crash-inject.mjs
//                                   beside it. Passes (script) when the script ran to its own end: the runner logged
//                                   `script exit <n>`, the exit code is n, and nothing ended it first (a throw, a
//                                   runner failure, --exit-after, the page's Exit, the hard cap). A script's code is
//                                   the count of pictures that differ from the docs files, which the docs move: the
//                                   comparisons with the shipped IDE (`same`) judge the pictures. With --inject also
//                                   Safe Mode after the click and at least one compiler ended. --expect edges:
//                                   s6/runner-edges.js's end, exit 1 on the crashed page and its 5 checks ok.
//   oracle <name> <script> [--stage|--pack <key>=...]... [-- <node-tb arguments>]
//                                   s5/node-tb.mjs, the same script against the shipped IDE, --out <name>, its
//                                   --read folders from the job file (@DOCS, @S5); passes when the script ran to its
//                                   own end
//   s4b <name> <exe> <scenario> <project> [--page] [--no-relay] [--cache-lease] [-- <tblaunch ide arguments>]
//                                   s4b/scenario.js on its own pack of <project> (hello, diag, run, crash, exit,
//                                   form, bas-only or bas-mixed), with --wire, then events-check.mjs (--page: with the page's console as
//                                   well); passes when the scenario ended with exit 0 (4 for build) and the events
//                                   agree. --no-relay: passed on; no wire, no events-check, and no relay may start.
//                                   --cache-lease: a lease on the install's LLVM cache server (tools/llvm-cache, which
//                                   starts one under the start lock if none answers) held for the run, its server's pid
//                                   in <out>/cache-server for the scenario; after the run, whether that server lives
//                                   <project> none: no project is opened.
//                                   --also <project>: another pack beside it, its file named in <out>/also for the
//                                   scenario. --real-dialogs: without --answer-dialogs; the step fails when a native
//                                   dialog opened, or when the log names none refused
//   packages <name> <exe>           scenario packages with four user packages in the run's own APPDATA (made from
//                                   projects/, one of them cut short): passes when the page has the three good ones'
//                                   settings as their own Settings say and only the cut one went to the verb
//   unattended <name> <exe> <project> <32|64> <code> [--cache-lease]
//                                   --buildAndExit32/64 on the project with no script (contract 41): passes when the
//                                   run ended by itself with that code, its standard error names the reason (5: the
//                                   build, 8: Safe Mode; empty for 0), and an exe was written for 0 and none for 8
//   shots-equal <name> <a> <b>      the two runs' shot.png byte for byte (a form scenario relayed and with --no-relay)
//   same <name> <a> <b>             every PNG under <a> (under LR_WV_OUT) against its namesake under <b> (under
//                                   LR_WV_OUT, or @DOCS: the docs repo's docs folder): passes when
//                                   at least one was compared and each is byte-identical, differs by at most 3
//                                   levels (the raster wobble, plan 27), is within its noise allowance (the docs
//                                   repo's withinNoise, imported: a difference of 1 level is none, a band 4 pixels
//                                   wide along the edges up to 48 levels, elsewhere 16, 0.5% of the pixels, unless
//                                   known-diffs.json's `noise` gives the picture its own limits; shoot-lib.js has
//                                   the same rule), or is a known difference of known-diffs.json
//                                   (its picture, inside its box, by at most its levels); a size difference fails.
//                                   Differing pixels are marked in magenta under <name>-marks
//   console <name> <a> <b>          s6/console-probe's line in two runs, the same but for stderr
//   bootstrap <name> <a>            <a>/bootstrap.js (s6/bootstrap-dump.js) against the script the RUNNER resources
//                                   make: passes when it is the same, character for character
//
// Exit codes: 0 passed, 1 failed, 2 a mistake in the command line or the setup.
import { docsImport, docsPath, DOCS as DOCS_ROOT } from "../../tools/docs-root.mjs";
import { acquireLlvmCache } from "../../tools/llvm-cache/llvm-cache.mjs";
import { runnerText, withShared } from "../../tools/tb-std-source.mjs";
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { decodePng, encodePng } = await docsImport("scripts/lib/png.mjs");
const { NOISE_FLOOR, NOISE_LEVELS, NOISE_RIM, NOISE_RIM_LEVELS, NOISE_SHARE, withinNoise } = await docsImport("scripts/lib/shot-change.mjs");
const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const E = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(E, "../..");
// the documentation repository's docs/ folder, its pages
const DOCS = docsPath("docs");
// the docs repo's library modules, for a script that loads them (s5/module-load.js)
const SCRIPTS = path.resolve(ROOT, "../../scripts");
const LIB = path.join(SCRIPTS, "lib");
// the last --read of every script run: s5/shoot-lib.js loads the docs repo's capture rules from there
const SHARED = ["--read", SCRIPTS];
const S5 = path.join(E, "s5");

function usage(why) {
  console.error(`wv-job: ${why}`);
  process.exit(2);
}
if (!process.env.LR_WV_OUT) usage("LR_WV_OUT is not set");
const OUT = path.resolve(process.env.LR_WV_OUT);
const beta = process.env.TB_BETA;
const install = beta ? listIdes().find((i) => String(i.build) === beta) : listIdes()[0];
if (!install) usage(`no install of BETA ${beta ?? "(any)"} on the Desktop`);
const env = { ...process.env, TB_IDE: install.exe };

const [step, ...rest] = process.argv.slice(2);
// the picture scripts' pages are drawn in software, as shoot_docs draws them, so that a picture can equal its docs file
// (jobs/gpu-probe.job.json); LR_BROWSER_ARGS in the environment, empty or not, is taken instead
if (step === "run" || step === "oracle") env.LR_BROWSER_ARGS ??= "--disable-gpu";
const dd = rest.indexOf("--");
const own = dd < 0 ? rest : rest.slice(0, dd);
const pass = dd < 0 ? [] : rest.slice(dd + 1);
const many = (flag) => own.flatMap((a, i) => (a === flag ? [own[i + 1]] : []));
const has = (flag) => own.includes(flag);
const opt = (flag) => (has(flag) ? own[own.indexOf(flag) + 1] : null);
const flagged = new Set(["--stage", "--pack", "--slow", "--expect", "--also"]);
const positional = own.filter((a, i) => !a.startsWith("--") && !flagged.has(own[i - 1]));

let logFile = null;
const say = (s) => {
  console.log(s);
  if (logFile) appendFileSync(logFile, `${s}\n`);
};
function verdict(ok, what) {
  say(`${ok ? "PASS" : "FAIL"}: ${what}`);
  process.exit(ok ? 0 : 1);
}
// a child's output to the step's log and to standard output; resolves to {code, text}
function child(cmd, args, { file, options = {} } = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true, ...options });
    let text = "";
    const take = (b) => {
      const s = b.toString("utf8");
      text += s;
      process.stdout.write(s);
      if (file) appendFileSync(file, s);
    };
    p.stdout.on("data", take);
    p.stderr.on("data", take);
    p.on("close", (code) => resolve({ code, text }));
  });
}
function nodeOut(args) {
  const r = spawnSync(process.execPath, args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  if (r.status !== 0) {
    say(`${args[0]} failed (exit ${r.status}): ${r.stderr.trim()}`);
    process.exit(2);
  }
  return r.stdout.trim().split(/\r?\n/).pop();
}

// the projects of one run, each in a folder of its own: {key: file}
function projects(name, exe) {
  const files = {};
  for (const s of many("--stage")) {
    const [key, setup] = s.split("=");
    files[key] = nodeOut([path.join(S5, "stage-sample.mjs"), path.join(OUT, `${name}-${key}`), "--setup", setup, "--tblaunch", exe]);
  }
  for (const s of many("--pack")) {
    const [key, folder] = s.split("=");
    files[key] = packProject(exe, path.resolve(ROOT, folder), path.join(OUT, `${name}-${key}`), `${path.basename(folder)}.twinproj`);
  }
  for (const key of many("--slow"))
    files[key] = nodeOut([path.join(E, "s6", "make-slow.mjs"), path.join(OUT, `${name}-${key}`), "--procs", "8000", "--tblaunch", exe]);
  return files;
}
function packProject(exe, folder, dir, file) {
  mkdirSync(dir, { recursive: true });
  const to = path.join(dir, file);
  const r = spawnSync(exe, ["pack", folder, to], { env, encoding: "utf8", windowsHide: true });
  if (r.status !== 0 || !existsSync(to)) {
    say(`pack ${folder} failed (exit ${r.status}): ${(r.stderr ?? "").trim()}`);
    process.exit(2);
  }
  return to;
}
function fill(args, files) {
  const dirs = { E, S5, DOCS, LIB, OUT };
  // a whole argument @name or @name:dir (not braces: Drover fills those in the job file itself)
  return args.map((a) => {
    const m = /^@(\w+)(:dir)?$/.exec(a);
    if (!m) return a;
    const [, key, dir] = m;
    if (dirs[key] && !dir) return dirs[key];
    if (!files[key]) usage(`${a}: no project or folder of that name`);
    return dir ? path.dirname(files[key]) : files[key];
  });
}
// what ended the run, from the runner's log lines; null when the script ran to its own end with code n
function ending(text, n) {
  const script = /^\s*[\d.]+ script exit (-?\d+)\s*$/m.exec(text);
  if (!script) return "no `script exit` line: the script did not end";
  for (const [re, why] of [
    [/ script failed: /, "the script threw"],
    [/ tblaunch ide: /, "the runner failed"],
    [/--exit-after reached/, "--exit-after came first"],
    [/the page exited before the script ended/, "the page's Exit came first"],
    [/^hard cap /m, "the runner's hard cap ended it"],
  ])
    if (re.test(text)) return why;
  if (Number(script[1]) !== n) return `exit ${n} but \`script exit ${script[1]}\``;
  return null;
}
const exitOf = (text) => Number(/^exit (-?\d+) after/m.exec(text)?.[1] ?? Number.NaN);

async function runTbide(name, exe, secs, args, file = logFile, own = []) {
  return child(process.execPath, [path.join(E, "run-tbide.mjs"), name, "--secs", String(secs), "--tblaunch", exe, ...own, "--", ...args], { file });
}

// the captures of a picture that never settled, out of the next run's way (prepare empties OUT, not OUT-kept)
function keepUnsettled(name, dir) {
  const files = existsSync(dir) ? readdirSync(dir).filter((n) => n.startsWith("_unsettled")) : [];
  if (!files.length) return;
  const d = new Date();
  const two = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
  const to = path.join(`${OUT}-kept`, `${stamp}-${name}`);
  mkdirSync(to, { recursive: true });
  for (const n of files) copyFileSync(path.join(dir, n), path.join(to, n));
  say(`what never settled (${files.join(", ")}) is kept in ${to}`);
  if (logFile && existsSync(logFile)) copyFileSync(logFile, path.join(to, path.basename(logFile)));
}

// a project of the s4b and unattended steps, packed (hello: the install's Sample 1) into <name>-proj: its file
function ownProject(name, exe, project, folder = "proj") {
  const dir = path.join(OUT, `${name}-${folder}`);
  const sources = {
    diag: "experiments/webview-ide/diag-proj",
    run: "experiments/webview-ide/run-proj",
    crash: "experiments/webview-ide/crash-proj",
    exit: "experiments/webview-ide/exit-proj",
    form: "repro-r1/proj-form/src",
    "form-ocx": "projects/form-ocx/src",
    "bas-only": "projects/bas-only/src",
    "bas-mixed": "projects/bas-mixed/src",
    "crash-compile": "projects/crash-compile/src",
    "llvm-refused": "projects/llvm-refused/src",
    "diag-load": "projects/diag-load/src",
    "diag-load-laa": "projects/diag-load-laa/src",
  };
  if (project === "none") return null;
  if (project === "hello") {
    // as s4b-suite.sh's out/hello/HelloWorld.twinproj was
    mkdirSync(dir, { recursive: true });
    const proj = path.join(dir, "HelloWorld.twinproj");
    copyFileSync(path.join(path.dirname(install.exe), "projects", "Sample 1.    HelloWorld", "projectName.twinproj"), proj);
    return proj;
  }
  if (!sources[project]) usage(`no project ${project}`);
  return packProject(exe, path.join(ROOT, sources[project]), dir, `${project}.twinproj`);
}

const steps = {
  prepare() {
    rmSync(OUT, { recursive: true, force: true });
    mkdirSync(OUT, { recursive: true });
    console.log(`emptied ${OUT}`);
    // the docs repo's modules are read from its checkout as it stands
    const git = (...a) => spawnSync("git", ["-C", DOCS_ROOT, ...a], { encoding: "utf8", windowsHide: true }).stdout.trim();
    console.log(`the docs repo is at ${git("rev-parse", "HEAD")} (${git("branch", "--show-current") || "no branch"}); changed in scripts: ${git("status", "--short", "--", "scripts") || "nothing"}`);
  },

  async run() {
    const [name, exe, secs, script] = positional;
    if (!script) usage("run <name> <exe> <secs> <script> ...");
    logFile = path.join(OUT, `${name}.txt`);
    const files = projects(name, exe);
    const out = path.join(OUT, `${name}-out`);
    const args = ["--size", "1280x880", "--script", path.resolve(S5, script), "--out", out, ...fill(pass, files), ...SHARED];
    let inject = null;
    if (has("--inject")) {
      const file = path.join(OUT, `${name}-inject.txt`);
      inject = child(process.execPath, [path.join(E, "s6", "crash-inject.mjs"), name, "--secs", "900"], { file });
    }
    const r = await runTbide(name, exe, secs, args);
    keepUnsettled(name, out);
    const code = exitOf(r.text);
    if (opt("--expect") === "edges") {
      const ok = new Set(r.text.match(/script: ok: .*/g) ?? []).size;
      const crashed = code === 1 && /process failed \(the render process exited\)/.test(r.text);
      verdict(crashed && ok === 5, `${name}: exit ${code} on the crashed page (1 wanted), ${ok} checks ok (5 wanted)`);
    }
    const why = ending(r.text, code);
    if (why) verdict(false, `${name}: ${why} (exit ${code})`);
    if (inject) {
      const i = await inject;
      const ended = Number(/(\d+) compiler\(s\) ended/.exec(i.text)?.[1] ?? 0);
      const safe = /Safe Mode \d+ ms after the click/.exec(r.text)?.[0];
      verdict(i.code === 0 && ended > 0 && !!safe, `${name}: exit ${code}; ${safe ?? "no Safe Mode after the click"}; the injector exit ${i.code}, ${ended} compiler(s) ended`);
    }
    verdict(true, `${name}: the script ran to its end, exit ${code}`);
  },

  async oracle() {
    const [name, script] = positional;
    if (!script) usage("oracle <name> <script> ...");
    logFile = path.join(OUT, `${name}.txt`);
    // its projects are packed by the installed tblaunch (out/launcher), the shipped IDE's side having none of its own
    const files = projects(name, path.join(ROOT, "out", "launcher", "tblaunch.exe"));
    // the job file gives the --read folders, in the order the script reads tb.readDirs (as checks.sh gave them)
    const r = await child(process.execPath, [path.join(S5, "node-tb.mjs"), path.resolve(S5, script), "--out", path.join(OUT, name), ...fill(pass, files), ...SHARED], { file: logFile });
    keepUnsettled(name, path.join(OUT, name));
    const last = /^[\d.]+ exit (-?\d+)\s*$/m.exec(r.text);
    const threw = / script failed: /.test(r.text);
    verdict(!!last && !threw && Number(last[1]) === r.code, `${name}: ${threw ? "the script threw" : last ? `the script ran to its end, exit ${r.code}` : `no exit line (exit ${r.code})`}`);
  },

  async s4b() {
    const [name, exe, scenario, project] = positional;
    if (!project) usage("s4b <name> <exe> <scenario> <project> ...");
    logFile = path.join(OUT, `${name}.txt`);
    const proj = ownProject(name, exe, project);
    const out = path.join(OUT, `${name}-out`);
    mkdirSync(out, { recursive: true });
    writeFileSync(path.join(out, "scenario"), `${scenario}\n`);
    if (opt("--also")) writeFileSync(path.join(out, "also"), ownProject(name, exe, opt("--also"), "also"));
    const wire = path.join(OUT, `${name}-wire.sock`);
    const relay = !has("--no-relay");
    const args = ["--size", "1280x880", ...pass, ...(relay ? ["--wire", wire] : ["--no-relay"]), "--script", path.join(E, "s4b", "scenario.js"), "--out", out, "--read", E, ...(proj ? [proj] : [])];
    // the run's output in a file of its own: events-check reads it (the page's console), and the step's log grows
    const runOut = path.join(OUT, `${name}.out`);
    const lease = has("--cache-lease") ? await acquireLlvmCache({ install: path.dirname(install.exe), log: say }) : null;
    if (lease) {
      say(`cache lease: server ${lease.serverPid} on ${lease.pipe}, ${lease.started ? "started by the lease" : "found"}`);
      writeFileSync(path.join(out, "cache-server"), JSON.stringify({ serverPid: lease.serverPid, started: lease.started }));
    }
    const r = await runTbide(name, exe, 60, args, runOut, has("--real-dialogs") ? ["--real-dialogs"] : []);
    if (has("--real-dialogs")) {
      const native = /; dialogs (\[.*\])$/m.exec(r.text)?.[1];
      if (native !== "[]") verdict(false, `${name}: a native dialog opened: ${native}`);
      if (!/no dialog, nobody is there to answer it/.test(r.text)) verdict(false, `${name}: the log names no dialog refused`);
    }
    if (lease) {
      let lives = true;
      try {
        process.kill(lease.serverPid, 0);
      } catch {
        lives = false;
      }
      say(`cache lease: server ${lease.serverPid} ${lives ? "still running" : "gone"} after the run`);
      await lease.release();
    }
    const code = exitOf(r.text);
    // a built project ends the IDE from the page (--buildAndExit): exit 4, the page exited before the script ended
    const exitOk = code === 0 || (code === 4 && (scenario === "build" || scenario === "crashbuild"));
    const relayed = / relay root port \d+ for compiler /.test(r.text);
    if (!relay) verdict(exitOk && !relayed, `${name}: ${scenario} with no relay, exit ${code}${relayed ? "; but a relay was started" : ""}`);
    const check = await child(process.execPath, [path.join(E, "events-check.mjs"), path.join(OUT, name, "tbide.log"), wire, ...(has("--page") ? [runOut] : [])], { file: logFile });
    verdict(exitOk && check.code === 0, `${name}: ${scenario}, exit ${code}; events-check exit ${check.code}`);
  },

  async packages() {
    const [name, exe] = positional;
    if (!exe) usage("packages <name> <exe>");
    logFile = path.join(OUT, `${name}.txt`);
    const proj = ownProject(name, exe, "diag");
    const dir = path.join(OUT, `${name}-packages`);
    const good = ["debug1", "debug2", "diag-load"];
    const ids = good.map((p) => {
      packProject(exe, path.join(ROOT, "projects", p, "src"), dir, `${p}.twinpack`);
      return JSON.parse(readFileSync(path.join(ROOT, "projects", p, "src", "Settings"), "utf8"))["project.id"];
    });
    const whole = readFileSync(path.join(dir, "debug1.twinpack"));
    writeFileSync(path.join(dir, "cut.twinpack"), whole.subarray(0, 60));
    const out = path.join(OUT, `${name}-out`);
    mkdirSync(out, { recursive: true });
    writeFileSync(path.join(out, "scenario"), "packages\n");
    const args = ["--size", "1280x880", "--script", path.join(E, "s4b", "scenario.js"), "--out", out, "--read", E, proj];
    const r = await runTbide(name, exe, 60, args, logFile, ["--packages", dir]);
    const code = exitOf(r.text);
    const seen = JSON.parse(readFileSync(path.join(out, "packages.json"), "utf8"));
    const wrong = good.filter((p, i) => {
      const want = JSON.parse(readFileSync(path.join(ROOT, "projects", p, "src", "Settings"), "utf8"));
      const { fullResolvedPath, fullUnresolvedPath, ...has } = seen[ids[i]] ?? {};
      return JSON.stringify(has) !== JSON.stringify(want) || !fullResolvedPath?.endsWith(`${p}.twinpack`);
    });
    const verbs = r.text.match(/not read here \(.*\): the settings verb/g) ?? [];
    verdict(
      code === 0 && !wrong.length && Object.keys(seen).length === good.length && verbs.length === 1 && /cut\.twinpack/.test(verbs[0]),
      `${name}: exit ${code}; ${Object.keys(seen).length} packages, wrong: ${wrong.join(", ") || "none"}; to the verb: ${verbs.length}`,
    );
  },

  async unattended() {
    const [name, exe, project, bits, want] = positional;
    if (!want) usage("unattended <name> <exe> <project> <32|64> <code>");
    logFile = path.join(OUT, `${name}.txt`);
    const proj = ownProject(name, exe, project);
    const lease = has("--cache-lease") ? await acquireLlvmCache({ install: path.dirname(install.exe), log: say }) : null;
    const r = await runTbide(name, exe, 60, [`--buildAndExit${bits}`, proj]);
    await lease?.release();
    const code = exitOf(r.text);
    const err = readFileSync(path.join(OUT, name, "stderr.txt"), "utf8").trim();
    const limit = /--exit-after reached/.test(r.text);
    const built = path.join(path.dirname(proj), "Build");
    const exes = existsSync(built) ? readdirSync(built).filter((n) => /\.exe$/i.test(n)) : [];
    const said = {
      0: () => err === "" && exes.length === 1,
      5: () => /^tblaunch ide: the build (failed: .|did not start)/m.test(err),
      8: () => /^tblaunch ide: the compiler crashed repeatedly and the IDE went to Safe Mode: nothing was built$/m.test(err) && !exes.length,
    }[want];
    if (!said) usage(`no rule for exit ${want}`);
    verdict(code === Number(want) && !limit && said(), `${name}: exit ${code} (${want} wanted)${limit ? ", by --exit-after" : ""}; standard error ${JSON.stringify(err)}; exes ${JSON.stringify(exes)}`);
  },

  "shots-equal"() {
    const [name, a, b] = positional;
    logFile = path.join(OUT, `${name}.txt`);
    const [x, y] = [a, b].map((r) => path.join(OUT, `${r}-out`, "shot.png"));
    const same = existsSync(x) && existsSync(y) && readFileSync(x).equals(readFileSync(y));
    verdict(same, `${name}: ${same ? `byte-identical (${statSync(x).size} bytes)` : "the shots differ, or one is missing"}`);
  },

  same() {
    const [name, a, b] = positional;
    logFile = path.join(OUT, `${name}.txt`);
    const { known, noise = [] } = JSON.parse(readFileSync(path.join(E, "known-diffs.json"), "utf8"));
    // @DOCS: the docs files themselves, which a runner check's pictures are judged against (plan/PLAN-retire-s5-setups.md)
    const [A, B] = [a, b].map((d) => (d === "@DOCS" ? DOCS : path.join(OUT, d)));
    if (!existsSync(A) || !existsSync(B)) verdict(false, `${name}: ${existsSync(A) ? b : a} is missing`);
    const walk = (d) => readdirSync(d).flatMap((n) => (statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)) : [path.join(d, n)]));
    let compared = 0, bad = 0;
    const counts = { same: 0, wobble: 0, noise: 0, known: 0 };
    for (const f of walk(A).filter((f) => f.endsWith(".png"))) {
      const rel = path.relative(A, f).replace(/\\/g, "/");
      const g = path.join(B, rel);
      if (!existsSync(g)) continue;
      compared++;
      const x = readFileSync(f), y = readFileSync(g);
      if (x.equals(y)) {
        counts.same++;
        continue;
      }
      const P = decodePng(x), Q = decodePng(y);
      if (P.width !== Q.width || P.height !== Q.height) {
        bad++;
        say(`size  ${rel}: ${P.width}x${P.height}, ${Q.width}x${Q.height}`);
        continue;
      }
      let n = 0, most = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
      const m = Buffer.from(P.rgba);
      // the picture's unsteady rects (shoot-lib's shootAll writes them beside it): what either host names is left out
      const masks = [f, g].flatMap((p) => (existsSync(`${p}.unsteady.json`) ? JSON.parse(readFileSync(`${p}.unsteady.json`, "utf8")) : []));
      let masked = 0;
      for (let i = 0; i < P.rgba.length; i += 4) {
        let d = 0;
        for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs(P.rgba[i + k] - Q.rgba[i + k]));
        if (!d) continue;
        if (masks.length) {
          const mx = (i / 4) % P.width, my = Math.floor(i / 4 / P.width);
          if (masks.some((r) => mx >= r.x0 && mx < r.x1 && my >= r.y0 && my < r.y1)) {
            masked++;
            continue;
          }
        }
        n++;
        most = Math.max(most, d);
        const px = (i / 4) % P.width, py = Math.floor(i / 4 / P.width);
        x0 = Math.min(x0, px), y0 = Math.min(y0, py), x1 = Math.max(x1, px), y1 = Math.max(y1, py);
        m[i] = 255, m[i + 1] = 0, m[i + 2] = 255, m[i + 3] = 255;
      }
      const what = `${rel}: ${n} pixel(s) differ, by at most ${most}, in x ${x0}-${x1}, y ${y0}-${y1}${masked ? `; ${masked} more in its unsteady rects, not counted` : ""}`;
      const k = known.find((k) => k.picture === rel && x0 >= k.x[0] && x1 <= k.x[1] && y0 >= k.y[0] && y1 <= k.y[1] && most <= k.most);
      // a picture's own allowance, or the docs repo's (the owner, 2026-12-10: every picture has it, as in shoot_docs)
      const allowed = noise.find((a) => a.picture === rel) ?? { levels: NOISE_LEVELS, share: NOISE_SHARE, why: "the docs repo's noise rule" };
      if (n === 0 || most <= 3) {
        counts.wobble++;
        say(`wobble  ${what}`);
      } else if (withinNoise(P, Q, { levels: allowed.levels, share: allowed.share, rects: masks })) {
        counts.noise++;
        say(`noise  ${what} (within ${allowed.levels} levels, ${Math.max(allowed.levels, NOISE_RIM_LEVELS)} in the ${NOISE_RIM}-px band along the edges, and ${allowed.share * 100}% of the pixels beyond ${NOISE_FLOOR} level: ${allowed.why})`);
      } else if (k) {
        counts.known++;
        say(`known  ${what} (${k.why})`);
      } else {
        bad++;
        say(`DIFF  ${what}`);
        const o = path.join(OUT, `${name}-marks`, rel);
        mkdirSync(path.dirname(o), { recursive: true });
        writeFileSync(o, encodePng({ width: P.width, height: P.height, rgba: m }));
      }
    }
    verdict(compared > 0 && bad === 0, `${name}: ${compared} compared: ${counts.same} same, ${counts.wobble} within 3 levels, ${counts.noise} within its noise allowance, ${counts.known} known, ${bad} not`);
  },

  console() {
    const [name, a, b] = positional;
    logFile = path.join(OUT, `${name}.txt`);
    // the line but for stderr: a pipe in the shipped IDE, the NUL device under tblaunch ide
    const line = (r) => {
      const f = path.join(OUT, r, "probe.txt");
      return existsSync(f) ? readFileSync(f, "utf8").trim().replace(/^[\d:.]*/, "").replace(/ std\(in,out,err\)=[\d,]*/, "") : "";
    };
    const [x, y] = [line(a), line(b)];
    verdict(!!y && x === y, `${name}: ${x === y ? `as the shipped IDE's: ${x}` : `DIFFERS: ${x || "(none)"} / the shipped IDE: ${y || "(none)"}`}`);
  },

  // the runner's script as s6/bootstrap-dump.js wrote it, against the one its RUNNER resources make: Runner.twin's
  // RunBootstrapHtml, done again here
  bootstrap() {
    const [name, a] = positional;
    logFile = path.join(OUT, `${name}.txt`);
    const got = path.join(OUT, a, "bootstrap.js");
    if (!existsSync(got)) verdict(false, `${name}: ${a}/bootstrap.js is missing`);
    const resource = (n) => runnerText(readFileSync(path.join(ROOT, "src", "launcher", "Resources", "RUNNER", n), "utf8"));
    // tb-std.js with its SHARED, the docs checkout's modules (the build took its RUNNER copies of them from there)
    const std = withShared(resource("tb-std.js"));
    const lines = resource("runner-bootstrap.js")
      .split("\n")
      .flatMap((l) => {
        if (l.trim() !== "// @TB-STD@") return [l];
        const pad = l.slice(0, l.length - l.trimStart().length);
        return [`${pad}// tb.page and tb.ide: tb-std.js`, `${pad}((tb) => {`, std, `${pad}})(tb);`];
      });
    // the page is "<script>" & vbLf, each line & vbLf, "</script>": the script's text starts with a line end
    const want = `\n${lines.join("\n")}\n`;
    const have = readFileSync(got, "utf8");
    if (have === want) verdict(true, `${name}: the runner's script is its resources', ${have.length} characters`);
    const at = [...want].findIndex((c, i) => c !== have[i]);
    const line = want.slice(0, at).split("\n").length;
    verdict(false, `${name}: the runner's script differs from its resources' at line ${line}: ${JSON.stringify(have.split("\n")[line - 1])} / ${JSON.stringify(want.split("\n")[line - 1])}`);
  },
};

if (!steps[step]) usage(`no step ${step ?? "(none)"}; steps: ${Object.keys(steps).join(", ")}`);
await steps[step]();
