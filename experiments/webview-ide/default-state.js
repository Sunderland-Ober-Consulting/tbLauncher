// default-state.js --- the page script of default-state-check.mjs (contract 37): reads the window's size, a project's
// state and the recent projects through the host members the page uses, then asks for a write of each, and writes what
// it read to result.json under --out. In between it gives the page recent lists of its own (window.__tbRecents and
// window.__tbVb6Recents) and reads them back (`own`). The run ends with tb.exit, which saves the window (HostForm.Quit).
const SEEDED = "C:\\dscheck\\seeded.twinproj";
const WRITTEN = "C:\\dscheck\\written.twinproj";
const OWN = ["C:\\dscheck\\own-a.twinproj", "C:\\dscheck\\own-b.twinproj"];
const OWN_VB6 = "C:\\dscheck\\own.vbp";

const ready = await tb.poll(() => tb.evaluate("!!window.hostAppObject"), { timeout: 60000, interval: 100 });
if (!ready) throw new Error("the page had no hostAppObject within 60 s");

const read = await tb.evaluate(
  `(async () => ({
    recents1042: await hostAppObject.ReadFileDataBase64("GetRecentsList"),
    recentsShell: await hostAppObject.GetRecentsList(),
    state: await hostAppObject.LoadProjectMetaState(${JSON.stringify(SEEDED)}),
    width: window.outerWidth,
    height: window.outerHeight,
  }))()`,
  { awaitPromise: true },
);
// The page's own recent lists (contract 37's page hook, as the docs repo's setRecents sets them), then unset again.
const own = await tb.evaluate(
  `(async () => {
    window.__tbRecents = ${JSON.stringify(OWN.join("?"))};
    window.__tbVb6Recents = ${JSON.stringify(OWN_VB6)};
    const r = {
      recents1042: await hostAppObject.ReadFileDataBase64("GetRecentsList"),
      recentsShell: await hostAppObject.GetRecentsList(),
      vb6: await hostAppObject.GetVB6RecentProjects(),
    };
    delete window.__tbRecents;
    delete window.__tbVb6Recents;
    return r;
  })()`,
  { awaitPromise: true },
);
read.own = own;
tb.log(`read: recents ${String(read.recents1042).length} and ${String(read.recentsShell).length} chars, state ${String(read.state).length} chars, ${read.width}x${read.height}`);

await tb.evaluate(
  `(async () => {
    await hostAppObject.SaveProjectMetaState(${JSON.stringify(WRITTEN)}, '{"written":1}');
    await hostAppObject.AddRecentsList(${JSON.stringify(WRITTEN)});
    await hostAppObject.ReadFileDataBase64(${JSON.stringify(`AddRecentsList:${WRITTEN}`)});
    await hostAppObject.RemoveRecentsList(${JSON.stringify(SEEDED)});
    return true;
  })()`,
  { awaitPromise: true },
);
// Read back: what --no-save did not write is kept for the run (contract 43).
read.written = await tb.evaluate(`hostAppObject.LoadProjectMetaState(${JSON.stringify(WRITTEN)})`, { awaitPromise: true });
await tb.writeFile("result.json", JSON.stringify(read), "utf8");
tb.exit(0);
