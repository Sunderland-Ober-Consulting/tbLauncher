// The page's half of the private clipboard (src/launcher/Sources/Ide/OutsideHook.twin), run against a stand-in for the page: that each way of
// copying and pasting uses the host's store under "private" and is let through under "system", what is kept beside the store, and that a
// frame and the web panel can do neither under "private". No IDE.
//   node --test experiments/automation/outside-hook.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const source = (panel) => [...readFileSync(new URL("../../src/launcher/Sources/Ide/OutsideHook.twin", import.meta.url), "utf8").matchAll(/^\s*s = s & "(.*)" & vbLf\s*$/gm)].map((m) => m[1]).join("\n")
  .replace('" & IIf(InPanel, "true", "false") & "', String(panel)).replaceAll('""', '"');
const tick = (ms = 5) => new Promise((ok) => setTimeout(ok, ms));

class Data {
  #d = {};
  setData(t, v) { this.#d[t] = v; }
  getData(t) { return this.#d[t] ?? ""; }
}
class Ev { constructor(type, init = {}) { Object.assign(this, { type, isTrusted: false, defaultPrevented: false, stopped: false }, init); } preventDefault() { this.defaultPrevented = true; } stopImmediatePropagation() { this.stopped = true; } composedPath() { return [this.target]; } }

function page({ panel = false, frame = false } = {}) {
  const store = { p: true, t: null }, system = [], asked = [], commands = [], sent = [], on = {};
  const w = { setTimeout, Blob, DataTransfer: Data, ClipboardEvent: Ev, DOMException, getSelection: () => "chosen words", frames: [{ postMessage: (m) => sent.push(m) }] };
  w.ClipboardItem = class { constructor(o) { this.o = o; this.types = Object.keys(o); } async getType(t) { return this.o[t]; } };
  w.navigator = { clipboard: { readText: async () => "SYSTEM", writeText: async (t) => { system.push(t); }, read: async () => ["SYSTEM"], write: async (l) => { system.push(l); } } };
  w.addEventListener = (t, f) => (on[t] ??= []).push(f);
  let loaded;
  w.document = { addEventListener: (t, f) => { if (t === "DOMContentLoaded") loaded = f; }, execCommand: (...a) => commands.push(a) };
  w.DAPSocket = class { request(m, a, done) { asked.push(m); done?.({ success: true, body: { text: "SYSTEM" } }); } };
  w.chrome = { webview: { hostObjects: { sync: { hostAppObject: { AutomationClipboard(...a) { if (!a.length) return JSON.stringify(store); store.t = a[0] ? a[1] : null; return null; } } } } } };
  w.window = w;
  w.top = frame ? {} : w;
  w.parent = frame ? { parent: true } : w;
  vm.createContext(w);
  vm.runInContext(source(panel), w);
  loaded?.();
  const fire = (type, target, init = {}) => { const e = new Ev(type, { isTrusted: true, target, ...init }); for (const f of on[type] ?? []) f(e); return e; };
  const ask = (m, a) => new Promise((ok) => new w.DAPSocket().request(m, a, ok));
  return { w, store, system, asked, commands, sent, fire, ask };
}
const box = (value, from, to, onEvent = () => false) => ({ value, selectionStart: from, selectionEnd: to, type: "text", dispatchEvent(e) { onEvent(e); return !e.defaultPrevented; } });

test("the web's clipboard API: the store under private, the system's under system", async () => {
  const p = page();
  assert.equal(await p.w.navigator.clipboard.readText(), "");
  await p.w.navigator.clipboard.writeText("one");
  assert.equal(p.store.t, "one");
  assert.equal(await p.w.navigator.clipboard.readText(), "one");
  p.store.p = false;
  assert.equal(await p.w.navigator.clipboard.readText(), "SYSTEM");
  await p.w.navigator.clipboard.writeText("two");
  assert.deepEqual([p.store.t, p.system], ["one", ["two"]]);
});

test("files copied in the Project Explorer: no text in the store, pasted from the page, and gone with the next text", async () => {
  const p = page(), c = p.w.navigator.clipboard;
  p.store.t = "before";
  await c.write([new p.w.ClipboardItem({ "text/html": new Blob(["twinbasic/uris;/a"]) })]);
  assert.equal(p.store.t, null);
  const [item] = await c.read();
  assert.deepEqual(item.types, ["text/html"]);
  assert.equal(await (await item.getType("text/html")).text(), "twinbasic/uris;/a");
  p.store.t = "the client's";
  assert.deepEqual((await c.read())[0].types, ["text/plain"]);
  p.store.t = "";
  assert.deepEqual((await c.read())[0].types, ["text/plain"]);
});

test("nothing copied: read gives no item", async () => assert.equal((await page().w.navigator.clipboard.read()).length, 0));

test("the code editor's copy and paste by the compiler, with its extraData while the text is the same", async () => {
  const p = page();
  assert.equal((await p.ask("copyClipboardIDE", { text: "Dim x", extraData: 3 })).success, true);
  assert.equal(p.store.t, "Dim x");
  const same = (await p.ask("readClipboardIDE")).body;
  assert.deepEqual([same.text, same.extraData], ["Dim x", 3]);
  p.store.t = "other";
  const other = (await p.ask("readClipboardIDE")).body;
  assert.deepEqual([other.text, other.extraData], ["other", 0]);
  assert.deepEqual(p.asked, []);
  await p.ask("threads");
  p.store.p = false;
  assert.equal((await p.ask("readClipboardIDE")).body.text, "SYSTEM");
  assert.deepEqual(p.asked, ["threads", "readClipboardIDE"]);
});

test("a text box: copy, cut and paste, a password not copied, and nothing done without a selection", () => {
  const p = page();
  const e = p.fire("copy", box("some words", 0, 4));
  assert.deepEqual([p.store.t, e.defaultPrevented, e.stopped], ["some", true, true]);
  p.fire("cut", box("some words", 5, 10));
  assert.deepEqual([p.store.t, p.commands], ["words", [["delete"]]]);
  p.fire("paste", box("", 0, 0));
  assert.deepEqual(p.commands.at(-1), ["insertText", false, "words"]);
  p.fire("copy", { ...box("secret", 0, 6), type: "password" });
  p.fire("cut", box("none", 2, 2));
  assert.deepEqual([p.store.t, p.commands.length], ["words", 2]);
  p.fire("copy", { dispatchEvent: () => true });
  assert.equal(p.store.t, "chosen words");
  p.store.p = false;
  const through = p.fire("copy", box("some words", 0, 4));
  assert.deepEqual([through.defaultPrevented, through.stopped, p.store.t], [false, false, "chosen words"]);
});

test("a handler of the page's that takes the event gives and gets the data", () => {
  const p = page();
  p.fire("copy", box("x", 0, 1, (e) => { e.clipboardData.setData("text/plain", "its own"); e.preventDefault(); }));
  assert.equal(p.store.t, "its own");
  let got;
  p.fire("paste", box("", 0, 0, (e) => { got = e.clipboardData.getData("text/plain"); e.preventDefault(); }));
  assert.deepEqual([got, p.commands], ["its own", []]);
});

for (const where of [{ frame: true }, { panel: true }]) test(`${Object.keys(where)[0]}: neither copy nor paste under private, both under system`, async () => {
  const p = page(where), c = p.w.navigator.clipboard;
  assert.equal(p.fire("copy", box("x", 0, 1)).defaultPrevented, true);
  await assert.rejects(c.readText(), { name: "NotAllowedError" });
  await assert.rejects(c.writeText("x"), { name: "NotAllowedError" });
  if (where.frame) {
    const say = (source) => p.fire("message", null, { data: { tblaunchClipboard: "system" }, source });
    say({});
    await assert.rejects(c.readText());
    assert.equal(say(p.w.parent).stopped, true);
  } else p.w.tblaunchClipboard("system");
  assert.equal(p.sent.at(-1).tblaunchClipboard, "system");
  assert.equal(await c.readText(), "SYSTEM");
  assert.equal(p.fire("copy", box("x", 0, 1)).defaultPrevented, false);
  assert.deepEqual([p.store.t, p.system], [null, []]);
});

test("the page tells its frames the mode", async () => {
  const p = page();
  p.w.tblaunchClipboard("system");
  await tick();
  assert.equal(p.sent[0].tblaunchClipboard, "system");
});
