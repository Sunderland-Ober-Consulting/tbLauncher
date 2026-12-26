// Scratch: what the console's list does while a line is typed key by key. Over the
// docs repo's test/ide/probes/console-completion, stopped at its BREAK line, it
// types each of CC_LINES ("|"-separated) into the DEBUG CONSOLE's input, waits
// after each key for the console's answer to it, and prints the input's value,
// whether the list is open and its first names. Run it with ../run.mjs.
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { before, test } from "node:test";
import { requireDocs } from "../../tools/docs-root.mjs";

const REPO = requireDocs();
const { afterReveal, openFile, pressKey, setCursor, typeText, waitFor } = await import(
  `file:///${REPO}/scripts/lib/tb-operate.mjs`
);
const { scenario } = await import(`file:///${REPO}/test/addin/scenario.mjs`);

const PROJECT = path.join(REPO, "test", "ide", "probes", "console-completion");
const SOURCE = readFileSync(path.join(PROJECT, "Sources", "Startup.twin"), "utf8").split(/\r?\n/);
const BREAK = SOURCE.findIndex((l) => l.includes("' BREAK")) + 1;
const FILE = "/ConsoleCompletionProbe/Sources/Startup.twin";
const STATE_JS = `({ paused: !!context.atBreakpoint.value, line: activeDebuggingLine })`;
const LINES = (process.env.CC_LINES ?? "? tot|?tot|tot|Debug.Print tot|? items.|Call Tou").split("|");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

scenario("typing in the Debug Console (scratch)", (lane) => {
  let c;
  const snap = () =>
    c.evaluate(`({ v: debugConsoleEntry.value, id: debugConsoleIntellisenseRequestId, inval: debugIntellisenseIsInvalidated,
      active: context.activeDebugConsoleIntellisense.value,
      n: context.activeDebugConsoleIntellisense.value ? debugConsoleEntryIntellisenseList.dataNodesDATA.length : 0,
      first: context.activeDebugConsoleIntellisense.value ? debugConsoleEntryIntellisenseList.dataNodesDATA.slice(0, 4).map((x) => x.l) : [],
      hasTotal: context.activeDebugConsoleIntellisense.value ? debugConsoleEntryIntellisenseList.dataNodesDATA.some((x) => x.l === "total") : false,
      focused: document.activeElement === debugConsoleEntry, mode: typeof intellisenseMode !== "undefined" ? intellisenseMode : "?" })`);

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
    await c.evaluate("debugConsoleEntry.focus()");
    await waitFor(c, () => c.evaluate("!context.focusedTextEditorInput.value"));
    await sleep(300);
  });

  for (const line of LINES) {
    test(line, async () => {
      await pressKey(c, "Escape");
      await c.evaluate(`debugConsoleEntry.value = ""`);
      await sleep(200);
      console.log(`### typing ${JSON.stringify(line)}`);
      for (const ch of line) {
        const asked = await c.evaluate("debugConsoleIntellisenseRequestId");
        await typeText(c, ch);
        await waitFor(
          c,
          () => c.evaluate(`debugConsoleIntellisenseRequestId > ${asked} && debugIntellisenseIsInvalidated === false`),
          { timeout: 1500, interval: 50 },
        );
        await sleep(150);
        console.log(`   after ${JSON.stringify(ch)}: ${JSON.stringify(await snap())}`);
      }
    });
  }

  test("stop", async () => {
    await pressKey(c, "Escape");
    await c.evaluate(`executeIdeCommand("tbDebug_Stop")`);
    assert.ok(await waitFor(c, async () => !(await c.evaluate("context.codeExecuting.value"))));
  });
});
