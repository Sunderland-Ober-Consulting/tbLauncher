// What the shipped IDE does where `tblaunch ide` does nothing yet (plan/PLAN-phase4-lanes.md, B4, B5 and "Not a lane's
// gap, but a drop-in's"): the steps of jobs/drop-in-probe.job.json. Each starts the shipped IDE of BETA TB_BETA on a
// private desktop, from a copy of the install under TEMP, with an APPDATA of its own and the docs tools' IDE_FLAGS.
//
//   shell              hostAppObject.Shell: whether it waits for the program, what it answers, the program's parent,
//                      folder and arguments, its window for show 0 and 1, and a command that cannot be run. Nothing is
//                      opened: the commands are this file's own `child` step and a name that does not exist
//   missing <rel>...   CreateCompilerInstance for win64 (DEP off) with those files of the copy gone: the box, whether the
//                      page goes on while it is open, and the answer. The docs repo's troubleshooting-missing lane has
//                      the win32 files
//   page <rel>         a start with that file of the copy gone: the boxes, the window's title, the page's address and text
//   child <out> <ms>   writes what it was started with to <out>, and ends after <ms>
//
// A step passes when it has its answers, whatever they are: the findings are its log, one JSON object a line.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [step, ...a] = process.argv.slice(2);
if (step === "child") {
  const [out, ms] = a;
  const facts = { ppid: process.ppid, cwd: process.cwd(), args: process.argv.slice(2), test: process.env.TB_ADDIN_TEST };
  writeFileSync(`${out}.part`, JSON.stringify(facts));
  renameSync(`${out}.part`, out);
  await new Promise((r) => setTimeout(r, Number(ms)));
  process.exit(0);
}

import { docsUrl, requireDocs } from "../../tools/docs-root.mjs";
requireDocs();
const lib = docsUrl("scripts", "lib/");
const { listIdes } = await import(`${lib}tb-install.mjs`);
const { makeIdeCopy } = await import(`${lib}tb-ide-copy.mjs`);
const { attachIde, captureWindow, desktopWindows, launchIde, postWindowMessage, shutdownIdeAsync, sleep } = await import(
  `${lib}tb-ide.mjs`
);

const BM_CLICK = 0xf5;
const say = (what, o) => console.log(JSON.stringify({ what, ...o }));
const beta = process.env.TB_BETA;
const install = listIdes().find((i) => String(i.build) === beta);
if (!install) {
  console.error(`no install of BETA ${beta} on the Desktop`);
  process.exit(2);
}
const work = path.join(process.env.TEMP, `drop-in-${step}-${process.pid}`);
const exe = makeIdeCopy({ ide: install.exe, dest: path.join(work, "ide") });
const appdata = path.join(work, "appdata");
mkdirSync(appdata, { recursive: true });

// Asks `fn` every 100 ms until it answers something, or null after `ms`.
async function until(fn, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() >= end) return null;
    await sleep(100);
  }
}

// The native boxes on the desktop: title, text and buttons.
async function boxes(desktop) {
  const list = await desktopWindows(desktop, { children: true }).catch(() => []);
  return list.flatMap((w, i) => {
    if (w.class !== "#32770" || !w.visible) return [];
    const kids = [];
    for (let j = i + 1; j < list.length && list[j].depth === 1; j++) kids.push(list[j]);
    const buttons = kids.filter((k) => k.class === "Button");
    const text = kids.filter((k) => k.class === "Static" && k.title).map((k) => k.title);
    return [{ title: w.title, text, buttons: buttons.map((b) => b.title), press: buttons[0]?.hwnd }];
  });
}
const box = (desktop, ms) => until(async () => (await boxes(desktop))[0], ms);
const press = (desktop, b) => postWindowMessage(desktop, b.press, BM_CLICK);
const gone = (rels) => {
  for (const rel of rels) {
    const file = path.join(path.dirname(exe), rel);
    renameSync(file, `${file}.gone`);
  }
};

let run;
try {
  if (step === "missing" || step === "page") gone(a);
  run = await launchIde({ exe, env: { APPDATA: appdata } });
  say("started", { pid: run.pid, port: !!run.port, desktop: run.desktop });

  if (step === "page") {
    const seen = await until(async () => {
      const list = await fetch(`http://127.0.0.1:${run.port}/json/list`).then((r) => r.json(), () => []);
      return list.find((t) => t.type === "page" && t.url.startsWith("http"));
    }, 30000);
    say("page", { title: seen?.title, url: seen?.url.replace(/(\{|%7B)[0-9A-F-]+(\}|%7D)/i, "{key}") });
    say("boxes", { boxes: await boxes(run.desktop) });
    const top = (await desktopWindows(run.desktop)).filter((w) => w.visible);
    for (const w of top) say("window", { title: w.title, class: w.class });
    const main = top.find((w) => /twinBASIC/i.test(`${w.title} ${w.exe}`));
    if (main) {
      const out = path.join(process.env.LR_PROBE_OUT, `page-${path.basename(a[0])}.png`);
      mkdirSync(path.dirname(out), { recursive: true });
      await captureWindow(run.desktop, main.hwnd, out);
      say("picture", { out });
    }
  } else {
    const c = await attachIde(run.port);
    if (!c) throw new Error("the IDE's page never came");
    const ready = await until(() => c.evaluate("typeof hostAppObject !== 'undefined' && !!hostAppObject").catch(() => false), 30000);
    if (!ready) throw new Error("the page has no hostAppObject");
    // calls a host member without waiting: the answer, or the error, is put in window.__probe with how long it took
    const call = (js) =>
      c.evaluate(`(() => { const t = performance.now(); window.__probe = null;
        const done = (o) => { window.__probe = { ...o, ms: Math.round(performance.now() - t) }; };
        Promise.resolve().then(() => ${js}).then(
          (v) => done({ type: v === null ? "null" : typeof v, value: v ?? null }),
          (e) => done({ error: String(e && e.message || e) })); return true; })()`);
    const answer = () => c.evaluate("window.__probe");

    if (step === "missing") {
      await call('hostAppObject.CreateCompilerInstance(false, "win64", false, false, true)');
      const b = await box(run.desktop, 30000);
      say("box", { box: b });
      say("while open", { page: await c.evaluate("1 + 1"), answer: await answer() });
      if (b) await press(run.desktop, b);
      say("answer", { answer: await until(answer, 20000) });
      say("after", { boxes: await boxes(run.desktop) });
    } else if (step === "shell") {
      const me = fileURLToPath(import.meta.url);
      const CHILD_MS = 6000;
      for (const show of [0, 1]) {
        const out = path.join(work, `child-${show}.json`);
        const line = `"${process.execPath}" "${me}" child "${out}" ${CHILD_MS}`;
        await call(`hostAppObject.Shell(${JSON.stringify(line)}, ${show})`);
        const came = await until(() => existsSync(out), 20000);
        const facts = came ? JSON.parse(readFileSync(out, "utf8")) : null;
        const consoles = (await desktopWindows(run.desktop)).filter((w) => w.class === "ConsoleWindowClass");
        say(`shell show ${show}`, {
          childRan: !!came,
          parentIsIde: facts?.ppid === run.pid,
          cwd: facts?.cwd.replace(path.dirname(exe), "<install>"),
          test: facts?.test,
          consoles: consoles.map((w) => ({ visible: w.visible })),
          answerWhileItRuns: await answer(),
        });
        say(`shell show ${show}, answer`, { childLives: CHILD_MS, answer: await until(answer, 20000) });
      }
      await call('hostAppObject.Shell("no-such-program-drop-in-probe.exe", 1)');
      say("no such program", { answer: await until(answer, 10000), box: await box(run.desktop, 3000) });
      for (const b of await boxes(run.desktop)) await press(run.desktop, b);
      say("no such program, then", { answer: await until(answer, 10000), page: await c.evaluate("1 + 1") });
    } else throw new Error(`no step ${step}`);
    c.close();
  }
} finally {
  await shutdownIdeAsync(run);
}
process.exit(0);
