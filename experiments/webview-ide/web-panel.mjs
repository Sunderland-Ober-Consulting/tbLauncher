// Contract 45's checks: the WEBPAGE panel of `tblaunch ide` (src/launcher/Sources/Ide/WebPanel.twin). tblaunch is the
// twinBASIC.exe of a copy of BETA TB_BETA's install under TEMP, on a private tbbroker desktop, and writes no IDE state.
// The sites are this script's own, on 127.0.0.1: the browsers resolve no other host.
//
//   TB_BETA=<n> node experiments/webview-ide/web-panel.mjs <step> <exe>
//
//   panel    closed: no second browser. Opened: the site, its user agent, place, zoom, isolation, Back, Forward, Reload,
//            a redirect, mobile mode, a menu over it, closing and opening, and its browser killed
//   shots    a menu over the panel when the capture fails, and when it gives no result
//   shared   both WebView2s in one profile, as the docs tools' WEBVIEW2_USER_DATA_FOLDER puts them
//
// Exit 0 every case as it should be, 1 not, 2 a mistake in the command line.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { docsUrl, requireDocs } from "../../tools/docs-root.mjs";

requireDocs();
const docs = docsUrl("scripts", "lib/");
const { listIdes } = await import(`${docs}tb-install.mjs`);
const { makeIdeCopy } = await import(`${docs}tb-ide-copy.mjs`);
const { attach } = await import(`${docs}tb-cdp.mjs`);
const { attachIde, desktopWindows, IDE_FLAGS, killTree, launchIde, launchOnDesktop, leaseSlot, shutdownIdeAsync, sleep } =
  await import(`${docs}tb-ide.mjs`);

const LIMIT = 30000;
const [step, given] = process.argv.slice(2);
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!given || !["panel", "shots", "shared"].includes(step) || !install) {
  console.error("usage: TB_BETA=<n> node web-panel.mjs panel|shots|shared <exe>");
  process.exit(2);
}
const work = mkdtempSync(path.join(process.env.TEMP, "web-panel-"));
const exe = makeIdeCopy({ ide: install.exe, dest: path.join(work, "ide") });
copyFileSync(path.resolve(given), exe);

const until = async (fn, ms = LIMIT) => {
  for (const end = Date.now() + ms; ; await sleep(50)) {
    const v = await fn();
    if (v || Date.now() >= end) return v;
  }
};
let bad = 0;
const check = (name, ok, seen) => {
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: ${JSON.stringify(seen)}`}`);
};

const serve = (answer) =>
  new Promise((resolve) => {
    const s = createServer(answer);
    s.listen(0, "127.0.0.1", () => resolve(s));
  });
const RULES = '--host-resolver-rules="MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost"';

// One IDE with a site of its own: `shared` as the docs tools start one, else with its two profiles under `--udf`
async function start(name, { shared = false, env = {} } = {}) {
  const at = path.join(work, name);
  const udf = path.join(at, "udf");
  const appdata = path.join(at, "appdata");
  mkdirSync(appdata, { recursive: true });
  const log = path.join(at, "ide.log");
  const hits = [];
  const site = await serve((req, res) => {
    if (req.url !== "/favicon.ico") hits.push({ url: req.url, ua: req.headers["user-agent"] });
    if (req.url === "/moved") return res.writeHead(302, { location: "/second" }).end();
    res.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
    res.end(`<!doctype html><title>${req.url}</title><body style="background:linear-gradient(#8cf,#f84)"><p>${req.url}</p>`);
  });
  const other = await serve((_req, res) => res.end("other origin"));
  const port = (folder) => {
    const f = path.join(folder, "EBWebView", "DevToolsActivePort");
    return existsSync(f) ? Number(readFileSync(f, "utf8").split("\n")[0]) : 0;
  };
  let run;
  let desktop;
  let end;
  if (shared) {
    run = await launchIde({ exe, flags: [...IDE_FLAGS, "--log", log], env: { APPDATA: appdata, ...env }, browserArgs: RULES });
    desktop = run.desktop;
    end = () => shutdownIdeAsync(run);
  } else {
    const slot = await leaseSlot({ tag: `web-panel ${name}` });
    desktop = slot.desktop;
    const full = {
      ...process.env,
      APPDATA: appdata,
      TB_ADDIN_TEST: "1",
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=0 --remote-allow-origins=* ${RULES}`,
      WEBVIEW2_USER_DATA_FOLDER: undefined,
      ...env,
    };
    const args = [...IDE_FLAGS, "--default-settings", "--udf", udf, "--log", log];
    const r = await launchOnDesktop({ exe, args, desktop, env: full });
    end = async () => {
      r.launcher.kill();
      await Promise.race([r.exited, sleep(5000)]);
      await slot.release();
    };
  }
  const o = { hits, udf, log: () => (existsSync(log) ? readFileSync(log, "utf8") : ""), panelPort: () => port(path.join(udf, "webpanel")) };
  o.url = `http://127.0.0.1:${site.address().port}/`;
  o.other = `http://127.0.0.1:${other.address().port}/`;
  o.end = async () => {
    o.c?.close();
    await end();
    for (const s of [site, other]) {
      s.closeAllConnections();
      s.close();
    }
  };
  try {
    const main = shared ? run.port : await until(() => port(udf));
    o.c = await attachIde(main);
    if (!o.c) throw new Error("the IDE's page never came");
    const there = "typeof webpagePanel !== 'undefined' && !!webpagePanel && !!hostAppObject";
    if (!(await until(() => o.c.evaluate(there).catch(() => false)))) throw new Error("the page made no panel");
    o.main = main;
  } catch (e) {
    await o.end();
    throw e;
  }
  // The IDE's own dialogs after a start cover the panel, whenever they come: here the page does not count them. (Taking
  // one away as soon as it is there meets a race of the page's: its 50 ms timer hides the site though nothing covers it.)
  await o.c.evaluate(`void (webpagePanel.checkObscured = function () {
    const all = modalDialogs;
    modalDialogs = [];
    try { _webpagePanel.prototype.checkObscured.call(this); } finally { modalDialogs = all; }
  })`);
  o.command = (n) => o.c.evaluate(`void executeIdeCommand(${JSON.stringify(n)})`);
  o.box = () => o.c.evaluate("webpagePanel.webpagePanelHeaderUrl.value");
  // the panel's window in the IDE page's, and where the page's panel is, in physical pixels
  o.window = async () => {
    const area = (w) => (w.rect[2] - w.rect[0]) * (w.rect[3] - w.rect[1]);
    const all = await desktopWindows(desktop, { children: true });
    const [main_, panel] = all.filter((w) => /WebViewControl/.test(w.class)).sort((a, b) => area(b) - area(a));
    if (!panel) return { visible: false, rect: [], classes: all.map((w) => `${w.depth} ${w.class} ${w.visible} ${w.rect}`) };
    const r = panel.rect;
    const [x, y] = main_.rect;
    return { visible: panel.visible, rect: [r[0] - x, r[1] - y, r[2] - r[0], r[3] - r[1]] };
  };
  o.body = () =>
    o.c.evaluate(`(() => { const r = webpagePanel.webpagePanelInner.getBoundingClientRect();
      return [r.left + 1, r.top + 1, r.width - 2, r.height - 2].map((v) => v * devicePixelRatio); })()`);
  o.placed = async () => {
    const [w, b] = [await o.window(), await o.body()];
    return { ok: !!w?.visible && w.rect.length === 4 && w.rect.every((v, i) => Math.abs(v - b[i]) <= 1), window: w, body: b };
  };
  o.settings = (more) =>
    o.c.evaluate(`void (liveWebpanelSettings = ${JSON.stringify({ zoom: 1, url: o.url, mobileMode: false, ...more })}, webpagePanel.syncSettings())`);
  o.page = (what = o.url) => until(() => attach(shared ? main_port(o) : o.panelPort(), what).catch(() => null), 15000);
  o.open = async () => {
    await o.settings();
    await o.command("tbWebpage_ShowPanel");
    return until(async () => (await o.placed()).ok && hits.length > 0, 15000);
  };
  o.menu = () =>
    o.c.evaluate(`(() => { const r = webpagePanel.webpagePanelInner.getBoundingClientRect(); window.__menuAt = performance.now();
      void showContextMenuNew("WebpageOptionsMenu", undefined, r.left + 20, r.top + 20, [{ name: "Use Mobile Mode", action: "tbWebpage_ToggleMobileMode", iconClass: "noTickIcon" }]); })()`);
  o.background = () => o.c.evaluate("webpagePanel.webpagePanelInner.style.backgroundImage.length");
  return o;
}
const main_port = (o) => o.main;

async function panel() {
  const o = await start("panel");
  try {
    const { c, hits } = o;
    await until(() => /AdditionalWebview2Url/.test(o.log()));
    await c.evaluate("hostAppObject.GetOSTextScaleFactor()", { awaitPromise: true });
    check("closed: no second browser", !existsSync(path.join(o.udf, "webpanel")) && !/web panel:/.test(o.log()), o.log().slice(-600));

    check("opened: the site, where the page's panel is", await o.open(), { ...(await o.placed()), hits, log: o.log().slice(-900) });
    check("the site is the first thing it loads, as Chrome on Windows", hits[0]?.url === "/" && / Chrome\/120\.0\.0\.0 /.test(hits[0].ua), hits);
    let p = await o.page();
    const ask = (js) =>
      p.evaluate(
        `Promise.race([Promise.resolve().then(() => ${js}).then((v) => "answer " + v, (e) => "refused " + e), new Promise((r) => setTimeout(r, 3000, "nothing"))])`,
        { awaitPromise: true },
      );
    const host = await ask("chrome.webview.hostObjects.hostAppObject.GetOSTextScaleFactor()");
    check("the site gets nothing from hostAppObject", !host.startsWith("answer"), host);
    const read = await ask(`fetch(${JSON.stringify(o.other)}).then((r) => r.text())`);
    check("the site cannot read another origin", read.startsWith("refused"), read);
    const mine = await c.evaluate(`fetch(${JSON.stringify(o.other)}).then((r) => r.text(), String)`, { awaitPromise: true });
    check("the IDE's page still can", mine === "other origin", mine);

    const wide = await p.evaluate("innerWidth");
    await c.evaluate(`void hostAppObject.SetAdditionalWebview2Zoom("0.5")`);
    check("zoom, as the page's text", await until(async () => Math.abs((await p.evaluate("innerWidth")) / wide - 2) < 0.02, 5000), wide);
    await c.evaluate(`void (webpagePanel._this.sectionHeader.panelDiv.style.width = "421px", webpagePanel._this.sectionHeader.panelDiv.style.left = "33px")`);
    check("it follows the panel's size", await until(async () => (await o.placed()).ok, 5000), await o.placed());

    const boxIs = (u) => until(async () => (await o.box()) === o.url + u, 5000);
    await c.evaluate(`void hostAppObject.SetAdditionalWebview2Url(${JSON.stringify(`${o.url}moved`)})`);
    check("the address box follows a redirect", await boxIs("second"), await o.box());
    await o.command("tbWebpage_GoBack");
    check("Back", await boxIs(""), await o.box());
    await o.command("tbWebpage_GoForward");
    check("Forward", await boxIs("second"), await o.box());
    const n = hits.length;
    await o.command("tbWebpage_Reload");
    check("Reload", await until(() => hits.length > n, 5000), hits);
    await o.command("tbWebpage_ToggleMobileMode");
    check("mobile mode", await until(() => / Mobile Safari/.test(hits.at(-1).ua), 5000), hits.at(-1));

    const picture = [];
    for (let i = 1; i <= 3; i++) {
      await o.menu();
      const hidden = await until(async () => !(await o.window()).visible, 8000);
      const size = await o.background();
      await c.evaluate("hideContextMenu()");
      const back = await until(async () => (await o.placed()).ok, 5000);
      picture.push({ hidden, size, back, after: await o.background() });
    }
    check("a menu over it: the picture, then the site again", picture.every((x) => x.hidden && x.size > 1000 && x.back && !x.after), picture);

    // what the page had sent has been answered when a later request's answer is here; then the count is final
    await until(async () => (await p.evaluate("document.readyState").catch(() => "")) === "complete", 5000);
    const before = hits.length;
    await o.command("tbWebpage_HidePanel");
    check("closed: hidden", await until(async () => !(await o.window()).visible, 5000), await o.window());
    await o.command("tbWebpage_ShowPanel");
    check("opened again: there, with no new request", (await until(async () => (await o.placed()).ok, 5000)) && hits.length === before, { ...(await o.placed()), before, hits });

    p.close();
    const pids = [...o.log().matchAll(/web panel: WebView2 ready, browser pid (\d+)/g)].map((m) => Number(m[1]));
    check("one second browser so far", pids.length === 1, pids);
    killTree(pids[0]);
    check("its browser killed: logged, hidden", (await until(() => /web panel: a WebView2 process failed \(the browser process exited\)/.test(o.log()), 10000)) && !(await o.window()).visible, o.log().slice(-900));
    await o.settings();
    check("the next address makes another", (await until(() => (o.log().match(/browser pid/g) ?? []).length >= 3 && hits.at(-1).url === "/", 15000)) && (await until(async () => (await o.placed()).ok, 5000)), { log: o.log().slice(-900), ...(await o.placed()) });
    check("the IDE's page is as it was", (await c.evaluate("1 + 1")) === 2);
  } finally {
    await o.end();
  }
}

async function shot(how, least, most) {
  const o = await start(`shot-${how}`, { env: { TBLAUNCH_TEST_PANEL_SHOT: how } });
  try {
    check(`${how}: opened`, await o.open(), await o.placed());
    const t = Date.now();
    await o.menu();
    const hidden = await until(async () => !(await o.window()).visible, most);
    const ms = Date.now() - t;
    const size = await o.background();
    check(`${how}: the menu shows over an empty panel`, hidden && ms >= least && size > 0 && size < 400, { hidden, ms, size, log: o.log().slice(-500) });
    await o.c.evaluate("hideContextMenu()");
    check(`${how}: then the site again`, await until(async () => (await o.placed()).ok, 5000), await o.placed());
  } finally {
    await o.end();
  }
}

async function shared() {
  const o = await start("shared", { shared: true });
  try {
    check("one profile: the site is there", await o.open(), { ...(await o.placed()), log: o.log().slice(-900) });
    const p = await o.page();
    check("one profile: the site is a target of the IDE's browser", !!p);
    p?.close();
  } finally {
    await o.end();
  }
}

try {
  if (step === "panel") await panel();
  else if (step === "shared") await shared();
  else await Promise.all([shot("fail", 0, 4000), shot("never", 4900, 12000)]);
} catch (e) {
  bad++;
  console.log(`FAIL ${e.stack ?? e}`);
}
console.log(bad ? `${bad} failed` : "all passed");
process.exit(bad ? 1 : 0);
