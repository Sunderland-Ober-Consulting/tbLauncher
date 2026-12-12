// A probe (2026-12-09): the versions About's capture comes in. Help > About, dark then light, captured RUNS times
// back to back with nothing compared, in two ways: `plain`, as shoot-lib.js's capture takes it, and `cut`, with
// everything but the dialog hidden and the page's ground one grey (shoot-lib's cut-out), to tell what the dialog
// draws from what lies behind it. Each capture is written as about-<theme>-<way>-<nn>.png in --out, and
// about-<theme>-<way>.json has the clip, the unsteady rects and what the page says of the dialog's box.
// The capture loop of shoot-lib.js never had two plain captures agree in a row; on BETA 1055 the versions differ by 1
// level inside the dialog and up to 48 on its border, which the noise rule's floor and rim allow (shoot-lib.js,
// withinNoise); s5/about-versions-report.mjs counts the versions and marks where they differ.
//   as s5/project.js: tblaunch ide <project> ... --script <this file> --out <dir> --read <the docs folder>, or
//   s5/node-tb.mjs --project for the shipped IDE (wv-job.mjs's `oracle`)
const lib = await tb.require('shoot-lib.js');
const RUNS = 12;
await lib.prepareProject();
const ready = await tb.poll(() => tb.evaluate('licenceIsSet === true && !/NOT READY/.test(compilerLicence.innerText)'), { timeout: 60000, interval: 250 });
if (!ready) throw new Error('the compiler never answered the licence check, so About would say NOT READY');
// what the page says of the dialog: its box and its ancestors', their styles that draw an edge or a ground, what is
// under a point just outside and just inside its left edge, and the animations running
const FACTS = `(() => {
  const m = [...document.querySelectorAll(".modalDialogContainer")].filter((e) => e.getBoundingClientRect().width).pop();
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
  const style = (e) => { const s = getComputedStyle(e); return { position: s.position, border: s.border, borderRadius: s.borderRadius, boxShadow: s.boxShadow, background: s.backgroundColor, opacity: s.opacity, transform: s.transform, filter: s.filter, backdropFilter: s.backdropFilter, willChange: s.willChange, zIndex: s.zIndex, overflow: s.overflow }; };
  const name = (e) => e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\\s+/).join(".") : "");
  const chain = [];
  for (let e = m; e && e !== document.documentElement; e = e.parentElement) chain.push({ name: name(e), box: box(e), style: style(e) });
  const r = m.getBoundingClientRect();
  const at = (x, y) => document.elementsFromPoint(x, y).slice(0, 6).map(name);
  return JSON.stringify({
    dpr: devicePixelRatio, viewport: { width: innerWidth, height: innerHeight }, chain,
    under: { leftOutside: at(r.x - 0.75, r.y + 300), leftInside: at(r.x + 0.75, r.y + 300), ruleAboveClose: at(r.x + 300, r.y + 833) },
    animations: document.getAnimations().map((a) => ({ target: a.effect?.target ? name(a.effect.target) : null, state: a.playState })),
  });
})()`;
for (const theme of ['dark', 'light']) {
  await lib.ensureTheme(theme);
  for (const way of ['plain', 'cut']) {
    // the captures in place of the loop's: its own preparation (the mouse away, the quiet style, two frames), then raw
    lib.setCapture(async (clip, { away }) => {
      if (away) await away();
      await lib.quiet();
      if (way === 'cut') await lib.cutoutOn(['.modalDialogContainer'], '#808080');
      else await lib.frames();
      try {
        const masks = await lib.unsteadyRects(clip, lib.VIP_GOLD_SPARES);
        await tb.writeFile(`about-${theme}-${way}.json`, JSON.stringify({ clip, masks, facts: JSON.parse(await tb.evaluate(FACTS)) }, null, 1));
        let first = null;
        for (let i = 0; i < RUNS; i++) {
          const { data } = await tb.cdp('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 } });
          first ??= data;
          await tb.writeFile(`about-${theme}-${way}-${String(i).padStart(2, '0')}.png`, data, 'base64');
        }
        return { data: first, equal: false, captures: RUNS };
      } finally {
        if (way === 'cut') await lib.cutoutOff();
      }
    });
    await lib.inDialog({ command: 'tbHelp_ShowAboutWindow', title: 'About', close: 'Close' }, () => lib.dialogShot('Menu_Help_About'));
    await tb.log(`${theme} ${way}: ${RUNS} captures written`);
  }
}
await tb.exit(0);
