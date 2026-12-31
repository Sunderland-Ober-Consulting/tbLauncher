// What contract 80's plan rests on, the IDE's side: the page's elements and what input does to them. Run by facts.mjs:
//   tblaunch ide <project> ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {case}. results.json under --out. A fact's log is the page's events meanwhile, in order, each with
// its ms since the step began; its calls are the DevTools input calls made, each with the ms it was sent and answered at.
const p = JSON.parse(await tb.readFile(tb.readDirs[0] + '/params.json', 'utf8'));
const LIMIT = 20000;
const J = JSON.stringify;
const facts = [];
let where = 'the start';
let calls = [];
let began = 0;
async function until(what, expression, ms = LIMIT) {
  const r = await tb.poll(() => tb.evaluate(expression).catch(() => null), { timeout: ms, interval: 100 });
  if (!r) throw new Error(`no ${what} in ${ms} ms`);
}
// a step whose end may never come: whether it did is the fact
const comes = async (expression, ms) => !!(await tb.poll(() => tb.evaluate(expression).catch(() => null), { timeout: ms, interval: 100 }));
async function fact(name, act) {
  where = name;
  calls = [];
  began = Date.now();
  await tb.evaluate(`window.__log = []; window.__log0 = ${began}; 0`);
  let got;
  // a step that throws is a fact of its own, and the next steps are still taken
  try { got = await act(); } catch (e) { got = { threw: String(e.message || e) }; }
  const log = await tb.evaluate('window.__log');
  facts.push({ name, got: { ...(got && typeof got === 'object' && !Array.isArray(got) ? got : { got }), ...(calls.length ? { calls } : {}), log } });
  await tb.log(`facts: ${name}`);
}

const FOLDER = '/DebuggerFacts/Sources/';
const LONG = FOLDER + 'Long.twin';
const OTHER = FOLDER + 'Other.twin';
const STARTUP = FOLDER + 'Startup.twin';

const HOOK = `(() => {
  window.__marker = 'the page as it was loaded';
  window.__log = []; window.__log0 = Date.now();
  const say = (t) => { if (window.__log.length < 250) window.__log.push((Date.now() - window.__log0) + ' ' + t); };
  const cls = (e) => (typeof e.className === 'string' ? e.className : '').trim().split(/\\s+/).filter(Boolean).slice(0, 3).join('.');
  const name = (e) => !e ? 'nothing' : e === window ? 'window' : e === document ? 'document' : (e.tagName || '?').toLowerCase() + (e.id ? '#' + e.id : '') + (cls(e) ? '.' + cls(e) : '');
  const kids = (e) => [...(e.shadowRoot ? e.shadowRoot.children : []), ...e.children];
  const own = (e) => { if (/^(STYLE|SCRIPT)$/.test(e.tagName)) return ''; let s = ''; for (const n of e.childNodes) if (n.nodeType === 3) s += n.data; return s.trim(); };
  const up = (e) => e.parentElement || (e.getRootNode() && e.getRootNode().host) || null;
  const rect = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.x < innerWidth && r.y < innerHeight && getComputedStyle(e).visibility !== 'hidden'; };
  // every element, each before its children, through the shadow roots
  const walk = () => { const out = []; const go = (e, d) => { out.push([e, d]); for (const k of kids(e)) go(k, d + 1); }; go(document.body, 0); return out; };
  const active = () => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; };
  const at = (x, y) => { let e = document.elementFromPoint(x, y); while (e && e.shadowRoot) { const i = e.shadowRoot.elementFromPoint(x, y); if (!i || i === e) break; e = i; } return e; };
  // an element that a model of the IDE would have: it shows a text of its own, runs a command, takes input, or has an id
  const inEditor = (e) => !!e.closest('.monaco-editor');
  const wanted = (e) => !inEditor(e) && !!(e.id || e.boundCommand || own(e) || /^(INPUT|TEXTAREA|SELECT|BUTTON|CANVAS|IFRAME|IMG)$/.test(e.tagName) || e.onclick || e.onmousedown || e.onpointerdown);
  // a row of the project tree, not the editor's tab of the same name
  const row = (t) => { for (const [e] of walk()) if (e.classList.contains('itemNode') && own(e) === t && shown(e)) return e; return null; };

  // the project tree's file rows that a person sees, other than the active tab's file; and the one the churn follows by its text
  const rowsShown = () => walk().map((x) => x[0]).filter((e) => { if (!e.classList.contains('itemNode') || !/\\.twin$/.test(own(e)) || !shown(e)) return false; const r = e.getBoundingClientRect(); return e.contains(at(r.x + Math.min(20, r.width / 2), r.y + r.height / 2)); });
  const activeName = () => { const t = document.querySelector('.tabItemSelected .tabItemText'); return t ? t.textContent.trim() : ''; };
  let followed = '';
  window.__free = () => rowsShown().filter((e) => own(e) !== activeName());
  window.__follow = () => { const e = window.__free()[0]; followed = e ? own(e) : ''; return followed; };

  Object.assign(window, { __name: name, __walk: walk, __own: own, __at: at, __rect: rect, __shown: shown, __up: up, __row: row, __active: () => name(active()) });

  window.__counts = () => {
    const all = walk().map((x) => x[0]);
    const n = (f) => all.filter(f).length;
    const ids = {}; for (const e of all) if (e.id) ids[e.id] = (ids[e.id] || 0) + 1;
    return { elements: all.length, deepest: Math.max(...walk().map((x) => x[1])), inEditor: n(inEditor), wanted: n(wanted), wantedShown: n((e) => wanted(e) && shown(e)), withId: Object.keys(ids).length,
      idTwice: Object.entries(ids).filter((x) => x[1] > 1).map((x) => x[0] + ' x' + x[1]).slice(0, 12), withCommand: n((e) => e.boundCommand), commandList: typeof boundCommandIcons === 'undefined' ? null : boundCommandIcons.length,
      shadowRoots: all.filter((e) => e.shadowRoot).map(name), iframes: all.filter((e) => e.tagName === 'IFRAME').map(name), canvases: all.filter((e) => e.tagName === 'CANVAS').map((e) => name(e) + (shown(e) ? ' shown' : '')),
      draggable: n((e) => e.draggable && e.tagName !== 'IMG' && e.tagName !== 'A') };
  };
  // what one reading of the tree costs the page, part by part
  window.__cost = () => {
    const t0 = performance.now(); const all = walk().map((x) => x[0]);
    const t1 = performance.now(); const rects = all.map(rect);
    const t2 = performance.now(); const styles = all.map((e) => getComputedStyle(e).visibility);
    const t3 = performance.now(); const few = all.filter(wanted);
    const t4 = performance.now(); const json = JSON.stringify(few.map((e, i) => ({ h: i, id: e.id, c: cls(e), t: own(e), k: e.boundCommand, b: rect(e) })));
    const t5 = performance.now(); const r = (v) => Math.round(v * 10) / 10;
    return { walk: r(t1 - t0), rects: r(t2 - t1), styles: r(t3 - t2), pick: r(t4 - t3), json: r(t5 - t4), bytes: json.length, kept: rects.length === styles.length };
  };
  // over a grid of points: what the browser hits, and what a copy of the rectangles alone would say
  window.__grid = (nx, ny) => {
    const all = walk().map((x) => x[0]).filter((e) => getComputedStyle(e).pointerEvents !== 'none' && shown(e)).map((e) => [e, rect(e)]);
    const pts = []; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) pts.push([Math.round((i + 0.5) * innerWidth / nx), Math.round((j + 0.5) * innerHeight / ny)]);
    const t0 = performance.now(); const hits = pts.map(([x, y]) => at(x, y)); const ms = performance.now() - t0;
    const inside = (a, b) => { for (let e = b; e; e = up(e)) if (e === a) return true; return false; };
    const r = { points: pts.length, msAll: Math.round(ms * 100) / 100, same: 0, inIt: 0, holdsIt: 0, other: 0, examples: [] };
    pts.forEach(([x, y], i) => {
      let g = null; for (const [e, b] of all) if (x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h) g = e;
      const h = hits[i];
      if (g === h) r.same++; else if (g && h && inside(h, g)) r.inIt++; else if (g && h && inside(g, h)) r.holdsIt++; else { r.other++; if (r.examples.length < 6) r.examples.push([x, y, 'hit ' + name(h), 'copy ' + name(g)]); }
    });
    return r;
  };
  window.__commands = () => boundCommandIcons.map((e) => [name(e), e.boundCommand, e.contextAwareBoundCommand || null, shown(e)]);
  window.__texts = () => walk().map((x) => x[0]).filter((e) => !inEditor(e) && own(e) && shown(e)).map((e) => name(e) + ' ' + JSON.stringify(own(e).slice(0, 40)));

  // whether an element stays the same object
  const ids = new WeakMap(); let next = 1;
  const idOf = (e) => { if (!e) return 0; if (!ids.has(e)) ids.set(e, next++); return ids.get(e); };
  const spots = () => ({ build: document.getElementById('buildIcon'), tab: document.querySelector('.tabItem'), lineCol: document.getElementById('statusLineCol'), tree: row(followed), console: debugConsoleEntry, editor: document.querySelector('.monaco-editor'), editorInput: document.querySelector('.monaco-editor textarea'), line: document.querySelector('.monaco-editor .view-line') });
  let watch = null;
  window.__watch = () => {
    const held = spots(); const was = Object.fromEntries(Object.entries(held).map(([k, e]) => [k, idOf(e)]));
    const w = { records: 0, added: 0, removed: 0, attributes: 0, texts: 0, outside: 0, turns: 0, busiest: 0, by: {}, t0: performance.now(), held, was };
    const take = (rs) => {
      let n = 0;
      for (const r of rs) {
        w.records++; n++;
        const e = r.target.nodeType === 1 ? r.target : r.target.parentElement;
        if (r.type === 'childList') { w.added += r.addedNodes.length; w.removed += r.removedNodes.length; } else if (r.type === 'attributes') w.attributes++; else w.texts++;
        if (e && !inEditor(e)) { w.outside++; const k = name(e) + ' ' + r.type + (r.attributeName ? ':' + r.attributeName : ''); w.by[k] = (w.by[k] || 0) + 1; }
      }
      w.turns++; w.busiest = Math.max(w.busiest, n);
    };
    w.o = new MutationObserver(take); w.take = take;
    const what = { subtree: true, childList: true, attributes: true, characterData: true };
    w.o.observe(document.body, what);
    for (const [e] of walk()) if (e.shadowRoot) w.o.observe(e.shadowRoot, what);
    watch = w; return 0;
  };
  window.__watched = () => {
    const w = watch; w.take(w.o.takeRecords()); w.o.disconnect(); const now = spots();
    const kept = {}; for (const k of Object.keys(now)) kept[k] = !w.was[k] ? 'was not there' : idOf(now[k]) === w.was[k] ? 'same' : (now[k] ? 'another' : 'none') + (w.held[k].isConnected ? ', the old one still in the page' : ', the old one gone');
    return { ms: Math.round(performance.now() - w.t0), records: w.records, added: w.added, removed: w.removed, attributes: w.attributes, texts: w.texts, outsideTheEditor: w.outside, turns: w.turns, busiestTurn: w.busiest, kept,
      most: Object.entries(w.by).sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[1] + ' ' + x[0]) };
  };

  const of = (e) => e.composedPath && e.composedPath()[0] || e.target;
  for (const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'dragstart', 'dragenter', 'dragend', 'drop', 'pointercancel', 'gotpointercapture'])
    window.addEventListener(t, (e) => say(t + ' ' + name(of(e)) + ' ' + Math.round(e.clientX) + ',' + Math.round(e.clientY) + (e.detail ? ' x' + e.detail : '') + (e.isTrusted ? '' : ' UNTRUSTED')), true);
  window.addEventListener('wheel', (e) => say('wheel ' + e.deltaY + ' ' + name(of(e))), { capture: true, passive: true });
  for (const t of ['keydown', 'keyup']) window.addEventListener(t, (e) => { const s = [e.ctrlKey && 'ctrl', e.shiftKey && 'shift', e.altKey && 'alt'].filter(Boolean).join('+'); say(t + ' ' + e.key + '/' + e.code + ' ' + s + ' at ' + name(of(e)) + (e.isTrusted ? '' : ' UNTRUSTED')); }, true);
  window.addEventListener('input', (e) => say('input ' + name(of(e))), true);
  for (const t of ['focusin', 'focusout']) window.addEventListener(t, (e) => say(t + ' ' + name(of(e))), true);
  for (const t of ['focus', 'blur']) window.addEventListener(t, (e) => { if (e.target === window) say('the window: ' + t); });
  document.addEventListener('visibilitychange', () => say('visibility ' + document.visibilityState));
  return 'hooked';
})()`;

const FOCUS = `({ hasFocus: document.hasFocus(), visibility: document.visibilityState, active: window.__active(), editorText: typeof editor === 'undefined' || !editor ? null : editor.hasTextFocus() })`;
const focus = () => tb.evaluate(FOCUS);
const CURSOR = `(() => { const p = editor.getPosition(); const n = openEditors.selectedEditorNode; return { file: n && n.fileNode && n.fileNode.getFullPath ? n.fileNode.getFullPath() : null, line: p && p.lineNumber, column: p && p.column, text: p && editor.getModel().getLineContent(p.lineNumber) }; })()`;
const cursor = () => tb.evaluate(CURSOR);

// one DevTools call, with when it was sent and answered; one with no answer in 5 s is a fact, and is left behind
async function send(method, params) {
  const t0 = Date.now();
  let how = 'answered';
  await Promise.race([
    tb.cdp(method, params).catch((e) => { how = `failed: ${e.message}`; }),
    tb.sleep(5000).then(() => { if (how === 'answered') how = 'NOT ANSWERED in 5 s'; }),
  ].map((x, i) => (i === 0 ? x.then(() => { if (how.startsWith('NOT')) how = 'answered late'; }) : x)));
  calls.push(`${params.type || method}${params.key ? ' ' + params.key : ''}: ${t0 - began} to ${Date.now() - began}${how === 'answered' ? '' : ' ' + how}`);
  return how;
}
const BUTTONS = { left: 1, right: 2, middle: 4 };
const mouse = (type, x, y, more = {}) => send('Input.dispatchMouseEvent', { type, x, y, ...more });
async function click(x, y, { button = 'left', count = 1 } = {}) {
  await mouse('mouseMoved', x, y);
  await mouse('mousePressed', x, y, { button, buttons: BUTTONS[button], clickCount: count });
  await mouse('mouseReleased', x, y, { button, buttons: 0, clickCount: count });
}
const MODS = [['ctrl', 'Control', 'ControlLeft', 17, 2], ['shift', 'Shift', 'ShiftLeft', 16, 8], ['alt', 'Alt', 'AltLeft', 18, 1]];
async function key(name, code, vk, mods = {}, { hold = 0 } = {}) {
  let bits = 0;
  const one = (type, k, c, v, extra = {}) => send('Input.dispatchKeyEvent', { type, key: k, code: c, windowsVirtualKeyCode: v, nativeVirtualKeyCode: v, modifiers: bits, ...extra });
  const held = MODS.filter((m) => mods[m[0]]);
  for (const [, k, c, v, b] of held) { bits |= b; await one('rawKeyDown', k, c, v); }
  const text = name.length === 1 && !mods.ctrl && !mods.alt ? { text: name, unmodifiedText: name } : null;
  await one(text ? 'keyDown' : 'rawKeyDown', name, code, vk, text || {});
  if (hold) await tb.sleep(hold);
  await one('keyUp', name, code, vk);
  for (const [, k, c, v, b] of held.slice().reverse()) { bits &= ~b; await one('keyUp', k, c, v); }
}
const letter = (ch, mods, o) => key(ch, 'Key' + ch.toUpperCase(), ch.toUpperCase().charCodeAt(0), mods, o);
const centreOf = (expression) => tb.evaluate(`(() => { const e = ${expression}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: Math.round(r.width), h: Math.round(r.height), what: window.__name(e) }; })()`);
const lineAt = (line, column) => tb.evaluate(`(() => { const v = editor.getScrolledVisiblePosition({ lineNumber: ${line}, column: ${column} }); const r = editor.getDomNode().getBoundingClientRect(); return v && { x: Math.round(r.x + v.left + 2), y: Math.round(r.y + v.top + v.height / 2) }; })()`);
const EDITOR = `document.querySelector('.monaco-editor .view-lines')`;
const ROW = `window.__free()[0]`;
const rows = () => tb.evaluate(`(() => { const all = [...document.querySelectorAll('.itemNode')].filter((e) => /\\.twin$/.test(window.__own(e))); const seen = window.__free().map((e) => window.__own(e)); return { inThePage: all.length, seen: seen.length, first: seen[0], last: seen[seen.length - 1] }; })()`);
// where the pointer goes to scroll the tree: the row's place, whatever is there later
let treeAt = null;
const MENU = `(() => { const e = document.getElementById('contextMenu'); return !!e && e.children.length > 0 && window.__shown(e); })()`;
const command = (id) => tb.evaluate(`executeIdeCommand(${J(id)}, true); 0`);
const same = () => tb.evaluate(`window.__marker || 'the page was loaded again'`).catch((e) => `no answer: ${e.message}`);
const breakpoints = () => tb.evaluate(`currentBreakpointDecorations.map((d) => { const r = editor.getModel().getDecorationRange(d); return r ? r.startLineNumber : null; })`);
const need = async (what, expression) => { const c = await centreOf(expression); if (!c) throw new Error(`no ${what} in the page`); return c; };

const cases = {
  // how big the tree is, what reading it costs, and whether a copy of it could answer a hit test
  async tree() {
    const read = async () => { const counts = await tb.evaluate('window.__counts()'); const cost = []; for (let i = 0; i < 4; i++) { cost.push(await tb.evaluate('window.__cost()')); await tb.sleep(100); } return { counts, cost, grid: await tb.evaluate('window.__grid(40, 25)') }; };
    await fact('the project open, no file', read);
    await tb.ide.openFile(LONG, { line: 300, column: 1 });
    await fact('a file open', read);
    await fact('the elements that carry a command', async () => ({ list: await tb.evaluate('window.__commands()') }));
    await fact('the texts shown outside the editor', async () => ({ list: await tb.evaluate('window.__texts()') }));
    await fact('the File menu open', async () => { await tb.ide.menu('File'); const r = await read(); const items = await tb.evaluate(`[...document.querySelectorAll('#contextMenu > *')].slice(0, 5).map((e) => ({ what: window.__name(e), keys: Object.keys(e).slice(0, 12), command: e.boundCommand || null }))`); await tb.ide.closeMenus(); return { ...r, items }; });
    await fact('the project settings open', async () => { await command('tbProject_ShowSettings').catch(() => {}); await tb.sleep(1500); return read(); });
  },

  // what changes in the page, and whether an element stays the same object
  async churn() {
    await tb.ide.openFile(LONG, { line: 20, column: 1 });
    await tb.sleep(1500);
    const watched = (name, act, after = 1200) => fact(name, async () => { const following = await tb.evaluate('window.__follow()'); await tb.evaluate('window.__watch()'); let threw, more; try { more = await act(); } catch (e) { threw = String(e.message); } await tb.sleep(after); return { following, ...(threw ? { threw } : {}), ...(more && typeof more === 'object' ? more : {}), ...(await tb.evaluate('window.__watched()')) }; });
    await watched('nothing done for 3 s', async () => {}, 3000);
    await watched('the pointer over the Build icon', async () => { const b = await need('Build icon', `document.getElementById('buildIcon')`); await mouse('mouseMoved', b.x, b.y); });
    await watched('ten characters typed in the editor, then the compile', async () => { await tb.evaluate('editor.setPosition({ lineNumber: 21, column: 1 }); editor.focus(); 0'); for (const ch of "'abcdefghi") await (ch === "'" ? key("'", 'Quote', 222) : letter(ch)); }, 3000);
    await watched('the editor scrolled by the wheel', async () => { const e = await need('editor', `document.querySelector('.monaco-editor')`); for (let i = 0; i < 5; i++) await mouse('mouseWheel', e.x, e.y, { deltaX: 0, deltaY: 300 }); });
    await watched('the project tree scrolled by the wheel', async () => { treeAt = await need('row', ROW); const before = await rows(); for (let i = 0; i < 5; i++) await mouse('mouseWheel', treeAt.x, treeAt.y, { deltaX: 0, deltaY: -300 }); await tb.sleep(500); return { before, after: await rows() }; });
    await watched('and back', async () => { for (let i = 0; i < 12; i++) await mouse('mouseWheel', treeAt.x, treeAt.y, { deltaX: 0, deltaY: 300 }); await tb.sleep(500); return { after: await rows() }; });
    await watched('another file opened', () => tb.ide.openFile(OTHER, { line: 2, column: 1 }));
    await watched('a menu opened and closed', async () => { await tb.ide.menu('File'); await tb.ide.closeMenus(); });
    await watched('the theme switched', async () => { await tb.ide.theme((await tb.ide.theme()) === 'dark' ? 'light' : 'dark'); });
    await watched('the compiler restarted', async () => { const before = await tb.evaluate('compilerPassKey'); await command('tbCompiler_Restart'); await until('new compiler', `compilerPassKey !== ${J(before)} && !!context.projectLoaded.value && !lockUICount`); }, 3000);
  },

  // input through the DevTools protocol, on a window that is on no visible desktop
  async input() {
    await fact('the page before any input', async () => ({ ...(await focus()), framesInASecond: await tb.evaluate(`new Promise((done) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t < 1000) requestAnimationFrame(f); else done(n); }; requestAnimationFrame(f); setTimeout(() => done('none, or fewer than wanted: ' + n), 3000); })`, { awaitPromise: true }) }));
    await tb.ide.openFile(LONG, { line: 20, column: 1 });
    await fact('a press in the DEBUG CONSOLE\'s entry', async () => { const e = await need('entry', 'debugConsoleEntry'); await click(e.x, e.y); return { aimedAt: e, ...(await focus()) }; });
    await fact('a press in the editor, on line 22', async () => { const e = await lineAt(22, 6); await click(e.x, e.y); return { aimedAt: e, ...(await focus()), at: await cursor() }; });
    await fact('two letters and a capital typed there', async () => { await letter('a'); await letter('b'); await letter('C', { shift: true }); await tb.sleep(300); return cursor(); });
    await fact('a double click as two presses, counted 1 and 2', async () => { const e = await lineAt(24, 11); await click(e.x, e.y); await click(e.x, e.y, { count: 2 }); return { selected: await tb.evaluate('editor.getModel().getValueInRange(editor.getSelection())') }; });
    await fact('a double click as one press that carries 2', async () => { const f = await lineAt(28, 1); await click(f.x, f.y); await tb.sleep(700); const e = await lineAt(24, 11); await click(e.x, e.y, { count: 2 }); return { selected: await tb.evaluate('editor.getModel().getValueInRange(editor.getSelection())') }; });
    await fact('the same, a press at that place 700 ms before', async () => { const e = await lineAt(24, 11); await click(e.x, e.y); await tb.sleep(700); await click(e.x, e.y, { count: 2 }); return { selected: await tb.evaluate('editor.getModel().getValueInRange(editor.getSelection())') }; });
    await fact('F9, a shortcut of the IDE\'s', async () => { const before = await breakpoints(); await key('F9', 'F9', 120); await tb.sleep(500); return { before, after: await breakpoints() }; });
    await fact('F9 held for 700 ms', async () => { const before = await breakpoints(); await key('F9', 'F9', 120, {}, { hold: 700 }); await tb.sleep(500); return { before, after: await breakpoints() }; });
    await fact('Ctrl+F, the IDE\'s and the browser\'s', async () => { await letter('f', { ctrl: true }); await tb.sleep(700); return { ...(await focus()), page: await same() }; });
    await fact('Escape after it', async () => { await key('Escape', 'Escape', 27); await tb.sleep(300); return focus(); });
    await fact('the pointer over the Save icon, and away', async () => { const e = await need('Save icon', `document.getElementById('saveIcon')`); await mouse('mouseMoved', e.x, e.y); const over = () => tb.evaluate(`({ hovered: document.getElementById('saveIcon').matches(':hover'), command: statusHoveringCommand.innerText, title: document.getElementById('saveIcon').title, hit: window.__name(window.__at(${e.x}, ${e.y})) })`); const soon = { ...(await over()), aimedAt: e }; await tb.sleep(1500); soon.later = await over(); const tip = await tb.evaluate(`(() => { const t = document.getElementById('hoverTooltip'); return { shown: window.__shown(t), text: t.innerText }; })()`); await mouse('mouseMoved', 1, 400); return { soon, tip, away: await tb.evaluate(`document.getElementById('saveIcon').matches(':hover')`) }; });
    await fact('a right press in the editor', async () => { const e = await lineAt(30, 8); await click(e.x, e.y, { button: 'right' }); const open = await comes(MENU, 3000); const r = { open, ...(await focus()) }; await key('Escape', 'Escape', 27); return { ...r, stillOpenAfterEscape: !(await comes(`!${MENU}`, 2000)) }; });
    await fact('the wheel over the editor', async () => { const e = await lineAt(30, 8); const top = () => tb.evaluate('editor.getScrollTop()'); const got = []; for (const by of [100, 120, 240, 600, 1200]) { const before = await top(); await mouse('mouseWheel', e.x, e.y, { deltaX: 0, deltaY: by }); const atOnce = await top(); await tb.sleep(500); got.push({ deltaY: by, movedAtOnce: atOnce - before, moved: (await top()) - before }); } await tb.evaluate('editor.setScrollTop(0); 0'); return { got }; });
    await fact('a drag of what resizes a panel', async () => {
      const find = `(() => { for (const [e] of window.__walk()) { if (e.closest('.monaco-editor') || !window.__shown(e)) continue; const c = getComputedStyle(e).cursor; const r = e.getBoundingClientRect(); if (/^(col|ew|e|w)-resize$/.test(c) && r.height > 100 && r.width < 20 && window.__at(r.x + r.width / 2, r.y + r.height / 2) === e) return e; } return null; })()`;
      const e = await need('vertical splitter', find);
      const width = () => tb.evaluate(`Math.round(document.querySelector('.monaco-editor').getBoundingClientRect().width)`);
      const before = await width();
      await mouse('mouseMoved', e.x, e.y);
      await mouse('mousePressed', e.x, e.y, { button: 'left', buttons: 1, clickCount: 1 });
      for (let i = 1; i <= 5; i++) await mouse('mouseMoved', e.x + 10 * i, e.y, { button: 'left', buttons: 1 });
      await mouse('mouseReleased', e.x + 50, e.y, { button: 'left', buttons: 0, clickCount: 1 });
      await tb.sleep(500);
      return { splitter: e, before, after: await width() };
    });
    await fact('F5, the IDE\'s run and the browser\'s reload', async () => { await tb.ide.openFile(STARTUP, { line: 9, column: 9 }); await key('F5', 'F5', 116); const stopped = await comes('!!context.atBreakpoint.value', 8000); const page = await same(); if (stopped) { await command('tbDebug_Stop'); await comes('!context.atBreakpoint.value && !context.codeExecuting.value', 8000); } return { ranToTheStop: stopped, page }; });
    await fact('the window minimized: a move, a press and a key', async () => { await tb.ide.openFile(LONG, { line: 20, column: 1 }); const e = await lineAt(22, 6); await tb.window('minimized'); await tb.sleep(700); const then = await focus(); await click(e.x, e.y); await letter('m'); const r = { then, size: await tb.evaluate('[innerWidth, innerHeight]'), at: await cursor() }; await tb.window('normal'); await tb.sleep(700); return { ...r, restored: await focus(), atAfter: await cursor() }; });
    await fact('a tab dragged, with the drag intercepted', async () => {
      const t = await need('tab', `document.querySelector('.tabItem')`);
      await tb.subscribe('Input.dragIntercepted');
      await tb.cdp('Input.setInterceptDrags', { enabled: true });
      const since = tb.seq();
      await mouse('mouseMoved', t.x, t.y);
      await mouse('mousePressed', t.x, t.y, { button: 'left', buttons: 1, clickCount: 1 });
      for (let i = 1; i <= 4; i++) await mouse('mouseMoved', t.x + 12 * i, t.y, { button: 'left', buttons: 1 });
      await tb.sleep(500);
      const got = tb.events(since).filter((m) => m.event === 'cdp' && m.name === 'Input.dragIntercepted');
      if (got.length) await send('Input.dispatchDragEvent', { type: 'dragCancel', x: t.x, y: t.y, data: got[0].params.data });
      await mouse('mouseReleased', t.x + 48, t.y, { button: 'left', buttons: 0, clickCount: 1 });
      await tb.cdp('Input.setInterceptDrags', { enabled: false });
      return { tab: t, intercepted: got.length, data: got.length ? got[0].params.data : null };
    });
    // the last: a drag the system runs could hold the page
    await fact('a tab dragged as a person would', async () => {
      const t = await need('tab', `document.querySelector('.tabItem')`);
      await mouse('mouseMoved', t.x, t.y);
      await mouse('mousePressed', t.x, t.y, { button: 'left', buttons: 1, clickCount: 1 });
      const moves = [];
      for (let i = 1; i <= 4; i++) { const how = await mouse('mouseMoved', t.x + 12 * i, t.y, { button: 'left', buttons: 1 }); moves.push(how); if (how !== 'answered') break; }
      const released = await mouse('mouseReleased', t.x + 48, t.y, { button: 'left', buttons: 0, clickCount: 1 });
      return { moves, released, page: await same() };
    });
  },

  // who has the keyboard focus after an open, when it has it, and what takes it away again
  async focus() {
    const after = async (act) => { await act(); const atOnce = { ...(await focus()), at: await cursor() }; await tb.sleep(2500); return { atOnce, later: { ...(await focus()), at: await cursor() } }; };
    const quick = (file, line) => tb.evaluate(`new Promise((done) => { const node = fs.tree.resolvePath(${J('twinbasic:' + file)}); setTimeout(() => done('no answer in 5 s'), 5000); openEditors.openFile(node, false, false, false, ${line}, 1, undefined, () => done('open')); })`, { awaitPromise: true });
    await fact('at rest', focus);
    await fact('a file opened for the first time', () => after(() => quick(LONG, 100)));
    await fact('another for the first time', () => after(() => quick(OTHER, 3)));
    await fact('the first shown again, at another line', () => after(() => quick(LONG, 200)));
    await fact('the one that is shown, at another line', () => after(() => quick(LONG, 250)));
    await fact('opened with the focus in the DEBUG CONSOLE', () => after(async () => { await tb.evaluate('debugConsoleEntry.focus(); 0'); await quick(OTHER, 3); }));
    await fact('opened from the DEBUG CONSOLE, then the editor given the focus', () => after(async () => { await tb.evaluate('debugConsoleEntry.focus(); 0'); await quick(LONG, 60); await tb.evaluate('editor.focus(); 0'); }));
    await fact('a letter typed at once after an open at line 150', async () => { await tb.evaluate('debugConsoleEntry.focus(); 0'); await quick(LONG, 150); await tb.evaluate('editor.focus(); 0'); await letter('q'); await tb.sleep(1200); return { at: await cursor(), line150: await tb.evaluate('editor.getModel().getLineContent(150)'), console: await tb.evaluate('debugConsoleEntry.value') }; });
    await fact('a double click on a file in the project tree', () => after(async () => { const e = await need('row', ROW); await click(e.x, e.y); await click(e.x, e.y, { count: 2 }); }));
    await fact('one press on a file in the project tree', () => after(async () => { const e = await need('row', `window.__free()[1]`); await click(e.x, e.y); }));
    await fact('a press on the tab of another file', () => after(async () => { const e = await need('tab', `[...document.querySelectorAll('.tabItem')].find((t) => !t.classList.contains('tabItemSelected'))`); await click(e.x, e.y); }));
    await fact('an edit, an open while it compiles, and the settle', () => after(async () => { await tb.evaluate(`editor.executeEdits('facts', [{ range: new monaco.Range(1, 1, 1, 1), text: "' an edit\\n" }]); 0`); await quick(LONG, 40); await tb.evaluate('editor.focus(); 0'); }));
    await fact('the compiler restarted with the focus in the editor', async () => { const before = await tb.evaluate('compilerPassKey'); await tb.evaluate('editor.focus(); 0'); await command('tbCompiler_Restart'); await until('new compiler', `compilerPassKey !== ${J(before)} && !!context.projectLoaded.value && !lockUICount`); await tb.sleep(2500); return focus(); });
  },
};

// Contract 81: whether a drop lands. taken: with the drag intercepted (Input.setInterceptDrags), the page's own data sent
// back as drag events and dropped; otherwise the mouse alone, which leaves the drag to the browser and the system.
const TABS = `[...document.querySelectorAll('.tabItem')].map((t) => t.innerText.trim())`;
const MARKS = `(() => { const marks = ['tabDropZoneLeft', 'tabDropZoneRight', 'folderDropZone', 'dockWithinLeft', 'dockWithinRight', 'dockWithinTop', 'dockWithinBottom', 'panelMoveTarget', 'dropTarget']; return window.__walk().map((x) => x[0]).filter((e) => marks.some((m) => e.classList.contains(m))).map((e) => window.__name(e) + ' ' + marks.filter((m) => e.classList.contains(m)).join('+') + ' ' + JSON.stringify((e.innerText || '').trim().slice(0, 30))); })()`;
const BOXES = `[...document.querySelectorAll('.modalDialogContainer')].filter((e) => window.__shown(e)).map((e) => e.innerText.trim().slice(0, 200))`;
async function drag(from, to, taken) {
  const r = { from, to, moves: [] };
  if (taken) { await tb.subscribe('Input.dragIntercepted'); await tb.cdp('Input.setInterceptDrags', { enabled: true }); }
  const since = tb.seq();
  const caught = () => tb.events(since).filter((m) => m.event === 'cdp' && m.name === 'Input.dragIntercepted');
  await mouse('mouseMoved', from.x, from.y);
  await mouse('mousePressed', from.x, from.y, { button: 'left', buttons: 1, clickCount: 1 });
  let data = null;
  const STEPS = 6;
  for (let i = 1; i <= STEPS; i++) {
    const x = Math.round(from.x + ((to.x - from.x) * i) / STEPS), y = Math.round(from.y + ((to.y - from.y) * i) / STEPS);
    if (data) { r.moves.push(await send('Input.dispatchDragEvent', { type: 'dragOver', x, y, data })); continue; }
    const how = await mouse('mouseMoved', x, y, { button: 'left', buttons: 1 });
    r.moves.push(how);
    if (how !== 'answered') break;
    if (!taken) continue;
    // whether the event is there as soon as the move is answered is what a backend has to know
    const atOnce = caught().length;
    if (!atOnce) await tb.sleep(150);
    if (caught().length) {
      data = caught()[0].params.data;
      r.caught = { atMove: i, asTheMoveWasAnswered: !!atOnce, data };
      r.moves.push(await send('Input.dispatchDragEvent', { type: 'dragEnter', x, y, data }));
    }
  }
  await tb.sleep(200);
  r.marked = await tb.evaluate(MARKS);
  if (data) { r.dropped = await send('Input.dispatchDragEvent', { type: 'drop', x: to.x, y: to.y, data }); await tb.sleep(300); r.endedByTheDrop = await tb.evaluate(`window.__log.some((l) => / dragend /.test(l))`); }
  r.released = await mouse('mouseReleased', to.x, to.y, { button: 'left', buttons: 0, clickCount: 1 });
  await tb.sleep(700);
  r.ended = await tb.evaluate(`window.__log.some((l) => / dragend /.test(l))`);
  r.markedAfter = await tb.evaluate(MARKS);
  r.boxes = await tb.evaluate(BOXES);
  r.page = await same();
  if (taken) await tb.cdp('Input.setInterceptDrags', { enabled: false });
  return r;
}
const part = async (what, expression, fx, fy) => { const c = await need(what, expression); return { x: Math.round(c.x + (fx - 0.5) * c.w), y: Math.round(c.y + (fy - 0.5) * c.h), what: c.what }; };
const PANELS = `[...document.querySelectorAll('.toolWindowContainer')].filter((e) => window.__shown(e) && e.sectionHeader).map((e) => { const r = e.getBoundingClientRect(); return [e.sectionHeader.innerText.trim().slice(0, 30), Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })`;
const FILES = `(() => { const out = []; const go = (f) => { for (const k of Object.keys(f.entries || {})) { const e = f.entries[k]; if (e.isFolder) go(e); else if (/Move|Within/.test(e.name)) out.push(e.getFullPath()); } }; go(fs.tree.rootFolder); return out; })()`;
async function drops(taken) {
  await tb.ide.openFile(LONG, { line: 20, column: 1 });
  await tb.ide.openFile(OTHER, { line: 2, column: 1 });
  await tb.ide.openFile(STARTUP, { line: 2, column: 1 });
  await tb.sleep(1500);
  await fact('the first tab dropped on the right half of the last', async () => { const before = await tb.evaluate(TABS); const r = await drag(await part('tab', `document.querySelector('.tabItem')`, 0.3, 0.5), await part('last tab', `[...document.querySelectorAll('.tabItem')].pop()`, 0.8, 0.5), taken); return { before, after: await tb.evaluate(TABS), ...r }; });
  await fact('a tab dropped on the status bar, which takes none', async () => { const before = await tb.evaluate(TABS); const r = await drag(await part('tab', `document.querySelector('.tabItem')`, 0.3, 0.5), await part('status bar', `document.getElementById('rootStatusBar')`, 0.5, 0.5), taken); return { before, after: await tb.evaluate(TABS), ...r }; });
  await fact('a press on a tab after the drops', async () => { const e = await part('tab', `document.querySelector('.tabItem')`, 0.3, 0.5); await click(e.x, e.y); await tb.sleep(500); return { file: (await cursor()).file, tabs: await tb.evaluate(TABS) }; });
  await fact('a file dropped on a folder', async () => { const before = await tb.evaluate(FILES); const r = await drag(await part('file row', `window.__row('MoveMe.twin')`, 0.5, 0.5), await part('folder row', `window.__row('Inner')`, 0.5, 0.5), taken); await tb.sleep(1500); return { before, after: await tb.evaluate(FILES), ...r }; });
  await fact('a panel dropped on the left part of another', async () => {
    const before = await tb.evaluate(PANELS);
    const grips = await tb.evaluate(`[...document.querySelectorAll('.toolWindowContainer')].filter((e) => window.__shown(e) && e.sectionHeader).map((e) => [e.sectionHeader.innerText.trim().slice(0, 30), !!e.sectionHeader.gripIcon && window.__shown(e.sectionHeader.gripIcon)])`);
    const from = await part('panel grip', `(debugConsolePanel.sectionHeader.gripIcon)`, 0.5, 0.5);
    const to = await part('another panel', `[...document.querySelectorAll('.toolWindowContainer')].filter((e) => window.__shown(e) && e.sectionHeader && e.sectionHeader !== debugConsolePanel.sectionHeader).sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0]`, 0.2, 0.5);
    const r = await drag(from, to, taken);
    return { grips, before, after: await tb.evaluate(PANELS), ...r };
  });
}
cases.drag = () => drops(true);
cases.dragplain = () => drops(false);

// Contract 83: the menus. What the bar and an open menu are in the page and in its own descriptors, when a submenu opens and what closes
// it, what Escape and the pointer do, how many commands the menus name, and Quick Find's widget.
const MENUHOOK = `(() => {
  const say = (t) => { if (window.__log.length < 250) window.__log.push((Date.now() - window.__log0) + ' ' + t); };
  for (const n of ['showContextMenu', 'showContextSubMenu', 'hideContextMenu', 'closeSubMenusFrom']) { const f = window[n]; if (typeof f !== 'function') { say(n + ' is no global'); continue; } window[n] = function () { const before = subMenuStack.length; const r = f.apply(this, arguments); if (n !== 'closeSubMenusFrom' || subMenuStack.length !== before) say(n + ' menu ' + context.activeMenu.value + ' subs ' + subMenuStack.length); return r; }; }
  const flat = (d) => (d || []).filter(Boolean).flat();
  const rect = (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); };
  // an open menu, from its descriptor beside what is drawn of it
  window.__menu = (level) => {
    const el = level ? subMenuStack[level - 1] && subMenuStack[level - 1].element : contextMenu;
    const d = flat(level ? subMenuStack[level - 1] && subMenuStack[level - 1].descriptor : currentMenuDescriptor);
    if (!el) return null;
    return { shown: getComputedStyle(el).visibility, at: rect(el), scrolls: el.scrollHeight > el.clientHeight, window: [innerWidth, innerHeight], drawn: el.children.length, given: d.length, items: d.map((t) => { const e = t.domObject; const icon = e && e.querySelector('.contextMenuItemIcon'); const det = e && e.querySelector('.contextMenuItemDetail'); return { name: t.name, text: e && e.firstChild ? [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('') : null, whole: e ? e.innerText : null, tag: e && e.tagName, action: typeof t.action === 'string' ? t.action : typeof t.action, sub: !!t.hoverAction, detail: det ? det.innerText : null, icon: t.iconClass || t.codicon || null, iconClass: icon ? icon.className : null, off: !!e && e.classList.contains('contextMenuItemDisabled'), gone: !!e && e.classList.contains('contextMenuItemSuperHidden'), combo: !!t.comboOptions, at: e && e.isConnected ? rect(e) : null }; }) };
  };
  window.__open = () => ({ menu: !!context.activeMenu.value, subs: subMenuStack.length, top: currentSelectedTopMenu ? currentSelectedTopMenu.id : null });
  return 'hooked';
})()`;
const openNow = () => tb.evaluate('window.__open()');
const BAR = `[...document.querySelectorAll('#rootMenu1Inner > *')].map((e) => ({ what: window.__name(e), text: e.innerText.trim(), shown: window.__shown(e), at: [Math.round(e.getBoundingClientRect().x), Math.round(e.getBoundingClientRect().width)] }))`;
const itemAt = (level, name) => tb.evaluate(`(() => { const i = window.__menu(${level}).items.find((x) => (x.text || '').trim() === ${J(name)} || (x.whole || '').startsWith(${J(name)})); return i && i.at ? { x: i.at[0] + i.at[2] / 2, y: i.at[1] + i.at[3] / 2 } : null; })()`);
const barAt = (id) => need(id, `document.getElementById(${J(id)})`);
const escape = () => key('Escape', 'Escape', 27);
// closes what is open, and how many Escapes it took
async function closeAll() { let n = 0; while ((await openNow()).menu && n < 6) { await escape(); n++; await tb.sleep(120); } return n; }
// what is open every 50 ms until it is as wanted: the ms it took, or null
async function takes(expression, ms = 3000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await tb.evaluate(expression)) return Date.now() - t0; await tb.sleep(20); } return null; }

cases.menus = async () => {
  await tb.evaluate(MENUHOOK);
  await fact('the bar', () => tb.evaluate(BAR).then((bar) => ({ bar })));
  await tb.ide.openFile(LONG, { line: 20, column: 5 });
  const ids = (await tb.evaluate(BAR)).filter((b) => b.shown && /^div#rootMenu[A-Z]/.test(b.what) && !/Outer|Admin|DevTools/.test(b.what)).map((b) => b.what.replace(/^div#/, '').replace(/\..*/, ''));
  for (const id of ids) await fact(`${id} pressed`, async () => { const b = await barAt(id); await mouse('mouseMoved', b.x, b.y); await mouse('mousePressed', b.x, b.y, { button: 'left', buttons: 1, clickCount: 1 }); const pressed = await openNow(); await mouse('mouseReleased', b.x, b.y, { button: 'left', buttons: 0, clickCount: 1 }); const released = await openNow(); const m = await tb.evaluate('window.__menu(0)'); return { pressed, released, menu: { ...m, items: m && m.items.map((i) => [i.text, i.action, i.sub ? 'sub' : '', i.detail, i.icon, i.off ? 'off' : '', i.gone ? 'gone' : '', i.tag].join('|')) }, escapes: await closeAll() }; });
  await fact('one item whole, of each kind', async () => { const b = await barAt('rootMenuWindows'); await click(b.x, b.y); const items = (await tb.evaluate('window.__menu(0)')).items; await closeAll(); return { items }; });
  await fact('a submenu: the hover, when it opens, and what is in it', async () => { const b = await barAt('rootMenuWindows'); await click(b.x, b.y); const i = await itemAt(0, 'Panel Features'); if (!i) return { none: true }; await mouse('mouseMoved', i.x, i.y); const ms = await takes('subMenuStack.length === 1'); const m = await tb.evaluate('window.__menu(1)'); return { opensAfterMs: ms, menu: m }; });
  await fact('the pointer jumps into it, and it stays', async () => { const m = await tb.evaluate('window.__menu(1)'); if (!m) return { none: true }; const first = m.items.find((i) => i.at && !i.gone); await mouse('mouseMoved', first.at[0] + 20, first.at[1] + first.at[3] / 2); await tb.sleep(700); return { after700: await openNow() }; });
  await fact('the pointer leaves for the editor: only the submenu closes', async () => { await mouse('mouseMoved', 700, 700); const ms = await takes('subMenuStack.length === 0'); return { closesAfterMs: ms, open: await openNow() }; });
  await fact('Escape with a submenu open', async () => { const i = await itemAt(0, 'Panel Features'); if (i) { await mouse('mouseMoved', i.x, i.y); await takes('subMenuStack.length === 1'); } const before = await openNow(); await escape(); await tb.sleep(150); return { before, afterOne: await openNow(), more: await closeAll() }; });
  await fact('a menu open, the pointer over the next bar item', async () => { const f = await barAt('rootMenuFile'); await click(f.x, f.y); const e = await barAt('rootMenuEdit'); await mouse('mouseMoved', e.x, e.y); await tb.sleep(150); return { open: await openNow() }; });
  await fact('and a press on the item whose menu is open', async () => { const e = await barAt('rootMenuEdit'); await click(e.x, e.y); return { open: await openNow(), escapes: await closeAll() }; });
  await fact('a press outside an open menu', async () => { const f = await barAt('rootMenuFile'); await click(f.x, f.y); const at = await lineAt(30, 8); const hit = await tb.evaluate(`window.__name(window.__at(${at.x}, ${at.y}))`); await click(at.x, at.y); await tb.sleep(150); return { hit, open: await openNow(), cursor: await cursor() }; });
  await fact('an item pressed: Quick Find from Edit', async () => { const b = await barAt('rootMenuEdit'); await click(b.x, b.y); const i = await itemAt(0, 'Quick Find...'); if (!i) return { none: true }; await click(i.x, i.y); await tb.sleep(300); const r = { open: await openNow(), ...(await focus()) }; await escape(); return r; });
  await fact('Edit with the focus in the editor first, and Quick Find from it', async () => { await tb.evaluate('editor.focus(); 0'); const b = await barAt('rootMenuEdit'); await click(b.x, b.y); const m = await tb.evaluate('window.__menu(0)'); const on = m.items.filter((i) => i.tag === 'DIV' && !i.off).map((i) => i.text); const twice = m.items.filter((i) => i.tag === 'DIV' && !i.gone).map((i) => i.text).filter((t, i, all) => all.indexOf(t) !== i); const i = await itemAt(0, 'Quick Find...'); await click(i.x, i.y); await tb.sleep(500); const r = { on, twice, open: await openNow(), ...(await focus()) }; await escape(); await tb.sleep(200); return r; });
  await fact('an item that is off, pressed', async () => { const b = await barAt('rootMenuFormat'); await click(b.x, b.y); const off = (await tb.evaluate('window.__menu(0)')).items.find((i) => i.off && i.at && !i.gone); if (!off) { await closeAll(); return { none: true }; } await click(off.at[0] + 20, off.at[1] + off.at[3] / 2); await tb.sleep(700); return { item: off.name, open: await openNow(), escapes: await closeAll() }; });
  await fact('the editor\'s context menu', async () => { const e = await lineAt(30, 8); await click(e.x, e.y, { button: 'right' }); const ms = await takes('window.__open().menu'); const m = await tb.evaluate('window.__menu(0)'); return { ms, open: await openNow(), menu: { ...m, items: m.items.map((i) => [i.text, i.action, i.sub ? 'sub' : '', i.detail, i.off ? 'off' : '', i.gone ? 'gone' : ''].join('|')) }, focus: await focus(), escapes: await closeAll() }; });
  await fact('the project tree\'s context menu', async () => { const e = await need('row', ROW); await click(e.x, e.y, { button: 'right' }); const ms = await takes('window.__open().menu'); const m = await tb.evaluate('window.__menu(0)'); return { ms, items: m && m.items.map((i) => [i.text, i.action, i.sub ? 'sub' : ''].join('|')), escapes: await closeAll() }; });
  await fact('the list of tabs: a filter typed draws it anew', async () => { const e = await need('list button', 'codePanelTabDropDown'); await click(e.x, e.y); await takes('window.__open().menu'); const a = await tb.evaluate('window.__menu(0)'); await letter('l'); await tb.sleep(300); const b = await tb.evaluate('window.__menu(0)'); return { before: a && a.items.map((i) => i.text || i.whole), after: b && b.items.map((i) => i.text || i.whole), escapes: await closeAll() }; });
  await fact('a menu open while the compiler restarts', async () => { const f = await barAt('rootMenuFile'); await click(f.x, f.y); const before = await tb.evaluate('compilerPassKey'); await tb.evaluate(`executeIdeCommand('tbCompiler_Restart'); 0`); const gone = await takes(`compilerPassKey !== ${J(before)} && !!context.projectLoaded.value`, 15000); await tb.sleep(500); return { newCompilerMs: gone, open: await openNow(), escapes: await closeAll() }; });
  await fact('a small window: a menu taller than it', async () => { await tb.sleep(500); const before = await tb.evaluate('[innerWidth, innerHeight]'); await tb.cdp('Emulation.setDeviceMetricsOverride', { width: 900, height: 320, deviceScaleFactor: 1, mobile: false }); await tb.sleep(500); const b = await barAt('rootMenuView'); await click(b.x, b.y); const m = await tb.evaluate('window.__menu(0)'); const lastShown = m && m.items.filter((i) => i.at && !i.gone).at(-1); const r = { before, at: m && m.at, scrolls: m && m.scrolls, window: m && m.window, last: lastShown && { name: lastShown.name, at: lastShown.at }, escapes: await closeAll() }; await tb.cdp('Emulation.clearDeviceMetricsOverride'); return r; });
  // the names the menus have for commands, read from the page's own source: nothing is opened
  await fact('the commands the menus name', () => tb.evaluate(`(async () => {
    const t0 = performance.now();
    const src = [...document.scripts].map((s) => s.src).find((s) => /main\\.js/.test(s)); const text = await (await fetch(src)).text(); const t1 = performance.now();
    const names = new Map(); for (const m of text.matchAll(/name:"((?:[^"\\\\]|\\\\.)*)"[^{}]*?action:"(tb\\w+)"/g)) { if (!names.has(m[2])) names.set(m[2], new Set()); names.get(m[2]).add(evaluateLocalizedString(m[1])); }
    const t2 = performance.now(); const known = [...names.keys()].filter((k) => ideCommands[k]);
    return { scripts: [...document.scripts].length, src: src && src.replace(/^.*\\//, ''), bytes: text.length, fetchMs: Math.round(t1 - t0), readMs: Math.round(t2 - t1), commands: names.size, known: known.length, all: Object.keys(ideCommands).length, several: [...names].filter((x) => x[1].size > 1).map((x) => x[0] + ': ' + [...x[1]].join(' / ')), few: [...names].slice(0, 12).map((x) => x[0] + ': ' + [...x[1]][0]), fields: Object.keys(ideCommands.tbBuild_Start) };
  })()`, { awaitPromise: true }));
};

cases.find = async () => {
  await tb.ide.openFile(LONG, { line: 20, column: 5 });
  const widget = `(() => { const w = [...document.querySelectorAll('.find-widget')].filter((e) => window.__rect(e).w); const one = (e) => ({ what: window.__name(e), role: e.getAttribute('role'), label: e.getAttribute('aria-label'), title: e.title, text: window.__own(e).slice(0, 40), value: e.value, off: e.getAttribute('aria-disabled') || e.classList.contains('disabled'), checked: e.getAttribute('aria-checked'), at: window.__rect(e), shown: window.__shown(e), command: e.boundCommand || null });
    return { widgets: document.querySelectorAll('.find-widget').length, active: window.__active(), found: w.map((e) => ({ it: one(e), hidden: e.getAttribute('aria-hidden'), cls: e.className, inEditor: !!e.closest('.monaco-editor'), inside: [...e.querySelectorAll('textarea, input, [role=button], [role=checkbox], .button, .matchesCount')].map(one) })) }; })()`;
  const show = async (command) => { await tb.evaluate(`editor.focus(); executeIdeCommand(${J(command)}); 0`); await tb.sleep(700); return tb.evaluate(widget); };
  await fact('Quick Find', () => show('tbFindWidget_ShowFind'));
  await fact('text typed into it', async () => { for (const ch of 'dim') await letter(ch); await tb.sleep(500); return tb.evaluate(widget); });
  await fact('Quick Replace', () => show('tbFindWidget_ShowReplace'));
  await fact('Escape', async () => { await escape(); await tb.sleep(500); return { ...(await tb.evaluate(widget)), ...(await focus()) }; });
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
