// The docs repo's scripts/shoot_docs.mjs helpers, ported to tb (stage 5, plan/PLAN-webview-ide.md section 22): the
// code is shoot_docs's, with c.send as tb.cdp and c.evaluate as tb.evaluate. A script loads it with
//   const lib = await tb.require('shoot-lib.js');
// Left out: the user-name check, --svg and the light picture's preference for the dark one (no picture here needs
// them: each has its file in the docs to equal). Unsteady regions were left out too until 2026-12-09: About and the
// splash need them (shoot_docs's VIP_GOLD_SPARES and the splash's corners), and without them their captures never
// agreed and differed from host to host.
const IDE_SIZE = { width: 1280, height: 880 };
const SCALE = 2;
const CAPTURE_GAPS = [150, 150, 300, 600, 1500, 1500];
const REST_MS = 1000;
const OUTLINE = 1;
const THEME_COMMAND = { dark: 'tbTheme_SwitchToDarkMode', light: 'tbTheme_SwitchToLightMode' };
const TOP = {
  File: 'rootMenuFile',
  Edit: 'rootMenuEdit',
  View: 'rootMenuView',
  Project: 'rootMenuProject',
  Format: 'rootMenuFormat',
  Debug: 'rootMenuDebug',
  Run: 'rootMenuRun',
  Tools: 'rootMenuTools',
  'Add-Ins': 'rootMenuAddins',
  Window: 'rootMenuWindows',
  Help: 'rootMenuHelp',
};
const QUIET_CSS =
  '*,*::before,*::after{animation:none !important;transition:none !important;caret-color:transparent !important;scroll-behavior:auto !important}' +
  '.monaco-editor .cursors-layer{visibility:hidden !important}';
const CUT_CSS = (keep, solid) =>
  `html,body,#bodyInner{background:${solid ?? 'transparent'} !important;background-image:none !important}` +
  'body *{visibility:hidden !important}' +
  `${keep.map((k) => `${k},${k} *`).join(',')}{visibility:visible !important}` +
  (solid ? '.floatingPanel{box-shadow:none !important}' : '');

const grow = (r, m) => ({ x: r.x - m, y: r.y - m, width: r.width + 2 * m, height: r.height + 2 * m });
const union = (a, b) => {
  const x0 = Math.min(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const x1 = Math.max(a.x + a.width, b.x + b.width);
  const y1 = Math.max(a.y + a.height, b.y + b.height);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
};
const snapOut = (r, vw = IDE_SIZE.width, vh = IDE_SIZE.height) => {
  const x0 = Math.max(0, Math.floor(r.x * SCALE) / SCALE);
  const y0 = Math.max(0, Math.floor(r.y * SCALE) / SCALE);
  const x1 = Math.min(vw, Math.ceil((r.x + r.width) * SCALE) / SCALE);
  const y1 = Math.min(vh, Math.ceil((r.y + r.height) * SCALE) / SCALE);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
};
const waitFor = (check, { timeout = 10000, interval = 200 } = {}) => tb.poll(check, { timeout, interval });
// the generic helpers are tb.page's and tb.ide's (s5/tb-std.js, plan 26); these names stay for the setups
const quiet = () => tb.page.quiet();
const frames = () => tb.page.frames();
const rectOf = (sel) => tb.page.rect(sel);
const mouseMove = (x, y) => tb.page.mouseMove(x, y);
const parkMouse = () => tb.page.parkMouse();
const clickAt = (x, y) => tb.page.click(x, y);
const pressEscape = () => tb.page.key('Escape');
const menuItems = (sub = false) => tb.ide.menuItems({ sub });
const closeMenus = () => tb.ide.closeMenus();
async function menuOpened() {
  if (!(await waitFor(async () => (await menuItems()).length > 0, { timeout: 5000, interval: 50 }))) return false;
  await frames();
  return true;
}
const openMenu = (name, { close = true } = {}) => tb.ide.menu(name, { close });
const modals = () => tb.ide.dialogs();
const waitModal = (title, { timeout = 10000 } = {}) => tb.ide.waitDialog(title, { timeout });
const closeModal = (caption) => tb.ide.closeDialog(caption);
const resetUi = () => tb.ide.resetUi();
const pageIsDark = async () => (await tb.ide.theme()) === 'dark';
const ensureTheme = (theme) => tb.ide.theme(theme);
async function fixPageSize() {
  const scale = await waitFor(() => tb.evaluate('document.body?.className.match(/\\bscale\\d+\\b/)?.[0] ?? null'), { timeout: 60000, interval: 100 });
  if (scale !== 'scale100') throw new Error(`the IDE's page is at ${scale ?? 'no scale'}, not scale100`);
  await tb.page.setViewport({ ...IDE_SIZE, scale: SCALE });
  await quiet();
  await frames();
}
// shoot_docs's PAGE_DEFAULTS (docs repo scripts/shoot_docs.mjs, as of BETA 1052). Its recent lists, twinBASIC's and
// VB6's, are the page's own (__tbRecents, __tbVb6Recents; setRecents): the docs repo's defaults hook answers them for
// the shipped IDE (scripts/lib/tb-defaults.mjs, its wrapper of the host object), and this proxy answers the same calls
// the same way for tblaunch's IDE, which has no such hook (under the shipped IDE the hook answers first). The title
// bar shows the window maximized, as the host tells the page when it maximizes the window (the window is left alone).
const PAGE_DEFAULTS = `(() => {
  const blocked = new Set(["RemoveRecentsList"]);
  window.__tbRecents = "";
  window.__tbVb6Recents = "";
  const FRONT_PAGE = "NEWFRONTPAGE";
  hostAppObject = new Proxy(hostAppObject, {
    get(target, key) {
      if (blocked.has(key)) return async () => undefined;
      const member = Reflect.get(target, key);
      if (key === "GetIDESetting" || key === "SaveIDESetting") {
        return (...a) => (String(a[0]) === FRONT_PAGE ? Promise.resolve("") : member(...a));
      }
      if (key === "ReadFileDataBase64") {
        return (...a) => {
          const file = String(a[0]);
          if (file === "GetRecentsList") return Promise.resolve(window.__tbRecents);
          if (/^(AddRecentsList|RemoveRecentsList):/.test(file)) return Promise.resolve("");
          return member(...a);
        };
      }
      if (key === "GetVB6RecentProjects") return () => Promise.resolve(window.__tbVb6Recents);
      if (key === "GetRecentsList") return () => Promise.resolve(window.__tbRecents);
      return member;
    },
  });
  const differed = [];
  for (const o of ideOptionsSchema) {
    const now = JSON.stringify(liveIDEOptions[o.name]);
    if (now !== JSON.stringify(o.default)) differed.push(o.name + " was " + now);
    if (o.default === undefined) delete liveIDEOptions[o.name];
    else liveIDEOptions[o.name] = structuredClone(o.default);
  }
  differed.push(...Object.keys(liveIDEOptions2).filter((k) => k !== "projectExplorerFileMode").map((k) => "panel option " + k));
  liveIDEOptions2 = {};
  syncDockPanelOptions();
  if (Object.keys(customPanelLayouts).length) differed.push("custom panel layouts " + Object.keys(customPanelLayouts).join(","));
  if (activePanelLayoutName !== "<DEFAULT>") differed.push("active panel layout " + JSON.stringify(activePanelLayoutName));
  if (Object.keys(customKeyboardShortcutGroups).length) differed.push("keyboard groups " + Object.keys(customKeyboardShortcutGroups).join(","));
  if (activeKeyboardShortcutGroupNames !== "") differed.push("active keyboard groups " + JSON.stringify(activeKeyboardShortcutGroupNames));
  customPanelLayouts = {};
  activePanelLayoutName = "<DEFAULT>";
  customKeyboardShortcutGroups = {};
  activeKeyboardShortcutGroupNames = "";
  window.HostGetVB6RecentProjects = (done) => done("");
  window.HostGetRecentsList = (e) => {
    e.classList.add("frontPageListViewLIST");
    listviewFromArray(e, [], () => {});
  };
  if (!rootMenuMaximize?.classList.contains("isMaximized")) differed.push("the window was not maximized");
  cefWindowChangeNotification("WINDOW-MAXIMIZED");
  changedIdeOptions();
  return JSON.stringify(differed);
})()`;

async function cutoutOn(keep, solid = null) {
  await tb.evaluate(`(() => {
    document.getElementById("tbCut")?.remove();
    const s = document.createElement("style");
    s.id = "tbCut";
    s.textContent = ${JSON.stringify(CUT_CSS(keep, solid))};
    document.head.appendChild(s);
  })()`);
  if (!solid) await tb.cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await frames();
}
async function cutoutOff() {
  await tb.evaluate('document.getElementById("tbCut")?.remove()');
  await tb.cdp('Emulation.setDefaultBackgroundColorOverride', {});
  await frames();
}

// A probe may take the captures itself (s6/settle-lib.js): setCapture(fn), called as fn(clip, options, plainCapture).
let captureHook = null;
const setCapture = (fn) => {
  captureHook = fn;
};
const capture = (clip, options = {}) => (captureHook ? captureHook(clip, options, plainCapture) : plainCapture(clip, options));

// A PNG's pixels as RGBA bytes (8-bit grey, grey+alpha, RGB or RGBA, not interlaced), or null for any other kind.
// Pure JS over DecompressionStream, so the runner and s5/node-tb.mjs decode alike.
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
  // RGBA is as it stands, and RGB is copied with no array made per pixel: a capture of About has 1.8 million pixels,
  // and the capture loop decodes one each time round (unsteady regions)
  if (kind === 6) return { width: w, height: h, rgba: px };
  const rgba = new Uint8Array(w * h * 4);
  if (kind === 2) {
    for (let i = 0, s = 0, d = 0; i < w * h; i++, s += 3, d += 4) {
      rgba[d] = px[s];
      rgba[d + 1] = px[s + 1];
      rgba[d + 2] = px[s + 2];
      rgba[d + 3] = 255;
    }
    return { width: w, height: h, rgba };
  }
  for (let i = 0; i < w * h; i++) {
    const s = px.subarray(i * bpp, (i + 1) * bpp);
    if (kind === 0) rgba.set([s[0], s[0], s[0], 255], i * 4);
    else if (kind === 4) rgba.set([s[0], s[0], s[0], s[1]], i * 4);
    else if (kind === 2) rgba.set([s[0], s[1], s[2], 255], i * 4);
    else rgba.set(s, i * 4);
  }
  return { width: w, height: h, rgba };
}
// Whether two PNGs differ by no more than the raster's own wobble (s6/settle-lib.js measured one pixel by one level
// in two submenus' shadow corner): at most NEAR_PIXELS pixels, each by at most NEAR_LEVELS. Null when either will not
// decode.
const NEAR_PIXELS = 4;
const NEAR_LEVELS = 2;
const inRects = (rects, x, y) => rects.some((r) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1);
// `rects`: pixels left out of the comparison (unsteadyRects).
// The pixels of the latest few captures compared: a capture is compared with the file wanted and with the one before
// it, and decoding one takes as long as taking it.
const decoded = new Map();
async function pixelsOf(b64) {
  if (!decoded.has(b64)) {
    if (decoded.size >= 4) decoded.delete(decoded.keys().next().value);
    decoded.set(b64, await decodePng(b64));
  }
  return decoded.get(b64);
}
async function nearPng(a, b, rects = []) {
  const [p, q] = [await pixelsOf(a), await pixelsOf(b)];
  if (!p || !q) return null;
  if (p.width !== q.width || p.height !== q.height) return false;
  let n = 0;
  for (let i = 0; i < p.rgba.length; i += 4) {
    let d = 0;
    for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs(p.rgba[i + k] - q.rgba[i + k]));
    if (!d) continue;
    if (rects.length && inRects(rects, (i / 4) % p.width, Math.floor(i / 4 / p.width))) continue;
    if (d > NEAR_LEVELS || ++n > NEAR_PIXELS) return false;
  }
  return true;
}

// shoot_docs's unsteady regions: where in a capture of `clip` the page draws differently from frame to frame of its
// own accord, which no comparison of captures counts. `unsteady` is a list of { on: { css } | { rect }, pad }: the
// element's box, or a rectangle, and how far round it in CSS pixels (1 by default, an edge's anti-aliasing). Returns
// them as device-pixel rects of the capture, { x0, y0, x1, y1 }; an element that is not there gives none.
async function unsteadyRects(clip, unsteady) {
  if (!unsteady?.length) return [];
  const scroll = clip ? JSON.parse(await tb.evaluate('JSON.stringify({ x: scrollX, y: scrollY })')) : { x: 0, y: 0 };
  const ox = (clip?.x ?? 0) - scroll.x;
  const oy = (clip?.y ?? 0) - scroll.y;
  const rects = [];
  for (const u of unsteady) {
    const b = u.on.rect ?? JSON.parse(await tb.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(u.on.css)}); if (!e) return "null"; const r = e.getBoundingClientRect(); return JSON.stringify({ x: r.x, y: r.y, width: r.width, height: r.height }); })()`));
    if (!b) continue;
    const pad = u.pad ?? 1;
    rects.push({
      x0: Math.floor((b.x - pad - ox) * SCALE),
      y0: Math.floor((b.y - pad - oy) * SCALE),
      x1: Math.ceil((b.x + b.width + pad - ox) * SCALE),
      y1: Math.ceil((b.y + b.height + pad - oy) * SCALE),
    });
  }
  return rects;
}
// The two "See your logo here!" boxes of the VIP Gold supporters on About and the splash, the last two of the logos:
// their gradient is dithered differently from capture to capture, by a level or two over thousands of pixels
// (shoot_docs's VIP_GOLD_SPARES; the owner there: unsteady).
const VIP_GOLD_SPARES = [{ on: { css: '.vipGoldX:nth-last-child(2)' } }, { on: { css: '.vipGoldX:last-child' } }];
// The docs repo's pixelDiff (scripts/lib/shot-change.mjs): the largest difference of any colour channel of two pixels,
// seen over black and over white, so that the colour of a nearly transparent pixel does not count; rounded.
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
// The docs repo's noise rule (scripts/lib/shot-change.mjs, withinNoise) for two captures (base64), the same code: one
// size; a difference of `floor` levels or less is none (the raster's rounding: About on BETA 1055 differs by exactly 1
// level in about 20,000 pixels from one capture to the next, in the shipped IDE too); in a band `rim` pixels wide
// along the picture's edges no pixel more than `rimLevels` (or `levels`, when wider) apart (a dialog's border blends with what lies behind it,
// at a fractional position: up to 48 levels), elsewhere none more than `levels`; no more than `share` of the pixels
// apart beyond the floor (at least one); the pixels in `rects` left out. Its limits are 16 levels and 0.5%; a
// picture's own are given (the owner, 2026-12-12: one rule for every comparison, here and in shoot_docs).
const NOISE_FLOOR = 1;
const NOISE_RIM = 4;
const NOISE_RIM_LEVELS = 48;
async function withinNoise(a, b, { levels, share, floor = NOISE_FLOOR, rim = NOISE_RIM, rimLevels = NOISE_RIM_LEVELS }, rects = []) {
  if (a === b) return true;
  const [p, q] = [await pixelsOf(a), await pixelsOf(b)];
  if (!p || !q || p.width !== q.width || p.height !== q.height) return false;
  const W = p.width, H = p.height;
  const most = Math.max(1, Math.floor(W * H * share));
  // a picture's own wider `levels` is never tighter in the band (as shot-change.mjs's noiseHolds, docs 81f5b624)
  const edgeLevels = Math.max(levels, rimLevels);
  let apart = 0;
  for (let i = 0; i < p.rgba.length; i += 4) {
    const d = pixelDiff(p, i, q, i);
    if (d <= floor) continue;
    const x = (i / 4) % W, y = Math.floor(i / 4 / W);
    if (rects.length && inRects(rects, x, y)) continue;
    const edge = Math.min(x, y, W - 1 - x, H - 1 - y);
    if (d > (edge < rim ? edgeLevels : levels) || ++apart > most) return false;
  }
  return true;
}
// The docs repo's own limits (NOISE_LEVELS, NOISE_SHARE): every picture's allowance unless it names its own (the
// owner, 2026-12-10), as in shoot_docs. A capture's noise moves from picture to picture and from run to run, on the
// shipped IDE as under tblaunch: the splash's gradient, dithered a level apart in 50 to 160 pixels (ck-spl-real,
// 2026-12-09); the top row of the "Failed to load the project" box, a level apart in 327 pixels, no two captures
// in a row equal; IDE Options in the light theme, 115 pixels by up to 15 levels (both 2026-12-10).
const DOCS_NOISE = { levels: 16, share: 0.005 };
// Whether two captures (base64) are the same picture outside `rects`: byte for byte when there are none.
async function samePng(a, b, rects) {
  if (a === b) return true;
  if (!rects.length) return false;
  const [p, q] = [await pixelsOf(a), await pixelsOf(b)];
  if (!p || !q || p.width !== q.width || p.height !== q.height) return false;
  for (let i = 0; i < p.rgba.length; i += 4) {
    if (p.rgba[i] === q.rgba[i] && p.rgba[i + 1] === q.rgba[i + 1] && p.rgba[i + 2] === q.rgba[i + 2] && p.rgba[i + 3] === q.rgba[i + 3]) continue;
    if (!inRects(rects, (i / 4) % p.width, Math.floor(i / 4 / p.width))) return false;
  }
  return true;
}

// The capture (plan/PLAN-webview-ide.md section 23, the capture loop): s6/settle-lib.js found every picture final at
// its first capture after quiet() and two frames, alone and under load, and no DOM change while it was taken, so there
// is no rest and no gap: captures back to back until two agree. `want` is the file already there (base64) or null;
// the picture is `want` when a capture equals it. A picture that agrees but is not `want` is kept at once, unless it
// is within the raster's wobble of `want` (nearPng): then captures go on, CAPTURE_GAPS apart (the wobble's pixel
// turns over in the idle time between captures, not under captures back to back), until one equals `want` or
// CAPTURE_BUDGET_MS have gone (shoot_docs's rest and gaps). Returns { data (base64), equal, captures, masks }.
// `unsteady` (unsteadyRects) names what no comparison counts: a capture that equals `want` outside it is `want`,
// bytes and all, and `masks` are its rects, for whoever compares the picture with another host's (shootAll writes
// them beside the picture). `noise` ({ levels, share }, withinNoise) is the picture's allowance, DOCS_NOISE when it
// names none: a capture within it of `want` is `want` (`near` is then true), as shoot_docs keeps a file its capture is
// within noise of. Two captures in a row agree only byte for byte; when none have by the end of the budget, the later
// of the last two within the docs repo's noise rule of each other is taken (`noise` is then true), as shoot_docs's
// settleCapture does, and the picture fails only when no two were even within noise.
const CAPTURE_BUDGET_MS = 5500;
async function plainCapture(clip, { away = null, keep = null, solid = null, want = null, unsteady = null, noise = null } = {}) {
  // every picture has the docs repo's allowance unless it names its own, as shoot_docs's pictures have
  noise ??= DOCS_NOISE;
  if (away) await away();
  await quiet();
  try {
    if (keep) await cutoutOn(keep, solid);
    else await frames();
    const params = { format: 'png' };
    if (clip) params.clip = { ...clip, scale: 1 };
    const masks = await unsteadyRects(clip, unsteady);
    const t0 = Date.now();
    let last = null;
    let agreed = null;
    let near;
    // the later of the last two captures in a row within noise of each other, not equal (the docs repo's settleCapture,
    // scripts/lib/shot-settle.mjs, docs 57ff9854): taken when the budget ends with no two in a row equal (the owner,
    // 2026-12-12), as shoot_docs does; two in a row agree only byte for byte, as there
    let noisy = null;
    let gap = 0;
    // once settled, a capture within the picture's noise of `want` is `want` (shoot_docs's keep(), after its
    // settleCapture: the noise test against the file comes after the loop, never inside it)
    const keepWanted = async (r) => (want && noise && (await withinNoise(want, r.data, noise, masks)) ? { ...r, data: want, equal: true, near: true } : r);
    for (let i = 0; ; i++) {
      const { data } = await tb.cdp('Page.captureScreenshot', params);
      if (want && (await samePng(want, data, masks))) return { data: want, equal: true, captures: i + 1, masks };
      if (last && (await samePng(last, data, masks))) {
        agreed = data;
        if (!want) return { data, equal: false, captures: i + 1, masks };
        // decoded once: the wobble keeps a picture's size and all but a pixel or so
        if (near === undefined) near = await nearPng(data, want, masks);
        if (near === false) return keepWanted({ data, equal: false, captures: i + 1, masks });
      } else if (last && (await withinNoise(last, data, DOCS_NOISE, masks))) noisy = data;
      if (Date.now() - t0 >= CAPTURE_BUDGET_MS) {
        if (agreed) return keepWanted({ data: agreed, equal: false, captures: i + 1, masks });
        if (noisy) {
          await tb.log(`settled by noise: no two captures in a row were equal (${i + 1} capture(s) in ${Date.now() - t0} ms)`);
          return keepWanted({ data: noisy, equal: false, noise: true, captures: i + 1, masks });
        }
        // the last two captures, for whoever looks into it (shoot_docs writes a .capture-N diff): in the run's output
        // folder, from which wv-job.mjs copies them to a folder that the next run's `prepare` leaves. The error says
        // whether they were written.
        let kept;
        try {
          await tb.writeFile('_unsettled-a.png', last, 'base64');
          await tb.writeFile('_unsettled-b.png', data, 'base64');
          await tb.writeFile('_unsettled.json', JSON.stringify({ clip, masks, captures: i + 1, ms: Date.now() - t0 }));
          kept = 'the last two are _unsettled-a.png and _unsettled-b.png in the output folder';
        } catch (e) {
          kept = `the captures were not kept: ${(e && e.message) || e}`;
        }
        throw new Error(`the page kept changing: no two captures in a row were equal, nor within a capture's noise (${i + 1} capture(s) in ${Date.now() - t0} ms; ${kept})`);
      }
      if (agreed) await tb.sleep(CAPTURE_GAPS[Math.min(gap++, CAPTURE_GAPS.length - 1)]);
      last = data;
    }
  } finally {
    if (keep) await cutoutOff();
  }
}

// shoot_docs's own capture, kept to compare with: a rest of REST_MS, then captures CAPTURE_GAPS apart. The picture is
// `want` when a capture equals it, else the last capture that equals the one before it. A script takes it with
// lib.setCapture((clip, options) => lib.docsCapture(clip, options)).
async function docsCapture(clip, { away = null, keep = null, solid = null, want = null } = {}) {
  if (away) await away();
  await quiet();
  try {
    if (keep) await cutoutOn(keep, solid);
    else await frames();
    await tb.sleep(REST_MS);
    const params = { format: 'png' };
    if (clip) params.clip = { ...clip, scale: 1 };
    let last = null;
    let agreed = null;
    for (let i = 0; ; i++) {
      const { data } = await tb.cdp('Page.captureScreenshot', params);
      if (want && data === want) return { data, equal: true, captures: i + 1 };
      if (last && last === data) agreed = data;
      if (agreed && !want) return { data, equal: false, captures: i + 1 };
      if (i === CAPTURE_GAPS.length) break;
      last = data;
      await tb.sleep(CAPTURE_GAPS[i]);
    }
    if (agreed) return { data: agreed, equal: false, captures: CAPTURE_GAPS.length + 1 };
    throw new Error('the page kept changing: no two captures in a row were equal');
  } finally {
    if (keep) await cutoutOff();
  }
}

// The no-project setup's prepare (shoot_docs prepareNoProject), the dark theme.
async function prepareNoProject() {
  await fixPageSize();
  if (!(await waitModal('New / Open', { timeout: 60000 }))) throw new Error('the IDE showed no New / Open dialog');
  await dialogStill();
  const differed = JSON.parse(await tb.evaluate(PAGE_DEFAULTS));
  await closeModal('Cancel');
  await ensureTheme('dark');
  await parkMouse();
  await frames();
  return differed;
}

// shoot_docs's shots, as { out, take(want) } with take returning capture's result.
const linksShot = {
  out: 'IDE/Images/Links.png',
  async take(want) {
    await resetUi();
    const bar = await rectOf('#rootStatusBar');
    const icons = await rectOf('#findUsOnline');
    if (!bar || !icons) throw new Error('the status bar has no community icons');
    return capture(snapOut({ x: icons.x, y: bar.y, width: icons.width, height: bar.height }), { away: parkMouse, want });
  },
};
// Moves the mouse onto an item of the open drop-down and waits until its submenu is showing (the IDE opens it 500 ms
// after the hover; until its items are in, #contextMenuSUB is an empty box). Returns the submenu's rectangle.
async function hoverItem(text) {
  const items = await menuItems();
  const it = items.find((i) => i.text === text || i.text.startsWith(text));
  if (!it) throw new Error(`no menu item "${text}" in ${JSON.stringify(items.map((i) => i.text))}`);
  await mouseMove(it.x + 8, it.y + it.height / 2);
  await mouseMove(it.x + it.width / 2, it.y + it.height / 2);
  const sub = await waitFor(
    async () => {
      const n = await tb.evaluate('document.querySelectorAll("#contextMenuSUB > .contextMenuItem").length');
      return n > 0 ? rectOf('#contextMenuSUB') : null;
    },
    { timeout: 4000, interval: 100 },
  );
  if (!sub) throw new Error(`the submenu of "${text}" did not open`);
  await frames();
  return sub;
}
// shoot_docs's menuShot: a menu as a cut-out, the bar item and its drop-down, and the submenu of `item` when given
// (`subOnly`: the submenu alone). `before()` brings the IDE to the state the menu is shown in, after every menu is
// closed, and `after()` takes it out of that state once the menu is closed.
const menuShot = (name, top, item = null, { subOnly = false, before = null, after = null, out = null } = {}) => ({
  out: out ?? `IDE/Menu/Images/${name}.png`,
  async take(want) {
    await resetUi();
    try {
      if (before) await before();
      const drop = await openMenu(top, { close: !before });
      const title = await rectOf(`#${TOP[top]}`);
      const sub = item ? await hoverItem(item) : null;
      let area;
      let keep;
      if (subOnly) {
        area = grow(sub, OUTLINE);
        keep = ['#contextMenuSUB'];
      } else {
        const u = sub ? union(union(title, drop), sub) : union(title, drop);
        // the outline is outside the sides and the bottom; the bar is above
        area = { x: u.x - OUTLINE, y: u.y, width: u.width + 2 * OUTLINE, height: u.height + OUTLINE };
        keep = [`#${TOP[top]}`, '#contextMenu', ...(sub ? ['#contextMenuSUB'] : [])];
      }
      return await capture(snapOut(area), { keep, want });
    } finally {
      await closeMenus();
      if (after) await after();
    }
  },
});
const menuBarShot = {
  out: 'IDE/Menu/Images/Menu.png',
  async take(want) {
    await resetUi();
    try {
      await tb.cdp('Emulation.setDeviceMetricsOverride', { width: 611, height: IDE_SIZE.height, deviceScaleFactor: SCALE, mobile: false });
      await frames();
      await closeMenus();
      const bar = await rectOf('#rootMenu1');
      if (!bar) throw new Error('the page has no menu bar');
      return await capture(snapOut(bar, 611, IDE_SIZE.height), { away: parkMouse, want });
    } finally {
      await tb.cdp('Emulation.setDeviceMetricsOverride', { ...IDE_SIZE, deviceScaleFactor: SCALE, mobile: false });
      await frames();
    }
  },
};
// ---- the sample project's panels (shoot_docs's glyphs setup)

const command = (id) => tb.ide.command(id);
const boxJs = 'const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };';
// The element matching `css` in the docked panel headed `title`.
const inDocked = (title, css) => () =>
  tb.evaluate(`(() => {
  const h = [...document.querySelectorAll(".sectionHeaderInner")].find((e) => e.textContent === ${JSON.stringify(title)});
  const e = h?.closest(".toolWindowContainer")?.querySelector(${JSON.stringify(css)});
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
})()`);
// The icon in front of a Project Explorer row.
const treeIcon = (text) => () =>
  tb.evaluate(`(() => {
  const n = [...document.querySelectorAll(".itemNode")].find((e) => e.textContent.trim() === ${JSON.stringify(text)});
  const e = n?.previousElementSibling;
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
})()`);
// The first element matching `css` that is drawn, as a rectangle.
const shownRect = (css) =>
  tb.evaluate(`(() => {
  const e = [...document.querySelectorAll(${JSON.stringify(css)})].find((x) => x.getBoundingClientRect().width > 0);
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
})()`);

const panelSel = (id) => `.floatingPanel[id="${id}"]`;
const PANEL_COMMANDS = {
  'PROJECT EXPLORER': 'ProjectExplorer',
  'OPEN EDITORS': 'OpenEditors',
  HISTORY: 'History',
  OUTLINE: 'Outline',
  VARIABLES: 'Variables',
  WATCHES: 'Watches',
  'DEBUG CONSOLE': 'DebugConsole',
  'CALL STACK': 'CallStack',
  TOOLBOX: 'Toolbox',
  PROBLEMS: 'Problems',
  'PACKAGE PUBLISHING': 'PackagePublishing',
  PROPERTIES: 'Properties',
};
// "Show" or "Hide". The Memory pane has no command of its own: its View entry runs showToolWindow.
function panelCommand(id, what) {
  if (id === 'MEMORY 1') {
    return tb.evaluate(what === 'Show' ? 'showToolWindow(hexEditorPanel)' : 'closePanelBySectionHeader(hexEditorPanel._this.sectionHeader)');
  }
  return command(`tb${PANEL_COMMANDS[id]}_${what}Panel`);
}
// Takes a panel out of the layout if it is docked there.
async function undock(id) {
  const docked = () => tb.evaluate(`isPanelIdDocked(${JSON.stringify(id)})`);
  if (!(await docked())) return;
  await panelCommand(id, 'Hide');
  if (!(await waitFor(async () => !(await docked()), { timeout: 5000, interval: 50 }))) throw new Error(`the ${id} panel would not leave the layout`);
}
async function floatPanel(id, { width, height, left = 140, top = 120 }) {
  await undock(id);
  await panelCommand(id, 'Show');
  const sel = panelSel(id);
  if (!(await waitFor(() => rectOf(sel), { timeout: 5000, interval: 50 }))) throw new Error(`the ${id} panel did not appear`);
  await tb.evaluate(`(() => {
  const p = document.querySelector(${JSON.stringify(sel)});
  Object.assign(p.style, { left: "${left}px", top: "${top}px", width: "${width}px", height: "${height}px" });
})()`);
  const flashing = () => tb.evaluate(`!!document.querySelector(${JSON.stringify(`${sel}.flashElement, ${sel} .flashElement`)})`);
  if (!(await waitFor(async () => !(await flashing()), { timeout: 5000, interval: 50 }))) throw new Error(`the ${id} panel never stopped flashing`);
  await frames();
  return rectOf(sel);
}
async function unfloatPanel(id) {
  const sel = panelSel(id);
  if (await rectOf(sel)) {
    await panelCommand(id, 'Hide');
    await waitFor(async () => !(await rectOf(sel)), { timeout: 5000, interval: 50 });
  }
  await frames();
}

// A row of the Project Explorer's tree, floating or docked: its box, its name's box, its expander's box and whether
// it is open. With `after`, the first row named `text` below the row named `after`.
const PE = panelSel('PROJECT EXPLORER');
const PE_SCOPE = `(document.querySelector(${JSON.stringify(PE)}) ||
  [...document.querySelectorAll(".sectionHeaderInner")].find((e) => e.textContent === "PROJECT EXPLORER")?.closest(".toolWindowContainer"))`;
const peNode = (text, after = null) =>
  tb.evaluate(`(() => {
  const rows = [...${PE_SCOPE}.querySelectorAll(".itemNode")];
  const from = ${JSON.stringify(after)} === null ? 0 : rows.findIndex((e) => e.textContent.trim() === ${JSON.stringify(after)}) + 1;
  const n = from > 0 || ${JSON.stringify(after)} === null ? rows.slice(from).find((e) => e.textContent.trim() === ${JSON.stringify(text)}) : null;
  if (!n) return null;
  ${boxJs}
  const icon = n.parentElement.querySelector(".treeNodeIcon");
  return { row: box(n.parentElement), name: box(n), icon: icon && box(icon), open: !!icon && icon.className.includes("iconCollapse") };
})()`);
async function peFind(text, after = null) {
  const n = await peNode(text, after);
  if (!n) throw new Error(`the Project Explorer has no row "${text}"${after ? ` below "${after}"` : ''}`);
  return n;
}
// Opens or closes a folder of the tree with a real click on its expander, and waits for the tree to show it.
async function peOpen(text, want, after = null) {
  const n = await waitFor(() => peNode(text, after).catch(() => null), { timeout: 5000, interval: 50 });
  if (!n) throw new Error(`the Project Explorer has no row "${text}"`);
  if (n.open === want) return;
  await clickAt(n.icon.x + n.icon.width / 2, n.icon.y + n.icon.height / 2);
  if (!(await waitFor(async () => (await peFind(text, after)).open === want, { timeout: 3000, interval: 50 }))) {
    throw new Error(`the click on the expander of "${text}" did not ${want ? 'open' : 'close'} it`);
  }
  await frames();
}
// Right click on a row of the Project Explorer, on the middle of its name or, `atEnd`, on its last letters.
async function peRightClick(text, { atEnd = false } = {}) {
  const n = await peFind(text);
  const x = atEnd ? n.name.x + n.name.width - 6 : n.name.x + n.name.width / 2;
  const y = n.name.y + n.name.height / 2;
  await mouseMove(x, y);
  await tb.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'right', buttons: 2, clickCount: 1 });
  await tb.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'right', buttons: 0, clickCount: 1 });
  if (!(await menuOpened())) throw new Error(`the context menu of "${text}" did not open`);
}

// The sample setup's prepare (shoot_docs's Lane.open waits for the compile, then prepareSample), the dark theme.
// Returns the settled event and the page options that differed from their defaults.
// The project open and the IDE idle: shoot_docs's projectReady, without its second of stillness (the state is the
// proof). The first settled round is not enough: under load the compiler settles a round before the page has read its
// command line and opened the project, whose "Please wait..." box then lands in the first picture (ck-proj-tblaunch's
// About, 2026-12-13).
const PROJECT_READY = `(() => { try {
  return Object.keys(fs.tree.rootFolder.entries).length > 0 && context.projectLoaded.value && licenceIsSet === true
    && !(lockUICount > 0) && /OPERATIONAL/.test(compilerStatusOuter.innerText) && modalDialogs.length === 0;
} catch { return false; } })()`;
async function prepareSample() {
  const settled = await tb.waitFor('settled', { since: 0, timeout: 60000 });
  if (!(await waitFor(() => tb.evaluate(PROJECT_READY), { timeout: 60000, interval: 100 }))) throw new Error('no project became ready within 60 s');
  const differed = JSON.parse(await tb.evaluate(PAGE_DEFAULTS));
  // the Project Explorer starts in the file view whatever the IDE saved (in the page only)
  await tb.evaluate('switchToProjectExplorerFileMode()');
  await ensureTheme('dark');
  await fixPageSize();
  await parkMouse();
  return { settled, differed };
}

// An icon clipped to its element's box: `find()` returns the rectangle.
const glyphShot = (name, find, { prepare = null, restore = null, away = true } = {}) => ({
  out: `IDE/Images/${name}.png`,
  async take(want) {
    await resetUi();
    try {
      if (prepare) await prepare();
      const r = await find();
      if (!r) throw new Error(`no element for the ${name} icon`);
      return await capture(snapOut(r), { away: away ? parkMouse : null, want });
    } finally {
      if (restore) await restore();
    }
  },
});
// The icon of an entry of the Add submenu (Sources > right click > Add), the mouse left on Add.
const addMenuIcon = (name, text) =>
  glyphShot(
    name,
    () =>
      tb.evaluate(`(() => {
  const row = [...document.querySelectorAll("#contextMenuSUB > .contextMenuItem")].find((e) => e.innerText.trim().startsWith(${JSON.stringify(text)}));
  const e = row?.querySelector(".contextMenuItemIcon");
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
})()`),
    {
      away: false,
      async prepare() {
        await peOpen('Sources', true);
        await peRightClick('Sources');
        await hoverItem('Add');
      },
      restore: closeMenus,
    },
  );
const sourcesOpen = () => peOpen('Sources', true);
const glyphShots = () => [
  glyphShot('Settings', inDocked('PROJECT EXPLORER', '[title="Project Settings"]')),
  glyphShot('Toggle', inDocked('PROJECT EXPLORER', '[title^="Toggle file view"]')),
  glyphShot('Add', inDocked('PROJECT EXPLORER', '[title="Add..."]')),
  glyphShot('Folder', treeIcon('Sources'), { prepare: sourcesOpen }),
  glyphShot('File-Green', treeIcon('CHANGELOG.md'), { prepare: sourcesOpen }),
  glyphShot('tB-Green', treeIcon('frmMain.tbform'), { prepare: sourcesOpen }),
  glyphShot('tB-Red', treeIcon('MainModule.twin'), { prepare: sourcesOpen }),
  addMenuIcon('tB-Blue', 'Add Module (.BAS)'),
  addMenuIcon('tB-Orange', 'Add Class (.CLS)'),
  glyphShot('DebugConsole_AutoScroll', inDocked('DEBUG CONSOLE', '[title="Auto Scroll"]')),
  glyphShot('DebugConsole_Clear', inDocked('DEBUG CONSOLE', '[title="Clear Debug Console"]')),
  glyphShot('DebugConsole_Options', inDocked('DEBUG CONSOLE', '.ellipsesIcon2')),
  glyphShot('DebugConsole_Input', inDocked('DEBUG CONSOLE', '.debugConsoleEntryMarker')),
  glyphShot('Clear', () => shownRect(`${panelSel('WATCHES')} [title="Clear Watches"]`), {
    prepare: () => floatPanel('WATCHES', { width: 300, height: 76 }),
    restore: () => unfloatPanel('WATCHES'),
  }),
];

// ---- the code editor (shoot_docs's code-chapter setup, with the docs repo's lib/tb-operate.mjs openFile and setCursor)

// The time the IDE may still put the cursor back where it last opened a file at a place: 700 ms after its last
// reveal (tb-operate.mjs's REVEAL_LEFT_JS says why).
const afterReveal = ({ timeout = 10000 } = {}) => tb.ide.revealed({ timeout });
async function settledAt(file, place) {
  if (await afterReveal()) return;
  throw new Error(`the IDE was still revealing lines 10 s later, so the cursor could still move: ${file ?? 'the code editor'} at ${place}`);
}
// Opens a file of the project in the code editor, the cursor at a place, as Find in Files results do it.
const openFile = (file, { line = 1, column = 1 } = {}) => tb.ide.openFile(file, { line, column });
async function setCursor(line, column) {
  await settledAt(null, `${line}:${column}`);
  await tb.evaluate(`(() => {
    const p = { lineNumber: ${Number(line)}, column: ${Number(column)} };
    editor.setPosition(p);
    editor.revealPositionInCenter(p);
    editor.focus();
  })()`);
}
// The line and column (1-based) of the `nth` line of the open file holding `text`, `offset` characters into it.
async function codePlace(text, { nth = 1, offset = 0 } = {}) {
  const at = await tb.evaluate(`(() => {
  const ls = editor.getModel().getLinesContent();
  let k = 0;
  for (let i = 0; i < ls.length; i++) {
    const j = ls[i].indexOf(${JSON.stringify(text)});
    if (j >= 0 && ++k === ${nth}) return { line: i + 1, column: j + 1 + ${offset} };
  }
  return null;
})()`);
  if (!at) throw new Error(`the open file has no line holding ${JSON.stringify(text)}`);
  return at;
}
// The caret on `text` in the open file, the focus in the code, and `top` the first line shown.
async function caretOn(text, { nth = 1, offset = 0, top = 1 } = {}) {
  const at = await codePlace(text, { nth, offset });
  await setCursor(at.line, at.column);
  await tb.evaluate(`editor.setScrollTop(editor.getTopForLineNumber(${top}))`);
  await frames();
  return at;
}
const editorTabs = () => tb.ide.editorTabs();
// Closes the tabs whose names are not in `keep`; with `discard`, a tab that asks whether to save is closed with
// Discard Changes.
const closeTabs = (keep = [], { discard = false } = {}) => tb.ide.closeTabs({ keep, discard });
// Monaco's find widget closed, as Esc in it closes it.
async function closeFindWidget() {
  const open = '!!editor.getDomNode().querySelector(".find-widget.visible")';
  if (!(await tb.evaluate(open))) return;
  await tb.evaluate('editor.getContribution("editor.contrib.findController").closeFindWidget()');
  if (!(await waitFor(async () => !(await tb.evaluate(open)), { timeout: 3000, interval: 50 }))) throw new Error('the find widget would not close');
  await frames();
}
// The window's own layout, the default one, as Window > Panel Layouts > Default sets it.
async function defaultLayout() {
  await command('tbPanels_SetActiveLayoutDefault');
  if (!(await waitFor(() => tb.evaluate('isPanelIdDocked("TOOLBOX")'), { timeout: 5000, interval: 50 }))) {
    throw new Error('the default layout did not dock the Toolbox');
  }
  await frames();
}
const CHAPTER_FILE = (name) => `/FeatureTour/Sources/${name}`;
// The chapter's files open as tabs, in this order, and no other tab; with `layout`, the default layout first.
async function chapterTabs(names, { layout = true } = {}) {
  await resetUi();
  await closeFindWidget();
  if (layout) await defaultLayout();
  await closeTabs([], { discard: true });
  for (const n of names) await openFile(CHAPTER_FILE(n));
  const shown = (await editorTabs()).map((t) => t.name);
  if (shown.join() !== names.join()) throw new Error(`the editor's tabs are ${shown.join(', ')}, not ${names.join(', ')}`);
}
// The Edit and View menus' state: the code editor focused, the caret in Helpers.
async function focusCode() {
  await chapterTabs(['Helpers.twin']);
  await caretOn('Return n * 2', { offset: 4 });
  if (!(await tb.evaluate('editor.hasTextFocus()'))) throw new Error('the code editor does not have the focus');
}

// ---- the editor alone (shoot_docs's code and sample9 setups)

// Runs `fn` with the page at another size, and puts it back.
async function atSize(width, height, fn) {
  await resetUi();
  try {
    await tb.page.setViewport({ width, height, scale: SCALE });
    await frames();
    return await fn();
  } finally {
    await tb.page.setViewport({ ...IDE_SIZE, scale: SCALE });
    await frames();
  }
}
// The toolbar: the first ancestor of the Preview button that spans the window.
async function toolbarRect() {
  const bar = await tb.evaluate(`(() => {
  let e = document.getElementById("toolbarPreviewBtn");
  while (e && e.getBoundingClientRect().width < innerWidth - 2) e = e.parentElement;
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
})()`);
  if (!bar || bar.height > 60) throw new Error(`no toolbar found: ${JSON.stringify(bar)}`);
  return bar;
}
// EDITOR 1's box, its header included.
const editorPanelRect = () =>
  tb.evaluate(`(() => {
  const h = [...document.querySelectorAll(".sectionHeaderInner")].find((e) => e.textContent === "EDITOR 1");
  const r = h.closest(".toolWindowContainer").getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
})()`);
// The build select of the toolbar changed as a person does (a change event even when the value stays, which restarts
// the compiler), and the compiler's answer awaited: the lines of the branch that is not compiled are greyed. Lines 4
// and 7 are ConstantsDemo's Win64 and Else branches.
async function buildConfiguration(value) {
  const greyed = (n) => tb.evaluate(`editor.getLineDecorations(${n}).some((d) => /ExcludedCode/.test(d.options.inlineClassName || ""))`);
  await tb.evaluate(`(() => {
  const e = document.getElementById("buildConfigSelector");
  e.value = ${JSON.stringify(value)};
  e.dispatchEvent(new Event("change", { bubbles: true }));
})()`);
  const moved = await waitFor(async () => (await greyed(4)) === (value === 'win32') && (await greyed(7)) === (value === 'win64'), { timeout: 20000, interval: 100 });
  if (!moved) throw new Error(`the editor did not grey the branch that ${value} does not compile`);
  // the compiler restarts, and the DEBUG CONSOLE says so with the project's path: its Clear button empties it, once
  // the line is in and the page has the project open again (until then its progress box covers the button)
  const restarting = async () => /restarting from/.test(await tb.page.text());
  await waitFor(restarting, { timeout: 10000, interval: 100 });
  const opened = () => tb.evaluate('!!context.projectLoaded.value && !isRestarting && modalDialogs.length === 0');
  if (!(await waitFor(opened, { timeout: 30000, interval: 50 }))) throw new Error(`the page did not open the project again for ${value}`);
  await clearConsole();
  if (await restarting()) throw new Error('the DEBUG CONSOLE still says that the compiler restarts');
  // the editor without the focus, as in the pictures: with it, the toolbar's editing buttons are lit. The Clear button
  // leaves the focus where it was.
  await tb.evaluate('document.activeElement?.blur?.()');
  if (!(await waitFor(() => tb.evaluate('!context.focusedTextEditorInput.value'), { timeout: 5000, interval: 50 }))) throw new Error('the code editor kept the focus');
  await parkMouse();
  await frames();
}
// shoot_docs's codeLines with `bare` (the part is the picture), without annotation, anchors or hover: the lines of the
// open file from the one holding `first` to the first after it holding `last`, and `after` more, as a capture of the
// real editor cut to the code's own width (16 pixels left of the least indented line's first letter to 16 right of
// the longest line's end, 8 above and below). The editor hides the other lines, has 8 pixels of padding at its top,
// and marks neither the caret's line nor words like the caret's. `include`, selectors of elements in the editor,
// grow the clip to hold them ({css, rows: true} in height only); `extraRight` more pixels right of the code; `view`
// the page size the clip is cut from. Returns capture's {data, equal, captures}.
async function codeLines(first, last = first, { after = 0, include = [], extraRight = 0, view = IDE_SIZE, want = null } = {}) {
  const PAD = 8;
  const was = await tb.evaluate(`(() => {
  const o = monaco.editor.EditorOption;
  const was = {
    padding: editor.getOption(o.padding),
    renderLineHighlight: editor.getOption(o.renderLineHighlight),
    occurrencesHighlight: editor.getOption(o.occurrencesHighlight),
    selectionHighlight: editor.getOption(o.selectionHighlight),
    matchBrackets: editor.getOption(o.matchBrackets),
  };
  editor.updateOptions({
    padding: { ...was.padding, top: ${PAD} },
    renderLineHighlight: "none",
    occurrencesHighlight: typeof was.occurrencesHighlight === "string" ? "off" : false,
    selectionHighlight: false,
    matchBrackets: "never",
  });
  const node = editor.getDomNode();
  const bg = getComputedStyle(node.querySelector(".monaco-editor-background") ?? node).backgroundColor;
  const s = document.createElement("style");
  s.id = "tbShotCodeMargin";
  s.textContent = ".monaco-editor .margin{background-color:" + bg + " !important}";
  document.head.appendChild(s);
  return was;
})()`);
  try {
    const lines = await waitFor(
      () =>
        tb.evaluate(`(() => {
  const m = editor.getModel();
  if (!m) return null;
  const all = m.getLinesContent();
  const find = (from, text) => {
    const rest = all.slice(from - 1);
    const i = rest.findIndex((l) => l.trim() === text);
    const j = i >= 0 ? i : rest.findIndex((l) => l.includes(text));
    return j < 0 ? 0 : from + j;
  };
  const a = find(1, ${JSON.stringify(first)});
  const found = a && find(a, ${JSON.stringify(last)});
  if (!a || !found) return null;
  const b = Math.min(found + ${Number(after)}, m.getLineCount());
  const hide = [];
  if (a > 1) hide.push(new monaco.Range(1, 1, a - 1, 1));
  if (b < m.getLineCount()) hide.push(new monaco.Range(b + 1, 1, m.getLineCount(), 1));
  editor.setHiddenAreas(hide);
  editor.setPosition({ lineNumber: a, column: 1 });
  editor.setScrollTop(0);
  return { a, b };
})()`),
      { timeout: 10000, interval: 100 },
    );
    if (!lines) throw new Error(`the open file has no lines from "${first}" to "${last}"`);
    await frames();
    const clip = await tb.evaluate(`(() => {
  const m = editor.getModel();
  const d = editor.getDomNode().getBoundingClientRect();
  const lh = editor.getOption(monaco.editor.EditorOption.lineHeight);
  const at = (lineNumber, column) => editor.getScrolledVisiblePosition({ lineNumber, column });
  let left = Infinity;
  let right = 0;
  for (let n = ${lines.a}; n <= ${lines.b}; n++) {
    const text = m.getLineContent(n);
    if (!text.trim()) continue;
    left = Math.min(left, at(n, text.search(/\\S/) + 1).left);
    right = Math.max(right, at(n, m.getLineMaxColumn(n)).left);
  }
  const top = at(${lines.a}, 1).top;
  const bottom = at(${lines.b}, 1).top + lh;
  const lay = editor.getLayoutInfo();
  let x0 = d.x + left - 16;
  let y0 = d.y + top - ${PAD};
  let x1 = d.x + right + 16 + ${Number(extraRight)};
  let y1 = d.y + bottom + ${PAD};
  if (x1 > d.x + (lay.minimap?.minimapLeft ?? lay.width)) return null;
  for (const item of ${JSON.stringify(include)}) {
    const css = typeof item === "string" ? item : item.css;
    for (const e of document.querySelectorAll(css)) {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || e.classList.contains("hidden")) continue;
      if (typeof item === "string") {
        x0 = Math.min(x0, r.left - 16);
        x1 = Math.max(x1, r.right + 16);
      }
      y0 = Math.min(y0, r.top - ${PAD});
      y1 = Math.max(y1, r.bottom + ${PAD});
    }
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
})()`);
    if (!clip) throw new Error(`the lines "${first}" to "${last}" are wider than the editor shows`);
    return await capture(snapOut(clip, view.width, view.height), { away: parkMouse, want });
  } finally {
    await tb.evaluate(`(() => {
  editor.setHiddenAreas([]);
  editor.updateOptions(${JSON.stringify(was)});
  document.getElementById("tbShotCodeMargin")?.remove();
})()`);
  }
}
const SAMPLE_FILE = (rest) => `/SampleProject/${rest}`;

// ---- the page's dialogs (shoot_docs's project and splash setups, and the no-project setup's dialogs)

const TOP_MODAL = `[...document.querySelectorAll(".modalDialogContainer")].filter((m) => m.getBoundingClientRect().width).pop()`;
// Waits until the page has nothing left to put in the top dialog: the host has answered a call made now (and so every
// earlier one), the compiler every request of the page's on the fs, debugger and language channels, the fonts are
// loaded, the dialog's images decoded and two frames drawn, with no change to the dialog meanwhile; else the same
// again. It throws after `timeout`. The root channel is left out: the compiler never answers some of its requests.
// Measured on both hosts, alone and under load, for 3 s after it: the one later change is the highlight of Project
// Settings' References row taken off after 2.5 s, an animation that quiet() stops (NOTES.md, "The dialogs wait for
// answers, not for stillness").
async function dialogStill({ timeout = 20000 } = {}) {
  const r = await tb.evaluate(
    `(async () => {
  const root = ${TOP_MODAL};
  if (!root) return "gone";
  const waiting = () => [["fs", fs?.webSocket], ["debugger", debugSocket], ["language", lspSocket]]
    .flatMap(([name, s]) => Object.keys(s?.requestsAwaitingResponse ?? {}).map((id) => name + " " + id));
  let changes = 0;
  const obs = new MutationObserver((list) => { changes += list.length; });
  obs.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    for (const end = performance.now() + ${timeout}; ; ) {
      const before = changes;
      await hostAppObject.GetCmdLine("ignore");
      await document.fonts.ready;
      await Promise.all([...root.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const left = waiting();
      if (!left.length && changes === before) return "still";
      if (performance.now() > end) return left.length ? "no answer to " + left.join(", ") : "it kept changing";
    }
  } finally {
    obs.disconnect();
  }
})()`,
    { awaitPromise: true },
  );
  if (r !== 'still' && r !== 'gone') throw new Error(`the dialog was not finished after ${timeout / 1000} s: ${r}`);
}
// Resolves once every CSS background image in the top dialog is decoded (the VIP Gold logos are backgrounds).
const dialogBackgrounds = () =>
  tb.evaluate(
    `(async () => {
  const root = ${TOP_MODAL};
  if (!root) return 0;
  const urls = new Set();
  for (const e of [root, ...root.querySelectorAll("*")]) {
    for (const m of getComputedStyle(e).backgroundImage.matchAll(/url\\("?([^")]*)"?\\)/g)) urls.add(m[1]);
  }
  await Promise.all([...urls].map((u) => { const i = new Image(); i.src = u; return i.decode().catch(() => {}); }));
  return urls.size;
})()`,
    { awaitPromise: true },
  );
// The top dialog's box (its shadow falls outside), or `clipOf(box)` of it, captured; without annotation.
async function dialogShot(name, clipOf = (m) => m, { want = null, unsteady = null, noise = null } = {}) {
  await tb.evaluate('document.activeElement?.blur?.()');
  await frames();
  const box = (await modals()).pop();
  if (!box) throw new Error(`no dialog is open for ${name}`);
  return capture(snapOut(await clipOf(box)), { away: parkMouse, want, unsteady, noise });
}
// Opens a dialog by its command and waits until its title is in and it is finished (dialogStill); `run` takes the picture and the dialog is closed with `close` (else Escape) however that goes.
async function inDialog({ command: id, title, close, timeout = 10000 }, run) {
  await resetUi();
  await command(id);
  if (!(await waitModal(title, { timeout }))) throw new Error(`the dialog "${title}" did not open`);
  await dialogStill();
  try {
    return await run();
  } finally {
    await closeModal(close).catch(async () => {
      const n = (await modals()).length;
      await pressEscape();
      await waitFor(async () => (await modals()).length < n, { timeout: 2000, interval: 50 });
    });
  }
}
// A replica of Windows 10's tooltip for the element `sel`, holding its title, put in the page (shoot_docs's
// TOOLTIP_CSS: a badge's title is drawn natively, which no capture holds): its text and rect.
const TOOLTIP_ID = 'tbShotTooltip';
const TOOLTIP_CSS =
  'all:initial;position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;' +
  'border:1px solid #242424;background:#fff;color:#242424;white-space:pre-line;' +
  "font:12px/16px 'Segoe UI',sans-serif;padding:3px 7px 4px 7px;display:block";
async function tooltipOn(sel) {
  const r = await tb.evaluate(`(() => {
    const badge = document.querySelector(${JSON.stringify(sel)});
    if (!badge) return { error: "no such element" };
    const text = badge.title;
    if (!text) return { error: "the element has no title" };
    document.getElementById(${JSON.stringify(TOOLTIP_ID)})?.remove();
    const e = document.createElement("div");
    e.id = ${JSON.stringify(TOOLTIP_ID)};
    e.style.cssText = ${JSON.stringify(TOOLTIP_CSS)};
    e.textContent = text;
    document.body.appendChild(e);
    e.style.left = "0px";
    e.style.top = "0px";
    e.style.width = Math.ceil(e.getBoundingClientRect().width) + "px";
    const t = e.getBoundingClientRect();
    const b = badge.getBoundingClientRect();
    const cursor = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    const left = Math.max(0, Math.min(window.innerWidth - t.width, Math.round(cursor.x)));
    const below = Math.round(cursor.y) + 21;
    const top = below + t.height <= window.innerHeight ? below : Math.round(b.y) - t.height - 2;
    e.style.left = left + "px";
    e.style.top = top + "px";
    const f = e.getBoundingClientRect();
    return { text, rect: { x: f.x, y: f.y, width: f.width, height: f.height } };
  })()`);
  if (r.error) throw new Error(`the tooltip of ${sel}: ${r.error}`);
  return r;
}
const tooltipOff = () => tb.evaluate(`document.getElementById(${JSON.stringify(TOOLTIP_ID)})?.remove()`);
async function tooltipShotTake(sel, want) {
  const { text, rect } = await tooltipOn(sel);
  try {
    await tb.log(`  the tooltip text: ${JSON.stringify(text)}`);
    return await capture(snapOut(rect), { away: parkMouse, want });
  } finally {
    await tooltipOff();
  }
}
// The project setup's prepare (test/addin/helpdemo, shoot_docs's prepareProject after Lane.open's compile): its
// Inventory open, the page defaults, the dark theme. Returns the settled event and the page options that differed.
const DEMO_FILE = '/Inventory/Sources/Inventory.twin';
async function prepareProject() {
  const settled = await tb.waitFor('settled', { since: 0, timeout: 60000 });
  await openFile(DEMO_FILE, { line: 1, column: 1 });
  const differed = JSON.parse(await tb.evaluate(PAGE_DEFAULTS));
  await ensureTheme('dark');
  await fixPageSize();
  return { settled, differed };
}

// ---- Project Settings (shoot_docs's settings setups)

// shoot_docs's settingPart since BETA 1052's Project Settings (a row per option, its parts classed by kind): NAME, DESC
// or VALUE of the row of `key`
const SETTING_PARTS = { NAME: '.tbps-optionName', DESC: '.tbps-optionDesc', VALUE: '.tbps-optionValueCol' };
const settingPart = (key, part) => `.tbps-optionRow[data-option-id="${key}"] ${SETTING_PARTS[part]}`;
// A path in the dialog that holds the Windows user name names the user "User" instead, in the page only, in its text
// and its text boxes. shoot_docs replaces the name (os.userInfo) anywhere; a script cannot read it, so here it is the
// folder after "\Users\", where the name is in a path.
const USER_RE = '(\\\\Users\\\\)[^\\\\]+';
const nameUserAsUserIn = (css) =>
  tb.evaluate(`(() => {
  const re = new RegExp(${JSON.stringify(USER_RE)}, "gi");
  const roots = ${css ? `[...document.querySelectorAll(${JSON.stringify(css)})]` : '[[...document.querySelectorAll(".modalDialogContainer")].pop()]'};
  for (const m of roots) {
    const walk = document.createTreeWalker(m, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) n.nodeValue = n.nodeValue.replace(re, "$1User");
    for (const i of m.querySelectorAll("input, textarea")) i.value = i.value.replace(re, "$1User");
  }
})()`);
const nameUserAsUser = () => nameUserAsUserIn(null);
// The dialog of Project > Project Settings (or Project > References, which filters its list to the library
// references), Cancel to close it; `prepare()` scrolls or switches it, `clipOf(box)` takes a part of it. Without
// annotation. `ready()`, when given, is polled (20 s) before the picture, and the dialog waited for again.
const LIBRARY_REFERENCES = 'tbProject_ShowReferences';
// the library list filled in: no library's symbol cell still "..." (the page writes it so until the compiler answers
// its librarySymbolRequest)
const REFERENCES_ANSWERED_JS = `[...document.querySelectorAll(".referencesListColSymbolInner")].filter((e) => e.getBoundingClientRect().width).every((e) => e.innerText.trim() !== "...")`;
const referencesAnswered = () => tb.evaluate(REFERENCES_ANSWERED_JS);
const settingsShot = (out, { command: id = 'tbProject_ShowSettings', prepare = null, clipOf = (m) => m, once = false, ready = null } = {}) => ({
  out,
  once,
  take: (want) =>
    inDialog({ command: id, title: 'Project Settings', close: 'Cancel' }, async () => {
      if (ready) {
        if (!(await waitFor(ready, { timeout: 20000, interval: 100 }))) throw new Error(`${out}: the dialog was not ready 20 s after it opened`);
        await dialogStill();
      }
      await nameUserAsUser();
      if (prepare) await prepare();
      return dialogShot(out, clipOf, { want });
    }),
});

// ---- running and debugging (shoot_docs's debugging setup: the code chapter's project with test/shots/debugging)

const LOOP_LINE = 'subtotal = subtotal + items(i).Quantity * price';
const codeExecuting = () => tb.evaluate('!!context.codeExecuting?.value');
const isPaused = () => tb.evaluate('!!context.atBreakpoint?.value');
const removePointer = () => tb.evaluate('document.getElementById("tbShotPointer")?.remove()');
// A function key pressed and released as a keyboard does (tb-operate.mjs's pressKey, for F1 to F12 only).
const pressFKey = (name) => tb.page.key(name);
// The value a panel's tree shows for the row at `names` (from the top), or null.
const treeValue = (panel, names) =>
  tb.evaluate(`(() => {
  let f = ${panel}.tree.rootFolder;
  for (const n of ${JSON.stringify(names)}) f = f && Object.values(f.entries || {}).find((e) => e.name === n);
  return f ? ((f.customRenderData || {}).value ?? null) : null;
})()`);
// The DEBUG CONSOLE emptied with its own button.
async function clearConsole() {
  if (await tb.evaluate('debugConsoleContent.dataNodes.length === 0')) return;
  const clear = await rectOf('[title="Clear Debug Console"]');
  if (!clear) throw new Error('the DEBUG CONSOLE has no Clear button');
  await clickAt(clear.x + clear.width / 2, clear.y + clear.height / 2);
  if (!(await waitFor(() => tb.evaluate('debugConsoleContent.dataNodes.length === 0'), { timeout: 5000 }))) throw new Error('the DEBUG CONSOLE was not cleared');
  await parkMouse();
}
// Nothing running, no breakpoint, no watch, no tab, the default layout and an empty console.
async function debugReset() {
  await resetUi();
  await removePointer();
  for (let i = 0; i < 3 && (await codeExecuting()); i++) {
    await command('tbDebug_Stop');
    await waitFor(async () => !(await codeExecuting()), { timeout: 15000, interval: 100 });
  }
  if (await codeExecuting()) throw new Error('the program would not end');
  await command('tbDebug_BreakpointsClear');
  await command('tbWatches_Clear');
  await closeTabs([], { discard: true });
  await defaultLayout();
  await clearConsole();
  await frames();
}
// tb-operate.mjs's waitForEditAnswer: the compiler has answered the last edit of the file in the code editor.
const EDIT_ANSWERED_JS = `new Promise((done) => setTimeout(() => {
  const tab = typeof openEditors === "undefined" ? null : openEditors.selectedEditorNode;
  done(!tab || !tab.fileNode || !tab.fileNode.pendingChangeConfirmation);
}, 0))`;
const waitForEditAnswer = async ({ timeout = 5000 } = {}) => (await waitFor(() => tb.evaluate(EDIT_ANSWERED_JS, { awaitPromise: true }), { timeout, interval: 10 })) === true;
// A breakpoint on the line of the open file holding `text`, set with F9 as a person sets it.
async function breakpointOn(text) {
  const { line } = await codePlace(text);
  if (!(await waitForEditAnswer())) throw new Error('the compiler never answered the last edit');
  await setCursor(line, 9);
  await pressFKey('F9');
  const set = await waitFor(
    () => tb.evaluate(`editor.getModel().getAllDecorations().some((d) => d.range.startLineNumber === ${line} && /breakpointActiveGlyph/.test(d.options.glyphMarginClassName || ""))`),
    { timeout: 5000, interval: 50 },
  );
  if (!set) throw new Error(`F9 set no breakpoint on ${JSON.stringify(text)}`);
  return line;
}
async function startRun() {
  await command('tbDebug_StartOrContinue');
  if (!(await waitFor(() => codeExecuting(), { timeout: 60000, interval: 100 }))) throw new Error('the IDE never started running the project');
  await frames();
}
async function waitStop(test, what) {
  const ok = await waitFor(async () => (await isPaused()) && (await test()), { timeout: 60000, interval: 150 });
  if (!ok) throw new Error(`the program did not stop ${what}`);
  await frames();
}
// Main run with a breakpoint on Total's loop line, stopped there on the loop's first pass (i = 0); Inventory open.
async function pausedInTotal() {
  await openFile(CHAPTER_FILE('Inventory.twin'));
  await breakpointOn(LOOP_LINE);
  await clearConsole();
  await startRun();
  await waitStop(async () => (await treeValue('variablesPanel', ['Locals', 'i'])) === '0', 'at the breakpoint in Total');
  // the panels fill in turn: wait for the call stack's two frames
  const frames2 = await waitFor(
    () => tb.evaluate('Object.values(liveStackTraceInfo).some((t) => Object.values(t || {}).filter((f) => f && f.name).length >= 2)'),
    { timeout: 10000, interval: 100 },
  );
  if (!frames2) throw new Error('the Call Stack never showed Total and Main');
}
// The Debug menu's state: Total paused, the caret in the code; the Run menu's: Checks' WaitAWhile run with F6.
async function pausedForMenu() {
  await debugReset();
  await pausedInTotal();
  const top = (await codePlace('Public Function Total')).line;
  await caretOn(LOOP_LINE, { offset: 4, top });
  if (!(await tb.evaluate('editor.hasTextFocus()'))) throw new Error('the code editor does not have the focus');
}
async function runningForMenu() {
  await debugReset();
  await openFile(CHAPTER_FILE('Checks.twin'));
  await caretOn('started = Timer', { offset: 4 });
  await command('tbDebug_RunOrPreview');
  if (!(await waitFor(() => codeExecuting(), { timeout: 30000, interval: 100 }))) throw new Error('F6 never started WaitAWhile');
  await frames();
}

const themedOut = (out, theme) => (theme === 'dark' ? out : out.replace(/\.png$/, '.light.png'));

// Takes each shot in the dark theme, then each again in the light one; writes each picture to --out under its docs
// path and says whether it equals the docs file. Returns the count of pictures that differ. A `once` shot (a picture
// the theme has no part in, whose light file shoot_docs does not keep) is taken in the dark pass only.
async function shootAll(shots, docs, { prefix = '' } = {}) {
  let differ = 0;
  for (const theme of ['dark', 'light']) {
    await ensureTheme(theme);
    for (const shot of shots) {
      if (shot.once && theme !== 'dark') continue;
      const out = themedOut(shot.out, theme);
      const t0 = Date.now();
      let want = null;
      try {
        want = await tb.readFile(docs + '/' + out, 'base64');
      } catch {}
      const r = await shot.take(want);
      await tb.writeFile(prefix + out, r.data, 'base64');
      // the picture's unsteady rects, for wv-job.mjs's `same`: two hosts' pictures may differ inside them
      if (r.masks?.length) await tb.writeFile(prefix + out + '.unsteady.json', JSON.stringify(r.masks));
      if (!r.equal) differ++;
      await tb.log(`${out}: ${r.near ? 'the docs file but for its noise allowance' : r.equal ? 'byte-identical to the docs file' : want ? 'DIFFERS from the docs file' : 'no docs file'} (${r.captures} capture(s), ${Date.now() - t0} ms)`);
    }
  }
  return differ;
}

return { IDE_SIZE, SCALE, TOP, snapOut, union, grow, quiet, frames, rectOf, mouseMove, parkMouse, clickAt, pressEscape, menuItems, closeMenus, menuOpened, openMenu, hoverItem, modals, waitModal, closeModal, resetUi, pageIsDark, ensureTheme, fixPageSize, PAGE_DEFAULTS, cutoutOn, cutoutOff, capture, setCapture, docsCapture, decodePng, nearPng, unsteadyRects, VIP_GOLD_SPARES, withinNoise, DOCS_NOISE, command, inDocked, treeIcon, shownRect, panelSel, panelCommand, undock, floatPanel, unfloatPanel, peNode, peFind, peOpen, peRightClick, afterReveal, openFile, setCursor, codePlace, caretOn, editorTabs, closeTabs, closeFindWidget, defaultLayout, CHAPTER_FILE, chapterTabs, focusCode, atSize, toolbarRect, editorPanelRect, buildConfiguration, codeLines, SAMPLE_FILE, TOP_MODAL, dialogStill, dialogBackgrounds, dialogShot, inDialog, tooltipOn, tooltipOff, tooltipShotTake, DEMO_FILE, prepareProject, settingPart, nameUserAsUserIn, nameUserAsUser, LIBRARY_REFERENCES, referencesAnswered, settingsShot, LOOP_LINE, codeExecuting, isPaused, pressFKey, treeValue, clearConsole, debugReset, waitForEditAnswer, breakpointOn, startRun, waitStop, pausedInTotal, pausedForMenu, runningForMenu, prepareNoProject, prepareSample, linksShot, menuShot, menuBarShot, glyphShot, glyphShots, themedOut, shootAll };
