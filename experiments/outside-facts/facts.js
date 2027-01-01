// What the plan of the private clipboard, the network and the shell is to rest on (plan/PLAN-outside.md), the IDE's side. Run by facts.mjs:
//   tblaunch ide <project> ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {case, ports, hits}. results.json under --out.
const p = JSON.parse(await tb.readFile(tb.readDirs[0] + '/params.json', 'utf8'));
const J = JSON.stringify;
const facts = [];
const ev = (js, promise) => tb.evaluate(js, promise ? { awaitPromise: true } : undefined);
const until = async (what, js, ms = 25000) => { if (!(await tb.poll(() => ev(js).catch(() => null), { timeout: ms, interval: 100 }))) throw new Error(`no ${what} in ${ms} ms`); };
const save = (failed) => tb.writeFile('results.json', J({ facts, failed }, null, 1), 'utf8');
async function fact(name, act) {
  let got;
  try { got = await act(); } catch (e) { got = { threw: String(e.message || e) }; }
  facts.push({ name, got });
  await save('ended after ' + name);
  await tb.log('facts: ' + name);
}
const MAIN = "fs.tree.resolvePath('twinbasic:/DebuggerFacts/Sources/Startup.twin')";
const ready = async () => {
  await until('project', "typeof fs !== 'undefined' && !!fs.tree && !!" + MAIN + " && context.projectLoaded.value");
  await until('compiler', "!!debugSocket && !!lspSocket && lockUICount === 0");
  await tb.sleep(1500);
  await ev(`new Promise((ok) => { setTimeout(ok, 4000); openEditors.openFile(${MAIN}, false, false, false, 1, 1, undefined, () => setTimeout(ok, 500)); })`, true);
};

async function clipboardCase() {
  await ready();
  const key = async (k, mods = 2) => {
    const base = { key: k, code: 'Key' + k.toUpperCase(), windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0), nativeVirtualKeyCode: k.toUpperCase().charCodeAt(0), modifiers: mods };
    await tb.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
    await tb.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await tb.sleep(400);
  };
  // every way in and out is noted: the web API, the page's two requests of the compiler, the browser's own events
  await ev(`(() => {
    window.__log = []; const say = (t) => window.__log.push(t);
    const c = navigator.clipboard, real = window.__real = { readText: c.readText.bind(c), writeText: c.writeText.bind(c), read: c.read.bind(c), write: c.write.bind(c) };
    for (const k of Object.keys(real)) c[k] = (...a) => { say('api ' + k); return (window.__ours ? window.__ours[k] : real[k])(...a); };
    const proto = Object.getPrototypeOf(debugSocket), request = proto.request;
    proto.request = function (m, a, then) { if (/lipboardIDE/.test(m)) { say('compiler ' + m); if (window.__ours) return window.__ours.compiler(m, a, then); } return request.apply(this, arguments); };
    for (const t of ['copy', 'cut', 'paste']) window.addEventListener(t, (e) => { say((e.isTrusted ? 'event ' : 'our event ') + t); if (window.__ours && e.isTrusted) window.__ours.event(e); }, true);
    window.__take = () => window.__log.splice(0);
    return 1; })()`);
  // what the system's clipboard holds, here the station's own, read past the hook
  const system = () => ev("window.__real.read().then(async (l) => { const o = {}; for (const i of l) for (const t of i.types) o[t] = (await (await i.getType(t)).text()).slice(0, 120); return o; }, (e) => 'refused: ' + e)", true);
  const mark = (t) => ev(`window.__real.writeText(${J(t)}).then(() => 1, (e) => 'refused: ' + e)`, true);
  const entry = (v, from = 0, to = v.length) => ev(`debugConsoleEntry.focus(); debugConsoleEntry.value = ${J(v)}; debugConsoleEntry.setSelectionRange(${from}, ${to}); 0`);
  const entryNow = () => ev('debugConsoleEntry.value');
  const line = (n) => ev(`editor.focus(); editor.setSelection(new monaco.Range(${n}, 1, ${n}, 12)); editor.getModel().getValueInRange(editor.getSelection())`);
  const take = () => ev('window.__take()');

  // the station's clipboard begins empty: one that holds something may be the user's, and is neither written to nor shown
  const first = await system();
  if (typeof first !== 'object' || Object.keys(first).length) throw new Error('the clipboard is not an empty one of our own: nothing was written to it' + (typeof first === 'string' ? ' (it could not be read: ' + first.slice(0, 120) + ')' : ''));
  await fact('the clipboard at the start, and that the page has the focus', async () => ({ system: await system(), focused: await ev('document.hasFocus()') }));
  await fact('Ctrl+V in the DEBUG CONSOLE with nothing on the clipboard', async () => { await entry(''); await take(); await key('v'); return { ways: await take(), value: await entryNow() }; });
  await fact('the commands that use the clipboard', () => ev("Object.keys(ideCommands).filter((k) => /clipboard|paste|_cut|_copy/i.test(k))"));
  const rounds = async (label) => {
    await fact(label + ': Ctrl+C in the code editor', async () => { await mark('SYSTEM'); const text = await line(1); await take(); await key('c'); return { text, ways: await take(), system: await system(), ours: await ev('window.__ours && window.__ours.held') }; });
    await fact(label + ': Ctrl+V in the code editor, a line lower', async () => { const before = await ev('editor.getModel().getLineCount() + editor.getModel().getLineContent(2)'); await ev('editor.focus(); editor.setPosition({ lineNumber: 2, column: 1 }); 0'); await take(); await key('v'); await tb.sleep(500); const r = { ways: await take(), before, after: await ev('editor.getModel().getLineCount() + editor.getModel().getLineContent(2)') }; await ev("editor.trigger('x', 'undo'); 0"); return r; });
    await fact(label + ': Ctrl+X in the code editor', async () => { await mark('SYSTEM'); const text = await line(1); await take(); await key('x'); await tb.sleep(300); const r = { text, line: await ev('editor.getModel().getLineContent(1)'), ways: await take(), system: await system(), ours: await ev('window.__ours && window.__ours.held') }; await ev("editor.trigger('x', 'undo'); 0"); return r; });
    await fact(label + ': Ctrl+C in a text box of the page', async () => { await mark('SYSTEM'); await entry('console words', 0, 7); await take(); await key('c'); return { ways: await take(), system: await system(), ours: await ev('window.__ours && window.__ours.held'), value: await entryNow() }; });
    await fact(label + ': Ctrl+X in it', async () => { await mark('SYSTEM'); await entry('console words', 0, 8); await take(); await key('x'); return { ways: await take(), system: await system(), ours: await ev('window.__ours && window.__ours.held'), value: await entryNow() }; });
    await fact(label + ': Ctrl+V in it', async () => { await entry('[]', 1, 1); await take(); await key('v'); const r = { ways: await take(), value: await entryNow() }; await key('z'); r.afterUndo = await entryNow(); return r; });
    await fact(label + ': the same in a box in a shadow root, as an add-in has', async () => {
      await mark('SYSTEM');
      await ev("(() => { const h = document.createElement('div'); h.id = 'factsHost'; h.style.cssText = 'position:fixed;left:0;top:0;z-index:99999'; h.attachShadow({ mode: 'open' }).innerHTML = '<input value=\"shadow words\">'; document.body.append(h); const i = h.shadowRoot.querySelector('input'); i.focus(); i.setSelectionRange(0, 6); return 1; })()");
      await take(); await key('c'); const copied = { ways: await take(), system: await system(), ours: await ev('window.__ours && window.__ours.held') };
      await ev("document.getElementById('factsHost').shadowRoot.querySelector('input').setSelectionRange(12, 12); 0"); await key('v');
      const r = { ...copied, value: await ev("document.getElementById('factsHost').shadowRoot.querySelector('input').value") };
      await ev("document.getElementById('factsHost').remove(); 0"); return r;
    });
    await fact(label + ": the Project Explorer's Copy and Paste, and Copy Name", async () => {
      await mark('SYSTEM');
      await ev(MAIN + '.select(); 0'); await take();
      await ev('ideCommands.tbProjectExplorer_SelectedItemsClipboardCopy.internalAction(); 0'); await tb.sleep(400);
      const r = { copy: await take(), system: await system(), ours: await ev('window.__ours && window.__ours.held') };
      await ev('ideCommands.tbProjectExplorer_ClipboardPaste.internalAction(); 0'); await tb.sleep(1500);
      r.paste = await take(); r.files = await ev("Object.keys(fs.tree.resolvePath('twinbasic:/DebuggerFacts/Sources').entries)");
      await ev('ideCommands.tbProjectExplorer_SelectedItemsClipboardCopyName.internalAction(); 0'); await tb.sleep(400);
      r.name = await take(); r.systemAfterName = await system(); return r;
    });
    await fact(label + ": document.execCommand('copy'), as the Object Browser's", async () => { await mark('SYSTEM'); await entry('by a command', 0, 2); await take(); const ran = await ev("document.execCommand('copy')"); await tb.sleep(300); return { ran, ways: await take(), system: await system(), ours: await ev('window.__ours && window.__ours.held') }; });
  };
  await rounds('as it is');

  // a store of our own in place of the system's
  await ev(`(() => {
    const held = { text: null, html: null };
    const put = (text, html = null) => { held.text = text; held.html = html; };
    const textOf = (t) => (t && typeof t.selectionStart === 'number' ? t.value.slice(t.selectionStart, t.selectionEnd) : String(getSelection()));
    window.__ours = { held,
      readText: async () => held.text ?? '', writeText: async (t) => put(String(t)),
      read: async () => { const o = {}; if (held.text !== null) o['text/plain'] = new Blob([held.text], { type: 'text/plain' }); if (held.html !== null) o['text/html'] = new Blob([held.html], { type: 'text/html' }); return Object.keys(o).length ? [new ClipboardItem(o)] : []; },
      write: async (l) => { let text = null, html = null; for (const i of l) for (const t of i.types) { const s = await (await i.getType(t)).text(); if (t === 'text/html') html = s; else if (t === 'text/plain') text = s; } put(text, html); },
      compiler(m, a, then) { if (m === 'copyClipboardIDE') { put(a.text); held.extra = a.extraData; setTimeout(() => then && then({ success: true, body: {} }), 0); } else setTimeout(() => then({ success: true, body: { text: held.text ?? '', extraData: held.extra ?? 0 } }), 0); },
      event(e) {
        e.preventDefault(); e.stopImmediatePropagation();
        const t = e.composedPath()[0], d = new DataTransfer();
        if (e.type === 'paste' && held.text !== null) d.setData('text/plain', held.text);
        const taken = !t.dispatchEvent(new ClipboardEvent(e.type, { clipboardData: d, bubbles: true, cancelable: true, composed: true }));
        if (e.type === 'paste') { if (!taken && held.text) document.execCommand('insertText', false, held.text); return; }
        const s = taken ? d.getData('text/plain') : textOf(t);
        if (s) { put(s); if (e.type === 'cut' && !taken) document.execCommand('delete'); }
      } };
    return 1; })()`);
  await rounds('with a store of ours');
}

// a page in a frame and the web panel: whether each reaches the system's clipboard, and whether a script put in every document stops it
// (blocker.js, which works where the address has "block"); and whether the page can call its host and wait for the answer, in a paste too
async function frameCase() {
  await ready();
  const A = 'http://127.0.0.1:' + p.ports.a, HITS = 'http://localhost:' + p.hits + '/';
  const system = () => ev("window.focus(); navigator.clipboard.read().then(async (l) => { const o = {}; for (const i of l) for (const t of i.types) o[t] = (await (await i.getType(t)).text()).slice(0, 120); return o; }, (e) => 'refused: ' + e)", true);
  const mark = () => ev("window.focus(); navigator.clipboard.writeText('SYSTEM').then(() => 1, (e) => 'refused: ' + e)", true);
  const said = async (who) => { const all = []; await tb.poll(async () => { all.push(...JSON.parse(await ev(`fetch(${J(HITS)}).then((r) => r.text())`, true)).hits); return all.some((h) => h.includes(who + '-done')); }, { timeout: 15000, interval: 200 }); return all.filter((h) => h.includes('/said/')).map((h) => decodeURIComponent(h.split('/said/')[1])); };
  const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await tb.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
  const first = await system();
  if (typeof first !== 'object' || Object.keys(first).length) throw new Error('the clipboard is not an empty one of our own: nothing was written to it');
  await fact('20 calls of the host that wait for the answer', () => ev("(() => { const h = chrome.webview.hostObjects.sync.hostAppObject, t = performance.now(); let v; for (let i = 0; i < 20; i++) v = h.GetOSTextScaleFactor(); return { v, ms: Math.round(performance.now() - t) }; })()"));
  await fact('one inside a paste event', async () => {
    await mark();
    await ev("debugConsoleEntry.focus(); debugConsoleEntry.value = ''; window.addEventListener('paste', (e) => { const t = performance.now(); try { window.__sync = { trusted: e.isTrusted, v: chrome.webview.hostObjects.sync.hostAppObject.GetOSTextScaleFactor(), ms: performance.now() - t }; } catch (x) { window.__sync = String(x); } }, { capture: true, once: true }); 0");
    const base = { key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, nativeVirtualKeyCode: 86, modifiers: 2 };
    await tb.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base }); await tb.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base }); await tb.sleep(400);
    return { sync: await ev('window.__sync'), value: await ev('debugConsoleEntry.value') };
  });
  for (const mode of ['free', 'block']) {
    await fact('a page in a frame copies and reads, ' + mode, async () => {
      const m = await mark();
      await ev(`(() => { const i = document.createElement('iframe'); i.id = 'factsFrame'; i.allow = 'clipboard-read; clipboard-write'; i.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:200px;z-index:99999;background:#fff'; i.src = '${A}/copier?${mode}&who=frame'; document.body.append(i); return 1; })()`);
      await tb.sleep(1500); await click(100, 100);
      const r = { marked: m, said: await said('frame'), system: await system() };
      await ev("document.getElementById('factsFrame').remove(); 0"); return r;
    });
    await fact('the web panel copies and reads, ' + mode, async () => {
      const m = await mark();
      await ev(`hostAppObject.SetAdditionalWebview2Url('${A}/copier?${mode}&who=panel'); hostAppObject.SetAdditionalWebview2Pos(100, 100, 400, 300); hostAppObject.SetAdditionalWebview2Visibility(true); 0`);
      const r = { marked: m, said: await said('panel') };
      await ev("hostAppObject.SetAdditionalWebview2Visibility(false); 0"); await tb.sleep(300); await click(5, 5); r.system = await system(); return r;
    });
  }
  await mark();
}

async function networkCase() {
  const A = 'http://127.0.0.1:' + p.ports.a, B = 'http://127.0.0.1:' + p.ports.b, HITS = 'http://localhost:' + p.hits + '/';
  const byProxy = p.case === 'proxy' || p.case === 'quiet', attach = p.case === 'attach';
  // before anything else: no request to the page's own servers leaves, whatever a step does
  const seen = [];
  let pass = () => false, failing = true, held = 0;
  const own = await tb.poll(() => ev('location.origin').then((o) => (/^http/.test(o) ? o : null), () => null), { timeout: 20000, interval: 50 });
  await tb.subscribe('Fetch.requestPaused');
  // a frame or a worker of another process is a target of its own, spoken to through the page's
  let serial = 0;
  const toTarget = (sessionId, method, params) => tb.cdp('Target.sendMessageToTarget', { sessionId, message: J({ id: ++serial, method, params }) }).catch((x) => seen.push('not sent: ' + x));
  const onPaused = ({ requestId, request, resourceType, redirectedRequestId }, where, answer) => {
    held++;
    const free = request.url.startsWith(own) || request.url.startsWith(HITS) || /^(data|blob):/.test(request.url);
    if (!free) seen.push(request.method + ' ' + request.url.replace(A, 'a').replace(B, 'b') + ' ' + resourceType + (redirectedRequestId ? ' after a redirect' : '') + where);
    const through = free || (!failing && /^http:\/\/127\.0\.0\.1:/.test(request.url)) || pass(request.url);
    answer(through ? 'Fetch.continueRequest' : 'Fetch.failRequest', through ? { requestId } : { requestId, errorReason: 'BlockedByClient' });
  };
  const PATTERNS = { patterns: [{ urlPattern: 'http://*' }, { urlPattern: 'https://*' }] };
  tb.on((e) => {
    if (e.name === 'Fetch.requestPaused') onPaused(e.params, '', (k, v) => tb.cdp(k, v).catch(() => {}));
    if (e.name === 'Target.attachedToTarget') { const { sessionId, targetInfo } = e.params; seen.push('attached: ' + targetInfo.type); toTarget(sessionId, 'Fetch.enable', PATTERNS); toTarget(sessionId, 'Runtime.runIfWaitingForDebugger', {}); }
    if (e.name === 'Target.receivedMessageFromTarget') { const q = JSON.parse(e.params.message); if (q.error) seen.push('a target refused: ' + q.error.message); if (q.method === 'Fetch.requestPaused') onPaused(q.params, ' in a target', (k, v) => toTarget(e.params.sessionId, k, v)); }
  });
  if (!byProxy) await tb.cdp('Fetch.enable', PATTERNS);
  if (attach) { for (const k of ['Target.attachedToTarget', 'Target.receivedMessageFromTarget']) await tb.subscribe(k); await tb.cdp('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: false }); }
  await ready();
  await fact('asked for by the IDE itself, from its start until the project is open', async () => ({ seen: seen.splice(0), held, own }));
  const reached = async () => JSON.parse(await ev(`fetch(${J(HITS)}).then((r) => r.text())`, true));
  await reached();
  if (!byProxy) await fact('what the hold costs: 50 files of the page, one after another', async () => {
    const js = `(async () => { const t = performance.now(); for (let i = 0; i < 50; i++) await (await fetch(document.querySelector('link[rel=stylesheet]').href, { cache: 'no-store' })).text(); return Math.round(performance.now() - t); })()`;
    const on = await ev(js, true); await tb.cdp('Fetch.disable'); const off = await ev(js, true); await tb.cdp('Fetch.enable', { patterns: [{ urlPattern: 'http://*' }, { urlPattern: 'https://*' }] }); return { msHeld: on, msFree: off };
  });
  const KINDS = {
    'fetch': `fetch('${A}/fetch').then(() => 'answered', (e) => 'failed')`,
    'fetch, POST': `fetch('${A}/post', { method: 'POST', body: 'x' }).then(() => 'answered', () => 'failed')`,
    'XMLHttpRequest': `new Promise((ok) => { const x = new XMLHttpRequest(); x.open('GET', '${A}/xhr'); x.onload = () => ok('answered'); x.onerror = () => ok('failed'); x.send(); })`,
    'an image': `new Promise((ok) => { const i = new Image(); i.onload = () => ok('answered'); i.onerror = () => ok('no picture'); i.src = '${A}/image'; })`,
    'a script': `new Promise((ok) => { const s = document.createElement('script'); s.onload = () => ok('ran'); s.onerror = () => ok('failed'); s.src = '${A}/some.js'; document.head.append(s); })`,
    'a beacon': `navigator.sendBeacon('${A}/beacon', 'x')`,
    'a preconnect': `(() => { const l = document.createElement('link'); l.rel = 'preconnect'; l.href = '${A}'; document.head.append(l); return 'put in'; })()`,
    'an event stream': `new Promise((ok) => { const s = new EventSource('${A}/stream'); s.onerror = () => { s.close(); ok('ended'); }; })`,
    'a WebSocket': `new Promise((ok) => { const s = new WebSocket('ws://127.0.0.1:${p.ports.a}/ws'); s.onopen = () => { s.close(); ok('open'); }; s.onerror = () => ok('failed'); })`,
    'a worker': `new Promise((ok) => { const w = new Worker(URL.createObjectURL(new Blob(["fetch('${A}/worker').then(() => postMessage('answered'), () => postMessage('failed'))"]))); w.onmessage = (e) => ok(e.data); setTimeout(() => ok('nothing'), 3000); })`,
    'a shared worker': `new Promise((ok) => { const w = new SharedWorker(URL.createObjectURL(new Blob(["onconnect = (e) => { const q = e.ports[0]; fetch('${A}/shared').then(() => q.postMessage('answered'), () => q.postMessage('failed')); }"]))); w.port.onmessage = (e) => ok(e.data); setTimeout(() => ok('nothing'), 3000); })`,
    'a frame, its fetch and its WebSocket': `new Promise((ok) => { const got = []; const f = (e) => { if (typeof e.data === 'string') got.push(e.data); }; addEventListener('message', f); const i = document.createElement('iframe'); i.src = '${A}/frame'; document.body.append(i); setTimeout(() => { removeEventListener('message', f); i.remove(); ok(got); }, 2500); })`,
    'a frame of the page, its fetch': `new Promise((ok) => { const i = document.createElement('iframe'); i.srcdoc = "<script>fetch('${A}/srcdoc').then(()=>parent.__sd='answered',()=>parent.__sd='failed')</" + "script>"; document.body.append(i); setTimeout(() => { i.remove(); ok(window.__sd || 'nothing'); }, 1500); })`,
    'a window': `(() => { const w = open('${A}/window'); return w ? 'opened' : 'none'; })()`,
  };
  for (const [mode, fails] of [['let through', false], ['failed', true]]) {
    failing = fails;
    if (byProxy && fails) await ev(`fetch(${J(HITS + 'stop')}).then((r) => r.text())`, true);
    for (const [kind, js] of Object.entries(KINDS)) {
      await fact(`${mode}: ${kind}`, async () => { seen.length = 0; await reached(); const page = await ev(js, true); await tb.sleep(300); const r = await reached(); return { page, seen: seen.slice(), reached: r.hits, ...(byProxy ? { proxied: r.proxied } : {}), connections: r.connections }; });
    }
  }
  failing = true;
  pass = (u) => u.startsWith(A);
  if (!byProxy) await fact('a let through, which redirects to b, which is not', async () => { seen.length = 0; await reached(); const page = await ev(`fetch('${A}/redirect').then((r) => r.url, () => 'failed')`, true); return { page, seen: seen.slice(), reached: (await reached()).hits }; });
  pass = () => false;
  await fact("the package manager's list, failed", async () => { seen.length = 0; const r = await ev("new Promise((ok) => { setTimeout(() => ok('no answer'), 4000); getPackages(() => ok('a list'), (e) => ok('an error')); })", true); return { page: r, seen: seen.slice(), ...(byProxy ? { proxied: (await reached()).proxied } : {}), boxes: await ev("modalDialogs.map((d) => d.innerText.slice(0, 120))") }; });
  await fact("the page's own error report, failed", async () => { seen.length = 0; const r = await ev("fetch('https://twinbasic.com/notify', { method: 'POST', body: '{}' }).then(() => 'answered', () => 'failed')", true); return { page: r, seen: seen.slice(), ...(byProxy ? { proxied: (await reached()).proxied } : {}) }; });
  await fact('the web panel, sent to a', async () => { seen.length = 0; await reached(); await ev(`hostAppObject.SetAdditionalWebview2Url('${A}/panel'); hostAppObject.SetAdditionalWebview2Pos(100, 100, 400, 300); hostAppObject.SetAdditionalWebview2Visibility(true); 0`); await tb.sleep(3500); const r = await reached(); return { seen: seen.slice(), reached: r.hits, proxied: r.proxied }; });
}

let failed = '';
try { await (p.case === 'clipboard' ? clipboardCase() : p.case === 'frame' ? frameCase() : networkCase()); } catch (e) { failed = String(e.stack || e); }
await save(failed);
tb.exit(failed ? 1 : 0);
