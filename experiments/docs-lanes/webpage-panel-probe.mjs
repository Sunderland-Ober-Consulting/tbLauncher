// What the shipped IDE's WEBPAGE panel does (plan/CONTRACT-45-draft.md (removed; in git), "The probe, before the build"): the steps of
// jobs/webpage-panel-probe.job.json. Each starts the shipped IDE of BETA TB_BETA on a private desktop, from a copy of the
// install under TEMP, with an APPDATA of its own, the docs tools' IDE_FLAGS and a web server of its own on 127.0.0.1. Its
// browsers resolve no other host, so that the panel's first address, https://www.google.com, is never reached.
//
//   start   the panel closed: whether there is a second WebView2, what it shows, and what its address box was told
//   moves   what the page sends, and where the second WebView2's window is, when the panel is shown, dragged, closed and
//           shown again
//   site    what the site in the panel may do: the user agent, the host object, another origin's answer, a permission
//           (and the same in the IDE's page), an alert, a link that opens a window, and F5 posted to its window
//   cover   a menu over the panel: when the screenshot is asked for, answered, and the window hidden, five times
//
// A download is not tried: it would go to the user's own Downloads folder.
// A step passes when it has its answers, whatever they are: the findings are its log, one JSON object a line.
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { docsUrl, requireDocs } from "../../tools/docs-root.mjs";

const [step] = process.argv.slice(2);
requireDocs();
const docs = docsUrl("scripts", "lib/");
const { listIdes } = await import(`${docs}tb-install.mjs`);
const { makeIdeCopy } = await import(`${docs}tb-ide-copy.mjs`);
const { attach } = await import(`${docs}tb-cdp.mjs`);
const { attachIde, desktopWindows, launchIde, postWindowMessage, shutdownIdeAsync, sleep } = await import(
  `${docs}tb-ide.mjs`
);

const WM_KEYDOWN = 0x100;
const WM_KEYUP = 0x101;
const VK_F5 = 0x74;
const say = (what, o) => console.log(JSON.stringify({ what, ...o }));
const beta = process.env.TB_BETA;
const install = listIdes().find((i) => String(i.build) === beta);
if (!install) {
  console.error(`no install of BETA ${beta} on the Desktop`);
  process.exit(2);
}
const work = path.join(process.env.TEMP, `webpage-panel-${step}-${process.pid}`);
const exe = makeIdeCopy({ ide: install.exe, dest: path.join(work, "ide") });
const appdata = path.join(work, "appdata");
mkdirSync(appdata, { recursive: true });

// Asks `fn` every 100 ms until it answers something, or null after `ms`.
async function until(fn, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() >= end) return null;
    await sleep(100);
  }
}

const hits = [];
const serve = (name, body) =>
  new Promise((resolve) => {
    const s = createServer((req, res) => {
      hits.push({ server: name, url: req.url, ua: req.headers["user-agent"], at: Date.now() });
      if (req.url === "/moved") {
        res.writeHead(302, { location: "/second" });
        res.end();
        return;
      }
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(body(req.url));
    });
    s.listen(0, "127.0.0.1", () => resolve(s));
  });
const page = (url) =>
  `<!doctype html><title>site ${url}</title><body style="margin:0;background:#8cf">` +
  `<a id="blank" href="/popup" target="_blank" style="display:block;height:60px">a link</a><p>${url}</p>`;
const site = await serve("site", page);
const other = await serve("other", () => "other origin");
const siteUrl = `http://127.0.0.1:${site.address().port}/`;
const otherUrl = `http://127.0.0.1:${other.address().port}/`;
const siteHits = () => hits.filter((h) => h.server === "site" && h.url !== "/favicon.ico");

let run;
let c;

const masked = (url) => url.replace(/(\{|%7B)[0-9A-F-]+(\}|%7D)/i, "{key}").replace(/:\d+/, ":<port>");
const targets = async () => (await fetch(`http://127.0.0.1:${run.port}/json/list`)).json();
// the WebView2 controls' windows, the IDE page's and the panel's, in the order Windows lists them: the topmost first
const controls = async () =>
  (await desktopWindows(run.desktop, { children: true })).filter((w) => w.class === "ThunderWebViewControl");
const size = (w) => [w.rect[2] - w.rect[0], w.rect[3] - w.rect[1]];
// the panel's window: its rectangle in the IDE page's window, in physical pixels. The page's window is the larger one
async function panelWindow() {
  const all = (await controls()).sort((a, b) => size(b)[0] * size(b)[1] - size(a)[0] * size(a)[1]);
  const [main, panel] = all;
  if (!panel) return null;
  const [x, y] = main.rect;
  const r = panel.rect;
  return { visible: panel.visible, rect: [r[0] - x, r[1] - y, r[2] - r[0], r[3] - r[1]], dpi: panel.dpi, hwnd: panel.hwnd };
}
// where the page says the panel's body is, one pixel in
const body = () =>
  c.evaluate(`(() => { const r = webpagePanel.webpagePanelInner.getBoundingClientRect();
    return [r.left + 1, r.top + 1, r.width - 2, r.height - 2]; })()`);
const box = () => c.evaluate("webpagePanel.webpagePanelHeaderUrl.value");
const command = (name) => c.evaluate(`void executeIdeCommand(${JSON.stringify(name)})`);

// from here on, every panel member the page calls, and each message the host posts, in window.__calls
const spy = () =>
  c.evaluate(`(() => {
    window.__calls = [];
    const note = (name, args) => __calls.push({ t: Math.round(performance.now()), name, args });
    const real = hostAppObject;
    hostAppObject = new Proxy(function () {}, { get: (_, k) => {
      if (typeof k !== "string" || k === "then") return undefined;
      return (...a) => { if (/AdditionalWebview2/.test(k)) note(k, a); return real[k](...a); };
    } });
    chrome.webview.addEventListener("message", (e) => {
      if (typeof e.data === "string" && /^(URL-CHANGE|SCREENSHOT):/.test(e.data))
        note(e.data.slice(0, 60), e.data.length);
    });
    return true; })()`);
const calls = () => c.evaluate("__calls.splice(0)");

// what covers the panel, as the page's own checkObscured reads it
const covers = () =>
  c.evaluate(`(() => { const r = webpagePanel._this.sectionHeader.sectionRoot.getBoundingClientRect();
    const on = (e) => !!e && overlaps(r, e.getBoundingClientRect());
    return { obscured: webpagePanel.floatingObscured, menu: [contextMenu.style.visibility, on(contextMenu)],
      hover: on(monacoHoverWidgetDiv), dialogs: modalDialogs.filter(on).length,
      messages: [msgBox1, msgBox2, msgBox3].map((m) => (m && m.style.display !== "none" && on(m) ? m.innerText.slice(0, 80) : "")),
      floating: floatingBuiltinToolwindows.length }; })()`);

// the local site in the panel, shown: its DevTools connection
async function show(url = siteUrl) {
  await c.evaluate(`liveWebpanelSettings = { zoom: 1, url: ${JSON.stringify(url)}, mobileMode: false }`);
  await command("tbWebpage_ShowPanel");
  if (!(await until(async () => (await body())[2] > 0, 5000))) throw new Error("the panel did not appear");
  // an address sent before the second WebView2 is ready may be lost: it is sent again until the site is there
  let p = null;
  for (let i = 1; i <= 4 && !p; i++) {
    await c.evaluate("webpagePanel.syncSettings()");
    p = await until(() => attach(run.port, siteUrl).catch(() => null), 4000);
    if (!p || i > 1) say(`address sent ${i} time(s)`, { there: !!p, pages: (await targets()).map((t) => masked(t.url)), addressBox: masked(await box()), requests: siteHits().length });
  }
  if (!p) throw new Error("the panel never showed the site");
  await until(() => p.evaluate("document.readyState === 'complete'").catch(() => false), 10000);
  return p;
}

const steps = {
  async start() {
    const seen = await until(async () => {
      const t = (await targets()).filter((x) => x.type === "page" && !x.url.includes("main.htm"));
      return t.some((x) => x.url && x.url !== "about:blank") ? t : null;
    }, 15000);
    say("second WebView2", { pages: (seen ?? (await targets())).map((t) => ({ type: t.type, url: masked(t.url) })) });
    say("the panel", {
      inTheDocument: await c.evaluate("document.body.contains(webpagePanel.webpagePanelInner)"),
      addressBox: await box(),
      settings: await c.evaluate("JSON.stringify(liveWebpanelSettings)"),
    });
    for (const w of await controls()) say("control", { visible: w.visible, size: size(w), dpi: w.dpi });
  },

  async moves() {
    await spy();
    const p = await show();
    await sleep(500);
    say("shown", { calls: await calls(), body: await body(), window: await panelWindow() });
    const head = await c.evaluate(`(() => { const r = webpagePanel._this.sectionHeader.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    const mouse = (type, x, y) =>
      c.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
    await mouse("mousePressed", ...head);
    for (let i = 1; i <= 10; i++) {
      await sleep(50);
      await mouse("mouseMoved", head[0] + 12 * i, head[1] + 8 * i);
    }
    await mouse("mouseReleased", head[0] + 120, head[1] + 80);
    await sleep(500);
    const moved = await calls();
    const count = (n) => moved.filter((x) => x.name.includes(n)).length;
    say("dragged", { moves: 10, positions: count("Pos"), visibility: count("Visibility"), shots: count("Screenshot"), last: moved.at(-1) });
    say("dragged, then", { body: await body(), window: await panelWindow() });
    const before = siteHits().length;
    await command("tbWebpage_HidePanel");
    await sleep(1000);
    say("closed", { calls: await calls(), window: await panelWindow() });
    await command("tbWebpage_ShowPanel");
    await sleep(1000);
    say("shown again", { calls: await calls(), body: await body(), window: await panelWindow(), requests: siteHits().length - before });
    await c.evaluate(`hostAppObject.SetAdditionalWebview2Url(${JSON.stringify(`${siteUrl}moved`)})`);
    await sleep(1500);
    say("a redirect", { calls: await calls(), addressBox: masked(await box()) });
    await p.evaluate("void history.pushState(null, '', '/by-script')");
    await sleep(1000);
    say("an address changed by script", { calls: await calls(), addressBox: masked(await box()) });
    await calls();
    await command("tbWebpage_ToggleMobileMode");
    const mark = siteHits().length;
    await sleep(1500);
    say("mobile mode", { calls: await calls(), requests: siteHits().slice(mark).map((h) => ({ url: h.url, ua: h.ua })) });
    const focus = await c.evaluate(
      "(() => { try { executeIdeCommand('tbWebpage_FocusPanel'); return 'ok'; } catch (e) { return String(e); } })()",
    );
    say("tbWebpage_FocusPanel", { result: focus });
    p.close();
  },

  async site() {
    const p = await show();
    const ask = (js) => p.evaluate(js, { awaitPromise: true, timeout: 8000 }).catch((e) => `no answer: ${e.message}`);
    const within = (js) =>
      `Promise.race([Promise.resolve().then(() => ${js}).then((v) => "answer: " + v, (e) => "refused: " + (e && e.message || e)),
        new Promise((r) => setTimeout(() => r("nothing in 5 s"), 5000))])`;
    say("user agent", { sent: siteHits().at(-1)?.ua });
    say("host object", {
      hostObjects: await ask("typeof (window.chrome && chrome.webview && chrome.webview.hostObjects)"),
      call: await ask(within("chrome.webview.hostObjects.hostAppObject.GetOSTextScaleFactor()")),
    });
    say("another origin", { read: await ask(within(`fetch(${JSON.stringify(otherUrl)}).then((r) => r.text())`)) });
    const permission = within("Notification.requestPermission()");
    say("permission, the panel", { before: await ask("Notification.permission"), after: await ask(permission) });
    say("permission, the IDE's page", {
      before: await c.evaluate("Notification.permission"),
      after: await c.evaluate(permission, { awaitPromise: true, timeout: 8000 }).catch((e) => `no answer: ${e.message}`),
    });

    const tops = async () => (await desktopWindows(run.desktop)).filter((w) => w.visible);
    const had = new Set((await tops()).map((w) => w.hwnd));
    const r = await p.evaluate(`(() => { const r = document.getElementById("blank").getBoundingClientRect();
      return [r.left + 20, r.top + 20]; })()`);
    for (const type of ["mousePressed", "mouseReleased"])
      await p.send("Input.dispatchMouseEvent", { type, x: r[0], y: r[1], button: "left", clickCount: 1 });
    await sleep(2500);
    say("a link that opens a window", {
      windows: (await tops()).filter((w) => !had.has(w.hwnd)).map((w) => ({ class: w.class, title: w.title, size: size(w) })),
      requested: siteHits().some((h) => h.url === "/popup"),
      pages: (await targets()).filter((t) => t.type === "page").map((t) => masked(t.url)),
    });

    // a key posted to the windows of the panel's browser: whether the page hears it, and whether F5 loads it again
    await p.evaluate("window.__keys = []; addEventListener('keydown', (e) => __keys.push(e.key), true)");
    const all = await desktopWindows(run.desktop, { children: true });
    const at = (await controls()).sort((a, b) => size(a)[0] * size(a)[1] - size(b)[0] * size(b)[1])[0];
    const inside = all.filter((w) => w.class.startsWith("Chrome_") && w.depth > 0 && String(w.rect) === String(at.rect));
    say("the panel's windows", { classes: inside.map((w) => w.class) });
    for (const [name, vk] of [["A", 0x41], ["F5", VK_F5]]) {
      const mark = siteHits().length;
      for (const w of inside) {
        await postWindowMessage(run.desktop, w.hwnd, WM_KEYDOWN, vk, 1);
        await postWindowMessage(run.desktop, w.hwnd, WM_KEYUP, vk, 1);
      }
      await sleep(1500);
      say(`key ${name}`, { heard: await ask("JSON.stringify(window.__keys ?? 'the page is new')"), requests: siteHits().length - mark });
    }

    let opened = null;
    p.on((m) => {
      if (m.method === "Page.javascriptDialogOpening") opened = m.params;
    });
    await p.send("Page.enable");
    await p.evaluate("void setTimeout(() => alert('from the site'), 0)");
    await until(() => opened, 5000);
    say("alert", { opened: !!opened, theBrowserShowsIt: opened?.hasBrowserHandler });
    if (opened) await p.send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
    p.close();
  },

  async cover() {
    const p = await show();
    await spy();
    const clear = await until(async () => !(await covers()).obscured, 20000);
    say("before the first menu", { clear: !!clear, covers: await covers() });
    await calls();
    for (let i = 1; i <= 5; i++) {
      const t = await c.evaluate(`(() => { const r = webpagePanel.webpagePanelInner.getBoundingClientRect();
        const t = Math.round(performance.now());
        showContextMenuNew("WebpageOptionsMenu", undefined, r.left + 20, r.top + 20,
          [{ name: "Use Mobile Mode", action: "tbWebpage_ToggleMobileMode", iconClass: "noTickIcon" }]);
        return t; })()`);
      const hidden = await until(async () => {
        const list = await c.evaluate("__calls");
        return list.find((x) => x.name.includes("Visibility") && x.args[0] === false);
      }, 5000);
      await sleep(200);
      const list = await calls();
      const after = (re) => {
        const x = list.find((y) => re.test(y.name));
        return x ? x.t - t : null;
      };
      say(`menu ${i}`, {
        asked: after(/AskFor/),
        answered: after(/^SCREENSHOT/),
        hidden: hidden ? hidden.t - t : null,
        answer: list.find((x) => x.name.startsWith("SCREENSHOT"))?.name.slice(0, 40),
        window: (await panelWindow())?.visible,
        background: await c.evaluate("webpagePanel.webpagePanelInner.style.backgroundImage.length"),
      });
      await c.evaluate("hideContextMenu()");
      await until(async () => (await panelWindow())?.visible, 3000);
      say(`menu ${i} closed`, {
        calls: (await calls()).map((x) => [x.name, x.args]),
        window: (await panelWindow())?.visible,
        covers: await covers(),
      });
    }
    p.close();
  },
};

let code = 0;
try {
  if (!steps[step]) throw new Error(`no step ${step}`);
  run = await launchIde({
    exe,
    env: { APPDATA: appdata },
    browserArgs: '--host-resolver-rules="MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost"',
  });
  say("started", { pid: run.pid, port: !!run.port });
  c = await attachIde(run.port);
  if (!c) throw new Error("the IDE's page never came");
  const ready = "typeof webpagePanel !== 'undefined' && !!webpagePanel && !!hostAppObject";
  if (!(await until(() => c.evaluate(ready).catch(() => false), 30000))) throw new Error("the page made no panel");
  await steps[step]();
  c.close();
} catch (e) {
  console.error(e.stack ?? String(e));
  code = 1;
} finally {
  if (run) await shutdownIdeAsync(run);
  site.close();
  other.close();
}
process.exit(code);
