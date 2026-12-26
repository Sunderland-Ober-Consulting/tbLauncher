// Scratch: what a space does while the Debug Console's list is open, and in the
// code editor. Over ./probe, stopped at its BREAK line. Phases (CC_PHASES, comma
// separated, default all): words (each of CC_WORDS typed key by key, then a
// space), lines (whole lines typed key by key, then Enter as a person presses
// it), run (lines put in the input directly and entered), editor (after Stop, the
// same lines typed in Main's body in the code editor, a key every 250 ms).
// Keys are typed one at a time; after each, the lane waits for the console's
// answer to it. "{Esc}" in a line presses Escape there.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { requireDocs } from "../../tools/docs-root.mjs";

const REPO = requireDocs();
const { afterReveal, openFile, pressKey, setCursor, typeText, waitFor } = await import(
  `file:///${REPO}/scripts/lib/tb-operate.mjs`
);
const { consoleMark, linesSince } = await import(`file:///${REPO}/scripts/lib/tb-ide-console.mjs`);
const { scenario } = await import(`file:///${REPO}/test/addin/scenario.mjs`);

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.join(HERE, "probe");
const SOURCE = readFileSync(path.join(PROJECT, "Sources", "Startup.twin"), "utf8").split(/\r?\n/);
const BREAK = SOURCE.findIndex((l) => l.includes("' BREAK")) + 1;
const FILE = "/ConsoleSpaceProbe/Sources/Startup.twin";
const STATE_JS = `({ paused: !!context.atBreakpoint.value, line: activeDebuggingLine })`;
const PHASES = (process.env.CC_PHASES ?? "words,lines,run,editor").split(",");
const WORDS = (
  process.env.CC_WORDS ??
  "Print,Call,Debug,Do,For,Set,Dim,If,End,Exit,Erase,With,Open,Close,Get,Put,Input,Line,Load,Unload,Name,Kill,Beep,Randomize,Stop,Time,Date,Mid,Let,On,ReDim,Select,While,Write,Seek,Reset,GoTo,Error,RaiseEvent,SendKeys,SaveSetting,SetAttr,MkDir,ChDir,Not,New,Me,Touch,Pair,total,tot,items"
).split(",");
const LINES = (
  process.env.CC_LINES ??
  "Print total|Call Touch(total)|Touch total|Pair total, 1|total = 6|For i = 1 To 3: ? i: Next|Set obj = items|? total|Print{Esc} total|Touch{Esc} total|Bump total|? total|If total > 3 Then ? 7|For total = 1 To 2: ? total: Next|Print{Down} total|tot + 1"
).split("|");
const RUNS = (
  process.env.CC_RUNS ??
  "Print total|Printertotal|Touch total|Touch(total)|Pair total, 1|Pair(total, 1)|Call Pair(total, 1)|total= 6|? total|For i = 1 To 3: ? i: Next|CallByDispId(Touch(total))|Bump total|? total|Bump (total)|? total|Bump(total)|? total|If total > 3 Then ? 7|For total = 1 To 2: ? total: Next|Set obj = items|? obj.Count"
).split("|");
const LEGACY = (process.env.CC_LEGACY ?? "Print total|Call Touch(total)|Touch total|For total = 1 To 2: ? total: Next|? tot").split("|");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LIST_JS = `(() => {
  const L = debugConsoleEntryIntellisenseList, open = !!context.activeDebugConsoleIntellisense.value;
  let sel = null;
  for (const k of ["selectedIndex", "selectedItem", "selected", "focusedIndex", "activeIndex", "currentIndex", "selectedNode"])
    if (L && k in L) { const x = L[k]; sel = k + "=" + (x && typeof x === "object" ? (x.l ?? JSON.stringify(Object.keys(x).slice(0, 4))) : x); break; }
  return { v: debugConsoleEntry.value, caret: debugConsoleEntry.selectionStart, open,
    n: open ? L.dataNodesDATA.length : 0, first: open ? L.dataNodesDATA.slice(0, 3).map((x) => x.l) : [], sel,
    focused: document.activeElement === debugConsoleEntry };
})()`;
const SUGGEST_JS = `(() => {
  const ctl = editor.getContribution && editor.getContribution("editor.contrib.suggestController");
  let state = null, sel = null, rows = [];
  try { state = ctl && ctl.model ? ctl.model.state : null; } catch (e) { state = "err " + e.message; }
  try {
    const w = ctl && ctl.widget ? (ctl.widget.value ?? ctl.widget) : null;
    const f = w && w.getFocusedItem ? w.getFocusedItem() : null;
    const lab = (x) => { const l = x.completion ? x.completion.label : x.label; return typeof l === "string" ? l : l && l.label; };
    sel = f ? lab(f.item) : null;
    const items = ctl && ctl.model && ctl.model._completionModel ? ctl.model._completionModel.items : [];
    rows = items.slice(0, 4).map(lab);
  } catch (e) { sel = "err " + e.message; }
  const el = document.querySelector(".suggest-widget");
  const vis = !!(el && el.classList.contains("visible"));
  const m = editor.getModel(), p = editor.getPosition();
  return { vis: vis || state === 1 || state === 2, state, sel, rows, cls: el ? el.className : null,
    text: m.getLineContent(p.lineNumber), col: p.column };
})()`;
const fmt = (s) =>
  `${JSON.stringify(s.v)}@${s.caret}${s.open ? ` list ${s.n} [${s.first.join(",")}] ${s.sel ?? ""}` : " no list"}${s.focused ? "" : " UNFOCUSED"}`;

scenario("a space in the Debug Console (scratch)", (lane) => {
  let c;
  const list = () => c.evaluate(LIST_JS);

  // One key, then the console's answer to it, if it asks.
  async function key(ch) {
    const asked = await c.evaluate("debugConsoleIntellisenseRequestId");
    if (ch === "{Esc}") await pressKey(c, "Escape");
    else if (ch === "{Down}") await pressKey(c, "ArrowDown");
    else await typeText(c, ch);
    const ok = await waitFor(
      c,
      () => c.evaluate(`debugConsoleIntellisenseRequestId > ${asked} && debugIntellisenseIsInvalidated === false`),
      { timeout: 700, interval: 20 },
    );
    await sleep(60);
    return !!ok;
  }
  const keys = (line) => line.match(/\{Esc\}|\{Down\}|./g);
  async function clear() {
    await pressKey(c, "Escape");
    await c.evaluate(`debugConsoleEntry.value = ""`);
    await sleep(150);
    assert.ok(await c.evaluate("document.activeElement === debugConsoleEntry"), "the console lost the focus");
  }
  async function focusConsole() {
    await c.evaluate("debugConsoleEntry.focus()");
    await waitFor(c, () => c.evaluate("!context.focusedTextEditorInput.value"));
    await sleep(300);
  }

  before(async () => {
    c = await lane.open(PROJECT);
    await openFile(c, FILE, { line: BREAK, column: 9 });
    await setCursor(c, BREAK, 9);
    await pressKey(c, "F9");
    await c.evaluate(`executeIdeCommand("tbDebug_StartOrContinue")`);
    assert.ok(
      await waitFor(c, async () => {
        const s = await c.evaluate(STATE_JS);
        return s.paused && s.line === BREAK;
      }),
    );
    await afterReveal(c);
    await focusConsole();
    console.log(
      `### list keys: ${await c.evaluate("JSON.stringify(Object.keys(debugConsoleEntryIntellisenseList))")}`,
    );
    console.log(
      `### options: ${await c.evaluate("JSON.stringify(Object.fromEntries(Object.entries(liveIDEOptions).filter(([k]) => /intelli|complet|suggest/i.test(k))))")}`,
    );
  });

  if (PHASES.includes("words"))
    test("words", async () => {
      for (const w of WORDS) {
        await clear();
        for (const ch of keys(w)) await key(ch);
        const at = await list();
        const answered = await key(" ");
        const after = await list();
        console.log(`W ${w.padEnd(12)} ${fmt(at)}  =space=> ${fmt(after)}${answered ? "" : " (no ask)"}`);
      }
    });

  if (PHASES.includes("lines"))
    test("lines", async () => {
      for (const line of LINES) {
        await clear();
        const steps = [];
        let prev = null;
        for (const ch of keys(line)) {
          if (ch === " " || ch === "(" || ch === "," || ch.startsWith("{")) steps.push(`${ch.startsWith("{") ? ch : `'${ch}'`}@${prev ? fmt(prev) : "-"}`);
          await key(ch);
          prev = await list();
        }
        const typed = await list();
        const mark = await consoleMark(c);
        await pressKey(c, "Enter");
        await sleep(800);
        const afterEnter = await list();
        let out = (await linesSince(c, mark)).filter(Boolean);
        let second = "";
        if (afterEnter.v) {
          await pressKey(c, "Enter");
          await sleep(800);
          second = ` | Enter again: ${fmt(await list())}`;
          out = (await linesSince(c, mark)).filter(Boolean);
        }
        console.log(`L ${JSON.stringify(line)} typed ${fmt(typed)}`);
        for (const s of steps) console.log(`    before ${s}`);
        console.log(`    Enter: ${fmt(afterEnter)}${second}`);
        console.log(`    console: ${JSON.stringify(out.slice(0, 6))}`);
      }
    });

  if (PHASES.includes("run"))
    test("run", async () => {
      for (const line of RUNS) {
        await clear();
        await c.evaluate(`(() => { debugConsoleEntry.value = ${JSON.stringify(line)};
          debugConsoleEntry.selectionStart = debugConsoleEntry.selectionEnd = debugConsoleEntry.value.length; })()`);
        const mark = await consoleMark(c);
        await pressKey(c, "Enter");
        await sleep(1000);
        const after = await list();
        console.log(`R ${JSON.stringify(line)} -> ${JSON.stringify((await linesSince(c, mark)).filter(Boolean).slice(0, 6))} input ${fmt(after)}`);
      }
    });

  if (PHASES.includes("legacy"))
    test("legacy", async () => {
      const was = await c.evaluate(`(saveIDEOptions = function () {}, liveIDEOptions["intellisenseMode"] ?? null)`);
      console.log(`### intellisenseMode was ${JSON.stringify(was)}; saveIDEOptions is a no-op`);
      try {
        for (const mode of ["LEGACY", "MANUAL"]) {
          await c.evaluate(`(liveIDEOptions["intellisenseMode"] = ${JSON.stringify(mode)}, null)`);
          for (const line of LEGACY) {
            await clear();
            const steps = [];
            let prev = null;
            for (const ch of keys(line)) {
              if (ch === " " || ch.startsWith("{")) steps.push(`${ch.startsWith("{") ? ch : `'${ch}'`}@${prev ? fmt(prev) : "-"}`);
              await key(ch);
              prev = await list();
            }
            console.log(`G ${mode} ${JSON.stringify(line)} typed ${fmt(prev)}`);
            for (const s of steps) console.log(`    before ${s}`);
          }
        }
      } finally {
        await c.evaluate(
          was === null
            ? `(delete liveIDEOptions["intellisenseMode"], null)`
            : `(liveIDEOptions["intellisenseMode"] = ${JSON.stringify(was)}, null)`,
        );
        await clear();
      }
    });

  if (PHASES.includes("norun"))
    test("norun", async () => {
      await pressKey(c, "Escape");
      await c.evaluate(`executeIdeCommand("tbDebug_Stop")`);
      assert.ok(await waitFor(c, async () => !(await c.evaluate("context.codeExecuting.value"))));
      await focusConsole();
      for (const line of (process.env.CC_NORUN ?? "Print 1 + 1|Call Main|Set x = Nothing|? 1 + 1|Mai").split("|")) {
        await clear();
        for (const ch of keys(line)) await key(ch);
        console.log(`N ${JSON.stringify(line)} typed ${fmt(await list())}`);
      }
      await clear();
    });

  if (PHASES.includes("edprobe"))
    test("edprobe", async () => {
      await pressKey(c, "Escape");
      await c.evaluate(`executeIdeCommand("tbDebug_Stop")`);
      assert.ok(await waitFor(c, async () => !(await c.evaluate("context.codeExecuting.value"))));
      await sleep(1500);
      await setCursor(c, BREAK + 1, 200);
      await pressKey(c, "End");
      await pressKey(c, "Enter");
      await sleep(600);
      const S = `(() => { const open = !!context.activeDebugConsoleIntellisense.value;
        return { id: debugConsoleIntellisenseRequestId, inval: debugIntellisenseIsInvalidated, open,
          first: open ? debugConsoleEntryIntellisenseList.dataNodesDATA.slice(0, 4).map((x) => x.l) : [],
          cursors: document.body.getElementsByClassName("cursor monaco-mouse-cursor-text").length,
          fti: !!context.focusedTextEditorInput.value, fdc: !!context.focusedDebugConsoleEntry.value,
          hasFocus: document.hasFocus(), active: document.activeElement && document.activeElement.className,
          line: editor.getModel().getLineContent(editor.getPosition().lineNumber) }; })()`;
      console.log(`P start ${JSON.stringify(await c.evaluate(S))}`);
      for (const ch of "Prin") await typeText(c, ch);
      await sleep(800);
      console.log(`P after Prin ${JSON.stringify(await c.evaluate(S))}`);
      const r = await c.evaluate(`(() => { try { triggerIntellisense(false, false); return "called"; } catch (e) { return "threw " + e.message; } })()`);
      await sleep(1000);
      console.log(`P trigger ${r} ${JSON.stringify(await c.evaluate(S))}`);
      await pressKey(c, "t");
      await sleep(1000);
      console.log(`P after t ${JSON.stringify(await c.evaluate(S))}`);
      await pressKey(c, " ");
      await sleep(800);
      console.log(`P after space ${JSON.stringify(await c.evaluate(S))}`);
      await pressKey(c, " ", { ctrl: true });
      await sleep(1000);
      console.log(`P ctrl+space ${JSON.stringify(await c.evaluate(S))}`);
    });

  if (PHASES.includes("editor"))
    test("editor", async () => {
      await pressKey(c, "Escape");
      await c.evaluate(`executeIdeCommand("tbDebug_Stop")`);
      assert.ok(await waitFor(c, async () => !(await c.evaluate("context.codeExecuting.value"))));
      const original = await c.evaluate("editor.getModel().getValue()");
      const lines = (process.env.CC_EDITOR ?? "Print total|Call Touch(total)|Touch total|Pair total, 1|total = 6|For i = 1 To 3|Do|Set obj = items|Debug.Print total").split("|");
      await sleep(1500);
      await setCursor(c, BREAK + 1, 200);
      await pressKey(c, "End");
      await pressKey(c, "Enter");
      await sleep(600);
      const blank = await c.evaluate("editor.getPosition().lineNumber");
      for (const line of lines) {
        await pressKey(c, "Escape");
        await c.evaluate(`(() => { const m = editor.getModel(), n = ${blank};
          editor.setSelection({ startLineNumber: n, startColumn: m.getLineFirstNonWhitespaceColumn(n) || m.getLineMaxColumn(n),
            endLineNumber: n, endColumn: m.getLineMaxColumn(n) }); editor.focus(); })()`);
        if (await c.evaluate(`editor.getModel().getLineContent(${blank}).trim() !== ""`)) await pressKey(c, "Backspace");
        await sleep(600);
        const steps = [];
        const ED_JS = `(() => { const m = editor.getModel(), p = editor.getPosition(), open = !!context.activeDebugConsoleIntellisense.value;
          return { text: m.getLineContent(p.lineNumber).trim(), col: p.column, open,
            first: open ? debugConsoleEntryIntellisenseList.dataNodesDATA.slice(0, 3).map((x) => x.l + "/" + (x.k ?? x.kind ?? "?")) : [],
            n: open ? debugConsoleEntryIntellisenseList.dataNodesDATA.length : 0, focus: editor.hasTextFocus() }; })()`;
        let unanswered = 0;
        for (const ch of keys(line)) {
          if (ch === " " || ch === "(") {
            const s = await c.evaluate(ED_JS);
            steps.push(`'${ch}'@${JSON.stringify(s.text)} ${s.open ? `list ${s.n} [${s.first.join(",")}]` : "no list"}${s.focus ? "" : " UNFOCUSED"}`);
          }
          const asked = await c.evaluate("debugConsoleIntellisenseRequestId");
          if (ch === "{Esc}") await pressKey(c, "Escape");
          else await typeText(c, ch);
          const ok = await waitFor(
            c,
            () => c.evaluate(`debugConsoleIntellisenseRequestId > ${asked} && debugIntellisenseIsInvalidated === false`),
            { timeout: 1000, interval: 20 },
          );
          if (!ok) unanswered++;
          await sleep(100);
        }
        const s = await c.evaluate(ED_JS);
        console.log(`E ${JSON.stringify(line)} -> ${JSON.stringify(s.text)} col ${s.col}${s.open ? ` list [${s.first.join(",")}]` : ""} unanswered ${unanswered}`);
        for (const x of steps) console.log(`    before ${x}`);
      }
      void original;
    });
});
