// The page's half of the editor (src/launcher/Sources/Ide/EditorHook.twin), run against a stand-in for the page: the versions of a text
// over edits, undos, a close and an open; when an edit is acknowledged; when an open is over and what it leaves of the cursor; a tab
// closed and its save box. No IDE.
//   node --test experiments/automation/editor-hook.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const source = [...readFileSync(new URL("../../src/launcher/Sources/Ide/EditorHook.twin", import.meta.url), "utf8").matchAll(/^\s*s = s & "(.*)" & vbLf\s*$/gm)].map((m) => m[1].replaceAll('""', '"')).join("\n");
const tick = (ms = 5) => new Promise((ok) => setTimeout(ok, ms));

// a text with Monaco's ids and undo steps: edits that follow each other are one step until a stop is pushed, and a step undone is packed
class Model {
  constructor() {
    Object.assign(this, { text: "", version: 1, alt: 1, past: [], future: [], open: false, heard: [], uri: { toString: () => "inmemory" } });
    this._undoRedoService = { getElements: () => ({ past: this.past, future: this.future }) };
  }
  getValue() { return this.text; }
  setValue(t) { this.text = t; this.alt = ++this.version; this.past = []; this.future = []; this.tell(); }
  getAlternativeVersionId() { return this.alt; }
  getFullModelRange() { return "all"; }
  validateRange(r) { return r; }
  validatePosition(p) { return p; }
  getValueInRange() { return ""; }
  getLineContent(n) { return this.text.split("\n")[n - 1]; }
  getLineCount() { return this.text.split("\n").length; }
  onDidChangeContent(f) { this.heard.push(f); }
  tell() { for (const f of this.heard) f({ versionId: this.version }); }
  pushStackElement() { this.open = false; }
  put(t) {
    const before = this.alt, was = this.text;
    this.text = t;
    this.alt = ++this.version;
    const last = this.past.at(-1);
    if (this.open && last) Object.assign(last._data, { afterVersionId: this.alt }), (last.now = t);
    else this.past.push({ _data: { beforeVersionId: before, afterVersionId: this.alt }, was, now: t });
    this.open = true;
    this.future = [];
    this.tell();
  }
  move(from, to, id, text) {
    const e = this[from].pop();
    if (!e) return;
    if (e._data.beforeVersionId !== undefined) { const d = new DataView(new ArrayBuffer(16)); d.setUint32(0, e._data.beforeVersionId); d.setUint32(4, e._data.afterVersionId); e._data = d.buffer; }
    this[to].push(e);
    this.open = false;
    this.version++;
    this.alt = new DataView(e._data).getUint32(id);
    this.text = e[text];
    this.tell();
  }
  undo() { this.move("past", "future", 0, "was"); }
  redo() { this.move("future", "past", 4, "now"); }
}

const A = "/P/Sources/A.twin";
const B = "/P/Sources/B.twin";

function page(texts = { [A]: "a1\na2", [B]: "b" }) {
  const lines = [];
  const asked = [];
  const w = { location: { pathname: "/main.htm" }, setTimeout, clearTimeout, queueMicrotask, performance, TextDecoder, DataView, addEventListener() {}, MutationObserver: class { observe() {} }, awaitingDocumentDecorations: false, revealedLineTime: -1e9,
    modalDialogs: [], context: { projectLoaded: { value: true } }, lockUICount: 0, g_RecentlyClosedTabs: [], tblaunchElements: { handleOf: (t) => t.handle }, hostAppObject: { AutomationView: (t) => lines.push(JSON.parse(t).editor) }, readOnly: false };
  w.window = w;
  const elements = [];
  const bar = { addEventListener() {} };
  const body = {};
  w.document = { body, activeElement: body, getElementById: () => bar, querySelectorAll: () => elements, addEventListener: (n, f) => { if (n === "DOMContentLoaded") w.loaded = f; } };
  const nodes = Object.fromEntries(Object.keys(texts).map((p) => [p, { getFullPath: () => p, isFolder: false }]));
  w.fs = { tree: { resolvePath: (u) => nodes[u.replace("twinbasic:", "")] ?? null }, readFile: (n, f) => f(0, new TextEncoder().encode(texts[n.getFullPath()])) };
  const born = [];
  const ed = { model: null, at: { lineNumber: 1, column: 1 }, focused: false };
  w.editor = { getModel: () => ed.model, getPosition: () => ed.at, setPosition: (p) => { ed.at = p; }, getSelections: () => [{ startLineNumber: ed.at.lineNumber, startColumn: ed.at.column, endLineNumber: ed.at.lineNumber, endColumn: ed.at.column }],
    getVisibleRanges: () => [{ startLineNumber: 1, endLineNumber: 2 }], getScrollTop: () => 0, hasTextFocus: () => ed.focused, focus: () => { ed.focused = true; }, getOption: () => w.readOnly, revealPositionInCenterIfOutsideViewport() {},
    pushUndoStop: () => ed.model.pushStackElement(), executeEdits: (_, [e]) => { ed.model.put(e.text); return true; }, onDidChangeModel(f) { w.modelChanged = f; },
    onDidChangeCursorSelection() {}, onDidScrollChange() {}, onDidFocusEditorText() {}, onDidBlurEditorText() {}, onDidLayoutChange() {} };
  w.monaco = { Range: class {}, editor: { EditorOption: { readOnly: 1 }, getModels: () => [], onDidCreateModel: (f) => born.push(f) } };
  class Socket { request(c, a, done) { asked.push({ c, a, done }); } }
  w.lspSocket = new Socket();
  w.lspSocket.webSocket = { socket: { readyState: 1 } };
  Socket.prototype.onConnected = () => {};
  Object.assign(w, { CompletionKindFunction: 3, CompletionKindVariable: 6, CompletionKindKeyword: 14 });
  const reveal = (line, column) => { ed.at = { lineNumber: line, column }; w.revealed = [line, column]; w.revealedLineTime = performance.now(); };
  w.parseDocumentDecorations = () => { w.awaitingDocumentDecorations = false; if (performance.now() - w.revealedLineTime < 700) reveal(...w.revealed); };
  class Editors {
    openFile(node, _p, _c, _s, line, column, _v, done) {
      let n = node.openEditorNode;
      if (!n) {
        const m = new Model();
        born.forEach((f) => f(m));
        n = node.openEditorNode = { fileNode: node, type: "CodeEditor", monacoModelInstance: m };
        elements.push({ editorNode: n, handle: elements.length + 1 + (w.shut ?? 0), innerText: node.getFullPath().split("/").pop(), isConnected: true, children: [], classList: { contains: (c) => c === "tabItemSelected" && w.openEditors.selectedEditorNode === n }, getBoundingClientRect: () => ({ x: 0, y: 0, width: 1, height: 1 }) });
        m.setValue(texts[node.getFullPath()]);
        m.ourChangeContentHandler = () => { const text = m.getValue(); setTimeout(() => w.lspSocket.request("textDocument/didChangeV2", { textDocument: { uri: "twinbasic:" + node.getFullPath() }, contentChanges: [{ text }] }, () => {}), 0); };
        m.onDidChangeContent(m.ourChangeContentHandler);
      }
      if (this.selectedEditorNode !== n) { this.changeSelectedEditor(n); }
      if (line) reveal(line, column);
      if (done) done();
    }
    changeSelectedEditor(n) { this.selectedEditorNode = n; ed.model = n.monacoModelInstance; w.awaitingDocumentDecorations = true; w.modelChanged(); }
    isDirtyEditor(n) { return !!n.dirty; }
    closeFile(n) { if (n.dirty) w.modalDialogs.push({}); else this.closeFileNow(n); }
    closeFileNow(n) {
      const i = elements.findIndex((e) => e.editorNode === n);
      elements[i].isConnected = false;
      elements.splice(i, 1);
      w.shut = (w.shut ?? 0) + 1;
      delete n.fileNode.openEditorNode;
      w.g_RecentlyClosedTabs.push(n.fileNode.getFullPath());
      this.selectedEditorNode = elements[0]?.editorNode;
      ed.model = this.selectedEditorNode?.monacoModelInstance ?? null;
    }
  }
  w.openEditors = new Editors();
  vm.createContext(w);
  vm.runInContext(source, w);
  w.loaded();
  let serial = 0;
  const all = (k) => lines.flatMap((l) => l[k] ?? []);
  const p = { w, ed, asked, elements, texts, lines, answers: () => all("a"), events: () => all("e"), state: () => lines.filter((l) => l.s).at(-1).s, tabs: () => lines.filter((l) => l.t).at(-1).t,
    answerTo: (n) => all("a").find((a) => a[0] === n)?.[1],
    ask: (what, a = {}) => { w.tblaunchEditor(++serial, what, a); return serial; },
    get: async (what, a) => { const n = p.ask(what, a); await tick(); return p.answerTo(n); },
    drawn: () => w.parseDocumentDecorations(),
    open: async (path, line, column) => { const n = p.ask("open", { path, line, column }); p.drawn(); await tick(); return p.answerTo(n); },
    // the compiler answers what it was sent, the first first
    compiler: () => { for (const x of asked.splice(0)) x.done({}); } };
  return p;
}

test("an open is over once the page has drawn the decorations, and then the page puts no cursor back", async () => {
  const p = page();
  const n = p.ask("open", { path: A, line: 2, column: 1 });
  await tick();
  assert.equal(p.answerTo(n), undefined);
  p.drawn();
  await tick();
  assert.deepEqual(p.answerTo(n), {});
  assert.deepEqual(p.state(), { f: A, k: "code", l: 2, c: 1, s: [[2, 1, 2, 1]], tx: "", lt: "a2", n: 2, fo: true, top: 0, v: [1, 2] });
  assert.deepEqual(p.events(), [["revealed", A, 2]]);
  await p.get("cursor", { r: [1, 2] });
  p.drawn();
  assert.deepEqual({ ...p.ed.at }, { lineNumber: 1, column: 2 });
  assert.equal((await p.get("open", { path: "/P/No.twin" })).x[0], "none");
});

test("each text has a version of its own, an undo gives the old one back, and an edit is answered when the compiler has it", async () => {
  const p = page();
  await p.open(A);
  assert.deepEqual(await p.get("text", { path: A }), { text: "a1\na2", v: 1 });
  const one = p.ask("set", { text: "one" });
  await tick(20);
  assert.equal(p.answerTo(one), undefined);
  p.compiler();
  await tick();
  assert.deepEqual(p.answerTo(one), { v: 2 });
  assert.deepEqual(p.events(), [["changed", A, 2], ["acked", A, 2]]);
  const back = p.ask("undo", { v: 1 });
  await tick(20);
  p.compiler();
  await tick();
  assert.deepEqual(p.answerTo(back), { v: 1 });
  assert.equal(p.ed.model.text, "a1\na2");
  const again = p.ask("undo", { v: 2 });
  await tick(20);
  p.compiler();
  await tick();
  assert.deepEqual([p.answerTo(again), p.ed.model.text], [{ v: 2 }, "one"]);
  assert.equal((await p.get("undo", { v: 9 })).x[0], "version");
});

test("a version somebody typed past is refused, one a client was given is not, and nor is any way lost by asking", async () => {
  const p = page();
  await p.open(A);
  await p.get("text", { path: A });
  p.ed.model.put("x");
  p.ed.model.put("xy");
  assert.equal((await p.get("text", { path: A })).v, 3);
  p.ed.model.put("xyz");
  const r = await p.get("undo", { v: 2 });
  assert.equal(r.x[0], "refused");
  assert.equal(p.ed.model.text, "xyz");
  p.ask("undo", { v: 3 });
  assert.equal(p.ed.model.text, "xy");
  p.ask("undo", { v: 1 });
  assert.equal(p.ed.model.text, "a1\na2");
  p.ed.model.put("branch");
  assert.equal((await p.get("undo", { v: 3 })).x[0], "refused");
});

test("several edits out: the first answer does not acknowledge the last; one lost to a restart is by the text sent again", async () => {
  const p = page();
  await p.open(A);
  const one = p.ask("set", { text: "one" });
  await tick(20);
  const two = p.ask("set", { text: "two" });
  await tick(20);
  p.asked.shift().done({});
  await tick();
  assert.deepEqual([p.answerTo(one), p.answerTo(two)], [{ v: 2 }, undefined]);
  p.asked.length = 0;
  p.w.lspSocket.request("textDocument/didChangeV2", { textDocument: { uri: "twinbasic:" + A }, contentChanges: [{ text: "two" }] }, () => {});
  p.compiler();
  await tick();
  assert.deepEqual(p.answerTo(two), { v: 3 });
});

test("closed and opened: the same text has the same version, another a new one", async () => {
  const p = page();
  await p.open(A);
  await p.open(B);
  const tab = () => p.elements.find((e) => e.editorNode.fileNode.getFullPath() === A).handle;
  assert.deepEqual(await p.get("close", { h: tab() }), {});
  await tick(130);
  assert.deepEqual(p.lines.filter((l) => l.c).at(-1).c, [A]);
  assert.equal((await p.get("text", { path: A })).v, 1);
  await p.open(A);
  assert.equal((await p.get("text", { path: A })).v, 1);
  p.ed.model.put("dropped");
  await p.get("close", { h: tab() });
  assert.deepEqual(await p.get("text", { path: A }), { text: "a1\na2", v: 3 });
  await p.open(A);
  assert.equal((await p.get("undo", { v: 1 })).x[0], "refused");
});

test("an edited tab closed: over when the box closes it, refused when it is cancelled", async () => {
  const p = page();
  await p.open(A);
  const n = p.ed.model && p.w.openEditors.selectedEditorNode;
  n.dirty = true;
  const h = p.elements[0].handle;
  let c = p.ask("close", { h });
  await tick(120);
  assert.equal(p.answerTo(c), undefined);
  p.w.modalDialogs.pop();
  await tick(120);
  assert.equal(p.answerTo(c).x[0], "refused");
  c = p.ask("close", { h });
  p.w.openEditors.closeFileNow(n);
  p.w.modalDialogs.pop();
  await tick(120);
  assert.deepEqual(p.answerTo(c), {});
  assert.deepEqual([p.state(), p.tabs()], [{ f: null }, []]);
});

test("a file asked for before the page has its tree waits for it; one that is there does not wait for a box", async () => {
  const p = page();
  const resolve = p.w.fs.tree.resolvePath;
  p.w.fs.tree.resolvePath = () => null;
  p.w.context.projectLoaded.value = false;
  p.w.lockUICount = 1;
  const n = p.ask("text", { path: A });
  p.w.context.projectLoaded.value = true;
  await tick(130);
  assert.equal(p.answerTo(n), undefined);
  p.w.fs.tree.resolvePath = resolve;
  await tick(130);
  assert.equal(p.answerTo(n).v, 1);
  assert.equal((await p.get("text", { path: A })).v, 1);
  p.w.lockUICount = 0;
  assert.equal((await p.get("text", { path: "/P/No.twin" })).x[0], "none");
});

test("a read-only file takes no edit, and a range names the active editor's file", async () => {
  const p = page();
  await p.open(A);
  assert.equal((await p.get("replace", { r: [1, 1, 1, 1], path: B, text: "x" })).x[0], "refused");
  p.w.readOnly = true;
  assert.equal((await p.get("set", { text: "x" })).x[0], "refused");
  assert.equal(p.ed.model.text, "a1\na2");
});

// what the page draws: its own list and help, Monaco's hover, decorations and markers
function drawnPage() {
  const p = page({ [A]: "l1\nl2\nl3\nl4\nl5\nl6", [B]: "b" });
  const w = p.w;
  const el = (at, more = {}) => ({ isConnected: true, classList: { contains: () => false }, innerText: "", getBoundingClientRect: () => ({ x: at[0], y: at[1], width: at[2], height: at[3] }), querySelectorAll: () => [], ...more });
  p.hovers = [];
  p.el = el;
  const dom = el([0, 0, 500, 500], { querySelectorAll: () => p.hovers, contains: () => true });
  Object.assign(w.editor, { getDomNode: () => dom, _getViewModel: () => ({ getHiddenAreas: () => p.hidden ?? [] }), getAction: (id) => p.actions?.[id] ?? null, trigger: (_, id, a) => p.ran.push(["trigger", id, a]), _commandService: { executeCommand: async (id, ...a) => { p.ran.push(["execute", id, ...a]); if (id === "bad") throw new Error("no good"); } } });
  p.ran = [];
  w.monaco.editor.getModelMarkers = () => p.markers ?? [];
  w.require = (n) => (/commands$/.test(n) ? { CommandsRegistry: { getCommand: (id) => (["cursorDown", "own", "bad"].includes(id) ? {} : undefined) } } : { EditorExtensionsRegistry: { getEditorCommand: (id) => (id === "cursorDown" ? {} : undefined) } });
  w.context.activeDebugConsoleIntellisense = { value: false };
  w.context.activeSignatureHelp = { value: false };
  Object.assign(w, { debugConsoleIntellisenseRequestId: 0, debugConsoleEntryIntellisenseListItemSelectedIndex: -1, debugConsoleEntryIntellisenseList: { dataNodesDATA: [] }, debugConsoleEntryIntellisenseBox: el([5, 6, 7, 8]), sigHelpIsExpanded: false, CompletionKindVariable: 6, CompletionKindEnumMember: 20, CompletionKindInfo: 28 });
  return p;
}
// the page's two ways to ask, each with its answer given by hand; they are there before the hook wraps them
function asking(p) {
  const out = [];
  const { w } = p;
  // wrapped when the editor is there, which page() has already waited for: so the wrap is run again over these
  w.getLiveDebugIntellisenseMonaco = (_a, _b, _c, done) => out.push(done);
  w.getLiveDebugIntellisense = (_a, done) => out.push(done);
  w.loaded();
  const show = (rows, sigs) => { w.debugConsoleEntryIntellisenseList.dataNodesDATA = rows; w.context.activeDebugConsoleIntellisense.value = rows.length > 0; w.context.activeSignatureHelp.value = sigs.length > 0; };
  const ask = (name) => { const id = ++w.debugConsoleIntellisenseRequestId; const done = (_w, _c, rows, sigs) => { if (id === w.debugConsoleIntellisenseRequestId) show(rows, sigs); }; if (name === "editor") w.getLiveDebugIntellisenseMonaco({}, false, false, done); else w.getLiveDebugIntellisense({}, done); return out.at(-1); };
  return ask;
}
const plain = (v) => JSON.parse(JSON.stringify(v));

test("the completion list and the signature help: the editor's, not the DEBUG CONSOLE's, nor an answer that came too late", async () => {
  const p = drawnPage();
  const ask = asking(p);
  await p.open(A);
  assert.deepEqual(plain(await p.get("widgets")), { w: { a: [] } });
  const sigs = [{ label: "F(a, b)", activeParam: 2, params: [] }];
  ask("editor")("", 1, [{ l: "twice", t: 6, gotData: true, type: "Long" }, { l: "vbYes", t: 20 }, { l: "[datatype: Long]", t: 28 }], sigs);
  assert.deepEqual(plain(await p.get("widgets")).w, { c: { r: [["twice", "variable", "Long"], ["vbYes", "enumMember", ""], ["[datatype: Long]", "info", ""]], s: -1, b: [5, 6, 7, 8] }, s: { l: ["F(a, b)"], a: 0, p: 1, x: false }, a: [] });
  ask("console")("", 1, [{ l: "x", t: 6 }], sigs);
  assert.deepEqual(plain(await p.get("widgets")).w, { a: [] });
  const late = ask("console");
  ask("editor")("", 1, [{ l: "y", t: 6 }], []);
  late("", 1, [{ l: "z", t: 6 }], sigs);
  assert.deepEqual(plain(await p.get("widgets")).w.c.r, [["y", "variable", ""]]);
});

test("a row's type that is on its way is waited for, for a second at most", async () => {
  const p = drawnPage();
  const ask = asking(p);
  await p.open(A);
  const row = { l: "twice", t: 6, i: 1, requestedData: true };
  ask("editor")("", 1, [row], []);
  const n = p.ask("widgets");
  await tick(50);
  assert.equal(p.answerTo(n), undefined);
  Object.assign(row, { gotData: true, type: "Long" });
  await tick(120);
  assert.deepEqual(plain(p.answerTo(n)).w.c.r, [["twice", "variable", "Long"]]);
  row.gotData = false;
  const never = p.ask("widgets");
  await tick(1300);
  assert.deepEqual(plain(p.answerTo(never)).w.c.r, [["twice", "variable", ""]]);
});

test("the hover that is shown, with its links; and an add-in's widget", async () => {
  const p = drawnPage();
  await p.open(A);
  p.hovers = [p.el([1, 1, 9, 9], { innerText: "old", classList: { contains: (c) => c === "hidden" } }), p.el([1, 2, 3, 4], { innerText: "Dim n As  Long", querySelectorAll: () => [{ dataset: { href: "command:x" } }] })];
  p.w.activeAddinWidgets = { 900: p.el([10, 20, 30, 40], { id: "addinWidgetId900", handle: 77 }), 901: p.el([0, 0, 0, 0], { id: "addinWidgetId901", handle: 78 }) };
  assert.deepEqual(plain(await p.get("widgets")).w, { h: { t: "Dim n As  Long", l: ["command:x"], b: [1, 2, 3, 4] }, a: [["addinWidgetId900", [10, 20, 30, 40], 77]] });
});

test("the lines' marks: classes without the words' colours, code left out, a fold, and the worst marker of a line", async () => {
  const p = drawnPage();
  await p.open(A);
  const d = (a, b, c, e, options) => ({ range: { startLineNumber: a, startColumn: b, endLineNumber: c, endColumn: e }, options });
  p.ed.model.getAllDecorations = () => [d(1, 1, 1, 3, { inlineClassName: "basicKeyword" }), d(1, 3, 1, 3, { inlineClassName: "basicConditionalCompilationExcludedCode" }), d(2, 1, 2, 3, { inlineClassName: "basicConditionalCompilationExcludedCode" }),
    d(3, 1, 3, 1, { glyphMarginClassName: "marginGlyph breakpointActiveGlyph" }), d(4, 1, 6, 1, { className: "folded-background" }), d(3, 1, 3, 1, { glyphMarginClassName: "marginGlyph bookmarkActiveGlyph" })];
  p.hidden = [{ startLineNumber: 5, endLineNumber: 6 }];
  p.markers = [{ startLineNumber: 2, severity: 4, message: "warn" }, { startLineNumber: 2, severity: 8, message: "bad" }, { startLineNumber: 2, severity: 1, message: "hint" }];
  assert.deepEqual(plain(await p.get("decorations", { a: 1, z: 99 })).d, [[1, 0, [], 0, ""], [2, 2, [], 1, "bad"], [3, 9, ["marginGlyph", "breakpointActiveGlyph", "bookmarkActiveGlyph"], 0, ""], [4, 0, ["folded-background"], 0, ""], [5, 4, ["folded-background"], 0, ""], [6, 4, [], 0, ""]]);
  assert.deepEqual(plain(await p.get("decorations", { a: 3, z: 3 })).d.map((l) => l[0]), [3]);
  assert.deepEqual(plain(await p.get("decorations", { a: 50, z: 60 })).d, []);
});

test("a command: the editor's by its trigger, another with its arguments one by one, one that fails, and none of that id", async () => {
  const p = drawnPage();
  await p.open(A);
  p.actions = { fold: { run: async (a) => { p.ran.push(["action", a]); } } };
  for (const [id, args] of [["cursorDown", [{ n: 1 }]], ["own", ["again", 2]], ["own", undefined], ["fold", undefined]]) assert.deepEqual(plain(await p.get("command", { id, args })), {});
  assert.deepEqual(plain(p.ran), [["trigger", "cursorDown", { n: 1 }], ["execute", "own", "again", 2], ["execute", "own"], ["action", null]]);
  assert.match((await p.get("command", { id: "bad" })).x[1], /no good/);
  assert.equal((await p.get("command", { id: "nope" })).x[0], "none");
});

// ---- the language requests (contract 87)
const L = { [A]: "Sub Main()\n    thing.Ad\nEnd Sub", [B]: "b", "/P/words.txt": "w" };
const pending = (p) => p.lines.filter((l) => l.p !== undefined).at(-1)?.p ?? 0;

test("a completion is sent with the version, the word's start and the caret's own place, for a file that is not open too", async () => {
  for (const opened of [false, true]) {
    const p = page(L);
    if (opened) { await p.open(A); p.w.openEditors.selectedEditorNode.fileNode.ideVersionId = 7; }
    const n = p.ask("completion", { path: A, r: [2, 13] });
    await tick();
    const { c, a, done } = p.asked.at(-1);
    await tick(40);
    assert.equal(c, "textDocument/completion");
    assert.deepEqual(plain(a), { textDocument: { uri: A, version: opened ? 7 : 0 }, position: { line: 1, character: 10 }, context: {}, origCaretLine: 2, origCaretColumn: 13 });
    assert.equal(pending(p), 1);
    done({ result: { items: [{ i: 0, l: "Add", t: 3 }, { l: "End", t: 14, p: -1 }], lazyRequestId: 1 } });
    await tick();
    assert.deepEqual(plain(p.answerTo(n)), { rows: [["Add", "function", "", -1, 0], ["End", "keyword", "", -1, 0]], files: [] });
    await tick(40);
    assert.equal(pending(p), 0);
  }
});

test("the details: a row without a number is never asked about, and a list that was ended is asked for again, three times at the most", async () => {
  const p = page(L);
  const items = [{ l: "End", t: 14 }, { i: 0, l: "Add", t: 3 }, { i: 5, l: "n", t: 6 }];
  const list = async (id) => { const x = p.asked.pop(); assert.equal(x.c, "textDocument/completion"); x.done({ result: { items, lazyRequestId: id } }); await tick(); return p.asked.pop(); };
  let n = p.ask("completion", { path: A, r: [2, 13], lazy: true });
  await tick();
  let lazy = await list(1);
  assert.deepEqual(plain(lazy.a), { lazyRequestId: 1, requests: [{ x: 1, i: 0 }, { x: 2, i: 5 }] });
  lazy.done({ error: { message: "bad result" } });
  await tick();
  lazy = await list(2);
  assert.equal(lazy.a.lazyRequestId, 2);
  lazy.done({ results: [{ x: 1, type: "Long", uri: "/P/Sources/B.twin", line: 0 }, { x: 2 }] });
  await tick();
  assert.deepEqual(plain(p.answerTo(n)), { rows: [["End", "keyword", "", -1, 0], ["Add", "function", "Long", 0, 1], ["n", "variable", "", -1, 0]], files: [B] });
  n = p.ask("completion", { path: A, r: [2, 13], lazy: true });
  await tick();
  for (let k = 1; k <= 3; k++) { (await list(k)).done({ error: { message: "bad result" } }); await tick(); }
  assert.match(p.answerTo(n).x[1], /another list each time.*bad result/);
  assert.equal(p.asked.length, 0);
});

test("lists are asked for one after another, and a new connection begins with the next", async () => {
  const p = page(L);
  const ns = [p.ask("completion", { path: A, r: [2, 13] }), p.ask("signatures", { path: A, r: [2, 13] }), p.ask("completion", { path: A, r: [2, 13] })];
  await tick();
  assert.equal(p.asked.length, 1);
  p.asked.pop().done({ result: { items: [] } });
  await tick();
  assert.deepEqual([p.asked.length, p.answerTo(ns[0]) !== undefined, p.answerTo(ns[1])], [1, true, undefined]);
  assert.deepEqual(plain(p.asked.pop().a.context), { triggerCharacter: "d" });
  p.w.lspSocket.onConnected();
  await tick();
  assert.equal(p.asked.length, 1);
  p.asked.pop().done({ result: { items: [] } });
  await tick();
  assert.deepEqual([p.answerTo(ns[1]), plain(p.answerTo(ns[2]))], [undefined, { rows: [], files: [] }]);
});

test("a request waits for the file's edit, and for the connection", async () => {
  const p = page(L);
  await p.open(A);
  p.asked.length = 0;
  p.ask("set", { text: "x" });
  const n = p.ask("hover", { path: A, r: [1, 1] });
  await tick();
  assert.deepEqual(p.asked.map((x) => x.c), ["textDocument/didChangeV2"]);
  p.w.lspSocket.webSocket.socket.readyState = 3;
  p.compiler();
  await tick(20);
  assert.equal(p.asked.length, 0);
  p.w.lspSocket.webSocket.socket.readyState = 1;
  await tick(120);
  assert.equal(p.asked[0].c, "textDocument/hover");
  p.asked.pop().done({ result: { contents: { value: "" } } });
  await tick();
  assert.deepEqual(plain(p.answerTo(n)), { md: null });
});

test("a file that is not there, and one that is no code, are answered with nothing sent", async () => {
  const p = page(L);
  assert.deepEqual(plain((await p.get("hover", { path: "/P/No.twin", r: [1, 1] })).x), ["none", "the project has no file /P/No.twin", "/P/No.twin"]);
  assert.match((await p.get("definition", { path: "/P/words.txt", r: [1, 1] })).x[1], /no code/);
  assert.equal(p.asked.length, 0);
});

test("a definition by its first character, and signatures alone where the place is among the arguments", async () => {
  const p = page(L);
  const reply = async (what, result) => { const n = p.ask(what, { path: A, r: [2, 13] }); await tick(); p.asked.pop().done({ result }); await tick(); return plain(p.answerTo(n)); };
  assert.deepEqual(await reply("definition", { uri: "twinbasic:/P/Sources/B.twin", range: { start: { line: 2, character: 4 }, end: { line: 6, character: 9 } } }), { f: B, p: [[3, 5]] });
  assert.deepEqual(await reply("definition", null), { p: [] });
  const s = [{ label: "Sub A(x)", doc: "d", activeParam: 0 }, { label: "Sub A(x, y)", activeParam: 2 }];
  assert.deepEqual(await reply("signatures", { signatures: s }), { g: { l: ["Sub A(x)", "Sub A(x, y)"], d: ["d", ""], a: 1, p: 1 } });
  assert.deepEqual(await reply("signatures", { signatures: s.slice(0, 1) }), { g: { l: [], d: [], a: 0, p: 0 } });
});

test("what is counted: an edit that a later one overtakes is not waited for, and a new connection has lost those before it", async () => {
  const p = page(L);
  const edit = { textDocument: { uri: "twinbasic:" + A }, contentChanges: [{ text: "x" }] };
  for (const a of [edit, edit, { ...edit, contentChanges: null }]) p.w.lspSocket.request("textDocument/didChangeV2", a, () => {});
  await tick(40);
  assert.equal(pending(p), 3);
  p.asked[1].done({});
  await tick(40);
  assert.equal(pending(p), 1);
  p.w.lspSocket.onConnected();
  await tick(40);
  assert.equal(pending(p), 0);
  p.asked[2].done({});
  await tick(40);
  assert.equal(pending(p), 0);
});

test("a request answered at once makes no line, and does not read the editor", async () => {
  const p = page(L);
  await tick(150);
  const n = p.lines.length;
  p.w.lspSocket.request("textDocument/hover", {}, () => {});
  p.asked.pop().done({});
  await tick(60);
  assert.equal(p.lines.length, n);
});
