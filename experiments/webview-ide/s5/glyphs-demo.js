// glyphs.js for watching or recording: the same pictures, with a 10 s pause once the project is ready and before the
// first capture, to start a screen recorder. Not in checks.sh.
//   tblaunch ide <work>\project.twinproj --size 1280x880 --settings <app> --no-save --answer-dialogs --exit-after 600
//         --script <this file> --out <dir> --read <the docs repo's docs folder>
const lib = await tb.require('shoot-lib.js');
const docs = tb.readDirs[0];
if (!docs) throw new Error('give the docs folder with --read');
const t0 = Date.now();
const { settled, differed } = await lib.prepareSample();
await tb.log(`prepared at ${Date.now() - t0} ms; settled ${JSON.stringify(settled)}; page defaults: ${differed.length ? differed.join('; ') : 'all as default'}`);
await tb.log('pausing 10 s before the first capture');
await tb.sleep(10000);
const t1 = Date.now();
const shots = lib.glyphShots();
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t1} ms after the pause`);
await tb.exit(differ);
