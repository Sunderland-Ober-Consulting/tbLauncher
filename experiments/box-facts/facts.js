// The facts plan/PLAN-commands-boxes.md rests on, the IDE's side. Run by facts.mjs:
//   tblaunch ide <project> ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {case, project, junk}. results.json under --out. A field's value is given as its length only.
const p = JSON.parse(await tb.readFile(tb.readDirs[0] + '/params.json', 'utf8'));
const LIMIT = 40000;
const J = JSON.stringify;
const facts = [];
let where = 'the start';
async function until(what, expression, ms = LIMIT) {
  const r = await tb.poll(() => tb.evaluate(expression).catch(() => null), { timeout: ms, interval: 100 });
  if (!r) throw new Error(`no ${what} in ${ms} ms`);
}
async function fact(name, act) {
  where = name;
  facts.push({ name, got: await act() });
  await tb.log(`facts: ${name}`);
}

// What a dialog model would read of the page: each box of modalDialogs, bottom to top
const READER = `window.__boxes = () => modalDialogs.map((d) => {
  const rect = (e) => { const r = e.getBoundingClientRect(); return r.width && r.height ? [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] : null; };
  const bar = d.querySelector(':scope > .modalTitleBar');
  const foot = d.querySelector(':scope > .msgBoxButtons');
  const body = [...d.children].filter((e) => e !== bar && e !== foot);
  const labelOf = (f) => (f.labels && f.labels[0] && f.labels[0].innerText) || f.getAttribute('aria-label') || f.placeholder || f.title || (f.previousElementSibling && f.previousElementSibling.innerText) || (f.parentElement && f.parentElement.innerText) || '';
  const fields = body.flatMap((e) => [...e.querySelectorAll('input, select, textarea')]);
  const text = body.map((e) => e.innerText || '').join('\\n').trim();
  return { title: bar ? bar.innerText.trim() : null, closeBox: !!(bar && bar.querySelector('.modalTitleBarCloseBtn')), body: body.map((e) => e.className).join(' | '), textLength: text.length, text: text.replace(/\\s+/g, ' ').slice(0, 120),
    buttons: foot ? [...foot.querySelectorAll('.msgBoxButton')].map((b) => ({ caption: b.innerText, focused: b.classList.contains('buttonFocused'), drawn: !!rect(b) })) : [],
    fields: fields.length, drawnFields: fields.filter(rect).length, firstFields: fields.filter(rect).slice(0, 5).map((f) => ({ tag: f.tagName.toLowerCase(), type: f.type, id: f.id || null, label: labelOf(f).trim().replace(/\\s+/g, ' ').slice(0, 40), length: String(f.value).length })),
    otherClickable: body.flatMap((e) => [...e.querySelectorAll('*')]).filter((e) => typeof e.onclick === 'function' && rect(e)).length, escape: !!d.escapeButton, bounds: rect(d) };
}); 0`;
const boxes = () => tb.evaluate('window.__boxes()');
const count = () => tb.evaluate('modalDialogs.length');
const escape = () => tb.evaluate(`{ const d = modalDialogs[modalDialogs.length - 1]; if (d) d.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } 0`);
const closeBox = () => tb.evaluate(`(() => { const d = modalDialogs[modalDialogs.length - 1]; const b = d && d.querySelector(':scope > .modalTitleBar .modalTitleBarCloseBtn'); if (b) b.onmouseup(); return !!b; })()`);
const press = (caption) => tb.evaluate(`(() => { const d = modalDialogs[modalDialogs.length - 1]; const b = d && [...d.querySelectorAll(':scope > .msgBoxButtons .msgBoxButton')].find((e) => e.innerText.trim() === ${J(caption)}); if (b) b.click(); return !!b; })()`);
const edit = async () => {
  const main = `/${await tb.ide.projectName()}/Sources/Main.twin`;
  await tb.ide.openFile(main, { line: 1, column: 1 });
  await tb.evaluate(`editor.executeEdits('facts', [{ range: new monaco.Range(1, 1, 1, 1), text: "' an edit\\n" }]); 0`);
  await until('unsaved change', 'projectIsDirty', 5000);
};

const ENABLED = `(() => { const out = []; for (const id of Object.keys(ideCommands)) { const c = ideCommands[id]; let on = true; try { if (c.defaultContext) on = !!evaluateExpression(c.defaultContext); } catch (e) { on = 'threw'; } if (on) out.push(id); } return out; })()`;

const cases = {
  async boxes() {
    for (const id of ['tbProject_New', 'tbProject_OpenRecent', 'tbHelp_ShowAboutWindow', 'tbHelp_ShowLicenceAgreement', 'tbIde_ShowIDEOptions', 'tbPanels_ShowManagePanelLayouts',
      'tbKeyboardShortcuts_ShowManageKeyboardShortcuts', 'tbThemes_ShowList', 'tbProject_ShowSettings', 'tbProject_ShowReferences', 'tbProject_Export']) {
      await fact(`the box of ${id}`, async () => {
        await tb.evaluate(`executeIdeCommand(${J(id)}, true); 0`);
        await tb.sleep(700);
        const up = await boxes();
        const how = [];
        if (up.length) {
          await escape();
          await tb.sleep(200);
          how.push(`Escape: ${up.length} -> ${await count()}`);
          if (await count()) {
            how.push(`close box ${await closeBox() ? 'pressed' : 'none'}`);
            await tb.sleep(200);
            how.push(`-> ${await count()}`);
          }
          if (await count()) await tb.evaluate('cancelAllModalDialogs(); 0');
        }
        return { up, closed: how.join(', '), locked: await tb.evaluate('lockUICount') };
      });
    }
  },
  async prompts() {
    await edit();
    await fact('the save prompt', async () => { await tb.evaluate('closeProjectSafely(() => {}); 0'); await tb.sleep(300); return boxes(); });
    await fact('its Cancel pressed', async () => ({ there: await press('Cancel'), left: await count(), loaded: await tb.evaluate('!!context.projectLoaded.value && projectIsDirty') }));
    await fact('the save prompt again, and Escape', async () => { await tb.evaluate('closeProjectSafely(() => {}); 0'); await tb.sleep(300); await escape(); await tb.sleep(200); return { left: await count(), loaded: await tb.evaluate('!!context.projectLoaded.value && projectIsDirty') }; });
    await fact('two boxes, one over the other', async () => { await tb.evaluate(`showModalNotification('the first'); showModalNotification('the second'); 0`); const up = await boxes(); await press('OK'); const then = await boxes(); await press('OK'); return { up: up.map((b) => b.text), then: then.map((b) => b.text), left: await count() }; });
    await fact('a progress box', async () => { await tb.evaluate('showModalProgressIndicator(true); 0'); const up = await boxes(); await escape(); const after = await count(); await tb.evaluate('hideModalProgressIndicator(); 0'); return { up, afterEscape: after, left: await count() }; });
    await fact('an element kept over a box shown again', () => tb.evaluate(`(() => { showModalNotification('kept'); const a = modalDialogs[0]; const same = a === modalDialogs[0]; hideModalDialog(); showModalNotification('kept'); const other = a !== modalDialogs[0]; hideModalDialog(); return { sameWhileUp: same, newEachTime: other }; })()`));
    await fact('an alert of the page', async () => { const t = Date.now(); await tb.evaluate(`setTimeout(() => { window.__before = performance.now(); alert('an alert of the facts job'); window.__after = performance.now(); }, 0); 0`); await tb.sleep(800); return { returnedAfterMs: await tb.evaluate('Math.round((window.__after || 0) - window.__before)'), waited: Date.now() - t }; });
    await fact('Save Changes pressed in the prompt', async () => { await tb.evaluate('window.__closed = 0; closeProjectSafely(() => { window.__closed = 1; }); 0'); await tb.sleep(300); const there = await press('Discard Changes'); await until('close', 'window.__closed === 1', 15000); return { there, left: await count(), loaded: await tb.evaluate('!!context.projectLoaded.value') }; });
    await fact('a project that fails to load', async () => { await tb.evaluate(`root.loadProject(${J(p.junk)}); 0`); await until('box with buttons', `modalDialogs.length > 0 && !!modalDialogs[modalDialogs.length - 1].querySelector('.msgBoxButton')`, 20000); await tb.sleep(300); return boxes(); });
  },
  async commands() {
    const enabled = async (name) => fact(name, async () => { const ids = await tb.evaluate(ENABLED); seen[name] = ids; return { enabled: ids.length }; });
    const seen = {};
    await fact('the table', () => tb.evaluate(`(() => { const ids = Object.keys(ideCommands); return { commands: ids.length, withContext: ids.filter((i) => ideCommands[i].defaultContext).length, noAction: ids.filter((i) => !ideCommands[i].internalAction), takeArgs: ids.filter((i) => ideCommands[i].internalAction && ideCommands[i].internalAction.length > 0), withKeys: ids.filter((i) => activeKeyBindings[i]).length }; })()`));
    await fact('some keys', () => tb.evaluate(`['tbProject_SaveAllChanges', 'tbDebug_StartOrContinue', 'tbDebug_StepInto', 'tbBuild_Start', 'tbProject_Open'].map((i) => [i, activeKeyBindings[i] || null, GetIdeCommandShortcutDescription(i) || null])`));
    await fact('what working out every enabled state costs, ms', () => tb.evaluate(`(() => { const all = []; for (let i = 0; i < 20; i++) { const t = performance.now(); ${ENABLED}; all.push(Math.round((performance.now() - t) * 100) / 100); } return all; })()`));
    await tb.evaluate(`window.__ctx = { calls: 0, changed: {} }; for (const n of Object.keys(context)) { const c = context[n]; if (!c || typeof c.setValue !== 'function') continue; const f = c.setValue; c.setValue = function (v) { window.__ctx.calls++; if (this.value !== v) window.__ctx.changed[n] = (window.__ctx.changed[n] || 0) + 1; return f.apply(this, arguments); }; } 0`);
    const changes = (name, act) => fact(name, async () => { const a = await tb.evaluate(ENABLED); await tb.evaluate('window.__ctx.calls = 0; window.__ctx.changed = {}; 0'); await act(); const b = await tb.evaluate(ENABLED); return { contextCalls: await tb.evaluate('window.__ctx.calls'), changed: await tb.evaluate('window.__ctx.changed'), enabledBefore: a.length, enabledAfter: b.length, turnedOn: b.filter((i) => !a.includes(i)).length, turnedOff: a.filter((i) => !b.includes(i)).length }; });
    await enabled('enabled after the open');
    await changes('an edit', edit);
    await changes('a second with nothing done', () => tb.sleep(1000));
    await changes('ten characters typed by the editor', () => tb.evaluate(`for (let i = 0; i < 10; i++) editor.trigger('facts', 'type', { text: 'x' }); 0`));
    await changes('a box up', () => tb.evaluate(`showModalNotification('a box'); 0`));
    await fact('a command executed with a box up', () => tb.evaluate(`(() => { const n = modalDialogs.length; executeIdeCommand('tbHelp_ShowAboutWindow', true); return { before: n, after: modalDialogs.length }; })()`));
    await tb.evaluate('cancelAllModalDialogs(); 0');
    await fact('the debugger commands with a project loaded', () => tb.evaluate(`['tbDebug_StartOrContinue', 'tbDebug_Stop', 'tbDebug_StepInto', 'tbDebug_Break', 'tbBuild_Start', 'tbProject_Close', 'tbProject_SaveAllChanges'].map((i) => [i, i in ideCommands && (!ideCommands[i].defaultContext || !!evaluateExpression(ideCommands[i].defaultContext))])`));
    await changes('the project closed', async () => { await tb.evaluate('window.__closed = 0; closeProjectNow(() => { window.__closed = 1; }); 0'); await until('close', 'window.__closed === 1', 15000); });
  },
  async notes() {
    const READ = `[msgBox1, msgBox2, msgBox3].map((b, i) => ({ shown: getComputedStyle(b).display !== 'none', text: [msgBox1text, msgBox2text, msgBox3text][i].innerText.replace(/\\s+/g, ' ').slice(0, 80), buttons: [...b.querySelectorAll('.inlineMsgBoxButtons > div')].map((e) => e.innerText) }))`;
    await fact('at the start', () => tb.evaluate(READ));
    await fact('one shown', () => tb.evaluate(`msgBox('note one'); ${READ}`));
    await fact('a second, with buttons', () => tb.evaluate(`window.__pressed = null; msgBox('note two', ['Yes please', 'No'], (c) => { window.__pressed = c; }); ${READ}`));
    await fact('3 s later', async () => { await tb.sleep(3000); return tb.evaluate(READ); });
    await fact('two more', () => tb.evaluate(`msgBox('note three'); msgBox('note four'); ${READ}`));
    await fact('the button of the second pressed', () => tb.evaluate(`(() => { const e = [...document.querySelectorAll('.inlineMsgBoxButtons > div')].find((x) => x.innerText === 'Yes please'); if (e) e.click(); return { found: !!e, pressed: window.__pressed }; })()`));
    await fact('after it', async () => { await tb.sleep(600); return tb.evaluate(READ); });
    await fact('the newest closed by its close button', async () => { await tb.evaluate(`closeMsgBox1.click(); 0`); await tb.sleep(600); return tb.evaluate(READ); });
    await fact('15 s after that', async () => { await tb.sleep(15000); return tb.evaluate(READ); });
  },
  async pickers() {
    for (const [name, code] of [['tbProject_Open', `executeIdeCommand('tbProject_Open', true)`], ['tbProject_SaveAs', `executeIdeCommand('tbProject_SaveAs', true)`], ['tbFileSystem_ImportFile', `executeIdeCommand('tbFileSystem_ImportFile', true)`],
      ['openProjectVBP', 'openProjectVBP()'], ['openProjectFromFolder', 'openProjectFromFolder()'], ['tbProject_Export', `executeIdeCommand('tbProject_Export', true)`]]) {
      await fact(`the host call of ${name}`, async () => { await tb.evaluate(`${code}; 0`); await tb.sleep(800); const up = await count(); if (up) await tb.evaluate('cancelAllModalDialogs(); 0'); return { boxesAfterCancel: up, loaded: await tb.evaluate('!!context.projectLoaded.value') }; });
    }
  },
};

let failed = null;
try {
  await until('loaded project', `!!context.projectLoaded.value && !lockUICount`);
  await tb.evaluate(READER);
  await cases[p.case]();
} catch (e) {
  failed = `${where}: ${e.message}`;
}
await tb.writeFile('results.json', J({ facts, failed }, null, 2), 'utf8');
tb.exit(failed ? 1 : 0);
