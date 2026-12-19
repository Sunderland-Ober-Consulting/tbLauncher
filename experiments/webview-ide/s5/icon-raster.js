// A probe (2026-12-19): why three dark tree icons (File-Green, tB-Green, tB-Red) drawn in software come out with other
// edges under tblaunch than on the shipped IDE (jobs/gpu-probe.job.json). Each is captured as glyphs.js has it, then
// again after a rest, after its tree was hidden and shown (a new raster), after a change of the page's size, and what
// the page says of it is logged. Nothing fails: the answers are in the log.
//   as glyphs.js: --read <the docs folder>, the sample project (jobs/icon-raster.job.json)
const lib = await tb.require('shoot-lib.js');
const docs = tb.readDirs[0];
const ICONS = { 'File-Green': 'CHANGELOG.md', 'tB-Green': 'frmMain.tbform', 'tB-Red': 'MainModule.twin', Folder: 'Sources' };
const facts = async (text) => JSON.parse(await tb.evaluate(`(() => {
  const n = [...document.querySelectorAll(".itemNode")].find((e) => e.textContent.trim() === ${JSON.stringify(text)});
  const e = n?.previousElementSibling;
  if (!e) return "null";
  const r = e.getBoundingClientRect(), s = getComputedStyle(e);
  const chain = [];
  for (let p = e; p; p = p.parentElement) {
    const c = getComputedStyle(p);
    const odd = ["transform", "willChange", "zoom", "filter", "opacity", "overflow", "contain"].filter((k) => !["none", "auto", "1", "visible", "normal"].includes(c[k])).map((k) => k + ":" + c[k]);
    if (odd.length || p.scrollTop) chain.push((p.id || p.className || p.tagName) + " " + odd.join(" ") + (p.scrollTop ? " scrollTop " + p.scrollTop : ""));
  }
  return JSON.stringify({ box: [r.x, r.y, r.width, r.height], tag: e.tagName, image32: [...s.backgroundImage].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261).toString(16), length: s.backgroundImage.length, rendering: s.imageRendering, size: s.backgroundSize, position: s.backgroundPosition, chain });
})()`));
const before = JSON.parse(await tb.evaluate('JSON.stringify({ dpr: devicePixelRatio, inner: [innerWidth, innerHeight], outer: [outerWidth, outerHeight], visible: document.visibilityState })'));
await lib.prepareSample();
await tb.log(`page before ${JSON.stringify(before)}, after ${await tb.evaluate('JSON.stringify({ dpr: devicePixelRatio, inner: [innerWidth, innerHeight] })')}`);
const open = lib.glyphShots().find((s) => s.out.endsWith('/Folder.png'));
await open.take(null);
for (const [name, text] of Object.entries(ICONS)) await tb.log(`${name}: ${JSON.stringify(await facts(text))}`);
const want = {};
for (const name of Object.keys(ICONS)) want[name] = await tb.readFile(`${docs}/IDE/Images/${name}.png`, 'base64');
async function take(what) {
  await lib.parkMouse();
  await lib.quiet();
  await lib.frames();
  const said = [];
  for (const [name, text] of Object.entries(ICONS)) {
    const [x, y, width, height] = (await facts(text)).box;
    const { data } = await tb.cdp('Page.captureScreenshot', { format: 'png', clip: { ...lib.snapOut({ x, y, width, height }), scale: 1 } });
    said.push(`${name} ${data === want[name] ? 'equal' : 'DIFFERS'}`);
  }
  await tb.log(`${what}: ${said.join(', ')}`);
}
const shot = async (name) => tb.writeFile(name, (await tb.cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64');
await shot('page.png');
const editors = () => tb.evaluate(`JSON.stringify({ monaco: document.querySelectorAll(".monaco-editor").length,
  shown: [...document.querySelectorAll(".monaco-editor")].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, e.className.slice(0, 80)]; }),
  canvases: [...document.querySelectorAll("canvas")].map((e) => { const r = e.getBoundingClientRect(); return [e.className, r.x, r.y, r.width, r.height]; }) })`);
await tb.log(`editor tabs ${JSON.stringify(await lib.editorTabs())}; ${await editors()}`);
// the page's compositor layers, and those that an icon's middle is in with why each is one
await tb.subscribe('LayerTree.layerTreeDidChange');
const since = tb.seq();
await tb.cdp('LayerTree.enable');
const latest = () => tb.events(since).filter((m) => m.event === 'cdp' && m.name === 'LayerTree.layerTreeDidChange' && m.params?.layers).pop()?.params.layers;
const layers = await tb.poll(latest, { timeout: 5000, interval: 100 });
await tb.writeFile('layers.json', JSON.stringify(layers, null, 1));
await tb.log(`layers: ${layers?.length ?? 'none reported'}`);
for (const l of layers ?? []) {
  const why = await tb.cdp('LayerTree.compositingReasons', { layerId: l.layerId }).catch(() => null);
  await tb.log(`layer ${l.width}x${l.height} at ${l.offsetX},${l.offsetY} drawn ${l.drawsContent} ${l.transform ? `transform ${l.transform.join(' ')}` : ''} ${(why?.compositingReasonIds ?? []).join(',')} ${l.scrollRects ? JSON.stringify(l.scrollRects) : ''}`);
}
await tb.cdp('LayerTree.disable');
const TREE = '[...document.querySelectorAll(".itemNode")].find((e) => e.textContent.trim() === "Sources").parentElement.parentElement';
await take('as glyphs.js has it');
await tb.sleep(1500);
await take('after 1.5 s');
await tb.cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 30, g: 30, b: 30, a: 1 } });
await take('an opaque dark page background');
await tb.cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
await take('a transparent page background');
await tb.cdp('Emulation.setDefaultBackgroundColorOverride', {});
await tb.evaluate(`(() => { const t = ${TREE}; window.tbShown = t.style.display; t.style.display = "none"; })()`);
await lib.frames();
await tb.evaluate(`(() => { ${TREE}.style.display = window.tbShown; })()`);
await take('the tree hidden and shown');
await tb.page.setViewport({ width: 1300, height: 900, scale: 2 });
await lib.frames();
await tb.page.setViewport({ ...lib.IDE_SIZE, scale: 2 });
await take('the page resized and back');
await lib.ensureTheme('light');
await lib.ensureTheme('dark');
await take('light and dark again');
// the empty code editor hidden, as the shipped IDE's page has it: its canvases put the tree in another layer
await tb.evaluate('hideMonaco()');
await take('the empty editor hidden');
await tb.log(`then ${await editors()}`);
// the same picture file as another image to the browser (bytes after its end, which no decoder reads), so that nothing
// it has decoded of the first is used again
const FRESH = (n) => `(() => {
  for (const text of ${JSON.stringify(Object.values(ICONS))}) {
    const e = [...document.querySelectorAll(".itemNode")].find((x) => x.textContent.trim() === text).previousElementSibling;
    const b64 = /base64,([^")]+)/.exec(getComputedStyle(e).backgroundImage)[1];
    e.style.backgroundImage = 'url("data:image/png;base64,' + btoa(atob(b64) + "tb" + ${n}) + '")';
  }
})()`;
await tb.evaluate(FRESH(1));
await take('each icon a fresh image');
await tb.log(`browser ${await tb.evaluate('navigator.userAgent')}; ${await tb.evaluate('JSON.stringify(navigator.userAgentData?.brands ?? null)')}`);
await tb.exit(0);
