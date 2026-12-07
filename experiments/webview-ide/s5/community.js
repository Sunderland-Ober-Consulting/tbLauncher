// Stage 6, shoot_docs's setups on the runner (plan/PLAN-webview-ide.md section 28): the community setup, the demo with
// the compiler restarted on no licence key (emptied in the page only): the status bar's COMMUNITY EDITION badge
// (Licence_CommunityEdition) and its LIMITED services badge while a compiler starts (Services_Limited), dark and then
// light, as scripts/shoot_docs.mjs takes them, on the project that `s5/stage-sample.mjs --setup helpdemo` stages:
//   tblaunch ide <work>\project.twinproj --size 1280x880 --settings <app> --no-save --answer-dialogs --exit-after 300
//         --script <this file> --out <dir> --read <the docs repo's docs folder>
// Exit 0 when every picture equals its docs file, else the count that differ. s5/node-tb.mjs --project runs it
// against the shipped IDE.
const lib = await tb.require('shoot-lib.js');
const docs = tb.readDirs[0];
if (!docs) throw new Error('give the docs folder with --read');
const t0 = Date.now();
const { settled, differed } = await lib.prepareProject();

// The compiler's restart writes a line to the DEBUG CONSOLE that names the project's folder, which can be under the
// Windows user's: while the page shows a path under \Users\, the console's Clear button is pressed (a real click), and
// the page given time to empty it. shoot_docs looks for the user name itself (os.userInfo): a script cannot read it.
async function clearUserFromConsole() {
  const shows = async () => /\\users\\/i.test(await tb.page.text());
  for (let i = 0; i < 5 && (await shows()); i++) {
    const b = await lib.rectOf('[title="Clear Debug Console"]');
    if (!b) throw new Error('the DEBUG CONSOLE has no Clear button');
    await lib.clickAt(b.x + b.width / 2, b.y + b.height / 2);
    await tb.poll(async () => !(await shows()), { timeout: 10000, interval: 200 });
  }
  await lib.parkMouse();
  await lib.frames();
}
// the toolbar's restart button clicked as a person does, until the page talks to another compiler process
// (g_CurrentCompilerProcessId): under load a click can come to nothing (a run of tblaunch64 saw no restart in 60 s),
// and shoot_docs's click checks where it lands and tries again
const compilerPid = () => tb.evaluate("typeof g_CurrentCompilerProcessId === 'undefined' ? null : g_CurrentCompilerProcessId || null");
async function clickRestart() {
  const before = await compilerPid();
  if (!before) throw new Error('the IDE has no compiler process to restart');
  for (let attempt = 1; attempt <= 3; attempt++) {
    const b = await lib.rectOf('#restartIcon');
    if (!b) throw new Error('the toolbar has no restart button');
    await lib.clickAt(b.x + b.width / 2, b.y + b.height / 2);
    if (await tb.poll(async () => ((await compilerPid()) ?? before) !== before, { timeout: 10000, interval: 100 })) return;
    await tb.log(`  the restart button did nothing at attempt ${attempt}`);
  }
  throw new Error('the compiler did not restart within 30 s of clicking the restart button');
}
// the compiler restarted, and its compile settled
async function restartCompiler() {
  const since = tb.seq();
  await clickRestart();
  return tb.ide.settled({ since });
}

// shoot_docs's prepareCommunity: the compiler restarted with no licence key, in the page only
if (!(await tb.poll(() => tb.evaluate('licenceIsSet === true && !!compilerLicence.innerText'), { timeout: 60000, interval: 250 }))) {
  throw new Error('the compiler never answered the licence check');
}
await tb.evaluate('licenceKey = ""');
await restartCompiler();
if (!(await tb.poll(() => tb.evaluate('compilerLicence.innerText === "COMMUNITY EDITION"'), { timeout: 60000, interval: 250 }))) {
  throw new Error('the compiler started with no key, and the licence badge is not COMMUNITY EDITION');
}
await clearUserFromConsole();
// The status bar's badges lay out 24 or 25 px high, per run and for the whole run (the shipped IDE too: plan 28); the
// docs files are 25 px (50 at 2x). The user's word (2026-10-20): force 25 px. The badges are border-box.
const laidOut = await tb.evaluate('[compilerLicenceOuter, compilerStatusOuter].map((e) => e.getBoundingClientRect().height)');
await tb.log(`  the status bar's badges laid out ${JSON.stringify(laidOut)} px high`);
await tb.page.addStyle('#compilerLicenceOuter, #compilerStatusOuter { height: 25px !important }', { id: 'tbBadgeHeight' });
await tb.page.frames();
const badgeHeights = await tb.evaluate('[compilerLicenceOuter, compilerStatusOuter].map((e) => e.getBoundingClientRect().height)');
if (badgeHeights.some((h) => h !== 25)) throw new Error(`the status bar's badges are ${JSON.stringify(badgeHeights)} px high, not 25`);
await tb.log(`prepared at ${Date.now() - t0} ms; settled ${JSON.stringify(settled)}; page defaults: ${differed.length ? differed.join('; ') : 'all as default'}`);

// the licence badge of a compiler started on no licence key
const communityShot = {
  out: 'IDE/Images/Licence_CommunityEdition.png',
  async take(want) {
    await lib.resetUi();
    const text = await tb.evaluate('compilerLicence.innerText');
    if (text !== 'COMMUNITY EDITION') throw new Error(`the licence badge says ${JSON.stringify(text)}`);
    return lib.capture(lib.snapOut(await lib.rectOf('#compilerLicenceOuter')), { away: lib.parkMouse, want });
  },
};

// The services badge while a compiler starts: LIMITED shows from the moment the new compiler's own connection is up
// until the page has connected the other three (about 0.6 s). The compiler is restarted with the toolbar's button, and
// the page's first call of the three, fs.connect, is held until the picture is taken; the call is then made as the IDE
// made it (shoot_docs's HOLD_FS_CONNECT and RELEASE_FS_CONNECT).
const HOLD_FS_CONNECT = `(() => {
  if (window.tbFsConnect) return;
  const own = Object.prototype.hasOwnProperty.call(fs, "connect");
  const connect = fs.connect;
  window.tbFsConnect = { own, connect, held: null };
  fs.connect = function (...args) {
    window.tbFsConnect.held = () => connect.apply(fs, args);
  };
})()`;
const RELEASE_FS_CONNECT = `(() => {
  const h = window.tbFsConnect;
  if (!h) return false;
  delete window.tbFsConnect;
  if (h.own) fs.connect = h.connect;
  else delete fs.connect;
  if (h.held) h.held();
  return !!h.held;
})()`;
const servicesAre = (cls) => tb.evaluate(`compilerStatusOuter.classList.contains(${JSON.stringify(cls)})`);
const limitedShot = {
  out: 'IDE/Images/Services_Limited.png',
  async take(want) {
    await lib.resetUi();
    if (!(await tb.poll(() => servicesAre('servicesOK'), { timeout: 60000, interval: 250 }))) {
      throw new Error('the services badge never said OPERATIONAL before the restart');
    }
    await tb.evaluate(HOLD_FS_CONNECT);
    try {
      await clickRestart();
      const held = await tb.poll(
        () => tb.evaluate('!!window.tbFsConnect?.held && compilerStatusOuter.classList.contains("servicesPARTIAL") && /LIMITED/.test(compilerStatus.innerText)'),
        { timeout: 60000, interval: 100 },
      );
      if (!held) throw new Error('the restarted compiler never asked for its FS connection, with the badge LIMITED');
      // the restart's line names the project's folder, which can be under the user's, and the console's Clear does
      // nothing until the compiler is connected: the name is replaced in the console's text, in the page only
      await lib.nameUserAsUserIn('.debugConsoleOuter');
      await tb.log(`  the badge's title: ${JSON.stringify(await tb.evaluate('compilerStatusOuter.title'))}`);
      return await lib.capture(lib.snapOut(await lib.rectOf('#compilerStatusOuter')), { away: lib.parkMouse, want });
    } finally {
      await tb.evaluate(RELEASE_FS_CONNECT);
      if (!(await tb.poll(() => servicesAre('servicesOK'), { timeout: 60000, interval: 250 }))) {
        await tb.log('  the services badge did not go back to OPERATIONAL after the restart');
      }
      await clearUserFromConsole();
    }
  },
};

// shoot_docs's order (SHOTS): the licence badge, then the services badge
const shots = [communityShot, limitedShot];
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
