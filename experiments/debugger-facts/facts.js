// The facts plan/PLAN-debugger.md rests on, the IDE's side. Run by facts.mjs:
//   tblaunch ide <project> ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {case}. results.json under --out. A fact's log is what the debugger socket said and was asked
// meanwhile, with what the page drew, in order, each with its ms since the step began.
const p = JSON.parse(await tb.readFile(tb.readDirs[0] + '/params.json', 'utf8'));
const LIMIT = 20000;
const J = JSON.stringify;
const facts = [];
let where = 'the start';
async function until(what, expression, ms = LIMIT) {
  const r = await tb.poll(() => tb.evaluate(expression).catch(() => null), { timeout: ms, interval: 100 });
  if (!r) throw new Error(`no ${what} in ${ms} ms: ${J(await tb.evaluate('window.__state ? window.__state() : null'))}`);
}
// a step whose end may never come: whether it did is the fact
const comes = async (expression, ms) => !!(await tb.poll(() => tb.evaluate(expression).catch(() => null), { timeout: ms, interval: 100 }));
async function fact(name, act) {
  where = name;
  await tb.evaluate('window.__log = []; window.__log0 = performance.now(); 0');
  const got = await act();
  const log = await tb.evaluate('window.__log');
  facts.push({ name, got: got && typeof got === 'object' && !Array.isArray(got) ? { ...got, log } : { got, log } });
  await tb.log(`facts: ${name}`);
}

const STARTUP = '/DebuggerFacts/Sources/Startup.twin';
const OTHER = '/DebuggerFacts/Sources/Other.twin';

const HOOK = `(() => {
  window.__log = []; window.__log0 = performance.now();
  const say = (t) => { if (window.__log.length < 400) window.__log.push(Math.round(performance.now() - window.__log0) + ' ' + t); };
  window.__say = say;
  const cut = (v) => { const s = JSON.stringify(v); return s === undefined ? '' : s.length > 420 ? s.slice(0, 420) + '...' : s; };
  const proto = Object.getPrototypeOf(debugSocket);
  for (const n of Object.getOwnPropertyNames(proto).filter((n) => /^event_/.test(n) && !/procMonInfo/.test(n))) {
    const f = proto[n];
    proto[n] = function (e) { say('< ' + n.slice(6) + ' ' + cut(e && e.body)); return f.apply(this, arguments); };
  }
  const request = proto.request;
  proto.request = function (c, a, done) {
    say('> ' + c + ' ' + cut(a));
    return request.call(this, c, a, function (r) { say('= ' + c + ' ' + cut({ ok: r && r.success, message: r && r.message, body: c === 'threads' ? undefined : r && r.body })); if (typeof done === 'function') return done.apply(this, arguments); });
  };
  const ask = lspSocket.request;
  lspSocket.request = function (c, a, done) {
    if (!/didChangeV2/.test(c)) return ask.apply(this, arguments);
    say('> lsp ' + c + ' ' + cut({ ...a, contentChanges: a.contentChanges ? 'text' : a.contentChanges }));
    return ask.call(this, c, a, function (r) { say('= lsp ' + c + ' ' + cut(r && r.result)); if (typeof done === 'function') return done.apply(this, arguments); });
  };
  for (const n of ['syncActiveBreakLine', 'showErrorWidget', 'hideErrorWidget', 'clearDebuggingCallframe']) {
    const f = window[n];
    if (typeof f !== 'function') { say('no global ' + n); continue; }
    window[n] = function () { say('page ' + n + ' ' + cut([...arguments])); return f.apply(this, arguments); };
  }
  const rect = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; };
  window.__panel = () => { const e = document.querySelector('.errorWidget'); if (!e) return null;
    return { header: e.querySelector('.errorWidgetHeaderText').innerText, text: [...e.querySelectorAll('.errorWidgetTextRight')].map((x) => x.innerText), left: [...e.querySelectorAll('.errorWidgetTextLeft')].map((x) => x.innerText.trim()),
      buttons: [...e.querySelectorAll('.errorWidgetButton')].map((x) => x.innerText.trim()), rect: rect(e), connected: e.isConnected, shown: getComputedStyle(e).visibility !== 'hidden' && e.offsetParent !== null }; };
  window.__file = () => { const n = openEditors.selectedEditorNode; return n && n.fileNode && n.fileNode.getFullPath ? n.fileNode.getFullPath() : null; };
  window.__margin = () => currentBreakpointDecorations.map((d) => { const r = editor.getModel().getDecorationRange(d); return r ? r.startLineNumber : null; });
  window.__state = () => ({ atBreakpoint: context.atBreakpoint.value, codeExecuting: context.codeExecuting.value, thread: activeDebuggingThreadId, line: activeDebuggingLine, frame: activeDebuggingFrameId === undefined ? null : 'set', file: activeDebuggingFileNode ? activeDebuggingFileNode.getFullPath() : null, error: activeDebuggingError, header: activeDebuggingErrorHeader, source: activeDebuggingSource, topFrame: activeDebuggingFrameIsTopFrame,
    stack: activeDebuggingThreadId !== undefined && liveStackTraceInfo[activeDebuggingThreadId] ? liveStackTraceInfo[activeDebuggingThreadId].map((f) => [f.name, f.source && f.source.path, f.line, f.column]) : null, threads: Object.keys(liveStackTraceInfo), stackRows: document.querySelectorAll('.activeDebuggingCallframe').length, variableRows: Object.keys(variablesPanel.tree.rootFolder.entries).length, drawnLine: activeBreakLineNumber, active: window.__file(), panel: window.__panel() });
  window.__compiler = (uri) => new Promise((done) => { setTimeout(() => done('no answer in 3 s'), 3000); lspSocket.request('textDocument/getDecorations', { textDocument: { uri: 'twinbasic:' + uri, version: 0 } }, (r) => done(r && r.result ? r.result.breakpoints : r)); });
  const el = (kind) => (e) => { try { say('page ' + kind + ' ' + cut({ box: modalDialogs.length })); } catch (x) {} };
  const show = window.showModalDialog; if (typeof show === 'function') window.showModalDialog = function () { el('box')(); return show.apply(this, arguments); };
  return 'hooked';
})()`;

const state = () => tb.evaluate('window.__state()');
const compilerHas = (uri) => tb.evaluate(`window.__compiler(${J(uri)})`, { awaitPromise: true });
const command = (id) => tb.evaluate(`executeIdeCommand(${J(id)}, true); 0`);
const toggle = (line) => tb.evaluate(`toggleBreakpointAtLine(${line}); 0`);
const PAUSED = `!!context.atBreakpoint.value && !!activeDebuggingFrameId && document.querySelectorAll('.activeDebuggingCallframe').length > 0`;
const IDLE = '!context.atBreakpoint.value && !context.codeExecuting.value';
const paused = async () => { await until('pause', PAUSED); await tb.sleep(300); return state(); };
const over = async () => { await until('end of the run', IDLE); await tb.sleep(300); return state(); };
const at = (file, line) => tb.ide.openFile(file, { line, column: 9 });
// runs the Sub whose code holds the line, as F6 with the cursor in it does
const runAt = async (file, line) => { await at(file, line); await command('tbDebug_RunOrPreview'); };
const clearAll = async () => { await command('tbDebug_BreakpointsClear'); await tb.sleep(300); };
const enter = async (text) => { await tb.evaluate(`(() => { const i = debugConsoleEntry; i.focus(); i.value = ${J(text)}; })()`); await tb.page.key('Enter'); };
const press = (caption) => tb.evaluate(`(() => { const b = [...document.querySelectorAll('.errorWidget .errorWidgetButton')].find((e) => e.innerText.trim() === ${J(caption)}); if (b) b.click(); return !!b; })()`);

const cases = {
  async breakpoints() {
    const both = async (uri = STARTUP) => ({ margin: await tb.evaluate('window.__margin()'), compiler: await compilerHas(uri), dirty: await tb.evaluate('projectIsDirty') });
    const send = (uri, lines) => tb.evaluate(`new Promise((done) => { setTimeout(() => done('no answer in 3 s'), 3000); lspSocket.request('textDocument/didChangeV2', { textDocument: { uri: 'twinbasic:${uri}', version: 0 }, contentChanges: null, simpleBreakpoints: ${J(lines)}, isActiveEditor: false, caretColumn: 0, caretLine: 0 }, (r) => done(r || null)); })`, { awaitPromise: true });
    const tabs = () => tb.ide.editorTabs();
    await fact('one set in a file that was never opened, by the message the page itself sends', async () => { const before = await tabs(); await send(OTHER, [4]); const compiler = await compilerHas(OTHER); await command('tbDebug_StartOrContinue'); await paused(); await command('tbDebug_StartOrContinue'); const s = await paused(); const margin = await tb.evaluate('window.__margin()'); await command('tbDebug_Stop'); await over(); return { tabsBefore: before.map((t) => t.name), compiler, stoppedAt: [s.file, s.line], margin }; });
    await clearAll();
    await fact('at the open', async () => { await at(STARTUP, 9); return both(); });
    for (const [what, line] of [['a statement', 9], ['a comment', 2], ['a blank line', 3], ['a module variable', 4], ['a Dim', 7], ['a Sub header', 6], ['Next', 12], ['End Sub', 17], ['past the end', 9999]]) {
      await fact(`a breakpoint on ${what} (${line})`, async () => { const threw = await tb.evaluate(`(() => { try { toggleBreakpointAtLine(${line}); return null; } catch (e) { return String(e); } })()`); await tb.sleep(300); return { threw, ...(await both()) }; });
    }
    await fact('the file closed and opened again, 100 ms and 1 s after', async () => { await at(OTHER, 1); await tb.sleep(300); const away = await both(OTHER); await at(STARTUP, 9); await tb.sleep(1000); return { away, back: await both() }; });
    await fact('Clear All', async () => { await clearAll(); return both(); });
    await fact('one toggled on and off again', async () => { await toggle(9); await tb.sleep(300); const on = await both(); await toggle(9); await tb.sleep(300); return { on, off: await both() }; });
    // a run over lines with no statement: where it stops, if it does
    await fact('a run with breakpoints on the header, the Dim, Next and End Sub', async () => { for (const l of [6, 7, 12, 17]) await toggle(l); await tb.sleep(300); await command('tbDebug_StartOrContinue'); const stops = []; for (let i = 0; i < 8; i++) { if (!(await comes(PAUSED, 4000))) break; await tb.sleep(250); stops.push((await state()).line); await command('tbDebug_StartOrContinue'); await tb.sleep(150); } if (!(await tb.evaluate(IDLE))) await command('tbDebug_Stop'); await over(); return { stops }; });
    await clearAll();
    await fact('one set in a file that is not the active one, by the message the page itself sends', async () => { const answer = await tb.evaluate(`new Promise((done) => { setTimeout(() => done('no answer in 3 s'), 3000); lspSocket.request('textDocument/didChangeV2', { textDocument: { uri: 'twinbasic:${OTHER}', version: 0 }, contentChanges: null, simpleBreakpoints: [4], isActiveEditor: false, caretColumn: 0, caretLine: 0 }, (r) => done(r || null)); })`, { awaitPromise: true }); const compiler = await compilerHas(OTHER); await command('tbDebug_StartOrContinue'); await paused(); await command('tbDebug_StartOrContinue'); const s = await paused(); await command('tbDebug_Stop'); await over(); return { answer, compiler, stoppedAt: [s.file, s.line], margin: await tb.evaluate('window.__margin()') }; });
    await fact('Clear All with one in each file', async () => { await at(STARTUP, 9); await toggle(9); await tb.sleep(300); await clearAll(); return { startup: await both(), other: await compilerHas(OTHER) }; });
    await fact('a comment line and a blank line inside a procedure, each with one', async () => { await tb.evaluate(`editor.executeEdits('facts', [{ range: new monaco.Range(10, 1, 10, 1), text: "        ' a comment in Main\\n\\n" }]); 0`); await tb.sleep(1500); await toggle(10); await toggle(11); await tb.sleep(300); const set = await both(); await command('tbDebug_StartOrContinue'); const s = await paused(); await command('tbDebug_Stop'); await over(); await tb.evaluate(`editor.trigger('facts', 'undo'); 0`); await tb.sleep(1500); await clearAll(); return { set, firstStop: s.line, text: await tb.evaluate('editor.getModel().getLineContent(10)') }; });
    await fact('lines put in above one', async () => { await toggle(14); await tb.sleep(300); await tb.evaluate(`editor.executeEdits('facts', [{ range: new monaco.Range(1, 1, 1, 1), text: "' one\\n' two\\n" }]); 0`); await tb.sleep(1500); return both(); });
    await fact('the compiler restarted', async () => { const before = await tb.evaluate('compilerPassKey'); await command('tbCompiler_Restart'); await until('new compiler', `compilerPassKey !== ${J(before)} && !!context.projectLoaded.value && !lockUICount`); await tb.sleep(2500); await at(STARTUP, 9); await tb.sleep(500); return both(); });
  },
  async stops() {
    await fact('at rest', state);
    await at(STARTUP, 11);
    await toggle(11);
    await tb.sleep(300);
    const go = (name, id) => fact(name, async () => { await command(id); return paused(); });
    await go('F5 to a breakpoint', 'tbDebug_StartOrContinue');
    await go('Step Into, into Square', 'tbDebug_StepInto');
    await go('Step Over in Square', 'tbDebug_StepOver');
    await go('Step Out of Square', 'tbDebug_StepOut');
    await go('F5 to the breakpoint once more, or on', 'tbDebug_StartOrContinue');
    await clearAll();
    await go('F5 to the Stop statement', 'tbDebug_StartOrContinue');
    await go('Step Over from the Stop', 'tbDebug_StepOver');
    await fact('a console line while paused', async () => { await enter('? total'); await tb.sleep(1500); return state(); });
    await fact('a console line that calls a Sub with a breakpoint, while paused', async () => { await toggle(21); await tb.sleep(300); await enter('? Square(4)'); await tb.sleep(1500); const s = await state(); await command('tbDebug_StartOrContinue'); await tb.sleep(1500); return { ...s, afterF5: await state() }; });
    await fact('another frame or file looked at while paused', async () => { await at(OTHER, 1); await tb.sleep(300); return state(); });
    await fact('F5 to the end', async () => { await clearAll(); if (await tb.evaluate(`!!context.atBreakpoint.value`)) await command('tbDebug_StartOrContinue'); return over(); });
    await fact('F6 in a Sub, to a breakpoint in a file that is not open', async () => { await tb.evaluate(`lspSocket.request('textDocument/didChangeV2', { textDocument: { uri: 'twinbasic:${OTHER}', version: 0 }, contentChanges: null, simpleBreakpoints: [4], isActiveEditor: false, caretColumn: 0, caretLine: 0 }, () => {}); 0`); await tb.sleep(300); await enter('? Outer(5)'); return paused(); });
    await fact('Stop at that pause', async () => { await command('tbDebug_Stop'); return over(); });
  },
  async errors() {
    // the panel's place, frame by frame, from the moment it is there
    const WATCH = `(() => { window.__moves = []; const t0 = performance.now(); let last = ''; const f = () => { const p = window.__panel(); const s = JSON.stringify(p && p.rect); if (s !== last) { last = s; window.__moves.push([Math.round(performance.now() - t0), p && p.rect]); } if (performance.now() - t0 < 3000) requestAnimationFrame(f); }; f(); })(); 0`;
    const fail = (name, file, line) => fact(name, async () => { await at(file, line); await tb.evaluate(WATCH); await command('tbDebug_RunOrPreview'); await paused(); await tb.sleep(2800); return { ...(await state()), moves: await tb.evaluate('window.__moves') }; });
    await fail('an error, in the active file', STARTUP, 46);
    await fact('another file shown, and back', async () => { await at(OTHER, 1); await tb.sleep(300); const away = await tb.evaluate('window.__panel()'); await at(STARTUP, 46); await tb.sleep(500); return { away, back: await state() }; });
    await fact('Try Again', async () => { const there = await press('Try Again (Resume)'); await tb.sleep(1500); return { there, ...(await state()) }; });
    await fact('Ignore', async () => { const there = await press('Ignore (Resume Next)'); return { there, ...(await over()) }; });
    await fail('an error again', STARTUP, 46);
    await fact('the panel closed by its cross', async () => { await tb.evaluate(`document.querySelector('.errorWidget .codicon-close').click(); 0`); await tb.sleep(300); return state(); });
    await fact('the stop command after it', async () => { await command('tbDebug_Stop'); return over(); });
    await fail('an error in a file that is not open, four calls deep', STARTUP, 52);
    await fact('the third frame picked in the call stack', async () => { await tb.evaluate(`(() => { const e = document.querySelectorAll('.activeDebuggingCallframe')[3]; if (e) onStackFrameDblClick(null, { threadId: activeDebuggingThreadId, frameId: 3 }); })(); 0`); await tb.sleep(800); return state(); });
    await fact('the first frame picked', async () => { await tb.evaluate(`onStackFrameDblClick(null, { threadId: activeDebuggingThreadId, frameId: 0 }); 0`); await tb.sleep(800); return state(); });
    await fact('Stop at it', async () => { await command('tbDebug_Stop'); return over(); });
    await fail('an error with a source', STARTUP, 57);
    await fact('its Stop button', async () => { const there = await press('Stop'); return { there, ...(await over()) }; });
    await fact('a failed Debug.Assert', async () => { await runAt(STARTUP, 61); const came = await comes(PAUSED, 4000); const s = await state(); if (came) { await command('tbDebug_Stop'); await over(); } return { came, ...s }; });
  },
  async breaks() {
    await fact('Break Into a loop', async () => { await runAt(STARTUP, 27); await until('running program', '!!context.codeExecuting.value'); await tb.sleep(500); const running = await state(); await command('tbDebug_BreakInto'); return { running, ...(await paused()) }; });
    await fact('an edit while paused', async () => { await tb.evaluate(`editor.executeEdits('facts', [{ range: new monaco.Range(3, 1, 3, 1), text: "    ' put in while paused\\n" }]); 0`); await tb.sleep(2500); return state(); });
    await fact('Stop at it', async () => { await command('tbDebug_Stop'); return over(); });
    await fact('Break Into a loop of DoEvents', async () => { await runAt(STARTUP, 37); await until('running program', '!!context.codeExecuting.value'); await tb.sleep(500); await command('tbDebug_BreakInto'); return paused(); });
    await fact('the compiler restarted while paused', async () => { const before = await tb.evaluate('compilerPassKey'); await command('tbCompiler_Restart'); await tb.sleep(300); const soon = await state(); await until('new compiler', `compilerPassKey !== ${J(before)} && !!context.projectLoaded.value && !lockUICount`); await tb.sleep(2000); return { soon, after: await state() }; });
    await fact('an evaluation in DoEvents, which ends the program (BETA 995 on)', async () => { await runAt(STARTUP, 37); await until('running program', '!!context.codeExecuting.value'); await tb.sleep(500); await command('tbDebug_BreakInto'); const s = await paused(); await enter('? 1'); await tb.sleep(2500); return { stoppedAt: [s.file, s.line], after: await state() }; });
  },
};

let failed = null;
try {
  await until('loaded project', `!!context.projectLoaded.value && !lockUICount && typeof debugSocket !== 'undefined' && !!debugSocket && debugSocket.isConnected`, 40000);
  await tb.ide.settled({ since: 0, timeout: 40000 });
  await tb.evaluate(HOOK);
  await cases[p.case]();
} catch (e) {
  failed = `${where}: ${e.message}`;
  try { facts.push({ name: `where it failed (${where})`, got: { log: await tb.evaluate('window.__log') } }); } catch (x) {}
}
await tb.writeFile('results.json', J({ facts, failed }, null, 2), 'utf8');
tb.exit(failed ? 1 : 0);
