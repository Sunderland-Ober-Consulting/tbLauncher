// The page's half of the menus (src/launcher/Sources/Ide/MenuHook.twin) and the commands' names (CommandHook.twin), run against a
// stand-in for the page: what is told of the bar and of an open menu, what is left out, the ticks, and when a line is sent. No IDE.
//   node --test experiments/automation/menu-hook.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const sourceOf = (name) => [...readFileSync(new URL(`../../src/launcher/Sources/Ide/${name}.twin`, import.meta.url), "utf8").matchAll(/^\s*s = s & "(.*)" & vbLf\s*$/gm)].map((m) => m[1].replaceAll('""', '"')).join("\n");
const tick = (ms = 5) => new Promise((ok) => setTimeout(ok, ms));

class El {
  constructor(tag, { id = "", cls = "", text = "", at = [0, 0, 100, 20] } = {}, ...children) {
    Object.assign(this, { nodeType: 1, tagName: tag.toUpperCase(), id, className: cls, at, childNodes: [] });
    if (text) this.childNodes.push({ nodeType: 3, data: text });
    this.childNodes.push(...children);
    this.classList = { contains: (c) => this.className.split(" ").includes(c) };
  }
  get children() { return this.childNodes.filter((c) => c instanceof El); }
  get innerText() { return this.childNodes.map((c) => (c instanceof El ? c.innerText : c.data)).join(""); }
  getBoundingClientRect() { const [x, y, width, height] = this.at; return { x, y, width, height }; }
}

// with `builds` the page has an add-in's menu builder too, as main.js has it: an item for each entry, the tick only a picture
function page(builds) {
  const told = [];
  const bar = new El("div", {}, new El("div", { id: "rootMenuFile", cls: "menuItem", text: "File", at: [0, 0, 33, 25] }), new El("div", { cls: "menuItem", text: "My Add-in", at: [33, 0, 60, 25] }),
    new El("div", { id: "rootMenuTextOuter", text: "a title" }), new El("div", { id: "rootMenuDevTools", cls: "menuItem hide", text: "DEVTOOLS", at: [0, 0, 0, 0] }), new El("div", { id: "rootMenuAdmin", cls: "menuItem" }));
  const w = { location: { pathname: "/main.htm" }, setTimeout, queueMicrotask, innerWidth: 800, innerHeight: 600, addEventListener() {}, MutationObserver: class { constructor(f) { w.barChanged = f; } observe() {} },
    context: { activeMenu: { value: false } }, contextMenu: new El("div", { at: [0, 25, 200, 300] }), currentMenuDescriptor: undefined, subMenuStack: [], hostAppObject: { AutomationView: (t) => told.push(JSON.parse(t).menus) } };
  let loaded;
  w.document = { getElementById: () => bar, addEventListener: (_, f) => { loaded = f; } };
  w.window = w;
  // as the page's: an element made for each item, noted on the item
  const draw = (el, items) => { el.childNodes = items.flat().filter(Boolean).map((t, i) => (t.domObject = t.name === undefined ? new El("hr", { cls: t.hidden ? "contextMenuItemSuperHidden" : "" }) : new El("div", { cls: "contextMenuItem" + (t.off ? " contextMenuItemDisabled" : "") + (t.hidden ? " contextMenuItemSuperHidden" : ""), text: t.name, at: t.at ?? [0, 30 + 20 * i, 200, 20] }, ...(t.keys || t.detail ? [new El("div", { cls: "contextMenuItemDetail", text: t.keys || t.detail })] : []), ...(t.pic ? [new El("div", { cls: "codicon", text: "x" })] : [])))); };
  w.showContextMenu = (items) => { draw(w.contextMenu, items); w.currentMenuDescriptor = items; w.context.activeMenu.value = true; };
  w.showContextSubMenu = (items) => { const element = new El("div", { at: [200, 25, 200, 300] }); draw(element, items); w.subMenuStack.push({ element, descriptor: items }); };
  w.closeSubMenusFrom = () => { w.subMenuStack.length = 0; };
  w.hideContextMenu = () => { w.context.activeMenu.value = false; w.closeSubMenusFrom(1); };
  if (builds) w.buildExtensibilityMenu = builds;
  vm.createContext(w);
  vm.runInContext(sourceOf("MenuHook"), w);
  loaded();
  return { w, told, bar, now: () => told.at(-1) };
}

test("the bar: what is shown and has a name, an add-in's after the page's own; and one line only when it changes", async () => {
  const p = page();
  await tick(130);
  assert.deepEqual(p.told, [{ bar: [{ t: "File", on: true, line: false, sub: true, b: [0, 0, 33, 25], id: "rootMenuFile" }, { t: "My Add-in", on: true, line: false, sub: true, b: [33, 0, 60, 25] }], open: [] }]);
  p.w.barChanged();
  await tick(130);
  assert.equal(p.told.length, 1);
});

test("an open menu: names without keys or pictures, the hidden left out, commands, keys, lines and submenus", async () => {
  const p = page();
  p.w.showContextMenu([{ name: "Undo", action: "tbEditor_Undo", hidden: true, off: true }, [{ name: "Undo", action: "tbFormDesigner_Undo", off: true, keys: "CTRL+Z", pic: true }], {}, undefined, { hidden: true }, { name: "Add", hoverAction() {}, detail: ">" }, { name: "Mine", action() {} }]);
  await tick();
  assert.deepEqual(p.now().open, [[{ t: "Undo", on: false, line: false, sub: false, b: [0, 50, 200, 20], c: "tbFormDesigner_Undo", k: "CTRL+Z" }, { t: "", on: false, line: true, sub: false, b: null },
    { t: "Add", on: true, line: false, sub: true, b: [0, 110, 200, 20] }, { t: "Mine", on: true, line: false, sub: false, b: [0, 130, 200, 20] }]]);
  assert.equal(p.w.tblaunchMenus.commandOf(p.w.contextMenu.children[1]), "tbFormDesigner_Undo");
  assert.equal(p.w.tblaunchMenus.commandOf(p.bar), "");
});

test("a tick: told, told as off where the menu has ticks or the command is a toggle, and else not at all", async () => {
  const p = page();
  const ticks = (items) => { p.w.showContextMenu(items); };
  const got = async (items) => { ticks(items); await tick(); return p.now().open[0].map((i) => i.ck); };
  assert.deepEqual(await got([{ name: "Dark", codicon: "check", action: "a" }, { name: "Light", codicon: undefined, action: "b" }, { name: "More", action: "c" }]), [true, false, undefined]);
  assert.deepEqual(await got([{ name: "One", iconClass: "tickIcon" }, { name: "Two", iconClass: "noTickIcon" }]), [true, false]);
  assert.deepEqual(await got([{ name: "Quick Find...", codicon: "", action: "tbFindWidget_ShowFind" }, { name: "Resize", codicon: "", action: "tbPanels_TogglePreventDockedResize" }, { name: "Save", codicon: "save" }]), [undefined, false, undefined]);
});

test("an add-in's entries: ticked or not, each by what the add-in has; none for one with a submenu, nor when the builder gives another number", async () => {
  const items = (menu) => Object.values(menu.children).map((c) => (c.children ? { name: c.caption, hoverAction() {} } : { name: c.caption, action() {}, iconData64: c.checked ? "a tick" : c.iconData64 }));
  const menu = { children: { a: { caption: "Ticked", checked: true }, b: { caption: "Plain", checked: false }, c: { caption: "Pictured", iconData64: "a tick" }, d: { caption: "More", children: {} } } };
  for (const [builds, want] of [[(x, m, then) => then(items(m)), [true, false, false, undefined]], [(x, m, then) => then(items(m).slice(1)), [undefined, undefined, undefined]]]) {
    const p = page(builds);
    p.w.buildExtensibilityMenu("an add-in", menu, (list) => p.w.showContextMenu([...list]));
    await tick();
    assert.deepEqual(p.now().open[0].map((i) => i.ck), want);
  }
});

test("a submenu, its going, and the end; an item out of the window has no place", async () => {
  const p = page();
  p.w.showContextMenu([{ name: "Add", hoverAction() {} }, { name: "Low", at: [0, 590, 200, 30] }]);
  p.w.showContextSubMenu([{ name: "Class", action: "x" }]);
  await tick();
  assert.deepEqual(p.now().open.map((m) => m.map((i) => i.t)), [["Add", "Low"], ["Class"]]);
  assert.equal(p.now().open[0][1].b, null);
  p.w.closeSubMenusFrom(1);
  await tick();
  assert.equal(p.now().open.length, 1);
  p.w.hideContextMenu();
  await tick();
  assert.deepEqual(p.now().open, []);
});

test("a command's caption is its name in the menus, the bar's before another; without the text it has none", async () => {
  const run = async (text) => {
    const told = [];
    const w = { location: { pathname: "/main.htm" }, document: { scripts: [{ src: "http://x/lib.js" }, { src: "http://x/k/main.js" }] }, fetch: async (u) => { if (!text) throw new Error("no"); assert.match(u, /main\.js$/); return { text: async () => text }; },
      ideCommands: { tbA_Open: { internalAction() {} }, tbB_Go: { internalAction() {} }, tbC_None: { internalAction() {} } }, activeKeyBindings: {}, evaluateLocalizedString: (n) => n.replace("{%MenuCaptionViewDefinition}", "Definition"), hostAppObject: { AutomationView: (t) => told.push(JSON.parse(t).command) } };
    w.window = w;
    vm.runInNewContext(sourceOf("CommandHook"), w);
    w.tblaunchCommand(1, "list");
    w.tblaunchCommand(2, "get", "tbB_Go");
    await tick(20);
    return told;
  };
  const text = 'x([{name:"Open \\"it\\"...",codicon:"a",action:"tbA_Open"},{name:"Go To",action:"tbB_Go"},{name:"{%MenuCaptionViewDefinition}",action:"tbB_Go"},{name:"Sub",hoverAction:()=>{f({name:"z"})},action:"tbC_None"}])';
  const [list, one] = await run(text);
  assert.deepEqual(list.list.map((c) => c.cap), ['Open "it"...', "Definition", undefined]);
  assert.equal(one.one.cap, "Definition");
  assert.deepEqual((await run(""))[0].list.map((c) => c.cap), [undefined, undefined, undefined]);
});
