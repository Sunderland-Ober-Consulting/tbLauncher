// The facts plan/PLAN-project-open.md rests on, the IDE's side. Run by facts.mjs:
//   tblaunch ide <project> ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {arch, case, project, ...files}. experiments/project-facts/hook.js is in the page from its start and
// keeps the log; WRAP adds the page's boxes, alerts and the save's stages to it. Each step takes the log since the step
// before, and then the page's state. holder.ps1 does what is done to a file from outside. results.json under --out. Exit 0
// when every step was taken, whatever it showed; 1 when one could not be.
const p = JSON.parse(await tb.readFile(tb.readDirs[0] + '/params.json', 'utf8'));
const LIMIT = 45000;
const J = JSON.stringify;
const results = { arch: p.arch, case: p.case, steps: [] };
let taken = 0;

const WRAP = `(() => {
  const log = (k, o) => window.__pf.log.push({ t: Math.round(performance.now()), k, ...o });
  const box = window.showModalDialog;
  window.showModalDialog = function (e, buttons) { log('box', { text: String((e && e.innerText) || e).slice(0, 300), buttons: (buttons || []).map((b) => b && b.caption && evaluateLocalizedString(b.caption)).filter(Boolean) }); return box.apply(this, arguments); };
  const alerted = window.alert;
  window.alert = function (m) { log('alert', { text: String(m).slice(0, 300) }); return alerted.apply(this, arguments); };
  for (const name of ['serverSaveDirtyDocuments', 'askServerToSaveProject']) {
    const f = window[name];
    window[name] = function (cb) { log('save', { name }); return f.call(this, function () { log('save', { name, done: true, dirty: projectIsDirty }); if (cb) return cb.apply(this, arguments); }); };
  }
  const closed = window.projectClosed;
  window.projectClosed = function () { const r = closed.apply(this, arguments); log('closed', { path: projectFilePath || null, lock: lockUICount }); return r; };
  return 0;
})()`;
const STATE = `({ path: projectFilePath === undefined ? null : projectFilePath, dirty: projectIsDirty, closing: isClosingProject, tx: g_SessionFilesystemTransactions.length,
  loaded: !!context.projectLoaded.value, target: buildConfigSelector.value, lock: lockUICount, boxes: modalDialogs.length, pid: root.compilerProcessId || null, tree: Object.keys(fs.tree.rootFolder.entries || {}).length,
  problems: problemsPanel.tree.view.data.countOfAllNodes, running: !!context.codeExecuting.value })`;

async function settle(from) {
  const r = await tb.poll(() => {
    const es = tb.events(from);
    if (es.some((m) => m.event === 'settled')) return 'settled';
    return es.some((m) => m.event === 'safeMode') ? 'safeMode' : null;
  }, { timeout: LIMIT, interval: 100 });
  if (r !== 'settled') throw new Error(r ? 'the IDE went to Safe Mode' : `no settle in ${LIMIT} ms`);
}
let where = 'the start';
async function step(name, act, { compiles = false, wait = 700 } = {}) {
  where = name;
  const from = tb.seq();
  const at = await tb.evaluate('Math.round(performance.now())');
  const got = await act();
  if (compiles) await settle(from);
  await tb.sleep(wait);
  const log = await tb.evaluate(`window.__pf.log.slice(${taken})`);
  taken += log.length;
  results.steps.push({ name, at, got, log, state: await tb.evaluate(STATE) });
  await tb.log(`facts: ${name}`);
}
// asks holder.ps1 for something, and waits for its answer
let asked = 0;
async function outside(verb, answer, path, key = 'k' + ++asked) {
  await tb.writeFile(`${verb}-${key}`, path, 'utf8');
  const text = await tb.poll(() => tb.readFile(`${tb.readDirs[0]}/script-out/${answer}-${key}`, 'utf8').catch(() => null), { timeout: 15000, interval: 100 });
  if (!text) throw new Error(`holder.ps1 did not answer ${verb} for ${path}`);
  return { key, text };
}
const command = (id) => tb.ide.command(id);
const load = (path) => tb.evaluate(`root.loadProject(${J(path)}); 0`);
const close = () => tb.evaluate('cancelAllModalDialogs(); closeProjectNow(); 0');
const click = (caption) => tb.evaluate(`(() => { const want = evaluateLocalizedString(${J(caption)}); const b = [...document.querySelectorAll('.modalDialogContainer *')].filter((e) => !e.children.length && e.innerText && e.innerText.trim() === want); if (!b.length) return 'no button ' + want; b[0].click(); return want; })()`);
let edits = 0;
async function edit(main) {
  await tb.ide.openFile(main, { line: 1, column: 1 });
  return tb.evaluate(`editor.executeEdits('facts', [{ range: new monaco.Range(1, 1, 1, 1), text: "' edit ${++edits}\\n" }]); editor.getModel().getLineContent(1)`);
}
const KILL = `hostAppObject.Shell('taskkill /PID ' + root.compilerProcessId + ' /F', 0)`;

const cases = {
  // root.loadProject with no project, over the start page, and of projects whose compiler settings differ
  async open() {
    await step('closed', close, { wait: 1500 });
    await step('opened again by loadProject', () => load(p.project), { compiles: true });
    await step('closed again', close, { wait: 1500 });
    await step('the start page shown', () => tb.evaluate('showFrontPageDialog(); 0'));
    await step('loadProject with the start page up', () => load(p.other), { compiles: true, wait: 1500 });
    await step('closed a third time', close, { wait: 1500 });
    await step('a project with neither DEP nor large addresses', () => load(p.plain), { compiles: true, wait: 1500 });
    await step('closed a fourth time', close, { wait: 1500 });
    await step('the first project after it', () => load(p.project), { compiles: true, wait: 1500 });
    await step('loadProject over an open project', () => load(p.other), { wait: 5000 });
  },
  async fail() {
    await step('closed', close, { wait: 1500 });
    const held = (await outside('hold', 'held', p.locked)).key;
    for (const [what, path] of [['a file that is no project', p.junk], ['an empty file', p.empty], ['no such file', p.missing], ['a file held by another process', p.locked]]) {
      await step(`loadProject of ${what}`, () => load(path), { wait: 4000 });
      await step('  its box, kept', () => click('{%DialogCaptionKeepItButton}'), { wait: 1000 });
    }
    await outside('release', 'released', p.locked, held);
    await step('the good project after them', () => load(p.project), { compiles: true });
  },
  async save() {
    const main = `/${await tb.ide.projectName()}/Sources/Main.twin`;
    await step('Save All with nothing to save', () => command('tbProject_SaveAllChanges'), { wait: 1500 });
    await step('an edit', () => edit(main));
    await step('Save All', () => command('tbProject_SaveAllChanges'), { wait: 1500 });
    await step('another edit', () => edit(main));
    await outside('readonly', 'set', p.project);
    await step('Save All of a read-only file', () => command('tbProject_SaveAllChanges'), { wait: 2500 });
    await outside('writable', 'cleared', p.project);
    const held = (await outside('hold', 'held', p.project)).key;
    await step('Save All of a file held by another process', () => command('tbProject_SaveAllChanges'), { wait: 2500 });
    await outside('release', 'released', p.project, held);
    await step('two Save Alls at once', () => tb.evaluate(`executeIdeCommand('tbProject_SaveAllChanges'); executeIdeCommand('tbProject_SaveAllChanges'); 0`), { wait: 2000 });
    await step('an edit for the kill', () => edit(main));
    await step('the compiler killed, and Save All at once', () => tb.evaluate(`${KILL}; executeIdeCommand('tbProject_SaveAllChanges'); 0`), { compiles: true, wait: 21500 });
  },
  // a close while the page restarts the compiler, before and after the new one's root connection is up: the page does not
  // recover from every one, so each has a run of its own and nothing follows it
  async early() {
    await step('a restart, closed 300 ms into it', () => tb.evaluate(`executeIdeCommand('tbCompiler_Restart'); setTimeout(() => closeProjectNow(), 300); 0`), { wait: 8000 });
  },
  async later() {
    await step('a restart, closed as the new compiler has its root connection', () => tb.evaluate(`executeIdeCommand('tbCompiler_Restart'); { const old = root; const t = setInterval(() => { if (root !== old && root.webSocket) { clearInterval(t); closeProjectNow(); } }, 100); } 0`), { wait: 8000 });
  },
  async close() {
    await step('the endless program started', () => command('tbDebug_StartOrContinue'), { wait: 2500 });
    await step('closed while it runs', close, { wait: 2500 });
    await step('opened', () => load(p.project), { compiles: true, wait: 1500 });
    await step('a build, closed 200 ms into it', () => tb.evaluate(`executeIdeCommand('tbBuild_Start'); setTimeout(() => closeProjectNow(), 200); 0`), { wait: 3000 });
    await step('opened', () => load(p.project), { compiles: true });
    await step('closed, and the project file wanted at once', async () => { await close(); const r = await outside('free', 'isfree', p.project); return { freeAfterMs: Number(r.text) }; }, { wait: 1000 });
  },
};

let failed = null;
try {
  await settle(0);
  await tb.poll(() => tb.evaluate('!!licenceIsSet'), { timeout: 10000, interval: 100 });
  if ((await tb.ide.target()) !== p.arch) {
    const s = tb.seq();
    await tb.ide.setTarget(p.arch);
    await settle(s);
  }
  await tb.evaluate(WRAP);
  await step('the start', async () => 0);
  await cases[p.case]();
} catch (e) {
  failed = `${where}: ${e.message}`;
  results.logAtFailure = await tb.evaluate(`window.__pf.log.slice(${taken})`).catch(() => null);
  results.stateAtFailure = await tb.evaluate(STATE).catch(() => null);
}
results.failed = failed;
await tb.writeFile('results.json', J(results, null, 2), 'utf8');
tb.exit(failed ? 1 : 0);
