// The facts plan/PLAN-evaluate.md rests on, the IDE's side. Run by facts.mjs:
//   tblaunch ide <work>\evaluate-facts.twinproj ... --script <this file> --out <work>\script-out --read <work>
// The IDE opens projects/evaluate-facts and waits for its first settle. Each case is then sent as the documentation
// repository's tb-tests.mjs sends one, debugSocket.request("evaluate", {expression, isTest: true}, callback), with every
// event_* handler of the page's debugger socket logged. On win32, then on win64 (the toolbar's target):
//   first     the first case, sent as soon as the compiler has settled, and again until one is not refused
//   cases     Passes, Asserts, Raises, Stops, a Sub that is not there: the answer, the events, the console's lines, and
//             the page's state before, while and after
//   beside    Lasts, with Passes sent while it runs, and Passes after it
//   restart   Hangs, then HangsHard: tbCompiler_Restart while it runs, whether the page asks, the new compiler's pid,
//             whether the first request is ever answered, and Passes in the new compiler
//   violates  the access violation, and Passes after it
// results.json under --out has it all. Exit 0 when every step was measured, whatever the facts are, 1 when one was not.
const t0 = Date.now();
const ms = () => Date.now() - t0;
const LIMIT = 40000;
const CASE_LIMIT = 8000;

const HOOK = `(() => {
  if (window.__ef) return 'again';
  const ef = (window.__ef = { ev: [], req: {}, n: 0 });
  const proto = Object.getPrototypeOf(debugSocket);
  const names = Object.getOwnPropertyNames(proto).filter((n) => /^event_/.test(n) && typeof proto[n] === 'function');
  for (const n of names) {
    const f = proto[n];
    proto[n] = function (e) {
      let body = '';
      try { body = JSON.stringify((e && e.body) || null).slice(0, 160); } catch (x) {}
      if (n !== 'event_output') ef.ev.push({ at: Math.round(performance.now()), name: n.slice(6), body });
      return f.apply(this, arguments);
    };
  }
  ef.send = (expression) => {
    const id = ++ef.n;
    const r = (ef.req[id] = { expression, sent: Math.round(performance.now()), answers: 0 });
    debugSocket.request('evaluate', { expression, isTest: true }, (e) => {
      r.answers++;
      r.ms = Math.round(performance.now()) - r.sent;
      r.answer = { success: e && e.success, message: e && e.message, body: (e && e.body) || null };
    });
    return id;
  };
  return names;
})()`;

const pid = () => tb.evaluate('(root && root.compilerProcessId) || 0');
const state = () => tb.evaluate(`({ codeExecuting: typeof context !== 'undefined' && context.codeExecuting ? context.codeExecuting.value : 'none',
  webSocket: !!debugSocket.webSocket, input: typeof debugConsoleEntry !== 'undefined' && debugConsoleEntry ? !!debugConsoleEntry.disabled : null })`);
const lines = (from) => tb.evaluate(`debugConsoleContent.dataNodes.slice(${from}).map((h) => { const d = document.createElement('div'); d.innerHTML = String(h); return d.textContent; })`);
const count = () => tb.evaluate('debugConsoleContent.dataNodes.length');
const request = (id) => tb.evaluate(`window.__ef.req[${id}]`);
const send = (name) => tb.evaluate(`window.__ef.send(${JSON.stringify(name)})`);
const answered = (id, timeout = CASE_LIMIT) => tb.poll(async () => { const r = await request(id); return r.answers ? r : null; }, { timeout, interval: 100 });

async function runCase(name, { during = null } = {}) {
  const e0 = await tb.evaluate('window.__ef.ev.length');
  const c0 = await count();
  const before = await state();
  const id = await send(name);
  const r = { name, before, while: await state() };
  if (during) r.during = await during();
  await answered(id);
  await tb.page.frames(3);
  r.request = await request(id);
  r.after = await state();
  r.events = await tb.evaluate(`window.__ef.ev.slice(${e0})`);
  r.lines = await lines(c0);
  await tb.log(`facts: ${name}: ${JSON.stringify(r.request)}`);
  return r;
}

// a case sent again while it is refused as busy: the refusals, and the answer that was none
async function untilTaken(name) {
  const refused = [];
  const from = ms();
  for (;;) {
    const r = await runCase(name);
    const a = r.request.answer;
    if (!(a && !a.success && /busy/i.test(a.message || '')) || ms() - from > CASE_LIMIT) return { refused, last: r, ms: ms() - from };
    refused.push(a.message);
  }
}

async function newCompiler(old, since) {
  const got = await tb.poll(async () => { const p = await pid(); return p && p !== old ? p : null; }, { timeout: LIMIT, interval: 100 });
  await tb.ide.settled({ since, timeout: LIMIT });
  return got;
}

async function restartWhile(name) {
  const old = await pid();
  const id = await send(name);
  const sent = ms();
  await tb.poll(async () => (ms() - sent > 700 ? true : null), { timeout: 2000, interval: 100 });
  const since = tb.seq();
  const t = ms();
  await tb.ide.command('tbCompiler_Restart');
  await tb.page.frames(3);
  const r = { name, old, dialogs: await tb.ide.dialogs() };
  r.pid = await newCompiler(old, since);
  r.ms = ms() - t;
  r.request = await request(id);
  r.next = await untilTaken('Cases.Passes');
  r.requestLater = await request(id);
  await tb.log(`facts: restart while ${name}: ${old} -> ${r.pid} after ${r.ms} ms, dialogs ${r.dialogs.length}`);
  return r;
}

const results = { arch: {} };
let failed = null;
try {
  await tb.waitFor('compiler', { since: 0, timeout: LIMIT });
  await tb.ide.settled({ since: 0, timeout: LIMIT });
  results.names = await tb.evaluate(HOOK);
  for (const arch of ['win32', 'win64']) {
    const a = (results.arch[arch] = {});
    if ((await tb.evaluate('buildConfigSelector.value')) !== arch) {
      const old = await pid();
      const since = tb.seq();
      await tb.evaluate(`(() => { buildConfigSelector.value = '${arch}'; buildConfigSelector.onchange(); })()`);
      a.pid = await newCompiler(old, since);
    } else a.pid = await pid();
    a.first = await untilTaken('Cases.Passes');
    a.cases = [];
    for (const n of ['Passes', 'Asserts', 'Raises', 'Stops', 'NoSuchCase', 'Passes']) a.cases.push(await runCase(`Cases.${n}`));
    a.beside = await runCase('Cases.Lasts', { during: () => runCase('Cases.Passes') });
    a.besideNext = await untilTaken('Cases.Passes');
    a.restart = [await restartWhile('Cases.Hangs'), await restartWhile('Cases.HangsHard')];
    a.violates = await runCase('Cases.Violates');
    a.violatesNext = await untilTaken('Cases.Passes');
    a.dialogs = await tb.ide.dialogs();
  }
} catch (e) {
  failed = e.message;
}
results.failed = failed;
await tb.writeFile('results.json', JSON.stringify(results, null, 2), 'utf8');
tb.exit(failed ? 1 : 0);
