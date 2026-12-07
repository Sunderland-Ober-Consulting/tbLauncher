// Probe (plan 28's community flake): the status bar's height, 24 or 25 px per run. Logs the licence badge's
// ancestors' boxes and the styles that size them, and the window's size and scale.
//   tblaunch ide <project> --size 1280x880 --settings <app> --no-save --answer-dialogs --exit-after 120
//         --script <this file> --out <dir>
const lib = await tb.require('shoot-lib.js');
await lib.prepareProject();
const info = await tb.evaluate(`(() => {
  const out = { inner: [innerWidth, innerHeight, devicePixelRatio], chain: [] };
  for (let e = document.getElementById('compilerLicenceOuter'); e && e !== document.documentElement; e = e.parentElement) {
    const r = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    out.chain.push({ tag: e.tagName, id: e.id, cls: e.className, y: r.y, h: r.height, height: s.height, minH: s.minHeight,
      flex: s.flex, lineH: s.lineHeight, font: s.fontSize, pad: s.padding, border: s.borderTopWidth + '/' + s.borderBottomWidth,
      style: e.getAttribute('style') });
  }
  return out;
})()`);
await tb.log('statusbar: ' + JSON.stringify(info));
await tb.exit(0);
