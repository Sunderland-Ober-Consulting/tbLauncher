// The facts plan/PLAN-project-model.md rests on, the IDE's side. Run by facts.mjs:
//   tblaunch ide <project> ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {arch, project, other}. hook.js, in the page from its start, keeps the log; each step takes the part
// of it since the step before, and then the page's state (STATE). results.json under --out. Exit 0 when every step was
// taken, whatever it showed; 1 when one could not be.
const p = JSON.parse(await tb.readFile(tb.readDirs[0] + '/params.json', 'utf8'));
const LIMIT = 45000;
const results = { arch: p.arch, steps: [] };
let taken = 0;
const J = JSON.stringify;

// the page's own state; the tree's paths outside the packages, and how many it has in all
const STATE = `(() => {
  const own = [], count = { all: 0 };
  const walk = (folder, path) => { for (const e of Object.values(folder.entries || {})) {
    const at = path + '/' + e.name;
    count.all++;
    if (/^\\/[^/]+\\/(Packages|References)\\//.test(at)) continue;
    own.push(at + (e.isFolder ? '/' : '') + (e.specialItemId ? ' #' + e.specialItemId : ''));
    if (e.isFolder) walk(e, at);
  } };
  walk(fs.tree.rootFolder, '');
  return { path: projectFilePath === undefined ? null : projectFilePath, dirty: projectIsDirty, closing: isClosingProject, trace: g_TraceMode, tx: g_SessionFilesystemTransactions.length,
    loaded: !!context.projectLoaded.value, target: buildConfigSelector.value, problems: problemsPanel.tree.view.data.countOfAllNodes, treeAll: count.all, tree: own };
})()`;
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
const text = (path) => tb.evaluate(`new Promise((ok) => { const n = fs.tree.resolvePath(${J('twinbasic:' + path)}); if (!n) return ok({ missing: true });
  setTimeout(() => ok({ timeout: true }), 5000);
  fs.readFile(n, (code, data) => ok({ code, first: new TextDecoder().decode(data).split(/\\r?\\n/)[0].slice(0, 80), size: data.byteLength, path: n.getFullPath() })); })`, { awaitPromise: true });
const call = (js) => tb.evaluate(`new Promise((ok) => { setTimeout(() => ok('no answer'), 5000); ${js} })`, { awaitPromise: true });
const command = (id) => tb.ide.command(id);

let failed = null;
try {
  await settle(0);
  await tb.poll(() => tb.evaluate('!!licenceIsSet'), { timeout: 10000, interval: 100 });
  if ((await tb.ide.target()) !== p.arch) {
    const s = tb.seq();
    await tb.ide.setTarget(p.arch);
    await settle(s);
  }
  const name = await tb.ide.projectName();
  const main = `/${name}/Sources/Main.twin`;
  await step('open, from the command line', async () => ({ name, wrapped: await tb.evaluate('window.__pf.wrapped') }));
  await step('read a file and Settings', async () => ({ main: await text(main), settings: await text(`/${name}/Settings`), lower: await text(`/${name}/sources/main.TWIN`), missing: await text(main + '.nope') }));
  await step('a file opened in the editor', () => tb.ide.openFile(main, { line: 1, column: 1 }));
  const EDIT = `editor.executeEdits('facts', [{ range: new monaco.Range(1, 1, 1, 1), text: "' edited\\n" }]); editor.getModel().getLineContent(1)`;
  await step('an edit, not saved', async () => ({ editor: await tb.evaluate(EDIT) }));
  await step('the edited file read', () => text(main));
  await step('the edit undone', () => tb.evaluate(`editor.trigger('facts', 'undo'); editor.getModel().getLineContent(1)`));
  await step('the edit again', () => tb.evaluate(EDIT));
  await step('a restart with the edit unsaved', () => command('tbCompiler_Restart'), { compiles: true });
  await step('the edited file read after the restart', () => text(main));
  await step('Save All', () => command('tbProject_SaveAllChanges'), { wait: 1500 });
  await step('the saved file read', () => text(main));
  await step('a folder made', () => call(`fs.createFolder(${J(`/${name}/Sources/Sub`)}, (c) => ok(c));`));
  await step('a file made', () => call(`fs.createFile(${J(`/${name}/Sources/Sub/New.twin`)}, 'Module NewOne\\nEnd Module\\n', false, (c) => ok(c));`));
  await step('the file renamed', () => call(`fs.moveItem(${J(`/${name}/Sources/Sub/New.twin`)}, ${J(`/${name}/Sources/Sub/Renamed.twin`)}, (c) => ok(c));`));
  await step('the folder moved', () => call(`fs.moveItem(${J(`/${name}/Sources/Sub`)}, ${J(`/${name}/Sources/Moved`)}, (c) => ok(c));`));
  await step('the file deleted', () => call(`fs.deleteItem(${J(`/${name}/Sources/Moved/Renamed.twin`)}, (c) => ok(c));`));
  await step('Save All after them', () => command('tbProject_SaveAllChanges'), { wait: 1500 });
  await step('trace mode on', () => command('tbHelp_ToggleCompilerTraceMode'), { compiles: true });
  await step('trace mode off', () => command('tbHelp_ToggleCompilerTraceMode'), { compiles: true });
  await step('Close Project, nothing to save', () => command('tbProject_Close'), { wait: 2000 });
  await step('File > Open', () => tb.ide.openProject(p.other));
  await step('a recent project', () => tb.evaluate(`frontPageOpenProject({ projectPath: ${J(p.project)} }); 0`), { compiles: true });
  await step('an edit before a close', async () => { await tb.ide.openFile(main, { line: 1, column: 1 }); return tb.evaluate(EDIT); });
  await step('Close Project, an edit to save', () => command('tbProject_Close'));
  await step('the prompt', async () => (await tb.ide.dialogs()).map((d) => d.text.slice(0, 200)));
  await step('the prompt cancelled', () => tb.page.key('Escape'));
  await step('Close Project again', () => command('tbProject_Close'));
  await step('the changes discarded', () => tb.evaluate(`(() => { const b = [...document.querySelectorAll('.modalDialogContainer *')].filter((e) => !e.children.length && e.innerText && evaluateLocalizedString('{%DialogCaptionDiscardChangesButton}') === e.innerText.trim()); if (!b.length) return 'no button'; b[0].click(); return b[0].innerText; })()`), { wait: 2000 });
} catch (e) {
  failed = `${where}: ${e.message}`;
  results.logAtFailure = await tb.evaluate(`window.__pf.log.slice(${taken})`).catch(() => null);
}
results.failed = failed;
await tb.writeFile('results.json', J(results, null, 2), 'utf8');
tb.exit(failed ? 1 : 0);
