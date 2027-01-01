// A page that copies and pastes when it is pressed in, and says what came of each to its own server (/said/<text>, the last "<who>-done"),
// for a frame of the IDE's page and for its web panel: used by facts.mjs and experiments/automation/lifecycle-check.mjs.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// the browser's arguments of both WebView2s, with a debugging port that each writes into its own profile; the rest is tblaunch's own
export const COPIER_ARGS = "--remote-debugging-port=0 --disable-features=msEnhancedTrackingPreventionEnabled --disable-web-security";

export function copierPage(url) {
  const who = /who=(\w+)/.exec(url)[1];
  return `<body style="margin:0"><textarea id=t style="width:90%;height:150px">${who} words</textarea><script>const say=(s)=>fetch('/said/'+encodeURIComponent(s));let once=0;document.onclick=async()=>{if(once++)return;await new Promise((r)=>setTimeout(r,200));t.select();await say('execCommand '+document.execCommand('copy'));await navigator.clipboard.writeText('${who} api').then(()=>say('api written'),(e)=>say('api write refused '+e.name));await navigator.clipboard.readText().then((x)=>say('api read '+x),(e)=>say('api read refused '+e.name));t.value='';t.focus();await say('${who}-done')}</script>`;
}

// presses in each page that the web panel shows, once
export async function pressInPanel(profile, ended, script) {
  const portFile = path.join(profile, "EBWebView", "DevToolsActivePort");
  while (!ended() && !existsSync(portFile)) await new Promise((ok) => setTimeout(ok, 200));
  if (ended()) return;
  let page;
  while (!ended() && !page) {
    try { page = (await (await fetch(`http://127.0.0.1:${readFileSync(portFile, "utf8").split(/\r?\n/)[0]}/json`)).json()).find((t) => t.type === "page"); } catch {}
    if (!page) await new Promise((ok) => setTimeout(ok, 200));
  }
  if (!page) return;
  const s = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => { s.onopen = ok; s.onerror = no; });
  let id = 0;
  const call = (method, params = {}) => new Promise((ok) => { const n = ++id; const f = (e) => { const r = JSON.parse(e.data); if (r.id === n) { s.removeEventListener("message", f); ok(r.result ?? r); } }; s.addEventListener("message", f); s.send(JSON.stringify({ id: n, method, params })); });
  await call("Page.enable");
  if (script) await call("Page.addScriptToEvaluateOnNewDocument", { source: script });
  await call("Browser.grantPermissions", { permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  let last = "";
  while (!ended()) {
    const at = (await Promise.race([call("Runtime.evaluate", { expression: "document.readyState === 'complete' ? location.href : ''" }), new Promise((ok) => setTimeout(ok, 1000))]))?.result?.value;
    if (at && at.includes("/copier") && at !== last) {
      last = at;
      await new Promise((ok) => setTimeout(ok, 500));
      for (const type of ["mousePressed", "mouseReleased"]) await call("Input.dispatchMouseEvent", { type, x: 50, y: 50, button: "left", clickCount: 1 });
    }
    await new Promise((ok) => setTimeout(ok, 200));
  }
  s.close();
}
