// tb.page and tb.ide: conveniences over the runner's primitives (plan/PLAN-webview-ide.md section 26; the draft is
// webview-ide-tb-api-draft.md in the shared notes). JavaScript only, over tb.cdp, tb.evaluate, tb.poll, tb.sleep,
// tb.writeFile, tb.answerDialog and the events: no host op of its own.
//   tb.page  a browser page, any page: CDP and the DOM, nothing of twinBASIC.
//   tb.ide   the twinBASIC IDE page: its globals and classes, which can change between IDE builds.
// A function body over `tb`: splice-bootstrap.py wraps it into the runner's bootstrap ("// @TB-STD@" there), and
// s5/node-tb.mjs runs it as new Function("tb", ...) on its own tb, so a script runs the same against the shipped IDE.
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
const CAPTURE_BUDGET_MS = 5500;
// A PNG (base64) as {width, height, rgba}: 8-bit grey, grey+alpha, RGB or RGBA, not interlaced; null for any other
// kind. Pure JS over DecompressionStream, so the runner and s5/node-tb.mjs decode alike (shoot-lib.js has the same).
async function decodePng(b64) {
  const png = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dv = new DataView(png.buffer);
  let w = 0, h = 0, kind = -1, ok = false;
  const idat = [];
  for (let p = 8; p + 8 <= png.length; ) {
    const len = dv.getUint32(p);
    const type = String.fromCharCode(...png.subarray(p + 4, p + 8));
    if (type === 'IHDR') {
      w = dv.getUint32(p + 8);
      h = dv.getUint32(p + 12);
      kind = png[p + 17];
      ok = png[p + 16] === 8 && png[p + 20] === 0 && [0, 2, 4, 6].includes(kind);
    } else if (type === 'IDAT') idat.push(png.subarray(p + 8, p + 8 + len));
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (!ok) return null;
  const raw = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const bpp = { 0: 1, 2: 3, 4: 2, 6: 4 }[kind];
  const stride = w * bpp;
  const px = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = px.subarray(y * stride, (y + 1) * stride);
    const up = y ? px.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? row[x - bpp] : 0;
      const b = up ? up[x] : 0;
      const c = up && x >= bpp ? up[x - bpp] : 0;
      let v = src[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      row[x] = v;
    }
  }
  if (kind === 6) return { width: w, height: h, rgba: px };
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0, s = 0; i < w * h; i++, s += bpp) {
    const d = i * 4;
    if (kind === 2) [rgba[d], rgba[d + 1], rgba[d + 2], rgba[d + 3]] = [px[s], px[s + 1], px[s + 2], 255];
    else if (kind === 0) [rgba[d], rgba[d + 1], rgba[d + 2], rgba[d + 3]] = [px[s], px[s], px[s], 255];
    else [rgba[d], rgba[d + 1], rgba[d + 2], rgba[d + 3]] = [px[s], px[s], px[s], px[s + 1]];
  }
  return { width: w, height: h, rgba };
}
// The docs repo's noise rule (scripts/lib/shot-change.mjs, pixelDiff and withinNoise, docs 81f5b624), the same code: a
// pixel's difference is its largest channel's, seen over black and over white, rounded; a difference of NOISE_FLOOR
// levels or less is none; in a band NOISE_RIM pixels wide along the edges none more than max(levels,
// NOISE_RIM_LEVELS) apart, elsewhere none more than `levels`; no more than `share` of the pixels apart beyond the floor.
const NOISE_LEVELS = 16;
const NOISE_SHARE = 0.005;
const NOISE_FLOOR = 1;
const NOISE_RIM = 4;
const NOISE_RIM_LEVELS = 48;
function pixelDiff(A, i, B, j) {
  const a = A.rgba[i + 3];
  const b = B.rgba[j + 3];
  let d = 0;
  for (let k = 0; k < 3; k++) {
    const black = (A.rgba[i + k] * a - B.rgba[j + k] * b) / 255;
    d = Math.max(d, Math.abs(black), Math.abs(black - (a - b)));
  }
  return Math.round(d);
}
function withinNoise(A, B, { levels = NOISE_LEVELS, share = NOISE_SHARE, floor = NOISE_FLOOR, rim = NOISE_RIM, rimLevels = NOISE_RIM_LEVELS } = {}) {
  if (!A || !B || A.width !== B.width || A.height !== B.height) return false;
  const W = A.width, H = A.height;
  const most = Math.max(1, Math.floor(W * H * share));
  const edgeLevels = Math.max(levels, rimLevels);
  let apart = 0;
  for (let p = 0; p < W * H; p++) {
    const d = pixelDiff(A, p * 4, B, p * 4);
    if (d <= floor) continue;
    const x = p % W, y = (p - x) / W;
    const edge = Math.min(x, y, W - 1 - x, H - 1 - y);
    if (d > (edge < rim ? edgeLevels : levels) || ++apart > most) return false;
  }
  return true;
}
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
  // or selector (its rect); snap rounds the clip out to device pixels; stable captures back to back until two in a row
  // are equal (a still page's in-process captures are byte-stable from the first: plan 24), and when none are by the
  // end of 5.5 s, takes the later of the last two within the docs repo's noise rule of each other, throwing only when
  // no two were (the docs repo's settleCapture, scripts/lib/shot-settle.mjs, docs 57ff9854; contract 34).
  async captureScreenshot(path, { clip = null, selector = null, snap = false, format = 'png', stable = false } = {}) {
    if (path && typeof path === 'object') return page.captureScreenshot(null, path);
    if (selector) {
      clip = await page.rect(selector);
      if (!clip) throw new Error(`tb.page.captureScreenshot: nothing shown matches ${json(selector)}`);
    }
    if (clip && snap) clip = await page.snap(clip);
    const params = { format };
    if (clip) params.clip = { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: 1 };
    let data = (await tb.cdp('Page.captureScreenshot', params)).data;
    if (stable) {
      const t0 = Date.now();
      let near = null;
      let lastPixels = null;
      for (;;) {
        const next = (await tb.cdp('Page.captureScreenshot', params)).data;
        if (next === data) break;
        const nextPixels = await decodePng(next);
        lastPixels ??= await decodePng(data);
        if (withinNoise(lastPixels, nextPixels)) near = next;
        if (Date.now() - t0 >= CAPTURE_BUDGET_MS) {
          if (near === null) throw new Error("tb.page.captureScreenshot: the page kept changing: no two captures in a row were equal, nor within a capture's noise");
          await tb.log(`tb.page.captureScreenshot: settled by noise: no two captures in a row were equal in ${Date.now() - t0} ms`);
          data = near;
          break;
        }
        data = next;
        lastPixels = nextPixels;
      }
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
