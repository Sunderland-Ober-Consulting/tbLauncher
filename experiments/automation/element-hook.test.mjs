// The page's half of the element model (src/launcher/Sources/Ide/ElementHook.twin), run against a stand-in for the page: what is kept,
// the handles and ids over a redraw, what has gone, the hit test, a tree's items, where a press lands and a scroll into view. No IDE.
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
  getAttribute(a) { return this.attrs?.[a] ?? null; }
  getRootNode() { let e = this; while (e.parentElement) e = e.parentElement; return e.host ? e : El.page.w; }
  get clientLeft() { return 0; }
  get clientTop() { return 0; }
  get clientWidth() { return this.at[2]; }
  get clientHeight() { return this.at[3]; }
  scrollIntoView() { this.scrolled = (this.scrolled ?? 0) + 1; this.onScroll?.(); }
  getBoundingClientRect() { const [x, y, width, height] = this.at; return { x, y, width, height }; }
  contains(o) { for (let e = o; e; e = e.parentElement) if (e === this) return true; return false; }
  *all() { for (const c of this.children) { yield c; yield* c.all(); } }
  querySelectorAll(sel) { return [...this.all()].filter((e) => (sel[0] === "." ? e.classList.contains(sel.slice(1)) : e.tagName === sel.toUpperCase())); }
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
  const w = { location: { pathname: "/main.htm" }, setTimeout, clearTimeout, getComputedStyle: (e) => ({ display: "block", visibility: "visible", overflowX: "visible", overflowY: "visible", ...e.style }), innerWidth: 800, innerHeight: 600,
    MutationObserver: class { constructor(f) { this.f = f; } observe() { seen.push(this.f); } },
    hostAppObject: { AutomationView: (t) => told.push(JSON.parse(t)) } };
  const heard = {};
  w.addEventListener = (t, f) => (heard[t] ??= new Set()).add(f);
  w.removeEventListener = (t, f) => heard[t]?.delete(f);
  const fire = (t, e = {}) => { for (const f of [...(heard[t] ?? [])]) f(e); };
  El.page = { w, body, changed: (r) => seen.forEach((f) => f([r])) };
  const starts = [];
  const loaded = () => starts.forEach((f) => f());
  w.document = { body, addEventListener: (_, f) => starts.push(f), activeElement: body, querySelectorAll: (s) => body.querySelectorAll(s),
    elementFromPoint: (x, y) => [body, ...body.all()].filter((e) => { const [a, b, c, d] = e.at; return x >= a && y >= b && x < a + c && y < b + d; }).sort((a, b) => (a.z ?? 0) - (b.z ?? 0)).at(-1) ?? null };
  w.window = w;
  vm.createContext(w);
  vm.runInContext("class treeViewItem { render(draw) { draw(); } }", w);
  vm.runInContext(source, w);
  loaded();
  w.draw = vm.runInContext("(function (draw) { return treeViewItem.prototype.render.call(this, draw); })", w);
  const read = (ask = {}) => { const r = JSON.parse(JSON.stringify(w.tblaunchElements.read(ask))); r.by = Object.fromEntries(r.n.map((e) => [e[2], { h: e[0], parent: e[1], role: e[3], name: e[4], text: e[5], at: e[6], visible: !!(e[7] & 1), enabled: !!(e[7] & 2), focused: !!(e[7] & 4), states: e[8], props: e[9] }])); return r; };
  const press = (e) => { fire("pointerdown", { composedPath: () => [e] }); return w.tblaunchElements.landed(); };
  return { w, body, told, read, fire, press, loaded };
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

test("a press lands on the nearest element kept, as the hit test says, told once; a new element's handle is the one it is read with", () => {
  const p = page(button({}), new El("div", { id: "cover", at: [100, 28, 4, 4] }, new El("div", { at: [100, 28, 4, 4] })));
  const { by } = p.read();
  assert.equal(p.press(p.body.children[0]), by.buildIcon.h);
  assert.equal(p.w.tblaunchElements.landed(), 0);
  assert.equal(p.press(p.body.children[1].children[0]), by.cover.h);
  assert.equal(p.press(p.body), by.window.h);
  const late = p.body.add(new El("div", { id: "late" }));
  const h = p.press(late);
  assert.ok(h > by.cover.h);
  assert.equal(p.read().by.late.h, h);
});

test("a press in a tree's row is the row's, in the code editor the editor's, and on its error panel the button's", () => {
  const stop = new El("div", { cls: "errorWidgetButton", text: "Stop" });
  const line = new El("div", { cls: "view-line", text: "Dim x", id: "aLine" });
  const ed = new El("div", { cls: "monaco-editor" }, line, new El("div", { cls: "cursors-layer" }), new El("div", { cls: "errorWidget" }, stop));
  const box = new El("div", { cls: "tree", id: "explorer" });
  const p = page(box, ed);
  const t = treeOf(["A.twin"], p.w);
  t.draw(box);
  const r = p.read();
  const of = (role, text = "") => r.n.find((e) => e[3] === role && e[5] === text)[0];
  assert.equal(p.press(t.src.entries["A.twin"].innerDiv.children[0]), of("treeItem", "A.twin"));
  assert.equal(p.press(line), of("editor"));
  assert.equal(p.press(stop), of("button", "Stop"));
});

test("a tick the page draws is a check box: ticked, clear, or waiting for its answer", () => {
  const cell = (cls) => new El("div", { cls: "referencesListColEnabled", id: cls, onclick() {} }, new El("div", { cls }));
  const { by } = page(cell("tickIcon2"), cell("tickIcon2empty"), cell("tickIconInProgress"), new El("div", { id: "plain", onclick() {} }, new El("div", { cls: "other" }))).read();
  const of = (id) => [by[id].role, by[id].props.checked, by[id].states.join()];
  assert.deepEqual(["tickIcon2", "tickIcon2empty", "tickIconInProgress", "plain"].map(of), [["checkBox", true, "checked"], ["checkBox", false, ""], ["checkBox", undefined, "loading"], ["panel", undefined, ""]]);
});

test("a reference's tick, beside the handle it is dragged by: a check box where the tick is drawn, and the handle in it", () => {
  const grip = new El("div", { cls: "tbpsRefDragIcon", text: "\u283f", title: "Drag to reorder", at: [0, 0, 10, 20] });
  const { by, n } = page(new El("div", { id: "cell", onclick() {}, at: [0, 0, 40, 20] }, grip, new El("div", { cls: "tickIcon2", at: [10, 0, 30, 20] })), new El("div", { id: "other", onclick() {} }, new El("div"), new El("div", { cls: "tickIcon2" }))).read();
  assert.deepEqual([by.cell.role, by.cell.props.checked, by.cell.at, by.other.role], ["checkBox", true, [10, 0, 30, 20], "panel"]);
  assert.deepEqual(n.filter((e) => e[1] === by.cell.h).map((e) => [e[3], e[9].tooltip]), [["label", "Drag to reorder"]]);
});

test("what says what it is, by role, aria-*, tabindex or title: listed with its states and its tooltip, its parts under it", () => {
  const said = (tag, attrs, more = {}, ...kids) => new El(tag, { attrs, ...more }, ...kids);
  const text = (t, more = {}) => new El("span", { text: t, ...more });
  const r = page(new El("div", { id: "box" },
    said("div", { role: "listitem", "aria-label": "A row", "aria-expanded": "false" }, { title: "Its tooltip" }, text("First"), text("Second", { title: "Of the second" })),
    said("button", { role: "option", "aria-selected": "true" }, {}, text("Chosen")), said("button", { "aria-pressed": "true" }, { text: "Toggle" }), said("span", { role: "button", "aria-disabled": "true" }, { text: "Greyed" }),
    said("div", { role: "listbox", tabindex: "0", "aria-label": "Members" }, {}, said("div", { role: "presentation" }, {}, text("In it"))), said("section", { role: "dialog" }, {}, text("Inside")),
    said("div", { role: "status" }), new El("div", { title: "Drag to resize" }), new El("div"))).read();
  const at = (h) => r.n.filter((e) => e[1] === h).map((e) => [e[3], e[4], e[5], e[8].join(), e[9].tooltip ?? ""]);
  const box = r.by.box.h;
  assert.deepEqual(at(box), [["listItem", "A row", "", "collapsed", "Its tooltip"], ["listItem", "", "", "selected", ""], ["button", "Toggle", "Toggle", "pressed", ""], ["button", "Greyed", "Greyed", "", ""],
    ["list", "Members", "", "", ""], ["panel", "", "", "", ""], ["label", "", "", "", ""], ["panel", "Drag to resize", "", "", "Drag to resize"]]);
  const kids = r.n.filter((e) => e[1] === box).map((e) => e[0]);
  assert.deepEqual(at(kids[0]).map((e) => [e[2], e[4]]), [["First", ""], ["Second", "Of the second"]]);
  assert.deepEqual([at(kids[1])[0][2], at(kids[4])[0][2], r.n.find((e) => e[5] === "Greyed")[7] & 2], ["Chosen", "In it", 0]);
});

test("the code editor's own elements are listed no more for what they say", () => {
  const r = page(new El("div", { cls: "monaco-editor", id: "ed" }, new El("div", { cls: "errorWidget", id: "panel" }, new El("div", { attrs: { role: "button", "aria-label": "x" } }), new El("div", { title: "y" })))).read();
  assert.deepEqual(r.n.map((e) => e[3]), ["window", "editor", "panel"]);
});

test("a tab has its file's path as its tooltip, a tree's row none", () => {
  const box = new El("div", { cls: "tree", id: "explorer" });
  const p = page(new El("div", { cls: "tabItem", id: "aTab", editorNode: { fileNode: { toolTip: "/P/Sources/A.twin", getFullPath: () => "/P/Sources/A.twin" } } }), box);
  treeOf(["A.twin"], p.w).draw(box);
  const r = p.read();
  assert.equal(r.by.aTab.props.tooltip, "/P/Sources/A.twin");
  assert.ok(r.n.filter((e) => e[3] === "treeItem").length === 2 && r.n.filter((e) => e[3] === "treeItem").every((e) => e[9].tooltip === undefined));
});

test("a drag: from the browser's own dragstart, unless the page refuses it, to its end; over once the page has had a dragover there", () => {
  const p = page(button({}));
  const at = (x, y) => p.w.tblaunchElements.dragAt(x, y);
  p.fire("dragstart", { isTrusted: false });
  p.fire("dragstart", { isTrusted: true, defaultPrevented: true });
  assert.equal(at(5, 5), "none");
  p.fire("dragstart", { isTrusted: true, defaultPrevented: false });
  assert.equal(at(5, 5), "due");
  p.fire("dragover", { isTrusted: true, clientX: 5, clientY: 5 });
  assert.deepEqual([at(5.4, 5), at(50, 5)], ["over", "due"]);
  p.fire("dragend", { isTrusted: true });
  assert.equal(at(5, 5), "none");
});

test("what a drop would land on has the state dropTarget: a tab's side, a folder's row, a panel's side", () => {
  const box = new El("div", { cls: "tree", id: "explorer" });
  const p = page(box, new El("div", { cls: "tabItem tabDropZoneRight", id: "aTab" }), new El("div", { cls: "toolWindowContainer dockWithinLeft" }, new El("div", { cls: "sectionRoot", id: "aPanel" })));
  const t = treeOf(["A.twin"], p.w);
  t.src.domObject = new El("div", { cls: "treeItem folderDropZone" });
  t.draw(box);
  assert.deepEqual(p.read().n.filter((e) => e[8].includes("dropTarget")).map((e) => e[3]), ["treeItem", "tab", "panel"]);
});

test("a scroll into view: none for what is in full view, its end awaited, and why not for what cannot be shown", async () => {
  const row = new El("div", { id: "row", at: [10, 500, 50, 20] });
  const pane = new El("div", { id: "pane", at: [0, 0, 200, 300], style: { overflowY: "auto" } }, new El("div", { id: "first", at: [10, 10, 50, 20] }), row);
  const p = page(pane, new El("div", { id: "flat", at: [0, 0, 0, 0] }));
  const { by } = p.read();
  const scroll = (h) => p.w.tblaunchElements.scroll(h);
  assert.equal(await scroll(by.first.h), "");
  assert.equal(pane.children[0].scrolled, undefined);
  let ended = false;
  row.onScroll = () => { row.at = [10, 140, 50, 20]; };
  const s = Promise.resolve(scroll(by.row.h)).then((r) => { ended = true; return r; });
  await tick(30);
  assert.deepEqual([row.scrolled, ended], [1, false]);
  p.fire("scrollend");
  assert.equal(await s, "");
  row.at = [10, 500, 50, 20];
  row.onScroll = undefined;
  assert.match(await scroll(by.row.h), /cannot be scrolled/);
  assert.match(await scroll(by.flat.h), /not drawn/);
  assert.match(await scroll(9999), /gone/);
});

test("what the code editor holds is brought into view by the editor's own scroll", () => {
  const stop = new El("div", { cls: "errorWidgetButton", text: "Stop", at: [120, 400, 50, 20] });
  const ed = new El("div", { cls: "monaco-editor", at: [100, 100, 300, 200], style: { overflowX: "hidden", overflowY: "hidden" } }, new El("div", { cls: "errorWidget" }, stop));
  const p = page(ed);
  let to = null;
  p.w.editor = { getDomNode: () => ed, getPosition: () => null, getScrollTop: () => 1000, getScrollLeft: () => 0, setScrollPosition: (o) => { to = o; stop.at = [120, 280, 50, 20]; }, render() {} };
  assert.equal(p.w.tblaunchElements.scroll(p.read().n.find((e) => e[5] === "Stop")[0]), "");
  assert.deepEqual([to.scrollTop, to.scrollLeft, stop.scrolled], [1120, 0, undefined]);
});

test("over the editor's text: a hover with its links alone, and an add-in's widget with what it holds", () => {
  const link = new El("a", { text: "Press me", at: [90, 5, 0, 10] }, new El("span", { text: "!" }));
  const word = new El("span", { text: "Dim n As Long" });
  const hover = new El("div", { cls: "monaco-hover" }, word, new El("p", {}, link));
  const inside = new El("a", { text: "Run probe" });
  const root = new El("div", {}, inside);
  root.host = new El("div", { id: "addinWidgetId900" });
  root.host.shadowRoot = root;
  const ed = new El("div", { cls: "monaco-editor" }, new El("div", { cls: "view-line", text: "Dim x" }), hover, root.host);
  const elsewhere = new El("a", { text: "not in the editor" });
  const p = page(ed, elsewhere);
  p.w.activeAddinWidgets = { 900: root.host };
  p.w.document.createRange = () => ({ selectNodeContents(e) { this.e = e; }, getBoundingClientRect() { return { x: 20, y: 6, width: 50, height: 9 }; } });
  const r = p.read();
  assert.deepEqual(r.n.slice(1).map((e) => [e[3], e[5]]), [["editor", ""], ["panel", ""], ["link", "Press me!"], ["panel", ""], ["link", "Run probe"], ["label", "not in the editor"]]);
  const [, e, h, l, a, i] = r.n;
  assert.deepEqual([h[1], l[1], a[1], a[2], i[1]], [e[0], h[0], e[0], "addinWidgetId900", a[0]]);
  assert.deepEqual([...l[6]], [20, 6, 50, 9]);
  assert.equal(p.press(link.children[0]), l[0]);
  assert.equal(p.press(word), h[0]);
  assert.equal(p.w.tblaunchElements.handleOf(root.host), a[0]);
});

test("the CodeLens entries: a link each, a label for one with no command, and nothing for the bar between two", () => {
  const own = (title) => new El("div", { cls: "codeLensWidget" }, new El("div", { cls: "codeLensWidgetIndent" }), new El("div", { cls: "codeLensWidgetText", text: title, onclick() {} }));
  const [run, plain] = [own("run Main"), own("no command")];
  const two = new El("span", { cls: "codelens-decoration" }, new El("a", { text: "one", id: "0" }), new El("span", { text: "|" }), new El("span", { text: "two" }), new El("span", { text: "|" }), new El("a", { text: "three", id: "2" }));
  const ed = new El("div", { cls: "monaco-editor" }, run, plain, two);
  const p = page(ed);
  Object.assign(p.w, { pendingCodeLensWidgets: [], addCodeLens: (w) => p.w.pendingCodeLensWidgets.push({ _codeLensWidget: w }) });
  p.loaded();
  p.w.addCodeLens(run, 1, "", "tb.run");
  p.w.addCodeLens(plain, 1, "", "");
  const r = p.read();
  assert.deepEqual(r.n.slice(2).map((e) => [e[3], e[5]]), [["link", "run Main"], ["label", "no command"], ["link", "one"], ["label", "two"], ["link", "three"]]);
  assert.ok(r.n.slice(2).every((e) => e[1] === r.n[1][0]));
  assert.equal(p.press(two.children[4]), r.n.at(-1)[0]);
  assert.equal(p.press(two.children[1]), r.n[1][0]);
});
