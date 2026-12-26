// The facts plan/PLAN-ide-tree.md's step 1 measures, the IDE's side: each save as the relay sees it. Run by facts.mjs:
//   tblaunch ide <work>\serve1.twinproj --no-update-recent-files ... --script <this file> --out <work>\script-out --read <work>
// <work>\params.json: {project, file, marker, line, rounds}: `marker` is text of `file`, by which its editor is found. Round 0 saves with nothing changed (SaveProject only); each round
// after it types a comment at the end of `line` of `file` as real keys, then saves (Ctrl+S's command). For each save:
// the relay's line for fs SaveProject's reply (the project file read by tblaunch as the reply came), the file read
// again here at once and 1 s later, and a copy, save-<n>.twinproj, under --out. results.json under --out has it all.
// Exit 0 when every round was measured (whatever the facts are), 1 when one could not be.
const t0 = Date.now();
const ms = () => Date.now() - t0;
const p = JSON.parse(await tb.readFile(tb.readDirs[0] + '/params.json', 'utf8'));

const fnv = (b) => {
  let h = 0x811c9dc5;
  for (const x of b) h = Math.imul(h ^ x, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
};
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const readProject = async () => {
  const b64 = await tb.readFile(p.project, 'base64');
  const b = bytes(b64);
  return { b64, size: b.length, fnv: b.length ? fnv(b) : 'none' };
};
const SAVED = /^fs SaveProject answered code (\d+)(?:; the project file has (\d+) bytes, fnv (\w+), settings readable (.*))?/;

// the page may still be loading when the script starts: tb.ide.settled reads its globals, so the compiler comes first
await tb.waitFor('compiler', { since: 0, timeout: 60000 });
const settled = await tb.ide.settled({ since: 0, timeout: 60000 });
await tb.log(`facts: settled at ${ms()} ms: ${JSON.stringify(settled)}`);
const name = await tb.ide.projectName();
const uri = `/${name}/${p.file}`;
const results = { project: p.project, name, rounds: [] };

let failed = null;
for (let n = 0; n <= p.rounds && !failed; n++) {
  const round = { n };
  try {
    if (n > 0) {
      await tb.ide.openFile(uri, { line: p.line, column: 1 });
      const at = await tb.evaluate(`(() => {
        const eds = monaco.editor.getEditors();
        const ed = eds.find((e) => (e.getModel()?.getValue() ?? '').includes(${JSON.stringify(p.marker)}));
        if (!ed) return { none: eds.map((e) => String(e.getModel()?.uri)) };
        const m = ed.getModel();
        ed.focus();
        ed.setPosition({ lineNumber: ${p.line}, column: m.getLineMaxColumn(${p.line}) });
        return m.getLineContent(${p.line});
      })()`);
      if (typeof at !== 'string') throw new Error(`no code editor holds ${p.marker}; the editors: ${JSON.stringify(at?.none)}`);
      await tb.page.type(` ' r${n}`);
      round.typed = ` ' r${n}`;
    }
    const since = tb.seq();
    await tb.ide.command('tbProject_SaveAllChanges');
    const sent = ms();
    const ev = await tb.waitFor('ev', { since, timeout: 10000, test: (m) => SAVED.test(m.text) });
    const got = ms();
    const [, code, size, fnvAt, readable] = SAVED.exec(ev.text);
    Object.assign(round, { code: Number(code), afterMs: got - sent, atReply: size ? { size: Number(size), fnv: fnvAt, readable } : null });
    const now = await readProject();
    round.atOnce = { size: now.size, fnv: now.fnv };
    await tb.sleep(1000);
    const later = await readProject();
    round.later = { size: later.size, fnv: later.fnv };
    await tb.writeFile(`save-${n}.twinproj`, later.b64, 'base64');
    round.whole = !!round.atReply && round.atReply.size === later.size && round.atReply.fnv === later.fnv;
  } catch (e) {
    failed = `round ${n}: ${e.message}`;
    round.error = e.message;
  }
  results.rounds.push(round);
  await tb.log(`facts: ${JSON.stringify(round)}`);
}
results.failed = failed;
await tb.writeFile('results.json', JSON.stringify(results, null, 2), 'utf8');
tb.exit(failed ? 1 : 0);
