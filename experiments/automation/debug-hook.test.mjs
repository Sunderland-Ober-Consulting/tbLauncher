// The page's half of the debugger model (src/launcher/Sources/Ide/DebugHook.twin), run against a stand-in for the page's sockets: the
// state it tells for each kind of pause, the console line entered while paused, and a compiler that goes. No IDE.
//   node --test experiments/automation/debug-hook.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const source = [...readFileSync(new URL("../../src/launcher/Sources/Ide/DebugHook.twin", import.meta.url), "utf8").matchAll(/^\s*s = s & "(.*)" & vbLf\s*$/gm)].map((m) => m[1].replaceAll('""', '"')).join("\n");
const tick = (ms = 5) => new Promise((ok) => setTimeout(ok, ms));
const MAIN = "/P/Sources/Main.twin";

function page(text = {}) {
  const told = [];
  class Dap {
    constructor() { this.webSocket = {}; this.sent = []; }
    request(c, a, done) { this.sent.push({ c, a, done }); }
    continue() { setTimeout(() => this.request("continue", {}, () => {}), 1); }
    ignoreAndResumeNext() { this.request("ignoreAndResumeNext", {}, () => {}); }
    event_started_execution() {}
    event_stopped_execution() {}
    event_stopped_at_breakpoint(e) { this.event_stopped(e); }
    event_stopped_at_error(e) { this.event_stopped(e); }
    event_stopped() { this.request("stackTrace", {}, () => this.request("scopes", {}, () => this.request("variables", {}, () => {}))); }
    answer(c, r = { success: true }) { const i = this.sent.findIndex((x) => x.c === c); assert.ok(i >= 0, "no " + c + " was sent"); this.sent.splice(i, 1)[0].done(r); }
  }
  class Lsp { constructor() { this.points = {}; this.asked = 0; } request(c, a, done) { this.asked++; const u = a.textDocument.uri; if (a.simpleBreakpoints) this.points[u] = a.simpleBreakpoints; if (!a.dropped) setTimeout(() => done({ result: c.endsWith("getDecorations") ? { breakpoints: (this.points[u] ?? []).map((line) => ({ line })) } : {} }), a.contentChanges ? 30 : 0); } }
  const log = [];
  const w = { location: { pathname: "/main.htm" }, document: { querySelector: () => null, querySelectorAll: () => [] }, setTimeout, clearTimeout, queueMicrotask, TextDecoder, Uint8Array, told, ops: log, performance, revealedLineTime: 0, awaitingDocumentDecorations: false, tblaunchOp: (o) => { const v = JSON.parse(JSON.stringify(o)); if (v.d) told.push(v.d); else log.push(v); },
    openEditors: { selectedEditorNode: null }, projectIsDirty: false, syncTitleBar() {}, g_SessionFilesystemTransactions: [], TransactionChangedBreakpoints: 200,
    fs: { tree: { resolvePath: (p) => (text[p.slice(10)] ? { path: p.slice(10) } : null) }, readFile: (n, done) => done(0, new TextEncoder().encode(text[n.path].join("\r\n"))) } };
  w.window = w;
  vm.createContext(w);
  vm.runInContext(source, w);
  const dap = new Dap(), lsp = new Lsp();
  w.lspSocket = lsp;
  w.tblaunchDebugger.wrap(dap);
  const stack = (line) => ({ success: true, body: { stackFrames: [{ id: 1, name: "Main", source: { path: "twinbasic:" + MAIN }, line, column: 1 }] } });
  const values = async () => { dap.answer("scopes"); await tick(); dap.answer("variables"); await tick(); };
  return { w, dap, lsp, told, last: () => told.at(-1), values,
    start: async () => { dap.continue(); await tick(); dap.event_started_execution({ body: { threadId: 1 } }); dap.event_started_execution({}); dap.event_stopped_execution({}); },
    stop: async (line, name = "event_stopped_at_breakpoint", said = "") => { dap[name]({ body: { text: said } }); dap.answer("stackTrace", stack(line)); await tick(); } };
}
const brief = (s) => (s.paused ? `paused ${s.reason} ${s.stack[0]?.line}${s.ready ? "" : " unready"}` : s.running ? "running" : "rest") + (s.busy ? " busy" : "");

test("the hook's source was found, and does nothing on another page", () => {
  assert.ok(source.length > 5000);
  const w = { location: { pathname: "/toolWindow.htm" } };
  w.window = w;
  vm.runInNewContext(source, w);
  assert.equal(w.tblaunchDebugger, undefined);
});

test("F5 to a breakpoint, ready once the variables are answered, stepped, continued to the end", async () => {
  const p = page();
  p.lsp.points["twinbasic:" + MAIN] = [4];
  await p.start();
  await p.stop(4);
  await p.values();
  assert.deepEqual(p.told.map(brief), ["rest busy", "running", "paused breakpoint 4 unready", "paused breakpoint 4"]);
  p.told.length = 0;
  p.dap.request("next", {}, () => {});
  p.dap.answer("next");
  await p.stop(5);
  await p.values();
  assert.deepEqual(p.told.map(brief), ["running busy", "paused step 5 unready", "paused step 5"]);
  p.told.length = 0;
  p.dap.continue();
  assert.deepEqual(p.told.map(brief), ["running busy"], "the pause ends at the command, before the request goes");
  await tick();
  p.dap.answer("continue", { success: false });
  p.dap.event_stopped_execution({ body: {} });
  assert.equal(brief(p.last()), "rest");
});

test("the reason of a pause with no breakpoint: Stop, or a break that took effect late", async () => {
  for (const [line, reason] of [["  Stop", "stop"], ["If x Then Stop", "stop"], ["Again: Stop ' here", "stop"], ['Debug.Print "Stop"', "break"], ["n = 1 ' Stop", "break"], ["Me.Stop", "break"], ["StopIt", "break"], ["Loop", "break"]]) {
    const p = page({ [MAIN]: ["", "", line] });
    await p.start();
    await p.stop(3);
    assert.equal(p.last().reason, reason, line);
  }
});

test("Break Into is break, an error is error", async () => {
  const p = page();
  await p.start();
  p.dap.request("pause", {}, () => {});
  await p.stop(7);
  assert.equal(p.last().reason, "break");
  p.dap.continue();
  await tick();
  await p.stop(8, "event_stopped_at_error");
  assert.equal(p.last().reason, "error");
});

test("a stop that carries a text is an error, whatever its event", async () => {
  const p = page();
  await p.start();
  await p.stop(7, "event_stopped_at_breakpoint", "COMPILATION (CODEGEN) ERROR");
  assert.equal(p.last().reason, "error");
});

test("a console line while paused keeps the pause; one that pauses inside has its own, and returns", async () => {
  const p = page();
  p.lsp.points["twinbasic:" + MAIN] = [4, 9];
  await p.start();
  await p.stop(4);
  await p.values();
  p.told.length = 0;
  p.dap.request("evaluate", { expression: "? n" }, () => {});
  p.dap.answer("evaluate");
  await p.stop(4, "event_stopped");
  await p.values();
  assert.ok(p.told.every((s) => s.paused && s.reason === "breakpoint" && s.stack[0].line === 4), JSON.stringify(p.told.map(brief)));
  assert.equal(brief(p.last()), "paused breakpoint 4");
  p.told.length = 0;
  p.dap.request("evaluate", { expression: "Sub9" }, () => {});
  await p.stop(9);
  await p.values();
  p.dap.continue();
  await tick();
  p.dap.answer("evaluate");
  await p.stop(4, "event_stopped");
  await p.values();
  assert.deepEqual(p.told.map(brief).filter((s) => !/unready/.test(s)), ["running busy", "paused breakpoint 9", "running busy", "paused breakpoint 4"]);
});

test("a watch, a test case and a build start no program; a refused F5 ends its wait", async () => {
  const p = page();
  p.dap.request("evaluate", { context: "watch" }, () => {});
  for (const [c, a] of [["evaluate", { isTest: true }], ["doBuild", {}]]) {
    p.dap.request(c, a, () => {});
    p.dap.event_started_execution({ body: {} });
    p.dap.event_stopped_execution({ body: {} });
  }
  assert.ok(p.told.every((s) => brief(s) === "rest"), JSON.stringify(p.told));
  p.dap.continue();
  await tick();
  assert.equal(brief(p.last()), "rest busy");
  p.dap.answer("continue", { success: false });
  assert.equal(brief(p.last()), "rest");
});

test("the compiler gone with a request open: at rest, and the next pause can be ready", async () => {
  const p = page();
  p.lsp.points["twinbasic:" + MAIN] = [4];
  await p.start();
  await p.stop(4);
  p.w.tblaunchDebugger.gone();
  assert.equal(brief(p.last()), "rest");
  p.dap.sent.length = 0;
  await p.start();
  await p.stop(4);
  await p.values();
  assert.equal(brief(p.last()), "paused breakpoint 4");
});

test("tell answers though nothing changed", () => {
  const p = page();
  p.w.tblaunchDebugger.tell();
  p.w.tblaunchDebugger.tell();
  assert.deepEqual(p.told.map((s) => s.asked), [true, true]);
});

test("a breakpoint in a file that is not open: set, kept in the page's record, refused where nothing can stop", async () => {
  const text = ["Module M", "", "  ' a comment", "  Rem another", "  /* a block", "  n = 1", "  */ n = 2", "  s = \"/* ' no comment\"", "  Dim n As Long", "End Module"];
  const p = page({ [MAIN]: text });
  let n = 0;
  const mark = async (path, line, on = true) => { p.w.tblaunchDebugger.mark(++n, path, line, on); for (let i = 0; i < 100 && p.w.ops.findLast((o) => o.k)?.k[0] !== n; i++) await tick(); return p.w.ops.findLast((o) => o.k)?.k; };
  for (const line of [2, 3, 4, 5, 6]) assert.match((await mark(MAIN, line))[1], /blank or a comment/, "line " + line);
  assert.match((await mark(MAIN, 11))[1], /has no line 11/);
  assert.match((await mark("/P/Sources/None.twin", 1))[1], /has no file/);
  assert.equal(p.w.g_SessionFilesystemTransactions.length, 0);
  for (const line of [9, 7, 8]) assert.deepEqual(await mark(MAIN, line), [n, ""]);
  assert.deepEqual(p.w.ops.findLast((o) => o.m).m, [[MAIN, [7, 8, 9]]]);
  assert.deepEqual(p.w.g_SessionFilesystemTransactions.map((t) => t.simpleBreakpoints.join()), ["9", "7,9", "7,8,9"]);
  assert.equal(p.w.projectIsDirty, true);
  await mark(MAIN, 8, false);
  assert.deepEqual(p.w.ops.findLast((o) => o.m).m, [[MAIN, [7, 9]]]);
  p.w.tblaunchDebugger.gone();
  assert.deepEqual(p.w.ops.findLast((o) => o.m).m, []);
});

test("an edit that a later one overtook is never answered: the later one's answer is for both", async () => {
  const p = page({ [MAIN]: ["a = 1"] });
  p.w.revealedLineTime = -1e9;
  const send = (dropped) => p.w.lspSocket.request("textDocument/didChangeV2", { textDocument: { uri: "twinbasic:" + MAIN }, contentChanges: [{}], dropped }, () => {});
  send(true);
  send(false);
  await tick(250);
  assert.deepEqual(p.w.ops.filter((o) => "y" in o).map((o) => o.y), [false, true]);
});

test("one asked for while an edit is unanswered waits for the answer", async () => {
  const p = page({ [MAIN]: ["a = 1", "b = 2"] });
  p.w.lspSocket.request("textDocument/didChangeV2", { textDocument: { uri: "twinbasic:" + MAIN }, contentChanges: [{}] }, () => {});
  p.w.tblaunchDebugger.mark(1, MAIN, 2, true);
  await tick(15);
  assert.equal(p.w.ops.some((o) => o.k), false);
  assert.deepEqual(p.w.ops.filter((o) => "y" in o).map((o) => o.y), [false]);
  await tick(150);
  assert.deepEqual(p.w.ops.find((o) => o.k)?.k, [1, ""]);
});
