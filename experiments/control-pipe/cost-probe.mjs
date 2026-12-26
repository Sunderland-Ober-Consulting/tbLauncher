// The pipe's cost to the page (RESUME.md, Next): where the ~2.5 ms a call costs through `ide --control`, over a port, goes;
// and whether the page's timers fire bunched while the pipe carries calls.
//
//   LR_WV_OUT=<folder> TB_BETA=<n> node experiments/control-pipe/cost-probe.mjs <name> <exe> [--rounds N] [--events docs|none]
//
// One `tblaunch ide --control` IDE that also has a DevTools port (WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS with
// --remote-debugging-port=0, so Windows picks it, and the shell's own arguments), on the docs repo's code-chapter project,
// as order-probe.mjs stages it. Once it is open, each round times, one call after another, alternating which way goes
// first:
//   op       the pipe alone: unsubscribe of a name never subscribed (no page, no protocol)
//   opIn8, opIn48, opIn64   the same with a name of 8 KB, 48 KB and 64 KB: the bytes in, and no page (48 KB fits one
//            read of the pipe's 64 KB, 64 KB and the rest of its line takes two)
//   opInEsc  the same with evalEsc's expression as the name: its escapes parsed, and no page
//   opEcho64 an op of a 64 KB name, refused with that name in its error: 64 KB each way, and no page
//   eval1    Runtime.evaluate "1"                                        pipe and port
//   evalBig  Runtime.evaluate of an expression of about 8 KB, result 1   pipe and port
//   evalEsc  the same size, with quotes and a line feed on every line (escapes in its JSON), as page scripts are
//   evalOut48, evalOut  Runtime.evaluate whose result is a string of 48 KB and of 64 KB    pipe and port
// Then the page's timers: a 10 ms setInterval in the page, its gaps recorded for 3 s each while nothing is called, while
// the pipe is called without a pause, and while the port is.
// --events docs subscribes to what the docs client does (tb-control.mjs's EVENTS) and enables Page and Network, as
// shoot_docs's connection does; none subscribes to the page's dialogs only, and enables nothing.
//
// Writes LR_WV_OUT/<name>/cost.json (every time) and prints a table: median, p90 and max in ms of each kind and way.
// Exit 0 when it ran, 1 when it could not.
import { fileURLToPath } from "node:url";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, docsImport } from "../../tools/docs-root.mjs";
import { controlTb, startControl } from "../../tools/tb-control.mjs";

const { attach } = await docsImport("scripts/lib/tb-cdp.mjs");
const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const { packTree } = await docsImport("scripts/lib/tb-project.mjs");
const { waitFor } = await docsImport("scripts/lib/tb-input.mjs");
const SHELL_BROWSER_ARGS = "--disable-features=msEnhancedTrackingPreventionEnabled --disable-web-security"; // HostForm.twin's
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { rounds: { type: "string", default: "200" }, events: { type: "string", default: "docs" } },
});
const [name, given] = positionals;
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!name || !given || !install || !process.env.LR_WV_OUT || !["docs", "none"].includes(values.events)) {
  console.error("usage: LR_WV_OUT=<folder> TB_BETA=<n> node cost-probe.mjs <name> <exe> [--rounds N] [--events docs|none]");
  process.exit(2);
}
const rounds = Number(values.rounds);
const exe = path.resolve(given);
const OUT = path.join(path.resolve(process.env.LR_WV_OUT), name);
rmSync(OUT, { recursive: true, force: true });
for (const d of ["appdata", "temp", "src"]) mkdirSync(path.join(OUT, d), { recursive: true });

const src = path.join(OUT, "src");
cpSync(path.join(DOCS, "test/shots/featuremap"), src, { recursive: true });
cpSync(path.join(DOCS, "test/shots/codechapter"), src, { recursive: true });
const project = path.join(OUT, "FeatureTour.twinproj");
packTree(project, src);

const OPEN = "typeof context !== 'undefined' && !!context.projectLoaded.value && !isRestarting && licenceIsSet && modalDialogs.length === 0";
const BIG = `(() => { /* ${"x".repeat(8000)} */ return 1; })()`;
// about 8 KB too, written as page scripts are: a line feed and quotes on every line, so its JSON is full of escapes
const ESC = `(() => {\n${Array.from({ length: 220 }, (_, i) => `  const a${i} = "say \\"x\\" here";\n`).join("")}  return 1;\n})()`;
const OUTPUT = `"y".repeat(65536)`;
const OUTPUT48 = `"y".repeat(48000)`; // a line that fits one read of the pipe's, where 64 KB takes two
const TIMER_START = `(() => { window.__lrGaps = []; let last = performance.now();
  clearInterval(window.__lrTimer);
  window.__lrTimer = setInterval(() => { const t = performance.now(); window.__lrGaps.push(t - last); last = t; }, 10);
  return true; })()`;
const TIMER_TAKE = `(() => { const g = window.__lrGaps; window.__lrGaps = []; return g; })()`;

const udf = path.join(OUT, "udf");
const env = { ...process.env, APPDATA: path.join(OUT, "appdata"), TEMP: path.join(OUT, "temp"), TMP: path.join(OUT, "temp") };
env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = `--remote-debugging-port=0 --remote-allow-origins=* ${SHELL_BROWSER_ARGS}`;
delete env.WEBVIEW2_USER_DATA_FOLDER;
const args = [project, "--ide", install.exe, "--settings", "tbide-test", "--no-save", "--default-settings", "--size", "1920x1080"];
args.push("--udf", udf, "--log", path.join(OUT, "log.txt"), "--exit-after", "900");
const verb = path.basename(exe).toLowerCase() === "twinbasic.exe" ? [] : ["ide"];
const connect = values.events === "docs" ? {} : { events: ["Page.javascriptDialogOpening"] };

const q = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN;
};
const row = (label, xs) =>
  `${label.padEnd(16)} n ${String(xs.length).padStart(5)}  median ${q(xs, 0.5).toFixed(2).padStart(7)}  p90 ${q(xs, 0.9).toFixed(2).padStart(7)}  max ${Math.max(...xs).toFixed(2).padStart(8)}`;

const { run, c } = await startControl({ exe, args, verb, env, connect, stdout: path.join(OUT, "out.txt"), stderr: path.join(OUT, "err.txt"), dialogs: "close" });
const times = {};
const add = (k, ms) => (times[k] ??= []).push(ms);
let code = 0;
let port;
try {
  if (values.events === "docs") {
    await c.send("Page.enable");
    await c.send("Network.enable");
  }
  await c.request("load");
  const tb = await controlTb(c);
  await tb.waitFor("settled", { since: 0, timeout: 60000 });
  if (!(await waitFor(c, () => c.evaluate(OPEN), { timeout: 30000, interval: 50 }))) throw new Error("the page did not open the project in 30 s");
  const portNo = Number(readFileSync(path.join(udf, "EBWebView", "DevToolsActivePort"), "utf8").split(/\r?\n/)[0]);
  port = await attach(portNo, "main.htm");
  if (values.events === "docs") {
    await port.send("Page.enable");
    await port.send("Network.enable");
  }
  const ways = {
    pipe: (m, p) => c.send(m, p),
    port: (m, p) => port.send(m, p),
  };
  const timed = async (k, f) => {
    const t = performance.now();
    await f();
    add(k, performance.now() - t);
  };
  const NAME8 = `Lr.${"n".repeat(8000)}`;
  const NAME48 = `Lr.${"n".repeat(48000)}`;
  const NAME64 = `Lr.${"n".repeat(65536)}`;
  for (let r = 0; r < rounds; r++) {
    await timed("op pipe", () => c.unsubscribe("Lr.never"));
    await timed("opIn8 pipe", () => c.unsubscribe(NAME8));
    await timed("opIn48 pipe", () => c.unsubscribe(NAME48));
    await timed("opIn64 pipe", () => c.unsubscribe(NAME64));
    await timed("opInEsc pipe", () => c.unsubscribe(ESC));
    // refused, and the refusal names the op: 64 KB each way, and no page
    await timed("opEcho64 pipe", () => c.request(NAME64).then(() => { throw new Error("an unknown op was not refused"); }, (e) => { if (e.code !== "noSuchOp") throw e; }));
    const order = r % 2 ? ["port", "pipe"] : ["pipe", "port"];
    for (const [kind, expression] of [["eval1", "1"], ["evalBig", BIG], ["evalEsc", ESC], ["evalOut48", OUTPUT48], ["evalOut", OUTPUT]]) {
      for (const w of order) await timed(`${kind} ${w}`, () => ways[w]("Runtime.evaluate", { expression, returnByValue: true }));
    }
  }
  // the page's timers: idle, then calls without a pause through each way
  const gaps = {};
  for (const [label, w] of [["idle", null], ["pipe busy", "pipe"], ["port busy", "port"], ["idle again", null]]) {
    await port.send("Runtime.evaluate", { expression: TIMER_START, returnByValue: true });
    const end = performance.now() + 3000;
    let calls = 0;
    if (w) {
      while (performance.now() < end) {
        await ways[w]("Runtime.evaluate", { expression: "1", returnByValue: true });
        calls++;
      }
    } else await new Promise((r) => setTimeout(r, 3000));
    gaps[label] = (await port.send("Runtime.evaluate", { expression: TIMER_TAKE, returnByValue: true })).result.value;
    times[`calls in 3 s, ${label}`] = [calls];
  }
  await port.send("Runtime.evaluate", { expression: "clearInterval(window.__lrTimer)", returnByValue: true });

  console.log(`${name} (--events ${values.events}), ${rounds} rounds, times in ms`);
  for (const [k, xs] of Object.entries(times)) if (!k.startsWith("calls")) console.log(row(k, xs));
  console.log("the page's 10 ms timer, its gaps:");
  for (const [k, xs] of Object.entries(gaps)) {
    const over = (ms) => xs.filter((x) => x > ms).length;
    console.log(`${row(k, xs)}  over 20: ${over(20)}  over 50: ${over(50)}  under 5: ${xs.filter((x) => x < 5).length}${times[`calls in 3 s, ${k}`][0] ? `  calls ${times[`calls in 3 s, ${k}`][0]}` : ""}`);
  }
  writeFileSync(path.join(OUT, "cost.json"), JSON.stringify({ name, events: values.events, rounds, times, gaps }));
} catch (e) {
  console.error(`cost-probe: ${e.stack ?? e.message}`);
  code = 1;
} finally {
  port?.close?.();
  await c.request("quit").catch(() => {});
  const cap = setTimeout(() => run.launcher.kill(), 30000);
  await run.finished;
  clearTimeout(cap);
}
process.exit(code);
