// The facts plan/PLAN-pin-0.25.md's step 2 (the compiler model) rests on, the IDE's side. Run by facts.mjs:
//   tblaunch ide <work>\problems-facts.twinproj ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {unit, rounds}. Every unit opens projects/problems-facts (errors, warnings, hints and infos in
// files whose base names sort differently by case) and waits for its first settle. From the page's start, a
// MutationObserver logs each change of the services badge and the licence badge (window.__factsBadges). Then:
//   problems  the Problems panel's rows in the order shown, its four counters and problemsPanelOptions, for each
//             filter state the panel's own commands give (tbProblems_TurnShow*); the filters as the page saves them
//             in the project's meta state (saveProjectMetaState, its host call caught); and all of it again after
//             tbCompiler_Restart
//   status    both badges (text, tooltip, classes) at the settle, the badge log, and the add-ins as the compiler
//             reports them (root.getAddinsList, root request 32) with the folder they are loaded from
//   restart   tbCompiler_Restart `rounds` times, each after the last settle: the relay's events, the page's
//             autoRestartHistory, the target, the badges
//   target    tbBuild_SwitchToWin64, tbBuild_SwitchToWin32, then the toolbar's list set to nocompile, win32, win64
//             and win32 (tb.ide.setTarget): the same, for each
//   crash     the main compiler ended from outside `rounds` times, or until Safe Mode: the script writes
//             kill-<n>.txt (the pid) under --out, facts.mjs ends that process, and the script waits for the relay's
//             compilerEnded and then a settle or Safe Mode
// results.json under --out has it all. Exit 0 when every step was measured (whatever the facts are), 1 when one could
// not be. No licence key is read: the licence badge's text is the edition.
const t0 = Date.now();
const ms = () => Date.now() - t0;
const p = JSON.parse(await tb.readFile(tb.readDirs[0] + '/params.json', 'utf8'));
const LIMIT = 60000;

// the relay's events since an index, without the log's lines, each with the members that tell them apart
const KEEP = ['pid', 'why', 'round', 'problems', 'files', 'crashed', 'additional', 'byLimit', 'byQuiet'];
const brief = (m) => {
  const o = { event: m.event };
  for (const k of KEEP) if (m[k] !== undefined) o[k] = m[k];
  return o;
};
const eventsSince = (s) => tb.events(s).filter((m) => !['ev', 'console', 'cdp'].includes(m.event)).map(brief);

const BADGES = `(() => {
  const cls = (e) => [...e.classList].filter((c) => /^services/.test(c));
  return {
    services: { text: compilerStatus.innerText, tooltip: compilerStatusOuter.title, cls: cls(compilerStatusOuter) },
    licence: { text: compilerLicence.innerText, tooltip: compilerLicenceOuter.title, cls: cls(compilerLicenceOuter),
      isSet: typeof licenceIsSet === 'undefined' ? null : !!licenceIsSet },
    target: buildConfigSelector.value,
    pid: (root && root.compilerProcessId) || 0,
    restartHistory: autoRestartHistory.length,
  };
})()`;
const badges = () => tb.evaluate(BADGES);

// the panel's shown rows, in order: a file's header, then its rows (as the page's own Copy All walks them)
const ROWS = `(() => {
  const d = problemsPanel.tree.view.data;
  const out = [];
  for (let t = 1, n = 0; n < 100000; n++) {
    t = d.getNextVisibleNode2(t, false, true);
    if (!t) break;
    const e = d.generateNodeInfo(t);
    if (e.getCustomData(PROBLEMSPANEL_CUSTOMPROPERTY_TYPE) === PROBLEMSPANEL_CUSTOMPROPERTY_TYPE0_FILEHEADER) {
      out.push({ file: e.getCustomData(PROBLEMSPANEL_CUSTOMPROPERTY_TYPE0_FILEHEADER_URL), caption: e.getCaption(), expanded: e.isExpanded() });
    } else {
      const i = getProblemInfo(e);
      out.push({ severity: e.getCustomData(PROBLEMSPANEL_CUSTOMPROPERTY_TYPE1_DIAGNOSTIC_SEVERITY),
        code: i ? i.errorCode : null, line: i ? i.lineNum : null, column: i ? i.charNum : null, message: i ? String(i.msg).slice(0, 160) : null });
    }
  }
  return out;
})()`;
const COUNTERS = `(() => {
  const one = (e) => ({ text: e.innerText.trim(), unselected: e.classList.contains('statusUnselected') });
  return { errors: one(statusErrorsDiv), warnings: one(statusWarningsDiv), hints: one(statusHintsDiv), infos: one(statusInfosDiv) };
})()`;
// the meta state the page would save now, its host call caught and not made
const META = `(() => {
  const was = window.HostSaveProjectMetaState;
  let got = null;
  window.HostSaveProjectMetaState = (s) => { got = s; };
  try { saveProjectMetaState(); } finally { window.HostSaveProjectMetaState = was; }
  let o = null;
  try { o = got ? JSON.parse(got) : null; } catch (e) {}
  return { loaded: !!projectMetaStateLoaded, saved: got !== null, problemsPanelOptions: o ? o.problemsPanelOptions : null };
})()`;

async function look(label) {
  await tb.page.frames(2);
  return {
    label,
    filters: await tb.evaluate('({ ...problemsPanelOptions })'),
    // what the panel hides, which the options say only once resyncProblemsPanelOptions has run
    hidden: await tb.evaluate(`(() => { const d = problemsPanel.tree.view.data; return [d.hideGroup1, d.hideGroup2, d.hideGroup3, d.hideGroup4].map((h) => !!h); })()`),
    counters: await tb.evaluate(COUNTERS),
    rows: await tb.evaluate(ROWS),
  };
}

// the next settle since s, or Safe Mode since s and the Safe Mode compiler's own `compiler` event
async function settleOrSafe(s) {
  const r = await tb.poll(
    async () => {
      const es = tb.events(s);
      const settled = es.find((m) => m.event === 'settled');
      if (settled) return { how: 'settled', settled: brief(settled) };
      const safe = es.find((m) => m.event === 'safeMode');
      if (safe && es.some((m) => m.event === 'compiler' && m.pid === safe.pid)) return { how: 'safeMode', safeMode: brief(safe) };
      return null;
    },
    { timeout: LIMIT, interval: 100 },
  );
  if (!r) throw new Error(`neither a settle nor Safe Mode ${LIMIT} ms on; events ${JSON.stringify(eventsSince(s))}`);
  return r;
}

const results = { unit: p.unit };
let failed = null;
try {
  // the badges exist once the page's connection manager is up
  const up = await tb.poll(
    () => tb.evaluate(`typeof compilerStatusOuter !== 'undefined' && !!compilerStatusOuter && typeof compilerLicenceOuter !== 'undefined' && !!compilerLicenceOuter`),
    { timeout: LIMIT, interval: 100 },
  );
  if (!up) throw new Error('the badges never came');
  await tb.evaluate(`(() => {
    const log = (window.__factsBadges = []);
    const t0 = performance.now();
    const note = () => {
      const e = { services: compilerStatus.innerText, tooltip: compilerStatusOuter.title, licence: compilerLicence.innerText };
      const last = log[log.length - 1];
      if (last && last.services === e.services && last.tooltip === e.tooltip && last.licence === e.licence) return;
      log.push({ at: Math.round(performance.now() - t0), ...e });
    };
    const o = new MutationObserver(note);
    for (const e of [compilerStatusOuter, compilerLicenceOuter]) {
      o.observe(e, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title', 'class'] });
    }
    note();
  })()`);
  results.observerAtMs = ms();
  await tb.waitFor('compiler', { since: 0, timeout: LIMIT });
  const first = await tb.ide.settled({ since: 0, timeout: LIMIT });
  results.first = { atMs: ms(), settled: brief(first), badges: await badges() };
  await tb.log(`facts: settled at ${ms()} ms: ${JSON.stringify(results.first)}`);

  if (p.unit.startsWith('problems')) {
    const looks = [await look('default')];
    for (const [command, label] of [
      ['tbProblems_TurnShowHintsOn', 'hints on'],
      ['tbProblems_TurnShowInfosOn', 'hints and infos on'],
      ['tbProblems_TurnShowHintsOff', 'infos on'],
      ['tbProblems_TurnShowErrorsOff', 'infos on, errors off'],
      ['tbProblems_TurnShowErrorsOn', 'infos on'],
      ['tbProblems_TurnShowHintsOn', 'all on'],
    ]) {
      await tb.ide.command(command);
      looks.push(await look(label));
    }
    results.looks = looks;
    results.meta = await tb.evaluate(META);
    const s = tb.seq();
    await tb.ide.command('tbCompiler_Restart');
    const out = await settleOrSafe(s);
    results.afterRestart = { end: out, events: eventsSince(s), ...(await look('after a restart')), meta: await tb.evaluate(META) };
  } else if (p.unit.startsWith('status')) {
    results.atSettle = await badges();
    results.addins = await tb.evaluate(`new Promise((done) => root.getAddinsList((list) => done({ list, commonFolderRootPath })))`, { awaitPromise: true });
    // the licence badge is set by the compiler's push 250 (KeyValidationResult): up to 10 s more for it. Of the key,
    // only whether the page holds one of a licence's length; never the key
    const LICENCE = `(() => ({ text: compilerLicence.innerText, keyHeld: typeof licenceKey === 'string' && licenceKey.length >= 84,
      result: typeof g_LicenceKeyResult === 'undefined' ? null : g_LicenceKeyResult }))()`;
    const t = ms();
    const set = await tb.poll(async () => { const l = await tb.evaluate(LICENCE); return l.result !== null ? l : null; }, { timeout: 10000, interval: 100 });
    results.licence = { ...(set || (await tb.evaluate(LICENCE))), waitedMs: ms() - t, came: !!set };
  } else if (p.unit.startsWith('restart')) {
    results.rounds = [];
    for (let n = 1; n <= p.rounds; n++) {
      const before = await badges();
      const s = tb.seq();
      const t = ms();
      await tb.ide.command('tbCompiler_Restart');
      const out = await settleOrSafe(s);
      const round = { n, before, ms: ms() - t, end: out, events: eventsSince(s), after: await badges(), dialogs: await tb.ide.dialogs() };
      results.rounds.push(round);
      await tb.log(`facts: ${JSON.stringify(round)}`);
      if (out.how === 'safeMode') break;
    }
  } else if (p.unit.startsWith('target')) {
    results.steps = [];
    for (const [how, what] of [
      ['command', 'tbBuild_SwitchToWin64'],
      ['command', 'tbBuild_SwitchToWin32'],
      ['list', 'nocompile'],
      ['list', 'win32'],
      ['list', 'win64'],
      ['list', 'win32'],
    ]) {
      const before = await badges();
      const s = tb.seq();
      const t = ms();
      if (how === 'command') await tb.ide.command(what);
      else await tb.ide.setTarget(what);
      const out = await settleOrSafe(s);
      const step = { how, what, before, ms: ms() - t, end: out, events: eventsSince(s), after: await badges(), dialogs: await tb.ide.dialogs() };
      results.steps.push(step);
      await tb.log(`facts: ${JSON.stringify(step)}`);
      await tb.ide.resetUi();
    }
  } else if (p.unit.startsWith('crash')) {
    results.rounds = [];
    for (let n = 1; n <= p.rounds; n++) {
      const before = await badges();
      if (!before.pid) throw new Error(`round ${n}: the page has no compiler pid`);
      const s = tb.seq();
      const t = ms();
      await tb.writeFile(`kill-${n}.txt`, String(before.pid), 'utf8');
      const ended = await tb.waitFor('compilerEnded', { since: s, timeout: 30000, test: (m) => m.pid === before.pid });
      const endedMs = ms() - t;
      const out = await settleOrSafe(s);
      const round = { n, before, endedMs, ms: ms() - t, why: ended.why, end: out, events: eventsSince(s), after: await badges(), dialogs: await tb.ide.dialogs() };
      results.rounds.push(round);
      await tb.log(`facts: ${JSON.stringify(round)}`);
      await tb.ide.resetUi();
      if (out.how === 'safeMode') break;
    }
  } else {
    throw new Error(`no such unit: ${p.unit}`);
  }
  results.badgeLog = await tb.evaluate('window.__factsBadges');
} catch (e) {
  failed = e.message;
  try {
    results.badgeLog = await tb.evaluate('window.__factsBadges');
  } catch (e2) {}
}
results.failed = failed;
await tb.writeFile('results.json', JSON.stringify(results, null, 2), 'utf8');
tb.exit(failed ? 1 : 0);
