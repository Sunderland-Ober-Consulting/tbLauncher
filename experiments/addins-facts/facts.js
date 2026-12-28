// The page side of experiments/addins-facts/facts.mjs (which says what each unit lays out). Run as
//   tblaunch ide [<work>\problems-facts.twinproj] ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {unit, roots: {A, B, D, E}, project}. A look is the compiler the page has (its pid and the
// target), the add-ins it lists (root.getAddinsList, root request 32), and the DLLs its process has loaded: the script
// writes mods-<n>.txt under --out and reads facts.mjs's answers\mods-<n>.json under <work>. A load is root request 31
// (LoadAddins) sent with a folder, as the page sends its commonFolderRootPath (root.webSocket.request1).
//   install    a look once the project has settled
//   junction   a look once the project has settled; then a load and a look for each of A, B, A again, B without its
//              trailing backslash, D and E; then tbCompiler_Restart and a look; then the target win64 and a look; then
//              a load of A and a look
//   no31       on the start page (which starts no compiler), RequestLoadAddins set to RequestAddinsStateList, so the
//              page's own LoadAddins goes out as request 32; the project opened and a look once it has settled; then
//              RequestLoadAddins put back, a load of commonFolderRootPath, and a look
//   hook       the page hook (facts.mjs, HOOK) in the page from its start; on the start page, the project opened; a
//              look once it has settled, with the add-in's "registered" console line; Shift+F1 and its "fired" line;
//              then tbCompiler_Restart and the target win64, a look after each
// results.json under --out. Exit 0 when every step was measured, 1 when one could not be.
const t0 = Date.now();
const ms = () => Date.now() - t0;
const work = tb.readDirs[0];
const p = JSON.parse(await tb.readFile(work + '/params.json', 'utf8'));
const LIMIT = 60000;

const results = { unit: p.unit, looks: [], loads: [] };
let n = 0;

async function look(label, extra) {
  n++;
  const c = await tb.evaluate(`(() => ({ pid: (root && root.compilerProcessId) || 0, target: buildConfigSelector.value }))()`);
  const list = await tb.evaluate(`new Promise((done) => root.getAddinsList((l) => done(l)))`, { awaitPromise: true });
  const l = { n, label, atMs: ms(), pid: c.pid, target: c.target, list, ...(extra || {}) };
  if (c.pid) {
    await tb.writeFile(`mods-${n}.txt`, JSON.stringify({ pid: c.pid, arch: c.target === 'win64' ? 'win64' : 'win32' }), 'utf8');
    const file = `${work}/answers/mods-${n}.json`;
    const a = await tb.poll(async () => {
      try {
        return JSON.parse(await tb.readFile(file, 'utf8'));
      } catch (e) {
        return null;
      }
    }, { timeout: 30000, interval: 200 });
    if (!a) throw new Error(`look ${n}: no answer for the modules of pid ${c.pid}`);
  }
  results.looks.push(l);
  await tb.log(`facts: look ${JSON.stringify({ n, label, pid: l.pid, target: l.target, list })}`);
  return l;
}

// root request 31 with a folder; its reply's code
async function load(folder) {
  const r = await tb.evaluate(`new Promise((done) => root.webSocket.request1(RequestLoadAddins, ${JSON.stringify(folder)}, (e, t) =>
    done({ code: typeof e === 'number' ? e : String(e), bytes: t && t.byteLength !== undefined ? t.byteLength : null })))`, { awaitPromise: true });
  results.loads.push({ folder, atMs: ms(), ...r });
  return r;
}

async function settleOrSafe(s) {
  const r = await tb.poll(() => {
    const es = tb.events(s);
    if (es.some((m) => m.event === 'settled')) return 'settled';
    if (es.some((m) => m.event === 'safeMode')) return 'safeMode';
    return null;
  }, { timeout: LIMIT, interval: 100 });
  if (!r) throw new Error(`no settle ${LIMIT} ms on`);
  if (r === 'safeMode') throw new Error('the IDE went to Safe Mode');
}

// the first console line since s holding text, or null after ms
const consoleLine = (s, text, ms) =>
  tb.waitFor('console', { since: s, timeout: ms, test: (m) => String(m.text).includes(text) }).then((m) => m.text, () => null);

let failed = null;
try {
  if (p.unit === 'hook') {
    // the hook is in the page from its start: TBLAUNCH_TEST_PAGE_SCRIPT (facts.mjs). Put in by CDP and a reload of the
    // start page instead, it ran only after Page.enable, and the reloaded page was not a started one (an Unsaved
    // project's title, a File menu that would not open)
    let seen = null;
    const up = await tb.poll(async () => {
      try {
        seen = await tb.evaluate(`({ ran: window.__addinsHookRan || null, hook: window.__addinsHook || null, common: typeof commonFolderRootPath === 'undefined' ? '(undefined)' : commonFolderRootPath,
          own: Object.getOwnPropertyDescriptor(window, 'RequestLoadAddins') ? Object.keys(Object.getOwnPropertyDescriptor(window, 'RequestLoadAddins')).join() : null,
          href: location.href.replace(/\\/[^/]{16,}\\//, '/{key}/'), ready: document.readyState })`);
        return seen.hook && seen.common && seen.common !== '(undefined)';
      } catch (e) {
        seen = { error: e.message }; // the page is between documents
        return false;
      }
    }, { timeout: LIMIT, interval: 100 });
    if (!up) throw new Error(`the page never had the hook and its common folder: ${JSON.stringify(seen)}`);
    // the hook defines RequestLoadAddins at the document's creation, so (unlike no31's wait) nothing above says that
    // the page has built its menus: the File menu shown first, and its opening tried again while it does not open
    if (!(await tb.page.waitForSelector('#rootMenuFile', { timeout: LIMIT }))) throw new Error('the page never showed its File menu');
    let s = tb.seq();
    for (let tries = 1; ; tries++) {
      try {
        await tb.ide.openProject(p.project, { timeout: LIMIT });
        results.openTries = tries;
        break;
      } catch (e) {
        if (tries >= 5 || !/did not open/.test(e.message)) throw e;
        await tb.page.frames(10);
      }
    }
    await settleOrSafe(s);
    let registered = await consoleLine(s, '[ConformanceAddin] registered', 15000);
    await look('hook: the project settled', { registered, hook: await tb.evaluate('window.__addinsHook') });
    s = tb.seq();
    await tb.ide.command('tbCompiler_Restart');
    await settleOrSafe(s);
    registered = await consoleLine(s, '[ConformanceAddin] registered', 15000);
    await look('hook: after tbCompiler_Restart', { registered, hook: await tb.evaluate('window.__addinsHook') });
    // the add-in's shortcut, once its "registered" line has come (in the first try, Shift+F1 was pressed while the
    // first compiler had not loaded it)
    const k = tb.seq();
    await tb.page.key('F1', { shift: true });
    results.fired = await consoleLine(k, '[ConformanceAddin] fired', 15000);
    s = tb.seq();
    await tb.ide.setTarget('win64');
    await settleOrSafe(s);
    registered = await consoleLine(s, '[ConformanceAddin] registered', 15000);
    await look('hook: the target win64', { registered, hook: await tb.evaluate('window.__addinsHook') });
  } else if (p.unit === 'no31') {
    // the start page starts no compiler; once the page has its common folder, its LoadAddins goes out as request 32
    const up = await tb.poll(() => tb.evaluate(`typeof RequestLoadAddins !== 'undefined' && typeof commonFolderRootPath === 'string' && commonFolderRootPath.length > 0`),
      { timeout: LIMIT, interval: 100 });
    if (!up) throw new Error('the page never had its common folder');
    await tb.evaluate('RequestLoadAddins = RequestAddinsStateList');
    const s = tb.seq();
    await tb.ide.openProject(p.project, { timeout: LIMIT });
    await settleOrSafe(s);
    await look('the project settled, the page sending no 31');
    await tb.evaluate('RequestLoadAddins = 31');
    const reply = await load(await tb.evaluate('commonFolderRootPath'));
    await look('31 with the page\'s common folder', { reply });
  } else {
    await tb.waitFor('compiler', { since: 0, timeout: LIMIT });
    await tb.ide.settled({ since: 0, timeout: LIMIT });
    await look('the project settled');
  }
  results.commonFolderRootPath = await tb.evaluate('commonFolderRootPath');
  if (p.unit === 'junction') {
    const R = p.roots;
    for (const [label, folder] of [
      ['31 with A', R.A],
      ['31 with B', R.B],
      ['31 with A again', R.A],
      ['31 with B, no trailing backslash', R.B.replace(/\\$/, '')],
      ['31 with D (win32\\ directly below)', R.D],
      ['31 with E (addins\\ a junction)', R.E],
    ]) {
      const reply = await load(folder);
      await look(label, { reply });
    }
    let s = tb.seq();
    await tb.ide.command('tbCompiler_Restart');
    await settleOrSafe(s);
    await look('after tbCompiler_Restart');
    s = tb.seq();
    await tb.ide.setTarget('win64');
    await settleOrSafe(s);
    await look('the target win64');
    const reply = await load(R.A);
    await look('win64, 31 with A', { reply });
  }
} catch (e) {
  failed = e.message;
}
results.failed = failed;
await tb.writeFile('results.json', JSON.stringify(results, null, 2), 'utf8');
tb.exit(failed ? 1 : 0);
