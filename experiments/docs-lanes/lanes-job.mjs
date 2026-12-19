// The steps of jobs/docs-lanes.job.json: the docs repo's IDE and add-in lanes (ide-test.bat, addin-test.bat) on the
// shipped IDE and on tblaunch (plan/PLAN-phase4-lanes.md).
//
//   LR_LANES_OUT=<folder> TB_BETA=<n> node experiments/docs-lanes/lanes-job.mjs <step> ...
//
//   prepare <dir>        LR_LANES_OUT emptied; the user's settings of the help add-in exported there (the lanes clear
//                        and restore that key, so this is the copy to go back to if a run is killed); a whole copy of
//                        the install in <dir>\twinBASIC_IDE_BETA_<n>, its twinBASIC.exe replaced by the stand-in
//                        (twinBASIC.cs, compiled with the .NET Framework's csc)
//   run <name> <suite> <only> <part> <jobs> [<dir> <tblaunch.exe>]
//                        the docs repo's scripts/<suite>_test.mjs (ide or addin) on the lanes of the suite's lanes.mjs
//                        that <only> matches and that are in <part>: `settings`, the lanes that name applications whose
//                        saved settings they clear (no other runner may run beside them: it would see those keys go and
//                        come), or `<i>/<n>`, every n-th of the others. A part with no lane passes. On the shipped
//                        install, or with <dir> on prepare's copy. Its output goes to LR_LANES_OUT/<name>.txt too, and
//                        tblaunch's logs to LR_LANES_OUT/<name>-logs/. Exits with the runner's code
//   browser <name> [<dir> <tblaunch.exe>]
//                        the program with no project, started by the docs repo's launchIde: the command line of its
//                        WebView2's browser process, and whether its page can read an answer from another origin that
//                        sends no CORS header. Passes when the page can, and the process has the shipped shell's arguments
//
// LR_LANES_TIMES=<n>: `run` runs its lanes n times over, one after another, and fails when any run failed.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, createWriteStream, mkdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { listIdes } from "../../../../scripts/lib/tb-install.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const docs = path.resolve(here, "../../../..");
const OUT = path.resolve(process.env.LR_LANES_OUT);
const beta = process.env.TB_BETA;
const install = listIdes().find((i) => String(i.build) === beta);
if (!install) {
  console.error(`no install of BETA ${beta} on the Desktop`);
  process.exit(2);
}
const copyOf = (dir) => path.join(path.resolve(dir), `twinBASIC_IDE_BETA_${beta}`);

const [step, ...a] = process.argv.slice(2);
if (step === "prepare") {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const key = "HKCU\\Software\\VB and VBA Program Settings\\tbDocsHelp";
  if (spawnSync("reg", ["query", key], { windowsHide: true }).status === 0) {
    const r = spawnSync("reg", ["export", key, path.join(OUT, "tbDocsHelp-before.reg"), "/y"], { windowsHide: true });
    if (r.status !== 0) throw new Error("the help add-in's settings could not be exported");
  }
  const copy = copyOf(a[0]);
  cpSync(path.dirname(install.exe), copy, { recursive: true });
  const built = path.join(path.resolve(a[0]), "stand-in.exe");
  const csc = path.join(process.env.SystemRoot, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
  const r = spawnSync(csc, ["/nologo", "/target:winexe", "/platform:x86", `/out:${built}`, path.join(here, "twinBASIC.cs")], {
    windowsHide: true,
    encoding: "utf8",
  });
  process.stdout.write(r.stdout ?? "");
  if (r.status !== 0) process.exit(1);
  copyFileSync(built, path.join(copy, "twinBASIC.exe"));
  console.log(`the copy of BETA ${beta} with the stand-in: ${copy}`);
} else if (step === "run") {
  const [name, suite, only, part, jobs, dir, tblaunch] = a;
  const all = (await import(pathToFileURL(path.join(docs, "test", suite, "lanes.mjs")).href)).default;
  const saves = (l) => (l.settings ?? []).length > 0;
  const [nth, of] = part.split("/").map(Number);
  const names = all
    .filter((l) => saves(l) === (part === "settings"))
    .map((l) => l.name ?? path.basename(l.file).replace(/\.test\.mjs$/, ""))
    .filter((_, i) => part === "settings" || i % of === nth - 1)
    .filter((n) => new RegExp(only).test(n));
  if (!names.length) {
    console.log(`no lane of ${suite} matches ${only} in part ${part}`);
    process.exit(0);
  }
  const env = { ...process.env };
  let ide = install.exe;
  if (dir) {
    ide = path.join(copyOf(dir), "twinBASIC.exe");
    env.LR_TBLAUNCH = path.resolve(tblaunch);
    env.LR_SHIM_LOGS = path.join(OUT, `${name}-logs`);
  }
  const log = createWriteStream(path.join(OUT, `${name}.txt`));
  const once = () =>
    new Promise((resolve) => {
      const args = [`scripts/${suite}_test.mjs`, "--only", `^(${names.join("|")})$`, "--jobs", jobs, "--ide", ide];
      const p = spawn(process.execPath, args, { cwd: docs, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
      for (const s of [p.stdout, p.stderr])
        s.on("data", (d) => {
          process.stdout.write(d);
          log.write(d);
        });
      p.on("close", (code) => resolve(code ?? 1));
    });
  let worst = 0;
  for (let i = 0; i < Number(process.env.LR_LANES_TIMES || 1); i++) worst = Math.max(worst, await once());
  log.end(() => process.exit(worst));
} else if (step === "browser") {
  const [name, dir, tblaunch] = a;
  const { attachIde, launchIde, shutdownIdeAsync } = await import(
    pathToFileURL(path.join(docs, "scripts/lib/tb-ide.mjs")).href
  );
  if (dir) {
    process.env.LR_TBLAUNCH = path.resolve(tblaunch);
    process.env.LR_SHIM_LOGS = path.join(OUT, `${name}-logs`);
  }
  const server = createServer((req, res) => res.end("other origin"));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const appdata = path.join(process.env.TEMP, `${name}-appdata`);
  mkdirSync(appdata, { recursive: true });
  const run = await launchIde({ exe: dir ? path.join(copyOf(dir), "twinBASIC.exe") : install.exe, env: { APPDATA: appdata } });
  let ok = false;
  try {
    const c = await attachIde(run.port);
    const profile = run.folders[1].toLowerCase();
    const q = "Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | ForEach-Object { $_.CommandLine }";
    const r = spawnSync("powershell", ["-NoProfile", "-Command", q], { encoding: "utf8", windowsHide: true });
    const lines = r.stdout.split(/\r?\n/).filter((l) => l.toLowerCase().includes(profile) && !/ --type=/.test(l));
    const url = JSON.stringify(`http://127.0.0.1:${server.address().port}/`);
    const read = await c.evaluate(`fetch(${url}).then((r) => r.text(), (e) => "failed: " + e.message)`, { awaitPromise: true });
    for (const l of lines) console.log(`browser: ${l}`);
    console.log(`another origin: ${read}`);
    const wanted = ["--disable-features=msEnhancedTrackingPreventionEnabled", "--disable-web-security"];
    ok = read === "other origin" && lines.length > 0 && lines.every((l) => wanted.every((w) => l.split(" ").includes(w)));
    c.close();
  } finally {
    await shutdownIdeAsync(run);
    server.close();
  }
  process.exit(ok ? 0 : 1);
} else {
  console.error(`no step ${step}`);
  process.exit(2);
}
