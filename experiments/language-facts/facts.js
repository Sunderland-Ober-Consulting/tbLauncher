// What the plan of the automation channel's language service is to rest on (plan/PLAN-language.md), the IDE's side. Run by facts.mjs:
//   tblaunch ide <project> ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {case}. results.json under --out. A fact's log is every request the page made of the compiler meanwhile, on the language
// connection and the debugger's, and its answer, each with its ms since the step began.
const p = JSON.parse(await tb.readFile(tb.readDirs[0] + '/params.json', 'utf8'));
const J = JSON.stringify;
const facts = [];
let where = 'the start';
const ev = (js, promise) => tb.evaluate(js, promise ? { awaitPromise: true } : undefined);
async function until(what, expression, ms = 20000) {
  if (!(await tb.poll(() => ev(expression).catch(() => null), { timeout: ms, interval: 100 }))) throw new Error(`no ${what} in ${ms} ms`);
}
async function fact(name, act) {
  where = name;
  await ev('window.__log = []; window.__t0 = performance.now(); 0');
  let got;
  try { got = await act(); } catch (e) { got = { threw: String(e.message || e) }; }
  facts.push({ name, got, log: await ev('window.__log.slice(0, 50)').catch(() => []) });
  // after each, so that a run that is ended has what it found
  await tb.writeFile('results.json', J({ facts, failed: 'ended after ' + name }, null, 2), 'utf8');
  await tb.log(`facts: ${name}`);
}

const HOOK = `(() => {
  window.__log = []; window.__t0 = performance.now();
  const say = (t) => { if (window.__log.length < 300) window.__log.push(Math.round(performance.now() - window.__t0) + ' ' + t); };
  for (const [socket, label] of [[lspSocket, ''], [debugSocket, 'debugger ']]) {
    const proto = Object.getPrototypeOf(socket), request = proto.request;
    proto.request = function (m, a, then) { const t = performance.now(); say('ask ' + label + m); return request.call(this, m, a, function (r) { say('answer ' + label + m + ' after ' + Math.round(performance.now() - t)); return then && then.apply(this, arguments); }); };
  }
  // one request, answered with its time; in 4 s, or so
  window.__ask = (m, a) => new Promise((ok) => { const t = performance.now(); setTimeout(() => ok({ none: 'no answer in 4 s' }), 4000); lspSocket.request(m, a, (r) => ok({ ms: Math.round(performance.now() - t), r })); });
  window.__pending = () => ({ language: Object.keys(lspSocket.requestsAwaitingResponse).length, debugger: Object.keys(debugSocket.requestsAwaitingResponse).length });
  return 'hooked';
})()`;
const SRC = '/DebuggerFacts/Sources/', LANG = SRC + 'Lang.twin', uri = (f) => 'twinbasic:' + f;
const ask = (method, params) => ev(`window.__ask(${J('textDocument/' + method)}, ${J(params)})`, true);
// a place by its line from 1 and the text before it
const LINES = (await tb.readFile(tb.readDirs[0] + '/tree/Sources/Lang.twin', 'utf8')).split(/\r?\n/);
const at = (line, before) => { const i = LINES[line - 1].indexOf(before); if (i < 0) throw new Error(`line ${line} has no ${before}`); return { line: line - 1, character: i + before.length }; };
const on = (method, place, file = LANG, more = {}) => ask(method, { textDocument: { uri: uri(file) }, position: place, ...more });
const short = (r, n = 1500) => { const s = J(r ?? null); return s.length > n ? s.slice(0, n) + ' ... ' + s.length : r; };
// a completion as the page asks for one (getLiveDebugIntellisenseMonaco): the path without its scheme, the text's version, the place where
// the word begins, and the caret's own
const SEPARATORS = '., \t!?+-*/\\^&(=[:';
const completion = (place, trigger, { file = LANG, version = 'n.ideVersionId', drop = [], scheme = false } = {}) => {
  const line = LINES[place.line]; let start = place.character; while (start > 0 && !SEPARATORS.includes(line[start - 1])) start--;
  return ev(`(async () => { const n = fs.tree.resolvePath(${J(uri(file))}); const a = { textDocument: { uri: ${J((scheme ? 'twinbasic:' : '') + file)}, version: ${version} }, position: { line: ${place.line}, character: ${start} }, context: ${J(trigger ? { triggerCharacter: trigger } : {})}, origCaretLine: ${place.line + 1}, origCaretColumn: ${place.character + 1} }; for (const k of ${J(drop)}) if (k === 'version') delete a.textDocument.version; else delete a[k]; const r = await window.__ask('textDocument/completion', a); r.sent = a.textDocument; return r; })()`, true);
};
const complete = (place, trigger) => completion(place, trigger);
const seen = (r, n = 4) => { if (!r.r || !r.r.result) return r; const q = r.r.result; const items = q.items || []; const keys = {}; for (const i of items) { const k = Object.keys(i).join(); keys[k] = (keys[k] || 0) + 1; } return { ms: r.ms, members: Object.keys(q), count: items.length, keys, kinds: [...new Set(items.map((i) => i.k))], first: items.slice(0, n), signatures: q.signatures, lazy: q.lazyRequestId, exact: q.exactMatchFound }; };
const lazyOf = (r, list) => ask('lazyCompletion', { lazyRequestId: r.r.result.lazyRequestId, requests: list.map((i, x) => ({ x, i: i.i })) });
const open = (file, line) => ev(`new Promise((ok) => { const n = fs.tree.resolvePath(${J(uri(file))}); setTimeout(() => ok('no answer'), 5000); openEditors.openFile(n, false, false, false, ${line}, 1, undefined, () => ok('open')); })`, true);

async function shape(list) {
  await open(LANG, 15); await tb.sleep(1200);
  let crashes = 0;
  for (const [name, how] of list) {
    if (crashes >= 2) { facts.push({ name, got: 'not tried: two crashes before it', log: [] }); continue; }
    await fact(name, async () => {
      const key = await ev('compilerPassKey');
      const r = await completion(at(17, 'thing.'), '.', how);
      const alive = await on('hover', at(15, 'AddT'));
      const lives = !alive.none && key === (await ev('compilerPassKey'));
      if (!lives) { crashes++; await tb.sleep(3000); await until('compiler after it', `compilerPassKey !== ${J(key)} && !!context.projectLoaded.value && !lockUICount`); await tb.sleep(1500); }
      return { lives, answer: seen(r, 2), sent: r.sent };
    });
  }
}

const cases = {
  async answers() {
    await fact('hover: a local, a parameter, a function, a type, a method, a package function, a constant', async () => { const out = {}; for (const [n, l, b] of [['n', 15, '        n'], ['first', 5, '= fir'], ['AddTwo', 15, 'AddT'], ['Collection', 13, 'As Coll'], ['Add', 17, 'thing.A'], ['MsgBox', 18, 'MsgB'], ['vbOKOnly', 18, 'vbOK']]) out[n] = short(await on('hover', at(l, b)), 700); return out; });
    await fact('hover: a keyword, a number, a comment, a blank place, past the line, past the file', async () => { const out = {}; for (const [n, q] of [['Dim', at(13, 'Di')], ['number', at(15, 'AddTwo(1')], ['comment', at(21, 'a comm')], ['blank', { line: 14, character: 2 }], ['past the line', { line: 14, character: 200 }], ['past the file', { line: 900, character: 0 }]]) out[n] = short(await on('hover', q), 500); return out; });
    await fact('definition: the same', async () => { const out = {}; for (const [n, l, b] of [['n', 15, '        n'], ['first', 5, '= fir'], ['AddTwo', 15, 'AddT'], ['Over', 20, 'Ov'], ['Collection', 13, 'As Coll'], ['Add', 17, 'thing.A'], ['MsgBox', 18, 'MsgB'], ['vbOKOnly', 18, 'vbOK'], ['Long', 14, 'As Lo'], ['Dim', 13, 'Di'], ['comment', 21, 'a comm']]) out[n] = short(await on('definition', at(l, b)), 700); return out; });
    await fact('definition: at the declaration itself, and past the file', async () => ({ own: short(await on('definition', at(3, 'AddT'))), past: short(await on('definition', { line: 900, character: 0 })) }));
    await fact('signatureHelp, the request the page does not make', async () => { const out = {}; for (const [n, l, b] of [['first argument', 15, 'AddTwo('], ['second', 15, 'AddTwo(1, '], ['inner', 19, 'AddTwo(AddTwo(3, '], ['outer after it', 19, '4), '], ['no brackets', 18, 'MsgBox '], ['overloads', 20, 'Over 1, '], ['a method', 17, 'thing.Add '], ['none', 14, 'Dim '], ['on the name', 15, 'AddT']]) out[n] = short(await on('signatureHelp', at(l, b)), 900); return out; });
    await fact('completion: its signatures at the same places', async () => { const out = {}; for (const [n, l, b, c] of [['first argument', 15, 'AddTwo(', '('], ['second', 15, 'AddTwo(1, ', ' '], ['inner', 19, 'AddTwo(AddTwo(3, ', ' '], ['outer after it', 19, '4), ', ' '], ['no brackets', 18, 'MsgBox ', ' '], ['overloads', 20, 'Over 1, ', ' '], ['a method', 17, 'thing.Add ', ' '], ['none', 14, 'Dim ', ' ']]) { const r = await complete(at(l, b), c); out[n] = { ms: r.ms, count: r.r && r.r.result && r.r.result.items ? r.r.result.items.length : null, signatures: r.r && r.r.result ? short(r.r.result.signatures, 900) : r }; } return out; });
    await fact('completion: after a dot, at a line\'s start, after =, and in a comment', async () => ({ dot: seen(await complete(at(17, 'thing.'), '.'), 8), start: seen(await complete(at(17, '        '))), equals: seen(await complete(at(15, 'n = '), ' ')), comment: seen(await complete(at(21, "' "), ' ')) }));
    await fact('completion: with no trigger, in the middle of a word, and with the page\'s place at its start', async () => ({ noTrigger: seen(await complete(at(17, 'thing.'))), middle: seen(await complete(at(15, 'AddT'))), start: seen(await complete(at(15, 'n = '))) }));
    await fact('a file never opened, a text file, a file that is not there, and a uri without its scheme', async () => { const q = { line: 1, character: 20 }; const out = {}; for (const [n, f] of [['never opened', SRC + 'Other.twin'], ['text', '/DebuggerFacts/Resources/words.txt'], ['Settings', '/DebuggerFacts/Settings'], ['not there', SRC + 'Nope.twin']]) out[n] = { hover: short(await on('hover', q, f), 400), definition: short(await on('definition', q, f), 400), }; out.noScheme = short(await ask('hover', { textDocument: { uri: LANG }, position: at(15, 'AddT') }), 400); return out; });
    await fact('a package\'s own file, by where a definition leads', async () => { const d = await on('definition', at(13, 'As Coll')); const u = d.r && d.r.result && d.r.result.uri; if (!u) return d; const q = d.r.result.range.start; return { u, hover: short(await ask('hover', { textDocument: { uri: u }, position: { line: q.line, character: q.character + 8 } }), 600), node: await ev(`(() => { const n = fs.tree.resolvePath(${J('twinbasic:')} + ${J(u.replace(/^twinbasic:/, ''))}); return n ? n.getFullPath() : null; })()`) }; });
  },

  // a completion asked otherwise than the page asks, one difference at a time: whether the compiler lives. Two crashes at the most, since a third is Safe Mode
  async shapes() { await shape([['as the page asks', {}], ['an old version', { version: '0' }], ['a version not reached yet', { version: 'n.ideVersionId + 100' }], ['with the scheme', { scheme: true }], ['without the caret\'s place', { drop: ['origCaretLine', 'origCaretColumn'] }], ['without a context', { drop: ['context'] }], ['without the version', { drop: ['version'] }]]); },
  async closed() {
    // Lang.twin itself: never opened, open, closed again, and open behind another
    const was = () => ev(`(() => { const n = fs.tree.resolvePath(${J(uri(LANG))}); return { version: n.ideVersionId ?? null, tab: [...document.querySelectorAll('#codePanelTabs .tabItem')].some((e) => e.editorNode && e.editorNode.fileNode === n), selected: openEditors.selectedEditorNode && openEditors.selectedEditorNode.fileNode === n }; })()`);
    const all = async () => { const r = { was: await was() }; const c = await completion(at(17, 'thing.'), '.', { version: '(n.ideVersionId ?? 0)' }); r.completion = c.none || (c.r.error && c.r.error.message) || [c.r.result.items.length, c.r.result.items.slice(0, 2).map((x) => x.l)]; for (const m of ['hover', 'definition', 'signatureHelp']) { const q = await on(m, m === 'signatureHelp' ? at(15, 'AddTwo(') : at(15, 'AddT')); r[m] = q.none || (q.r.error && q.r.error.message) || J(q.r.result || null).slice(0, 110); } return r; };
    await fact('the four, the file never opened', all);
    await open(LANG, 15); await tb.sleep(1200);
    await fact('the four, the file open', all);
    await ev(`editor.executeEdits('facts', [{ range: new monaco.Range(1, 1, 1, 1), text: "' new\\n" }]); 0`); await tb.sleep(900);
    await ev('editor.getModel().undo(); 0'); await tb.sleep(900);
    await fact('the four, after an edit and its undo', all);
    await open(SRC + 'Other.twin', 2); await tb.sleep(900);
    await fact('the four, the file open behind another', all);
    await ev(`openEditors.closeFileNow([...document.querySelectorAll('#codePanelTabs .tabItem')].map((e) => e.editorNode).find((n) => n.fileNode === fs.tree.resolvePath(${J(uri(LANG))})), false); 0`); await tb.sleep(900);
    await fact('the four, the file closed again', all);
    await shape([['a file that is not there, version 0', { file: SRC + 'Nope.twin', version: '0' }], ['a text file', { file: '/DebuggerFacts/Resources/words.txt', version: '0' }]]);
  },

  // a list's details (lazyCompletion): what the page's drawing of the rows asks for
  async details() {
    await open(LANG, 15); await tb.sleep(1200);
    const few = (l, n = 6) => l.filter((i) => i.i !== undefined).slice(0, n);
    const brief = (r) => r.none || (r.r && r.r.error ? r.r.error.message : { ms: r.ms, answered: (r.r.results || []).length, first: (r.r.results || [])[0] });
    const list = async (l, b, c) => { const r = await complete(at(l, b), c); return { r, items: r.r.result.items, id: r.r.result.lazyRequestId }; };
    await fact('some rows, and the same again', async () => { const a = await list(17, 'thing.', '.'); return { id: a.id, one: brief(await lazyOf(a.r, few(a.items))), two: brief(await lazyOf(a.r, few(a.items))) }; });
    await fact('two lists: the later one\'s details, then the earlier one\'s, then the later one\'s', async () => { const a = await list(17, 'thing.', '.'), b = await list(15, 'n = '); return { ids: [a.id, b.id], later: brief(await lazyOf(b.r, few(b.items))), earlier: brief(await lazyOf(a.r, few(a.items))), again: brief(await lazyOf(b.r, few(b.items))) }; });
    await fact('two lists: the earlier one\'s details first', async () => { const a = await list(17, 'thing.', '.'), b = await list(15, 'n = '); return { ids: [a.id, b.id], earlier: brief(await lazyOf(a.r, few(a.items))), later: brief(await lazyOf(b.r, few(b.items))) }; });
    await fact('a list, a hover, a definition and a signature help, and its details', async () => { const a = await list(17, 'thing.', '.'); await on('hover', at(15, 'AddT')); await on('definition', at(15, 'AddT')); await on('signatureHelp', at(15, 'AddTwo(')); return brief(await lazyOf(a.r, few(a.items))); });
    await fact('a list, an edit, and its details', async () => { const a = await list(17, 'thing.', '.'); await ev("editor.executeEdits('facts', [{ range: new monaco.Range(21, 1, 21, 1), text: ' ' }]); 0"); await tb.sleep(600); const r = brief(await lazyOf(a.r, few(a.items))); await ev('editor.getModel().undo(); 0'); await tb.sleep(600); return r; });
    for (const n of [50, 400, 5000]) await fact(`the details of ${n} rows, those with a number alone`, async () => { const b = await list(15, 'n = '); const rows = few(b.items, n); const r = await lazyOf(b.r, rows); const got = (r.r && r.r.results) || []; return { asked: rows.length, all: b.items.length, r: r.none || (r.r.error && r.r.error.message) || r.ms, answered: got.length, typed: got.filter((x) => x.type).length, placed: got.filter((x) => x.uri).length, noUri: got.filter((x) => !x.uri).slice(0, 3).map((x) => [b.items.find((i) => i.i === rows[x.x].i).l, x]), members: [...new Set(got.flatMap((x) => Object.keys(x)))], hover: !(await on('hover', at(15, 'AddT'))).none }; });
    await fact('the kinds and the rows without a number', async () => { const b = await list(17, '        '); const by = {}; for (const i of b.items) (by[i.t] ??= []).push(i.l); return { kinds: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, [v.length, v.slice(0, 3)]])), noNumber: b.items.filter((i) => i.i === undefined).map((i) => [i.l, i.t, i.p]).slice(0, 12), twice: (() => { const n = {}; for (const i of b.items) n[i.l] = (n[i.l] || 0) + 1; return Object.entries(n).filter(([, c]) => c > 1).slice(0, 8); })() }; });
    // the last: whether a row without a number is what takes the compiler down
    await fact('the details of a row without a number', async () => { const key = await ev('compilerPassKey'); const b = await list(17, '        '); const r = await lazyOf(b.r, b.items.filter((i) => i.i === undefined).slice(0, 1)); const alive = !(await on('hover', at(15, 'AddT'))).none; return { r: brief(r), alive, same: key === (await ev('compilerPassKey')) }; });
  },

  async state() {
    await open(LANG, 15); await tb.sleep(1500);
    await fact('at rest', () => ev('window.__pending()'));
    await fact('twenty requests at once', async () => { const r = await ev(`(async () => { const all = []; for (let i = 0; i < 20; i++) all.push(window.__ask('textDocument/hover', { textDocument: { uri: ${J(uri(LANG))} }, position: ${J(at(15, 'AddT'))} })); const during = window.__pending(); const r = await Promise.all(all); return { during, ms: r.map((x) => x.ms || x.none), after: window.__pending() }; })()`, true); return r; });
    await fact('an edit, and a hover and a completion sent in the same turn', async () => { const r = await ev(`(async () => { editor.executeEdits('facts', [{ range: new monaco.Range(15, 1, 15, 1), text: '        Dim fresh As Double\\n' }]); const q = { textDocument: { uri: ${J(uri(LANG))} } }; const h = window.__ask('textDocument/hover', { ...q, position: { line: 14, character: 14 } }); const c = window.__ask('textDocument/completion', { textDocument: { uri: ${J(LANG)}, version: openEditors.selectedEditorNode.fileNode.ideVersionId }, position: { line: 15, character: 12 }, context: {}, origCaretLine: 16, origCaretColumn: 13 }); const during = window.__pending(); const [hr, cr] = await Promise.all([h, c]); return { during, hover: hr, fresh: cr.r && cr.r.result ? cr.r.result.items.filter((i) => /^fresh$/i.test(i.l)) : cr, ms: cr.ms }; })()`, true); await tb.sleep(700); return { ...r, after: await ev('window.__pending()') }; });
    await fact('fast edits: what is never answered', async () => { await ev(`for (let i = 0; i < 12; i++) editor.executeEdits('facts', [{ range: new monaco.Range(16, 1, 16, 1), text: "' " + i + "\\n" }]); 0`); const during = await ev('window.__pending()'); await tb.sleep(2500); return { during, after: await ev('window.__pending()') }; });
    await ev('while (editor.getModel().canUndo()) editor.getModel().undo(); 0'); await tb.sleep(1500);
    const LIST = `(() => { const l = debugConsoleEntryIntellisenseList; return { shown: !!context.activeDebugConsoleIntellisense.value, lazy: l.lazyRequestId, rows: (l.dataNodesDATA || []).length, got: (l.dataNodesDATA || []).filter((x) => x.gotData).length }; })()`;
    await fact('a list a person has open, a completion of ours, and the list scrolled', async () => { await ev('editor.setPosition({ lineNumber: 15, column: 13 }); editor.focus(); 0'); await tb.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, modifiers: 2 }); await tb.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, modifiers: 2 }); await ev('0'); await tb.sleep(900); const open = await ev(LIST); const r = await complete(at(17, 'thing.'), '.'); await tb.sleep(200); const after = await ev(LIST); if (open.shown) for (let i = 0; i < 40; i++) await ev(`executeIdeCommand('tbIntellisense_SelectNext'); 0`); await tb.sleep(700); const scrolled = await ev(LIST); await ev(`executeIdeCommand('tbIntellisense_Cancel'); 0`).catch(() => 0); await tb.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await tb.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); return { open, ours: r.r && r.r.result && r.r.result.lazyRequestId, after, scrolled }; });
    await fact('the DEBUG CONSOLE\'s list', async () => { await ev('debugConsoleEntry.focus(); debugConsoleEntry.value = "? Lang"; debugConsoleEntry.setSelectionRange(6, 6); showIntellisenseNow(); 0'); const during = await ev('window.__pending()'); await tb.sleep(700); const r = { during, after: await ev('window.__pending()'), list: await ev(LIST) }; await ev('debugConsoleEntry.value = ""; 0'); return r; });
    await fact('a restart of the compiler: requests just before, during and after', async () => { const key = await ev('compilerPassKey'); const H = `window.__ask('textDocument/hover', { textDocument: { uri: ${J(uri(LANG))} }, position: ${J(at(15, 'AddT'))} })`; const before = ev(H, true); await ev(`executeIdeCommand('tbCompiler_Restart'); 0`); const b = await before; const during = []; const t = Date.now(); while (Date.now() - t < 6000) { const r = await ev(`(async () => { try { return await Promise.race([${H}, new Promise((ok) => setTimeout(() => ok({ none: 'none in 300 ms' }), 300))]); } catch (e) { return { threw: String(e.message) }; } })()`, true); const s = r.none || r.threw || (r.r && r.r.result ? 'answered' : J(r.r).slice(0, 120)); if (!during.length || during[during.length - 1][1] !== s) during.push([Date.now() - t, s]); await tb.sleep(100); } return { b: short(b, 300), during, newCompiler: key !== (await ev('compilerPassKey')), pending: await ev('window.__pending()') }; });
    await fact('at a breakpoint', async () => { await open(SRC + 'Startup.twin', 9).catch(() => 0); await tb.sleep(800); await tb.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'F5', code: 'F5', windowsVirtualKeyCode: 116 }); await tb.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F5', code: 'F5', windowsVirtualKeyCode: 116 }); const stopped = !!(await tb.poll(() => ev('!!context.atBreakpoint.value'), { timeout: 6000, interval: 100 })); const r = { stopped, hover: short(await on('hover', at(15, 'AddT')), 300), completion: seen(await complete(at(17, 'thing.'), '.'), 1), definition: short(await on('definition', at(15, 'AddT')), 300) }; if (stopped) await ev(`executeIdeCommand('tbDebug_Stop'); 0`); return r; });
  },
};

let failed = null;
try {
  await until('loaded project', `!!context.projectLoaded.value && !lockUICount && typeof debugSocket !== 'undefined' && !!debugSocket && debugSocket.isConnected`, 40000);
  await tb.ide.settled({ since: 0, timeout: 40000 });
  await ev(HOOK);
  await cases[p.case]();
} catch (e) {
  failed = `${where}: ${e.message}`;
}
await tb.writeFile('results.json', J({ facts, failed }, null, 2), 'utf8');
tb.exit(failed ? 1 : 0);
