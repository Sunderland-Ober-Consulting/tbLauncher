// The facts behind PLAN-launcher.md's list of annoyances (Phase 4): the steps of jobs/annoyances-probe.job.json.
//
//   settings <i> <n>   shard i of n: the compiler's `settings` verb against tblaunch's own reader (Container, through the
//                      test verb read-settings), text for text, and how long each takes, over every user package, every
//                      package of the docs tools' cache, the install's packages and samples, and three made files: one
//                      with a name outside ASCII, one cut short, one that is no project
//   save               the shipped IDE: a saved project with the default build path is built, and whether a native dialog
//                      or a host call for one comes; then the same with the project's path taken away, as an unsaved
//                      project has it
//
// Everything runs on a private desktop. `settings` only reads the packages. A step passes when it has its answers,
// except that a `settings` difference in a good file fails it: the findings are its log, one JSON object a line.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { docsUrl, requireDocs } from "../../tools/docs-root.mjs";

const [step, shard = "1", shards = "1"] = process.argv.slice(2);
requireDocs();
const docs = docsUrl("scripts", "lib/");
const { listIdes } = await import(`${docs}tb-install.mjs`);
const { makeIdeCopy } = await import(`${docs}tb-ide-copy.mjs`);
const { packTree } = await import(`${docs}tb-project.mjs`);
const { attachIde, desktopWindows, launchIde, launchOnDesktop, pressBuild, shutdownIdeAsync, sleep, waitForCompile } =
  await import(`${docs}tb-ide.mjs`);

const say = (what, o) => console.log(JSON.stringify({ what, ...o }));
const beta = process.env.TB_BETA;
const install = listIdes().find((i) => String(i.build) === beta);
if (!install) {
  console.error(`no install of BETA ${beta} on the Desktop`);
  process.exit(2);
}
const root = path.dirname(install.exe);
const work = path.join(process.env.TEMP, `annoyances-${step}-${shard}-${process.pid}`);
mkdirSync(work, { recursive: true });

async function until(fn, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() >= end) return null;
    await sleep(100);
  }
}

const inFolder = (dir, re) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((n) => re.test(n))
        .map((n) => path.join(dir, n))
    : [];

async function settings() {
  const user = inFolder(path.join(process.env.APPDATA, "twinBASIC", "packages"), /\.twinpack$/i);
  const cache = inFolder(path.join(process.env.LOCALAPPDATA, "tb-twinserv"), /\.twinpack$/i);
  const builtIn = inFolder(path.join(root, "packages"), /./)
    .map((d) => path.join(d, "package.twinproj"))
    .filter(existsSync);
  const samples = inFolder(path.join(root, "projects"), /./).flatMap((d) => inFolder(d, /\.twinproj$/i));
  const good = [...user, ...cache, ...builtIn, ...samples];
  // the same list in every shard, so that the shards split it
  const named = path.join(work, "Paket-\u{E4}\u{416}\u{3A9}.twinpack");
  copyFileSync(user[0] ?? samples[0], named);
  const cut = path.join(work, "cut.twinpack");
  const whole = readFileSync(samples[0]);
  writeFileSync(cut, whole.subarray(0, whole.length >> 1));
  const none = path.join(work, "none.twinpack");
  writeFileSync(none, "this is no project");
  const made = [named, cut, none];
  const all = [...good, ...made];
  const mine = all.filter((_, i) => i % Number(shards) === Number(shard) - 1);
  say("files", { all: all.length, mine: mine.length, user: user.length, cache: cache.length, builtIn: builtIn.length, samples: samples.length });

  const tblaunch = path.resolve("out/launcher/tblaunch.exe");
  let same = 0;
  let differ = 0;
  let n = 0;
  for (const file of mine) {
    const bad = file === cut || file === none;
    const out = path.join(work, `verb-${n++}.txt`);
    const t0 = Date.now();
    const run = await launchOnDesktop({
      exe: path.join(root, "bin", "twinBASIC_win32_LAA.exe"),
      args: ["settings", file],
      tag: "annoyances settings",
      stdout: out,
      dialogs: "close",
    });
    const end = await Promise.race([run.finished, sleep(20000).then(() => null)]);
    const verbMs = Date.now() - t0;
    if (!end) run.launcher.kill();
    const verb = existsSync(out) ? readFileSync(out) : Buffer.alloc(0);
    const t1 = Date.now();
    const r = spawnSync(tblaunch, ["read-settings", file], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 20000, maxBuffer: 1 << 28 });
    const oursMs = Date.now() - t1;
    let ours = null;
    try {
      ours = JSON.parse(r.stdout);
    } catch {
      ours = { error: `no JSON: ${r.stdout.slice(0, 100)} ${r.stderr.slice(0, 200)}` };
    }
    const text = verb.toString("utf8");
    const equal = ours.settings === text;
    if (!bad) equal ? same++ : differ++;
    let first = null;
    if (!equal && ours.settings !== undefined) {
      first = 0;
      while (first < text.length && text[first] === ours.settings[first]) first++;
    }
    say(equal ? "same" : "DIFFERENT", {
      // a cached package goes by its id and version, a user's by its file name
      file: path.basename(path.dirname(file)) === "tb-twinserv" ? path.basename(file) : path.relative(path.dirname(path.dirname(file)), file),
      exit: end?.code,
      dialogs: end?.dialogs,
      verbBytes: verb.length,
      bom: verb.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])),
      verbMs,
      oursMs,
      ...(equal ? {} : { error: ours.error, ours: ours.settings?.length, verb: text.length, at: first, verbThere: JSON.stringify(text.slice(Math.max(0, (first ?? 0) - 10), (first ?? 0) + 40)), oursThere: JSON.stringify(ours.settings?.slice(Math.max(0, (first ?? 0) - 10), (first ?? 0) + 40)) }),
    });
  }
  say("total", { same, differ });
  return differ ? 1 : 0;
}

async function save() {
  const exe = makeIdeCopy({ ide: install.exe, dest: path.join(work, "ide") });
  const appdata = path.join(work, "appdata");
  mkdirSync(appdata, { recursive: true });
  const project = path.join(work, "p", "Built.twinproj");
  mkdirSync(path.dirname(project), { recursive: true });
  packTree(project, path.resolve("projects/llvmbuild/src"));
  let run;
  let c;
  try {
    run = await launchIde({ exe, project, env: { APPDATA: appdata } });
    c = await attachIde(run.port);
    if (!c) throw new Error("the IDE's page never came");
    const state = await waitForCompile(c, { project });
    say("compiled", { loaded: state.loaded, timedOut: state.timedOut });
    await c.evaluate(`(() => {
      window.__calls = [];
      const real = hostAppObject;
      hostAppObject = new Proxy(function () {}, { get: (_, k) => {
        if (typeof k !== "string" || k === "then") return undefined;
        return (...a) => { __calls.push([k, a.map((x) => String(x).slice(0, 120))]); return real[k](...a); };
      } });
      return true; })()`);
    const dialogs = async () =>
      (await desktopWindows(run.desktop))
        .filter((w) => w.visible && w.class === "#32770")
        .map((w) => ({ title: w.title, pid: w.pid === run.pid ? "the IDE" : path.basename(w.exe) }));
    const hostCalls = async () => (await c.evaluate("__calls.splice(0)")).filter(([k]) => /Save|Open|Choose|Shell|Exit/.test(k) && !/IDESetting|MetaState/.test(k));
    const built = () => inFolder(path.join(path.dirname(project), "Build"), /\.exe$/i).map((f) => path.basename(f));

    await pressBuild(c);
    const how = await until(async () => {
      const d = await dialogs();
      return d.length ? { dialogs: d } : built().length ? { exe: built() } : null;
    }, 20000);
    say("a saved project, the default build path", { ...how, calls: await hostCalls(), path: await c.evaluate("projectFilePath") });

    await c.evaluate("projectFilePath = undefined");
    await pressBuild(c);
    const asked = await until(
      () => c.evaluate("modalDialogs.map((d) => d.innerText.slice(0, 200)).find((t) => /save/i.test(t)) ?? null"),
      5000,
    );
    say("no path: the page asks", { box: asked, dialogs: await dialogs(), calls: await hostCalls() });
    await c.evaluate("void saveProjectAs()");
    const native = await until(async () => {
      const d = await dialogs();
      return d.length ? d : null;
    }, 10000);
    say("no path: Save pressed", { dialogs: native, calls: await hostCalls() });
    c.close();
  } finally {
    if (run) await shutdownIdeAsync(run);
  }
  return 0;
}

let code = 1;
try {
  code = step === "settings" ? await settings() : step === "save" ? await save() : 2;
} catch (e) {
  console.error(e.stack ?? String(e));
}
process.exit(code);
