// Stage 6: a project that takes the compiler a while to compile (plan/PLAN-webview-ide.md section 23), for
// s6/crash.js's crashing project: s6/crash-inject.mjs ends its compiler once the page has connected to it, and a
// small project (the sample: 17 ms) is done before that end lands, where a real crash comes during the compile.
// Writes <dir> (run-proj's Settings and icon, and a module of <n> procedures) and packs it to <dir>\project.twinproj
// with tblaunch's pack; prints that path.
//   node experiments/webview-ide/s6/make-slow.mjs <dir> [--procs 4000] [--tblaunch <exe>]
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(process.argv[2]);
const opt = (name, def) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : def;
};
const procs = Number(opt("--procs", 4000));
const tblaunch = opt("--tblaunch", path.resolve(here, "../../../../launcher-re/out/launcher/tblaunch.exe"));
const src = path.join(dir, "src");
rmSync(dir, { recursive: true, force: true });
mkdirSync(path.join(src, "Sources"), { recursive: true });
cpSync(path.join(here, "..", "run-proj", "Settings"), path.join(src, "Settings"));
cpSync(path.join(here, "..", "run-proj", "Resources"), path.join(src, "Resources"), { recursive: true });
const lines = ["Module Slow", "", "    Public Sub Main()", "        Debug.Print P0(1)", "    End Sub", ""];
for (let i = 0; i < procs; i++) {
  lines.push(
    `    Public Function P${i}(ByVal x As Long) As Long`,
    `        Dim s As String = "p${i}" & CStr(x)`,
    `        If Len(s) > ${i % 7} Then x = x + ${i} Else x = x - 1`,
    `        P${i} = x * 2 + Len(s)`,
    "    End Function",
    "",
  );
}
lines.push("End Module", "");
writeFileSync(path.join(src, "Sources", "Slow.twin"), lines.join("\r\n"));
const out = path.join(dir, "project.twinproj");
execFileSync(tblaunch, ["pack", src, out], { stdio: ["ignore", "ignore", "inherit"] });
console.log(out);
