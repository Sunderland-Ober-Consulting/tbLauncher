// What the plan of the automation channel's editor is to rest on (plan/BRIEF-editor.md), the IDE's side. Run by facts.mjs:
//   tblaunch ide <project> ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {case}. results.json under --out. A fact's log is what the page's editor did meanwhile, each with its ms since the
// step began: the cursor, the scroll, the focus, the model, the page's own reveals and decorations, and the language requests.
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
  const log = await ev('window.__log.slice(0, 120)');
  facts.push({ name, got, log });
  await tb.log(`facts: ${name}`);
}

const HOOK = `(() => {
  window.__log = []; window.__t0 = performance.now();
  const say = window.__say = (t) => { if (window.__log.length < 400) window.__log.push(Math.round(performance.now() - window.__t0) + ' ' + t); };
  const place = (q) => q ? q.lineNumber + ':' + q.column : 'none';
  editor.onDidChangeCursorPosition((e) => say('cursor ' + place(e.position) + ' by ' + (e.source || '?')));
  editor.onDidScrollChange((e) => { if (e.scrollTopChanged) say('scroll ' + Math.round(e.scrollTop)); });
  editor.onDidFocusEditorText(() => say('focus'));
  editor.onDidBlurEditorText(() => say('blur'));
  editor.onDidChangeModel(() => say('model'));
  editor.onDidChangeModelContent((e) => say('content version ' + e.versionId + ' alt ' + editor.getModel().getAlternativeVersionId() + (e.isUndoing ? ' undo' : '') + (e.isRedoing ? ' redo' : '')));
  for (const n of ['revealLineInEditor', 'parseDocumentDecorations']) { const f = window[n]; if (typeof f !== 'function') { say(n + ' is no global'); continue; } window[n] = function (...a) { say(n + (n === 'revealLineInEditor' ? ' ' + a.slice(0, 3).join(',') : ' version ' + a[2])); return f.apply(this, a); }; }
  const proto = Object.getPrototypeOf(lspSocket);
  const request = proto.request;
  proto.request = function (method, params, then) { const n = method.replace('textDocument/', ''); const t = performance.now(); say('ask ' + n); return request.call(this, method, params, function (r) { say('answer ' + n + ' after ' + Math.round(performance.now() - t)); return then && then.apply(this, arguments); }); };
  window.__state = () => {
    const n = openEditors.selectedEditorNode; const m = editor.getModel(); const at = editor.getPosition(); const v = editor.getVisibleRanges();
    return { type: n ? n.type : null, file: n && n.fileNode && n.fileNode.getFullPath ? n.fileNode.getFullPath() : null, at: place(at), line: m && at ? m.getLineContent(at.lineNumber) : null, focused: editor.hasTextFocus(), top: Math.round(editor.getScrollTop()), seen: v.length ? v[0].startLineNumber + '-' + v[v.length - 1].endLineNumber : null, lines: m ? m.getLineCount() : 0, version: m ? m.getVersionId() : null, alt: m ? m.getAlternativeVersionId() : null, ide: n && n.fileNode ? n.fileNode.ideVersionId : null, pending: !!(n && n.fileNode && n.fileNode.pendingChangeConfirmation), awaiting: typeof awaitingDocumentDecorations === 'undefined' ? 'no global' : awaitingDocumentDecorations };
  };
  window.__open = (file, line, column) => new Promise((ok) => { const node = fs.tree.resolvePath('twinbasic:' + file); if (!node) { ok('no such file'); return; } setTimeout(() => ok('no answer in 5 s'), 5000); say('open asked'); openEditors.openFile(node, false, false, false, line, column, undefined, () => { say('open called back'); ok('open'); }); });
  window.__name = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/).join('.') : '');
  window.__rect = (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); };
  return 'hooked';
})()`;
const state = () => ev('window.__state()');
const open = (file, line, column) => ev(`window.__open(${J(file)}, ${line ?? 'undefined'}, ${column ?? 'undefined'})`, true);
const command = (id) => ev(`executeIdeCommand(${J(id)}); 0`);
const mouse = (type, x, y, more = {}) => tb.cdp('Input.dispatchMouseEvent', { type, x, y, ...more });
const letter = async (ch) => { const up = ch.toUpperCase(); const vk = up.charCodeAt(0); const shift = ch !== ch.toLowerCase(); await tb.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, code: /[a-z]/i.test(ch) ? 'Key' + up : '', text: ch, unmodifiedText: ch, windowsVirtualKeyCode: /[a-z0-9]/i.test(ch) ? vk : 0, modifiers: shift ? 8 : 0 }); await tb.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: ch, code: /[a-z]/i.test(ch) ? 'Key' + up : '', windowsVirtualKeyCode: /[a-z0-9]/i.test(ch) ? vk : 0 }); };
const type = async (text) => { for (const ch of text) await letter(ch); };
const key = async (name, vk) => { await tb.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: name, code: name, windowsVirtualKeyCode: vk }); await tb.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: vk }); };
const edit = (line, column, text, line2 = line, column2 = column) => ev(`editor.executeEdits('facts', [{ range: new monaco.Range(${line}, ${column}, ${line2}, ${column2}), text: ${J(text)} }]); 0`);
const quiet = 'window.__state().pending === false && window.__state().awaiting !== true';

const SRC = '/DebuggerFacts/Sources/';
const LONG = SRC + 'Long.twin';
const OTHER = SRC + 'Other.twin';
const MARKED = SRC + 'Marked.twin';

const cases = {
  // when the cursor of an open is final, and what moves it after
  async open() {
    await fact('a file opened for the first time at 300:5', async () => { const r = await open(LONG, 300, 5); const atOnce = await state(); await tb.sleep(2500); return { r, atOnce, later: await state() }; });
    await fact('the same at 100:9', async () => { const r = await open(LONG, 100, 9); const atOnce = await state(); await tb.sleep(1500); return { r, atOnce, later: await state() }; });
    await fact('another for the first time, with no line', async () => { const r = await open(OTHER); const atOnce = await state(); await tb.sleep(1500); return { r, atOnce, later: await state() }; });
    await fact('back to the first with no line', async () => { const r = await open(LONG); const atOnce = await state(); await tb.sleep(1500); return { r, atOnce, later: await state() }; });
    await fact('opened at 200:1, and the cursor put at 210:3 at once', async () => { await open(OTHER, 2, 1); await tb.sleep(1200); await open(LONG, 200, 1); await ev('editor.setPosition({ lineNumber: 210, column: 3 }); editor.focus(); 0'); const atOnce = await state(); await tb.sleep(1500); return { atOnce, later: await state() }; });
    await fact('the same, with the page\'s reveal time put back first', async () => { await open(OTHER, 2, 1); await tb.sleep(1200); await open(LONG, 220, 1); const isGlobal = await ev(`typeof revealedLineTime`); await ev('revealedLineTime = -1e9; editor.setPosition({ lineNumber: 230, column: 3 }); 0'); await tb.sleep(1500); return { isGlobal, later: await state() }; });
    await fact('opened at 240:1, and an edit at 245 within 300 ms: where its answer leaves the cursor', async () => { await open(LONG, 240, 1); await ev('editor.setPosition({ lineNumber: 245, column: 1 }); 0'); await edit(245, 1, "' "); await tb.sleep(1500); const r = await state(); await ev(`editor.getModel().undo(); 0`); await tb.sleep(500); return r; });
    await fact('the cursor set with the focus in the DEBUG CONSOLE', async () => { await ev('debugConsoleEntry.focus(); editor.setPosition({ lineNumber: 20, column: 5 }); 0'); const without = await state(); await ev('editor.focus(); 0'); return { without, focused: await state() }; });
    await fact('a file that is not there', () => open(SRC + 'Nope.twin'));
    await fact('what is no code: the kinds', async () => { const out = {}; for (const f of ['/DebuggerFacts/Settings', '/DebuggerFacts/Resources/picture.png', '/DebuggerFacts/Resources/words.txt', '/DebuggerFacts/Resources/readme.md']) { const r = await open(f); await tb.sleep(1200); const s = await state(); out[f] = { r, type: s.type, file: s.file }; } return out; });
    await fact('a line past the end, and a column past its line', async () => { await open(OTHER, 9999, 9999); await tb.sleep(900); return state(); });
  },

  // versions, undo and the compiler's answer to an edit
  async edit() {
    await open(LONG, 10, 1);
    await tb.sleep(1500);
    const v = async () => { const s = await state(); return { version: s.version, alt: s.alt, ide: s.ide, pending: s.pending, at: s.at }; };
    await fact('one edit', async () => { const before = await v(); await edit(10, 1, "' one\n"); const atOnce = await v(); await until('answer', quiet); return { before, atOnce, after: await v() }; });
    await fact('five edits at once', async () => { await ev(`for (let i = 0; i < 5; i++) editor.executeEdits('facts', [{ range: new monaco.Range(10, 1, 10, 1), text: "' " + i + "\\n" }]); 0`); const atOnce = await v(); await tb.sleep(20); await until('answer', quiet); return { atOnce, after: await v() }; });
    await fact('undo to the start, redo, and an edit after an undo', async () => { const a = await v(); await ev('editor.getModel().undo(); 0'); const undone = await v(); await ev('editor.getModel().redo(); 0'); const redone = await v(); await ev('editor.getModel().undo(); 0'); await edit(10, 1, "' branch\n"); const branched = await v(); return { a, undone, redone, branched, canUndo: await ev('editor.getModel().canUndo()'), canRedo: await ev('editor.getModel().canRedo()') }; });
    await fact('the whole text replaced, and undone', async () => { const a = await v(); const len = await ev('editor.getModel().getValueLength()'); await ev(`editor.executeEdits('facts', [{ range: editor.getModel().getFullModelRange(), text: 'Module LongModule\\r\\nEnd Module\\r\\n' }]); 0`); const b = await v(); await ev('editor.getModel().undo(); 0'); return { a, b, undone: await v(), sameLength: len === (await ev('editor.getModel().getValueLength()')) }; });
    await fact('two edits in one turn, and how many undos they take', async () => { const a = await v(); await ev(`editor.executeEdits('facts', [{ range: new monaco.Range(1, 1, 1, 1), text: "' x" }]); editor.executeEdits('facts', [{ range: new monaco.Range(1, 1, 1, 1), text: "' y" }]); 0`); const b = await v(); const seen = []; for (let i = 0; i < 3 && (await v()).alt !== a.alt; i++) { await ev('editor.getModel().undo(); 0'); seen.push((await v()).alt); } return { a, b, seen }; });
    await fact('the same with an undo stop pushed about each', async () => { const a = await v(); await ev(`for (const t of ["' x", "' y"]) { editor.pushUndoStop(); editor.executeEdits('facts', [{ range: new monaco.Range(1, 1, 1, 1), text: t }]); editor.pushUndoStop(); } 0`); const b = await v(); const seen = []; for (let i = 0; i < 3 && (await v()).alt !== a.alt; i++) { await ev('editor.getModel().undo(); 0'); seen.push((await v()).alt); } return { a, b, seen }; });
    await fact('the line ends of the text', () => ev(`({ eol: JSON.stringify(editor.getModel().getEOL()), crlf: (editor.getModel().getValue().match(/\\r\\n/g) || []).length, lf: (editor.getModel().getValue().match(/[^\\r]\\n/g) || []).length })`));
    await fact('an LF text put in', async () => { await edit(1, 1, "' a\n' b\n"); await tb.sleep(300); return ev(`({ crlf: (editor.getModel().getValue().match(/\\r\\n/g) || []).length, lf: (editor.getModel().getValue().match(/[^\\r]\\n/g) || []).length })`); });
    await fact('saved, then undone', async () => { const a = await v(); await command('tbProject_SaveAllChanges'); await tb.sleep(1500); const saved = await v(); await ev('editor.getModel().undo(); 0'); return { a, saved, undone: await v(), dirty: await ev('openEditors.isDirtyEditor(openEditors.selectedEditorNode)') }; });
    await fact('closed without saving, and opened again', async () => { const a = await v(); await ev('openEditors.closeFileNow(openEditors.selectedEditorNode, false); 0'); await tb.sleep(500); const text = await ev(`fs.tree.resolvePath('twinbasic:${LONG}').openEditorNode ? 'still open' : 'closed'`); await open(LONG, 5, 1); await tb.sleep(1200); return { a, text, again: await v() }; });
    await fact('an edit as the compiler restarts', async () => { await command('tbCompiler_Restart'); await tb.sleep(60); await edit(5, 1, "' r\n"); const atOnce = await v(); let ended = true; try { await until('answer', quiet, 15000); } catch (e) { ended = false; } await until('project', '!!context.projectLoaded.value && !lockUICount', 30000); await tb.sleep(1500); return { atOnce, ended, after: await v(), text: await ev('editor.getModel().getLineContent(5)') }; });
    await fact('a package\'s file, which is read-only', async () => { const f = await ev(`(() => { let out = null; const go = (n, d) => { for (const k of Object.keys(n.entries || {})) { const e = n.entries[k]; if (out) return; if (e.isFolder) go(e, d + 1); else if (/\\.twin$/.test(e.name) && /\\/Packages\\//.test(e.getFullPath())) out = e.getFullPath(); } }; go(fs.tree.rootFolder, 0); return out; })()`); if (!f) return { none: true }; const r = await open(f, 3, 1); await tb.sleep(1200); const a = await v(); const did = await ev(`editor.executeEdits('facts', [{ range: new monaco.Range(1, 1, 1, 1), text: 'x' }])`); return { file: f, r, readOnly: await ev('openEditors.selectedEditorNode.fileNode.readOnly'), did, a, b: await v() }; });
    await fact('what twenty letters cost: how often each thing changes', async () => { await open(OTHER, 4, 9); await tb.sleep(1200); await ev(`window.__n = { cursor: 0, content: 0, scroll: 0, layout: 0 }; editor.onDidChangeCursorSelection(() => window.__n.cursor++); editor.onDidChangeModelContent(() => window.__n.content++); editor.onDidScrollChange(() => window.__n.scroll++); 0`); const t = Date.now(); await type('abcdefghijklmnopqrst'); await tb.sleep(500); return { ms: Date.now() - t, n: await ev('window.__n'), stateCostMs: await ev('(() => { const t = performance.now(); for (let i = 0; i < 100; i++) window.__state(); return (performance.now() - t) / 100; })()') }; });
  },

  // what is drawn: decorations, places, the widgets, and the editor's own commands
  async drawn() {
    await open(MARKED, 3, 1);
    await tb.sleep(2500);
    const lines = `(() => { const m = editor.getModel(); return m.getAllDecorations().filter((d) => d.options.className || d.options.glyphMarginClassName || d.options.inlineClassName || d.options.linesDecorationsClassName).map((d) => [d.range.startLineNumber + (d.range.endLineNumber !== d.range.startLineNumber ? '-' + d.range.endLineNumber : ''), d.options.className || '', d.options.glyphMarginClassName || '', d.options.inlineClassName || '', d.options.linesDecorationsClassName || ''].join('|')); })()`;
    await fact('the decorations as opened', async () => ({ text: await ev('editor.getModel().getValue().split(/\\r?\\n/)'), decorations: await ev(lines), markers: await ev('monaco.editor.getModelMarkers({ resource: editor.getModel().uri }).map((m) => [m.startLineNumber, m.severity, m.message])') }));
    await fact('with a breakpoint, a bookmark and a fold', async () => { await ev('editor.focus(); toggleBreakpointAtLine(6); 0'); await ev('editor.setPosition({ lineNumber: 7, column: 5 }); 0'); await command('tbEditor_ToggleBookmark'); await ev('editor.setPosition({ lineNumber: 11, column: 1 }); 0'); await tb.sleep(300); await command('tbEditor_Fold'); await tb.sleep(700); return { decorations: await ev(lines), hidden: await ev(`(() => { const v = editor._getViewModel ? editor._getViewModel() : editor._modelData && editor._modelData.viewModel; return v && v.getHiddenAreas ? v.getHiddenAreas().map((r) => [r.startLineNumber, r.endLineNumber]) : 'no getHiddenAreas'; })()`), seen: await ev('editor.getVisibleRanges().map((r) => [r.startLineNumber, r.endLineNumber])'), folded: await ev(`editor.getScrolledVisiblePosition({ lineNumber: 12, column: 1 })`), unfoldedNext: await ev(`editor.getScrolledVisiblePosition({ lineNumber: 15, column: 1 })`) }; });
    await fact('the code that is left out by #If', () => ev(`({ inactive: [...document.querySelectorAll('.monaco-editor .view-line')].slice(0, 40).map((l) => [l.innerText.trim().slice(0, 30), [...new Set([...l.querySelectorAll('span span')].map((s) => s.className))].join(' ')]), folding: typeof cachedFoldingRangesRaw === 'undefined' ? null : JSON.stringify(cachedFoldingRangesRaw).slice(0, 600) })`));
    await fact('a breakpoint the program stands at', async () => { await open(OTHER, 4, 1); await tb.sleep(900); await ev('toggleBreakpointAtLine(4); 0'); await open(SRC + 'Startup.twin', 9, 9); await tb.sleep(600); return { set: true }; });
    await open(LONG, 100, 1);
    await tb.sleep(1200);
    const at = (l, c) => ev(`editor.getScrolledVisiblePosition({ lineNumber: ${l}, column: ${c} })`);
    await fact('places: in view, above, below, past the line, past the text', async () => ({ seen: (await state()).seen, inView: await at(100, 5), above: await at(1, 1), below: await at(400, 1), pastLine: await at(100, 500), pastText: await at(99999, 1), validated: await ev('editor.getModel().validatePosition({ lineNumber: 100, column: 500 })'), topForLine: await ev('[editor.getTopForPosition(1, 1), editor.getTopForPosition(400, 1), editor.getOffsetForColumn(400, 5)]') }));
    await fact('a line revealed at the top, in the middle, and one that is in view', async () => { const out = []; for (const how of ['editor.revealLineAtTop ? "has" : "no revealLineAtTop"', 'editor.setScrollTop(editor.getTopForLineNumber(300), 1); 0', 'editor.revealLineInCenter(200, 1); 0', 'editor.revealLineInCenterIfOutsideViewport(201, 1); 0', 'editor.revealLine(400); 0']) { const r = await ev(how); const now = await state(); await tb.sleep(400); out.push([how.slice(0, 50), r, now.seen, (await state()).seen, (await state()).at]); } return out; });
    const widgets = `(() => { const out = {}; const box = (e) => ({ what: window.__name(e).slice(0, 140), at: window.__rect(e), text: e.innerText.slice(0, 500), content: e.textContent.slice(0, 500) }); for (const [n, q] of [['hover', '.monaco-hover'], ['suggest', '.suggest-widget'], ['parameters', '.parameter-hints-widget'], ['error', '.errorWidget']]) out[n] = [...document.querySelectorAll('.monaco-editor ' + q)].map((e) => ({ ...box(e), shown: e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none', hiddenClass: /hidden/.test(e.className) })); return out; })()`;
    await fact('a hover over a name', async () => { await open(OTHER, 4, 9); await tb.sleep(1200); const q = await ev(`(() => { const v = editor.getScrolledVisiblePosition({ lineNumber: 4, column: 11 }); const r = editor.getDomNode().getBoundingClientRect(); return { x: r.x + v.left, y: r.y + v.top + v.height / 2 }; })()`); await mouse('mouseMoved', q.x - 40, q.y); await mouse('mouseMoved', q.x, q.y); const t = Date.now(); let ms = null; while (Date.now() - t < 4000 && ms === null) { if (await ev(`[...document.querySelectorAll('.monaco-editor .monaco-hover')].some((e) => e.getBoundingClientRect().height > 0 && e.innerText.trim())`)) ms = Date.now() - t; else await tb.sleep(50); } await tb.sleep(300); return { ms, w: (await ev(widgets)).hover, links: await ev(`[...document.querySelectorAll('.monaco-editor .monaco-hover a')].map((a) => [a.innerText, a.dataset.href || a.getAttribute('href')])`) }; });
    await fact('a completion list, by a name typed', async () => { await mouse('mouseMoved', 700, 20); await open(OTHER, 5, 9); await tb.sleep(1200); await ev(`editor.setPosition({ lineNumber: 5, column: 9 }); editor.executeEdits('facts', [{ range: new monaco.Range(5, 1, 5, 1), text: "        \\n" }]); editor.setPosition({ lineNumber: 5, column: 9 }); editor.focus(); 0`); await tb.sleep(500); await type('tw'); const t = Date.now(); let ms = null; while (Date.now() - t < 5000 && ms === null) { if (await ev(`[...document.querySelectorAll('.suggest-widget .monaco-list-row')].length > 0 && document.querySelector('.suggest-widget').getBoundingClientRect().height > 0`)) ms = Date.now() - t; else await tb.sleep(50); } await tb.sleep(500); return { ms, w: (await ev(widgets)).suggest, model: await ev(`(() => { const c = editor.getContribution('editor.contrib.suggestController'); const w = c && c.widget && c.widget.value; const l = w && w._list; const m = w && w._completionModel; return { has: !!w, list: !!l, length: l && l.length, focus: l && l.getFocus && l.getFocus(), items: m && m.items ? m.items.slice(0, 8).map((i) => ({ label: typeof i.completion.label === 'string' ? i.completion.label : i.completion.label.label, more: typeof i.completion.label === 'object' ? i.completion.label : undefined, kind: i.completion.kind, detail: i.completion.detail, insert: i.completion.insertText })) : null, all: m && m.items ? m.items.length : null }; })()`), kinds: await ev('Object.fromEntries(Object.entries(monaco.languages.CompletionItemKind).filter((k) => isNaN(k[0])))') }; });
    await fact('Escape, and a call typed: the help on its parameters', async () => { await key('Escape', 27); await tb.sleep(200); await type(' = Outer'); await type('('); await tb.sleep(1800); const w = await ev(widgets); const r = { suggest: w.suggest, parameters: w.parameters, hover: w.hover, line: (await state()).line }; await key('Escape', 27); return r; });
    await fact('the editor\'s own commands', () => ev(`(() => { const a = editor.getSupportedActions(); const r = { actions: a.length, some: a.slice(0, 12).map((x) => x.id + ': ' + x.label), foreign: a.filter((x) => !/^(editor|vs\\.editor)/.test(x.id)).length }; const s = editor._commandService; r.service = s ? Object.keys(s).slice(0, 8) : 'none'; r.require = typeof window.require; for (const id of ['tbia.noSuchCommand', 'editor.action.selectAll', 'cursorDown']) { try { editor.trigger('facts', id, null); r[id] = 'no word'; } catch (e) { r[id] = 'threw ' + e.message; } } try { const c = window.require('vs/platform/commands/common/commands').CommandsRegistry; r.registry = [...c.getCommands().keys()].length; r.hasDown = !!c.getCommand('cursorDown'); r.hasNope = !!c.getCommand('tbia.noSuchCommand'); } catch (e) { r.registry = 'no: ' + e.message; } return r; })()`));
  },

  // the tabs, and what closing one brings
  async tabs() {
    const tabs = `[...document.querySelectorAll('#codePanelTabs .tabItem')].map((t) => ({ name: window.__name(t), text: t.innerText.trim(), at: window.__rect(t), file: t.editorNode && t.editorNode.fileNode.getFullPath(), selected: t.classList.contains('tabItemSelected'), dirty: openEditors.isDirtyEditor(t.editorNode), parts: [...t.children].map((c) => [window.__name(c), window.__rect(c)]) }))`;
    const now = async () => ({ tabs: await ev(tabs), closed: await ev('g_RecentlyClosedTabs') });
    await fact('a tab as its file is asked for, and after', async () => { await ev(`window.__seen = []; new MutationObserver(() => window.__seen.push([Math.round(performance.now() - window.__t0), ...[...document.querySelectorAll('#codePanelTabs .tabItem')].map((t) => window.__name(t) + ' [' + [...t.children].map((c) => window.__name(c)).join(' ') + ']')])).observe(document.getElementById('codePanelTabs'), { childList: true, subtree: true, attributes: true }); 0`); await open(LONG, 5, 1); await tb.sleep(1200); return { seen: await ev('window.__seen.slice(0, 20)'), ...(await now()) }; });
    await open(OTHER, 2, 1); await tb.sleep(800); await open(MARKED, 2, 1); await tb.sleep(800);
    await fact('three tabs, one edited', async () => { await edit(1, 1, "' e\n"); await tb.sleep(500); return now(); });
    await fact('a clean one closed', async () => { await ev(`openEditors.closeFile([...document.querySelectorAll('#codePanelTabs .tabItem')][0].editorNode); 0`); await tb.sleep(500); return { ...(await now()), state: await state() }; });
    await fact('the edited one closed: a box', async () => { await ev('openEditors.closeFile(openEditors.selectedEditorNode); 0'); await tb.sleep(500); const box = await ev(`modalDialogs.map((d) => d.innerText.trim().slice(0, 200))`); await ev(`[...modalDialogs[modalDialogs.length - 1].querySelectorAll('.msgBoxButton')].find((b) => /cancel/i.test(b.innerText)).click(); 0`); await tb.sleep(300); return { box, ...(await now()) }; });
    await fact('it closed by the page\'s own call with no question', async () => { await ev('openEditors.closeFileNow(openEditors.selectedEditorNode, false); 0'); await tb.sleep(500); return { ...(await now()), state: await state() }; });
    await fact('the last one closed', async () => { await ev('openEditors.closeFileNow(openEditors.selectedEditorNode, false); 0'); await tb.sleep(500); return { ...(await now()), state: await state() }; });
    await fact('a preview tab, as one press in the project tree gives', async () => { await ev(`window.__p = null; const n = fs.tree.resolvePath('twinbasic:${OTHER}'); openEditors.openFile(n, true, false, false, undefined, undefined, undefined, undefined, undefined, true); 0`); await tb.sleep(1200); return { ...(await now()), state: await state() }; });
  },

  // a designer's file: when it takes input, and what the page has of it
  async designer() {
    const list = await ev(`(() => { const out = []; const go = (n) => { for (const k of Object.keys(n.entries || {})) { const e = n.entries[k]; if (e.isFolder) go(e); else if (/\\.(tbform|tbcontrol)$/.test(e.name)) out.push(e.getFullPath()); } }; go(fs.tree.rootFolder); return out; })()`);
    const form = list.find((f) => /tbform$/.test(f));
    const seen = `(() => { const n = openEditors.selectedEditorNode; const g = n && n.domContainer && n.domContainer.globalVars; return { type: n && n.type, file: n && n.fileNode.getFullPath(), dom: !!(n && n.domContainer), controls: g && g.designer ? g.designer.children.length : null, keys: g ? Object.keys(g).length : 0, overlay: g && g.resyncOverlay ? getComputedStyle(g.resyncOverlay).visibility : null, images: g && g.designer ? g.designer.querySelectorAll('img, canvas').length : null, lock: lockUICount, active: document.activeElement ? window.__name(document.activeElement).slice(0, 60) : null }; })()`;
    await fact('a form opened', async () => { const r = await open(form); const steps = []; let last = ''; const t = Date.now(); while (Date.now() - t < 5000) { const s = await ev(seen); const j = J(s); if (j !== last) { steps.push([Date.now() - t, s]); last = j; } await tb.sleep(60); } return { list, r, steps: steps.slice(0, 25) }; });
    await fact('the same again after a code file', async () => { await open(form.replace(/tbform$/, 'twin'), 3, 1); await tb.sleep(1500); const code = await state(); const r = await open(form); const atOnce = await ev(seen); await tb.sleep(1500); return { code: { type: code.type, file: code.file }, r, atOnce, later: await ev(seen) }; });
  },
};

let failed = null;
try {
  await until('loaded project', `!!context.projectLoaded.value && !lockUICount && typeof lspSocket !== 'undefined' && !!lspSocket && lspSocket.isConnected`, 40000);
  await tb.ide.settled({ since: 0, timeout: 40000 });
  await ev(HOOK);
  await cases[p.case]();
} catch (e) {
  failed = `${where}: ${e.message}`;
}
await tb.writeFile('results.json', J({ facts, failed }, null, 2), 'utf8');
tb.exit(failed ? 1 : 0);
