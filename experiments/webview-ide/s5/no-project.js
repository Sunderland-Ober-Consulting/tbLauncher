// Stage 5: the docs repo's no-project pictures that need nothing but the page (plan/PLAN-webview-ide.md section 22):
// Links, the menu bar and the seven plain drop-downs (Menu_File is a cut-out: the page transparent but for the menu),
// each in the dark theme and then the light one, as scripts/shoot_docs.mjs takes them. Each is written to --out under
// its docs path and compared with the docs file byte for byte.
//   tblaunch ide --size 1280x880 --settings <app> --no-save --answer-dialogs --exit-after 180
//         --script <this file> --out <dir> --read <the docs repo's docs folder>
// Exit 0 when every picture equals its docs file, else the count that differ. s5/node-tb.mjs runs it against the
// shipped IDE: the oracle for tblaunch's pixels (plan section 22).
const lib = await tb.require('shoot-lib.js');
const docs = tb.readDirs[0];
if (!docs) throw new Error('give the docs folder with --read');
const t0 = Date.now();
const differed = await lib.prepareNoProject();
await tb.log(`prepared at ${Date.now() - t0} ms; page defaults: ${differed.length ? differed.join('; ') : 'all as default'}`);
const shots = [
  lib.linksShot,
  lib.menuBarShot,
  lib.menuShot('Menu_File', 'File'),
  lib.menuShot('Menu_Project', 'Project'),
  lib.menuShot('Menu_Format', 'Format'),
  lib.menuShot('Menu_Tools', 'Tools'),
  lib.menuShot('Menu_Add-Ins', 'Add-Ins'),
  lib.menuShot('Menu_Window', 'Window'),
  lib.menuShot('Menu_Help', 'Help'),
];
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
