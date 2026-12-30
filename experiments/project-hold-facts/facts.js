// The facts plan/PLAN-project-hold.md rests on, the IDE's side. Run by facts.mjs:
//   tblaunch ide [<project>] ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {arch, case, project, other}. hook.js is in the page from its start and holds the opens. Each step
// takes the log since the step before, and then the page's state. results.json under --out. Exit 0 when every step was
// taken, whatever it showed; 1 when one could not be.
const p = JSON.parse(await tb.readFile(tb.readDirs[0] + '/params.json', 'utf8'));
const LIMIT = 40000;
const J = JSON.stringify;
const results = { arch: p.arch, case: p.case, steps: [] };
let taken = 0;
const STATE = `({ path: typeof projectFilePath === 'undefined' || projectFilePath === undefined ? null : projectFilePath, dirty: projectIsDirty, closing: isClosingProject, restarting: isRestarting,
  loaded: !!context.projectLoaded.value, target: buildConfigSelector.value, lock: lockUICount, boxes: modalDialogs.map((d) => d.innerText.replace(/\\s+/g, ' ').trim().slice(0, 60)),
  shown: !document.getElementById('root').classList.contains('invisible'), rootSocket: !!root.webSocket, pid: root.compilerProcessId || null,
  tree: Object.keys(fs.tree.rootFolder.entries || {}).length, held: __ph.held.length, title: document.title })`;
const state = () => tb.evaluate(STATE);
let where = 'the start';
async function until(what, expression) {
  const r = await tb.poll(() => tb.evaluate(expression).catch(() => null), { timeout: LIMIT, interval: 100 });
  if (!r) throw new Error(`no ${what} in ${LIMIT} ms`);
}
async function step(name, act, { opens = false, wait = 1000 } = {}) {
  where = name;
  const at = await tb.evaluate('Math.round(performance.now())');
  const got = await act();
  if (opens) await until('loaded project', `!!context.projectLoaded.value && !lockUICount && __ph.log.slice(${taken}).some((e) => e.name === 'doneLoadingMetaState')`);
  await tb.sleep(wait);
  const log = await tb.evaluate(`__ph.log.slice(${taken})`);
  taken += log.length;
  results.steps.push({ name, at, got, log, state: await state() });
  await tb.log(`facts: ${name}`);
}
const go = () => tb.evaluate('__ph.go()');
const drop = () => tb.evaluate('__ph.drop()');
const hold = (on) => tb.evaluate(`__ph.on = ${on}; 0`);
const held = () => until('held open', '__ph.held.length > 0');
const menuOpen = (path) => tb.evaluate(`closeProjectSafely(() => root.loadProject(${J(path)})); 0`);
const frontOpen = (path) => tb.evaluate(`frontPageOpenProject({ projectPath: ${J(path)} }); 0`);

const startPage = () => until('start page', `modalDialogs.length > 0 && __ph.log.some((e) => e.name === 'showFrontPageDialog')`);
const cases = {
  async none() {
    await step('started with no project', startPage, { wait: 3000 });
    await step('a host call and back, 20 times, ms', () => tb.evaluate(`(async () => { const all = []; for (let i = 0; i < 20; i++) { const t = performance.now(); await hostAppObject.GetIDESetting('GENERAL'); all.push(Math.round((performance.now() - t) * 10) / 10); } return all; })()`, { awaitPromise: true }));
  },
  async go() {
    await step("the command line's open held 4 s", held, { wait: 4000 });
    await step('let go', go, { opens: true });
  },
  async drop() {
    await step("the command line's open held", held, { wait: 1500 });
    await step('dropped, and nothing more', drop, { wait: 3000 });
    await step('startNow() after it', async () => { await tb.evaluate('startNow(); 0'); await startPage(); }, { wait: 3000 });
    await hold(false);
    await step("the start page's open after that", () => frontOpen(p.other), { opens: true });
  },
  async later() {
    await until('loaded project', '!!context.projectLoaded.value && !lockUICount');
    await step('the project open', async () => 0);
    await hold(true);
    await step('an open from the menu over it, held', async () => { await menuOpen(p.other); await held(); }, { wait: 3000 });
    await step('dropped', drop, { wait: 3000 });
    await step('the same open again, held', async () => { await menuOpen(p.other); await held(); });
    await step('let go', go, { opens: true });
    await step('the start page shown over the project', () => tb.evaluate('showFrontPageDialog(); 0'));
    await step('its open, held', async () => { await frontOpen(p.project); await held(); }, { wait: 2000 });
    await step('dropped', drop, { wait: 2000 });
    await step('File > New after it', () => tb.evaluate(`executeIdeCommand('tbProject_New'); 0`));
    await hold(false);
    await step('its open, not held', () => frontOpen(p.project), { opens: true });
  },
  async poke() {
    await until('loaded project', '!!context.projectLoaded.value && !lockUICount');
    await step('the project open', async () => 0);
    await hold(true);
    await step('an open over it, held', async () => { await menuOpen(p.other); await held(); });
    await step('Restart Compiler while it is held', () => tb.evaluate(`executeIdeCommand('tbCompiler_Restart'); 0`), { wait: 4000 });
    await step('the target changed while it is held', () => tb.evaluate(`executeIdeCommand(buildConfigSelector.value === 'win32' ? 'tbBuild_SwitchToWin64' : 'tbBuild_SwitchToWin32'); 0`), { wait: 4000 });
    await step('a second open while it is held', () => menuOpen(p.project), { wait: 1500 });
    await step('the first let go', go, { wait: 8000 });
    await step('the second let go after it', go, { wait: 8000 });
  },
};

let failed = null;
try {
  await until('page', `typeof __ph !== 'undefined' && typeof buildConfigSelector !== 'undefined' && !!buildConfigSelector && !!root`);
  await cases[p.case]();
} catch (e) {
  failed = `${where}: ${e.message}`;
  results.logAtFailure = await tb.evaluate(`__ph.log.slice(${taken})`).catch(() => null);
  results.stateAtFailure = await state().catch(() => null);
}
results.failed = failed;
await tb.writeFile('results.json', J(results, null, 2), 'utf8');
tb.exit(failed ? 1 : 0);
