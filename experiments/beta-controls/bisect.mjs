// The smallest set of a package's documentation samples that raises "No such interface supported" on a BETA. In BETA 1067
// nearly every sample of VBCCR18 and VBFLXGRD18 raises it in a batch, and one by itself does not (src/launcher/NOTES.md, "BETA 1067 re-check").
//
//   node experiments/beta-controls/bisect.mjs <package> <BETA> <control BETA> <tblaunch.exe>
//
// It runs sets of the package's samples through phase3/3-run-check.mjs: the first 2, 4, 8 and so on until one raises the
// error, then cuts that set down (ddmin). The set left is then run on the control BETA, and each of its samples by itself
// on the BETA. It starts no new run after LIMIT_MS, and says so. Exit 0 when a smallest set was found, 1 when none was or
// the time ran out, 2 when a run could not be made.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsImport } from "../../tools/docs-root.mjs";

const { listIdes } = await docsImport("scripts/lib/tb-install.mjs");
const LIMIT_MS = 45000;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const [pkg, beta, control, tblaunch] = process.argv.slice(2);
if (!tblaunch) {
  console.error("usage: node bisect.mjs <package> <BETA> <control BETA> <tblaunch.exe>");
  process.exit(2);
}
const began = Date.now();
const secs = () => `${((Date.now() - began) / 1000).toFixed(1)} s`;
const quote = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function check(build, ids, ...more) {
  const install = listIdes().find((i) => String(i.build) === String(build));
  if (!install) throw new Error(`no install of BETA ${build}`);
  const args = [path.join(root, "phase3", "3-run-check.mjs"), "--tblaunch", path.resolve(tblaunch), "--only", `Contributed/${pkg}/`, ...more];
  if (ids) args.push("--ids", `^(${ids.map(quote).join("|")})$`);
  const r = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", windowsHide: true, env: { ...process.env, TB_BETA: String(build), TB_IDE: install.exe } });
  if (r.error) throw r.error;
  return { status: r.status, out: r.stdout + r.stderr };
}
/** Whether a run of these samples raises the error. A run that ran nothing is a fault of this script, never a "no". */
function raises(ids, build = beta) {
  const { status, out } = check(build, ids);
  const ran = Number((/(\d+) ran,/.exec(out) || [])[1]);
  if (![0, 1].includes(status) || !ran) throw new Error(`3-run-check exited ${status}, ${ran} ran: ${out.slice(-1200)}`);
  const n = (out.match(/raised error -2147467262/g) || []).length;
  console.log(`${secs()}  BETA ${build}: ${ids.length} sample(s) given, ${ran} ran, ${n} raised it${ids.length <= 4 ? `: ${ids.join(", ")}` : ""}`);
  return n > 0;
}

let code = 1;
try {
  const list = check(beta, null, "--list");
  const all = [...new Set([...list.out.matchAll(/^\s+docs\/.*:\d+\s+\(([^()]+)\)\s*$/gm)].map((m) => m[1]))];
  if (all.length < 2) throw new Error(`--list named ${all.length} sample(s): ${list.out.slice(0, 1500)}`);
  console.log(`${pkg}: ${all.length} samples listed`);
  let set = null;
  for (let n = 2; ; n = Math.min(n * 2, all.length)) {
    if (raises(all.slice(0, n))) set = all.slice(0, n);
    if (set || n === all.length || Date.now() - began > LIMIT_MS) break;
  }
  if (!set) throw new Error("no set tried raised it");
  let parts = 2;
  let cut = false;
  while (set.length > 1) {
    const size = Math.ceil(set.length / parts);
    const chunks = [];
    for (let i = 0; i < set.length; i += size) chunks.push(set.slice(i, i + size));
    const rest = chunks.map((c) => set.filter((x) => !c.includes(x)));
    let next = null;
    // with two chunks a chunk's rest is the other chunk
    for (const c of chunks.length === 2 ? chunks : [...chunks, ...rest]) {
      if (Date.now() - began > LIMIT_MS) { cut = true; break; }
      if (raises(c)) { next = c; break; }
    }
    if (cut) break;
    if (next) {
      parts = chunks.length > 2 && next.length > size ? Math.max(parts - 1, 2) : 2;
      set = next;
    } else if (chunks.length >= set.length) break;
    else parts = Math.min(parts * 2, set.length);
  }
  console.log(`${pkg}: ${cut ? "out of time, maybe not the smallest" : "the smallest set"}, ${set.length} sample(s):`);
  for (const x of set) console.log(`  ${x}`);
  if (set.length <= 4) {
    console.log(`control, BETA ${control}: ${raises(set, control) ? "raised it too" : "did not raise it"}`);
    // a pair whose samples each run without it is the smallest, whether or not the cutting had the time to say so
    if (set.length > 1) cut = set.map((x) => raises([x])).includes(true) || (cut && set.length > 2);
  }
  code = cut ? 1 : 0;
} catch (e) {
  console.log(`bisect: FAILED: ${e.message}`);
  code = /^no set/.test(e.message) ? 1 : 2;
}
process.exit(code);
