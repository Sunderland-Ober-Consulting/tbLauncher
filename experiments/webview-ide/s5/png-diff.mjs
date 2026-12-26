// Where two folders' PNGs differ: for each PNG under <a> with a namesake under <b>, its size and, when the sizes agree,
// how many pixels differ, by how much at most, and their bounding box. With --mark <dir>, a copy of each differing
// picture with the differing pixels in magenta goes there.
//   node experiments/webview-ide/s5/png-diff.mjs <a> <b> [--mark <dir>]
import { readFileSync, readdirSync, statSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { docsImport } from "../../../tools/docs-root.mjs";

const { decodePng, encodePng } = await docsImport("scripts/lib/png.mjs");

const [a, b] = process.argv.slice(2);
const mi = process.argv.indexOf("--mark");
const mark = mi >= 0 ? process.argv[mi + 1] : null;
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)) : [path.join(d, n)]));
for (const f of walk(a).filter((f) => f.endsWith(".png"))) {
  const rel = path.relative(a, f);
  const g = path.join(b, rel);
  if (!existsSync(g)) continue;
  const x = readFileSync(f), y = readFileSync(g);
  if (x.equals(y)) {
    console.log(`same  ${rel}`);
    continue;
  }
  const A = decodePng(x), B = decodePng(y);
  if (A.width !== B.width || A.height !== B.height) {
    console.log(`size  ${rel}: ${A.width}x${A.height}, ${B.width}x${B.height}`);
    continue;
  }
  let n = 0, most = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  const m = Buffer.from(A.rgba);
  for (let i = 0; i < A.rgba.length; i += 4) {
    let d = 0;
    for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs(A.rgba[i + k] - B.rgba[i + k]));
    if (!d) continue;
    n++;
    most = Math.max(most, d);
    const px = (i / 4) % A.width, py = Math.floor(i / 4 / A.width);
    x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py);
    m[i] = 255; m[i + 1] = 0; m[i + 2] = 255; m[i + 3] = 255;
  }
  console.log(`diff  ${rel}: ${A.width}x${A.height}, ${n} pixel(s) differ, by at most ${most}, in x ${x0}-${x1}, y ${y0}-${y1}${n === 0 ? " (pixels equal: the encoding differs)" : ""}`);
  if (mark && n) {
    const o = path.join(mark, rel);
    mkdirSync(path.dirname(o), { recursive: true });
    writeFileSync(o, encodePng({ width: A.width, height: A.height, rgba: m }));
  }
}
