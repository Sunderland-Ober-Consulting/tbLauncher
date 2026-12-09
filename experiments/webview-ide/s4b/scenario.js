// Stage 4b's relay scenarios (plan/PLAN-webview-ide.md section 20) on the runner: each waits on the relay's events,
// where s4b-suite.sh's first form waited on fixed timers (run-tbide.mjs --eval 5 and --exit-after). The scenario is
// the first line of <--out>/scenario, which s4b-suite.sh writes:
//   tblaunch ide <project> [--buildAndExit32|64] --size 1280x880 --settings <app> --no-save --answer-dialogs
//         --exit-after 60 --script <this file> --out <dir> --read <experiments/webview-ide> [--wire <sock>]
// Scenarios:
//   build   (with --buildAndExit32/64) the page builds by itself: wait for the build's verdict; a built one ends the
//           IDE (the page's Exit: the run's exit code is 4), a failed one does not
//   edit    edit-round.js adds a third error to Clean.twin; wait for the round settled with 3 problems in 2 files
//   burst   edit-burst.js types a line, rests, and deletes it; wait for the round after it settled with 2 in 1
//   f5      F5; wait for the run's stopped_execution            (page: the console as the page holds it)
//   fail    Build; wait for the build's verdict                 (page)
//   ok      Build; the same                                     (page)
//   crash   F5 on a program that crashes the compiler; wait for its NATIVE EXCEPTION line   (page)
//   exit    F5 on a program that ends the compiler; wait for the next compiler's settled    (page)
//   safe    the target set to nocompile; wait for the Safe Mode compiler's fs tree and version, then 1.5 s of quiet
//           (it must never be done: no event can show that, so this one wait is fixed)
//   form    open ChildBlue.tbform; capture the page until it has not changed for 1.5 s; <--out>/shot.png (run with
//           and without --no-relay; the two must be byte-identical)
// Every scenario but form and build first waits for the project's first round settled and the licence answer, as the
// old 5 s timer did; every one ends after 0.5 s with no relay event (the log's last settle and console lines in).
// The page's console is logged as "script: page console: {entries, lines}" for events-check.mjs. Exit 0 when the
// scenario's event came.
const W = tb.readDirs[0];
const scenario = (await tb.readFile(tb.out + '/scenario')).split(/\r?\n/)[0].trim();
const t0 = Date.now();
const ms = () => `${Date.now() - t0} ms`;
const text = (m) => m.text ?? '';
// the first event at or after `since` that `pred` holds for, waited for up to `timeout` ms
async function until(what, pred, since, timeout = 30000) {
  const m = await tb.poll(() => tb.events(since).find(pred) ?? null, { timeout, interval: 50 });
  if (!m) throw new Error(`${scenario}: no ${what} within ${timeout} ms`);
  await tb.log(`${what} at ${ms()}`);
  return m;
}
const after = (m) => tb.events().indexOf(m) + 1;
// no relay event for `ms` (up to `timeout`)
async function quiet(gap = 500, timeout = 20000) {
  const end = Date.now() + timeout;
  for (let s = tb.seq(); Date.now() < end; ) {
    await tb.sleep(gap);
    if (tb.seq() === s) return;
    s = tb.seq();
  }
  throw new Error(`${scenario}: the relay was never quiet for ${gap} ms`);
}
async function ready() {
  const settled = await until('the first round settled', (m) => m.event === 'settled', 0, 60000);
  await until('the licence answer', (m) => m.event === 'ev' && /root push KeyValidationResult/.test(text(m)), 0, 10000);
  await quiet(300);
  // The IDE empties the DEBUG CONSOLE a second time as the first project opens, which can be seconds after the
  // settle under load (the docs repo's console-cleared-at-open; s6/console-probe.js has the account): a build's
  // lines were gone when the page's console was read (s4b-fail32, 2026-12-09). The docs repo's fix: the list's flag
  // set, the page's first setUseCachedItemHeights(false) has nothing to empty.
  await tb.evaluate('(() => { if (debugConsoleContent.useCachedItemHeights === undefined) debugConsoleContent.useCachedItemHeights = false; })()');
  return settled;
}
const page = (js) => tb.evaluate(js, { awaitPromise: true });
const pageScript = async (file, from, to) => (await tb.readFile(W + '/' + file)).replace(from, to);
// the debug console's entries as the page holds them (console-after.js without its command and its rest)
const CONSOLE = `(() => {
  const d = debugConsoleContent;
  const lines = [];
  for (let i = 0; i < d.itemCount; i++) {
    const div = document.createElement("div");
    div.innerHTML = d.dataNodes[i] ?? "";
    for (const ts of div.querySelectorAll(".ts")) ts.remove();
    lines.push(div.textContent);
  }
  return { entries: d.itemCount, lines };
})()`;
// once the page shows at least the relay's console lines and has stopped adding entries
async function pageConsole() {
  const want = tb.events().filter((m) => m.event === 'console').length;
  let last = -1;
  for (const end = Date.now() + 10000; Date.now() < end; ) {
    const c = await page(CONSOLE);
    if (c.entries >= want && c.entries === last) {
      await tb.log(`page console: ${JSON.stringify(c)}`);
      return c;
    }
    last = c.entries;
    await tb.sleep(200);
  }
  throw new Error(`${scenario}: the page's console never showed the relay's ${want} line(s)`);
}

await tb.log(`scenario ${scenario}`);
if (scenario === 'build') {
  const build = await until('the build', (m) => m.event === 'build', 0, 60000);
  await tb.log(`verdict ${build.verdict}: ${build.detail}`);
  // a built project ends the IDE from the page (Exit) about 160 ms later; this script ends with it
  await quiet();
} else if (scenario === 'edit' || scenario === 'burst') {
  await ready();
  const before = tb.seq();
  const value = await page(await tb.readFile(W + (scenario === 'edit' ? '/edit-round.js' : '/edit-burst.js')));
  await tb.log(`${scenario}: ${JSON.stringify(value)}`);
  // edit-round.js returns as it edits; edit-burst.js after its last edit, the deletion, whose round (2 problems in 1
  // file, as before the burst) settles about 170 ms later
  const since = scenario === 'edit' ? before : tb.seq();
  const [p, f] = scenario === 'edit' ? [3, 2] : [2, 1];
  const s = await until(`a round settled with ${p} problems in ${f} file(s)`, (m) => m.event === 'settled' && m.problems === p && m.files === f, since);
  await tb.log(`settled ${JSON.stringify(s)}`);
  await quiet();
} else if (['f5', 'fail', 'ok', 'crash', 'exit'].includes(scenario)) {
  const first = await ready();
  const since = tb.seq();
  const command = scenario === 'fail' || scenario === 'ok' ? 'tbBuild_Start' : 'tbDebug_StartOrContinue';
  await page(`executeIdeCommand(${JSON.stringify(command)})`);
  if (command === 'tbBuild_Start') {
    const build = await until('the build', (m) => m.event === 'build', since, 60000);
    await tb.log(`verdict ${build.verdict}: ${build.detail}`);
  } else if (scenario === 'f5') await until('the run stopped', (m) => m.event === 'ev' && /debugger event stopped_execution/.test(text(m)), since);
  else if (scenario === 'crash') await until('the NATIVE EXCEPTION line', (m) => m.event === 'console' && /NATIVE EXCEPTION/.test(text(m)), since);
  else {
    const ended = await until('the compiler ended', (m) => m.event === 'compilerEnded' && m.pid === first.pid, since);
    const next = await until('the next compiler', (m) => m.event === 'compiler' && m.pid !== first.pid, after(ended));
    await until("the next compiler's round settled", (m) => m.event === 'settled' && m.pid === next.pid, after(next));
  }
  await quiet();
  await pageConsole();
} else if (scenario === 'safe') {
  const first = await ready();
  const since = tb.seq();
  const v = await page(`(() => {
    const s = document.getElementById("buildConfigSelector");
    const before = s.value;
    s.value = "nocompile";
    s.dispatchEvent(new Event("change", { bubbles: true }));
    return { before, options: [...s.options].map((o) => o.value), after: s.value };
  })()`);
  await tb.log(`target: ${JSON.stringify(v)}`);
  await until('the compiler ended', (m) => m.event === 'compilerEnded' && m.pid === first.pid, since);
  const next = await until('the Safe Mode compiler', (m) => m.event === 'compiler' && m.pid !== first.pid, since);
  await until("its fs tree", (m) => m.event === 'ev' && m.pid === next.pid && /^fs tree: /.test(text(m)), since);
  await until("its version", (m) => m.event === 'ev' && m.pid === next.pid && /^compiler version /.test(text(m)), since);
  await quiet(1500);
  const rounds = tb.events(since).filter((m) => (m.event === 'done' || m.event === 'settled') && m.pid === next.pid);
  if (rounds.length) throw new Error(`safe: the Safe Mode compiler reported ${rounds.length} done/settled event(s)`);
} else if (scenario === 'form') {
  // no relay events to wait on with --no-relay: the page's own state, then the picture
  if (!(await tb.poll(() => page('document.readyState === "complete" && typeof executeIdeCommand === "function" && [...document.querySelectorAll("*")].some((e) => e.children.length === 0 && e.textContent.trim() === "ChildBlue.tbform")'), { timeout: 60000, interval: 100 }))) {
    throw new Error('form: the project explorer never showed ChildBlue.tbform');
  }
  await tb.sleep(500);
  const v = await page(await pageScript('open-file.js', /__FILE__/g, 'ChildBlue.tbform').then((js) => js.replace(/await sleep\(3000\);/, '')));
  await tb.log(`open: ${JSON.stringify(v)}`);
  let last = null;
  let since = Date.now();
  for (const end = Date.now() + 20000; ; ) {
    const { data } = await tb.cdp('Page.captureScreenshot', { format: 'png' });
    if (data !== last) {
      last = data;
      since = Date.now();
    } else if (Date.now() - since >= 1500) break;
    if (Date.now() > end) throw new Error('form: the page kept changing for 20 s');
    await tb.sleep(250);
  }
  await tb.writeFile('shot.png', last, 'base64');
  await tb.log(`shot at ${ms()}`);
} else throw new Error(`no scenario "${scenario}"`);
await tb.log(`scenario ${scenario} done at ${ms()}`);
await tb.exit(0);
