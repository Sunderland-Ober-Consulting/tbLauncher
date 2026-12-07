// Stage 6, shoot_docs's setups on the runner (plan/PLAN-webview-ide.md section 27): the settings-symbols setup,
// Project > References with the libraries' symbol aliases, dark and then light, as scripts/shoot_docs.mjs takes it,
// on the project that `s5/stage-sample.mjs --setup settings-symbols` stages (the sample with
// test/shots/settings/symbols.json):
//   tblaunch ide <work>\project.twinproj --size 1280x880 --settings <app> --no-save --answer-dialogs --exit-after 300
//         --script <this file> --out <dir> --read <the docs repo's docs folder>
// Exit 0 when every picture equals its docs file, else the count that differ. s5/node-tb.mjs --project runs it
// against the shipped IDE.
const lib = await tb.require('shoot-lib.js');
const docs = tb.readDirs[0];
if (!docs) throw new Error('give the docs folder with --read');
const t0 = Date.now();
const { settled, differed } = await lib.prepareSample();
await tb.log(`prepared at ${Date.now() - t0} ms; settled ${JSON.stringify(settled)}; page defaults: ${differed.length ? differed.join('; ') : 'all as default'}`);

const shots = [
  lib.settingsShot('Features/Packages/Images/LibrarySymbols.png', {
    command: lib.LIBRARY_REFERENCES,
    ready: lib.referencesAnswered,
    clipOf: async (m) => {
      const alias = await lib.shownRect('.referencesListColSymbolOverride');
      return { x: m.x, y: m.y, width: m.width, height: alias.y + alias.height + 10 - m.y };
    },
  }),
];
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
