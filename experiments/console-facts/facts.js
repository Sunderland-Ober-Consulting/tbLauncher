// The facts plan/PLAN-console-model.md rests on, the IDE's side. Run by facts.mjs:
//   tblaunch ide <work>\console-facts.twinproj ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {unit, flood}. The IDE opens projects/console-facts and waits for its first settle. Then, with
// the console's paths wrapped in the page (the list's addItem, updateItem and clear on its instance; the globals
// debugOutputLine, debugOutputPartial and clearDebugConsole; the debugger socket's event_clearDebugConsole), each
// change of the console is logged with the function it came through and, for a clear, the stack. Measured:
//   start      the console's entries at the settle (class, stamp, text), the list's methods, debugPanelOptions, and
//              the page's globals that look like settings
//   execute    Hello, Partial, ClsTwice, Padded, Markup, ?1+1 and Fails, each typed into the console's input and
//              entered (Hello first by a KeyboardEvent dispatched, and by a key press if that does nothing): the
//              entries it added, the log, the relay's ev lines, and whether and when a "time taken" line came
//   clear      tbDebugConsole_Clear
//   stamps     tbDebugConsole_ToggleShowTimestamps twice: debugPanelOptions.showTimestamps and --timestampsDisplay
//   input      "Hel" typed: the input's value, the completion box and its rows, the selected row
//   flood      Flood <n>: how long, how many entries and wrapped calls
//   close      the project closed: the clear and its stack
// results.json under --out has it all. Exit 0 when every step was measured (whatever the facts are), 1 when one could
// not be.
const t0 = Date.now();
const ms = () => Date.now() - t0;
const p = JSON.parse(await tb.readFile(tb.readDirs[0] + '/params.json', 'utf8'));
const LIMIT = 60000;
const RUN_LIMIT = 15000;

const HOOK = `(() => {
  if (window.__cf) return 'again';
  const cf = (window.__cf = { log: [], depth: [] });
  const decode = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.textContent; };
  const entry = (html) => {
    const s = String(html);
    const m = /^<span class='([^']*)'>/.exec(s);
    const ts = /<span class='ts'[^>]*>([^<]*)<\\/span>/.exec(s);
    const i = s.indexOf('</span>');
    return { cls: m ? m[1] : null, ts: ts ? ts[1] : null, text: decode(i < 0 ? s : s.substr(i + 7)), len: s.length };
  };
  cf.entry = entry;
  const via = () => cf.depth.length ? cf.depth[cf.depth.length - 1] : null;
  const push = (o) => { if (cf.log.length < 400000) cf.log.push({ at: Math.round(performance.now()), via: via(), ...o }); else cf.dropped = (cf.dropped || 0) + 1; };
  const list = debugConsoleContent;
  const add = list.addItem, upd = list.updateItem, clr = list.clear;
  cf.methods = { addItem: typeof add, updateItem: typeof upd, clear: typeof clr,
    contentDivIsList: !!(debugConsoleOutput && debugConsoleOutput.contentDiv === list) };
  list.addItem = function (html) { const r = add.apply(this, arguments); push({ op: 'add', index: r, ...entry(html) }); return r; };
  if (typeof upd === 'function') list.updateItem = function (index, html) { push({ op: 'update', index, ...entry(html) }); return upd.apply(this, arguments); };
  if (typeof clr === 'function') list.clear = function () { push({ op: 'listClear', held: list.dataNodes.length }); return clr.apply(this, arguments); };
  const wrapGlobal = (name, extra) => {
    const f = window[name];
    if (typeof f !== 'function') { cf.methods[name] = typeof f; return; }
    cf.methods[name] = 'function';
    window[name] = function () {
      cf.depth.push(name);
      try {
        if (extra) extra.apply(this, arguments);
        return f.apply(this, arguments);
      } finally { cf.depth.pop(); }
    };
  };
  wrapGlobal('debugOutputLine', (text, cls) => push({ op: 'call', fn: 'debugOutputLine', cls: cls === undefined ? null : cls, text: String(text).slice(0, 200) }));
  wrapGlobal('debugOutputPartial', (text, cls, html, time) => push({ op: 'call', fn: 'debugOutputPartial', cls, html: !!html, time: time === undefined ? null : time, text: String(text).slice(0, 200) }));
  wrapGlobal('clearDebugConsole', () => push({ op: 'call', fn: 'clearDebugConsole', held: list.dataNodes.length,
    closing: typeof isClosingProject === 'undefined' ? null : !!isClosingProject, stack: String(new Error().stack).slice(0, 900) }));
  const sock = typeof debugSocket !== 'undefined' && debugSocket ? Object.getPrototypeOf(debugSocket) : null;
  if (sock && typeof sock.event_clearDebugConsole === 'function') {
    const f = sock.event_clearDebugConsole;
    sock.event_clearDebugConsole = function () { cf.depth.push('event_clearDebugConsole'); try { return f.apply(this, arguments); } finally { cf.depth.pop(); } };
    cf.methods.event_clearDebugConsole = 'function';
  } else cf.methods.event_clearDebugConsole = sock ? typeof sock.event_clearDebugConsole : 'no debugSocket';
  return 'wrapped';
})()`;

const ENTRIES = (from) => `debugConsoleContent.dataNodes.slice(${from}).map((h) => window.__cf.entry(h))`;
const count = () => tb.evaluate('debugConsoleContent.dataNodes.length');
const logSince = (n) => tb.evaluate(`window.__cf.log.slice(${n})`);
const logLen = () => tb.evaluate('window.__cf.log.length');
const evSince = (s) => tb.events(s).filter((m) => m.event === 'ev' && /debugger|clearDebugConsole|terminat|stopped|exited|output/i.test(m.text || '')).map((m) => m.text).slice(0, 200);
const kindsSince = (s) => [...new Set(tb.events(s).map((m) => m.event))];
const takenCount = () => tb.evaluate(`debugConsoleContent.dataNodes.filter((h) => window.__cf.entry(h).text.includes('time taken')).length`);

async function enter(text, how) {
  if (how === 'event') {
    await tb.evaluate(`(() => { const i = debugConsoleEntry; i.focus(); i.value = ${JSON.stringify(text)};
      i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true })); })()`);
  } else {
    await tb.evaluate(`(() => { const i = debugConsoleEntry; i.focus(); i.value = ${JSON.stringify(text)}; })()`);
    await tb.page.key('Enter');
  }
}

// one line entered: what it added, until its "time taken" line or RUN_LIMIT
async function execute(text, how = 'key', limit = RUN_LIMIT, until = null) {
  const n0 = await count();
  const l0 = await logLen();
  const taken0 = await takenCount();
  const s = tb.seq();
  const t = ms();
  await enter(text, how);
  let echoed = null;
  const done = await tb.poll(async () => {
    if (echoed === null && (await logLen()) > l0) echoed = ms() - t;
    if ((await takenCount()) > taken0) return 'timeTaken';
    if (until && (await tb.evaluate(`debugConsoleContent.dataNodes.some((h) => window.__cf.entry(h).text.includes(${JSON.stringify(until)}))`))) return 'until';
    return null;
  }, { timeout: limit, interval: 100 });
  const r = { text, how, end: done || 'limit', ms: ms() - t, echoedMs: echoed, kinds: kindsSince(s), ev: evSince(s) };
  if (!until) {
    await tb.page.frames(2);
    r.entries = await tb.evaluate(ENTRIES(0));
    r.entriesBefore = n0;
    r.log = await logSince(l0);
  } else {
    r.entryCount = await count();
    r.logCalls = await tb.evaluate(`(() => { const c = {}; for (const e of window.__cf.log.slice(${l0})) { const k = e.op + (e.fn ? ':' + e.fn : '') + (e.via ? '<' + e.via : ''); c[k] = (c[k] || 0) + 1; } return c; })()`);
    r.lastEntries = await tb.evaluate(`debugConsoleContent.dataNodes.slice(-3).map((h) => window.__cf.entry(h))`);
  }
  await tb.log(`facts: ${text}: ${r.end} after ${r.ms} ms`);
  return r;
}

const results = { unit: p.unit };
let failed = null;
try {
  await tb.waitFor('compiler', { since: 0, timeout: LIMIT });
  await tb.ide.settled({ since: 0, timeout: LIMIT });
  const up = await tb.poll(() => tb.evaluate(`typeof debugConsoleContent !== 'undefined' && !!debugConsoleContent && !!debugConsoleContent.dataNodes && typeof debugConsoleEntry !== 'undefined' && !!debugConsoleEntry`), { timeout: LIMIT, interval: 100 });
  if (!up) throw new Error('the console never came');
  results.start = {
    atMs: ms(),
    hook: await tb.evaluate(HOOK),
    methods: await tb.evaluate('window.__cf.methods'),
    entries: await tb.evaluate(`debugConsoleContent.dataNodes.map((h) => window.__cf.entry(h))`),
    options: await tb.evaluate('({ ...debugPanelOptions })'),
    useCachedItemHeights: await tb.evaluate('debugConsoleContent.useCachedItemHeights === undefined ? "undefined" : debugConsoleContent.useCachedItemHeights'),
    settingGlobals: await tb.evaluate(`Object.keys(window).filter((k) => /setting|option/i.test(k)).slice(0, 80)`),
    timeTakenSetting: await tb.evaluate(`(() => { const out = {};
      for (const k of Object.keys(window)) { try { const v = window[k]; if (v && typeof v === 'object' && !Array.isArray(v) && Object.prototype.hasOwnProperty.call(v, 'debugger.consoleLogTimeTaken')) out[k] = v['debugger.consoleLogTimeTaken']; } catch (e) {} }
      return out; })()`),
  };
  await tb.log(`facts: start ${JSON.stringify({ hook: results.start.hook, methods: results.start.methods, entries: results.start.entries.length })}`);

  results.execute = [];
  const first = await execute('Hello', 'event', 5000);
  results.execute.push(first);
  if (first.echoedMs === null) results.execute.push(await execute('Hello', 'key'));
  for (const line of ['Partial', 'ClsTwice', 'Padded', 'Markup', '?1+1', 'Fails']) {
    results.execute.push(await execute(line));
    await tb.ide.resetUi();
  }
  results.dialogsAfterFails = await tb.ide.dialogs();

  let l0 = await logLen();
  const n0 = await count();
  await tb.ide.command('tbDebugConsole_Clear');
  await tb.page.frames(2);
  results.clear = { held: n0, after: await count(), log: await logSince(l0) };

  results.stamps = [];
  for (let i = 0; i < 2; i++) {
    const before = await tb.evaluate('!!debugPanelOptions.showTimestamps');
    await tb.ide.command('tbDebugConsole_ToggleShowTimestamps');
    await tb.page.frames(2);
    results.stamps.push({ before, after: await tb.evaluate('!!debugPanelOptions.showTimestamps'),
      css: await tb.evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--timestampsDisplay').trim()`) });
  }

  await tb.evaluate(`(() => { const i = debugConsoleEntry; i.value = ''; i.focus(); })()`);
  await tb.page.type('Hel');
  const box = `(() => {
    const b = typeof debugConsoleEntryIntellisenseBox === 'undefined' ? null : debugConsoleEntryIntellisenseBox;
    const l = typeof debugConsoleEntryIntellisenseList === 'undefined' ? null : debugConsoleEntryIntellisenseList;
    const el = b && (b.nodeType ? b : b.panelDiv || b.div || null);
    const shown = !!(el && el.isConnected && el.offsetParent !== null && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden');
    return { value: debugConsoleEntry.value, boxType: b === null ? null : (b.nodeType ? 'element' : typeof b), boxKeys: b && !b.nodeType ? Object.keys(b).slice(0, 30) : null,
      shown, listKeys: l ? Object.keys(l).slice(0, 40) : null,
      rows: l && Array.isArray(l.dataNodes) ? l.dataNodes.slice(0, 12).map((h) => window.__cf.entry(h).text) : null,
      selected: typeof debugConsoleEntryIntellisenseListItemSelectedIndex === 'undefined' ? null : debugConsoleEntryIntellisenseListItemSelectedIndex };
  })()`;
  const shown = await tb.poll(async () => { const b = await tb.evaluate(box); return b.shown ? b : null; }, { timeout: 3000, interval: 100 });
  results.input = { shown: !!shown, state: shown || (await tb.evaluate(box)) };
  await tb.page.key('Escape');
  await tb.page.frames(2);
  results.input.afterEscape = await tb.evaluate(box);
  await tb.evaluate(`(() => { debugConsoleEntry.value = ''; })()`);

  results.flood = await execute(`Flood ${p.flood}`, 'key', LIMIT, 'flood done');

  l0 = await logLen();
  await tb.ide.closeProject({ timeout: LIMIT });
  await tb.page.frames(2);
  results.close = { log: await logSince(l0), after: await count() };
  results.dropped = await tb.evaluate('window.__cf.dropped || 0');
} catch (e) {
  failed = e.message;
}
results.failed = failed;
await tb.writeFile('results.json', JSON.stringify(results, null, 2), 'utf8');
tb.exit(failed ? 1 : 0);
