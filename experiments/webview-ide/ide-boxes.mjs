// Contract 44's checks: the boxes of `tblaunch ide`, and tblaunch as a file named twinBASIC.exe. Each case runs on a
// private tbbroker desktop, on a copy of BETA TB_BETA's install under TEMP, and writes no IDE state.
//
//   TB_BETA=<n> node experiments/webview-ide/ide-boxes.mjs boxes <tblaunch.exe>
//   TB_BETA=<n> node experiments/webview-ide/ide-boxes.mjs as-ide <twinBASIC.exe>     (build.mjs's windowed build)
//
// Exit 0 every case as it should be, 1 not, 2 a mistake in the command line.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync } from "node:fs";
import path from "node:path";
import { docsImport } from "../../tools/docs-root.mjs";

const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const { makeIdeCopy } = await docsImport("scripts/lib/tb-ide-copy.mjs");
const {
  attachIde,
  desktopWindows,
  IDE_FLAGS,
  launchIde,
  launchOnDesktop,
  leaseSlot,
  postWindowMessage,
  shutdownIdeAsync,
  sleep,
} = await docsImport("scripts/lib/tb-ide.mjs");

const BM_CLICK = 0xf5;
const LIMIT = 30000;
const [step, given] = process.argv.slice(2);
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!given || !["boxes", "as-ide"].includes(step) || !install) {
  console.error("usage: TB_BETA=<n> node ide-boxes.mjs boxes|as-ide <exe>");
  process.exit(2);
}
const work = mkdtempSync(path.join(process.env.TEMP, "ide-boxes-"));
const copy = makeIdeCopy({ ide: install.exe, dest: path.join(work, "ide") });
const root = path.dirname(copy);
const hello = path.join(work, "HelloWorld.twinproj");
copyFileSync(path.join(path.dirname(install.exe), "projects", "Sample 1.    HelloWorld", "projectName.twinproj"), hello);

const END_EXIT = "The application will now exit.";
const END_STAY = "Please close the IDE, and restore any missing files.";
const missing = (rel, end) =>
  `ERROR: failed to load the twinBASIC ${rel.slice(-3).toUpperCase()}:\n    ${rel}\n\nThe file could not be found.  See https://twinbasic.com/missing\n\n${end}`;

const { desktop, release } = await leaseSlot({ tag: "ide-boxes" });
let bad = 0;
const check = (name, problems) => {
  if (problems.length) bad++;
  console.log(`${problems.length ? "FAIL" : "ok  "} ${name}${problems.length ? `: ${problems.join("; ")}` : ""}`);
};
const until = async (fn, ms = LIMIT) => {
  for (const end = Date.now() + ms; ; await sleep(100)) {
    const v = await fn();
    if (v || Date.now() >= end) return v;
  }
};
async function boxes(on = desktop) {
  const list = await desktopWindows(on, { children: true }).catch(() => []);
  return list.flatMap((w, i) => {
    if (w.class !== "#32770" || !w.visible) return [];
    const kids = [];
    for (let j = i + 1; j < list.length && list[j].depth === 1; j++) kids.push(list[j]);
    const text = kids.filter((k) => k.class === "Static" && k.title).map((k) => k.title.replace(/\r\n/g, "\n")).join("\n");
    return [{ title: w.title, text, press: kids.find((k) => k.class === "Button")?.hwnd }];
  });
}
async function without(rels, fn) {
  for (const r of rels) renameSync(path.join(root, r), path.join(root, `${r}.gone`));
  try {
    return await fn();
  } finally {
    for (const r of rels) renameSync(path.join(root, `${r}.gone`), path.join(root, r));
  }
}

// One start: `box` is the text wanted in a box (null: none may come), `code` the exit code, or "stays" when the IDE is to
// go on after the box; `err` is what standard error must match ("" for nothing)
let runs = 0;
async function start(name, exe, args, { box, code, err, redirect = true, quiet = false }) {
  const problems = [];
  const at = path.join(work, `run${++runs}`);
  mkdirSync(at);
  const [so, se] = [path.join(at, "out.txt"), path.join(at, "err.txt")];
  const r = await launchOnDesktop({ exe, args, desktop, env: process.env, ...(redirect ? { stdout: so, stderr: se } : {}) });
  let code_ = null;
  const done = r.exited.then((c) => {
    code_ = c;
  });
  try {
    const seen = await until(async () => (await boxes())[0] ?? (code_ !== null ? "ended" : null));
    if (box === null) {
      if (seen?.text) problems.push(`a box came: ${JSON.stringify(seen)}`);
    } else if (!seen?.text) problems.push(`no box came (exit ${code_})`);
    else {
      if (seen.title !== "twinBASIC IDE") problems.push(`the box is titled ${JSON.stringify(seen.title)}`);
      if (seen.text !== box) problems.push(`the box says ${JSON.stringify(seen.text)}`);
    }
    if (seen?.press) await postWindowMessage(desktop, seen.press, BM_CLICK);
    if (code === "stays") {
      if (await until(async () => code_ !== null, 3000)) problems.push(`it ended, exit ${code_}`);
      if ((await boxes()).length) problems.push("the box came again");
    } else {
      await until(async () => code_ !== null);
      if (code_ !== code) problems.push(`exit ${code_}, ${code} wanted`);
    }
  } finally {
    r.launcher.kill();
    await Promise.race([done, sleep(5000)]);
  }
  if (redirect) {
    const [out, error] = [so, se].map((f) => readFileSync(f, "utf8"));
    if (err !== undefined && (err === "" ? error !== "" : !err.test(error))) problems.push(`standard error ${JSON.stringify(error)}`);
    if (quiet && out !== "") problems.push(`standard output ${JSON.stringify(out.slice(0, 200))}`);
  }
  check(name, problems);
}

const PAGE_SERVER = ["", "_LAA", "_noDEP", "_noDEP_LAA"].map((v) => `bin/twinBASIC_win32${v}.exe`);
// the variant HelloWorld needs, which tblaunch starts at once (contract 46); the shipped IDE asks for _noDEP_LAA first
const VARIANT = ["bin/twinBASIC_win32_noDEP.exe"];
const DLL = ["bin/twinBASIC_win32.dll"];
const EXE_BOX = missing("\\bin\\twinBASIC_win32.exe", END_EXIT);
const DLL_BOX = missing("\\bin\\twinBASIC_win32.dll", END_EXIT);
const GONE = /^tblaunch ide: no such file: .*\\bin\\twinBASIC_win32\.(exe|dll)\r?\n$/;

if (step === "boxes") {
  const exe = path.resolve(given);
  const ide = (...more) => ["ide", "--ide", copy, "--no-save", "--udf", path.join(work, "udf"), ...more];
  await without(PAGE_SERVER, async () => {
    await start("no win32 exe: the shipped box, exit 1", exe, ide(), { box: EXE_BOX, code: 1, err: GONE });
    await start("no win32 exe with --answer-dialogs: no box, exit 1", exe, ide("--answer-dialogs"), { box: null, code: 1, err: GONE });
  });
  await without(DLL, () => start("no win32 DLL: the box names it, exit 1", exe, ide(), { box: DLL_BOX, code: 1, err: GONE }));
  const nowhere = path.join(work, "nowhere", "twinBASIC.exe");
  await start("no install: a box with the message, exit 1", exe, ["ide", "--ide", nowhere, "--no-save"], {
    box: `ERROR: the IDE could not be started:\n    no such file: ${nowhere}\n\n${END_EXIT}`,
    code: 1,
    err: /^tblaunch ide: no such file: .*nowhere/,
  });
  await without(VARIANT, async () => {
    const box = missing("\\bin\\twinBASIC_win32_noDEP.exe", END_STAY);
    await start("no compiler variant: the shipped box, the IDE stays", exe, ide(hello), { box, code: "stays", err: "" });
    await start("--buildAndExit32 with no compiler: no box, exit 1", exe, ide("--buildAndExit32", hello), {
      box: null,
      code: 1,
      err: /^tblaunch ide: the compiler could not be started: no such file: .*_noDEP\.exe\r?\n$/,
    });
  });
} else {
  copyFileSync(path.resolve(given), copy);
  // another install named by TB_IDE must not be taken: the file's own folder is the install
  process.env.TB_IDE = install.exe;
  await start("a tool with no state option is refused, exit 2", copy, [], { box: null, code: 2, err: /^tblaunch ide: standard output is not a console/, quiet: true });
  await without(PAGE_SERVER, async () => {
    await start("no win32 exe: the box, nothing on standard output", copy, IDE_FLAGS, { box: EXE_BOX, code: 1, err: GONE, quiet: true });
    // no standard output at all, as from Explorer: a person, so the state rule lets it pass, and the start then fails
    await start("no standard output: not refused as a tool", copy, [], { box: EXE_BOX, code: 1, redirect: false });
  });

  const log = path.join(work, "ide.log");
  const appdata = path.join(work, "appdata");
  mkdirSync(appdata);
  const run = await launchIde({ exe: copy, flags: [...IDE_FLAGS, "--log", log], env: { APPDATA: appdata } });
  const problems = [];
  try {
    const c = await attachIde(run.port);
    if (!c) problems.push("the page never came");
    else {
      await until(() => c.evaluate("typeof hostAppObject !== 'undefined' && !!hostAppObject").catch(() => false));
      const shell = (cmd) => c.evaluate(`hostAppObject.Shell(${JSON.stringify(cmd)}, 1)`, { awaitPromise: true });
      const link = "https://example.com/a?b=1&c=2";
      for (const [cmd, want] of [
        [`cmd.exe /c start "link" "${link}"`, true],
        [`cmd.exe /c start "link" "${link}" & "x"`, false],
        ['cmd.exe /c start "link" "C:\\Windows\\notepad.exe"', false],
        ["cmd.exe /c exit 0", false],
      ]) {
        const got = await shell(cmd);
        if (got !== want) problems.push(`Shell(${cmd}) answered ${got}`);
      }
      const opened = readFileSync(log, "utf8").match(/ {2}open .*/g) ?? [];
      if (opened.length !== 1 || opened[0].trim() !== `open ${link}`) problems.push(`opened ${JSON.stringify(opened)}`);
      const consoles = (await desktopWindows(run.desktop)).filter((w) => w.class === "ConsoleWindowClass" && w.visible);
      if (consoles.length) problems.push(`${consoles.length} console window(s)`);
      c.close();
    }
    const said = existsSync(log) ? /install (.*)/.exec(readFileSync(log, "utf8"))?.[1].trim() : null;
    if (said?.toLowerCase() !== root.toLowerCase()) problems.push(`the install is ${said}`);
  } finally {
    await shutdownIdeAsync(run);
  }
  check("twinBASIC.exe: its own folder's install, no console, links logged and nothing else run", problems);
}
await release();
console.log(bad ? `${bad} failed` : "all passed");
process.exit(bad ? 1 : 0);
