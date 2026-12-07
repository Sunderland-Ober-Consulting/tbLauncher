// Stage 6, shoot_docs's setups on the runner (plan/PLAN-webview-ide.md section 27): the sample9 setup, Sample 9's
// WebView_Create handler in a page wide enough for its longest comment line, dark and then light, as
// scripts/shoot_docs.mjs takes it (sample9Shots), on the project that `s5/stage-sample.mjs --setup sample9` stages
// (the install's Sample 9, exported):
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

const WIDE = { width: 1500, height: lib.IDE_SIZE.height };
const shots = [
  {
    out: 'Tutorials/WebView2/Images/tbWebView2CreateEvent.png',
    async take(want) {
      await lib.resetUi();
      return lib.atSize(WIDE.width, WIDE.height, async () => {
        await lib.openFile('/NewProject/Sources/myMonacoControl.twin');
        return lib.codeLines('Private Sub WebView_Create()', 'End Sub', { view: WIDE, want });
      });
    },
  },
];
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
