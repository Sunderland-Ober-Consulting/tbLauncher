// What the plan of the automation channel's layout is to rest on (plan/PLAN-layout.md), the IDE's side. Run by facts.mjs:
//   tblaunch ide <project> ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {case}. results.json under --out. A fact's log is which of the page's layout functions ran, each with its ms since
// the step began. A panel in a result is [id, where, x, y, w, h, z], where being docked, floating, closed (in the page's hidden panel) or off
// (floating and not displayed).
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
  facts.push({ name, got, log: await ev('window.__log.slice(0, 60)') });
  await tb.log(`facts: ${name}`);
}

const HOOK = `(() => {
  window.__log = []; window.__t0 = performance.now();
  const say = (t) => { if (window.__log.length < 400) window.__log.push(Math.round(performance.now() - window.__t0) + ' ' + t); };
  for (const n of ['savePanelsConfiguration', 'setActivePanelLayoutName', 'moveToFloatingPanel', 'closePanelBySectionHeader', 'showToolWindow', 'createNewDockGroupFromTwoElements', 'removeDockedElement', 'createToolWindowById', 'restorePanelLayout', 'restoreFloatingLayout', 'msgBox'])
    { const f = window[n]; if (typeof f !== 'function') { say(n + ' is no global'); continue; } window[n] = function (...a) { say(n + ' ' + a.map((x) => x && x.panelId ? x.panelId : typeof x === 'object' || typeof x === 'function' ? typeof x : String(x).slice(0, 60)).join(', ')); return f.apply(this, a); }; }
  for (const n of ['toolWindowClose', 'toolWindowSetVisible', 'createToolWindow', 'toolWindowBringToFront']) { const f = addInEvents[n]; addInEvents[n] = function (e) { say('add-in ' + n + ' ' + JSON.stringify({ id: e.id, guid: e.guid, value: e.value, internal: e.internalCall, waits: e.waitData !== undefined })); return f.apply(this, arguments); }; }
  // by the page's own objects: a panel docked and not in the layout put back is in no document and not in hiddenPanel either
  const own = () => [toolbarPanel._this, toolboxDockablePanel._this, codeEditorDockablePanel._this, debugConsolePanel, problemsPanel.tree, callStackPanel.tree, variablesPanel.tree, fs.tree, propertiesDockablePanel._this, openEditors.tree, outlinePanel.tree, historyPanel.tree, watchPanel.tree, packageManagerPanel._this, traceOutputPanel, webpagePanel._this, findReplacePanel._this, hexEditorPanel._this, ...Object.values(toolWindowsById)];
  const headers = window.__headers = () => own().map((x) => x.sectionHeader);
  window.__head = (id) => headers().find((h) => h.panelId === id);
  const at = window.__where = (h) => { const box = h.parentNode && h.parentNode.parentNode; if (!document.body.contains(h)) return 'closed'; if (box.classList.contains('floatingPanel')) return box.style.display === 'none' ? 'off' : 'floating'; return box.classList.contains('dockElementContainer') ? 'docked' : 'other ' + box.className; };
  window.__lay = () => headers().map((h) => { const box = h.parentNode && h.parentNode.parentNode; const r = box && box.getBoundingClientRect ? box.getBoundingClientRect() : { x: 0, y: 0, width: 0, height: 0 }; return [h.panelId, at(h), ...[r.x, r.y, r.width, r.height].map(Math.round), (box && Number(box.style.zIndex)) || 0]; });
  window.__open = () => window.__lay().filter((x) => x[1] !== 'closed');
  window.__one = (id) => window.__lay().find((x) => x[0] === id) || null;
  window.__names = () => ({ active: activePanelLayoutName, saved: Object.keys(customPanelLayouts), builtIn: Object.keys(builtInPanelLayouts) });
  // by frame: when the panel's state last changed, over 1.5 s
  window.__still = (id) => new Promise((ok) => { const t = performance.now(); let last = ''; const seen = []; const look = () => { const h = window.__head(id); const s = JSON.stringify([window.__one(id), h ? [h.sectionRoot.classList.contains('flashElement'), h.sectionRoot.getAnimations({ subtree: false }).length] : null]); if (s !== last) { seen.push([Math.round(performance.now() - t), JSON.parse(s)]); last = s; } if (performance.now() - t < 1500) requestAnimationFrame(look); else ok(seen); }; look(); });
  const shape = (e) => { const out = []; for (const c of e.children) { if (c.classList.contains('dockGroup')) out.push({ [c.classList.contains('dockGroupVertical') ? 'row' : 'column']: shape(c) }); else if (c.classList.contains('dockElementContainer')) { const w = c.querySelector('.toolWindowContainer'); out.push(w ? w.sectionHeader.panelId : 'empty'); } } return out; };
  window.__shape = () => shape(document.getElementById('rootTop'));
  // floated, as the page does when a title is dragged; and docked, as it does for a drop
  window.__float = (id, x, y, w, h) => { const e = window.__head(id); const s = at(e); if (s === 'docked') removeDockedElement(e.parentNode.parentNode); if (s === 'docked' || s === 'closed') moveToFloatingPanel(e, x, y, w, h); else Object.assign(e.parentNode.parentNode.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); savePanelsConfiguration(); return window.__one(id); };
  window.__dock = (id, target, side) => { const e = window.__head(id), s = at(e), t = window.__head(target); let box = e.parentNode.parentNode; if (s !== 'docked') { const part = e.parentNode; if (s === 'floating') { box.parentNode.removeChild(box); floatingBuiltinToolwindows = removeItemOnce(floatingBuiltinToolwindows, box); } box = createDOMElement(undefined, 'div', 'dockElementContainer'); if (e.sectionRoot.isFixedHeight) box.isFixedHeight = true; createResizerBar(box); box.appendChild(part); } const tb = t.parentNode.parentNode; const first = side === 'left' || side === 'top'; createNewDockGroupFromTwoElements(side === 'left' || side === 'right', tb, first ? box : tb, first ? tb : box); return window.__one(id); };
  window.__who = () => { const a = document.activeElement; let h = null; for (let e = a; e; e = e.parentNode) if (e.sectionHeader && e.sectionHeader.panelId) { h = e.sectionHeader.panelId; break; } return (a ? a.tagName.toLowerCase() + (a.id ? '#' + a.id : '') : 'none') + ' in ' + h; };
  return 'hooked';
})()`;
const lay = () => ev('window.__open()');
const one = (id) => ev(`window.__one(${J(id)})`);
const names = () => ev('window.__names()');
const shape = () => ev('window.__shape()');
const who = () => ev('window.__who()');
const command = (id) => ev(`executeIdeCommand(${J(id)}); 0`);
const still = (act, id) => ev(`(() => { ${act}; return window.__still(${J(id)}); })()`, true);
const float = (id, ...r) => ev(`window.__float(${J(id)}, ${r.join(', ')})`);
const dock = (id, target, side) => ev(`window.__dock(${J(id)}, ${J(target)}, ${J(side)})`);
const use = (n) => ev(`setActivePanelLayoutName(${J(n)}); 0`);
const BUTTON = `document.getElementById('addinButton-GlobalSearchAddInButton')`;
const GS = 'GlobalSearchAddInData';
const PANEL = 'ADDIN_' + GS;

const cases = {
  async panels() {
    await fact('at the start', async () => ({ names: await names(), shape: await shape(), all: await ev('window.__lay()'), titles: await ev(`window.__headers().map((h) => [h.panelId, h._this && h._this.friendlyName, (h.innerText || '').trim().slice(0, 40), ((h.querySelector('.sectionHeaderInner') || {}).innerText || '').trim().slice(0, 40)])`), captions: await ev(`Object.values(builtInPanelLayouts).map((l) => l.caption)`), window: await ev('[innerWidth, innerHeight]') }));
    await fact('DEBUG CONSOLE closed by its command', async () => { const r = await still(`executeIdeCommand('tbDebugConsole_HidePanel')`, 'DEBUG CONSOLE'); return { r, names: await names(), shape: await shape(), who: await who() }; });
    await fact('closed once more', async () => { const r = await ev(`(() => { try { executeIdeCommand('tbDebugConsole_HidePanel'); return 'no error'; } catch (e) { return String(e); } })()`); await tb.sleep(300); return { r, now: await one('DEBUG CONSOLE'), shape: await shape() }; });
    await fact('shown by its command', async () => { const r = await still(`executeIdeCommand('tbDebugConsole_ShowPanel')`, 'DEBUG CONSOLE'); return { r, names: await names(), who: await who() }; });
    await fact('shown while it is shown', async () => { await ev('editor.focus(); 0'); const before = await who(); await command('tbDebugConsole_ShowPanel'); return { before, after: await who(), now: await one('DEBUG CONSOLE') }; });
    await fact('another shown over it, and the first pressed on its edge', async () => { await command('tbWatches_ShowPanel'); const both = [await one('DEBUG CONSOLE'), await one('WATCHES')]; await float('WATCHES', 250, 300, 300, 400); for (const type of ['mousePressed', 'mouseReleased']) await tb.cdp('Input.dispatchMouseEvent', { type, x: 150, y: 590, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); await tb.sleep(100); return { both, then: [await one('DEBUG CONSOLE'), await one('WATCHES')] }; });
    await fact('a floating one moved and resized', () => float('DEBUG CONSOLE', 300, 200, 400, 250));
    await fact('a docked one floated', async () => ({ r: await still(`window.__float('PROBLEMS', 200, 150, 500, 300)`, 'PROBLEMS'), shape: await shape() }));
    await fact('floated far too small, and out of the window', async () => ({ small: await float('PROBLEMS', 50, 50, 5, 5), out: await float('PROBLEMS', -900, 5000, 300, 200), part: await float('PROBLEMS', 20.5, 30.25, 300.5, 200.5) }));
    for (const side of ['left', 'right', 'top', 'bottom']) await fact(`a floating one docked ${side} of EDITOR`, async () => { await float('PROBLEMS', 200, 150, 500, 300); await dock('PROBLEMS', 'EDITOR', side); await tb.sleep(150); return { now: await one('PROBLEMS'), editor: await one('EDITOR'), shape: await shape(), floating: await ev('floatingBuiltinToolwindows.length') }; });
    await fact('a docked one docked elsewhere', async () => { await dock('PROBLEMS', 'PROJECT EXPLORER', 'bottom'); await tb.sleep(150); return { now: await one('PROBLEMS'), shape: await shape() }; });
    await fact('where it is already', async () => { await dock('PROBLEMS', 'PROJECT EXPLORER', 'bottom'); await tb.sleep(150); return { now: await one('PROBLEMS'), shape: await shape() }; });
    await fact('a closed one docked', async () => { await command('tbWatches_HidePanel'); await dock('WATCHES', 'EDITOR', 'bottom'); await tb.sleep(150); return { now: await one('WATCHES'), shape: await shape(), drawn: await ev(`window.__head('WATCHES').sectionRoot.getBoundingClientRect().height`) }; });
    await fact('the default layout put back', async () => { await use('<DEFAULT>'); await tb.sleep(150); return { names: await names(), all: await lay(), shape: await shape() }; });
    await fact('a layout saved with one floating, another used, and it again', async () => { await float('WATCHES', 250, 180, 320, 260); await ev(`saveCurrentPanelLayoutAs('One'); 0`); const saved = { names: await names(), watches: await one('WATCHES') }; await use('<FULLSCREEN>'); await tb.sleep(150); const full = { names: await names(), all: await lay() }; await use('One'); await tb.sleep(150); return { saved, full, again: { names: await names(), watches: await one('WATCHES'), shape: await shape() } }; });
    await fact('the one in use changed by a splitter\'s save, and used again', async () => { await ev('savePanelsConfiguration(); 0'); const changed = await names(); await use('One'); return { changed, after: await names() }; });
    await fact('a layout that is not there', async () => { await use('Nope'); await tb.sleep(150); return { names: await names(), shape: await shape() }; });
    await use('<DEFAULT>');
    await fact('the toolbar and the editor floated, closed and shown', async () => { const out = {}; for (const [id, name] of [['TOOLBAR', 'tbToolbar'], ['EDITOR', 'tbEditor']]) { const a = await float(id, 120, 90, 600, 300); await command(name + '_HidePanel'); const b = await one(id); await command(name + '_ShowPanel'); out[id] = { a, b, c: await one(id) }; } return { ...out, shape: await shape() }; });
    await use('<DEFAULT>');
    await fact('every docked one closed, one shown, one docked, and the default', async () => { const order = await ev(`window.__open().filter((x) => x[1] === 'docked').map((x) => x[0])`); const errors = []; for (const id of order) { const e = await ev(`(() => { try { closePanelBySectionHeader(window.__head(${J(id)})); return null; } catch (x) { return String(x); } })()`); if (e) errors.push([id, e]); } const none = { shape: await shape(), open: await lay() }; await command('tbProblems_ShowPanel'); const shown = await one('PROBLEMS'); await use('<DEFAULT>'); await tb.sleep(150); return { order, errors, none, shown, after: await shape() }; });
    // the last: it takes the page apart
    await fact('beside one that floats', async () => { await float('DEBUG CONSOLE', 300, 200, 400, 250); let r; try { r = await dock('OUTLINE', 'DEBUG CONSOLE', 'left'); } catch (e) { r = String(e.message || e); } await tb.sleep(150); return { r, now: await ev('window.__open()'), shape: await shape() }; });
  },

  async tools() {
    await until('Global Search\'s button', `!!${BUTTON}`, 30000);
    await tb.sleep(1000);
    const win = () => ev(`(() => { const w = toolWindowsById[${J(GS)}]; return { ids: Object.keys(toolWindowsById), now: window.__one(${J(PANEL)}), title: w && w.titleElement.innerText, body: w && w.bodyElement.style.display, empty: w && w.emptyBodyElement.style.display, inside: w ? w.bodyElement.children.length : null, id: w && w.toolWindowId }; })()`);
    const press = async () => { await ev(`${BUTTON}.onclick(); 0`); await tb.sleep(700); };
    const visible = async (value) => { await ev(`addInEvents.toolWindowSetVisible({ id: toolWindowsById[${J(GS)}].toolWindowId, value: ${value}, internalCall: true }); 0`); await tb.sleep(200); };
    await fact('at the start', async () => ({ win: await win(), names: await names(), own: await ev(`Object.values(toolWindowsById).map((w) => [w.persistenceId, w.titleElement.innerText, Object.keys(w).slice(0, 40)])`), all: await ev(`window.__lay().filter((x) => x[0].startsWith('ADDIN_'))`) }));
    await fact('shown by the page before its add-in showed it', async () => { await visible(true); return win(); });
    await fact('hidden by the page', async () => { await visible(false); return win(); });
    await fact('its add-in\'s button pressed', async () => { await press(); return win(); });
    await fact('the button pressed again', async () => { await press(); return win(); });
    await fact('hidden by the page after its add-in showed it, and the button', async () => { await visible(false); const hidden = await win(); await press(); return { hidden, then: await win() }; });
    await fact('docked right of EDITOR', async () => { await dock(PANEL, 'EDITOR', 'right'); await tb.sleep(300); return { win: await win(), shape: await shape() }; });
    await fact('hidden while docked, and shown', async () => { await visible(false); const hidden = await win(); await visible(true); return { hidden, shown: await win() }; });
    await fact('floated again', async () => ({ r: await float(PANEL, 220, 160, 420, 300), win: await win() }));
    await fact('a layout saved with it, and the default used', async () => { await dock(PANEL, 'EDITOR', 'right'); await ev(`saveCurrentPanelLayoutAs('WithTool'); 0`); await use('<DEFAULT>'); await tb.sleep(500); return { win: await win(), names: await names() }; });
    await fact('the button pressed after that', async () => { await press(); return win(); });
    await fact('closed by its own button', async () => { await ev(`window.__head(${J(PANEL)}).querySelector('.codicon-close').onclick(); 0`); await tb.sleep(300); const closed = await win(); await press(); return { closed, pressed: await win() }; });
    await fact('the compiler restarted with it open', async () => { const before = await win(); const key = await ev('compilerPassKey'); await command('tbCompiler_Restart'); await tb.sleep(300); const during = await win(); await until('new compiler', `compilerPassKey !== ${J(key)} && !!context.projectLoaded.value && !lockUICount`); await tb.sleep(1500); return { before, during, after: await win() }; });
    const after = async () => { await tb.sleep(600); const at = await win(); await press(); return { at, pressed: await win(), names: await names(), shape: await shape() }; };
    await fact('floating and hidden first, then the saved layout that has it', async () => { await visible(false); await use('WithTool'); return after(); });
    await fact('the default used with it docked and shown', async () => { await use('<DEFAULT>'); return after(); });
    await fact('floating and closed first, then the default', async () => { await ev(`addInEvents.toolWindowClose({ id: toolWindowsById[${J(GS)}].toolWindowId }); 0`); await use('<DEFAULT>'); return after(); });
    await fact('a layout saved with it floating, and used with it hidden first', async () => { await float(PANEL, 220, 160, 420, 300); await ev(`saveCurrentPanelLayoutAs('Floats'); 0`); await visible(false); await use('Floats'); return after(); });
    // the last: the page is left with a tool window it has closed and still lists
    await fact('the default used while it floats and is shown', async () => { const before = await win(); await use('<DEFAULT>'); return { before, ...(await after()) }; });
    await fact('and the saved one that has it', async () => { await use('WithTool'); return after(); });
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
