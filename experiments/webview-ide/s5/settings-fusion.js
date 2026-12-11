// Stage 6, shoot_docs's setups on the runner (plan/PLAN-webview-ide.md section 27): the settings-fusion setup,
// Project > References scrolled to its Locale to Fusion columns, dark and then light, as scripts/shoot_docs.mjs takes
// it, on the project that `s5/stage-sample.mjs --setup settings-fusion` stages (the sample with
// test/shots/settings/fusion.json):
//   tblaunch ide <work>\project.twinproj --size 1280x880 --settings <app> --no-save --answer-dialogs --exit-after 300
//         --script <this file> --out <dir> --read <the docs repo's docs folder>
// Exit 0 when every picture equals its docs file, else the count that differ. s5/node-tb.mjs --project runs it
// against the shipped IDE.
const lib = await tb.require('shoot-lib.js');
const docs = tb.readDirs[0];
if (!docs) throw new Error('give the docs folder with --read');
const t0 = Date.now();
const { settled, differed } = await lib.prepareSample();
// shoot_docs's prepareFusion: the Fusion references make the compiler write a line to the DEBUG CONSOLE that names
// the temporary folder, so the console is emptied with a click on its Clear button. The compiler writes it before it
// starts the compile that has settled here, on the debugger channel: once it has answered a request made there now,
// the page has the line.
const answered = await tb.evaluate(`new Promise((done) => {
  setTimeout(() => done(false), 20000);
  debugSocket.request("threads", {}, () => done(true));
})`, { awaitPromise: true });
if (!answered) throw new Error('the compiler did not answer on its debugger channel within 20 s');
const lines = await tb.evaluate('debugConsoleContent.dataNodes.length');
await lib.clearConsole();
await lib.parkMouse();
await tb.log(`the DEBUG CONSOLE had ${lines} line(s), and is empty`);
await tb.log(`prepared at ${Date.now() - t0} ms; settled ${JSON.stringify(settled)}; page defaults: ${differed.length ? differed.join('; ') : 'all as default'}`);

const shots = [
  lib.settingsShot('Features/Images/569100769-f1f2790a-0094-4843-809f-a8a9e928fd41.png', {
    command: lib.LIBRARY_REFERENCES,
    ready: lib.referencesAnswered,
    // the table scrolled right to the Locale to Fusion columns, from the label to the list's foot
    async prepare() {
      await tb.evaluate(`(() => {
  const l = [...document.querySelectorAll(".referencesListNewOuter")].find((e) => e.getBoundingClientRect().width > 0);
  l.scrollLeft = l.scrollWidth;
})()`);
      await lib.frames();
    },
    // shoot_docs's clip since BETA 1052's references setting (docs repo scripts/shoot_docs.mjs): from the setting's
    // NAME, the rail left out
    clipOf: async () => {
      const label = await lib.shownRect(lib.settingPart('project.references', 'NAME'));
      const list = await lib.shownRect('.referencesListNewOuter');
      const x = label.x - 12;
      return { x, y: label.y - 12, width: list.x + list.width + 12 - x, height: list.y + list.height + 8 - (label.y - 12) };
    },
  }),
];
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
