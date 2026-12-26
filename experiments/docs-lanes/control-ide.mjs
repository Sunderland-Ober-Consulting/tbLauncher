// The docs repo's tb-ide.mjs for a lane on the control channel (control-hook.mjs): launchIde and attachIde start and
// attach to `tblaunch ide --control` (LR_TBLAUNCH, on the install the lane gives) with no remote debugging port;
// everything else is the docs repo's. Both give what the docs repo's give: a run that shutdownIdeAsync can end, and a
// connection with dialogs, pageBlocked and wire.
//
// What the docs repo's tools race the page for over a port is done before the page is loaded (`load`): the script that
// makes the settings a fresh install's, and the watch on the page's sockets.
//
// Each connection adds a line to LR_CONTROL_PROOF, so that a run can show that its lanes used the channel.
import { appendFileSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
// "docs:" names a module of the documentation repository (tools/docs-root.mjs): control-hook.mjs, which loads this
// file, resolves it.
import { hookSource, fixesWithout } from "docs:scripts/lib/tb-defaults.mjs";
import { ADDIN_TEST_ENV, IDE_FLAGS, leaseSlot } from "docs:scripts/lib/tb-ide.mjs";
import { watchCompiles } from "docs:scripts/lib/tb-wire.mjs";
import { startControl } from "../../tools/tb-control.mjs";

export * from "docs:scripts/lib/tb-ide.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const open = new Map(); // the pipe's name, which the lane takes for the port: { c, fixes, userSettings }

export async function launchIde({ exe, project, slot = null, env = {}, browserArgs = "", flags = IDE_FLAGS, userSettings = false, unfixed = [], show = false }) {
  if (show) throw new Error("a lane on the control channel is never shown");
  const fixes = fixesWithout(unfixed);
  const own = slot ? null : await leaseSlot({ tag: "control lane" });
  const s = slot ?? own;
  const temp = path.join(process.env.TEMP, `tbcontrol-tmp-${s.slot}`);
  const profile = path.join(process.env.TEMP, `tbcontrol-wv2-${s.slot}`);
  for (const dir of [temp, profile]) rmSync(dir, { recursive: true, force: true });
  mkdirSync(temp, { recursive: true });
  const full = { ...process.env, TEMP: temp, TMP: temp, [ADDIN_TEST_ENV]: "1", ...env };
  delete full.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS;
  delete full.WEBVIEW2_USER_DATA_FOLDER;
  delete full.NODE_OPTIONS;
  if (browserArgs) full.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = browserArgs;
  try {
    // LR_WIRE, a folder: each IDE writes its relay's capture there (--wire), named by its slot and start time.
    const wire = process.env.LR_WIRE ? ["--wire", path.join(process.env.LR_WIRE, `wire-${s.slot}-${Date.now()}.txt`)] : [];
    const args = [...(project ? [path.resolve(project)] : []), "--ide", exe, "--udf", profile, ...wire, ...flags];
    const { run, c } = await startControl({ exe: process.env.LR_TBLAUNCH, args, desktop: s.desktop, env: full });
    open.set(c.name, { c, fixes, userSettings });
    if (own) run.exited.then(() => own.release());
    return { pid: run.pid, launcher: run.launcher, folders: [temp, profile], port: c.name, slot: s.slot, desktop: s.desktop, hook: null };
  } catch (e) {
    await own?.release();
    throw e;
  }
}

export async function attachIde(name) {
  const { c, fixes, userSettings } = open.get(name) ?? {};
  if (!c) return null;
  open.delete(name);
  c.dialogs = [];
  c.pageBlocked = false;
  c.on((m) => {
    if (m.method !== "Page.javascriptDialogOpening") return;
    const { type, message } = m.params;
    c.dialogs.push({ type, message, at: Date.now() });
    c.send("Page.handleJavaScriptDialog", { accept: type === "alert" || type === "beforeunload" }).catch(() => {});
  });
  c.wire = watchCompiles(c);
  await c.send("Page.enable");
  await c.send("Network.enable");
  if (!userSettings) await c.send("Page.addScriptToEvaluateOnNewDocument", { source: hookSource(fixes) });
  await c.request("load");
  // the script's own marker: it ran, at the first load
  if (!userSettings) {
    const LOOK = "({ main: /main\\.htm$/i.test(location.pathname), ran: !!window.__tbDefaults })";
    let seen = null;
    for (const end = Date.now() + 30000; !seen?.main && Date.now() < end; await sleep(20)) seen = await c.evaluate(LOOK).catch(() => null);
    if (!seen?.main) throw new Error("the IDE's page never loaded main.htm");
    if (!seen.ran) throw new Error("the script put in before load did not run in the IDE's page");
  }
  if (process.env.LR_CONTROL_PROOF) appendFileSync(process.env.LR_CONTROL_PROOF, `${JSON.stringify({ pid: process.pid, lane: process.env.TB_ADDIN_LANE ? JSON.parse(process.env.TB_ADDIN_LANE).name : null, hello: c.hello })}\n`);
  return c;
}
