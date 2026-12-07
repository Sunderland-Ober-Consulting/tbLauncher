// Stage 6, shoot_docs's setups on the runner (plan/PLAN-webview-ide.md section 27): the project setup, the IDE's
// dialogs and badges with a project open (About, the services badge and its tooltip, IDE Options and its LLVM rows),
// dark and then light, as scripts/shoot_docs.mjs takes them, on the project that `s5/stage-sample.mjs --setup
// helpdemo` stages (test/addin/helpdemo):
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

// About's last line reads the compiler's licence, which the IDE has once the compiler has answered.
const aboutShot = {
  out: 'IDE/Menu/Images/Menu_Help_About.png',
  async take(want) {
    const ready = await tb.poll(() => tb.evaluate('licenceIsSet === true && !/NOT READY/.test(compilerLicence.innerText)'), { timeout: 60000, interval: 250 });
    if (!ready) throw new Error('the compiler never answered the licence check, so About would say NOT READY');
    return lib.inDialog({ command: 'tbHelp_ShowAboutWindow', title: 'About', close: 'Close' }, () => lib.dialogShot('Menu_Help_About', undefined, { want }));
  },
};
// The status bar's services badge once the compiler's services have all answered.
async function servicesBadgeReady() {
  await lib.resetUi();
  const ready = await tb.poll(
    () => tb.evaluate('(() => { const e = document.getElementById("compilerStatusOuter"); return !!e && e.classList.contains("servicesOK") && e.innerText.includes("OPERATIONAL"); })()'),
    { timeout: 60000, interval: 250 },
  );
  if (!ready) throw new Error('the services badge never said OPERATIONAL');
}
const servicesShot = {
  out: 'IDE/Images/Services_Operational.png',
  async take(want) {
    await servicesBadgeReady();
    return lib.capture(lib.snapOut(await lib.rectOf('#compilerStatusOuter')), { away: lib.parkMouse, want });
  },
};
// The badge's tooltip, a replica (shoot_docs's TOOLTIP_CSS) that does not follow the theme: shoot_docs keeps no light
// file of it (its light picture is the dark one), so here it is `once`.
const servicesTooltipShot = {
  out: 'IDE/Images/Services_Operational_Tooltip.png',
  once: true,
  async take(want) {
    await servicesBadgeReady();
    return lib.tooltipShotTake('#compilerStatusOuter', want);
  },
};
// With a project open: with none, IDE Options' two font rows say to load a project first.
const ideOptionsShot = {
  out: 'IDE/Menu/Images/Menu_Tools_IDEOptions.png',
  take: (want) => lib.inDialog({ command: 'tbIde_ShowIDEOptions', title: 'IDE Options', close: 'Close' }, () => lib.dialogShot('Menu_Tools_IDEOptions', undefined, { want })),
};
// The LLVM rows of IDE Options, the default thread count among them: the title bar and the rows from the one above
// the threads', scrolled to.
const llvmShot = {
  out: 'LLVM/Images/llvmdoc2.png',
  take: (want) =>
    lib.inDialog({ command: 'tbIde_ShowIDEOptions', title: 'IDE Options', close: 'Close' }, async () => {
      const scrolled = await tb.evaluate(`(() => {
  const m = [...document.querySelectorAll(".modalDialogContainer")].pop();
  const text = (t) => [...m.querySelectorAll("*")].find((e) => e.children.length === 0 && e.textContent.trim() === t);
  const above = text("Monaco: Render Whitespace");
  const row = text("LLVM Compiler: Maximum number of threads");
  const scroller = m.querySelector(".ideOptionsDialog");
  if (!above || !row || !scroller) return false;
  scroller.scrollTop += above.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 10;
  return true;
})()`);
      if (!scrolled) throw new Error('IDE Options has no LLVM rows to scroll to');
      await lib.frames();
      return lib.dialogShot('llvmdoc2', (m) => ({ x: m.x, y: m.y, width: m.width, height: 187 }), { want });
    }),
};
// shoot_docs's order (SHOTS): About, the badge, its tooltip, then the dialog shots
const shots = [aboutShot, servicesShot, servicesTooltipShot, ideOptionsShot, llvmShot];
const differ = await lib.shootAll(shots, docs);
const n = shots.length * 2 - shots.filter((s) => s.once).length;
await tb.log(`${n - differ} of ${n} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
