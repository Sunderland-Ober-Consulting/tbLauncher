// BETA 1067's page asks each compiler for a window (root request 48, GetIDEHandle) once it has loaded the project, and sends
// the answer to the host as ReadFileDataBase64("EnableWindow:<answer>"). What window that is, and what the shipped host
// does to it, against tblaunch in its place (build.mjs's windowed twinBASIC.exe in a copy of the install).
//
//   TB_BETA=<n> node experiments/ide-handle/probe.mjs shipped
//   TB_BETA=<n> node experiments/ide-handle/probe.mjs tblaunch <twinBASIC.exe>
//
// Each IDE is on a private desktop (launchIde). It prints the answer, the window it names, and every top-level window of
// the IDE's and the compiler's with its style, for the IDE as it stands and after a restart of the compiler. It names the
// IDE's own main window (measured on 1067, 2026-12-29). Then that window is disabled from outside, as a program's dialog
// leaves it when its compiler goes, and the compiler restarted. Exit 0 when the window is enabled again, or below 1067.
import { copyFileSync, mkdtempSync } from "node:fs";
import path from "node:path";
import { docsImport } from "../../tools/docs-root.mjs";

const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const { makeIdeCopy } = await docsImport("scripts/lib/tb-ide-copy.mjs");
const { attachIde, compilerPid, awaitNewCompiler, desktopWindows, launchIde, launchOnDesktop, shutdownIdeAsync, sleep } = await docsImport("scripts/lib/tb-ide.mjs");
const [which, given] = process.argv.slice(2);
const install = listIdes().find((i) => String(i.build) === process.env.TB_BETA);
if (!install || !["shipped", "tblaunch"].includes(which) || (which === "tblaunch") !== !!given) {
  console.error("usage: TB_BETA=<n> node probe.mjs shipped | tblaunch <twinBASIC.exe>");
  process.exit(2);
}
const work = mkdtempSync(path.join(process.env.TEMP, "ide-handle-"));
const project = path.join(work, "HelloWorld.twinproj");
copyFileSync(path.join(path.dirname(install.exe), "projects", "Sample 1.    HelloWorld", "projectName.twinproj"), project);
let exe = install.exe;
if (which === "tblaunch") {
  exe = makeIdeCopy({ ide: install.exe, dest: path.join(work, "ide") });
  copyFileSync(path.resolve(given), exe);
}
const WS_VISIBLE = 0x10000000, WS_DISABLED = 0x08000000, WS_CHILD = 0x40000000;
const styles = (s) => [s & WS_VISIBLE ? "visible" : "hidden", s & WS_DISABLED ? "DISABLED" : "enabled", s & WS_CHILD ? "child" : ""].filter(Boolean).join(" ");
const ide = await launchIde({ exe, project });
let code = 1;
try {
  const c = await attachIde(ide.port);
  if (!c) throw new Error("no page");
  const loaded = async () => {
    for (const end = Date.now() + 30000; Date.now() < end; await sleep(100)) {
      if (await c.evaluate("typeof root !== 'undefined' && !!context.projectLoaded.value && lockUICount === 0 && !!root.compilerProcessId").catch(() => false)) return;
    }
    throw new Error("the project did not load in 30 s");
  };
  const show = async (when) => {
    await sleep(1500);
    const answer = await c.evaluate("new Promise((ok) => { setTimeout(() => ok('no answer'), 5000); root.webSocket.request0(48, (code, d) => ok(code + ' ' + JSON.stringify(new TextDecoder().decode(d)))); })", { awaitPromise: true });
    const compiler = await compilerPid(c);
    console.log(`${which} ${when}: request 48 answered ${answer}; the IDE is pid ${ide.pid}, the compiler ${compiler}`);
    const n = Number((/"(-?\d+)"/.exec(answer) || [])[1]);
    const list = await desktopWindows(ide.desktop, { children: true });
    const named = list.find((w) => (w.hwnd >>> 0) === (n >>> 0));
    console.log(`  it names ${named ? `class ${named.class}, title ${JSON.stringify(named.title.slice(0, 60))}, pid ${named.pid}, depth ${named.depth}, ${styles(named.style)}, owner ${named.owner}` : "no window listed on the desktop"}`);
    for (const w of list) if (w.depth === 0 && (w.pid === compiler || w.pid === ide.pid)) console.log(`    ${w.pid === compiler ? "compiler" : "IDE     "} ${w.hwnd} ${w.class} ${JSON.stringify(w.title.slice(0, 50))} ${styles(w.style)} owner ${w.owner}`);
    return named?.hwnd;
  };
  await loaded();
  await show("at the start");
  const before = await compilerPid(c);
  await c.evaluate("executeIdeCommand('tbCompiler_Restart'); 0");
  await awaitNewCompiler(c, before);
  await loaded();
  const named = await show("after a restart");
  // as a program's dialog leaves the window when its compiler goes: disabled. Does the next compiler's start enable it?
  const enabled = async () => {
    const w = (await desktopWindows(ide.desktop)).find((x) => x.hwnd === named);
    return w ? !(w.style & WS_DISABLED) : null;
  };
  const ps = await launchOnDesktop({
    exe: path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), desktop: ide.desktop, env: process.env,
    args: ["-NoProfile", "-Command", `Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool EnableWindow(IntPtr h, bool e);'; [void][W.U]::EnableWindow([IntPtr]${named}, $false)`],
  });
  await ps.exited;
  const off = await enabled();
  const last = await compilerPid(c);
  await c.evaluate("executeIdeCommand('tbCompiler_Restart'); 0");
  await awaitNewCompiler(c, last);
  await loaded();
  await sleep(1500);
  const on = await enabled();
  console.log(`${which}: the IDE's window disabled from outside: enabled ${off}; after the next compiler's start: enabled ${on}`);
  if (off !== false) throw new Error("the window could not be disabled");
  // tblaunch does as the shipped IDE of the same BETA: from 1067 the window is enabled again
  if (Number(process.env.TB_BETA) >= 1067 && on !== true) throw new Error("the window stays disabled");
  code = 0;
} catch (e) {
  console.log(`probe: FAILED: ${e.message}`);
} finally {
  await shutdownIdeAsync(ide);
}
process.exit(code);
