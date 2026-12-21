// tb.page and tb.ide: conveniences over the runner's primitives (plan/PLAN-webview-ide.md section 26; the draft is
// webview-ide-tb-api-draft.md in the shared notes). JavaScript only, over tb.cdp, tb.evaluate, tb.poll, tb.sleep,
// tb.writeFile, tb.answerDialog and the events: no host op of its own.
//   tb.page  a browser page, any page: CDP and the DOM, nothing of twinBASIC.
//   tb.ide   the twinBASIC IDE page: its globals and classes, which can change between IDE builds.
// A function body over `tb`: Runner.twin's RunBootstrapHtml wraps it into the runner's bootstrap, the resource
// RUNNER\runner-bootstrap.js ("// @TB-STD@" there). tools/tb-control.mjs and s5/node-tb.mjs run it as
// new Function("tb", ...) on a tb of their own, so a script runs the same over the control channel and against the
// shipped IDE.
// It removes nothing: every primitive stays as it was.

const json = JSON.stringify;
// the viewport setViewport set (parkMouse and captureScreenshot's snap use it), else the page's own
let viewport = null;
const size = async () => viewport || tb.evaluate('({ width: innerWidth, height: innerHeight, scale: devicePixelRatio })');

// ---- tb.page ----------------------------------------------------------------------------------------------------

const KEYS = {
  Escape: 27, Enter: 13, Tab: 9, Backspace: 8, Delete: 46, Insert: 45, Space: 32, Home: 36, End: 35,
  PageUp: 33, PageDown: 34, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40,
};
// a key's {key, code, windowsVirtualKeyCode}: the names above, F1-F12, a letter or a digit
function keyOf(name) {
  if (KEYS[name] !== undefined) return { key: name === 'Space' ? ' ' : name, code: name, vk: KEYS[name] };
  const f = /^F([1-9]|1[0-2])$/.exec(name);
  if (f) return { key: name, code: name, vk: 111 + Number(f[1]) };
  if (/^[A-Za-z]$/.test(name)) return { key: name, code: 'Key' + name.toUpperCase(), vk: name.toUpperCase().charCodeAt(0) };
  if (/^[0-9]$/.test(name)) return { key: name, code: 'Digit' + name, vk: name.charCodeAt(0) };
  throw new Error(`tb.page.key: no key named ${json(name)}`);
}
const modifierBits = (m = {}) => (m.alt ? 1 : 0) | (m.ctrl ? 2 : 0) | (m.meta ? 4 : 0) | (m.shift ? 8 : 0);
const RECT_JS = (sel) => `(() => {
  const e = document.querySelector(${json(sel)});
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return r.width && r.height ? { x: r.x, y: r.y, width: r.width, height: r.height } : null;
})()`;
const QUIET_CSS =
  '*,*::before,*::after{animation:none !important;transition:none !important;caret-color:transparent !important;scroll-behavior:auto !important}' +
  '.monaco-editor .cursors-layer{visibility:hidden !important}';
// ---- the docs repo's screenshot modules ---------------------------------------------------------------------------
// The docs repo is canonical for the code that judges and settles a capture (the owner, 2026-12-19;
// plan/PLAN-tb-std-shared.md): its scripts/lib/shot-change.mjs (the noise rule), shot-settle.mjs (how the captures
// settle), png-decode.mjs (a PNG's pixels) and what they import, as they are. tblaunch carries them as resources
// (RUNNER\, from the docs checkout through tBLaunch.json), and RunBootstrapHtml puts their texts in SHARED in place of
// the line below; tools/tb-control.mjs and s5/node-tb.mjs put the docs checkout's in. Each is imported once, at the
// first capture that needs one: from a blob: URL in a page, a data: URL in Node, its relative imports made the URLs of
// the others.
// @SHARED@
const SHARED_IMPORT = /((?:^|\n)\s*(?:import|export)\b[^;'"]*?\bfrom\s*)(["'])\.\/([\w.-]+\.mjs)\2/g;
let sharedModules = null;
const shared = () => (sharedModules ??= loadShared());
async function loadShared() {
  if (typeof SHARED === 'undefined') throw new Error('tb-std: the docs repo\'s modules were not given (SHARED)');
  const urls = new Map();
  const urlOf = (name) => {
    if (urls.has(name)) {
      if (!urls.get(name)) throw new Error(`tb-std: ${name} imports itself, through others`);
      return urls.get(name);
    }
    if (typeof SHARED[name] !== 'string') throw new Error(`tb-std: no docs module ${name}`);
    urls.set(name, null);
    const text = SHARED[name].replace(SHARED_IMPORT, (_, head, q, dep) => `${head}${q}${urlOf(dep)}${q}`) + `\n//# sourceURL=tblaunch-docs/${name}`;
    const url = typeof window !== 'undefined'
      ? URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))
      : `data:text/javascript;charset=utf-8,${encodeURIComponent(text)}`;
    urls.set(name, url);
    return url;
  };
  const [change, settle, png] = await Promise.all(['shot-change.mjs', 'shot-settle.mjs', 'png-decode.mjs'].map((n) => import(urlOf(n))));
  return { change, settle, png };
}
const bytesOf = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const VISIBLE_TEXT_JS = `(() => {
  const out = [];
  const take = (e) => { if (e.innerText) out.push(e.innerText); };
  const values = (root) => {
    for (const e of root.querySelectorAll("input, textarea")) if (e.value && e.getBoundingClientRect().width) out.push(e.value);
  };
  const walk = (root) => {
    for (const e of root.querySelectorAll("*")) {
      if (e.shadowRoot) {
        for (const k of e.shadowRoot.children) take(k);
        values(e.shadowRoot);
        walk(e.shadowRoot);
      }
    }
  };
  take(document.body);
  values(document);
  walk(document);
  return out.join("\\n");
})()`;

const page = {
  // Emulation.setDeviceMetricsOverride, not a phone
  async setViewport({ width, height, scale = 1 }) {
    await tb.cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
    viewport = { width, height, scale };
  },
  // {x, y, width, height} of the first element matching a selector, or null (none, or no size)
  rect: (selector) => tb.evaluate(RECT_JS(selector)),
  // the rect once there, or null after timeout ms
  waitForSelector: (selector, { timeout = 10000, interval = 100 } = {}) => tb.poll(() => page.rect(selector), { timeout, interval }),
  // a rect rounded out to whole device pixels, inside the viewport
  async snap(r) {
    const v = await size();
    const s = v.scale || 1;
    const x0 = Math.max(0, Math.floor(r.x * s) / s);
    const y0 = Math.max(0, Math.floor(r.y * s) / s);
    const x1 = Math.min(v.width, Math.ceil((r.x + r.width) * s) / s);
    const y1 = Math.min(v.height, Math.ceil((r.y + r.height) * s) / s);
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  },
  mouseMove: (x, y) => tb.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }),
  // the mouse to the bottom-left corner, off anything that reacts to a hover
  async parkMouse() {
    const v = await size();
    await page.mouseMove(2, v.height - 10);
  },
  // a real click (CDP input: a DOM .click() does nothing on the IDE's controls), at a point or a selector's centre
  async click(x, y, options) {
    if (typeof x === 'string') {
      const r = await page.rect(x);
      if (!r) throw new Error(`tb.page.click: nothing shown matches ${json(x)}`);
      options = y;
      x = r.x + r.width / 2;
      y = r.y + r.height / 2;
    }
    const { button = 'left', count = 1, ...mods } = options || {};
    const modifiers = modifierBits(mods);
    await tb.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers });
    for (const type of ['mousePressed', 'mouseReleased']) await tb.cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount: count, modifiers });
  },
  // a key pressed and let go: Escape, Enter, Tab, F5, ArrowDown, a letter...; {ctrl, shift, alt, meta}
  async key(name, mods = {}) {
    const k = keyOf(name);
    const base = { key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk, modifiers: modifierBits(mods) };
    await tb.cdp('Input.dispatchKeyEvent', { ...base, type: 'rawKeyDown' });
    await tb.cdp('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
  },
  // text where the focus is, as an input method gives it
  type: (text) => tb.cdp('Input.insertText', { text }),
  // after n animation frames
  frames: (n = 2) =>
    tb.evaluate(`new Promise((done) => { let n = ${Number(n)}; const f = () => (--n > 0 ? requestAnimationFrame(f) : done(true)); requestAnimationFrame(f); })`, { awaitPromise: true }),
  // a stylesheet into the document and every shadow root, once per id
  addStyle: (css, { id = 'tbStyle' } = {}) =>
    tb.evaluate(`(() => {
  const css = ${json(css)};
  const add = (root) => {
    if (root.querySelector(${json('#' + id)})) return;
    const s = document.createElement("style");
    s.id = ${json(id)};
    s.textContent = css;
    (root.head || root).appendChild(s);
  };
  const walk = (root) => {
    add(root);
    for (const e of root.querySelectorAll("*")) if (e.shadowRoot) walk(e.shadowRoot);
  };
  walk(document);
})()`),
  // no animation, transition, smooth scroll or caret
  quiet: () => page.addStyle(QUIET_CSS, { id: 'tbShotQuiet' }),
  // the visible text: the document's and each shadow root's innerText (which leaves out what is not drawn), and the
  // values of shown text boxes, which innerText leaves out
  text: () => tb.evaluate(VISIBLE_TEXT_JS),
  // Page.captureScreenshot: the base64; written to path (under --out) when one is given. clip {x, y, width, height}
  // or selector (its rect); snap rounds the clip out to device pixels. stable (and want) settle the capture by the docs
  // repo's settleCapture (scripts/lib/shot-settle.mjs), as shoot_docs settles its own: with no picture wanted, the
  // first of two captures in a row that are equal (a still page's in-process captures are byte-stable from the first:
  // plan 24), and when none are by the end of 5.5 s, the later of the last two within the noise rule of each other,
  // throwing only when no two were (contract 34). want, a picture's PNG as base64 (contract 52), implies stable: the
  // captures stop at one equal to it, or at two in a row that are equal and within its noise rule; else they go on,
  // further apart, to the end of 5.5 s, and the last two that agreed are taken, as with no picture wanted.
  async captureScreenshot(path, { clip = null, selector = null, snap = false, format = 'png', stable = false, want = null } = {}) {
    if (path && typeof path === 'object') return page.captureScreenshot(null, path);
    if (want != null && typeof want !== 'string') throw new Error('tb.page.captureScreenshot: want is a PNG as base64');
    if (selector) {
      clip = await page.rect(selector);
      if (!clip) throw new Error(`tb.page.captureScreenshot: nothing shown matches ${json(selector)}`);
    }
    if (clip && snap) clip = await page.snap(clip);
    const params = { format };
    if (clip) params.clip = { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: 1 };
    let data;
    if (!stable && want == null) data = (await tb.cdp('Page.captureScreenshot', params)).data;
    else {
      const { settle, png } = await shared();
      // each capture's bytes, and the base64 they came as
      const base64 = new Map();
      const wants = [];
      if (want != null) {
        wants.push(bytesOf(want));
        base64.set(wants[0], want);
      }
      // a PNG that does not decode is no picture: a size equal to none, within no noise of anything
      const decode = async (bytes) => (await png.decodePng(bytes)) ?? { width: NaN, height: NaN, rgba: new Uint8Array(0) };
      const t0 = Date.now();
      let r;
      try {
        r = await settle.settleCapture({
          next: async () => {
            const b64 = (await tb.cdp('Page.captureScreenshot', params)).data;
            const bytes = bytesOf(b64);
            base64.set(bytes, b64);
            return bytes;
          },
          decode,
          wants,
          noise: want == null ? null : {},
          budgetMs: settle.CAPTURE_BUDGET_MS,
          gaps: settle.CAPTURE_GAPS,
          sleep: (ms) => tb.sleep(ms),
        });
      } catch (e) {
        if (/no two captures in a row/.test(e.message)) throw new Error(`tb.page.captureScreenshot: the page kept changing: ${e.message}`);
        throw e;
      }
      if (r.how === 'noise') await tb.log(`tb.page.captureScreenshot: settled by noise: no two captures in a row were equal in ${Date.now() - t0} ms`);
      data = base64.get(r.png);
    }
    if (path) await tb.writeFile(path, data, 'base64');
    return data;
  },
};

// ---- tb.ide -----------------------------------------------------------------------------------------------------

const TOP_MENUS = {
  File: 'rootMenuFile', Edit: 'rootMenuEdit', View: 'rootMenuView', Project: 'rootMenuProject', Format: 'rootMenuFormat',
  Debug: 'rootMenuDebug', Run: 'rootMenuRun', Tools: 'rootMenuTools', 'Add-Ins': 'rootMenuAddins', Window: 'rootMenuWindows',
  Help: 'rootMenuHelp',
};
const THEME_COMMAND = { dark: 'tbTheme_SwitchToDarkMode', light: 'tbTheme_SwitchToLightMode' };
const IS_DARK_JS = `(() => {
  const p = document.createElement("div");
  p.style.background = "var(--themeGeneralPanelBackColor)";
  document.body.appendChild(p);
  const [r, g, b] = getComputedStyle(p).backgroundColor.match(/\\d+/g).map(Number);
  p.remove();
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
})()`;
const LOADED_JS = 'document.fonts.status === "loaded" && [...document.images].every((i) => i.complete)';
const BOX_JS = 'const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };';
const REVEAL_LEFT_JS = `typeof revealedLineTime !== "number" || !revealedLineTime ? 0
  : Math.max(0, 700 - (performance.now() - revealedLineTime))`;
const shown = (since) => tb.events(since).filter((m) => m.event !== 'ev' && m.event !== 'console').map((m) => m.event + (m.why ? `(${m.why})` : ''));
const centre = (r) => page.click(r.x + r.width / 2, r.y + r.height / 2);

const ide = {
  // executeIdeCommand(id): any command of the IDE's, by its id
  command: (id) => tb.evaluate(`executeIdeCommand(${json(id)})`),
  // 'dark' or 'light'; with one, switch to it and wait for the page's fonts and images and two frames
  async theme(want) {
    const dark = await tb.evaluate(IS_DARK_JS);
    if (want === undefined) return dark ? 'dark' : 'light';
    if (!THEME_COMMAND[want]) throw new Error(`tb.ide.theme: no theme ${json(want)}`);
    if (dark === (want === 'dark')) return want;
    await ide.command(THEME_COMMAND[want]);
    if (!(await tb.poll(async () => (await tb.evaluate(IS_DARK_JS)) === (want === 'dark'), { timeout: 10000, interval: 200 }))) {
      throw new Error(`the IDE did not switch to the ${want} theme`);
    }
    if (!(await tb.poll(() => tb.evaluate(LOADED_JS), { timeout: 10000, interval: 100 }))) throw new Error(`the page's images did not load in the ${want} theme`);
    await page.frames();
    return want;
  },

  // the open menu's items, {tag, text, x, y, width, height}; {sub: true} the open submenu's
  menuItems: ({ sub = false } = {}) =>
    tb.evaluate(`(() => [...document.querySelectorAll(${json(sub ? '#contextMenuSUB > *' : '#contextMenu > *')})].map((e) => {
    const r = e.getBoundingClientRect();
    return { tag: e.tagName, text: e.innerText.trim(), x: r.x, y: r.y, width: r.width, height: r.height };
  }))()`),
  // Escape while a menu is open, then the mouse parked
  async closeMenus() {
    if (await page.rect('#contextMenu')) {
      await page.key('Escape');
      await tb.poll(async () => (await ide.menuItems()).length === 0, { timeout: 2000, interval: 50 });
    }
    await page.parkMouse();
    await page.frames();
  },
  // a top menu opened by a real click (the others closed first unless {close: false}): the menu's rect; with an
  // item (the start of its text), that item clicked
  async menu(name, item = null, { close = true } = {}) {
    if (item && typeof item === 'object') return ide.menu(name, null, item);
    if (close) await ide.closeMenus();
    if (!TOP_MENUS[name]) throw new Error(`tb.ide.menu: no top menu ${json(name)}`);
    const r = await page.rect(`#${TOP_MENUS[name]}`);
    if (!r) throw new Error(`there is no ${name} menu`);
    await centre(r);
    if (!(await tb.poll(async () => (await ide.menuItems()).length > 0, { timeout: 5000, interval: 50 }))) throw new Error(`the ${name} menu did not open`);
    await page.frames();
    if (item === null) return page.rect('#contextMenu');
    const it = (await ide.menuItems()).find((i) => i.text.startsWith(item));
    if (!it) throw new Error(`the ${name} menu has no ${item}`);
    await centre(it);
    return it;
  },

  // the page's own modal dialogs, shown ones only, top last: {title, text, x, y, width, height}
  dialogs: () =>
    tb.evaluate(`(() => [...document.querySelectorAll(".modalDialogContainer")].map((m) => {
    const r = m.getBoundingClientRect();
    const bar = m.querySelector(".modalTitleBar");
    return { title: bar ? bar.innerText.trim() : "", text: m.innerText.replace(/\\s+/g, " ").trim(), x: r.x, y: r.y, width: r.width, height: r.height };
  }).filter((m) => m.width && m.height))()`),
  // the top dialog whose title contains `title`, once shown, or null after timeout ms
  waitDialog: (title, { timeout = 10000 } = {}) =>
    tb.poll(async () => (await ide.dialogs()).filter((m) => m.title.includes(title)).pop() ?? null, { timeout, interval: 150 }),
  // the top dialog's button reading `caption`, clicked, and the dialog gone
  async closeDialog(caption) {
    const before = (await ide.dialogs()).length;
    if (!before) return;
    const p = await tb.evaluate(`(() => {
    const ms = [...document.querySelectorAll(".modalDialogContainer")].filter((m) => m.getBoundingClientRect().width);
    const m = ms[ms.length - 1];
    if (!m) return null;
    const area = (e) => e.getBoundingClientRect().width * e.getBoundingClientRect().height;
    const e = [...m.querySelectorAll(".msgBoxButton")]
      .filter((e) => e.textContent.trim() === ${json(caption)} && e.getBoundingClientRect().width)
      .sort((a, b) => area(a) - area(b))[0];
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
    if (!p) throw new Error(`nothing in the top dialog reads "${caption}"`);
    await page.click(p.x, p.y);
    if (!(await tb.poll(async () => (await ide.dialogs()).length < before, { timeout: 5000, interval: 100 }))) {
      throw new Error(`the dialog did not close on "${caption}"`);
    }
    await page.frames();
  },
  // menus closed, dialogs closed with Escape, the mouse parked
  async resetUi() {
    await ide.closeMenus();
    for (let n = (await ide.dialogs()).length; n > 0; n--) {
      await page.key('Escape');
      await tb.poll(async () => (await ide.dialogs()).length < n, { timeout: 2000, interval: 50 });
    }
    await page.parkMouse();
  },

  // the build target (the toolbar's list: win32, win64, nocompile in Safe Mode...); setTarget as the list does
  target: () => tb.evaluate('buildConfigSelector.value'),
  setTarget: (name) =>
    tb.evaluate(`(() => {
      const s = buildConfigSelector;
      if (s.value !== ${json(name)}) { s.value = ${json(name)}; s.dispatchEvent(new Event("change")); }
      return s.value;
    })()`),
  // the open project's name, or null
  projectName: () => tb.evaluate('(() => { const r = fs.tree.rootFolder.entries; const k = Object.keys(r); return k.length ? r[k[0]].name : null; })()'),
  // the next settled event (since a tb.seq(), else from now); rejected once the page is in Safe Mode, where no compile
  // settles
  settled({ since, timeout = 60000 } = {}) {
    const from = since === undefined ? tb.seq() : since;
    let over = false;
    const safe = (async () => {
      while (!over) {
        if ((await ide.target()) === 'nocompile') throw new Error('no settled event: the IDE is in Safe Mode');
        await tb.sleep(100);
      }
    })();
    const s = tb.waitFor('settled', { since: from, timeout });
    return Promise.race([s, safe]).finally(() => {
      over = true;
      safe.catch(() => {});
    });
  },
  // the latest settled event's {round, problems, files}, or null
  problems() {
    const s = tb.events().filter((m) => m.event === 'settled').pop();
    return s ? { round: s.round, problems: s.problems, files: s.files } : null;
  },
  // File > Close Project, the compiler's end, and no project open: {ms, events}
  async closeProject({ timeout = 10000 } = {}) {
    await ide.resetUi();
    const since = tb.seq();
    const t = Date.now();
    await ide.menu('File', 'Close Project');
    await tb.waitFor('compilerEnded', { since, timeout });
    if (!(await tb.poll(async () => (await ide.projectName()) === null, { timeout, interval: 50 }))) throw new Error('Close Project left a project open');
    return { ms: Date.now() - t, events: shown(since) };
  },
  // File > Open Project with the host's file dialog answered by `path` (a .twinproj, backslashes or not), until its
  // compile settles or the page goes to Safe Mode: {settled, ms, events, project} or {safeMode: true, ms, events,
  // project}
  async openProject(path, { timeout = 60000 } = {}) {
    await ide.resetUi();
    const since = tb.seq();
    const t = Date.now();
    await tb.answerDialog(path.replace(/\//g, '\\'));
    await ide.menu('File', 'Open Project');
    const r = await tb.poll(
      async () => {
        const s = tb.events(since).find((m) => m.event === 'settled');
        if (s) return { settled: s };
        if ((await ide.target()) === 'nocompile') return { safeMode: true };
        return null;
      },
      { timeout, interval: 100 },
    );
    if (!r) throw new Error(`${path}: neither settled nor Safe Mode ${timeout} ms after Open Project; events ${shown(since).join(' ')}`);
    r.ms = Date.now() - t;
    r.events = shown(since);
    r.project = await ide.projectName();
    return r;
  },

  // the editor's tabs: {name, tab, close} (rects)
  editorTabs: () =>
    tb.evaluate(`(() => [...document.querySelectorAll(".tabItem")].map((t) => {
    ${BOX_JS}
    return { name: t.querySelector(".tabItemText").textContent.trim(), tab: box(t), close: box(t.querySelector(".tabItemIconRight")) };
  }).filter((t) => t.tab.width))()`),
  // closes the tabs whose names are not in keep, each by a real click on its close icon; with discard, a tab that
  // asks whether to save is closed with Discard Changes
  async closeTabs({ keep = [], discard = false } = {}) {
    for (let n = 0; n < 20; n++) {
      const tabs = await ide.editorTabs();
      const t = tabs.find((x) => !keep.includes(x.name));
      if (!t) return;
      await centre(t.close);
      const closed = async () => (await ide.editorTabs()).length < tabs.length;
      const asked = async () => (await ide.dialogs()).some((m) => m.title === 'twinBASIC');
      await tb.poll(async () => (await closed()) || (discard && (await asked())), { timeout: 3000, interval: 50 });
      if (discard && !(await closed()) && (await asked())) {
        await ide.closeDialog('Discard Changes');
        await tb.poll(closed, { timeout: 3000, interval: 50 });
      }
    }
    const left = (await ide.editorTabs()).map((t) => t.name);
    const top = (await ide.dialogs()).pop();
    throw new Error(`the editor's tabs would not close: ${left.join(', ')}${top ? `; a dialog: ${top.text}` : ''}`);
  },
  // a file of the project in the code editor, the cursor at {line, column}, as Find in Files opens one; once the
  // page has done revealing the line (its 700 ms)
  async openFile(file, { line = 1, column = 1 } = {}) {
    const uri = file.startsWith('twinbasic:') ? file : `twinbasic:${file}`;
    const r = await tb.evaluate(
      `new Promise((resolve) => {
    const node = fs.tree.resolvePath(${json(uri)});
    if (!node) return resolve("missing");
    setTimeout(() => resolve("timeout"), 10000);
    openEditors.openFile(node, false, false, false, ${Number(line)}, ${Number(column)}, undefined,
                         () => resolve("open"));
  })`,
      { awaitPromise: true },
    );
    if (r === 'missing') throw new Error(`the project has no file ${file}`);
    if (r !== 'open') throw new Error(`the IDE did not report ${file} open within 10 s`);
    if (!(await ide.revealed())) throw new Error(`the IDE was still revealing lines 10 s later, so the cursor could still move: ${file} at ${line}:${column}`);
  },
  // true once the code editor has done revealing a line (the cursor stays put), false after timeout ms
  async revealed({ timeout = 10000 } = {}) {
    const until = Date.now() + timeout;
    for (;;) {
      const left = await tb.evaluate(REVEAL_LEFT_JS);
      if (!left) return true;
      if (Date.now() >= until) return false;
      await tb.sleep(left + 50);
    }
  },
};

tb.page = page;
tb.ide = ide;
