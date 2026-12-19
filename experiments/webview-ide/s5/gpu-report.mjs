// What jobs/gpu-probe.job.json found: for each setup, host and way of drawing (gpu, soft), how its pictures compare with
// the docs files, what drew them, and how long each took; then the pictures not equal to the docs file when drawn in
// software, measured against it.
//   node experiments/webview-ide/s5/gpu-report.mjs <the probe's out folder>
// Exit 1 when a run is missing, or was not drawn the way it was asked to be.
import { fileURLToPath } from "node:url";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { decodePng } from "../../../../../scripts/lib/png.mjs";
import { pixelDiff } from "../../../../../scripts/lib/shot-change.mjs";

const OUT = path.resolve(process.argv[2]);
const DOCS = fileURLToPath(new URL("../../../../../docs", import.meta.url));
const SHOT = /script: (\S+\.png): (.*) \((\d+) capture\(s\), (\d+) ms\)/g;
let bad = 0;
const left = [];
for (const file of readdirSync(OUT).filter((n) => /^\w+-(gpu|soft)-(real|tb32)\.txt$/.test(n)).sort()) {
  const name = file.slice(0, -4);
  const text = readFileSync(path.join(OUT, file), "utf8");
  const shots = [...text.matchAll(SHOT)].map((m) => ({ out: m[1], how: m[2], captures: Number(m[3]), ms: Number(m[4]) }));
  const drawn = /script: drawn by (.*)/.exec(text)?.[1]?.trim() ?? "?";
  const soft = /software|SwiftShader|Basic Render/i.test(drawn);
  const right = shots.length > 0 && drawn !== "?" && soft === name.includes("-soft-");
  if (!right) bad++;
  const n = (re) => shots.filter((s) => re.test(s.how)).length;
  const ms = shots.map((s) => s.ms).sort((a, b) => a - b);
  console.log(`${right ? "ok  " : "BAD "} ${name}: ${shots.length} pictures: ${n(/^byte/)} equal, ${n(/noise/)} within noise, ${n(/^DIFFERS/)} differ, ${n(/^no docs/)} no docs file; median ${ms[ms.length >> 1]} ms, sum ${ms.reduce((a, b) => a + b, 0)} ms; ${drawn}`);
  if (name.includes("-soft-")) {
    const dir = path.join(OUT, name.endsWith("-real") ? name : `${name}-out`);
    for (const s of shots.filter((x) => /^DIFFERS/.test(x.how))) {
      const [f, g] = [path.join(dir, s.out), path.join(DOCS, s.out)];
      if (!existsSync(f)) continue;
      const A = decodePng(readFileSync(f)), B = decodePng(readFileSync(g));
      if (A.width !== B.width || A.height !== B.height) {
        left.push(`${name} ${s.out}: ${A.width}x${A.height}, the docs file ${B.width}x${B.height}`);
        continue;
      }
      let apart = 0, most = 0;
      for (let i = 0; i < A.rgba.length; i += 4) {
        const d = pixelDiff(A, i, B, i);
        if (d > 1) apart++;
        most = Math.max(most, d);
      }
      left.push(`${name} ${s.out}: ${((100 * apart) / (A.width * A.height)).toFixed(3)}% of the pixels, by up to ${most}`);
    }
  }
}
console.log(left.length ? `\nstill not the docs file in software:\n${left.join("\n")}` : "\nin software every picture is the docs file");
process.exit(bad ? 1 : 0);
