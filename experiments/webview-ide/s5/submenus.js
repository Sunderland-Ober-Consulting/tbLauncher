// Stage 5: the docs repo's no-project menus with a submenu (plan/PLAN-webview-ide.md section 22): Debug > Debugger
// Options (with its drop-down, and alone), and Window's Theme, Language, Panel Layouts, Panel Features and Keyboard
// Shortcuts, each a cut-out of the bar item, the drop-down and the submenu its item opens on a hover, in the dark
// theme and then the light one, as scripts/shoot_docs.mjs takes them:
//   tblaunch ide --size 1280x880 --settings <app> --no-save --answer-dialogs --exit-after 180
//         --script <this file> --out <dir> --read <the docs repo's docs folder>
// Exit 0 when every picture equals its docs file, else the count that differ. s5/node-tb.mjs runs it against the
// shipped IDE.
const lib = await tb.require('shoot-lib.js');
const docs = tb.readDirs[0];
if (!docs) throw new Error('give the docs folder with --read');
const t0 = Date.now();
const differed = await lib.prepareNoProject();
await tb.log(`prepared at ${Date.now() - t0} ms; page defaults: ${differed.length ? differed.join('; ') : 'all as default'}`);
const shots = [
  lib.menuShot('Menu_Debug_DebuggerOptions', 'Debug', 'Debugger Options'),
  lib.menuShot('Menu_Debug_DebuggerOptions_2', 'Debug', 'Debugger Options', { subOnly: true }),
  lib.menuShot('Menu_Window_Theme', 'Window', 'Theme'),
  lib.menuShot('Menu_Window_Language', 'Window', 'Language'),
  lib.menuShot('Menu_Window_PanelLayouts', 'Window', 'Panel Layouts'),
  lib.menuShot('Menu_Window_PanelFeatures', 'Window', 'Panel Features'),
  lib.menuShot('Menu_Window_KeyboardShortcuts', 'Window', 'Keyboard Shortcuts'),
];
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
