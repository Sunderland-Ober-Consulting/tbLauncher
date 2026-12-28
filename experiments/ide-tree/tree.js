// jobs/ide-tree.job.json's IDE side (plan/PLAN-ide-tree.md, step 5): `tblaunch ide <folder> --export`, driven by tree.mjs.
// <read>\params.json: {scenario, file, marker, line, outside, outsideText, flag, add, addText, del, saveAs}.
//   save      saves with nothing changed
//   edit      types a comment at the end of `line` of `file` (found by `marker`), saves
//   outside   writes `outsideText` over the tree's `outside` file (under --out), then edits and saves as `edit`
//   wait      waits until `flag` is in the read folder (tree.mjs's second IDE on the same tree has run), up to 60 s
//   adddel    creates `add` (a path in the project) holding `addText` and deletes `del`, as the page's explorer does
//             (fs CreateFileWithContent and Delete), then saves
//   saveas    edits and saves as `edit` (' r1), types ' r2 after it, asks for Save As to `saveAs` (a path under --out;
//             root SaveProjectAs, as the page sends it once its dialog is answered), and saves again
//   build     `steps` in turn, the target set to `arch` first: ["save"]; ["build"] and ["clean"], the page's commands, to
//             the build's end; ["set", key, value], a setting changed as Project Settings' Apply does it, to the
//             compiler's word that it has it (push 235: no restart)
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
async function edit(text = " ' r1") {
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
  await tb.page.type(text);
}
// a request on one of the page's sockets, with the page's own request functions: {code, bytes}
async function ask(what, js) {
  const r = await tb.evaluate(`new Promise((done) => {
    const end = setTimeout(() => done({ timeout: true }), 10000);
    const ans = (code, payload) => { clearTimeout(end); done({ code, bytes: payload ? payload.byteLength : 0 }); };
    ${js}
  })`, { awaitPromise: true });
  await tb.log(`tree: ${what}: ${JSON.stringify(r)}`);
  if (r.timeout) throw new Error(`${what} had no answer within 10 s`);
  return r;
}
// an fs push the page received since `since`, from the relay's ev lines, up to 10 s
async function pushed(since, re, what) {
  const ev = await tb.waitFor('ev', { since, timeout: 10000, test: (m) => re.test(m.text) });
  await tb.log(`tree: ${what}: ${ev.text}`);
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
} else if (p.scenario === 'adddel') {
  const add = `/${name}/${p.add}`;
  const del = `/${name}/${p.del}`;
  let since = tb.seq();
  await ask(`fs CreateFileWithContent ${add}`, `fs.webSocket.request2a(3, 0, 0, ${JSON.stringify(add)}, ${JSON.stringify(p.addText)}, ans)`);
  await pushed(since, /^fs push .*(Created|255)/, 'created');
  since = tb.seq();
  await ask(`fs Delete ${del}`, `fs.webSocket.request1(5, ${JSON.stringify(del)}, ans)`);
  await pushed(since, /^fs push .*(Deleted|253)/, 'deleted');
  await save();
} else if (p.scenario === 'saveas') {
  await edit();
  await save();
  await edit(" ' r2");
  await ask(`root SaveProjectAs ${p.saveAs}`, `root.webSocket.request1(RequestSaveProjectAs, ${JSON.stringify(p.saveAs)}, ans)`);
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
} else if (p.scenario === 'build') {
  const settled = async (since) => tb.ide.settled({ since, timeout: 45000 });
  if ((await tb.ide.target()) !== p.arch) {
    const since = tb.seq();
    await tb.ide.setTarget(p.arch);
    await settled(since);
  }
  for (const [what, key, value] of p.steps) {
    const since = tb.seq();
    if (what === 'save') {
      await save();
    } else if (what === 'set') {
      await tb.evaluate(`new Promise((done) => {
        const node = Object.values(fs.tree.rootFolder.entries)[0].entries['settings'];
        fs.readFile(node, (code, data) => {
          const s = JSON.parse(new TextDecoder().decode(data));
          s[${JSON.stringify(key)}] = ${JSON.stringify(value)};
          fileHandler_config.saveSettings(node, s);
          done(true);
        });
      })`, { awaitPromise: true });
      // applied with no restart: push 235
      await tb.waitFor('ev', { since, timeout: 10000, test: (m) => /SettingsFileChangedHot/.test(m.text) });
    } else {
      if (!(await tb.poll(() => tb.evaluate('licenceIsSet && !lockUICount'), { timeout: 15000, interval: 100 }))) throw new Error('the page would not take a build');
      await tb.ide.command(what === 'clean' ? 'tbBuild_Clean' : 'tbBuild_Start');
      // push 236 comes at the end of a build, its [RunAfterBuild] procedure's run included; a clean has its reply alone
      await tb.waitFor('ev', { since, timeout: 20000, test: (m) => (what === 'clean' ? /doBuild answered/ : /BuildCompleted/).test(m.text) });
    }
    await tb.log(`tree: ${what} done`);
  }
} else {
  throw new Error(`no scenario ${p.scenario}`);
}
