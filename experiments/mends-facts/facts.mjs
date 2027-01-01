// What the plan of the small mends is to rest on (plan/PLAN-mends.md): what tblaunch tells over the automation channel of an add-in's
// menu entries, of a box's greyed buttons, of the ticks in Project Settings and of the controls that only say what they are by an
// attribute, beside what the page holds.
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/mends-facts/facts.mjs <menus|boxes>-<32|64>[-<name>] <tblaunch.exe>
//
// One `ide --automation` on a private desktop, over projects/debugger-facts, with MendsAddin (addin/) built first. What is looked at in
// the page goes through TBLAUNCH_TEST_PAGE_SCRIPT, as experiments/automation/lifecycle-check.mjs has it. Exit 0 when every step was
// taken, whatever the facts are.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { docsImport } from "../../tools/docs-root.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const die = (text) => { console.log(`facts: FAILED: ${text}`); process.exit(1); };
const [unit, exeArg] = process.argv.slice(2);
if (!/^(menus|boxes)-(32|64)(-[0-9]+)?$/.test(unit || "") || !exeArg) die("usage: facts.mjs <menus|boxes>-<32|64> <tblaunch.exe>");
if (!process.env.LR_WV_OUT || !process.env.TB_BETA) die("LR_WV_OUT or TB_BETA is not set");
const exe = path.resolve(exeArg);
const work = path.join(path.resolve(process.env.LR_WV_OUT), `${unit}-work`);
if (existsSync(work)) die(`${work} exists: the job's prepare empties LR_WV_OUT first`);
mkdirSync(path.join(work, "profile"), { recursive: true });
const { launchOnDesktop } = await docsImport("scripts/lib/tb-ide.mjs");
const install = (await docsImport("scripts/lib/tb-install.mjs")).listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: nothing in ${ms} ms`)), ms))]);
const J = JSON.stringify;
const tidy = (v) => String(v).replaceAll("\\\\", "\\").split(work + "\\").join("<work>\\").split(process.env.USERPROFILE || "\0").join("%USERPROFILE%");
const fact = (name, got) => console.log(tidy(`fact: ${name}: ${J(got)}`));

// ---- the add-in and the project
const run = (args) => { const r = spawnSync(exe, args, { encoding: "utf8", windowsHide: true }); if (r.status !== 0) die(`tblaunch ${args[0]} exited ${r.status}: ${tidy((r.stdout || "") + (r.stderr || ""))}`); };
const addins = path.join(work, "addins");
for (const arch of ["win32", "win64"]) run(["build", path.join(here, "addin", "MendsAddin"), "--arch", arch, "--out", path.join(addins, arch), "--ide", install.exe]);
const tree = path.join(work, "src");
cpSync(path.join(root, "projects", "debugger-facts", "src"), tree, { recursive: true });
const project = path.join(work, "DebuggerFacts.twinproj");
run(["import", project, tree]);

// ---- the page, asked through a script of its own that takes lines from this server
const asked = new Map();
let stream, opened;
const open = new Promise((r) => { opened = r; });
const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "GET") { res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" }); res.write(": open\n\n"); stream = res; opened(); return; }
  let text = "";
  req.on("data", (d) => { text += d; });
  req.on("end", () => { res.end(); const { id, value, error } = JSON.parse(text); const a = asked.get(id); asked.delete(id); if (a) error === undefined ? a.ok(value) : a.no(new Error("in the page: " + error)); });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/`;
const script = path.join(work, "driver.js");
writeFileSync(script, `if (/main\\.htm$/i.test(location.pathname)) new EventSource('${url}').onmessage = async (e) => {
  const { id, code } = JSON.parse(e.data); let r;
  try { r = { id, value: await (0, eval)(code) }; } catch (x) { r = { id, error: String(x) }; }
  fetch('${url}', { method: 'POST', body: JSON.stringify(r) });
};
`);
let serial = 0;
async function page(code, ms = 15000) {
  await within(open, ms, "the page's event stream");
  const id = ++serial;
  const answer = new Promise((ok, no) => asked.set(id, { ok, no }));
  stream.write("data: " + J({ id, code }) + "\n\n");
  return within(answer, ms, "the page's answer to " + code.slice(0, 60));
}

// ---- tblaunch and its pipe
const pipe = `tblaunch-mends-${process.pid}-${randomBytes(6).toString("hex")}`;
const ide = await launchOnDesktop({ exe, args: ["ide", "--automation", pipe, "--profile", path.join(work, "profile"), "--ide", install.exe, project, "--addins", addins, "--log", path.join(work, "ide.log")],
  tag: "tblaunch-automation", env: { ...process.env, TBLAUNCH_TEST_PAGE_SCRIPT: script }, stdout: path.join(work, "stdout.txt"), stderr: path.join(work, "stderr.txt") });
let socket = null;
for (const end = Date.now() + 15000; !socket; await sleep(100)) {
  const s = net.connect(`\\\\.\\pipe\\${pipe}`);
  if (await new Promise((r) => { s.once("connect", () => r(true)); s.once("error", () => r(false)); })) socket = s;
  else if (Date.now() > end) { ide.launcher.kill(); die("the pipe did not open: " + tidy(readFileSync(path.join(work, "stderr.txt"), "utf8"))); }
}
const lines = [], waiters = [];
let buf = "";
socket.on("error", () => {});
socket.on("data", (d) => {
  buf += d.toString("utf8");
  for (let i; (i = buf.indexOf("\n")) >= 0; ) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); lines.push(m); for (const w of [...waiters]) if (w.test(m)) { waiters.splice(waiters.indexOf(w), 1); w.ok(m); } }
});
const line = (test, ms, what) => within(Promise.resolve(lines.find(test) ?? new Promise((ok) => waiters.push({ test, ok }))), ms, what);
let n = 0;
const request = async (method, params = {}, ms = 30000) => { const id = ++n; socket.write(J({ id, method, params }) + "\n"); const r = await line((m) => m.id === id && !m.event, ms, `answer to ${method}`); return r.result ?? { error: r.error }; };

// ---- in the page: the elements that protocol 1.16 adds to a reading, those under `top` alone, and what they do to the ids of the others
const ADDED = (top) => `(() => {
  const t0 = performance.now(); const r = tblaunchElements.read({}); const ms = Math.round(performance.now() - t0);
  const have = new Map(r.n.map((x) => [x[0], x]));
  const up = (e) => e.parentElement || (e.getRootNode() && e.getRootNode().host) || null;
  const SKIP = /^(STYLE|SCRIPT|LINK|META|TEMPLATE|NOSCRIPT|BR|HR|OPTION|OPTGROUP|svg|path)$/i;
  const all = []; const walk = (e) => { if (SKIP.test(e.tagName) || (e.classList && (e.classList.contains('monaco-editor') || e.classList.contains('treeItemInner')))) return; all.push(e); for (const k of (e.shadowRoot || e).children) walk(k); };
  const at = ${top}; if (!at) return null; walk(at);
  const t1 = performance.now();
  const why = (e) => { const w = []; const role = e.getAttribute('role'); if (role && !/^(presentation|none)$/.test(role)) w.push('role=' + role); for (const a of ['aria-label', 'aria-pressed', 'aria-checked', 'aria-selected', 'aria-expanded', 'aria-disabled']) if (e.getAttribute(a) !== null) w.push(a + '=' + e.getAttribute(a)); if (e.getAttribute('tabindex') !== null) w.push('tabindex=' + e.getAttribute('tabindex')); if (e.title) w.push('title=' + e.title.slice(0, 60)); return w; };
  const found = all.map((e) => [e, why(e)]).filter((x) => x[1].length);
  const ruleMs = Math.round((performance.now() - t1) * 10) / 10;
  const kept = all.filter((e) => have.has(tblaunchElements.handleOf(e)));
  const keptSet = new Set(kept);
  const added = found.filter((x) => !keptSet.has(x[0]));
  const addedSet = new Set(added.map((x) => x[0]));
  const drawn = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
  // a made id is its parent's with the role and a number: it changes when an added element comes between
  const moved = kept.filter((e) => { if (!/\\]$/.test(have.get(tblaunchElements.handleOf(e))[2])) return false; for (let x = up(e); x && !keptSet.has(x); x = up(x)) if (addedSet.has(x)) return true; return false; });
  const shape = {}; for (const [e, w] of added) { const k = e.tagName.toLowerCase() + '.' + (typeof e.className === 'string' ? e.className : '').split(' ').slice(0, 2).join('.') + ' ' + w.map((s) => s.split('=')[0]).join() + (e.children.length ? ' holds ' + e.children.length : ' empty'); (shape[k] ??= { n: 0, drawn: 0, first: w.join('; ') }).n++; if (drawn(e)) shape[k].drawn++; }
  const titled = kept.filter((e) => e.title).map((e) => have.get(tblaunchElements.handleOf(e)));
  return { read: r.n.length, readMs: ms, under: all.length, kept: kept.length, added: added.length, addedDrawn: added.filter((x) => drawn(x[0])).length, ruleMs, idsMoved: moved.length, titled: titled.length, shape: Object.fromEntries(Object.entries(shape).sort((a, b) => b[1].n - a[1].n).slice(0, 25)) };
})()`;
const TOP_BOX = "modalDialogs[modalDialogs.length - 1]";

async function dialog(name, command, more) {
  const x = await request("command.execute", { id: command });
  if (x.error) { fact(name, x); return; }
  const box = (await request("dialog.wait", { kind: "dialog", timeout: 15000 }, 20000)).dialog;
  if (!box) { fact(name, "no dialog in 15 s"); return; }
  await sleep(1500);
  const now = (await request("dialog.list")).dialogs.at(-1);
  fact(`${name}: its buttons, told`, now.buttons.map((b) => [b.caption, b.enabled, b.default]));
  fact(`${name}: its buttons, in the page`, await page(`[...${TOP_BOX}.querySelectorAll('.msgBoxButton')].map((b) => [b.innerText, b.className, getComputedStyle(b).pointerEvents])`));
  const buttons = (await request("element.find", { selector: { within: now.handle, role: "button", visibleFirst: false }, all: true })).nodes ?? [];
  fact(`${name}: the same as elements`, buttons.filter((b) => now.buttons.some((k) => k.caption === b.text)).map((b) => [b.text, b.enabled]));
  fact(`${name}: what 1.16 adds`, await page(ADDED(TOP_BOX)));
  if (more) await more(now);
  for (let i = 0; i < 5; i++) { const up = (await request("dialog.list")).dialogs; if (!up.length) break; await request("dialog.close", { handle: up.at(-1).handle }); await sleep(300); }
}

let failed = "";
try {
  await line((m) => m.event === "hello", 10000, "hello");
  await request("configure");
  const ready = await line((m) => m.event === "ready", 60000, "ready");
  await request("wait.idle", { for: ["compiler", "licence", "unlocked"], timeout: 30000 }, 40000);
  fact("ready", { project: ready.params.project, beta: process.env.TB_BETA, unit });
  fact("the add-in's line", (await request("console.wait", { since: 0, pattern: "[MendsAddin] registered", timeout: 30000 }, 35000)).line ?? "none");
  await page("openEditors.openFile(fs.tree.resolvePath('twinbasic:/DebuggerFacts/Sources/Startup.twin'), false, false, false, 1, 1); 0");
  await sleep(1000);

  if (unit.startsWith('menus')) {
  // ---- an add-in's menu entries
  const DATA = "currentMenuDescriptor.filter(Boolean).flat().filter((t) => t && t.name).map((t) => ({ name: t.name, icon: t.iconData64 ? t.iconData64.slice(0, 12) + ' ' + t.iconData64.length : t.iconData64, action: typeof t.action, members: Object.keys(t).join() }))";
  const early = await request("menu.open", { path: ["TooEarly"] });
  fact("a menu made before any entry", { opened: early.error ?? early.items.map((i) => i.text), handlers: await page("[...document.querySelectorAll('#rootMenu1Inner .menuItem')].filter((e) => /TooEarly|Mends/.test(e.innerText)).map((e) => [e.innerText, typeof e.onmousedown])") });
  await request("menu.close");
  for (const menu of ["Mends", "File"]) {
    const o = await request("menu.open", { path: [menu] });
    await sleep(500);
    const told = (await request("menu.items")).open?.at(-1) ?? [];
    fact(`the menu ${menu}, told`, o.error ?? told.filter((i) => menu === "Mends" || /Mends/.test(i.text)).map((i) => ({ text: i.text, enabled: i.enabled, checked: i.checked, submenu: i.submenu })));
    fact(`the menu ${menu}, as the page has it`, (await page(DATA).catch((e) => [{ name: "Mends: " + e.message }])).filter((i) => menu === "Mends" || /Mends/.test(i.name)));
    await request("menu.close");
  }
  // the page's own builder, wrapped: whether each item it gives back is the entry of the same place
  fact("the builder wrapped", await page(`(() => { const f = window.buildExtensibilityMenu; if (typeof f !== 'function') return 'it is no global'; window.__built = []; window.buildExtensibilityMenu = function (a, t, then) { return f.call(this, a, t, (items) => { const c = t && t.children ? Object.values(t.children) : []; window.__built.push({ items: items.length, children: c.length, pairs: items.map((i, k) => [i.name, c[k] && c[k].caption, c[k] && c[k].checked]) }); return then(items); }); }; return 'wrapped'; })()`));
  for (const menu of ["Mends", "File"]) { await request("menu.open", { path: menu === "Mends" ? ["Mends", "More"] : [menu] }); await sleep(700); await request("menu.close"); }
  fact("what it was given and gave back", await page("window.__built"));

  // ---- the controls of a tool window of an add-in's
  const win = (await request("toolWindow.list")).windows?.find((w) => w.id === "MendsControls");
  const inside = win ? await request("element.tree", { root: win.root }) : null;
  fact("the add-in's controls, told", inside?.nodes?.map((x) => [x.role, x.name, x.text, x.enabled, x.states, x.properties]) ?? "no tool window MendsControls");
  fact("the add-in's controls: what 1.16 adds", await page(ADDED(`[...document.querySelectorAll('*')].find((e) => e.shadowRoot && e.persistenceId === 'MendsControls')`)));
  fact("the whole window: what 1.16 adds", await page(ADDED("document.body")));
  // ---- tooltips that are no title
  fact("tooltips of rows and tabs", await page(`(() => { const rows = [...document.querySelectorAll('.treeItemInner')]; const by = {}; for (const e of rows) { const t = e.treeNode && e.treeNode.tree; const k = e.onmouseenter ? 'shows one' : 'shows none'; by[k] = (by[k] || 0) + 1; } const n = fs.tree.resolvePath('twinbasic:/DebuggerFacts/Sources/Startup.twin'); return { rows: by, projectTree: { showTooltips: !!fs.tree.showTooltips, onTooltip: typeof fs.tree.onTooltip, ofARow: n.toolTip }, tabs: [...document.querySelectorAll('.tabItem')].map((e) => [!!e.onmouseenter, e.title, e.editorNode && e.editorNode.fileNode.toolTip]) }; })()`));

  } else {
  // ---- the boxes
  await dialog("Project Settings, References", "tbProject_ShowReferences", async (box) => {
    fact("the ticks: each list's cells", await page(`['referencesListNew', 'allReferencesListNew', 'referencesListOuter', 'packagesList'].map((c) => [c, document.getElementsByClassName(c).length]).concat([...new Set([...${TOP_BOX}.querySelectorAll('.tickIcon2, .tickIcon2empty, .tickIconInProgress')].map((t) => { const p = t.parentElement; return p.className + ' in ' + p.parentElement.parentElement.className + ': ' + [...p.children].map((k) => k.className + (k.title ? ' (' + k.title + ')' : '')).join(' + '); }))].map((s) => [s, 0]))`));
    const t = (await request("element.find", { selector: { within: box.handle, visibleFirst: false }, all: true })).nodes ?? [];
    const roles = {}; for (const e of t) roles[e.role] = (roles[e.role] || 0) + 1;
    fact("the ticks: roles told in the dialog", roles);
    fact("the ticks: the first list's row, told", t.slice(t.findIndex((e) => /⠿/.test(e.text)) - 2).slice(0, 8).map((e) => [e.role, e.name, e.text, e.id, e.properties]));
    fact("a greyed button, answered", await request("dialog.answer", { handle: box.handle, button: box.buttons[0].caption }, 15000).catch((e) => String(e.message)));
    fact("and the boxes up after it", (await request("dialog.list")).dialogs.map((d) => [d.title, d.handle === box.handle]));
  });
  await dialog("IDE Options", "tbIde_ShowIDEOptions");
  await dialog("Manage Keyboard Shortcuts", "tbKeyboardShortcuts_ShowManageKeyboardShortcuts");
  await dialog("Manage Panel Layouts", "tbPanels_ShowManagePanelLayouts");
  await dialog("Object Browser", "tbShowObjectBrowser", async (box) => {
    const t = (await request("element.find", { selector: { within: box.handle, visibleFirst: false }, all: true })).nodes ?? [];
    fact("Object Browser: told today", { elements: t.length, first: t.slice(0, 60).map((e) => [e.role, e.name.slice(0, 40), e.text.slice(0, 40), e.states.join()]) });
    fact("Object Browser: its rows in the page", await page(`(() => { const d = ${TOP_BOX}; const rows = [...d.querySelectorAll('[role=option]')]; return { lists: [...d.querySelectorAll('[role=listbox]')].map((l) => [l.getAttribute('aria-label'), l.querySelectorAll('[role=option]').length, l.scrollHeight, l.clientHeight]), rows: rows.length, first: rows.slice(0, 3).map((e) => e.outerHTML.slice(0, 400)), selected: rows.filter((e) => e.getAttribute('aria-selected') === 'true').map((e) => e.innerText) }; })()`));
  });
  }
  await request("quit", { code: 0 }).catch(() => {});
  const code = await within(ide.exited, 15000, "tblaunch's end");
  fact("tblaunch ended", code);
} catch (e) {
  failed = e.message;
  ide.launcher.kill();
  await ide.exited;
}
server.close();
server.closeAllConnections();
if (failed) die(`the script failed: ${failed}`);
