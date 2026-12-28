// The facts plan/PLAN-build-model.md rests on, the IDE's side. Run by facts.mjs:
//   tblaunch ide <project> ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {unit, arch, variants: [{name, project, line, steps}]}. The first variant's project is the one the
// IDE starts with; the others are opened after it. hook.js, in the page from its start, keeps the log; each step takes
// the part of it since the step before, so nothing between two steps is lost. The steps:
//   build, clean   tbBuild_Start, tbBuild_Clean, to doBuild's reply
//   button         the toolbar's build button, clicked, to doBuild's reply
//   rab            tbBuild_Start, to the end of the run after "Executing", a pause, or doBuild's reply
//   rab3           tbBuild_Start, and 3 s on (a procedure that never ends)
//   again          tbBuild_Start while a procedure runs, and 2 s on
//   stop           tbDebug_Stop, to a stopped_execution
//   f5, f6         tbDebug_StartOrContinue; tbDebug_RunOrPreview with the cursor in Hello
//   console        "Hello" entered in the console
//   menu, dialog   the File menu opened and closed; a modal dialog of the page's own shown and closed
//   restart        tbCompiler_Restart, to the next settle
// Each step then goes on for WATCH ms, to see what comes after its end. results.json under --out. Exit 0 when every
// step was taken, whatever it showed; 1 when one could not be.
const p = JSON.parse(await tb.readFile(tb.readDirs[0] + '/params.json', 'utf8'));
const LIMIT = 45000;
const STEP_LIMIT = 10000;
const WATCH = 1200;

const results = { unit: p.unit, arch: p.arch, variants: [] };
let taken = 0; // the log's entries already given to a step

// the relay's events beside the page's log, on the page's clock (a little late: they come by the runner's page)
const origin = await tb.poll(() => tb.evaluate('window.__bf ? performance.timeOrigin : null').catch(() => null), { timeout: LIMIT, interval: 100 });
if (!origin) throw new Error('hook.js is not in the page');
let relay = [];
tb.on((m) => {
  if (m.event === 'build' || m.event === 'compilerEnded' || m.event === 'safeMode' || (m.event === 'ev' && /build|push|debugger event/i.test(m.text || ''))) {
    relay.push({ t: Math.round(Date.now() - origin), k: 'relay', text: m.event === 'ev' ? m.text.slice(0, 200) : `${m.event} ${m.verdict || m.why || ''} ${(m.detail || '').slice(0, 200)}` });
  }
});

const since = (n) => tb.evaluate(`window.__bf.log.slice(${n})`);

async function settle(from) {
  const r = await tb.poll(() => {
    const es = tb.events(from);
    if (es.some((m) => m.event === 'settled')) return 'settled';
    return es.some((m) => m.event === 'safeMode') ? 'safeMode' : null;
  }, { timeout: LIMIT, interval: 100 });
  if (r !== 'settled') throw new Error(r ? 'the IDE went to Safe Mode' : `no settle in ${LIMIT} ms`);
}

const replied = (log) => log.some((e) => e.k === 'rep' && e.command === 'doBuild') && 'reply';
const paused = (log) => log.some((e) => e.k === 'ev' && /^stopped_at_/.test(e.name)) && 'paused';
const ranOut = (log) => {
  const x = log.findIndex((e) => (e.k === 'add' || e.k === 'upd') && /\[BUILD\] Executing/.test(e.text));
  if (x < 0) return null;
  const n = (name) => log.slice(x).filter((e) => e.k === 'ev' && e.name === name).length;
  return n('stopped_execution') > 0 && n('stopped_execution') >= n('started_execution') && 'stopped after Executing';
};
const ran = (log) => (log.some((e) => e.k === 'ev' && e.name === 'stopped_execution' && e.body) && 'stopped_execution with a body') ||
  (log.some((e) => e.k === 'add' && /time taken/.test(e.text)) && 'time taken');

const command = (id) => () => tb.ide.command(id);
const STEPS = {
  build: { act: command('tbBuild_Start'), end: replied },
  clean: { act: command('tbBuild_Clean'), end: replied },
  button: {
    act: async () => {
      const r = await tb.evaluate('(() => { const r = buildIcon.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()');
      await tb.page.click(r.x, r.y);
    },
    end: replied,
  },
  rab: { act: command('tbBuild_Start'), end: (log) => paused(log) || replied(log) || ranOut(log) },
  rab3: { act: command('tbBuild_Start'), end: replied, limit: 3000 },
  again: { act: command('tbBuild_Start'), end: replied, limit: 2000 },
  stop: { act: command('tbDebug_Stop'), end: (log) => log.some((e) => e.k === 'ev' && e.name === 'stopped_execution') && 'stopped_execution', limit: 4000 },
  f5: { act: command('tbDebug_StartOrContinue'), end: ran },
  f6: {
    act: async (v) => {
      await tb.ide.openFile(`/${await tb.ide.projectName()}/Sources/Startup.twin`, { line: v.line, column: 9 });
      await tb.ide.command('tbDebug_RunOrPreview');
    },
    end: ran,
  },
  console: {
    act: async () => {
      await tb.evaluate(`(() => { debugConsoleEntry.focus(); debugConsoleEntry.value = 'Hello'; })()`);
      await tb.page.key('Enter');
    },
    end: ran,
  },
  menu: {
    act: async () => {
      await tb.ide.menu('File');
      await tb.ide.closeMenus();
    },
    end: () => 'closed',
  },
  dialog: {
    act: async () => {
      await tb.evaluate(`showModalDialog(createDOMElement(undefined, 'div', 'simpleMsgBox', 'a dialog of the probe'), [{ caption: 'OK', onclick: hideModalDialog, isDefaultCancelAction: true }])`);
      await tb.page.frames(2);
      await tb.page.key('Escape');
    },
    end: () => 'closed',
  },
  restart: {
    act: async () => {
      const s = tb.seq();
      await tb.ide.command('tbCompiler_Restart');
      await settle(s);
    },
    end: () => 'settled',
  },
};

// the page's state between steps, and the log since the last step
async function close(o) {
  await tb.sleep(WATCH);
  o.log = [...(await since(taken)), ...relay].sort((a, b) => a.t - b.t); // stable: the page's own order is kept
  relay = [];
  taken = await tb.evaluate('window.__bf.log.length');
  o.after = await tb.evaluate(`({ lock: lockUICount, overlay: getComputedStyle(appOverlay).display, licence: !!licenceIsSet, codeExecuting: !!context.codeExecuting.value, atBreakpoint: !!context.atBreakpoint.value })`);
  o.dialogs = (await tb.ide.dialogs()).map((d) => `${d.title}: ${d.text.slice(0, 160)}`);
  return o;
}

async function step(v, name) {
  await tb.ide.resetUi();
  const s = STEPS[name];
  const t = Date.now();
  const at = await tb.evaluate('Math.round(performance.now())');
  await s.act(v);
  const end = await tb.poll(async () => s.end(await since(taken)) || null, { timeout: s.limit || STEP_LIMIT, interval: 100 });
  const o = await close({ name, at, end: end || 'limit', ms: Date.now() - t });
  await tb.log(`facts: ${v.name} ${name}: ${o.end}`);
  return o;
}

let failed = null;
let where = 'the start';
try {
  for (const [i, v] of p.variants.entries()) {
    where = `${v.name}: opening`;
    const from = i ? tb.seq() : 0;
    if (i) await tb.ide.openProject(v.project, { timeout: LIMIT });
    await settle(from);
    const s = tb.seq();
    const changed = (await tb.ide.target()) !== p.arch;
    if (changed) {
      await tb.ide.setTarget(p.arch);
      await settle(s);
    }
    const licenceAtSettle = await tb.evaluate('!!licenceIsSet');
    const licence = await tb.poll(() => tb.evaluate('!!licenceIsSet'), { timeout: 10000, interval: 100 });
    const r = { name: v.name, target: await tb.ide.target(), targetChanged: changed, licenceAtSettle, licence: !!licence,
      buildPath: await tb.evaluate('projectBuildPath === undefined ? null : String(projectBuildPath)'),
      filePath: await tb.evaluate('projectFilePath === undefined ? null : String(projectFilePath)'), steps: [] };
    results.variants.push(r);
    r.open = await close({ name: 'open', at: 0, end: 'settled' });
    for (const name of v.steps) {
      where = `${v.name}: ${name}`;
      r.steps.push(await step(v, name));
    }
  }
  results.accessors = await tb.evaluate('window.__bf.accessors');
  results.dropped = await tb.evaluate('window.__bf.dropped || 0');
} catch (e) {
  failed = `${where}: ${e.message}`;
  results.logAtFailure = await since(taken).catch(() => null);
}
results.failed = failed;
await tb.writeFile('results.json', JSON.stringify(results, null, 2), 'utf8');
tb.exit(failed ? 1 : 0);
