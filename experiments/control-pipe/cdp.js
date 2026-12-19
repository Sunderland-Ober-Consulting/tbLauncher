// Run by cdp.mjs with tblaunch ide --script: what the docs repo's lanes ask of a DevTools port, asked in process, which is
// what `ide --control` will pass on. Each answer is a line of the log, {"what", "ok", ...}; the exit code is how many are no.
let bad = 0;
const say = (what, ok, o = {}) => {
  if (!ok) bad++;
  return tb.log(JSON.stringify({ what, ok, ...o }));
};
const within = (ms, p) => Promise.race([p, tb.sleep(ms).then(() => 'no answer')]);
const isCdp = (name) => ({ timeout: 5000, test: (m) => m.name === name });

// the compile's frames (binary ones come as base64), as watchCompiles (tb-wire.mjs) reads them: from before the page has made its sockets
for (const n of ['Network.webSocketCreated', 'Network.webSocketFrameReceived', 'Page.javascriptDialogOpening']) await tb.subscribe(n);
await tb.cdp('Page.enable');
await tb.cdp('Network.enable');
await tb.waitFor('settled', { since: 0, timeout: 60000 });
await tb.sleep(300);
const seen = tb.events(0).filter((m) => m.event === 'cdp');
const frames = seen.filter((m) => m.name === 'Network.webSocketFrameReceived').map((m) => m.params.response).map((r) => (r.opcode === 2 ? atob(r.payloadData) : r.payloadData));
await say('the page\'s socket frames arrive as events', frames.some((f) => f.includes('compilationStarted')) && frames.some((f) => f.includes('publishDiagnostics')), {
  sockets: seen.filter((m) => m.name === 'Network.webSocketCreated').length,
  frames: frames.length,
  started: frames.filter((f) => f.includes('compilationStarted')).length,
  published: frames.filter((f) => f.includes('publishDiagnostics')).length,
});

// the page's size, as the lanes fix it
await tb.cdp('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 0, mobile: false });
const size = await tb.evaluate('[innerWidth, innerHeight]');
await say('the page takes a size of its own', size[0] === 1600 && size[1] === 1000, { size });

// a page's box, answered by the client (attachIde does it)
for (const [call, accept, want] of [["confirm('q')", false, false], ["confirm('q')", true, true], ["alert('a')", true, null], ["prompt('p', 'd')", true, 'typed']]) {
  const since = tb.seq();
  await tb.evaluate(`window.__said = 'open'; setTimeout(() => { window.__said = ${call} ?? null; }, 0)`);
  const ev = await tb.waitFor('cdp', { since, ...isCdp('Page.javascriptDialogOpening') }).catch(() => null);
  let answered = null;
  let said = null;
  if (ev) {
    const t = performance.now();
    answered = await within(5000, tb.cdp('Page.handleJavaScriptDialog', { accept, promptText: 'typed' }).then(() => 'answered', (e) => e.message));
    said = await within(5000, tb.evaluate('window.__said'));
    await say(`${call}, answered ${accept}`, answered === 'answered' && said === want, { type: ev.params.type, answered, said, ms: Math.round(performance.now() - t) });
  } else {
    // nobody can answer it then: end here, before anything else waits for the page
    await say(`${call}: the box is an event`, false);
    tb.exit(90);
    await tb.sleep(60000);
  }
}

// a script the client puts in before the page's own, as installDefaultsHook does
await tb.cdp('Page.addScriptToEvaluateOnNewDocument', { source: "window.__early = document.readyState + ' ' + typeof hostAppObject + ' ' + (typeof context)" });
await tb.cdp('Page.reload');
const early = await tb.waitFor('*', { timeout: 1 }).catch(() => null).then(async () => {
  for (let i = 0; i < 100; i++) {
    const v = await within(2000, tb.evaluate('window.__early').catch(() => null));
    if (v && v !== 'no answer') return v;
    await tb.sleep(100);
  }
  return null;
});
await say('a script runs before the page\'s own', early?.startsWith('loading') && early.endsWith('undefined'), { early });
tb.exit(bad);
