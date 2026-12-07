// Stage 6, shoot_docs's setups on the runner (plan/PLAN-webview-ide.md section 27): the code setup, the editor alone,
// dark and then light, as scripts/shoot_docs.mjs takes them (codeShots), on the project that
// `s5/stage-sample.mjs --setup code` stages (the sample with test/shots/code):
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

// The toolbar's build select, the editor's tab and the first eleven lines of ConstantsDemo, in one clip, whichever
// build is chosen; win32 is put back after.
const constantsShot = (out, build) => ({
  out,
  async take(want) {
    await lib.resetUi();
    await lib.closeTabs(['ConstantsDemo.twin']);
    await lib.openFile(lib.SAMPLE_FILE('Sources/ConstantsDemo.twin'), { line: 10, column: 1 });
    try {
      await lib.buildConfiguration(build);
      const bar = await lib.toolbarRect();
      const panel = await lib.editorPanelRect();
      const bottom = await tb.evaluate(`(() => {
  const p = editor.getScrolledVisiblePosition({ lineNumber: 11, column: 1 });
  return editor.getDomNode().getBoundingClientRect().y + p.top + p.height + 2;
})()`);
      const clip = { x: panel.x, y: bar.y, width: 700, height: bottom - bar.y };
      return await lib.capture(lib.snapOut(clip), { away: lib.parkMouse, want });
    } finally {
      await lib.buildConfiguration('win32');
    }
  },
});
// The inline hints that show an enumeration's values are the IDE's, drawn on every line when IDE Options has Always
// show IDE Inline Code Hints ticked: ticked in the page, and put back.
const HINTS_OPTION = 'codeHintsVisibility2';
const flagsShot = {
  out: 'Reference/Images/flags-attribute.png',
  async take(want) {
    await lib.resetUi();
    await lib.openFile(lib.SAMPLE_FILE('Sources/FlagsDemo.twin'));
    const hints = (on) => tb.evaluate(`liveIDEOptions.${HINTS_OPTION} = ${on}; changedIdeOptions();`);
    try {
      await hints(true);
      const drawn = await tb.poll(
        () => tb.evaluate(`[...document.querySelectorAll(".inlineDecoration")].some((e) => getComputedStyle(e, "::after").content.includes("1 << 3"))`),
        { timeout: 10000, interval: 100 },
      );
      if (!drawn) throw new Error("the editor drew no inline hints for the enumeration's values");
      return await lib.codeLines('[Flags]', 'End Enum', { extraRight: 190, want });
    } finally {
      await hints(false);
    }
  },
};
const shots = [constantsShot('Reference/Images/oHpCiV1.png', 'win32'), constantsShot('Reference/Images/TYizrRW.png', 'win64'), flagsShot];
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
