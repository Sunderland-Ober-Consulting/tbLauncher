// shoot_docs's setups on the runner: the sample6 setup, the CustomControls sample's package in the Project Explorer with an
// arrow to a toolbox image, dark and then light, as scripts/shoot_docs.mjs takes it (sample6Shots), on the project that
// `s5/stage-sample.mjs --setup sample6` stages (the install's Sample 6, exported). The first annotated picture here.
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

const CC_PACKAGE = 'CustomControlsPackage';
const shots = [
  lib.annotatedPanelShot('Tutorials/CustomControls/Images/ccGridButtonImage.png', 'PROJECT EXPLORER', { width: 400, height: 330 }, {
    async before() {
      await lib.peOpen('Sources', false);
      await lib.peOpen('Packages', true);
      await lib.peOpen(CC_PACKAGE, true);
      await lib.peOpen('Miscellaneous', true, CC_PACKAGE);
    },
    annotate: [{ type: 'arrow', from: { of: lib.PE_ROW('frmGrid.png'), at: 'right', dx: 110 }, to: lib.PE_ROW('frmGrid.png') }],
  }),
];
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
