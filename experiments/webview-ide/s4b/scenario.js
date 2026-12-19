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
//   crashloop  a project whose compile crashes the compiler (projects/crash-compile): the page's restarts, until Safe
//           Mode's dialog; crashbuild: the same with --buildAndExit32/64, and what the page's build does in Safe Mode
//   form    open ChildBlue.tbform; wait for the designer to have drawn it; <--out>/shot.png (run with and without
//           --no-relay; the two must be byte-identical)
//   designer  (protocol work, jobs/protocol.job.json) every request of the designer channel, on the form project
//   bas-only, bas-mixed  (contract 36) on projects/bas-only or bas-mixed: the first round settles with the problems the
//           .bas holds (none; one in one file)
//   vbpforms  as vbp, with a .frm and a .ctl in the .vbp: the next compiler's round settles; the tree is logged
//   procs   (protocol work) 11 BringProcessToFront and 12 TerminateProcess, on a child the scenario starts with 42
//           CreateProcessAndWait, and on pid 0
//   savefail  (protocol work) 19 SaveFailedResponse: the project pointed at a folder, then each save the page can start
//           (fs 8, a build, F5), 10, and 19 unprompted; a box for push 246, if one comes, answered Cancel, then Try
//           Again with a path that works (none came on BETA 1055)
//   lang    (protocol work) 37 LiveUpdateLanguage: the language set to de-de by the page's own menu action, then back to
//           en-gb; the answer, and a round after each (the text of its diagnostics and threads is in the capture)
//   debugmode  (protocol work) 25 SetDebugMode, sent raw (the page's debugMode is always 0): 1, a round, then 0
//   shell   (protocol work) 17 Shell and 18 ShellMuted: commands that write a file under --out, raw and through
//           root.Shell, and a program that does not exist (17's reports come late: the pushes and console lines it
//           logs fall in the next request's window; shellone gives each request its own)
//   shellone  (protocol work) the same requests one at a time, each followed by a fence (42 of "cmd /c exit 7"): which
//           of them report their process in pushes 249/248 and the console; forwards, then reversed
//   p249    (protocol work) push 249's second i32: 42 of a ping and of "cmd /c exit 7" in one run, one at a time
//   variant  (contract 46) the project is refused by no compiler: the first load, after a restart, and after Open
//           Project of the project <out>/also names and back, one compiler each, the page's two flags as it was given
//           them. Then the page's flag set wrong by hand, as if the host had guessed wrong: the page asks for that
//           compiler and gets it, is refused once, and its own retry opens the project. Without <out>/also, the first two only
//   start   (contract 46) no project at first, then Open Project of <out>/also, which lacks LAA: one compiler
//   dialog  (contract 46, with --real-dialogs) a native dialog asked for with no answer queued answers "", at once
//   packages  (contract 46) the user packages' settings as the page holds them, to <out>/packages.json
//   lbproto  (protocol work) the liveBackup channel's framing: ids, opcodes and short frames, each with a fence behind it
//   exportv  (protocol work) 14 ExportProject plain and verbose, with the path's end as the page writes it and without
//   silent  (protocol work) the root requests that go unanswered, beside opcodes with no name
//   ippb    (protocol work) on projects/form-ocx: each ActiveX control of the toolbox added, and -6 for its marked properties
//   desclose  (protocol work) the designer closed (-7), then asked again
//   llvmstop  (protocol work) 44 TerminateLlvmCacheServer, with the server of wv-job.mjs's --cache-lease running, then
//           again with it gone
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
  const told = tb.events(since).filter((m) => m.event === 'safeMode');
  if (told.length !== 1 || told[0].pid !== next.pid || told[0].crashed !== false) throw new Error(`safe: one safeMode event of compiler ${next.pid} with crashed false wanted: ${JSON.stringify(told)}`);
  await until("its fs tree", (m) => m.event === 'ev' && m.pid === next.pid && /^fs tree: /.test(text(m)), since);
  await until("its version", (m) => m.event === 'ev' && m.pid === next.pid && /^compiler version /.test(text(m)), since);
  await until('its licence answer', (m) => m.event === 'ev' && m.pid === next.pid && LICENCE.test(text(m)), since);
  await flush();
  const started = compiles(next.pid, tb.events(since));
  if (started) throw new Error(`safe: the Safe Mode compiler started ${started} compile(s)`);
  const rounds = tb.events(since).filter((m) => (m.event === 'done' || m.event === 'settled') && m.pid === next.pid);
  if (rounds.length) throw new Error(`safe: the Safe Mode compiler reported ${rounds.length} done/settled event(s)`);
} else if (scenario === 'crashloop' || scenario === 'crashbuild') {
  // A project whose compile crashes the compiler, opened from the command line (projects/crash-compile): the page
  // restarts the compiler at each crash, then goes to Safe Mode. Logged as they change: the page's restart history
  // (autoRestartHistory, in ms of the page's clock), its target and its dialogs; and every compiler's start and end.
  // crashbuild is the same with --buildAndExit32/64: the page asks each compiler for a build, Safe Mode's too.
  const LOOK = `(() => typeof autoRestartHistory === "undefined" || typeof buildConfigSelector === "undefined" ? null : JSON.stringify({
    history: autoRestartHistory.map((x) => Math.round(x)), target: buildConfigSelector.value, licence: licenceIsSet,
    dialogs: [...document.querySelectorAll(".modalDialogContainer")].map((m) => m.innerText.replace(/\\s+/g, " ").trim().slice(0, 90)) }))()`;
  let last = null;
  let seen = 0;
  async function look() {
    const now = await tb.evaluate(LOOK);
    if (now && now !== last) await tb.log(`page at ${ms()}: ${(last = now)}`);
    for (const m of tb.events().slice(seen)) {
      seen++;
      if (['compiler', 'compilerEnded', 'done', 'settled', 'build'].includes(m.event)) await tb.log(`event ${JSON.stringify(m)}`);
      else if (m.event === 'console') await tb.log(`console: ${text(m)}`);
    }
    return now && JSON.parse(now);
  }
  const safe = await tb.poll(async () => ((await look())?.target === 'nocompile' ? true : null), { timeout: 40000, interval: 50 });
  if (!safe) throw new Error(`${scenario}: the page was not in Safe Mode within 40 s`);
  // Safe Mode's compiler: the first one after the last that ended; its licence answer, then the page done loading
  const next = await tb.poll(async () => {
    await look();
    const lic = tb.events().filter((m) => m.event === 'ev' && LICENCE.test(text(m))).pop();
    const comp = tb.events().filter((m) => m.event === 'compiler').pop();
    const ended = tb.events().some((m) => m.event === 'compilerEnded' && m.pid === comp?.pid);
    return comp && !ended && lic?.pid === comp.pid ? comp : null;
  }, { timeout: 15000, interval: 50 });
  if (!next) throw new Error(`${scenario}: no Safe Mode compiler with a licence answer within 15 s`);
  await tb.log(`Safe Mode's compiler ${next.pid} has its licence at ${ms()}`);
  const told = tb.events().filter((m) => m.event === 'safeMode');
  if (told.at(-1)?.pid !== next.pid || told.some((m) => m.crashed !== true)) throw new Error(`${scenario}: a safeMode event of compiler ${next.pid} with crashed true wanted: ${JSON.stringify(told)}`);
  if (scenario === 'crashbuild') {
    // what the page's build does there: its verdict, or the page's Exit, which ends this script (exit 4). 10 s is the
    // measurement's end, not a wait for silence to mean something
    const b = await tb.poll(async () => {
      await look();
      return tb.events().find((m) => m.event === 'build' && m.pid === next.pid) ?? null;
    }, { timeout: 10000, interval: 50 });
    await tb.log(`the build in Safe Mode: ${b ? JSON.stringify(b) : 'no verdict in 10 s'}`);
  } else if (!(await tb.poll(async () => ((await look())?.dialogs.some((d) => /SafeMode/i.test(d)) ? true : null), { timeout: 15000, interval: 50 }))) {
    throw new Error('crashloop: no Safe Mode dialog within 15 s');
  } else {
    // contract 46: the page's refused first compiler is gone, and the crashes it takes are still the shipped IDE's three
    const before = tb.events().slice(0, tb.events().indexOf(told[0])).filter((m) => m.event === 'compiler').length;
    if (before !== 3) throw new Error(`crashloop: Safe Mode after ${before} compiler(s), 3 wanted`);
  }
  await flush();
  await look();
  const settled = tb.events().filter((m) => m.event === 'settled');
  await tb.log(`crash loop: ${tb.events().filter((m) => m.event === 'compiler').length} compilers, ${tb.events().filter((m) => m.event === 'compilerEnded').length} ended, ${settled.length} settled`);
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
} else if (scenario === 'designer') {
  // The designer channel's requests, each from the page's own function where it has one (PROTOCOL-client.md 2.5;
  // the protocol work, not a check of tblaunch): open ChildBlue.tbform, change the form's Caption (-3), add a menu
  // item (-4), resync the designer to the live form (its per-control picture requests, and a cancellation if one is
  // still out), ask a property's drop-down list (-6, sent raw: only a property backed by its control's property pages
  // has one), and close the designer (-7). Each step waits for the compiler's answer the page counts: the leading i32
  // of every frame the compiler sends is recorded in the page, and the page's own counters must be back at rest.
  await ready();
  await tb.log(`open: ${JSON.stringify(await page(await pageScript('open-file.js', /__FILE__/g, 'ChildBlue.tbform').then((js) => js.replace(/await sleep\(3000\);/, ''))))}`);
  const DRAWN = `(() => {
    const g = getCurrentFormEditorGlobals();
    return !!g && g.isInFullFormMode && g.formProgressBar.classList.contains("displayNone") && !g.designerContainerOUTER.classList.contains("displayNone")
      && !g.outstandingSerializationRequests && !g.pendingChangesCount && g.resyncOverlay.style.visibility !== "visible";
  })()`;
  if (!(await tb.poll(() => page(DRAWN), { timeout: 30000, interval: 50 }))) throw new Error('designer: the form was not drawn within 30 s');
  await tb.log(`drawn at ${ms()}`);
  // every frame the compiler sends the designer, by its leading i32, in the page
  await page(`(() => {
    const g = getCurrentFormEditorGlobals();
    window.__dsg = { socket: g.exampleSocket, leads: [] };
    g.exampleSocket.addEventListener("message", (m) => { if (m.data instanceof ArrayBuffer && m.data.byteLength >= 4) window.__dsg.leads.push(new DataView(m.data).getInt32(0, true)); });
  })()`);
  const leads = () => page('window.__dsg.leads.length');
  async function answered(what, js, pred, timeout = 30000) {
    const n = await leads();
    const v = await page(js);
    await tb.log(`${what}: sent ${JSON.stringify(v ?? null)}`);
    const got = await tb.poll(async () => {
      const l = await page(`window.__dsg.leads.slice(${n})`);
      return (await page(pred)) && l.length ? l : null;
    }, { timeout, interval: 50 });
    if (!got) throw new Error(`designer: ${what}: no answer within ${timeout} ms`);
    await tb.log(`${what}: answered with ${JSON.stringify(got)} at ${ms()}`);
  }
  const AT_REST = '(() => { const g = getCurrentFormEditorGlobals(); return !g.pendingChangesCount && !g.outstandingSerializationRequests; })()';
  await answered('-3 the Caption', '(() => { const g = getCurrentFormEditorGlobals(); changeProperty(g, g.designer, "Caption", "ProtoCaption"); return g.pendingChangesCount; })()', AT_REST);
  await answered('-4 a menu item', '(() => { const g = getCurrentFormEditorGlobals(); insertMenuItem(g, g.designer, g.designer.firstChild, "ProtoMenu"); return g.pendingChangesCount; })()', AT_REST);
  await answered('a resync', '(() => { const g = getCurrentFormEditorGlobals(); resyncToLiveForm(g); return { full: g.isInFullFormMode, outstanding: g.outstandingSerializationRequests }; })()', DRAWN);
  await answered('-6 a drop-down', `(() => {
    const g = getCurrentFormEditorGlobals();
    if (!g.ippbRequestId) g.ippbRequestId = 1;
    if (!g.ippbRequests) g.ippbRequests = {};
    const d = { requestID: g.ippbRequestId++, controls: [g.designer.formDesignerControlId], propertyName: "BorderStyle", dispID: 0 };
    window.__dsg.ippb = null;
    g.ippbRequests["request_" + d.requestID] = (r) => { window.__dsg.ippb = r; };
    g.exampleSocket.send(g.uniqueFormDesignerId + "/-1/-6/FORMJSON/0/" + JSON.stringify(d));
    return d;
  })()`, 'window.__dsg.ippb !== null');
  await tb.log(`-6 result: ${JSON.stringify(await page('window.__dsg.ippb'))}`);
  // closing: the page sends -7 and drops the designer; whether the compiler answers or closes the socket is the fact
  const n = await leads();
  await tb.ide.closeTabs({ discard: true });
  const closed = await tb.poll(() => page('window.__dsg.socket.readyState === 3'), { timeout: 10000, interval: 50 });
  await tb.log(`-7 close: socket ${closed ? 'closed' : `still open (readyState ${await page('window.__dsg.socket.readyState')})`} at ${ms()}; frames since: ${JSON.stringify(await page(`window.__dsg.leads.slice(${n})`))}`);
  await flush();
} else if (scenario === 'root') {
  // Root requests the page has a function for and no earlier capture holds (protocol work), each through that function
  // or, where it shows a box or needs a choice, through the page's root socket with the function's own arguments.
  // Each step logs the compiler's answer: its code and payload. Files go under --out.
  await ready();
  const outDir = tb.out.replace(/\//g, '\\');
  const ask = async (what, js) => {
    const r = await page(`new Promise((done) => {
      const end = setTimeout(() => done({ timeout: true }), 15000);
      const ans = (code, payload) => { clearTimeout(end); const b = new Uint8Array(payload ?? new ArrayBuffer(0));
        done({ code, bytes: b.length, text: new TextDecoder().decode(b.slice(0, 300)), hex: [...b.slice(0, 16)].map((x) => x.toString(16).padStart(2, "0")).join(" ") }); };
      ${js}
    })`);
    await tb.log(`${what}: ${JSON.stringify(r)} at ${ms()}`);
    return r;
  };
  const W = 'root.webSocket';
  await ask('6 MultiUpdateStart', `${W}.request0(RequestMultiUpdateStart, ans)`);
  await ask('7 MultiUpdateEnd', `${W}.request0(RequestMultiUpdateEnd, ans)`);
  await ask('34 NotifyChangedTheme', `${W}.request1(RequestNotifyChangedTheme, getBaseThemeName(), ans)`);
  await ask('32 AddinsStateList', `${W}.request0(RequestAddinsStateList, ans)`);
  // the import flow's path: <project>/<folder>/<file>, as the compiler's own tree names it (success is code 1)
  await ask('39 ReadFileDirect (a disk path)', `${W}.request1(RequestReadFileDirect, projectFilePath, ans)`);
  await ask('39 ReadFileDirect (project/Sources/Clean.twin)', `${W}.request1(RequestReadFileDirect, g_CurrentProjectName + "/Sources/Clean.twin", ans)`);
  await ask('39 ReadFileDirect (/project/Sources/Clean.twin)', `${W}.request1(RequestReadFileDirect, "/" + g_CurrentProjectName + "/Sources/Clean.twin", ans)`);
  await ask('39 ReadFileDirect (project/Sources/NoSuch.twin)', `${W}.request1(RequestReadFileDirect, g_CurrentProjectName + "/Sources/NoSuch.twin", ans)`);
  await ask('42 CreateProcessAndWait (cmd /c echo)', `${W}.request1(RequestCreateProcessAndWait, "cmd.exe /c echo proto42", ans)`);
  await ask('42 CreateProcessAndWait (exit code 3)', `${W}.request1(RequestCreateProcessAndWait, "cmd.exe /c echo err1>&2 & exit 3", ans)`);
  await ask('14 ExportProject (i=1, verbose)', `${W}.request1a(RequestExportProject, 1, ${JSON.stringify(`${outDir}\\export-v2`)}, ans)`);
  await ask('14 ExportProject (i=0)', `${W}.request1a(RequestExportProject, 0, ${JSON.stringify(`${outDir}\\export-v1`)}, ans)`);
  await ask('43 CreateFusionExe', `${W}.request0(RequestCreateFusionExe, ans)`);
  // the answer comes at once; the save is done when push 237 (SaveProjectCompleted) comes, if it comes for a Save As
  const saveSince = tb.seq();
  await ask('5 SaveProjectAs', `${W}.request1(RequestSaveProjectAs, ${JSON.stringify(`${outDir}\\saved-as.twinproj`)}, ans)`);
  const saved = await tb.poll(() => tb.events(saveSince).find((m) => m.event === 'ev' && /root push SaveProjectCompleted/.test(text(m))) ?? null, { timeout: 10000, interval: 50 });
  await tb.log(`5 SaveProjectAs: ${saved ? `push SaveProjectCompleted at ${ms()}` : 'no SaveProjectCompleted push within 10 s'}`);
  // does the next save write to the new path? fs SaveProject (8), as Ctrl+S sends it; code 1 is saved
  await ask('fs 8 SaveProject after Save As', 'fs.webSocket.request0(8, ans)');
  await tb.log(`file saved-as.twinproj after the save: ${await tb.readFile(`${tb.out}/saved-as.twinproj`).then((s) => `${s.length} chars`, () => 'missing')}`);
  await flush();
  // the files the exports and the save left, read back through the runner (only --out is readable)
  for (const f of ['saved-as.twinproj', 'export-v1/diag/Settings', 'export-v2/diag/Settings', 'export-v1/Settings', 'export-v2/Settings']) {
    const got = await tb.readFile(`${tb.out}/${f}`).then((s) => `${s.length} chars`, () => 'missing');
    await tb.log(`file ${f}: ${got}`);
  }
} else if (scenario === 'procs') {
  // 11 BringProcessToFront and 12 TerminateProcess (protocol work). The page sends them only from the menu of a row of
  // its running processes, which push 249 ProcessStarted adds with the child's pid and push 248 ProcessEnded removes.
  // The child is the scenario's own: 42 CreateProcessAndWait of a ping that runs for 30 s. Each request is followed by
  // 32 AddinsStateList, which always answers: whether the request had answered by then is logged, and again at the end.
  // No pid but that child's and 0 is ever sent, and the child's never once it has ended.
  const first = await ready();
  const compilers = () => tb.events().filter((m) => m.event === 'compiler').map((m) => m.pid);
  await page(`(() => {
    window.__pr = { answers: {}, p42: null };
    const t0 = performance.now();
    window.__pr.at = () => Math.round(performance.now() - t0);
    window.__pr.rec = (key) => (code, payload) => { const b = new Uint8Array(payload ?? new ArrayBuffer(0));
      window.__pr.answers[key] = { code, bytes: b.length, hex: [...b.slice(0, 16)].map((x) => x.toString(16).padStart(2, "0")).join(" "),
        i32: b.length >= 4 ? new DataView(b.buffer, b.byteOffset).getInt32(0, true) : null, at: window.__pr.at() }; };
    window.__pr.rows = () => [...runningProcessesContainer.childNodes].map((e) => ({ pid: e.processId, text: e.textContent }));
    root.webSocket.request1(RequestCreateProcessAndWait, "ping.exe -n 31 127.0.0.1", (code, payload) => {
      window.__pr.p42 = { code, at: window.__pr.at(), text: new TextDecoder().decode(new Uint8Array(payload ?? new ArrayBuffer(0)).slice(0, 300)) }; });
  })()`);
  const rows = await tb.poll(async () => { const r = await page('window.__pr.rows()'); return r.length ? r : null; }, { timeout: 15000, interval: 50 });
  if (!rows) throw new Error('procs: no running process row within 15 s of 42');
  await tb.log(`rows: ${JSON.stringify(rows)} at ${ms()}`);
  const pid = rows[0].pid;
  if (rows.length !== 1 || !Number.isInteger(pid) || pid <= 0 || compilers().includes(pid)) throw new Error(`procs: the row's pid ${pid} is not the child alone`);
  // a request, then 32 after it; logged: its answer as at 32's, the row list then
  async function send(key, op, p) {
    await page(`new Promise((done) => {
      root.webSocket.request1(${op}, intToUint8Array(${p}), window.__pr.rec(${JSON.stringify(key)}));
      root.webSocket.request0(RequestAddinsStateList, (c) => { window.__pr.answers[${JSON.stringify(key + ' then 32')}] = { code: c, at: window.__pr.at() }; done(); });
    })`);
    await tb.log(`${key}: ${JSON.stringify(await page(`({ answer: window.__pr.answers[${JSON.stringify(key)}] ?? null, then32: window.__pr.answers[${JSON.stringify(key + ' then 32')}], rows: window.__pr.rows(), p42: window.__pr.p42 })`))} at ${ms()}`);
  }
  // the child is still running: its row is there, and 42 has not answered
  const still = async () => (await page(`!window.__pr.p42 && window.__pr.rows().some((r) => r.pid === ${pid})`));
  if (!(await still())) throw new Error('procs: the child ended before 11');
  await send('11 BringProcessToFront (the child)', 'RequestBringProcessToFront', pid);
  if (!(await still())) throw new Error('procs: the child ended before 12');
  await send('12 TerminateProcess (the child)', 'RequestTerminateProcess', pid);
  // the child gone: its row removed (push 248), and 42's answer
  const gone = await tb.poll(() => page(`!window.__pr.rows().some((r) => r.pid === ${pid}) && window.__pr.p42`), { timeout: 15000, interval: 50 });
  await tb.log(`after 12: ${gone ? `row gone, 42 answered ${JSON.stringify(gone)}` : `not both within 15 s: ${JSON.stringify(await page('({ rows: window.__pr.rows(), p42: window.__pr.p42 })'))}`} at ${ms()}`);
  await send('11 BringProcessToFront (pid 0)', 'RequestBringProcessToFront', 0);
  await send('12 TerminateProcess (pid 0)', 'RequestTerminateProcess', 0);
  await flush();
  await tb.log(`answers at the end: ${JSON.stringify(await page('window.__pr.answers'))}`);
  const alive = await tb.poll(() => tb.events().find((m) => m.event === 'compilerEnded' && m.pid === first.pid) ?? null, { timeout: 100, interval: 50 });
  await tb.log(`the compiler ${first.pid}: ${alive ? 'ended' : 'still running'}`);
} else if (scenario === 'savefail') {
  // 19 SaveFailedResponse (protocol work): the page sends it only from its box for push 246 SaveFailed, Try Again with
  // the box's path (i = 2) or Cancel (i = 1, ""). The project is pointed by the page's saveProjectAs (5) at a path
  // under --out that is a folder. fs 8 SaveProject, Ctrl+S's save, fails there with an answer of its own (code 2 and
  // GetLastError) and no push, so it is logged once; a save the compiler starts itself sends 246, and a build is
  // tried as that save. The box is answered by its own buttons.
  await ready();
  const outDir = tb.out.replace(/\//g, '\\');
  const pushes = (since) => tb.events(since).filter((m) => m.event === 'ev' && /root push /.test(text(m))).map((m) => text(m).slice(0, 200));
  await tb.writeFile(`${tb.out}/blocked.twinproj/keep.txt`, 'x');
  await page(`(() => {
    window.__sf = { saves: [] };
    const t0 = performance.now();
    window.__sf.at = () => Math.round(performance.now() - t0);
    window.__sf.box = () => { const i = document.querySelector(".dialogFilePathInput"); if (!i) return null;
      const c = i.closest(".modalDialogContainer"); return { text: c.innerText.slice(0, 400), input: i.value, buttons: [...c.querySelectorAll(".msgBoxButtons *")].filter((b) => !b.children.length && b.textContent.trim()).map((b) => b.textContent.trim()) }; };
    window.__sf.press = (caption, path) => { const i = document.querySelector(".dialogFilePathInput"); const c = i.closest(".modalDialogContainer");
      if (path !== undefined) i.value = path;
      const b = [...c.querySelectorAll(".msgBoxButtons *")].find((x) => !x.children.length && x.textContent.trim() === caption);
      if (!b) return false; b.click(); return true; };
    window.__sf.save = () => { const k = window.__sf.saves.length; window.__sf.saves.push({ sent: window.__sf.at(), answer: null });
      fs.webSocket.request0(8, (code, payload) => { window.__sf.saves[k].answer = { code, bytes: payload ? payload.byteLength : 0, at: window.__sf.at() }; }); return k; };
  })()`);
  await page(`new Promise((done) => root.saveProjectAs(${JSON.stringify(`${outDir}\\blocked.twinproj`)}, done))`);
  await tb.log(`saveProjectAs (a folder) answered; page path ${JSON.stringify(await page('projectFilePath'))} at ${ms()}`);
  // fs 8 there: its own answer, no box expected
  let since = tb.seq();
  const k0 = await page('window.__sf.save()');
  await tb.poll(() => page(`window.__sf.saves[${k0}].answer`), { timeout: 15000, interval: 50 });
  await tb.log(`fs 8 SaveProject (a folder): ${JSON.stringify(await page(`window.__sf.saves[${k0}]`))}; box ${JSON.stringify(await page('window.__sf.box()'))}; pushes ${JSON.stringify(pushes(since))}`);
  // the page's alert for it, accepted by --answer-dialogs, is in the log; nothing else is open
  // a build: the box for push 246, or the build's verdict with no box
  async function build(round) {
    const s = tb.seq();
    await page('executeIdeCommand("tbBuild_Start")');
    const got = await tb.poll(async () => {
      const box = await page('window.__sf.box()');
      if (box) return { box };
      const b = tb.events(s).find((m) => m.event === 'build');
      return b ? { build: `${b.verdict}: ${b.detail}` } : null;
    }, { timeout: 60000, interval: 50 });
    await tb.log(`${round}: ${JSON.stringify(got)}; pushes ${JSON.stringify(pushes(s))} at ${ms()}`);
    return { got, since: s };
  }
  // after a box is answered: the box gone, then the build's verdict or 15 s
  async function after(round, s) {
    const gone = await tb.poll(() => page('!window.__sf.box()'), { timeout: 15000, interval: 50 });
    const b = await tb.poll(() => tb.events(s).find((m) => m.event === 'build') ?? null, { timeout: 15000, interval: 50 });
    await tb.log(`${round}: box ${gone ? 'gone' : 'still there'}; build ${b ? `${b.verdict}: ${b.detail}` : 'no verdict within 15 s'}; modal dialogs ${await page('modalDialogs.length')}; pushes ${JSON.stringify(pushes(s))} at ${ms()}`);
  }
  // A box, whenever one comes: Cancel the first time, Try Again with a path that works the next
  let boxes = 0;
  const retry = `${outDir}\\retry.twinproj`;
  async function answerBox(round, s) {
    boxes++;
    if (boxes === 1) await tb.log(`${round}: Cancel pressed: ${await page('window.__sf.press("Cancel")')}`);
    else await tb.log(`${round}: Try Again pressed with ${retry}: ${await page(`window.__sf.press("Try Again", ${JSON.stringify(retry)})`)}`);
    await after(round, s);
  }
  const fileLen = (f, timeout) => tb.poll(() => tb.readFile(`${tb.out}/${f}`).then((x) => x.length, () => null), { timeout, interval: 100 });
  // a root request: its answer, or a box, within `timeout`
  async function rootAsk(what, js, timeout = 5000) {
    const s = tb.seq();
    const got = await page(`new Promise((done) => {
      const end = setTimeout(() => done({ timeout: true }), ${timeout});
      const poll = setInterval(() => { if (window.__sf.box()) { clearInterval(poll); clearTimeout(end); done({ box: window.__sf.box() }); } }, 100);
      const ans = (code, payload) => { clearInterval(poll); clearTimeout(end); const b = new Uint8Array(payload ?? new ArrayBuffer(0));
        done({ code, bytes: b.length, text: new TextDecoder().decode(b.slice(0, 200)) }); };
      ${js}
    })`);
    await tb.log(`${what}: ${JSON.stringify(got)}; pushes ${JSON.stringify(pushes(s))} at ${ms()}`);
    if (got.box) await answerBox(what, s);
    return got;
  }
  let r = await build('build');
  if (r.got?.box) await answerBox('build', r.since);
  // F5: the run's end, or a box
  since = tb.seq();
  await page('executeIdeCommand("tbDebug_StartOrContinue")');
  const f5 = await tb.poll(async () => {
    const box = await page('window.__sf.box()');
    if (box) return { box };
    return tb.events(since).some((m) => m.event === 'ev' && /debugger event stopped_execution/.test(text(m))) ? { stopped: true } : null;
  }, { timeout: 30000, interval: 50 });
  await tb.log(`F5: ${JSON.stringify(f5)}; pushes ${JSON.stringify(pushes(since))} at ${ms()}`);
  if (f5?.box) await answerBox('F5', since);
  await rootAsk('10 WaitForSaveProjectCompletion (after a failed save)', 'root.webSocket.request0(RequestWaitForSaveProjectCompletion, ans)');
  // 19 with no failure pending, as the box sends it
  await rootAsk('19 SaveFailedResponse (1, "") unprompted', 'root.webSocket.request1a(RequestSaveFailedResponse, 1, "", ans)');
  const unprompted = `${outDir}\\unprompted.twinproj`;
  await rootAsk(`19 SaveFailedResponse (2, ${unprompted}) unprompted`, `root.webSocket.request1a(RequestSaveFailedResponse, 2, ${JSON.stringify(unprompted)}, ans)`);
  await tb.log(`file unprompted.twinproj: ${(await fileLen('unprompted.twinproj', 5000)) ?? 'missing after 5 s'}`);
  if (boxes > 1) await tb.log(`file retry.twinproj: ${(await fileLen('retry.twinproj', 10000)) ?? 'missing after 10 s'}; page path ${JSON.stringify(await page('projectFilePath'))}`);
  await tb.log(`boxes: ${boxes}`);
  await flush();
} else if (scenario === 'lang' || scenario === 'debugmode') {
  // 37 LiveUpdateLanguage and 25 SetDebugMode (protocol work). The page sends 37 from buildLanguageData, after a
  // language is picked (getLanguages()'s action: the option, saveIDEOptions, changedIdeOptions); 25 right after
  // Initialize, only when debugMode is set, which nothing sets. After each, a round of edit-burst.js (a line typed and
  // deleted): the problems the page holds, and the lines and pushes since the request.
  await ready();
  const pushes = (since) => tb.events(since).filter((m) => m.event === 'ev' && /root push /.test(text(m))).map((m) => text(m).slice(0, 200));
  // the diagnostics' and the thread list's text are read from the --wire capture (probe/decode-app.mjs)
  async function round(what, since) {
    // edit-burst.js returns after its last edit, the deletion; the round after it is the one wanted (the burst scenario)
    await page(await tb.readFile(W + '/edit-burst.js'));
    const after = tb.seq();
    const s = await tb.poll(() => tb.events(after).find((m) => m.event === 'settled') ?? null, { timeout: 30000, interval: 50 });
    const evs = tb.events(since);
    await tb.log(`${what}: round ${s ? `settled, ${s.problems} problem(s) in ${s.files} file(s)` : 'none settled in 30 s'}; pushes ${JSON.stringify(pushes(since))}; console ${JSON.stringify(evs.filter((m) => m.event === 'console').map((m) => text(m).slice(0, 160)).slice(0, 20))}; events ${evs.length} at ${ms()}`);
  }
  const ask = async (what, js) => {
    const since = tb.seq();
    const r = await page(`new Promise((done) => {
      const end = setTimeout(() => done({ timeout: true }), 15000);
      const ans = (code, payload) => { clearTimeout(end); const b = new Uint8Array(payload ?? new ArrayBuffer(0));
        done({ code, bytes: b.length, text: new TextDecoder().decode(b.slice(0, 200)) }); };
      ${js}
    })`);
    await tb.log(`${what}: ${JSON.stringify(r)} at ${ms()}`);
    return since;
  };
  await round('before', tb.seq());
  if (scenario === 'lang') {
    await tb.log(`languages: ${JSON.stringify(await page('getLanguages().map((l) => l.name)'))}; option ${JSON.stringify(await page('liveIDEOptions["language"] ?? null'))}`);
    // the page's own path: the menu action, whose 37 the page answers itself; the answer is caught by wrapping request1
    const pick = async (code) => {
      const since = tb.seq();
      const r = await page(`new Promise((done) => {
        const ws = root.webSocket; const orig = ws.request1; const end = setTimeout(() => { ws.request1 = orig; done({ timeout: true, sent: !!window.__l37 }); }, 15000);
        window.__l37 = null;
        ws.request1 = function (op, data, cb) {
          if (op !== RequestLiveUpdateLanguage) return orig.apply(this, arguments);
          ws.request1 = orig;
          window.__l37 = { bytes: new TextEncoder().encode(data).length, menu: JSON.parse(data).MenuCaptionFile };
          return orig.call(this, op, data, (code, payload) => { clearTimeout(end); done({ code, bytes: payload ? payload.byteLength : 0, sent: window.__l37 }); if (cb) cb(code, payload); });
        };
        const l = getLanguages().find((x) => customLanguages.find((c) => c.friendlyName === x.name)?.name.toLowerCase() === ${JSON.stringify(code)});
        if (!l) { ws.request1 = orig; clearTimeout(end); done({ noLanguage: true }); return; }
        l.action();
      })`);
      await tb.log(`37 via the ${code} menu action: ${JSON.stringify(r)}; File menu now ${JSON.stringify(await page('rootMenuFile.innerText'))} at ${ms()}`);
      return since;
    };
    await round('after de-de', await pick('de-de'));
    await round('after en-gb', await pick('en-gb'));
  } else {
    await round('after 25 (1)', await ask('25 SetDebugMode (1)', 'root.webSocket.request1a(RequestSetDebugMode, 1, "", ans)'));
    await round('after 25 (0)', await ask('25 SetDebugMode (0)', 'root.webSocket.request1a(RequestSetDebugMode, 0, "", ans)'));
  }
  await flush();
} else if (scenario === 'shell') {
  // 17 Shell and 18 ShellMuted (protocol work). The page sends them only through root.Shell(command, muted): 18 for
  // Open Project Folder and Open Build Folder, 17 for a link, after asking the host to let the compiler take the
  // foreground. Each command writes a file under --out: the file with its text is the proof that the process ran.
  // Each is sent raw with a callback that records any answer, and once through root.Shell itself; then 32
  // AddinsStateList, which always answers: whether the request had answered by then is logged. The running-process
  // pushes (249, 248) that came for each are logged too.
  await ready();
  const outDir = tb.out.replace(/\//g, '\\');
  await page(`(() => {
    window.__sh = { answers: {} };
    const t0 = performance.now();
    window.__sh.at = () => Math.round(performance.now() - t0);
    window.__sh.rec = (key) => (code, payload) => { const b = new Uint8Array(payload ?? new ArrayBuffer(0));
      window.__sh.answers[key] = { code, bytes: b.length, text: new TextDecoder().decode(b.slice(0, 200)), hex: [...b.slice(0, 16)].map((x) => x.toString(16).padStart(2, "0")).join(" "), at: window.__sh.at() }; };
  })()`);
  const cmdFor = (tag) => `cmd.exe /c (echo proto${tag}& cd& echo %TEMP%)> "${outDir}\\shell${tag}.txt"`;
  const written = (tag) => tb.readFile(`${tb.out}/shell${tag}.txt`).then((s) => (s.trim() ? s : null), () => null);
  async function shell(key, tag, js) {
    const since = tb.seq();
    await page(js);
    await tb.log(`${key}: sent at ${ms()}`);
    const got = tag ? await tb.poll(() => written(tag), { timeout: 15000, interval: 100 }) : null;
    if (tag) await tb.log(`${key}: ${got ? `shell${tag}.txt ${JSON.stringify(got.trim().split(/\r?\n/))}` : `no shell${tag}.txt within 15 s`} at ${ms()}`);
    await page(`new Promise((done) => root.webSocket.request0(RequestAddinsStateList, (c) => { window.__sh.answers[${JSON.stringify(`${key} then 32`)}] = { code: c, at: window.__sh.at() }; done(); }))`);
    const pushes = tb.events(since).filter((m) => m.event === 'ev' && /root push Process/.test(text(m))).map(text);
    await tb.log(`${key}: ${JSON.stringify(await page(`({ answer: window.__sh.answers[${JSON.stringify(key)}] ?? null, then32: window.__sh.answers[${JSON.stringify(`${key} then 32`)}] })`))}; process pushes ${JSON.stringify(pushes)} at ${ms()}`);
  }
  await shell('18 ShellMuted (raw)', '18', `root.webSocket.request1(RequestShellMuted, ${JSON.stringify(cmdFor('18'))}, window.__sh.rec("18 ShellMuted (raw)"))`);
  await shell('17 Shell (raw)', '17', `root.webSocket.request1(RequestShell, ${JSON.stringify(cmdFor('17'))}, window.__sh.rec("17 Shell (raw)"))`);
  await shell('18 through root.Shell(c, true)', '18p', `root.Shell(${JSON.stringify(cmdFor('18p'))}, true)`);
  await shell('17 through root.Shell(c, false)', '17p', `root.Shell(${JSON.stringify(cmdFor('17p'))}, false)`);
  await shell('17 Shell (no such program)', null, `root.webSocket.request1(RequestShell, "proto-no-such-program-17.exe", window.__sh.rec("17 Shell (no such program)"))`);
  await shell('18 ShellMuted (no such program)', null, `root.webSocket.request1(RequestShellMuted, "proto-no-such-program-18.exe", window.__sh.rec("18 ShellMuted (no such program)"))`);
  await flush();
  await tb.log(`answers at the end: ${JSON.stringify(await page('window.__sh.answers'))}`);
  await pageConsole();
} else if (scenario === 'shellone') {
  // Which of 17 and 18 report their process (push 249/248, the console's [SHELL] lines): each request alone, then a
  // fence, 42 CreateProcessAndWait of "cmd /c exit 7", which reports itself ("exited with code 7"). The root channel
  // is in order, so what the request caused before the fence's own lines is the request's. Wait: the request's file
  // (where it writes one), then the fence's answer and its console line. The sequence runs forwards, then reversed.
  await ready();
  const outDir = tb.out.replace(/\//g, '\\');
  const lines = () => page(`${CONSOLE}.lines`);
  const cmdFor = (tag) => `cmd.exe /c (echo proto${tag})> "${outDir}\\one${tag}.txt"`;
  const written = (tag) => tb.readFile(`${tb.out}/one${tag}.txt`).then((s) => (s.trim() ? s : null), () => null);
  const steps = [
    ['18 raw', '18', (c) => `root.webSocket.request1(RequestShellMuted, ${JSON.stringify(c)}, () => { window.__one = "answered"; })`],
    ['17 raw', '17', (c) => `root.webSocket.request1(RequestShell, ${JSON.stringify(c)}, () => { window.__one = "answered"; })`],
    ['18 root.Shell', '18p', (c) => `root.Shell(${JSON.stringify(c)}, true)`],
    ['17 root.Shell', '17p', (c) => `root.Shell(${JSON.stringify(c)}, false)`],
    ['17 no such program', null, () => 'root.webSocket.request1(RequestShell, "proto-no-such-17.exe", () => { window.__one = "answered"; })'],
    ['18 no such program', null, () => 'root.webSocket.request1(RequestShellMuted, "proto-no-such-18.exe", () => { window.__one = "answered"; })'],
  ];
  let n = 0;
  for (const [pass, list] of [['forwards', steps], ['reversed', [...steps].reverse()]]) {
    for (const [key, tag0, js] of list) {
      const tag = tag0 && `${tag0}-${++n}`;
      const before = (await lines()).length;
      const since = tb.seq();
      await page(`window.__one = null; ${js(tag ? cmdFor(tag) : '')}`);
      const file = tag ? await tb.poll(() => written(tag), { timeout: 15000, interval: 100 }) : null;
      const fence = await page(`new Promise((done) => { const end = setTimeout(() => done("no answer in 15 s"), 15000);
        root.webSocket.request1(RequestCreateProcessAndWait, "cmd.exe /c exit 7", (c) => { clearTimeout(end); done(c); }); })`);
      const fenced = await tb.poll(async () => { const l = (await lines()).slice(before); return l.some((x) => /exited with code 7/.test(x)) ? l : null; }, { timeout: 15000, interval: 100 });
      const evs = tb.events(since).filter((m) => m.event === 'ev' && /root push Process/.test(text(m))).map(text);
      await tb.log(`${pass} ${key}: file ${tag ? (file ? 'written' : 'NOT written in 15 s') : '-'}; answer ${JSON.stringify(await page('window.__one'))}; fence ${JSON.stringify(fence)}; console ${JSON.stringify(fenced ?? 'no fence line in 15 s')}; pushes ${JSON.stringify(evs)} at ${ms()}`);
    }
  }
  await flush();
} else if (scenario === 'p249') {
  // Push 249 ProcessStarted's second i32 (protocol work): procs32 read 24 there for "ping.exe -n 31 127.0.0.1" (its
  // length), shellone32 read 0 in every 249, its fences' "cmd.exe /c exit 7" among them. Both kinds of 42
  // CreateProcessAndWait in one run, one at a time, each waited for until 42 answers: a ping that ends by itself, the
  // fence's cmd, procs's own ping (ended with 12 TerminateProcess once its row is there), the cmd again, then a cmd
  // that lives 2 s and a ping that exits at once. The
  // Process pushes that came for each are logged, with the page's row for it; the frames are in the --wire capture.
  await ready();
  await page(`(() => {
    window.__p = {};
    window.__p.rows = () => [...runningProcessesContainer.childNodes].map((e) => ({ pid: e.processId, text: e.textContent }));
  })()`);
  const steps = [
    ['ping -n 3', 'ping.exe -n 3 127.0.0.1', false],
    ['cmd exit 7', 'cmd.exe /c exit 7', false],
    ['ping -n 31, ended by 12', 'ping.exe -n 31 127.0.0.1', true],
    ['cmd exit 7 again', 'cmd.exe /c exit 7', false],
    // the first run gave the pings their length and name and each cmd 0, its 248 within 1 ms: the child's life or cmd?
    ['cmd that runs 2 s', 'cmd.exe /c ping.exe -n 3 127.0.0.1', false],
    ['ping that exits at once', 'ping.exe /?', false],
  ];
  for (const [key, cmd, end] of steps) {
    const since = tb.seq();
    await page(`(() => { window.__p.ans = null; window.__p.row = null;
      root.webSocket.request1(RequestCreateProcessAndWait, ${JSON.stringify(cmd)}, (c, p) => {
        window.__p.ans = { code: c, text: new TextDecoder().decode(new Uint8Array(p ?? new ArrayBuffer(0)).slice(0, 120)) }; }); })()`);
    // the child's row, while it runs (a cmd may end before the page has drawn it: then none)
    const row = await tb.poll(async () => { const r = await page('window.__p.ans ? "ended" : (window.__p.rows()[0] ?? null)'); return r; }, { timeout: 15000, interval: 20 });
    if (end) {
      if (!row || row === 'ended') throw new Error(`p249: no row for ${key} within 15 s`);
      const r12 = await page(`new Promise((done) => root.webSocket.request1(RequestTerminateProcess, intToUint8Array(${row.pid}), (c, p) => done({ code: c, bytes: (p ?? new ArrayBuffer(0)).byteLength })))`);
      await tb.log(`${key}: 12 for ${row.pid} answered ${JSON.stringify(r12)} at ${ms()}`);
    }
    const ans = await tb.poll(() => page('window.__p.ans'), { timeout: 15000, interval: 50 });
    if (!ans) throw new Error(`p249: 42 of ${key} did not answer within 15 s`);
    // its push 248, which removes the row (it may come after 42's answer)
    const gone = await tb.poll(() => tb.events(since).some((m) => m.event === 'ev' && /root push ProcessEnded/.test(text(m))) || null, { timeout: 15000, interval: 50 });
    const pushes = tb.events(since).filter((m) => m.event === 'ev' && /root push Process/.test(text(m))).map(text);
    await tb.log(`${key}: ${JSON.stringify(cmd)} (${cmd.length} bytes) row ${JSON.stringify(row)}; 42 ${JSON.stringify(ans)}; ${gone ? '' : 'no 248 in 15 s; '}pushes ${JSON.stringify(pushes)} at ${ms()}`);
  }
  await flush();
} else if (scenario === 'llvmstop') {
  // 44 TerminateLlvmCacheServer (protocol work). The page sends it before a compiler restart: Restart and Flush LLVM
  // Cache, Restart with Alt held, and an options change that asks for it. wv-job.mjs's --cache-lease holds a lease on
  // the install's cache server for the whole run (its holder stays registered, so the server cannot end by itself) and
  // writes <out>/cache-server: {serverPid, started}. 44 is sent with the server running; then the server's process is
  // looked for with 42 CreateProcessAndWait of tasklist until it is gone (a wall limit of 30 s catches a server 44 did
  // not end); then 44 again, with no server of ours. After each, 32, and the compiler's state.
  const current = await ready();
  const lease = JSON.parse(await tb.readFile(`${tb.out}/cache-server`));
  await tb.log(`lease: ${JSON.stringify(lease)}`);
  const tasklist = (filter) => page(`new Promise((done) => root.webSocket.request1(RequestCreateProcessAndWait, ${JSON.stringify(`tasklist /FI "${filter}" /NH`)}, (c, p) => done(new TextDecoder().decode(new Uint8Array(p ?? new ArrayBuffer(0))).trim())))`);
  const alive = async () => /twinBASIC_win64\.exe/i.test(await tasklist(`PID eq ${lease.serverPid}`));
  await tb.log(`server ${lease.serverPid} before 44: ${(await alive()) ? 'running' : 'not running'}; twinBASIC_win64.exe: ${JSON.stringify(await tasklist('IMAGENAME eq twinBASIC_win64.exe'))}`);
  async function send44(key) {
    const r = await page(`new Promise((done) => {
      const end = setTimeout(() => done({ timeout: true }), 15000);
      root.webSocket.request0(RequestTerminateLlvmCacheServer, (code, payload) => { clearTimeout(end); const b = new Uint8Array(payload ?? new ArrayBuffer(0));
        done({ code, bytes: b.length, hex: [...b.slice(0, 16)].map((x) => x.toString(16).padStart(2, "0")).join(" ") }); });
    })`);
    await tb.log(`${key}: ${JSON.stringify(r)} at ${ms()}`);
    const c32 = await page('new Promise((done) => { const end = setTimeout(() => done("no answer in 15 s"), 15000); root.webSocket.request0(RequestAddinsStateList, (c) => { clearTimeout(end); done(c); }); })');
    await tb.log(`${key}: then 32 answered ${JSON.stringify(c32)} at ${ms()}`);
  }
  await send44('44 TerminateLlvmCacheServer (server running)');
  const gone = await tb.poll(async () => ((await alive()) ? null : true), { timeout: 30000, interval: 200 });
  await tb.log(`server ${lease.serverPid}: ${gone ? 'gone' : 'still running 30 s after 44'} at ${ms()}`);
  await tb.log(`twinBASIC_win64.exe now: ${JSON.stringify(await tasklist('IMAGENAME eq twinBASIC_win64.exe'))}`);
  await send44('44 TerminateLlvmCacheServer (again)');
  const ended = tb.events().find((m) => m.event === 'compilerEnded' && m.pid === current.pid);
  await tb.log(`the compiler ${current.pid}: ${ended ? `ended ${JSON.stringify(ended)}` : 'still running'}`);
  if (!ended) await flush();
  await pageConsole();
} else if (/^raw\d+$/.test(scenario)) {
  // An opcode with no call site in main.js (9, 10, 16, 21), sent bare on the page's root socket: the answer, or what
  // becomes of the compiler and its connection.
  const current = await ready();
  const op = Number(scenario.slice(3));
  const r = await page(`new Promise((done) => {
    const ws = root.webSocket.socket ?? root.webSocket.ws;
    const end = setTimeout(() => done({ timeout: true, readyState: ws?.readyState }), 10000);
    if (ws) ws.addEventListener("close", (e) => { clearTimeout(end); done({ closed: true, code: e.code }); });
    root.webSocket.request0(${op}, (code, payload) => { clearTimeout(end); done({ code, bytes: payload ? payload.byteLength : 0, hex: [...new Uint8Array(payload ?? new ArrayBuffer(0)).slice(0, 16)].map((x) => x.toString(16).padStart(2, "0")).join(" ") }); });
  })`);
  await tb.log(`op ${op}: ${JSON.stringify(r)} at ${ms()}`);
  // the compiler the page was using, not the first one (which every session ends for its LAA answer)
  const ended = await tb.poll(() => tb.events().find((m) => m.event === 'compilerEnded' && m.pid === current.pid) ?? null, { timeout: r.closed ? 5000 : 100, interval: 50 });
  await tb.log(`compiler ${current.pid} ended: ${ended ? JSON.stringify(ended) : 'no'}`);
  const next = tb.events().find((m) => m.event === 'compiler' && m.pid !== current.pid && tb.events().indexOf(m) > tb.events().indexOf(current));
  await tb.log(`a next compiler: ${next ? next.pid : 'none'}`);
  if (!ended) await flush();
} else if (scenario === 'binary') {
  // Whether the compiler takes a binary frame on its JSON channels: the page always sends text. A request sent as the
  // UTF-8 bytes of its JSON, on the page's own sockets, with an id no request of the page's uses.
  await ready();
  const r = await page(`new Promise((done) => {
    const out = {};
    const end = setTimeout(() => done(out), 10000);
    const watch = (name, ws, match) => ws.addEventListener("message", (m) => {
      const b = new Uint8Array(m.data);
      const objs = [];
      if (b.length > 4 && new DataView(m.data).getInt32(0, true) === -1381654) {
        for (let o = 4; o < b.length;) { const n = new DataView(m.data).getInt32(o, true); objs.push(JSON.parse(new TextDecoder().decode(b.slice(o + 4, o + 4 + n)))); o += 4 + n; }
      } else { try { objs.push(JSON.parse(new TextDecoder().decode(b))); } catch {} }
      for (const o of objs) if (match(o)) { out[name] = o; if (out.debugger && out.language) { clearTimeout(end); done(out); } }
    });
    const dbg = debugSocket.webSocket.socket, lsp = lspSocket.webSocket.socket;
    watch("debugger", dbg, (o) => o.request_seq === 900001);
    watch("language", lsp, (o) => String(o.id) === "900001");
    dbg.send(new TextEncoder().encode(JSON.stringify({ seq: 900001, type: "request", command: "threads", arguments: {} })));
    lsp.send(new TextEncoder().encode(JSON.stringify({ id: 900001, method: "custom/setObjectListFilter", params: { expandedNodes: fs.objectList.expandedNodes } })));
  })`);
  await tb.log(`binary: ${JSON.stringify(r).slice(0, 600)} at ${ms()}`);
  await flush();
} else if (scenario === 'livebackup') {
  // The liveBackup port the root Initialize reply names, which the page never connects to: a connection with the
  // compiler's key, and what it is told.
  await ready();
  const r = await page(`new Promise((done) => {
    const log = [];
    const url = "ws://localhost:" + root.liveBackupPort + "/" + compilerPassKey + "/liveBackup";
    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    const t0 = performance.now();
    const at = () => Math.round(performance.now() - t0) + " ms ";
    const end = setTimeout(() => { log.push(at() + "end readyState " + ws.readyState); try { ws.close(); } catch {} done(log); }, 12000);
    // nothing sent for 3 s (does it speak first?), then a text frame alone, then after 3 s a binary one alone
    ws.onopen = () => {
      log.push(at() + "open");
      setTimeout(() => { log.push(at() + "send text x"); ws.send("x"); }, 3000);
      setTimeout(() => { log.push(at() + "send binary 00x5"); ws.send(new Uint8Array([0, 0, 0, 0, 0])); }, 6000);
    };
    ws.onmessage = (m) => log.push(at() + "message " + (typeof m.data === "string" ? "text " + m.data.slice(0, 200) : "binary " + m.data.byteLength + "B " + [...new Uint8Array(m.data).slice(0, 32)].map((x) => x.toString(16).padStart(2, "0")).join(" ")));
    ws.onerror = () => log.push("error");
    ws.onclose = (e) => { log.push("close " + e.code + " " + e.reason); clearTimeout(end); done(log); };
  })`);
  await tb.log(`liveBackup: ${JSON.stringify(r)} at ${ms()}`);
  await flush();
} else if (scenario === 'lbproto') {
  // The liveBackup channel's framing (protocol work): is it the root and fs channels' own, u8 op, i32 id, body, answered
  // i32 id, i32 code, payload? Each probe is followed by a fence, op 0 with an id of its own, whose answer (the project)
  // ends the probe: what came before it is the probe's. A probe that closes the socket is logged and the next opens a new one.
  await ready();
  await page(`(() => {
    const L = window.__lb = { got: [], ws: null, closed: null };
    L.open = () => new Promise((done, fail) => {
      const ws = L.ws = new WebSocket("ws://localhost:" + root.liveBackupPort + "/" + compilerPassKey + "/liveBackup");
      ws.binaryType = "arraybuffer"; L.closed = null;
      ws.onopen = () => done(true); ws.onerror = () => fail(new Error("liveBackup: no connection"));
      ws.onclose = (e) => { L.closed = e.code; };
      ws.onmessage = (m) => L.got.push(typeof m.data === "string" ? { text: m.data } : new Uint8Array(m.data));
    });
    L.req = (op, id, body = []) => { const b = new Uint8Array(5 + body.length); b[0] = op; new DataView(b.buffer).setInt32(1, id, true); b.set(body, 5); return b; };
    L.show = (f) => { if (f.text !== undefined) return "text " + f.text.slice(0, 80);
      const v = new DataView(f.buffer); let h = 0; for (const x of f) h = (h * 31 + x) >>> 0;
      return { bytes: f.length, id: f.length >= 4 ? v.getInt32(0, true) : null, code: f.length >= 8 ? v.getInt32(4, true) : null, head: [...f.slice(8, 24)].map((x) => x.toString(16).padStart(2, "0")).join(" "), hash: h }; };
    L.fence = 0x70000000;
    L.probe = async (data) => {
      if (!L.ws || L.ws.readyState !== 1) await L.open();
      const from = L.got.length; const id = ++L.fence;
      L.ws.send(data); L.ws.send(L.req(0, id));
      const isFence = (f) => f.length >= 4 && new DataView(f.buffer).getInt32(0, true) === id;
      for (let i = 0; i < 150; i++) {
        if (L.got.slice(from).some(isFence) || L.closed !== null) break;
        await new Promise((r) => setTimeout(r, 10));
      }
      const got = L.got.slice(from);
      return { answers: got.filter((f) => !isFence(f)).map(L.show), fence: got.filter(isFence).map(L.show), closed: L.closed };
    };
  })()`);
  const probe = async (what, js) => {
    const r = await page(`window.__lb.probe(${js})`);
    await tb.log(`lb ${what}: ${JSON.stringify(r)} at ${ms()}`);
    return r;
  };
  const R = 'window.__lb.req';
  await probe('op 0 id 0x11223344', `${R}(0, 0x11223344)`);
  await probe('op 0 id -2', `${R}(0, -2)`);
  await probe('op 0 id 5 + i32 0', `${R}(0, 5, [0, 0, 0, 0])`);
  await probe('op 0 id 6 + i32 1', `${R}(0, 6, [1, 0, 0, 0])`);
  await probe('op 0 id 7 + 12 x ff', `${R}(0, 7, Array(12).fill(255))`);
  for (const op of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 16, 32, 64, 120, 128, 255]) await probe(`op ${op} id ${1000 + op}`, `${R}(${op}, ${1000 + op})`);
  // the project after an edit in the page's memory: is the answer the live project, or the one loaded?
  const mem = (what) => page(`new Promise((done) => { const end = setTimeout(() => done("no answer in 15 s"), 15000);
    root.webSocket.request0(RequestInMemoryFileSystemBase64, (c, p) => { clearTimeout(end); const b = new Uint8Array(p ?? new ArrayBuffer(0));
      let h = 0, n = 0, head = ""; try { const s = atob(new TextDecoder().decode(b)); n = s.length; for (let i = 0; i < n; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; head = [...s.slice(0, 16)].map((x) => x.charCodeAt(0).toString(16).padStart(2, "0")).join(" "); } catch (e) { head = String(e); }
      done({ code: c, bytes: b.length, decoded: n, hash: h, head }); }); })`).then((r) => tb.log(`root 41 ${what}: ${JSON.stringify(r)} at ${ms()}`));
  await mem('before the edit');
  const before = tb.seq();
  await page(await tb.readFile(W + '/edit-round.js'));
  await until('the edit round settled', (m) => m.event === 'settled', before);
  await mem('after the edit');
  await probe('op 0 id 8 after an edit', `${R}(0, 8)`);
  // frames shorter than a header, last: they are the ones that may upset the reader
  for (const n of [4, 3, 1]) await probe(`${n} bytes of 01`, `new Uint8Array(${n}).fill(1)`);
  await probe('text "x"', '"x"');
  await flush();
} else if (scenario === 'exportv') {
  // 14 ExportProject's i (protocol work): the page sends project.exportVerbose there (exportProjectTo), not
  // exportPathIsV2. Each export goes to a folder of its own, with the path's end as the page writes it
  // ("<folder>\<name>\") and without; a fence (42 of "cmd /c exit 7") follows the Settings file or the 8 s limit. Logged: the
  // answer, the root pushes and console lines until then, and when the file came.
  await ready();
  const outDir = tb.out.replace(/\//g, '\\');
  const name = await page('g_CurrentProjectName');
  const lines = () => page(`${CONSOLE}.lines`);
  const steps = [['verbose, as the page', 1, 'a1', true], ['plain, as the page', 0, 'a0', true], ['verbose, no end', 1, 'b1', false], ['plain, no end', 0, 'b0', false], ['verbose again, as the page', 1, 'c1', true]];
  for (const [what, i, dir, end] of steps) {
    const since = tb.seq();
    const had = (await lines()).length;
    const t = Date.now();
    const target = end ? `${outDir}\\${dir}\\${name}\\` : `${outDir}\\${dir}`;
    const ans = await page(`new Promise((done) => { const end = setTimeout(() => done("no answer in 15 s"), 15000);
      root.webSocket.request1a(RequestExportProject, ${i}, ${JSON.stringify(target)}, (c, p) => { clearTimeout(end); done({ code: c, bytes: p ? p.byteLength : 0 }); }); })`);
    const places = [`${dir}/${name}/Settings`, `${dir}/Settings`, `${dir}/${name}/${name}/Settings`];
    const at = await tb.poll(async () => {
      for (const p of places) if (await tb.readFile(`${tb.out}/${p}`).then(() => true, () => false)) return p;
      return null;
    }, { timeout: 8000, interval: 100 });
    const took = Date.now() - t;
    const fence = await page(`new Promise((done) => { const end = setTimeout(() => done("no answer in 15 s"), 15000);
      root.webSocket.request1(RequestCreateProcessAndWait, "cmd.exe /c exit 7", (c) => { clearTimeout(end); done(c); }); })`);
    await flush();
    const pushes = tb.events(since).filter((m) => m.event === 'ev' && /root push /.test(text(m)) && !/push Process/.test(text(m))).map(text);
    await tb.log(`export ${what} (i=${i}): ${JSON.stringify(ans)}; Settings ${at ? `at ${at}, ${took} ms` : 'not there in 8 s'}; fence ${JSON.stringify(fence)}; pushes ${JSON.stringify(pushes)}; console ${JSON.stringify((await lines()).slice(had))}; progress box ${JSON.stringify(await page('[...document.querySelectorAll(".modalDialogContainer")].map((m) => m.innerText.slice(0, 200))'))}`);
  }
  // two at once, verbose then plain, as the root scenario sent them on 2026-12-12, when only the plain one was seen to write
  const had = (await lines()).length;
  const ans = await page(`Promise.all([[1, "d1"], [0, "d0"]].map(([i, d]) => new Promise((done) => root.webSocket.request1a(RequestExportProject, i, ${JSON.stringify(outDir + '\\')} + d, (c) => done(c)))))`);
  const has = (d) => tb.readFile(`${tb.out}/${d}/Settings`).then(() => true, () => false);
  await tb.poll(async () => ((await has('d1')) && (await has('d0')) ? true : null), { timeout: 8000, interval: 100 });
  await flush();
  await tb.log(`export two at once: ${JSON.stringify(ans)}; d1 ${await has('d1')}, d0 ${await has('d0')}; console ${JSON.stringify((await lines()).slice(had).filter((l) => !/DONE:/.test(l)))}`);
} else if (scenario === 'silent') {
  // The root requests that go unanswered (protocol work), beside opcodes no page has a name for: each sent with a
  // callback, then 32, which always answers; every answer that has come is logged once more at the end, after a
  // second fence, since 11's answer comes after the 32 behind it. A close of the socket ends the run.
  const current = await ready();
  await page(`(() => { window.__s = {}; window.__sc = null; const ws = root.webSocket.socket ?? root.webSocket.ws; ws?.addEventListener("close", (e) => { window.__sc = e.code; }); })()`);
  const fence = () => page(`new Promise((done) => { const end = setTimeout(() => done("no answer in 10 s"), 10000); root.webSocket.request0(RequestAddinsStateList, (c) => { clearTimeout(end); done(c); }); })`);
  const cb = (k) => `(c, p) => { window.__s[${JSON.stringify(k)}] = { code: c, bytes: p ? p.byteLength : 0 }; }`;
  const steps = [
    ['34 "light"', (k) => `root.webSocket.request1(34, "light", ${cb(k)})`],
    ['34 "dark"', (k) => `root.webSocket.request1(34, "dark", ${cb(k)})`],
    ['25 (0, "")', (k) => `root.webSocket.request1a(25, 0, "", ${cb(k)})`],
    ['20', (k) => `root.webSocket.request0(20, ${cb(k)})`],
    ['19 (1, "")', (k) => `root.webSocket.request1a(19, 1, "", ${cb(k)})`],
    ['26 (0, "123456")', (k) => `root.webSocket.request1a(26, 0, "123456", ${cb(k)})`],
    ['29 (0, "123456")', (k) => `root.webSocket.request1a(29, 0, "123456", ${cb(k)})`],
    ['21', (k) => `root.webSocket.request0(21, ${cb(k)})`],
    ...[47, 48, 60, 100, 127, 200].map((op) => [`${op} (no name)`, (k) => `root.webSocket.request0(${op}, ${cb(k)})`]),
  ];
  for (const [k, js] of steps) {
    await page(js(k));
    const f = await fence();
    await tb.log(`silent ${k}: ${JSON.stringify(await page(`window.__s[${JSON.stringify(k)}] ?? null`))}; 32 behind it ${JSON.stringify(f)}; socket closed ${JSON.stringify(await page('window.__sc'))} at ${ms()}`);
    if (f !== 0) break;
  }
  await fence();
  await tb.log(`silent, every answer in the end: ${JSON.stringify(await page('window.__s'))}`);
  await tb.log(`the compiler ${current.pid}: ${tb.events().some((m) => m.event === 'compilerEnded' && m.pid === current.pid) ? 'ended' : 'still running'}`);
  await flush();
} else if (scenario === 'ippb' || scenario === 'desclose') {
  // The designer channel (protocol work). ippb, on projects/form-ocx: an ActiveX control added (-4) from each of the
  // toolbox's entries; the properties its snapshot marks with __ippbDispId_ are the ones the page gives a drop-down
  // list, and -6 is asked for each. desclose, on the form project: -6, then -7 as the page sends it when the tab
  // closes, then -6 and -2 for the same designer: what still answers after the close, and whether -7 is answered.
  await ready();
  await page(await pageScript('open-file.js', /__FILE__/g, 'ChildBlue.tbform').then((js) => js.replace(/await sleep\(3000\);/, '')));
  if (!(await tb.poll(() => page(`(() => { const g = getCurrentFormEditorGlobals(); return !!g && g.isInFullFormMode && !g.outstandingSerializationRequests && !g.pendingChangesCount; })()`), { timeout: 30000, interval: 50 }))) throw new Error(`${scenario}: the form was not drawn within 30 s`);
  await page(`(() => {
    const g = getCurrentFormEditorGlobals();
    const D = window.__d = { g, ws: g.exampleSocket, id: g.uniqueFormDesignerId, got: [], n: 9000, sent: [] };
    D.ws.addEventListener("message", (m) => { if (m.data instanceof ArrayBuffer) { const v = new DataView(m.data); D.got.push({ lead: v.getInt32(0, true), json: new TextDecoder().decode(new Uint8Array(m.data, 4)) }); } });
    D.send = (op, body) => D.ws.send(D.id + "/-1/" + op + "/FORMJSON/0/" + body, g);
    D.wait = async (from, pred, limit) => { for (let i = 0; i < limit / 20; i++) { const f = D.got.slice(from).find(pred); if (f) return f; await new Promise((r) => setTimeout(r, 20)); } return null; };
    D.list = async (controls, propertyName, dispID, limit = 8000) => { const requestID = ++D.n; const from = D.got.length;
      D.send(-6, JSON.stringify({ requestID, controls, propertyName, dispID }));
      const f = await D.wait(from, (f) => f.lead === -3 && JSON.parse(f.json).requestID === requestID, limit); return f ? JSON.parse(f.json).results : "no answer in " + limit + " ms"; };
  })()`);
  if (scenario === 'ippb') {
    const tools = await page(`[...document.querySelectorAll(".toolboxItemOuter")].filter((t) => t.clsid && t.controlTypePackage).filter((t) => t.toolInfo?.isActiveXIcon || !/^(VB|WinNativeCommonCtls)$/.test(t.controlTypePackage)).map((t) => ({ clsid: t.clsid, type: t.controlType, pkg: t.controlTypePackage }))`);
    // the project's own control last: it has the list
    const seen = [...new Map(tools.map((t) => [t.clsid, t])).values()].sort((a, b) => (a.pkg === 'FormOcx') - (b.pkg === 'FormOcx'));
    await tb.log(`toolbox: ${JSON.stringify(seen.map((t) => `${t.pkg}.${t.type}`))}`);
    let k = 0;
    for (const t of seen) {
      const r = await page(`(async () => { const D = window.__d; const from = D.got.length;
        D.send(-4, ${JSON.stringify(JSON.stringify([{ controlName: `Probe${++k}`, containerControlId: 0, controlType: t.type, controlClsid: t.clsid, controlPackage: t.pkg, Left: 10, Top: 10, Width: 80, Height: 40, tabIndex: 10 + k }]))});
        D.g.pendingChangesCount = (D.g.pendingChangesCount ?? 0) + 1;
        const f = await D.wait(from, (f) => f.lead === -2, 4000);
        if (!f) return "no answer in 4 s";
        const out = [];
        for (const e of JSON.parse(f.json)) { let p = e.serialization ?? {}; if (typeof p === "string") { try { p = JSON.parse(p); } catch { p = {}; } } if (Array.isArray(p)) p = p[0] ?? {};
          out.push({ name: e.name, id: e.controlID, keys: Object.keys(p).length, marked: Object.keys(p).filter((x) => x.startsWith("__ippbDispId_")).map((x) => [x.slice(13), p[x], p["__editor_" + x.slice(13)], p["__customDesigner_" + x.slice(13)], p[x.slice(13)]]) }); }
        return out; })()`);
      await tb.log(`ippb ${t.pkg}.${t.type}: ${JSON.stringify(r)} at ${ms()}`);
      // a control that ends the compiler ends the scenario's use: the next ones would wait on a dead socket
      if (typeof r === 'string') { if (await page('window.__d.ws.readyState !== 1')) throw new Error(`ippb: the designer's socket closed at ${t.type}`); continue; }
      for (const e of r) for (const [prop, dispID] of e.marked.slice(0, 12)) await tb.log(`ippb -6 ${t.type}.${prop} (${dispID}): ${JSON.stringify(await page(`window.__d.list([${e.id}], ${JSON.stringify(prop)}, ${JSON.stringify(dispID)})`))}`);
      // a choice sent back as the page sends it: the cookie as the value, with nothing that says it came from a list
      const own = t.pkg === 'FormOcx' && r[0];
      if (own) await tb.log(`ippb -3 Choice = the cookie 20: ${JSON.stringify(await page(`(async () => { const D = window.__d; const from = D.got.length;
        D.g.pendingChangesCount = (D.g.pendingChangesCount ?? 0) + 1;
        D.send(-3, JSON.stringify([{ controlID: ${own.id}, propertyName: "Choice", value: 20 }, ${own.id}]));
        const f = await D.wait(from, (f) => f.lead === -2, 4000); if (!f) return "no answer in 4 s";
        return JSON.parse(f.json).map((e) => ({ name: e.name, Choice: e.serialization?.Choice, editor: e.serialization?.__editor_Choice })); })()`))}`);
    }
  } else {
    const list = () => page(`window.__d.list([0], "BorderStyle", 0, 3000)`);
    await tb.log(`desclose -6 before the close: ${JSON.stringify(await list())}`);
    const from = await page('window.__d.got.length');
    await tb.ide.closeTabs({ discard: true });
    await tb.log(`desclose -6 after -7: ${JSON.stringify(await list())}; socket readyState ${await page('window.__d.ws.readyState')}; frames since -7 ${JSON.stringify(await page(`window.__d.got.slice(${from}).map((f) => f.lead)`))} at ${ms()}`);
    // the file opened again: its designer is drawn anew, on which socket
    await page(await pageScript('open-file.js', /__FILE__/g, 'ChildBlue.tbform').then((js) => js.replace(/await sleep\(3000\);/, '')));
    const again = await tb.poll(() => page(`(() => { const g = getCurrentFormEditorGlobals(); return !!g && g !== window.__d.g && g.isInFullFormMode && !g.outstandingSerializationRequests; })()`), { timeout: 15000, interval: 50 });
    await tb.log(`desclose opened again: ${again ? JSON.stringify(await page('(() => { const g = getCurrentFormEditorGlobals(); return { sameId: g.uniqueFormDesignerId === window.__d.id, sameSocket: g.exampleSocket === window.__d.ws, id: g.uniqueFormDesignerId }; })()')) : 'not drawn in 15 s'}`);
  }
  await flush();
} else if (scenario === 'dot') {
  // The repeated didChangeV2 after a "." keystroke (PROTOCOL-verified.md section 8): Clean.twin opened, a new line in
  // Add, "Debug." typed as real keys. The page records each content change of the model (its versionId and edits)
  // and each didChangeV2 it sends (its version and when), beside the wire.
  await ready();
  const v = await page(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const hit = [...document.querySelectorAll("*")].filter((e) => e.children.length === 0 && e.textContent.trim() === "Clean.twin");
    if (!hit.length) return { treeItems: 0 };
    for (const type of ["mousedown", "mouseup", "click", "mousedown", "mouseup", "click", "dblclick"])
      hit[0].dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, detail: type === "dblclick" ? 2 : 1 }));
    const find = () => monaco.editor.getEditors().find((e) => /Module ModClean/.test(e.getModel()?.getValue() ?? ""));
    for (let i = 0; i < 50 && !find(); i++) await sleep(100);
    const ed = find();
    if (!ed) return { editor: false };
    const model = ed.getModel();
    window.__dot = { changes: [], sends: [], t0: performance.now() };
    model.onDidChangeContent((e) => window.__dot.changes.push({ t: Math.round(performance.now() - window.__dot.t0), versionId: e.versionId, edits: e.changes.map((c) => ({ range: c.range, text: c.text })), isFlush: e.isFlush, isUndoing: e.isUndoing, isRedoing: e.isRedoing }));
    const req = lspSocket.request.bind(lspSocket);
    lspSocket.request = (method, params, cb) => {
      if (method === "textDocument/didChangeV2") window.__dot.sends.push({ t: Math.round(performance.now() - window.__dot.t0), version: params.textDocument?.version, stack: new Error().stack.split("\\n").slice(2, 6).map((s) => s.trim()) });
      return req(method, params, cb);
    };
    ed.focus();
    ed.setPosition({ lineNumber: 5, column: model.getLineMaxColumn(5) });
    return { editor: true, line: model.getLineContent(5) };
  })()`);
  await tb.log(`dot: ${JSON.stringify(v)}`);
  await tb.page.key('Enter');
  await tb.page.type('Debug');
  const before = await page('window.__dot.sends.length');
  const since = tb.seq();
  await tb.page.type('.');
  await tb.ide.settled({ since, timeout: 30000 });
  await tb.page.key('Escape');
  await flush();
  const r = await page('window.__dot');
  await tb.log(`dot: sends before "." ${before}; changes ${JSON.stringify(r.changes)}`);
  await tb.log(`dot: sends ${JSON.stringify(r.sends)}`);
} else if (scenario === 'bas-only' || scenario === 'bas-mixed') {
  // contract 36 in a project that is not a VBP's: the first round settles once the .bas and .cls have published, with
  // the problems they hold (bas-only: none; bas-mixed: Errs.bas's undeclared name, the .twin and .cls clean). Before 36
  // bas-only's round never finished, and bas-mixed's could settle before Errs.bas published, as clean
  const s = await ready();
  const want = scenario === 'bas-only' ? { problems: 0, files: 0 } : { problems: 1, files: 1 };
  await tb.log(`the first round: settled, ${s.problems} problem(s) in ${s.files} file(s); expected ${want.problems} in ${want.files}`);
  if (s.problems !== want.problems || s.files !== want.files) throw new Error(`${scenario}: the first round settled with ${s.problems} problem(s) in ${s.files} file(s)`);
} else if (['importfile', 'importproj', 'vbp', 'vbpforms', 'folder'].includes(scenario)) {
  // Root requests whose page flow starts at a host dialog (a file or folder picker, then a box of the page's): the
  // page function the dialog's answer leads to, called with a path under --out (protocol work). importfile: 13
  // ImportFile and 23 ExportFile; importproj: 38 LoadProjectForImport of a .vbp, its own compiler and the page's import
  // dialog, answered Import; vbp: 8 ImportProjectVBP; folder: 15 ImportProjectFolder of an export (14, i=0).
  const first = await ready();
  const outDir = tb.out.replace(/\//g, '\\');
  const VBP = 'Type=Exe\r\nModule=Module1; Module1.bas\r\nStartup="Sub Main"\r\nName="VbpProbe"\r\n';
  const BAS = 'Attribute VB_Name = "Module1"\r\nOption Explicit\r\n\r\nSub Main()\r\n    Debug.Print "vbp probe"\r\nEnd Sub\r\n';
  // a root request on the page's socket, its answer logged (the page function's own arguments)
  const ask = async (what, js, timeout = 15000) => {
    const r = await page(`new Promise((done) => {
      const end = setTimeout(() => done({ timeout: true }), ${timeout});
      const ans = (code, payload) => { clearTimeout(end); const b = new Uint8Array(payload ?? new ArrayBuffer(0));
        done({ code, bytes: b.length, text: new TextDecoder().decode(b.slice(0, 300)) }); };
      ${js}
    })`);
    await tb.log(`${what}: ${JSON.stringify(r)} at ${ms()}`);
    return r;
  };
  const fileAt = (f, timeout = 10000) => tb.poll(() => tb.readFile(`${tb.out}/${f}`).then((s) => s.length, () => null), { timeout, interval: 100 });
  // the page done opening the next project, or a box of the page's saying it failed. Its round is the caller's: until
  // contract 36 a project with no .twin source (a VBP's .bas files) had no round that finished
  async function nextProject(since) {
    await until('the next compiler', (m) => m.event === 'compiler' && m.pid !== first.pid, since, 60000);
    const state = await tb.poll(async () => {
      const d = (await tb.ide.dialogs()).filter((x) => x.title !== 'Please wait...');
      if (d.length) return { box: d.map((x) => ({ title: x.title, text: x.text.slice(0, 300) })) };
      return (await page('!!context.projectLoaded.value && !isRestarting && modalDialogs.length === 0 && !!g_CurrentProjectName')) ? { open: true } : null;
    }, { timeout: 60000, interval: 100 });
    await tb.log(`next project: ${JSON.stringify(state)} at ${ms()}`);
    if (!state?.open) return;
    await tb.log(`project now: ${JSON.stringify(await page('({ name: g_CurrentProjectName, path: projectFilePath ?? null, dirty: projectIsDirty, files: Object.keys(fs.tree.rootFolder.entries) })'))}`);
  }
  if (scenario === 'importfile') {
    await tb.writeFile(`${tb.out}/Extra.twin`, 'Module Extra\r\n    Public Function Three() As Long\r\n        Return 3\r\n    End Function\r\nEnd Module\r\n');
    const since = tb.seq();
    // importFileByPath's own request: the source path, then the destination, the explorer's current folder + name
    await ask('13 ImportFile', `{ const r = fs.getUICurrentFolder(false); const dest = r.getFullPath() + "/Extra.twin"; window.__dest = dest;
      root.webSocket.request2(RequestImportFile, ${JSON.stringify(`${outDir}\\Extra.twin`)}, dest, ans); }`);
    await tb.log(`destination ${await page('window.__dest')}`);
    const s = await tb.poll(() => tb.events(since).find((m) => m.event === 'settled') ?? null, { timeout: 15000, interval: 50 });
    await tb.log(`after the import: ${s ? `a round settled, ${s.problems} problem(s) in ${s.files} file(s)` : 'no round settled in 15 s'}; in the tree: ${await page('!!fs.tree.resolvePath("twinbasic:" + window.__dest)')}`);
    // exportFileTo(id, folder, true): request2a(23, i=1, j=0, a=id, b=folder); the picker gives a folder that exists,
    // so one is made first (expfile2: the same request into a folder that does not exist)
    await tb.writeFile(`${tb.out}/expfile/keep.txt`, 'x');
    await ask('23 ExportFile (an existing folder)', `root.webSocket.request2a(RequestExportFile, 1, 0, "/" + g_CurrentProjectName + "/Sources/Clean.twin", ${JSON.stringify(`${outDir}\\expfile`)}, ans)`);
    await ask('23 ExportFile (no such folder)', `root.webSocket.request2a(RequestExportFile, 1, 0, "/" + g_CurrentProjectName + "/Sources/Clean.twin", ${JSON.stringify(`${outDir}\\expfile2`)}, ans)`);
    // the compiler joins the folder and the file's name with nothing between (expfileClean.twin, 2026-12-12): with a
    // trailing backslash, which the host's folder picker (SHBrowseForFolderW) does not give
    await ask('23 ExportFile (an existing folder, trailing \\)', `root.webSocket.request2a(RequestExportFile, 1, 0, "/" + g_CurrentProjectName + "/Sources/Clean.twin", ${JSON.stringify(`${outDir}\\expfile\\`)}, ans)`);
    for (const f of ['expfileClean.twin', 'expfile2Clean.twin', 'expfile/Clean.twin']) await tb.log(`file ${f}: ${(await fileAt(f, 5000)) ?? 'missing'}`);
    await flush();
  } else if (scenario === 'importproj') {
    await tb.writeFile(`${tb.out}/Probe.vbp`, VBP);
    await tb.writeFile(`${tb.out}/Module1.bas`, BAS);
    const since = tb.seq();
    await page(`(() => { window.__imp = null; importFileByPath(${JSON.stringify(`${outDir}\\Probe.vbp`)}, () => { window.__imp = "done"; }); })()`);
    const extra = await until('the import compiler', (m) => m.event === 'compiler' && m.pid !== first.pid, since, 60000);
    const dlg = await tb.poll(async () => (await tb.ide.dialogs()).at(-1) ?? null, { timeout: 30000, interval: 100 });
    await tb.log(`dialog: ${dlg ? JSON.stringify({ title: dlg.title, text: dlg.text.slice(0, 300) }) : 'none within 30 s'}`);
    if (!dlg) throw new Error('importproj: no import dialog');
    const before = tb.seq();
    // every item starts unticked, and Import with none ticked imports nothing: tick Module1.bas as a click on its tick
    // box does (the list's checkedToggle), then click Import (its button's id is ImportButton)
    const ticked = await page(`(() => {
      const box = document.querySelector(".simpleMsgBoxImport");
      const lv = box?.listview;
      if (!lv) return { list: false };
      const i = lv.flatData.findIndex((x) => x.name === "Module1.bas");
      if (i < 0) return { list: true, items: lv.flatData.map((x) => x.name) };
      lv.checkedToggle(i);
      return { list: true, index: i, checked: lv.flatData[i].isChecked };
    })()`);
    await tb.log(`tick: ${JSON.stringify(ticked)}`);
    await tb.page.click('#ImportButton');
    // doImportNow: MultiUpdateStart, a ReadFileDirect on the import compiler and a file created per item, then
    // MultiUpdateEnd; the page's modal progress box is gone when it is done
    const done = await tb.poll(() => page('modalDialogs.length === 0 && !!fs.tree.resolvePath("twinbasic:/" + g_CurrentProjectName + "/Module1.bas") || !!fs.tree.resolvePath("twinbasic:/" + g_CurrentProjectName + "/Sources/Module1.bas")'), { timeout: 30000, interval: 100 });
    await tb.log(`import ${done ? 'done' : 'not done within 30 s'} at ${ms()}; tree: ${JSON.stringify(await page('fs.tree.rootFolder.entries[Object.keys(fs.tree.rootFolder.entries)[0]].entries ? Object.keys(fs.tree.rootFolder.entries[Object.keys(fs.tree.rootFolder.entries)[0]].entries) : null'))}`);
    const gone = await tb.poll(() => tb.events(before).find((m) => m.event === 'compilerEnded' && m.pid === extra.pid) ?? null, { timeout: 10000, interval: 50 });
    await tb.log(`the import compiler ${extra.pid}: ${gone ? `ended (${gone.why})` : 'still running 10 s after'}`);
    await flush();
  } else if (scenario === 'vbp' || scenario === 'vbpforms') {
    // a module and a class, so that both kinds of VB6 source are in the round (contract 36); vbpforms adds a form and a
    // user control, which the import turns into other files, and requires the next compiler's round to settle
    const forms = scenario === 'vbpforms';
    await tb.writeFile(`${tb.out}/Probe.vbp`, VBP.replace('Startup=', `Class=Cls1; Cls1.cls\r\n${forms ? 'Form=Form1.frm\r\nUserControl=UserControl1.ctl\r\n' : ''}Startup=`));
    if (forms) {
      await tb.writeFile(`${tb.out}/Form1.frm`, ['VERSION 5.00', 'Begin VB.Form Form1 ', '   Caption         =   "Form1"', '   ClientHeight    =   3015',
        '   ClientLeft      =   60', '   ClientTop       =   405', '   ClientWidth     =   4560', '   LinkTopic       =   "Form1"', '   ScaleHeight     =   3015',
        '   ScaleWidth      =   4560', '   Begin VB.CommandButton Command1 ', '      Caption         =   "Command1"', '      Height          =   495',
        '      Left            =   120', '      TabIndex        =   0', '      Top             =   120', '      Width           =   1215', '   End', 'End',
        'Attribute VB_Name = "Form1"', 'Attribute VB_GlobalNameSpace = False', 'Attribute VB_Creatable = False', 'Attribute VB_PredeclaredId = True',
        'Attribute VB_Exposed = False', 'Option Explicit', '', 'Private Sub Command1_Click()', '    Debug.Print "click"', 'End Sub', ''].join('\r\n'));
      await tb.writeFile(`${tb.out}/UserControl1.ctl`, ['VERSION 5.00', 'Begin VB.UserControl UserControl1 ', '   ClientHeight    =   3600',
        '   ClientLeft      =   0', '   ClientTop       =   0', '   ClientWidth     =   4800', '   ScaleHeight     =   3600', '   ScaleWidth      =   4800', 'End',
        'Attribute VB_Name = "UserControl1"', 'Attribute VB_GlobalNameSpace = False', 'Attribute VB_Creatable = True', 'Attribute VB_PredeclaredId = False',
        'Attribute VB_Exposed = False', 'Option Explicit', '', 'Public Sub Touch()', '    Debug.Print "touch"', 'End Sub', ''].join('\r\n'));
    }
    await tb.writeFile(`${tb.out}/Module1.bas`, BAS);
    await tb.writeFile(`${tb.out}/Cls1.cls`, 'VERSION 1.0 CLASS\r\nBEGIN\r\n  MultiUse = -1  \'True\r\nEND\r\nAttribute VB_Name = "Cls1"\r\nOption Explicit\r\n\r\nPublic Sub Touch()\r\n    Debug.Print "touch"\r\nEnd Sub\r\n');
    await tb.ide.closeProject({ timeout: 30000 });
    await tb.log(`closed at ${ms()}`);
    const since = tb.seq();
    await page(`root.loadProjectVBP(${JSON.stringify(`${outDir}\\Probe.vbp`)})`);
    // a VBP's settings (push 243) are answered only after the page's new-project options dialog: Continue (OKBTN)
    if (!(await tb.page.waitForSelector('#OKBTN', { timeout: 30000, interval: 100 }))) throw new Error('vbp: no options dialog within 30 s');
    await tb.log(`options dialog at ${ms()}: ${JSON.stringify((await tb.ide.dialogs()).map((d) => d.title))}`);
    await tb.page.click('#OKBTN');
    await nextProject(since);
    // the next compiler's round: settled, with the .bas and the .cls among its sources (contract 36), or none in 15 s
    const s = await tb.poll(() => tb.events(since).find((m) => m.event === 'settled' && m.pid !== first.pid) ?? null, { timeout: 15000, interval: 50 });
    await tb.log(`the next compiler's round: ${s ? `settled, ${s.problems} problem(s) in ${s.files} file(s)` : 'none settled in 15 s'}`);
    if (forms) {
      // every file of the project's own folder, as the import left it, outside References and Packages (items 1 and 7)
      const tree = await page(`(() => {
        const out = [];
        const walk = (n, p, d) => { for (const [k, c] of Object.entries(n.entries ?? {})) {
          if (c.specialItemId === 1 || c.specialItemId === 7) continue;
          if (c.entries && d < 6) walk(c, p + "/" + k, d + 1); else out.push(p + "/" + k);
        } };
        walk(fs.tree.rootFolder, "", 0);
        return out;
      })()`);
      await tb.log(`tree: ${JSON.stringify(tree)}`);
      if (!s) throw new Error('vbpforms: the next compiler\'s round did not settle within 15 s');
    }
    await flush();
  } else {
    await ask('14 ExportProject (i=0)', `root.webSocket.request1a(RequestExportProject, 0, ${JSON.stringify(`${outDir}\\exp`)}, ans)`);
    // the answer comes before the files are written: wait for the project's own sources too, the last part of the tree
    // an export writes as far as the earlier run showed (packages first, then the project's folders)
    for (const f of ['exp/Settings', 'exp/Sources/Clean.twin', 'exp/Sources/HelloWorld.twin', 'exp/Sources/Broken.twin']) await tb.log(`${f}: ${(await fileAt(f)) ?? 'missing'} at ${ms()}`);
    await tb.ide.closeProject({ timeout: 30000 });
    await tb.log(`closed at ${ms()}`);
    const since = tb.seq();
    await page(`root.loadProjectFromFolder(${JSON.stringify(`${outDir}\\exp`)})`);
    await nextProject(since);
    await flush();
  }
} else if (scenario === 'variant') {
  const also = await tb.readFile(tb.out + '/also').then((s) => s.trim(), () => null);
  const REFUSED = /^root reply LoadProject\S* code -[456]/;
  // the compilers started and the loads refused since `since`, and the page's flags
  async function load(what, since, { laa, compilers = 1, refused = 0 }) {
    const seen = tb.events(since);
    const started = seen.filter((m) => m.event === 'compiler').length;
    const said = seen.filter((m) => m.event === 'ev' && REFUSED.test(text(m))).length;
    const flags = await page('({ dep: liveDEPOption, laa: liveLAAOption })');
    await tb.log(`${what}: ${started} compiler(s), ${said} refused, flags ${JSON.stringify(flags)}`);
    // the page's empty code editor is hidden, as the shipped IDE's is once a compiler has refused the project (46.1)
    const hidden = await tb.poll(() => page('!!editor && !openEditors.selectedEditorNode && codePanelMainInnerMonacoContainer.classList.contains("hide")'), { timeout: 5000, interval: 100 });
    if (!hidden) throw new Error(`variant: ${what}: the empty code editor shows`);
    if (started !== compilers || said !== refused || flags.dep || flags.laa !== laa) throw new Error(`variant: ${what}: ${compilers} compiler(s), ${refused} refused and LAA ${laa} wanted`);
  }
  const own = await (async () => { await ready(); return page('projectFilePath'); })();
  await load('from the command line', 0, { laa: false });
  let since = tb.seq();
  await page('void restartCompilerSafely()');
  await until('the restarted compiler settled', (m) => m.event === 'settled', since);
  await opened();
  await load('restarted', since, { laa: false });
  if (!also) {
    await flush();
    await tb.exit(0);
  }
  since = tb.seq();
  await tb.ide.openProject(also);
  await opened();
  await load('opened, with LAA', since, { laa: true });
  since = tb.seq();
  await tb.ide.openProject(own);
  await opened();
  await load('opened, without LAA', since, { laa: false });
  since = tb.seq();
  await page('void (liveLAAOption = true)');
  await tb.ide.openProject(own);
  await opened();
  await load('the page wins, and tries again', since, { laa: false, compilers: 2, refused: 1 });
  await flush();
} else if (scenario === 'start') {
  const also = (await tb.readFile(tb.out + '/also')).trim();
  await tb.ide.waitDialog('New / Open', { timeout: 60000 });
  const idle = tb.events().filter((m) => m.event === 'compiler').length;
  await tb.ide.closeDialog('Cancel');
  await tb.ide.openProject(also);
  await opened();
  const started = tb.events().filter((m) => m.event === 'compiler').length;
  const refused = tb.events().filter((m) => m.event === 'ev' && /^root reply LoadProject\S* code -[456]/.test(text(m))).length;
  await tb.log(`start: ${idle} compiler(s) with no project, ${started} once it is open, ${refused} refused`);
  if (idle !== 0 || started !== 1 || refused !== 0) throw new Error('start: no compiler, then one, and no refusal wanted');
  await flush();
} else if (scenario === 'dialog') {
  await ready();
  for (const call of ['SaveProjectAs("x")', 'OpenProject("")', 'ChooseFolder("a folder", "")']) {
    const v = await page(`hostAppObject.${call}.then((v) => JSON.stringify(v))`);
    await tb.log(`${call}: ${v}`);
    if (v !== '""') throw new Error(`dialog: ${call} answered ${v}`);
  }
  await flush();
} else if (scenario === 'packages') {
  await ready();
  await tb.writeFile('packages.json', await page('JSON.stringify(g_UserPackagesInfo)'), 'utf8');
  await flush();
} else throw new Error(`no scenario "${scenario}"`);
await tb.log(`scenario ${scenario} done at ${ms()}`);
await tb.exit(0);
