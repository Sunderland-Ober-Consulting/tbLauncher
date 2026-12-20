// Stage 5: the docs repo's no-project pictures that need nothing but the page (plan/PLAN-webview-ide.md section 22):
// Links, the menu bar and the seven plain drop-downs (Menu_File is a cut-out: the page transparent but for the menu),
// and two annotated panels (DIAGNOSTICS with its counts named, the DEBUG CONSOLE with its Options menu open),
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
// The Debug Console's header buttons and its input row, with its Options menu open: the menu
// opens where the mouse is pressed, so the press is at the button's lower left.
const DC = lib.panelSel('DEBUG CONSOLE');
const DC_PANEL = { css: DC };
const DC_BUTTON = (title) => ({ css: `${DC} [title='${title}']` });
const DC_OPTIONS = { css: `${DC} .ellipsesIcon2` };
const DC_INPUT = { css: `${DC} .debugConsoleEntryContainer` };
const debugConsoleShot = lib.annotatedPanelShot(
  'IDE/Images/DebugConsole.png',
  'DEBUG CONSOLE',
  { width: 430, height: 215 },
  {
    async open() {
      const b = await lib.rectOf(`${DC} .ellipsesIcon2`);
      await lib.clickAt(b.x + 2, b.y + 15);
      if (!(await lib.menuOpened())) throw new Error('the Options menu did not open');
    },
    annotate: [
      // the buttons are 21 pixels apart, so their boxes are tight and need no halo
      { type: 'box', on: DC_BUTTON('Auto Scroll'), pad: 1, halo: false },
      { type: 'box', on: DC_BUTTON('Clear Debug Console'), pad: 1, halo: false },
      { type: 'box', on: DC_OPTIONS, pad: 1, halo: false },
      { type: 'box', on: DC_INPUT },
      // the two buttons are named from above, since the menu covers the panel below them:
      // Auto Scroll's label to the left, Clear's higher and to the right, so the arrows never cross
      {
        type: 'label',
        text: 'Auto Scroll',
        on: { of: DC_BUTTON('Auto Scroll'), at: 'top', dx: -70, dy: -34 },
        side: 'above',
      },
      {
        type: 'arrow',
        from: { of: DC_BUTTON('Auto Scroll'), at: 'top', dx: -60, dy: -38 },
        to: { of: DC_BUTTON('Auto Scroll'), at: 'top', dy: -3 },
      },
      {
        type: 'label',
        text: 'Clear Debug Console',
        on: { of: DC_BUTTON('Clear Debug Console'), at: 'top', dx: 60, dy: -60 },
        side: 'above',
      },
      {
        type: 'arrow',
        from: { of: DC_BUTTON('Clear Debug Console'), at: 'top', dx: 50, dy: -64 },
        to: { of: DC_BUTTON('Clear Debug Console'), at: 'top', dy: -3 },
      },
      // the menu is the Options button's: named from the right, since the arrows from the left
      // already converge on the buttons
      { type: 'label', text: 'Options', on: { css: '#contextMenu' }, side: 'right', gap: 70 },
      { type: 'arrow', from: { of: { css: '#contextMenu' }, at: 'right', dx: 66 }, to: { css: '#contextMenu' } },
      { type: 'label', text: 'Input', on: lib.LEFT_OF(DC_PANEL, 203, -90), side: 'left' },
      { type: 'arrow', from: lib.LEFT_OF(DC_PANEL, 203, -86), to: DC_INPUT, tipGap: 11 },
    ],
  },
);

// The four counts in the Diagnostics header, each named from the left.
const DIAG = lib.panelSel('PROBLEMS');
const DIAG_PANEL = { css: DIAG };
// a point under the badge, so that the arrow comes up at it from the body and not along the header
const DIAG_BADGE = (id) => ({ of: { css: `${DIAG} #${id}` }, at: 'bottom', dy: 8 });
const diagnosticsShot = lib.annotatedPanelShot(
  'IDE/Images/Diagnostics.png',
  'PROBLEMS',
  { width: 430, height: 250 },
  {
    // the first label is low enough that the shortest arrow still has room to turn upright
    annotate: [
      ['Errors', 'statusErrors', 95],
      ['Warnings', 'statusWarnings', 135],
      ['Hints', 'statusHints', 175],
      ['Information', 'statusInfos', 215],
    ].flatMap(([text, id, dy]) => [
      { type: 'label', text, on: lib.LEFT_OF(DIAG_PANEL, dy), side: 'left' },
      { type: 'arrow', from: lib.LEFT_OF(DIAG_PANEL, dy, -26), to: DIAG_BADGE(id), elbow: true },
    ]),
  },
);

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
  diagnosticsShot,
  // after Diagnostics, as in shoot_docs: the press that opens its menu leaves a ghost of the pointer in the next picture there
  debugConsoleShot,
];
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
