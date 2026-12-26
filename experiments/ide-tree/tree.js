// jobs/ide-tree.job.json's IDE side (plan/PLAN-ide-tree.md, step 5): `tblaunch ide <folder> --export`, driven by tree.mjs.
// <read>\params.json: {scenario, file, marker, line, outside, outsideText, flag}.
//   save      saves with nothing changed
//   edit      types a comment at the end of `line` of `file` (found by `marker`), saves
//   outside   writes `outsideText` over the tree's `outside` file (under --out), then edits and saves as `edit`
//   wait      waits until `flag` is in the read folder (tree.mjs's second IDE on the same tree has run), up to 60 s
// Then it returns: the exit code is the run's (0, or 9 when the tree was not written back). A step that cannot be
// done throws (exit 1).
const p = JSON.parse(await tb.readFile(tb.readDirs[0] + '/params.json', 'utf8'));
const SAVED = /^fs SaveProject answered code (\d+)/;

await tb.waitFor('compiler', { since: 0, timeout: 60000 });
await tb.ide.settled({ since: 0, timeout: 60000 });
const name = await tb.ide.projectName();
await tb.log(`tree: ${p.scenario} on ${name}`);

async function save() {
  const since = tb.seq();
  await tb.ide.command('tbProject_SaveAllChanges');
  const ev = await tb.waitFor('ev', { since, timeout: 10000, test: (m) => SAVED.test(m.text) });
  await tb.log(`tree: saved, ${ev.text}`);
  if (SAVED.exec(ev.text)[1] !== '1') throw new Error(`the save answered ${ev.text}`);
}
async function edit() {
  await tb.ide.openFile(`/${name}/${p.file}`, { line: p.line, column: 1 });
  const at = await tb.evaluate(`(() => {
    const ed = monaco.editor.getEditors().find((e) => (e.getModel()?.getValue() ?? '').includes(${JSON.stringify(p.marker)}));
    if (!ed) return null;
    const m = ed.getModel();
    ed.focus();
    ed.setPosition({ lineNumber: ${p.line}, column: m.getLineMaxColumn(${p.line}) });
    return m.getLineContent(${p.line});
  })()`);
  if (at === null) throw new Error(`no code editor holds ${p.marker}`);
  await tb.page.type(" ' r1");
}

if (p.scenario === 'save') {
  await save();
} else if (p.scenario === 'edit') {
  await edit();
  await save();
} else if (p.scenario === 'outside') {
  await tb.writeFile(p.outside, p.outsideText, 'utf8');
  await tb.log(`tree: wrote ${p.outside} from outside the IDE`);
  await edit();
  await save();
} else if (p.scenario === 'wait') {
  const seen = await tb.poll(async () => {
    try {
      await tb.readFile(tb.readDirs[0] + '/' + p.flag, 'utf8');
      return true;
    } catch {
      return false;
    }
  }, { timeout: 60000, interval: 250 });
  if (!seen) throw new Error(`${p.flag} did not come within 60 s`);
} else {
  throw new Error(`no scenario ${p.scenario}`);
}
