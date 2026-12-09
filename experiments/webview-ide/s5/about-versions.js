// A probe (2026-12-09): the versions About's capture comes in. Help > About, dark then light, captured RUNS times
// back to back with nothing compared; each capture is written as about-<theme>-<nn>.png in --out. The capture loop of
// shoot-lib.js never had two of them agree in a row, which is why About has a noise allowance (ABOUT_NOISE,
// known-diffs.json's `noise`); s5/about-versions-report.mjs counts the versions and marks where they differ.
//   as s5/project.js: tblaunch ide <project> ... --script <this file> --out <dir> --read <the docs folder>, or
//   s5/node-tb.mjs --project for the shipped IDE (wv-job.mjs's `oracle`)
const lib = await tb.require('shoot-lib.js');
const RUNS = 12;
await lib.prepareProject();
const ready = await tb.poll(() => tb.evaluate('licenceIsSet === true && !/NOT READY/.test(compilerLicence.innerText)'), { timeout: 60000, interval: 250 });
if (!ready) throw new Error('the compiler never answered the licence check, so About would say NOT READY');
for (const theme of ['dark', 'light']) {
  await lib.ensureTheme(theme);
  // the captures in place of the loop's: its own preparation (the mouse away, the quiet style, two frames), then raw
  lib.setCapture(async (clip, { away }) => {
    if (away) await away();
    await lib.quiet();
    await lib.frames();
    const masks = await lib.unsteadyRects(clip, lib.VIP_GOLD_SPARES);
    await tb.writeFile(`about-${theme}.json`, JSON.stringify({ clip, masks }));
    let first = null;
    for (let i = 0; i < RUNS; i++) {
      const { data } = await tb.cdp('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 } });
      first ??= data;
      await tb.writeFile(`about-${theme}-${String(i).padStart(2, '0')}.png`, data, 'base64');
    }
    return { data: first, equal: false, captures: RUNS };
  });
  await lib.inDialog({ command: 'tbHelp_ShowAboutWindow', title: 'About', close: 'Close' }, () => lib.dialogShot('Menu_Help_About'));
  await tb.log(`${theme}: ${RUNS} captures written`);
}
await tb.exit(0);
