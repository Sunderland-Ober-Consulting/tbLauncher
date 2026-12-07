// Stage 5's first probe of the runner (plan/PLAN-webview-ide.md section 21): run as
//   node experiments/webview-ide/run-tbide.mjs <run> --secs 60 --tblaunch <exe> -- --script <abs path of this file> --out <abs dir>
// It logs what it measures (each a "script:" line in tbide.log) and ends with exit code 7 when every check held,
// else 1 (a check threw).
const ms = (t0) => Date.now() - t0;
await tb.log('runner started, out', tb.out);

// the page is never shown: are its own timers slowed? and the host's sleep
let t0 = Date.now();
await tb.sleep(150);
const hostSleep = ms(t0);
t0 = Date.now();
await new Promise((done) => setTimeout(done, 150));
const ownTimer = ms(t0);
await tb.log(`sleep 150: host ${hostSleep} ms, the page's setTimeout ${ownTimer} ms; the page is ${document.visibilityState}`);

// cdp on the IDE's page: wait for its scale class, as shoot_docs's fixPageSize does
t0 = Date.now();
const scale = await tb.poll(() => tb.evaluate("document.body?.className.match(/\\bscale\\d+\\b/)?.[0] ?? null"), { timeout: 60000, interval: 100 });
await tb.log(`IDE page scale ${scale} after ${ms(t0)} ms`);
if (scale !== 'scale100') throw new Error('the IDE page is at ' + scale);
const two = await tb.evaluate('1 + 1');
if (two !== 2) throw new Error('1 + 1 gave ' + two);
const dpr = await tb.evaluate('devicePixelRatio');
await tb.log('the IDE page: devicePixelRatio', dpr, 'size', await tb.evaluate('[innerWidth, innerHeight]'));

// a protocol error is a rejection with the protocol's message
let refused = null;
try {
  await tb.cdp('No.suchMethod', {});
} catch (e) {
  refused = e.message;
}
await tb.log('No.suchMethod:', refused);
if (!refused) throw new Error('No.suchMethod did not fail');

// a protocol event: Page.enable, then a frame navigated? Use Runtime.consoleAPICalled from the IDE page instead
await tb.cdp('Runtime.enable');
await tb.subscribe('Runtime.consoleAPICalled');
const since = tb.seq();
await tb.evaluate("console.log('from the IDE page')");
const ev = await tb.waitFor('cdp', { since, timeout: 5000, test: (m) => m.name === 'Runtime.consoleAPICalled' });
await tb.log('event', ev.name, ev.params.args[0].value);

// files
const w = await tb.writeFile('probe/hello.txt', 'hi \u00e9\u4e2d');
const back = await tb.readFile(w);
if (back !== 'hi \u00e9\u4e2d') throw new Error('read back ' + JSON.stringify(back));
const b64 = await tb.readFile(w, 'base64');
await tb.log('wrote', w, 'read back as utf8 and base64', b64);
let outside = null;
try {
  await tb.writeFile('../escape.txt', 'x');
} catch (e) {
  outside = e.message;
}
await tb.log('a write outside --out:', outside);
if (!outside) throw new Error('a write outside --out was allowed');
outside = null;
try {
  await tb.readFile('C:/Windows/win.ini');
} catch (e) {
  outside = e.message;
}
await tb.log('a read outside:', outside);
if (!outside) throw new Error('a read outside the folders was allowed');
const me = await tb.readFile('probe-runner.js');
await tb.log('read this script:', me.length, 'chars');

// the relay's events so far
await tb.log('events so far:', tb.events().map((m) => m.event).join(' '));
await tb.exit(7);
