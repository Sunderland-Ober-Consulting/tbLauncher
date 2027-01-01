// What the plan of the private clipboard, the network and the shell is to rest on (plan/PLAN-outside.md).
//
//   TB_BETA=<n> LR_WV_OUT=<folder> node experiments/outside-facts/facts.mjs <clipboard|frame|network|attach|proxy|quiet>-<32|64>[-<name>] <tblaunch.exe>
//
// clipboard: by which ways the IDE copies and pastes, and whether each can be turned to a store of our own with the system's clipboard left
// alone. It runs on a window station of its own (station.py), since a private desktop shares the user's clipboard.
// frame: whether a page in a frame, and the web panel, reach that clipboard, and whether a script in each document stops them.
// network: which requests of the page, its frames and workers a hold on the DevTools domain Fetch sees and stops, and which connections
// the IDE's processes make by themselves. Every request asked for goes to servers of this script's on 127.0.0.1; the page's own servers
// are failed before they are asked.
// attach: the same hold put on the page's frames and workers too. proxy: the same requests with the browser given a proxy of this script's, which
// sends nothing on but to 127.0.0.1, and nothing at all in the second round.
// Exit 0 when every step was taken, whatever the facts are.
import { execFile, spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsImport } from "../../tools/docs-root.mjs";
import { COPIER_ARGS, copierPage, pressInPanel } from "./copier.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const die = (text) => { console.log(`facts: FAILED: ${text}`); process.exit(1); };
const [unit, exeArg] = process.argv.slice(2);
const m = /^(clipboard|frame|network|attach|proxy|quiet)-(32|64)(-[0-9]+)?$/.exec(unit || "");
if (!m || !exeArg) die("usage: facts.mjs <clipboard|frame|network|attach|proxy|quiet>-<32|64> <tblaunch.exe>");
if (!process.env.LR_WV_OUT || !process.env.TB_BETA) die("LR_WV_OUT or TB_BETA is not set");
const exe = path.resolve(exeArg);
const work = path.join(path.resolve(process.env.LR_WV_OUT), `${unit}-work`);
if (existsSync(work)) die(`${work} exists: the job's prepare empties LR_WV_OUT first`);
const out = path.join(work, "script-out");
for (const d of ["script-out", "appdata", "temp", "udf"]) mkdirSync(path.join(work, d), { recursive: true });
const install = (await docsImport("scripts/lib/tb-install.mjs")).listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install) die(`no install of BETA ${process.env.TB_BETA} on the Desktop`);
const tidy = (v) => String(v).replaceAll("\\\\", "\\").split(work + "\\").join("<work>\\").split(process.env.USERPROFILE || "\0").join("%USERPROFILE%");

const tree = path.join(work, "src");
cpSync(path.join(root, "projects", "debugger-facts", "src"), tree, { recursive: true });
const project = path.join(work, "DebuggerFacts.twinproj");
const packed = spawnSync(exe, ["import", project, tree], { encoding: "utf8", windowsHide: true });
if (packed.status !== 0) die(`tblaunch import exited ${packed.status}: ${(packed.stdout || "") + (packed.stderr || "")}`);

// ---- two servers of our own: what reaches them
const hits = [];
function server(name) {
  const s = http.createServer((req, res) => {
    hits.push(`${name} ${req.method} ${req.url}`);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");
    if (req.url.startsWith("/redirect")) { res.writeHead(302, { Location: `http://127.0.0.1:${ports.b}/redirected` }); return res.end(); }
    if (req.url.startsWith("/copier")) {
      res.writeHead(200, { "Content-Type": "text/html" });
      return res.end(copierPage(req.url));
    }
    if (req.url.startsWith("/frame")) {
      res.writeHead(200, { "Content-Type": "text/html" });
      return res.end(`<body>frame<script>fetch('http://127.0.0.1:${ports.b}/from-frame').then(()=>parent.postMessage('frame fetch ok','*'),()=>parent.postMessage('frame fetch failed','*'));const w=new WebSocket('ws://127.0.0.1:${ports.b}/ws-from-frame');w.onopen=()=>parent.postMessage('frame ws open','*');w.onerror=()=>parent.postMessage('frame ws failed','*');</script>`);
    }
    res.writeHead(200, { "Content-Type": req.url.endsWith(".js") ? "text/javascript" : "text/plain" });
    res.end(req.url.endsWith(".js") ? "window.__scriptRan = true;" : "ok");
  });
  s.on("upgrade", (req, socket) => {
    hits.push(`${name} UPGRADE ${req.url}`);
    const key = createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
    socket.on("error", () => {});
  });
  let taken = 0;
  s.on("connection", () => { taken++; });
  return new Promise((ok) => s.listen(0, "127.0.0.1", () => ok({ s, port: s.address().port, connections: () => taken })));
}
const [a, b] = [await server("a"), await server("b")];
const ports = { a: a.port, b: b.port };
// the script asks for what has reached the servers by a request that the hold lets through
const proxied = [];
let onward = true;
const hitsServer = http.createServer((req, res) => {
  if (req.url === "/stop") onward = false;
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.end(JSON.stringify({ hits: hits.splice(0), proxied: proxied.splice(0), connections: [a.connections(), b.connections()] }));
});
// the proxy: a plain request comes with its whole address, a secure one and a WebSocket as CONNECT host:port
const proxy = http.createServer((req, res) => {
  proxied.push(`${req.method} ${req.url}`);
  if (!onward || !/^http:\/\/127\.0\.0\.1:/.test(req.url)) return req.socket.destroy();
  const u = new URL(req.url);
  const on = http.request({ host: "127.0.0.1", port: u.port, path: u.pathname + u.search, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  on.on("error", () => res.destroy());
  req.pipe(on);
});
proxy.on("connect", (req, socket, head) => {
  proxied.push(`CONNECT ${req.url}`);
  socket.on("error", () => {});
  const at = /^127\.0\.0\.1:(\d+)$/.exec(req.url);
  if (!onward || !at) return socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
  const on = net.connect(Number(at[1]), "127.0.0.1", () => { socket.write("HTTP/1.1 200 OK\r\n\r\n"); on.write(head); on.pipe(socket); socket.pipe(on); });
  on.on("error", () => socket.destroy());
});
await new Promise((ok) => proxy.listen(0, "127.0.0.1", ok));
await new Promise((ok) => hitsServer.listen(0, "127.0.0.1", ok));
writeFileSync(path.join(work, "params.json"), JSON.stringify({ case: m[1], ports, hits: hitsServer.address().port }));

const env = { ...process.env, APPDATA: path.join(work, "appdata"), TEMP: path.join(work, "temp"), TMP: path.join(work, "temp") };
delete env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS;
// the IDE's page and its compilers are at localhost, and are left out
if (m[1] === "proxy") env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = `--proxy-server=http://127.0.0.1:${proxy.address().port} --proxy-bypass-list=<-loopback>;localhost`;
// quiet: with what keeps the browser engine from connecting for itself. The last --disable-features wins, so tblaunch's own is in it
if (m[1] === "quiet") env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = `--proxy-server=http://127.0.0.1:${proxy.address().port} --proxy-bypass-list=<-loopback>;localhost --disable-background-networking --disable-component-update --disable-domain-reliability --disable-features=msEnhancedTrackingPreventionEnabled,DnsOverHttps,DnsOverHttpsUpgrade,AsyncDns`;
// frame: the blocker in every document of the IDE's WebView2, and a debugging port by which the web panel is pressed in (copier.mjs)
const BLOCKER = `if (/block/.test(location.search)) { for (const t of ['copy', 'cut', 'paste']) window.addEventListener(t, (e) => { e.preventDefault(); e.stopImmediatePropagation(); }, true); for (const k of ['read', 'readText', 'write', 'writeText']) try { navigator.clipboard[k] = () => Promise.reject(new DOMException('no clipboard here', 'NotAllowedError')); } catch {} }`;
if (m[1] === "frame") {
  writeFileSync(path.join(work, "blocker.js"), BLOCKER);
  env.TBLAUNCH_TEST_PAGE_SCRIPT = path.join(work, "blocker.js");
  env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = COPIER_ARGS;
}
delete env.WEBVIEW2_USER_DATA_FOLDER;
const args = ["ide", project, "--ide", install.exe, "--script", path.join(here, "facts.js"), "--out", out, "--read", work, "--settings", "tbide-test", "--no-save", "--default-settings", "--answer-dialogs",
  "--udf", path.join(work, "udf"), "--log", path.join(work, "ide.log"), "--exit-after", "70"];

// ---- the connections of the IDE's processes to other machines
const remote = new Map();
async function connections(pid, ended) {
  const ps = (script) => new Promise((ok) => execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", windowsHide: true }, (e, o) => ok(o || "")));
  while (!ended()) {
    const text = await ps(`$all = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name; $in = @{${pid}=1}; for ($i=0; $i -lt 6; $i++) { foreach ($p in $all) { if ($in[[int]$p.ParentProcessId]) { $in[[int]$p.ProcessId]=1 } } }; $names=@{}; foreach ($p in $all) { $names[[int]$p.ProcessId]=$p.Name }; Get-NetTCPConnection -ErrorAction SilentlyContinue | Where-Object { $in[[int]$_.OwningProcess] -and $_.RemoteAddress -notmatch '^(127\\.|::1|0\\.0\\.0\\.0|::$)' } | ForEach-Object { $names[[int]$_.OwningProcess] + ' ' + $_.RemoteAddress + ':' + $_.RemotePort + ' ' + $_.State }`);
    for (const l of text.split(/\r?\n/).filter(Boolean)) remote.set(l, (remote.get(l) ?? 0) + 1);
    await new Promise((ok) => setTimeout(ok, 300));
  }
}

let text = "";
if (m[1] === "clipboard" || m[1] === "frame") {
  let gone = false;
  if (m[1] === "frame") pressInPanel(path.join(work, "udf", "webpanel"), () => gone, BLOCKER).catch((e) => console.log(`facts: the panel was not pressed in: ${e?.message ?? e}`));
  text = await new Promise((done) => {
    const c = spawn(process.env.PYTHON || "python", ["-X", "utf8", path.join(here, "station.py"), "85", exe, ...args], { env, windowsHide: true });
    let t = "";
    c.stdout.on("data", (d) => (t += d));
    c.stderr.on("data", (d) => (t += d));
    c.on("close", (code) => { gone = true; done(t + `\nexit ${code}`); });
  });
} else {
  const { launchOnDesktop } = await docsImport("scripts/lib/tb-ide.mjs");
  const run = await launchOnDesktop({ exe, args, tag: "tblaunch-outside", env, dialogs: "close", stdout: path.join(work, "stdout.txt"), stderr: path.join(work, "stderr.txt") });
  let over = false;
  const code = run.exited.then((c) => { over = true; return c; });
  const watch = connections(run.pid, () => over);
  const t = setTimeout(() => run.launcher.kill(), 85000);
  text = `exit ${await code}`;
  clearTimeout(t);
  await watch;
}
for (const s of [a.s, b.s, hitsServer, proxy]) { s.close(); s.closeAllConnections(); }
console.log(tidy(text.trim()));
if (m[1] === "proxy" || m[1] === "quiet") console.log(`fact: what reached the proxy and was told in no step: ${JSON.stringify(proxied)}`);
const file = path.join(out, "results.json");
if (!existsSync(file)) {
  for (const f of ["ide.log", "stderr.txt"]) if (existsSync(path.join(work, f))) console.log(tidy(readFileSync(path.join(work, f), "utf8").slice(-2500)));
  die("the script wrote no results.json");
}
const r = JSON.parse(readFileSync(file, "utf8"));
for (const f of r.facts) console.log(tidy(`fact: ${f.name}: ${JSON.stringify(f.got)}`));
if (m[1] !== "clipboard" && m[1] !== "frame") console.log(tidy(`fact: connections to other machines, seen in so many looks: ${JSON.stringify([...remote])}`));
if (r.failed) die(`the script failed: ${r.failed}`);
process.exit(0);
