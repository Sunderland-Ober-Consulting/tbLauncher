// `tblaunch build --out <path>` makes every missing folder of the path (contract 66; before, only the last, its parent
// having to exist). tblaunch on one lane, a project of one module written here. The cases:
//   deep      --out three folders below the lane's folder, none of them there: exit 0, and `built` names a file that
//             exists in that folder
//   existing  --out a folder that is there: exit 0, and `built` is in it
//   blocked   --out a folder below a file: exit 2, standard error says "cannot create the --out folder", no file built
// Exit 0 when every case is as above, 1 otherwise.
//
//   node experiments/build-out/out-check.mjs --exe <tblaunch.exe> [--arch win32|win64] [--ide <twinBASIC.exe>]
//
// Rules: processes end by pid; the lane folders are removed at the end by path; nothing polls.
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOCS, installExe, killPids, laneFolders, makeLanes, processesUnder, runTblaunch, useTblaunch } from "../../phase2/lib.mjs";

const { values } = parseArgs({
  options: { exe: { type: "string" }, arch: { type: "string", default: "win32" }, ide: { type: "string" } },
});
if (!values.exe) {
  console.error("usage: out-check.mjs --exe <tblaunch.exe> [--arch win32|win64] [--ide <twinBASIC.exe>]");
  process.exit(2);
}
useTblaunch(values.exe);
const ide = installExe(values.ide);
const NAME = `lr-out-check-${values.arch}`;
const [lane] = makeLanes(ide, NAME, process.pid, 1);
const STARTUP = `Module Startup
    Public Sub Main()
    End Sub
End Module
`;
let bad = 0;
let cases = 0;

function judge(name, problems, line) {
  cases++;
  if (problems.length) bad++;
  console.log(`${problems.length ? "FAIL" : "ok  "} ${name}: ${line}${problems.length ? ` -- ${problems.join("; ")}` : ""}`);
}

try {
  const src = path.join(lane.tmp, "src");
  mkdirSync(path.join(src, "Sources"), { recursive: true });
  copyFileSync(path.join(DOCS, "bugs", "filed", "llvm-unhandled-error-crash", "src", "Settings"), path.join(src, "Settings"));
  writeFileSync(path.join(src, "Sources", "Startup.twin"), STARTUP.replace(/\n/g, "\r\n"));
  const build = async (name, out) => {
    const args = ["build", src, "--arch", values.arch, "--json", "--ide", lane.exe, "--out", out];
    const t0 = performance.now();
    const r = await runTblaunch(args, { tag: name, env: lane.env });
    const wall = Math.round(performance.now() - t0);
    let j = null;
    try {
      j = JSON.parse(r.stdout).runs[0];
    } catch {
      // judged by the case: no run object
    }
    return { code: r.code, j, wall, stderr: r.stderr, text: r.stdout.replace(/\s+/g, " ").slice(0, 300) };
  };
  const built = (r, out, p) => {
    if (r.code !== 0) p.push(`exit ${r.code}, not 0: ${r.j?.message ?? (r.stderr.trim() || r.text)}`);
    const b = r.j?.built ?? null;
    if (!b) p.push("no built member");
    else {
      if (!existsSync(b)) p.push(`built ${b} does not exist`);
      if (path.dirname(b).toLowerCase() !== out.toLowerCase()) p.push(`built ${b} is not in ${out}`);
    }
  };

  {
    const out = path.join(lane.tmp, "deep", "a", "b");
    const r = await build("deep", out);
    const p = [];
    built(r, out, p);
    judge("deep", p, `exit ${r.code}, ${r.wall} ms, built ${JSON.stringify(r.j?.built ?? null)}`);
  }
  {
    const out = path.join(lane.tmp, "existing");
    mkdirSync(out, { recursive: true });
    const r = await build("existing", out);
    const p = [];
    built(r, out, p);
    judge("existing", p, `exit ${r.code}, ${r.wall} ms, built ${JSON.stringify(r.j?.built ?? null)}`);
  }
  {
    const file = path.join(lane.tmp, "a-file");
    writeFileSync(file, "not a folder\r\n");
    const out = path.join(file, "below");
    const r = await build("blocked", out);
    const p = [];
    if (r.code !== 2) p.push(`exit ${r.code}, not 2`);
    if (!r.stderr.includes("cannot create the --out folder")) p.push(`standard error does not say "cannot create the --out folder": ${JSON.stringify(r.stderr.trim().slice(0, 300))}`);
    if (existsSync(out)) p.push(`${out} exists`);
    judge("blocked", p, `exit ${r.code}, ${r.wall} ms, ${JSON.stringify(r.stderr.trim().slice(0, 200))}`);
  }
} finally {
  const left = await processesUnder(lane.root);
  if (left.length) await killPids(left.map((p) => p.pid));
  for (const d of laneFolders(NAME, process.pid, 1)) rmSync(d, { recursive: true, force: true });
}
console.log(`SUMMARY out-check ${values.arch}: ${bad ? `${bad} of ${cases} case(s) failed` : `all ${cases} cases as expected`}`);
process.exit(bad ? 1 : 0);
