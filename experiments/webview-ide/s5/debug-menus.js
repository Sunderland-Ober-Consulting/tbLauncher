// Stage 5: the docs repo's menus with a `before` and an `after` (plan/PLAN-webview-ide.md section 22): Debug while a
// program is paused (a breakpoint in Inventory's Total) and Run while one runs (Checks' WaitAWhile, started with F6),
// each followed by shoot_docs's debugReset (the program ended, no breakpoint, the default layout, an empty console),
// in the debugging setup, dark and then light, on the project that `s5/stage-sample.mjs --setup debugging` stages:
//   tblaunch ide <work>\project.twinproj --size 1280x880 --settings <app> --no-save --answer-dialogs --exit-after 180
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
  lib.menuShot('Menu_Debug', 'Debug', null, { before: lib.pausedForMenu, after: lib.debugReset }),
  lib.menuShot('Menu_Run', 'Run', null, { before: lib.runningForMenu, after: lib.debugReset }),
];
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
