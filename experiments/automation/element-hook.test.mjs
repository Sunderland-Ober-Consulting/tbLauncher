// The page's half of the element model (src/launcher/Sources/Ide/ElementHook.twin), run against a stand-in for the page: what is kept,
// the handles and ids over a redraw, what has gone, the hit test and a tree's items. No IDE.
//   node --test experiments/automation/element-hook.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const source = [...readFileSync(new URL("../../src/launcher/Sources/Ide/ElementHook.twin", import.meta.url), "utf8").matchAll(/^\s*s = s & "(.*)" & vbLf\s*$/gm)].map((m) => m[1].replaceAll('""', '"')).join("\n");
const tick = (ms = 5) => new Promise((ok) => setTimeout(ok, ms));

// as much of an element as the hook asks for; at: [x, y, w, h]
class El {
  constructor(tag, { id = "", cls = "", text = "", at = [0, 0, 10, 10], style = {}, ...more } = {}, ...children) {
    Object.assign(this, { tagName: tag.toUpperCase(), id, className: cls, at, style, title: "", disabled: false, parentElement: null, shadowRoot: null, childNodes: [] }, more);
    if (text) this.childNodes.push({ nodeType: 3, data: text });
    for (const c of children) this.add(c);
    this.classList = { contains: (c) => this.className.split(" ").includes(c) };
  }
  add(c) { c.parentElement = this; this.childNodes.push(c); return c; }
  remove() { const p = this.parentElement; p.childNodes = p.childNodes.filter((x) => x !== this); this.parentElement = null; El.page?.changed({ removedNodes: [this] }); }
  get children() { return this.childNodes.filter((c) => c instanceof El); }
  get isConnected() { for (let e = this; e; e = e.parentElement || e.host) if (e === El.page?.body) return true; return false; }
  get innerText() { return this.childNodes.map((c) => (c instanceof El ? c.innerText : c.data)).join(""); }
  getAttribute() { return null; }
  getRootNode() { return {}; }
  getBoundingClientRect() { const [x, y, width, height] = this.at; return { x, y, width, height }; }
  contains(o) { for (let e = o; e; e = e.parentElement) if (e === this) return true; return false; }
  *all() { for (const c of this.children) { yield c; yield* c.all(); } }
  querySelectorAll(sel) { return [...this.all()].filter((e) => e.classList.contains(sel.slice(1))); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
}

// a tree of the page's: a folder with files; as in the page, a folder's row carries its node and a file's does not, its node drawing it (treeViewItem)
function treeOf(names, w) {
  const tree = { showHiddenEntries: false };
  const node = (name, parent, entries) => ({ name, tree, parentFolder: parent, isFolder: !!entries, isCollapsed: false, isSelected: false, entries: entries ?? {}, getFullPath() { return parent ? parent.getFullPath() + "/" + name : ""; } });
  tree.rootFolder = node("root", null, {});
  const src = node("Sources", tree.rootFolder, {});
  tree.rootFolder.entries.Sources = src;
  for (const n of names) src.entries[n] = node(n, src);
  const draw = (box) => {
    for (const c of [...box.children]) c.remove();
    const row = (n, i, more = {}) => { n.innerDiv = new El("div", { cls: "treeItemInner", at: [500, 20 * i, 100, 20], ...more }, new El("div", { cls: "itemNode", text: n.name }), new El("div", { cls: "extraInfo", text: "more" })); box.add(new El("div", { cls: "treeItem" }, n.innerDiv)); };
    row(src, 0, { treeNode: src });
    Object.values(src.entries).forEach((n, i) => w.draw.call(n, () => row(n, i + 1)));
  };
  return { tree, src, draw };
}

function page(...content) {
  const told = [];
  const body = new El("body", { at: [0, 0, 800, 600] }, ...content);
  const seen = [];
  const w = { location: { pathname: "/main.htm" }, setTimeout, clearTimeout, getComputedStyle: (e) => ({ display: "block", visibility: "visible", ...e.style }),
    MutationObserver: class { constructor(f) { this.f = f; } observe() { seen.push(this.f); } },
    hostAppObject: { AutomationView: (t) => told.push(JSON.parse(t)) } };
  El.page = { body, changed: (r) => seen.forEach((f) => f([r])) };
  let loaded = () => {};
  w.document = { body, addEventListener: (_, f) => { loaded = f; }, activeElement: body, querySelectorAll: (s) => body.querySelectorAll(s),
    elementFromPoint: (x, y) => [body, ...body.all()].filter((e) => { const [a, b, c, d] = e.at; return x >= a && y >= b && x < a + c && y < b + d; }).sort((a, b) => (a.z ?? 0) - (b.z ?? 0)).at(-1) ?? null };
  w.window = w;
  vm.createContext(w);
  vm.runInContext("class treeViewItem { render(draw) { draw(); } }", w);
  vm.runInContext(source, w);
  loaded();
  w.draw = vm.runInContext("(function (draw) { return treeViewItem.prototype.render.call(this, draw); })", w);
  const read = (ask = {}) => { const r = JSON.parse(JSON.stringify(w.tblaunchElements.read(ask))); r.by = Object.fromEntries(r.n.map((e) => [e[2], { h: e[0], parent: e[1], role: e[3], name: e[4], text: e[5], at: e[6], visible: !!(e[7] & 1), enabled: !!(e[7] & 2), focused: !!(e[7] & 4), states: e[8], props: e[9] }])); return r; };
  return { w, body, told, read };
}
const button = (more = {}) => new El("div", { id: "buildIcon", cls: "icon", boundCommand: "tbBuild_Start", unalteredTitle: "Build", at: [20, 30, 16, 16], ...more });

test("the hook's source was found, and does nothing on another page", () => {
  assert.ok(source.length > 5000);
  const w = { location: { pathname: "/toolWindow.htm" } };
  w.window = w;
  vm.runInNewContext(source, w);
  assert.equal(w.tblaunchElements, undefined);
});

test("what is kept: the window first, a control with its command, a text's own, and not what lies between", () => {
  const p = page(new El("div", { id: "rootMenu2" }, new El("div", {}, button(), new El("div", { text: "PREVIEW" }))), new El("style", { text: "a{}" }));
  const r = p.read();
  assert.equal(r.n[0][3], "window");
  assert.equal(r.n.length, 4);
  assert.deepEqual([r.by.buildIcon.role, r.by.buildIcon.name, r.by.buildIcon.props.command, r.by.buildIcon.enabled], ["button", "Build", "tbBuild_Start", true]);
  assert.equal(r.by.buildIcon.parent, r.by.rootMenu2.h);
  assert.deepEqual([r.by["rootMenu2/label[0]"].text, r.by.rootMenu2.text, r.by.rootMenu2.role], ["PREVIEW", "", "toolbar"]);
});

test("hidden by itself or by what holds it, disabled, focused; two commands give the one that would run", () => {
  const undo = button({ id: "undoIcon", boundCommand: ["a", "b"], contextAwareBoundCommand: "b" });
  const p = page(new El("div", { id: "off", style: { display: "none" } }, new El("input", { id: "in", value: "x", type: "text" })), button({ cls: "icon disabledCommand", style: { visibility: "hidden" } }), undo);
  p.w.document.activeElement = undo;
  const { by } = p.read();
  assert.deepEqual([by.off.visible, by.in.visible, by.in.props.value, by.in.role], [false, false, "x", "textBox"]);
  assert.deepEqual([by.buildIcon.visible, by.buildIcon.enabled], [false, false]);
  assert.deepEqual([by.undoIcon.focused, by.undoIcon.props.command, by.buildIcon.focused], [true, "b", false]);
});

test("a handle and a made id stay; a new element has new ones, and the page's own id is given to one element alone", () => {
  const box = new El("div", { id: "box" }, new El("div", { text: "one" }), new El("div", { text: "two" }));
  const p = page(box, button(), button());
  const a = p.read();
  const b = p.read();
  assert.deepEqual(a.n, b.n);
  assert.equal(new Set(a.n.map((e) => e[2])).size, a.n.length);
  const two = a.by["box/label[1]"].h;
  box.children[0].remove();
  const c = p.read();
  assert.equal(c.by["box/label[1]"].h, two);
  assert.deepEqual(c.gone, [a.by["box/label[0]"].h]);
  box.add(new El("div", { text: "three" }));
  const d = p.read();
  assert.equal(d.by["box/label[0]"].text, "three");
  assert.ok(d.by["box/label[0]"].h > Math.max(...a.n.map((e) => e[0])));
  assert.equal(d.gone, undefined);
});

test("what goes is told by itself, once, and nothing before the first reading", async () => {
  const x = button();
  const y = new El("div", { id: "menu" });
  const p = page(x, y);
  y.remove();
  await tick(130);
  assert.deepEqual(p.told, []);
  const h = p.read().by.buildIcon.h;
  x.remove();
  await tick(130);
  assert.deepEqual(p.told, [{ gone: [h] }]);
  assert.equal(p.read().gone, undefined);
});

test("a tree's row keeps its handle when the rows are drawn anew, and loses it when its file goes", async () => {
  const box = new El("div", { cls: "tree", id: "explorer" });
  const p = page(box);
  const t = treeOf(["A.twin", "B.twin"], p.w);
  p.w.fs = { tree: t.tree };
  t.draw(box);
  const rows = (r) => Object.fromEntries(r.n.filter((e) => e[3] === "treeItem").map((e) => [e[5], e[0]]));
  const a = p.read();
  assert.deepEqual(Object.keys(rows(a)), ["Sources", "A.twin", "B.twin"]);
  assert.equal(a.n.find((e) => e[5] === "A.twin")[9].path, "/Sources/A.twin");
  assert.deepEqual(a.n.find((e) => e[5] === "Sources")[8], ["expanded"]);
  t.draw(box);
  await tick(130);
  assert.deepEqual(p.told, []);
  assert.deepEqual(rows(p.read()), rows(a));
  delete t.src.entries["A.twin"];
  t.draw(box);
  await tick(130);
  assert.deepEqual(p.told, [{ gone: [rows(a)["A.twin"]] }]);
  assert.deepEqual(rows(p.read()), { Sources: rows(a).Sources, "B.twin": rows(a)["B.twin"] });
});

test("the items of a tree, a part of them, and none for a button", () => {
  const box = new El("div", { cls: "tree", id: "explorer" });
  const p = page(box, button());
  const t = treeOf(["A.twin", "B.twin"], p.w);
  p.w.fs = { tree: t.tree };
  t.draw(box);
  t.src.entries["B.twin"].isSelected = true;
  const { by } = p.read();
  const all = p.read({ items: by.explorer.h, first: 0, limit: -1 }).items;
  assert.deepEqual([all.total, all.list[0].t, all.list[0].x, all.list[0].k.map((k) => [k.i, k.t, k.s, k.p])], [1, "Sources", true, [[0, "A.twin", false, "/Sources/A.twin"], [1, "B.twin", true, "/Sources/B.twin"]]]);
  assert.deepEqual(p.read({ items: by.explorer.h, first: 1, limit: -1 }).items, { total: 1, list: [] });
  assert.equal(p.read({ items: by.buildIcon.h, first: 0, limit: -1 }).items, null);
});

test("the hit test is the page's: the nearest element kept, what is on top, and 0 outside", () => {
  const p = page(button({}), new El("div", { id: "cover", at: [18, 28, 4, 4], z: 1 }, new El("div", { at: [18, 28, 4, 4], z: 2 })));
  const { by } = p.read();
  const hit = (x, y) => p.read({ point: [x, y] }).hit;
  assert.equal(hit(30, 40), by.buildIcon.h);
  assert.equal(hit(20, 30), by.cover.h);
  assert.equal(hit(400, 400), by[p.read().n[0][2]].h);
  assert.equal(hit(900, 10), 0);
});

test("a tool window's elements have its name before their own id; an add-in's button is told for the host to name", () => {
  const header = new El("div", {}, new El("div", { cls: "sectionHeaderInner", text: "MY WINDOW" }));
  const tw = new El("div", { id: "toolWindow900", persistenceId: "MyWindow", cls: "sectionRoot", text: "myRoot", sectionHeader: header }, new El("div", { text: "(currently unavailable)" }));
  const inner = new El("div", { id: "go", text: "Go", onclick() {} });
  tw.shadowRoot = { children: [inner] };
  inner.host = tw;
  const p = page(tw, new El("div", { id: "addinButton-Search", cls: "icon", text: "Search" }));
  const { by } = p.read();
  assert.deepEqual([by["toolWindow/MyWindow"].role, by["toolWindow/MyWindow"].name, by["toolWindow/MyWindow"].text], ["toolWindow", "MY WINDOW", ""]);
  assert.equal(Object.values(by).some((n) => n.text === "(currently unavailable)"), false);
  assert.deepEqual([by["toolWindow/MyWindow/go"].role, by["toolWindow/MyWindow/go"].text], ["button", "Go"]);
  assert.deepEqual([by["addin//Search"].role, by["addin//Search"].text], ["button", "Search"]);
});

test("two add-ins' buttons of one id both have it, told apart by their name", () => {
  const p = page(...["One", "Two"].map((text) => new El("div", { id: "addinButton-Go", cls: "icon", text })));
  const ids = () => p.read().n.slice(1).map((e) => [e[2], e[4]]);
  assert.deepEqual(ids(), [["addin//Go", "One"], ["addin//Go", "Two"]]);
  assert.deepEqual(ids(), [["addin//Go", "One"], ["addin//Go", "Two"]]);
});

test("of the code editor: itself, its caret and the error panel", () => {
  const panel = new El("div", { cls: "errorWidget" }, new El("div", { cls: "errorWidgetButton", text: "Stop" }));
  const ed = new El("div", { cls: "monaco-editor", at: [100, 100, 300, 200] }, new El("div", { cls: "view-line", text: "Dim x" }), new El("div", { cls: "cursors-layer" }), panel);
  const p = page(new El("div", { id: "codePanelMain" }, ed));
  p.w.editor = { getDomNode: () => ed, getPosition: () => ({ lineNumber: 1, column: 1 }), getScrolledVisiblePosition: () => ({ left: 40, top: 5, height: 18 }) };
  p.w.document.activeElement = ed.children[0];
  const r = p.read();
  assert.deepEqual(r.n.slice(1).map((e) => e[3]), ["panel", "editor", "caret", "button"]);
  const [, , e, c, b] = r.n;
  assert.deepEqual([e[7], c[1] === e[0], c[6], b[5], b[1] === e[0]], [7, true, [140, 105, 2, 18], "Stop", true]);
});
