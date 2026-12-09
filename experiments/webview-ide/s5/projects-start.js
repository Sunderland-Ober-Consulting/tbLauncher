// Stage 6, shoot_docs's setups on the runner (plan/PLAN-webview-ide.md section 28): the projects-start setup, the IDE
// with no project: the Recent tab of New / Open Project with an entry whose file is gone, double-clicked, the box
// over the dialog (Failed_To_Load), dark and then light, as scripts/shoot_docs.mjs takes it:
//   tblaunch ide --size 1280x880 --settings <app> --no-save --answer-dialogs --exit-after 300
//         --script <this file> --out <dir> --read <the docs repo's docs folder>
// Exit 0 when every picture equals its docs file, else the count that differ. s5/node-tb.mjs runs it against the
// shipped IDE.
const lib = await tb.require('shoot-lib.js');
const docs = tb.readDirs[0];
if (!docs) throw new Error('give the docs folder with --read');
const t0 = Date.now();
const differed = await lib.prepareNoProject();
await tb.log(`prepared at ${Date.now() - t0} ms; page defaults: ${differed.length ? differed.join('; ') : 'all as default'}`);

// the Recent tab's entries for Failed_To_Load: paths of projects that do not exist (the first is double-clicked), in
// place of the user's own list, in the page only
const RECENT_GONE = ['C:\\Projects\\Inventory\\Inventory.twinproj', 'C:\\Projects\\MyProject\\MyProject.twinproj', 'C:\\Projects\\Reports\\Reports.twinproj'];
// the recent list the New / Open Project dialog shows, from the next time it opens: the projects' paths, each shown as
// both its name and its path (shoot_docs's setRecents: BETA 1052's dialog reads __tbRecents, which shoot-lib's
// PAGE_DEFAULTS answers, and an older one HostGetRecentsList)
const setRecents = (paths) =>
  tb.evaluate(`window.__tbRecents = ${JSON.stringify(paths.join('?'))};
window.HostGetRecentsList = (e) => {
  e.classList.add("frontPageListViewLIST");
  listviewFromArray(e, ${JSON.stringify(paths.map((p) => ({ name: p, projectPath: p })))}, () => {});
}`);
// shoot_docs's recentRow: the row of the dialog's Recent section whose project path is `path`, a third of the way in
const recentRow = (path) =>
  tb.evaluate(`(() => {
  const e = [...document.querySelectorAll("#fp2root .fp2-row")].find((x) => x.getBoundingClientRect().width && x.fp2Item?.projectPath === ${JSON.stringify(path)});
  const r = e && e.getBoundingClientRect();
  return r ? { x: r.x + r.width / 3, y: r.y + r.height / 2 } : null;
})()`);

const failedShot = {
  out: 'IDE/Projects/Images/Failed_To_Load.png',
  async take(want) {
    await lib.resetUi();
    await setRecents(RECENT_GONE);
    try {
      await lib.command('tbProject_OpenRecent');
      if (!(await lib.waitModal('New / Open', { timeout: 10000 }))) throw new Error('Open Recent opened no dialog');
      await lib.dialogStill();
      const row = await recentRow(RECENT_GONE[0]);
      if (!row) throw new Error('the Recent tab does not list the entry');
      await lib.mouseMove(row.x, row.y);
      for (const clickCount of [1, 2]) {
        for (const type of ['mousePressed', 'mouseReleased']) {
          await tb.cdp('Input.dispatchMouseEvent', { type, x: row.x, y: row.y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount });
        }
      }
      const box = await tb.poll(async () => (await lib.modals()).find((m) => m.title === 'twinBASIC') ?? null, { timeout: 15000, interval: 150 });
      if (!box) throw new Error('the double-click on a project that is gone asked nothing');
      await lib.dialogStill();
      await tb.evaluate('document.activeElement?.blur?.()');
      await lib.parkMouse();
      await lib.frames();
      const shown = (await lib.modals()).reduce((u, m) => lib.union(u, m));
      return await lib.capture(lib.snapOut(shown), { want });
    } finally {
      if ((await lib.modals()).some((m) => m.title === 'twinBASIC')) await lib.closeModal('Keep It');
      await lib.resetUi();
      await setRecents([]);
    }
  },
};

const shots = [failedShot];
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
