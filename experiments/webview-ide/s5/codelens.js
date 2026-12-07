// Stage 6, shoot_docs's setups on the runner (plan/PLAN-webview-ide.md section 28): the codelens setup, a procedure run
// by a real click on its CodeLens bar, the editor above the DEBUG CONSOLE, dark and then light, as scripts/shoot_docs.mjs
// takes them (codeLensShots), on the project that `s5/stage-sample.mjs --setup codelens` stages (test/shots/codelens):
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

// the console's line times (the page's clock for some lines, the compiler's for what the procedure prints) and the
// time the run took change from run to run: they are set in the page once the real ones are shown
const CODELENS_TIME = '16:41:58.204';
const CODELENS_LAYOUT = {
  type: 'horizontal',
  variableSize: true,
  size: '0%',
  content: [
    { id: 'TOOLBAR', variableSize: false, size: 'fit-content' },
    { id: 'EDITOR', variableSize: true, size: '0%' },
    { id: 'DEBUG CONSOLE', variableSize: false, size: '20%' },
  ],
};
// Sets every line time of the DEBUG CONSOLE to CODELENS_TIME, and the time a CodeLens run took to `taken` when given.
const fixConsoleTimes = (taken = null) =>
  tb.evaluate(`(() => {
  const walk = document.createTreeWalker(document.querySelector(".debugConsoleOuter"), NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    n.nodeValue = n.nodeValue.replace(/^\\d\\d:\\d\\d:\\d\\d\\.\\d{3}$/, ${JSON.stringify(CODELENS_TIME)});
    ${taken ? `n.nodeValue = n.nodeValue.replace(/time taken: [\\d.]+s/, ${JSON.stringify(`time taken: ${taken}`)});` : ''}
  }
})()`);
const consoleText = () => tb.evaluate('document.querySelector(".debugConsoleOuter")?.innerText ?? ""');

// The CodeLens bar of `file`, which runs `procedure` (as the bar names it), clicked, and the editor down to the end of
// the file with the DEBUG CONSOLE below it, once the console holds each of `lines` ([text, how many times], once by
// default) and the time taken. `size` is the page's; the picture is `width` wide from the editor's left edge.
function codeLensShot(out, file, procedure, lines, { size, width, taken }) {
  return {
    out,
    async take(want) {
      await lib.resetUi();
      try {
        return await lib.atSize(size.width, size.height, async () => {
          if (!(await tb.evaluate(`restorePanelLayout(${JSON.stringify(JSON.stringify(CODELENS_LAYOUT))})`))) throw new Error('the page refused the layout');
          await lib.openFile(`/CodeLensDemo/Sources/${file}`);
          const bar = await tb.poll(
            () =>
              tb.evaluate(`(() => {
  const w = [...document.querySelectorAll(".codeLensWidget")].find((e) => e.innerText.includes(${JSON.stringify(procedure)}));
  const t = w && [...w.querySelectorAll("*")].reverse().find((e) => e.innerText?.includes(${JSON.stringify(procedure)}));
  const r = (t ?? w)?.getBoundingClientRect();
  return r && r.width ? { x: r.x, y: r.y, width: r.width, height: r.height } : null;
})()`),
            { timeout: 30000, interval: 200 },
          );
          if (!bar) throw new Error(`the editor shows no CodeLens bar for ${procedure}`);
          const clear = await lib.rectOf('[title="Clear Debug Console"]');
          if (!clear) throw new Error('the DEBUG CONSOLE has no Clear button');
          await lib.clickAt(clear.x + clear.width / 2, clear.y + clear.height / 2);
          if (!(await tb.poll(() => tb.evaluate('debugConsoleContent.dataNodes.length === 0'), { timeout: 5000 }))) throw new Error('the DEBUG CONSOLE was not cleared');
          await lib.clickAt(bar.x + Math.min(bar.width / 2, 40), bar.y + bar.height / 2);
          const done = await tb.poll(
            async () => {
              const text = await consoleText();
              return /time taken: [\d.]+s/.test(text) && lines.every(([l, n = 1]) => text.split(l).length > n);
            },
            { timeout: 30000, interval: 200 },
          );
          if (!done) throw new Error(`the run of ${procedure} printed ${JSON.stringify(await consoleText())}`);
          // each line's time and the time taken, once the real ones are shown
          await fixConsoleTimes(taken);
          await lib.parkMouse();
          const area = await tb.evaluate(`(() => {
  const m = document.querySelector(".monaco-editor .lines-content").closest(".monaco-editor").getBoundingClientRect();
  const dc = [...document.querySelectorAll(".sectionHeaderInner")].find((e) => e.textContent === "DEBUG CONSOLE").closest(".toolWindowContainer").getBoundingClientRect();
  return { x: m.x, y: m.y, width: ${width}, height: dc.bottom - m.y };
})()`);
          return lib.capture(lib.snapOut(area, size.width, size.height), { want });
        });
      } finally {
        await lib.closeTabs([], { discard: true });
        await lib.defaultLayout();
      }
    },
  };
}

const shots = [
  codeLensShot('Features/Images/b0724fe2-636d-47db-a8fc-531a585ddaf9.png', 'Vehicles.twin', 'Garage.DoHonk', [["Executing 'CodeLensDemo.Garage.DoHonk'"], ['HONK!', 2]], {
    size: { width: 680, height: 860 },
    width: 530,
    taken: '0.0000534s',
  }),
  codeLensShot('Features/Images/351d0147-cad3-4e16-89e5-0a9e43496740.png', 'MyModule.twin', 'MyModule.CheckScale', [["Executing 'CodeLensDemo.MyModule.CheckScale'"], ['Scale factor: ']], {
    size: { width: 800, height: 880 },
    width: 640,
    taken: '0.0001564s',
  }),
];
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
