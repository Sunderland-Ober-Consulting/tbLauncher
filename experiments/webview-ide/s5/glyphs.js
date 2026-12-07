// Stage 5: the docs repo's `glyphs` pictures (plan/PLAN-webview-ide.md section 22): the IDE's own icons as the docs
// show them inline, 14 of them (the Project Explorer's buttons and tree icons, the Add submenu's icons, the DEBUG
// CONSOLE's buttons, WATCHES' Clear with the panel floated), each in the dark theme and then the light one, as
// scripts/shoot_docs.mjs takes them, on the sample project that s5/stage-sample.mjs stages:
//   tblaunch ide <work>\project.twinproj --size 1280x880 --settings <app> --no-save --answer-dialogs --exit-after 180
//         --script <this file> --out <dir> --read <the docs repo's docs folder>
// Each is written to --out under its docs path and compared with the docs file byte for byte. Exit 0 when every
// picture equals its docs file, else the count that differ. s5/node-tb.mjs --project runs it against the shipped IDE.
const lib = await tb.require('shoot-lib.js');
const docs = tb.readDirs[0];
if (!docs) throw new Error('give the docs folder with --read');
const t0 = Date.now();
const { settled, differed } = await lib.prepareSample();
await tb.log(`prepared at ${Date.now() - t0} ms; settled ${JSON.stringify(settled)}; page defaults: ${differed.length ? differed.join('; ') : 'all as default'}`);
const shots = lib.glyphShots();
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
