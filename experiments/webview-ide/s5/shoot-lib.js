// The docs repo's scripts/shoot_docs.mjs helpers, ported to tb (stage 5, plan/PLAN-webview-ide.md section 22): the
// code is shoot_docs's, with c.send as tb.cdp and c.evaluate as tb.evaluate. A script loads it with
//   const lib = await tb.require('shoot-lib.js');
// Left out: the user-name check, --svg and the light picture's preference for the dark one (no picture here needs
// them: each has its file in the docs to equal).
// What the docs repo has as modules usable outside Node is not ported: it is canonical for them (the owner, 2026-12-19),
// and they are loaded from its scripts folder (a --read of every run, wv-job.mjs) by module-load.js: the noise rule, how
// the captures settle, the clips and the unsteady regions; and the page's operations: input, frames, cut-outs, menus,
// dialogs, the theme, the page's size, the panels, the Project Explorer, the editor's tabs and code, the tooltip, the build number a picture
// shows, and the annotations; a PNG's pixels (png-decode.mjs); the page brought to a setup's start (shot-open.mjs), running and
// debugging (shot-debug.mjs), and the shot recipes (shot-recipes.mjs), given our capture. Ours still: the capture, which judges
// against the docs file; the dialogs' waits, which wait for answers; the recent lists' answers, which the docs repo's Node hook gives.
// So this library gives a promise, which tb.require awaits.
return (async () => {
const dirs = [tb.script.replace(/[\\/][^\\/]*$/, ''), ...tb.readDirs].map((d) => d.replace(/\//g, '\\').replace(/\\+$/, ''));
const dirNamed = (name) => {
  const d = dirs.find((x) => x.toLowerCase().endsWith(`\\${name}`));
  if (!d) throw new Error(`shoot-lib: no ${name} folder to read (--read)`);
  return d;
};
const { load } = await tb.require(`${dirNamed('s5')}\\module-load.js`);
const shared = async (file) => (await load(`${dirNamed('scripts')}\\${file}`)).module;
const { withinNoise, NOISE_LEVELS, NOISE_SHARE } = await shared('lib\\shot-change.mjs');
const { settleCapture, CAPTURE_GAPS, CAPTURE_BUDGET_MS } = await shared('lib\\shot-settle.mjs');
const { IDE_SIZE, SCALE, grow, union, snapOut, unsteadyRects: rectsOf } = await shared('lib\\shot-geometry.mjs');
// the connection the docs repo's page functions take, over tb
const conn = {
  send: (method, params) => tb.cdp(method, params),
  evaluate(expression, { awaitPromise = false, timeout = null } = {}) {
    const value = tb.evaluate(expression, { awaitPromise });
    if (timeout === null) return value;
    const late = tb.sleep(timeout).then(() => {
      throw new Error(`the page gave no answer within ${timeout} ms`);
    });
    return Promise.race([value, late]);
  },
};
// the page's operations, each on `conn`
const on = (f) => (...args) => f(conn, ...args);
const input = await shared('lib\\tb-input.mjs');
const waitFor = on(input.waitFor);
const clickAt = on(input.clickAt);
const pressKey = on(input.pressKey);
const pressEscape = () => pressKey('Escape');
const pageOps = await shared('lib\\shot-page.mjs');
const [quiet, frames, rectOf, cutoutOn, cutoutOff, mouseMove] = ['quiet', 'frames', 'rectOf', 'cutoutOn', 'cutoutOff', 'mouseMove'].map((n) => on(pageOps[n]));
// given as a capture's `away`, which is called with nothing
const parkMouse = () => pageOps.parkMouse(conn);
const menus = await shared('lib\\shot-menus.mjs');
const { TOP, TOP_MODAL } = menus;
const [menuItems, closeMenus, menuOpened, openMenu, hoverItem] = ['menuItems', 'closeMenus', 'menuOpened', 'openMenu', 'hoverItem'].map((n) => on(menus[n]));
const [modals, command, waitModal, closeModal, resetUi] = ['modals', 'command', 'waitModal', 'closeModal', 'resetUi'].map((n) => on(menus[n]));
const themes = await shared('lib\\shot-theme.mjs');
const [pageIsDark, ensureTheme, fixPageSize] = ['pageIsDark', 'ensureTheme', 'fixPageSize'].map((n) => on(themes[n]));
const panels = await shared('lib\\shot-panels.mjs');
const { panelSel } = panels;
const [panelCommand, undock, floatPanel, unfloatPanel] = ['panelCommand', 'undock', 'floatPanel', 'unfloatPanel'].map((n) => on(panels[n]));
const [defaultLayout, toolbarRect] = ['defaultLayout', 'toolbarRect'].map((n) => on(panels[n]));
const dockedRect = on(panels.dockedRect);
const atSize = on(themes.atSize);
const { SHOWN_BUILD, buildPattern } = await shared('lib\\shot-build.mjs');
const { shownTextJs } = await shared('lib\\shot-shown.mjs');
const { LAYER_ID, ...annotation } = await shared('svgshot\\annotate.mjs');
const [annotate, unannotate] = ['annotate', 'unannotate'].map((n) => on(annotation[n]));
const explorer = await shared('lib\\shot-explorer.mjs');
const [peNode, peFind, peOpen, peRightClick] = ['peNode', 'peFind', 'peOpen', 'peRightClick'].map((n) => on(explorer[n]));
const tabs = await shared('lib\\shot-tabs.mjs');
const [editorTabs, closeTabs] = ['editorTabs', 'closeTabs'].map((n) => on(tabs[n]));
const codeEditor = await shared('lib\\tb-editor.mjs');
const [afterReveal, openFile, setCursor, waitForEditAnswer] = ['afterReveal', 'openFile', 'setCursor', 'waitForEditAnswer'].map((n) => on(codeEditor[n]));
const code = await shared('lib\\shot-code.mjs');
const [codePlace, caretOn, closeFindWidget, breakpointOn] = ['codePlace', 'caretOn', 'closeFindWidget', 'breakpointOn'].map((n) => on(code[n]));
const tooltips = await shared('lib\\shot-tooltip.mjs');
const [tooltipOn, tooltipOff] = ['tooltipOn', 'tooltipOff'].map((n) => on(tooltips[n]));
// a PNG's pixels, from its bytes or its base64, or null for a kind it does not read
const { decodePng } = await shared('lib\\png-decode.mjs');
// the page brought to a setup's start (the page's defaults, the theme, the size), the debugging states, and the shot recipes
const opening = await shared('lib\\shot-open.mjs');
const debugging = await shared('lib\\shot-debug.mjs');
const recipeKit = await shared('lib\\shot-recipes.mjs');
// A dialog opened by its command, finished as our own dialogStill says; `run` takes the picture, and it is closed however that goes.
const inDialog = (what, run) => menus.inDialog(conn, { ...what, settle: () => dialogStill() }, run);
// The page's defaults are the docs repo's (shot-open.mjs, PAGE_DEFAULTS_JS), which leaves the recent lists, twinBASIC's
// and VB6's, to its defaults hook (scripts/lib/tb-defaults.mjs, its wrapper of the host object): a Node module, which
// no runner script loads, and which tblaunch's IDE does not have. This wrapper answers the same calls the same way, from
// the page's own __tbRecents and __tbVb6Recents, which PAGE_DEFAULTS_JS empties; once a page. Under the shipped IDE
// (s5/node-tb.mjs) the hook answers first.
const HOST_RECENTS_JS = `(() => {
  if (window.__lrRecentsProxied) return;
  window.__lrRecentsProxied = true;
  window.__tbRecents ??= "";
  window.__tbVb6Recents ??= "";
  hostAppObject = new Proxy(hostAppObject, {
    get(target, key) {
      const member = Reflect.get(target, key);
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
  window.HostGetVB6RecentProjects = (done) => done("");
})()`;
const PAGE_DEFAULTS = opening.PAGE_DEFAULTS_JS;
const recentsOurs = () => tb.evaluate(HOST_RECENTS_JS);

// A probe may take the captures itself (s6/settle-lib.js): setCapture(fn), called as fn(clip, options, plainCapture).
let captureHook = null;
const setCapture = (fn) => {
  captureHook = fn;
};
const capture = (clip, options = {}) => (captureHook ? captureHook(clip, options, plainCapture) : plainCapture(clip, options));

// a capture's bytes, which the docs repo's modules take, from its base64, which the page and tb.writeFile take
const bytesOf = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
// where in a capture of `clip` the page draws differently from frame to frame of its own accord: the docs repo's
const unsteadyRects = (clip, unsteady) => rectsOf(conn, clip, unsteady);
// The two "See your logo here!" boxes of the VIP Gold supporters on About and the splash, the last two of the logos:
// their gradient is dithered differently from capture to capture, by a level or two over thousands of pixels
// (shoot_docs's VIP_GOLD_SPARES; the owner there: unsteady).
const VIP_GOLD_SPARES = [{ on: { css: '.vipGoldX:nth-last-child(2)' } }, { on: { css: '.vipGoldX:last-child' } }];
// The docs repo's own limits: every picture's allowance unless it names its own (the owner, 2026-12-10), as in shoot_docs.
const DOCS_NOISE = { levels: NOISE_LEVELS, share: NOISE_SHARE };

// The capture (plan/PLAN-webview-ide.md section 23, the capture loop): no rest and no gap after quiet() and two frames,
// since every picture is final at its first capture then; how the captures settle is the docs repo's settleCapture
// (scripts/lib/shot-settle.mjs), whose comment has the rule. `want` is the file already there (base64) or null. Returns
// { data (base64), equal, captures, masks }: `equal` when the picture is `want`, whose bytes `data` then is.
// `unsteady` names what no comparison counts, and `masks` are its rects, for whoever compares the picture with another
// host's (shootAll writes them beside the picture). `noise` ({ levels, share }) is the picture's allowance, DOCS_NOISE
// when it names none: a settled capture within it of `want` is `want` (`near` is then true), as shoot_docs keeps a file
// its capture is within noise of. `noise` is true in the answer when no two captures in a row were equal, and the later
// of the last two within noise of each other was taken.
// The page shows the docs pictures' build number in place of the one it runs, from the first capture on: run before each, as
// shoot_docs runs it, with the same list every time (the setters keep the first). The folder and the times, which shoot_docs
// rewrites too, show in no picture taken here.
let shownText = null;
async function showBuild() {
  if (!shownText) {
    const said = await tb.evaluate('tbVersionInfo');
    const build = /BETA (\d+)/.exec(said)?.[1];
    if (!build) throw new Error(`the page names no build: ${JSON.stringify(said)}`);
    shownText = shownTextJs([{ pattern: buildPattern(Number(build)), shown: String(SHOWN_BUILD) }]);
  }
  await tb.evaluate(shownText);
}
async function plainCapture(clip, { away = null, keep = null, solid = null, want = null, unsteady = null, noise = null } = {}) {
  // every picture has the docs repo's allowance unless it names its own, as shoot_docs's pictures have
  noise ??= DOCS_NOISE;
  if (away) await away();
  await showBuild();
  await quiet();
  try {
    if (keep) await cutoutOn(keep, solid);
    else await frames();
    const params = { format: 'png' };
    if (clip) params.clip = { ...clip, scale: 1 };
    const masks = await unsteadyRects(clip, unsteady);
    const t0 = Date.now();
    const wanted = want ? bytesOf(want) : null;
    const base64 = new Map();
    // each file's pixels once, for the loop and for the test against `want` after it
    const images = new WeakMap();
    const decode = async (png) => {
      if (!images.has(png)) {
        const image = await decodePng(png);
        if (!image) throw new Error('a PNG of a kind decodePng does not read');
        images.set(png, image);
      }
      return images.get(png);
    };
    let captures = 0;
    let lastTwo = [];
    let settled;
    try {
      settled = await settleCapture({
        next: async () => {
          const { data } = await tb.cdp('Page.captureScreenshot', params);
          const png = bytesOf(data);
          captures++;
          base64.set(png, data);
          lastTwo = [...lastTwo, data].slice(-2);
          return png;
        },
        decode,
        wants: wanted ? [wanted] : [],
        rects: masks,
        // two in a row that agree within the allowance of `want` end it (docs 57bcecb5): the test made after the loop,
        // masks and all, so that what stops the captures here is not found to differ there
        noise: { ...noise, rects: masks },
        budgetMs: CAPTURE_BUDGET_MS,
        gaps: CAPTURE_GAPS,
        sleep: (ms) => tb.sleep(ms),
      });
    } catch (e) {
      // the last two captures, for whoever looks into it (shoot_docs writes a .capture-N diff): in the run's output
      // folder, from which wv-job.mjs copies them to a folder that the next run's `prepare` leaves. The error says
      // whether they were written.
      let kept;
      try {
        await tb.writeFile('_unsettled-a.png', lastTwo[0], 'base64');
        await tb.writeFile('_unsettled-b.png', lastTwo[1], 'base64');
        await tb.writeFile('_unsettled.json', JSON.stringify({ clip, masks, captures, ms: Date.now() - t0 }));
        kept = 'the last two are _unsettled-a.png and _unsettled-b.png in the output folder';
      } catch (x) {
        kept = `the captures were not kept: ${(x && x.message) || x}`;
      }
      throw new Error(`the page kept changing: ${e.message} (${captures} capture(s) in ${Date.now() - t0} ms; ${kept})`);
    }
    if (settled.how === 'wanted') return { data: want, equal: true, captures, masks };
    const taken = { data: base64.get(settled.png), equal: false, captures, masks };
    if (settled.how === 'noise') {
      taken.noise = true;
      await tb.log(`settled by noise: no two captures in a row were equal (${captures} capture(s) in ${Date.now() - t0} ms)`);
    }
    // the test that settled it as `near`, made again for every other way it can settle, as shoot_docs's keep() does
    if (wanted && withinNoise(await decode(wanted), await decode(settled.png), { ...noise, rects: masks })) return { ...taken, data: want, equal: true, near: true };
    return taken;
  } finally {
    if (keep) await cutoutOff();
  }
}

// The no-project setup's prepare (the docs repo's prepareNoProjectPage), the dark theme; the page's defaults that
// differed. The New / Open dialog is finished, as our dialogStill says, before it is closed.
async function prepareNoProject() {
  await fixPageSize();
  if (!(await waitModal('New / Open', { timeout: 60000 }))) throw new Error('the IDE showed no New / Open dialog');
  await dialogStill();
  await recentsOurs();
  return (await opening.prepareNoProjectPage(conn)).defaults;
}

// shoot_docs's shots, as { out, take(want) } with take returning capture's result. The recipes are the docs repo's
// (shot-recipes.mjs), whose shots are { out, setup, take({ c }) } and take their pictures with the capture they are
// given, capture(c, name, clip, options): asOurs makes one of them ours, and the picture it captures is judged against
// the `want` its take was given. Their dialog shots wait for the dialog to be still for a time, not for its answers,
// so the dialog functions below stay ours (dialogStill, inDialog, dialogShot, settingsShot).
let wantNow = null;
const recipes = recipeKit.shotRecipes({
  capture: (c, name, clip, options = {}) => capture(clip, { ...options, want: wantNow }),
  report: (c, text) => tb.log(text),
});
const asOurs = (shot) => ({
  ...shot,
  async take(want) {
    wantNow = want;
    try {
      return await shot.take({ c: conn });
    } finally {
      wantNow = null;
    }
  },
});
const OUTLINE = recipeKit.OUTLINE;
const linksShot = asOurs(recipes.linksShot);
// a menu as a cut-out (the docs repo's menuShot): `before` and `after` are called with the connection, which ours ignore
const menuShot = (name, top, item = null, options = {}) => asOurs(recipes.menuShot(name, top, item, options));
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

// The element matching `css` in the docked panel headed `title`.
const inDocked = (title, css) => () => recipeKit.inDocked(title, css)(conn);
// The icon in front of a Project Explorer row.
const treeIcon = (text) => () => explorer.treeIcon(text)(conn);
// The first element matching `css` that is drawn, as a rectangle.
const shownRect = on(recipeKit.shownRect);

// ---- annotated pictures (the primitives and their anchors: the docs repo's scripts/svgshot/annotate.mjs)

// The name of a Project Explorer row, as an anchor.
const PE_ROW = (text) => ({ css: `${panelSel('PROJECT EXPLORER')} .itemNode`, text, own: true });
// A point `dy` below the panel's top edge, `dx` from its left edge, where a label ends.
const LEFT_OF = (panel, dy, dx = -30) => ({ of: panel, at: 'top-left', dx, dy });
// The docs repo's annotatedPanelShot, as ours took it: the picture's path first. The panel (and the menu `open` shows)
// on a plain ground of the colour of its own body, the annotations drawn over; `open`, `before` and `after` are called
// with the connection.
const annotatedPanelShot = (out, id, size, options = {}) =>
  asOurs(recipes.annotatedPanelShot(out.replace(/^.*\//, '').replace(/\.png$/, ''), id, size, { ...options, out }));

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
  await recentsOurs();
  // the docs repo's prepareSamplePage: the defaults, the Project Explorer's file view, the theme, the size, the mouse parked
  const differed = (await opening.prepareSamplePage(conn)).defaults;
  return { settled, differed };
}

// An icon clipped to its element's box (the docs repo's glyphShot): `find`, `prepare` and `restore` are called with
// the connection.
const glyphShot = (name, find, options = {}) => asOurs(recipes.glyphShot(name, find, options));
// the glyphs setup's icons, the docs repo's
const glyphShots = () => recipes.glyphShots.map(asOurs);

// ---- the code editor (shoot_docs's code-chapter setup)

const { CHAPTER_FILE } = debugging;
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

// EDITOR 1's box, its header included.
async function editorPanelRect() {
  const r = await dockedRect('EDITOR 1');
  if (!r) throw new Error('the page has no EDITOR 1');
  return r;
}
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

// Not the docs repo's dialogStill, which waits for 250 ms with no change: a wait here is for an event (RESUME.md, "The
// machine and time"). Waits until the page has nothing left to put in the top dialog: the host has answered a call made now (and so every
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
// A badge's title, drawn natively, which no capture holds: the replica of shot-tooltip.mjs, captured.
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
  await recentsOurs();
  // the docs repo's prepareProjectPage: the file open at its first line, the defaults, the theme, the size
  const differed = (await opening.prepareProjectPage(conn, DEMO_FILE)).defaults;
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

// The docs repo's (shot-debug.mjs): running, pausing and the DEBUG CONSOLE, and the states the Debug and Run menus are
// shown in.
const { LOOP_LINE } = debugging;
// A function key pressed and released as a keyboard does (tb-operate.mjs's pressKey, for F1 to F12 only).
const pressFKey = (name) => pressKey(name);
const [codeExecuting, isPaused, startRun, stopRun, consoleText, clearConsole, consoleRun, fixTimeTaken, debugReset, addWatch] = [
  'codeExecuting', 'isPaused', 'startRun', 'stopRun', 'consoleText', 'clearConsole', 'consoleRun', 'fixTimeTaken', 'debugReset', 'addWatch',
].map((n) => on(debugging[n]));
// the panel's tree value at `names`; waitStop's `test` and `what`; pausedInTotal's { pass, also, before }
const treeValue = on(debugging.treeValue);
const waitStop = on(debugging.waitStop);
const pausedInTotal = on(debugging.pausedInTotal);
// as menuShot's `before`, which is called with the connection: these take nothing of their own
const pausedForMenu = () => debugging.pausedForMenu(conn);
const runningForMenu = () => debugging.runningForMenu(conn);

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
  // what drew the pages, asked for after the last picture: the GPU, or software (--disable-gpu)
  await tb.log(`drawn by ${await tb.evaluate(`(() => {
    const gl = document.createElement("canvas").getContext("webgl");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = gl ? gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : "software, no WebGL";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return name;
  })()`)}`);
  return differ;
}

return { IDE_SIZE, SCALE, TOP, snapOut, union, grow, quiet, frames, rectOf, mouseMove, parkMouse, clickAt, pressEscape, menuItems, closeMenus, menuOpened, openMenu, hoverItem, modals, waitModal, closeModal, resetUi, pageIsDark, ensureTheme, fixPageSize, PAGE_DEFAULTS, cutoutOn, cutoutOff, capture, setCapture, decodePng, unsteadyRects, VIP_GOLD_SPARES, DOCS_NOISE, command, inDocked, treeIcon, shownRect, panelSel, panelCommand, undock, floatPanel, unfloatPanel, peNode, peFind, peOpen, peRightClick, afterReveal, openFile, setCursor, codePlace, caretOn, editorTabs, closeTabs, closeFindWidget, defaultLayout, CHAPTER_FILE, chapterTabs, focusCode, atSize, toolbarRect, editorPanelRect, buildConfiguration, codeLines, SAMPLE_FILE, TOP_MODAL, dialogStill, dialogBackgrounds, dialogShot, inDialog, tooltipOn, tooltipOff, tooltipShotTake, DEMO_FILE, prepareProject, settingPart, nameUserAsUserIn, nameUserAsUser, LIBRARY_REFERENCES, referencesAnswered, settingsShot, LOOP_LINE, codeExecuting, isPaused, pressFKey, treeValue, clearConsole, debugReset, waitForEditAnswer, breakpointOn, startRun, stopRun, consoleText, consoleRun, fixTimeTaken, addWatch, waitStop, pausedInTotal, pausedForMenu, runningForMenu, prepareNoProject, prepareSample, linksShot, menuShot, menuBarShot, glyphShot, glyphShots, annotate, unannotate, PE_ROW, LEFT_OF, annotatedPanelShot, themedOut, shootAll };
})();
