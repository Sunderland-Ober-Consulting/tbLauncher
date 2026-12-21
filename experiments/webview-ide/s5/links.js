// Stage 5's first picture (plan/PLAN-webview-ide.md section 21): the docs repo's IDE/Images/Links.png, taken by
// tblaunch ide's runner as scripts/shoot_docs.mjs takes it, and compared with the docs file byte for byte. Probe 5
// (probe5-links.mjs) did the same from Node over the remote-debugging port; this is its port to tb, and since plan 26
// it is written on tb.page and tb.ide.
//
//   tblaunch ide --size 1280x880 --settings <app> --no-save --answer-dialogs --exit-after 90
//         --script <this file> --out <dir> --read <the docs repo's docs folder>
//
// Writes <out>/IDE/Images/Links.png, under its docs path, so that the job's `same` step judges it against the shipped
// IDE's (ck-np-real's, by no-project.js). Exit 0 when the picture equals the docs file, 1 when it differs or a step failed.
//
// What is shoot_docs's here: the no-project setup's prepare (the page at 1280x880 x2 and scale100, the New / Open
// dialog, PAGE_DEFAULTS, Cancel, the dark theme, the mouse parked) and the Links shot (the clip of #findUsOnline
// across #rootStatusBar, rounded out to device pixels).
const DOCS = tb.readDirs[0];
if (!DOCS) throw new Error('give the docs folder with --read');
const t0 = Date.now();
const ms = () => `${Date.now() - t0} ms`;

// shoot_docs's: the IDE's options, panel layouts and keyboard groups at their defaults, no recent projects
const PAGE_DEFAULTS = `(() => {
  const blocked = new Set(["RemoveRecentsList"]);
  hostAppObject = new Proxy(hostAppObject, {
    get(target, key) {
      if (blocked.has(key)) return async () => undefined;
      return Reflect.get(target, key);
    },
  });
  const differed = [];
  for (const o of ideOptionsSchema) {
    const now = JSON.stringify(liveIDEOptions[o.name]);
    if (now !== JSON.stringify(o.default)) differed.push(o.name + " was " + now);
    if (o.default === undefined) delete liveIDEOptions[o.name];
    else liveIDEOptions[o.name] = structuredClone(o.default);
  }
  differed.push(...Object.keys(liveIDEOptions2).filter((k) => k !== "projectExplorerFileMode").map((k) => "panel option " + k));
  liveIDEOptions2 = {};
  syncDockPanelOptions();
  if (Object.keys(customPanelLayouts).length) differed.push("custom panel layouts " + Object.keys(customPanelLayouts).join(","));
  if (activePanelLayoutName !== "<DEFAULT>") differed.push("active panel layout " + JSON.stringify(activePanelLayoutName));
  if (Object.keys(customKeyboardShortcutGroups).length) differed.push("keyboard groups " + Object.keys(customKeyboardShortcutGroups).join(","));
  if (activeKeyboardShortcutGroupNames !== "") differed.push("active keyboard groups " + JSON.stringify(activeKeyboardShortcutGroupNames));
  customPanelLayouts = {};
  activePanelLayoutName = "<DEFAULT>";
  customKeyboardShortcutGroups = {};
  activeKeyboardShortcutGroupNames = "";
  window.HostGetVB6RecentProjects = (done) => done("");
  window.HostGetRecentsList = (e) => {
    e.classList.add("frontPageListViewLIST");
    listviewFromArray(e, [], () => {});
  };
  changedIdeOptions();
  return JSON.stringify(differed);
})()`;

// ---- the run
// the no-project setup's prepare
const scale = await tb.poll(() => tb.evaluate('document.body?.className.match(/\\bscale\\d+\\b/)?.[0] ?? null'), { timeout: 60000, interval: 100 });
if (scale !== 'scale100') throw new Error(`the IDE's page is at ${scale ?? 'no scale'}, not scale100`);
await tb.page.setViewport({ width: 1280, height: 880, scale: 2 });
await tb.page.quiet();
await tb.page.frames();
if (!(await tb.ide.waitDialog('New / Open', { timeout: 60000 }))) throw new Error('the IDE showed no New / Open dialog');
// the dialog's host calls (its settings, the recent projects) are answered, and it is drawn (shoot-lib's dialogStill)
await tb.evaluate('hostAppObject.GetCmdLine("ignore")', { awaitPromise: true });
await tb.page.frames();
const differed = JSON.parse(await tb.evaluate(PAGE_DEFAULTS));
await tb.log(`page defaults at ${ms()}: ${differed.length ? differed.join('; ') : 'all as default'}`);
await tb.ide.closeDialog('Cancel');
await tb.ide.theme('dark');
await tb.page.parkMouse();
await tb.page.frames();
// the Links shot
await tb.ide.resetUi();
const bar = await tb.page.rect('#rootStatusBar');
const icons = await tb.page.rect('#findUsOnline');
if (!bar || !icons) throw new Error('the status bar has no community icons');
const clip = { x: icons.x, y: bar.y, width: icons.width, height: bar.height };
await tb.log(`clip ${JSON.stringify(await tb.page.snap(clip))} at ${ms()}`);
await tb.page.quiet();
await tb.page.frames();
const picked = await tb.page.captureScreenshot('IDE/Images/Links.png', { clip, snap: true, stable: true });
const want = await tb.readFile(DOCS + '/IDE/Images/Links.png', 'base64');
if (picked !== want) {
  await tb.log(`Links.png differs from docs/IDE/Images/Links.png (captured at ${ms()})`);
  await tb.exit(1);
}
await tb.log(`Links.png: byte-identical to docs/IDE/Images/Links.png (captured at ${ms()})`);
await tb.exit(0);
