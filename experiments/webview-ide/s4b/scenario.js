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
//   safe    the target set to nocompile; wait for the Safe Mode compiler's fs tree, version and licence answer: it must
//           have started no compile by then. Every compiler sends compilationStarted 0 as the debugger connects; one
//           that compiles starts compile 1 before its licence answer (its settle can come after it, under load), which
//           the scenario checks of its first compiler
//   form    open ChildBlue.tbform; wait for the designer to have drawn it; <--out>/shot.png (run with and without
//           --no-relay; the two must be byte-identical)
// Nothing here waits for silence: each wait is for the event or the page's state that proves the point, and its limit
// only catches a hang. Every scenario but form and build first waits for the project's first round settled, the
// licence answer and the page done opening the project. Each ends with flush(): the compiler has answered a request on
// both its channels, so that the page and the log have all it had sent.
// The page's console is logged as "script: page console: {entries, lines}" for events-check.mjs. Exit 0 when the
// scenario's event came.
const W = tb.readDirs[0];
const scenario = (await tb.readFile(tb.out + '/scenario')).split(/\r?\n/)[0].trim();
const t0 = Date.now();
const ms = () => `${Date.now() - t0} ms`;
const text = (m) => m.text ?? '';
const LICENCE = /root push KeyValidationResult/;
// the first event at or after `since` that `pred` holds for, waited for up to `timeout` ms
async function until(what, pred, since, timeout = 30000) {
  const m = await tb.poll(() => tb.events(since).find(pred) ?? null, { timeout, interval: 50 });
  if (!m) throw new Error(`${scenario}: no ${what} within ${timeout} ms`);
  await tb.log(`${what} at ${ms()}`);
  return m;
}
const after = (m) => tb.events().indexOf(m) + 1;
// The compiler's answers to a request of the page's on the debugger channel and one on the language channel, sent now
// (the thread list, and the object list's filter as it is): a channel's messages come in order, so by then the page has
// handled, and the relay logged, everything the compiler had sent on it. It needs no relay.
async function flush() {
  const missing = await tb.evaluate(`new Promise((done) => {
    const left = new Set(["debugger", "language"]);
    const end = setTimeout(() => done([...left]), 30000);
    const got = (c) => () => { left.delete(c); if (!left.size) { clearTimeout(end); done([]); } };
    debugSocket.request("threads", {}, got("debugger"));
    lspSocket.request("custom/setObjectListFilter", { expandedNodes: fs.objectList.expandedNodes }, got("language"));
  })`, { awaitPromise: true });
  if (missing.length) throw new Error(`${scenario}: the compiler did not answer on its ${missing.join(' and ')} channel within 30 s`);
  await tb.log(`flushed at ${ms()}`);
}
// the page has opened the project: its progress box (and any other) is gone, and the licence is set
async function opened() {
  if (!(await tb.poll(() => tb.evaluate('!!context.projectLoaded.value && !isRestarting && licenceIsSet && modalDialogs.length === 0'), { timeout: 60000, interval: 50 }))) {
    throw new Error(`${scenario}: the page was not done opening the project within 60 s`);
  }
  await tb.log(`the project is open at ${ms()}`);
}
async function ready() {
  const settled = await until('the first round settled', (m) => m.event === 'settled', 0, 60000);
  await until('the licence answer', (m) => m.event === 'ev' && LICENCE.test(text(m)), 0, 10000);
  await opened();
  await flush();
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
// after flush(), so the page has every line the relay has logged
async function pageConsole() {
  const c = await page(CONSOLE);
  await tb.log(`page console: ${JSON.stringify(c)}`);
}

await tb.log(`scenario ${scenario}`);
if (scenario === 'build') {
  const build = await until('the build', (m) => m.event === 'build', 0, 60000);
  await tb.log(`verdict ${build.verdict}: ${build.detail}`);
  if (build.verdict === 'built') {
    // the page ends the IDE (Exit), and this script with it
    await tb.sleep(30000);
    throw new Error('build: the page did not end the IDE within 30 s of its build');
  }
  await flush();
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
  await flush();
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
  await flush();
  await pageConsole();
} else if (scenario === 'safe') {
  const first = await ready();
  const compiles = (pid, events) => events.filter((m) => m.event === 'ev' && m.pid === pid && /^compilationStarted (?!"0+"$)/.test(text(m))).length;
  const licensed = tb.events().findIndex((m) => m.event === 'ev' && m.pid === first.pid && LICENCE.test(text(m)));
  if (!compiles(first.pid, tb.events().slice(0, licensed))) throw new Error('safe: the first compiler answered the licence before it started a compile, so that answer proves nothing of the next one');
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
  await until('its licence answer', (m) => m.event === 'ev' && m.pid === next.pid && LICENCE.test(text(m)), since);
  await flush();
  const started = compiles(next.pid, tb.events(since));
  if (started) throw new Error(`safe: the Safe Mode compiler started ${started} compile(s)`);
  const rounds = tb.events(since).filter((m) => (m.event === 'done' || m.event === 'settled') && m.pid === next.pid);
  if (rounds.length) throw new Error(`safe: the Safe Mode compiler reported ${rounds.length} done/settled event(s)`);
} else if (scenario === 'form') {
  // no relay events to wait on with --no-relay: the page's own state, then the picture
  if (!(await tb.poll(() => page('document.readyState === "complete" && typeof executeIdeCommand === "function" && [...document.querySelectorAll("*")].some((e) => e.children.length === 0 && e.textContent.trim() === "ChildBlue.tbform")'), { timeout: 60000, interval: 100 }))) {
    throw new Error('form: the project explorer never showed ChildBlue.tbform');
  }
  await opened();
  await flush();
  // before the designer is drawn: put in after it, the style has part of the designer's hatching painted again, a level
  // off in some runs, and the picture stays so
  await tb.page.quiet();
  const v = await page(await pageScript('open-file.js', /__FILE__/g, 'ChildBlue.tbform').then((js) => js.replace(/await sleep\(3000\);/, '')));
  await tb.log(`open: ${JSON.stringify(v)}`);
  // the designer has drawn the form: its progress bar is hidden, and it waits for no picture and no change
  const DRAWN = `(() => {
    const g = getCurrentFormEditorGlobals();
    return !!g && g.formProgressBar.classList.contains("displayNone") && !g.designerContainerOUTER.classList.contains("displayNone")
      && !g.outstandingSerializationRequests && !g.pendingChangesCount && g.resyncOverlay.style.visibility !== "visible";
  })()`;
  if (!(await tb.poll(() => page(DRAWN), { timeout: 30000, interval: 50 }))) throw new Error('form: the designer had not drawn the form within 30 s');
  await tb.log(`drawn at ${ms()}`);
  await flush();
  await tb.page.frames();
  await tb.page.captureScreenshot('shot.png', { stable: true });
  await tb.log(`shot at ${ms()}`);
} else throw new Error(`no scenario "${scenario}"`);
await tb.log(`scenario ${scenario} done at ${ms()}`);
await tb.exit(0);
