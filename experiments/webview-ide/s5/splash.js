// Stage 6, shoot_docs's setups on the runner (plan/PLAN-webview-ide.md section 27): the splash setup, the IDE's
// splash dialog alone, dark and then light, as scripts/shoot_docs.mjs takes it (splashShot), on the project that
// `s5/stage-sample.mjs --setup helpdemo` stages. The page is at its fixed size by then, so the script calls
// showSplashWindow again, as start-up does, and holds the 2.5 s close (the one timer of that length it starts) until
// the picture is taken; the close then runs as the IDE wrote it, and New / Open Project is cancelled. Its own setup:
// the sponsors' logos come out scaled by what drew them before in the same IDE.
//   tblaunch ide <work>\project.twinproj --size 1280x880 --settings <app> --no-save --answer-dialogs --exit-after 300
//         --script <this file> --out <dir> --read <the docs repo's docs folder>
// Exit 0 when every picture equals its docs file, else the count that differ. s5/node-tb.mjs --project runs it
// against the shipped IDE.
const lib = await tb.require('shoot-lib.js');
const docs = tb.readDirs[0];
if (!docs) throw new Error('give the docs folder with --read');
const t0 = Date.now();
const { settled, differed } = await lib.prepareProject();
await tb.log(`prepared at ${Date.now() - t0} ms; settled ${JSON.stringify(settled)}; page defaults: ${differed.length ? differed.join('; ') : 'all as default'}`);

const splashShot = {
  out: 'IDE/Images/Splash_Screen.png',
  async take(want) {
    await lib.resetUi();
    const shown = await tb.evaluate(`(() => {
  if (!window.chrome?.webview || inProcessPortNumber !== 0) return false;
  const real = window.setTimeout;
  window.setTimeout = (fn, ms, ...rest) => {
    if (ms === 2500 && !window.tbSplashClose) {
      window.tbSplashClose = fn;
      return 0;
    }
    return real(fn, ms, ...rest);
  };
  try {
    showSplashWindow();
  } finally {
    window.setTimeout = real;
  }
  return typeof window.tbSplashClose === "function";
})()`);
    if (!shown) throw new Error('showSplashWindow showed no splash');
    try {
      if (!(await lib.waitModal('Loading'))) throw new Error('the splash did not open');
      await lib.dialogStill();
      await lib.dialogBackgrounds();
      // its rounded corners come out a few pixels apart from capture to capture (shoot_docs: unsteady)
      const box = (await lib.modals()).pop();
      const corner = (i, j) => ({ x: box.x + i * (box.width - 4), y: box.y + j * (box.height - 4), width: 4, height: 4 });
      const corners = [0, 1].flatMap((i) => [0, 1].map((j) => ({ on: { rect: corner(i, j) } })));
      return await lib.dialogShot('Splash_Screen', undefined, { want, unsteady: [...lib.VIP_GOLD_SPARES, ...corners], noise: lib.DOCS_NOISE });
    } finally {
      await tb.evaluate('(() => { const close = window.tbSplashClose; delete window.tbSplashClose; close?.(); })()');
      if (await lib.waitModal('New / Open', { timeout: 10000 })) await lib.closeModal('Cancel');
      await lib.resetUi();
    }
  },
};
const shots = [splashShot];
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
