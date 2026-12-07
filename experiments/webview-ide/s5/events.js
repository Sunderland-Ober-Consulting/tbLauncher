// Stage 5: the relay's events as a script sees them (plan/PLAN-webview-ide.md section 21), on stage 4b's diag-proj
// (two errors in Broken.twin, so the build fails). Run with the project and the experiments folder readable:
//   tblaunch ide <Diag.twinproj> --size 1280x880 --settings <app> --no-save --answer-dialogs --exit-after 120
//         --script <this file> --out <dir> --read <experiments/webview-ide>
// Checks, each a "script:" line: a compiler event, then done and settled with 2 problems in 1 file; a build whose
// verdict is failed, with console events between its request and its verdict; an edit (edit-round.js, which adds a
// third error to Clean.twin) and the next round settled with 3 problems in 2 files. Exit 0 when all held.
const t0 = Date.now();
const ms = () => `${Date.now() - t0} ms`;
const kinds = () => tb.events().map((m) => m.event).filter((k) => k !== 'ev' && k !== 'console');
const check = async (ok, what) => {
  await tb.log((ok ? 'ok: ' : 'FAILED: ') + what);
  if (!ok) throw new Error(what);
};

const compiler = await tb.waitFor('compiler', { since: 0, timeout: 60000 });
await tb.log(`compiler pid ${compiler.pid} at ${ms()}`);
const settled = await tb.ide.settled({ since: 0 });
await tb.log(`settled at ${ms()}: ${JSON.stringify(settled)}`);
const done = tb.events().find((m) => m.event === 'done');
await check(done && tb.events().indexOf(done) < tb.events().indexOf(settled), 'done came before settled');
await check(settled.round === 0 && settled.problems === 2 && settled.files === 1, 'round 0 settled with 2 problems in 1 file');
await check(JSON.stringify(tb.ide.problems()) === '{"round":0,"problems":2,"files":1}', 'tb.ide.problems() is round 0, 2 problems in 1 file');

// a build: its verdict, and the console lines it wrote
const before = tb.seq();
await tb.ide.command('tbBuild_Start');
const build = await tb.waitFor('build', { since: before, timeout: 60000 });
const lines = tb.events(before).filter((m) => m.event === 'console' && tb.events().indexOf(m) < tb.events().indexOf(build));
await tb.log(`build at ${ms()}: ${build.verdict} (${build.detail}); ${lines.length} console line(s), the last: ${lines.length ? lines[lines.length - 1].text : '-'}`);
await check(build.verdict === 'failed', 'the build failed');
await check(lines.length > 0, 'the build wrote console lines');

// an edit, and the round it starts
const editRound = await tb.readFile(tb.readDirs[0] + '/edit-round.js');
const before2 = tb.seq();
const edited = await tb.evaluate(editRound, { awaitPromise: true });
await tb.log(`edit at ${ms()}: ${JSON.stringify(edited)}`);
const settled2 = await tb.ide.settled({ since: before2 });
await tb.log(`settled at ${ms()}: ${JSON.stringify(settled2)}`);
await check(settled2.round >= 1 && settled2.problems === 3 && settled2.files === 2, 'a later round settled with 3 problems in 2 files');
await tb.log('events, without ev and console:', kinds().join(' '));
await tb.writeFile('events.json', JSON.stringify(tb.events(), null, 1));
await tb.exit(0);
