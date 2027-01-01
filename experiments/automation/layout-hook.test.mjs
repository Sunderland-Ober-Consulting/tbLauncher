// The page's half of the layout (src/launcher/Sources/Ide/LayoutHook.twin), run against a stand-in for the page: where a panel is, the
// side of the editor it is on, what is told of a panel or a tool window that is in no document, and when a line is sent. No IDE.
//   node --test experiments/automation/layout-hook.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const source = [...readFileSync(new URL("../../src/launcher/Sources/Ide/LayoutHook.twin", import.meta.url), "utf8").matchAll(/^\s*s = s & "(.*)" & vbLf\s*$/gm)].map((m) => m[1].replaceAll('""', '"')).join("\n");
const tick = (ms = 5) => new Promise((ok) => setTimeout(ok, ms));

class El {
  constructor(cls = "", ...children) {
    Object.assign(this, { className: cls, children: [], parentNode: null, style: {}, innerText: "" });
    this.classList = { contains: (c) => this.className.split(" ").includes(c) };
    for (const c of children) this.add(c);
  }
  add(c) { c.parentNode?.drop(c); this.children.push(c); c.parentNode = this; return c; }
  drop(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; }
  contains(e) { for (let x = e; x; x = x.parentNode) if (x === this) return true; return false; }
  querySelector() { return this.children.find((c) => c.className === "sectionHeaderInner") ?? null; }
  getBoundingClientRect() { return { x: 1, y: 2, width: 3, height: 4 }; }
}

// a panel as the page has one: the box, the container in it, its header
function panel(id, title, box = "dockElementContainer") {
  const inner = new El("sectionHeaderInner");
  inner.innerText = title;
  const header = Object.assign(new El("sectionHeader", inner), { panelId: id });
  return { header, inner, box: new El(box, new El("toolWindowContainer", header)) };
}

async function page() {
  const told = [];
  const P = { EDITOR: panel("EDITOR", "EDITOR 1"), TOOLBAR: panel("TOOLBAR", ""), TREE: panel("PROJECT EXPLORER", "PROJECT EXPLORER"), PROPS: panel("PROPERTIES", "PROPERTIES"), CONSOLE: panel("DEBUG CONSOLE", "DEBUG CONSOLE"), WATCH: panel("WATCHES", "WATCHES", "floatingPanel") };
  const right = new El("dockGroup dockGroupHorizontal", P.TREE.box, P.PROPS.box);
  const left = new El("dockGroup dockGroupHorizontal", P.EDITOR.box, P.CONSOLE.box);
  const row = new El("dockGroup dockGroupVertical", left, right);
  const body = new El("body", new El("rootTop", new El("dockGroup dockGroupHorizontal", P.TOOLBAR.box, row)));
  const w = { location: { pathname: "/main.htm" }, setTimeout, queueMicrotask, addEventListener() {}, MutationObserver: class { constructor(f) { w.titled = f; } observe() {} },
    fs: { tree: { sectionHeader: P.TREE.header } }, codeEditorDockablePanel: { _this: { sectionHeader: P.EDITOR.header } }, toolbarPanel: { _this: { sectionHeader: P.TOOLBAR.header } },
    propertiesDockablePanel: { _this: { sectionHeader: P.PROPS.header } }, debugConsolePanel: { sectionHeader: P.CONSOLE.header }, watchPanel: { tree: { sectionHeader: P.WATCH.header } },
    toolWindowsById: {}, builtInPanelLayouts: { "<DEFAULT>": {} }, customPanelLayouts: {}, activePanelLayoutName: "<DEFAULT>", savePanelsConfiguration() {}, addInEvents: { toolWindowSetVisible() {} },
    tblaunchElements: { handleOf: (e) => (e.handle ??= 7) }, hostAppObject: { AutomationView: (t) => told.push(JSON.parse(t).layout) } };
  let loaded;
  w.document = { body, addEventListener: (n, f) => { if (n === "DOMContentLoaded") loaded = f; } };
  w.window = w;
  vm.createContext(w);
  vm.runInContext(source, w);
  loaded();
  await tick(130);
  return { w, told, P, body, left, now: () => told.at(-1), of: (id) => told.at(-1).panels.find((p) => p.i === id), change: async (f) => { f(); w.savePanelsConfiguration(); await tick(); } };
}

test("each docked panel's side of the editor, through the groups; the editor has none", async () => {
  const p = await page();
  assert.deepEqual(Object.fromEntries(p.now().panels.map((x) => [x.i, x.e])), { "PROJECT EXPLORER": "right", PROPERTIES: "right", EDITOR: undefined, TOOLBAR: "top", "DEBUG CONSOLE": "bottom", WATCHES: undefined });
  await p.change(() => p.left.drop(p.P.EDITOR.box));
  assert.ok(p.now().panels.every((x) => x.e === undefined));
  assert.equal(p.of("EDITOR").s, false);
  assert.equal(p.of("TOOLBAR").d, true);
});

test("a closed panel, a floating one, and one that floats and is not displayed", async () => {
  const p = await page();
  assert.deepEqual(p.of("WATCHES"), { i: "WATCHES", t: "WATCHES", d: false, s: false, b: null, z: 0 });
  await p.change(() => { p.body.add(p.P.WATCH.box); p.P.WATCH.box.style.zIndex = "1000000001"; });
  assert.deepEqual(p.of("WATCHES"), { i: "WATCHES", t: "WATCHES", d: false, s: true, b: [1, 2, 3, 4], z: 1000000001 });
  await p.change(() => { p.P.WATCH.box.style.display = "none"; });
  assert.equal(p.of("WATCHES").s, false);
  assert.equal(p.of("TOOLBAR").t, "TOOLBAR");
});

test("a tool window: shown, docked and hidden, and lost, with the handle it had", async () => {
  const p = await page();
  const t = panel("ADDIN_A", "MINE", "floatingPanel");
  const root = t.box.children[0].add(Object.assign(new El("sectionRoot"), { persistenceId: "A", sectionHeader: t.header, bodyElement: { style: { display: "block" } }, titleElement: t.inner, isConnected: true }));
  await p.change(() => { p.body.add(t.box); p.w.toolWindowsById.A = root; });
  assert.deepEqual(p.now().windows, [{ i: "A", t: "MINE", v: true, d: false, b: [1, 2, 3, 4], r: 7 }]);
  assert.equal(p.of("ADDIN_A").w, true);
  await p.change(() => { root.bodyElement.style.display = "none"; });
  assert.equal(p.now().windows[0].v, false);
  await p.change(() => { root.bodyElement.style.display = "block"; p.body.drop(t.box); t.header.drop(t.inner); root.isConnected = false; root.handle = 99; });
  assert.deepEqual(p.now().windows, [{ i: "A", t: "MINE", v: false, d: false, b: null, r: 7 }]);
});

test("one line for the changes of a turn, and none when nothing is new; a title's change is one", async () => {
  const p = await page();
  const n = p.told.length;
  p.w.savePanelsConfiguration();
  await tick();
  assert.equal(p.told.length, n);
  p.w.activePanelLayoutName = "";
  p.w.customPanelLayouts.Mine = {};
  p.w.savePanelsConfiguration();
  p.w.addInEvents.toolWindowSetVisible();
  await tick();
  assert.equal(p.told.length, n + 1);
  assert.deepEqual([p.now().active, p.now().saved], ["", ["<DEFAULT>", "Mine"]]);
  p.P.PROPS.inner.innerText = "Properties - Command1";
  p.w.titled();
  await tick(130);
  assert.equal(p.of("PROPERTIES").t, "Properties - Command1");
});

test("what the IDE cannot do is refused before the page's function runs, and a failure of the page's is told", async () => {
  const p = await page();
  const ran = [];
  for (const n of ["createNewDockGroupFromTwoElements", "removeDockedElement", "moveToFloatingPanel", "closePanelBySectionHeader", "showToolWindow"]) p.w[n] = () => { ran.push(n); };
  p.w.setActivePanelLayoutName = () => { throw new Error("half done"); };
  const lines = [];
  p.w.hostAppObject.AutomationView = (t) => lines.push(JSON.parse(t));
  const ask = (...a) => { p.w.tblaunchLayout(5, ...a); return lines.at(-1).done; };
  assert.deepEqual(ask("dock", "TOOLBAR", "EDITOR", "tab"), [5, "the IDE has no tabs of panels"]);
  assert.match(ask("dock", "TOOLBAR", "WATCHES", "left")[1], /WATCHES, which is not shown/);
  p.body.add(p.P.WATCH.box);
  assert.match(ask("dock", "TOOLBAR", "WATCHES", "left")[1], /WATCHES, which floats/);
  assert.match(ask("show", "NOPE")[1], /no such panel/);
  const t = panel("ADDIN_A", "MINE", "floatingPanel");
  p.w.toolWindowsById.A = Object.assign(new El("sectionRoot"), { persistenceId: "A", sectionHeader: t.header, bodyElement: { style: {} }, isConnected: false });
  for (const a of [["toolShow", "A"], ["show", "ADDIN_A"], ["float", "ADDIN_A", 1, 2, 3, 4], ["dock", "ADDIN_A", "EDITOR", "left"]]) assert.match(ask(...a)[1], /has lost/);
  assert.deepEqual(ask("toolHide", "A"), [5, ""]);
  assert.deepEqual(ask("set", "Mine"), [5, "the IDE failed at it: half done"]);
  assert.deepEqual(ran, []);
  assert.deepEqual(ask("hide", "TOOLBAR"), [5, ""]);
  assert.deepEqual(ran, ["closePanelBySectionHeader"]);
});
