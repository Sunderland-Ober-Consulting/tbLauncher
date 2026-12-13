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
//   designer  (protocol work, jobs/protocol.job.json) every request of the designer channel, on the form project
//   bas-only, bas-mixed  (contract 36) on projects/bas-only or bas-mixed: the first round settles with the problems the
//           .bas holds (none; one in one file)
//   vbpforms  as vbp, with a .frm and a .ctl in the .vbp: the next compiler's round settles; the tree is logged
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
  await ask('14 ExportProject (v2)', `${W}.request1a(RequestExportProject, 1, ${JSON.stringify(`${outDir}\\export-v2`)}, ans)`);
  await ask('14 ExportProject (v1)', `${W}.request1a(RequestExportProject, 0, ${JSON.stringify(`${outDir}\\export-v1`)}, ans)`);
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
} else throw new Error(`no scenario "${scenario}"`);
await tb.log(`scenario ${scenario} done at ${ms()}`);
await tb.exit(0);
