// Reads what s5/about-versions.js wrote (about-<theme>-<nn>.png and about-<theme>.json in <dir>) and, per theme:
// counts the versions the captures come in (outside the unsteady rects), prints how far each is from the first, and
// writes, to look at:
//   about-<theme>-marks.png    the first capture, dimmed, every pixel that differs in any capture in magenta and the
//                              unsteady rects outlined in cyan
//   about-<theme>-strip-N.png  each region of difference of the first two versions, enlarged 6 times: the first
//                              version above, the other below
//   node experiments/webview-ide/s5/about-versions-report.mjs <dir>
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { docsImport } from "../../../tools/docs-root.mjs";

const { decodePng, encodePng } = await docsImport("scripts/lib/png.mjs");

const dir = process.argv[2];
if (!dir) {
  console.error("usage: about-versions-report.mjs <dir>");
  process.exit(2);
}
const inRects = (rects, x, y) => rects.some((r) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1);
for (const theme of ["dark-plain", "dark-cut", "light-plain", "light-cut"]) {
  const files = readdirSync(dir).filter((n) => new RegExp(`^about-${theme}-\\d+\\.png$`).test(n)).sort();
  if (!files.length) continue;
  const { masks, clip, facts } = JSON.parse(readFileSync(path.join(dir, `about-${theme}.json`), "utf8"));
  // the dialog's own box in the capture's device pixels: a pixel outside it is what lies behind the dialog
  const top = facts.chain[0].box;
  const inside = {
    x0: Math.ceil((top.x - clip.x) * facts.dpr),
    y0: Math.ceil((top.y - clip.y) * facts.dpr),
    x1: Math.floor((top.x + top.width - clip.x) * facts.dpr),
    y1: Math.floor((top.y + top.height - clip.y) * facts.dpr),
  };
  console.log(`${theme}: clip ${JSON.stringify(clip)}; the dialog's box ${JSON.stringify(top)}: whole device pixels of it x ${inside.x0}-${inside.x1 - 1}, y ${inside.y0}-${inside.y1 - 1}`);
  const shots = files.map((n) => decodePng(readFileSync(path.join(dir, n))));
  const [W, H] = [shots[0].width, shots[0].height];
  // the versions, by the pixels outside the rects
  const versions = [];
  const order = [];
  for (const s of shots) {
    let v = versions.findIndex((t) => {
      for (let i = 0; i < s.rgba.length; i += 4) {
        if (s.rgba[i] === t.rgba[i] && s.rgba[i + 1] === t.rgba[i + 1] && s.rgba[i + 2] === t.rgba[i + 2] && s.rgba[i + 3] === t.rgba[i + 3]) continue;
        if (!inRects(masks, (i / 4) % W, Math.floor(i / 4 / W))) return false;
      }
      return true;
    });
    if (v < 0) v = versions.push(s) - 1;
    order.push(v);
  }
  console.log(`${theme}: ${shots.length} captures, ${W} x ${H}, ${versions.length} version(s) outside the unsteady rects; in order: ${order.join(" ")}`);
  const any = new Uint8Array(W * H);
  versions.forEach((t, k) => {
    if (!k) return;
    let n = 0, most = 0, outside = 0;
    for (let i = 0; i < t.rgba.length; i += 4) {
      let d = 0;
      for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(t.rgba[i + c] - versions[0].rgba[i + c]));
      if (!d || inRects(masks, (i / 4) % W, Math.floor(i / 4 / W))) continue;
      n++;
      most = Math.max(most, d);
      any[i / 4] = 1;
      const px = (i / 4) % W, py = Math.floor(i / 4 / W);
      if (px < inside.x0 || px >= inside.x1 || py < inside.y0 || py >= inside.y1) outside++;
    }
    console.log(`  version ${k} against version 0: ${n} pixel(s), by at most ${most} level(s); ${outside} of them outside the dialog's box`);
  });
  // the marks
  const m = Buffer.from(versions[0].rgba);
  for (let p = 0; p < W * H; p++) {
    const i = p * 4;
    if (any[p]) m[i] = 255, m[i + 1] = 0, m[i + 2] = 255, m[i + 3] = 255;
    else for (let c = 0; c < 3; c++) m[i + c] = Math.round(m[i + c] * 0.45 + (theme.startsWith("dark") ? 0 : 110));
  }
  const dot = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    m[i] = 0, m[i + 1] = 255, m[i + 2] = 255, m[i + 3] = 255;
  };
  for (const r of masks) {
    for (let x = r.x0; x < r.x1; x++) dot(x, r.y0), dot(x, r.y1 - 1);
    for (let y = r.y0; y < r.y1; y++) dot(r.x0, y), dot(r.x1 - 1, y);
  }
  writeFileSync(path.join(dir, `about-${theme}-marks.png`), encodePng({ width: W, height: H, rgba: m }));
  if (versions.length < 2) continue;
  // the regions of difference of versions 0 and 1: runs of rows, then of columns
  const [A, B] = versions;
  const differs = (x, y) => {
    const i = (y * W + x) * 4;
    if (inRects(masks, x, y)) return false;
    return A.rgba[i] !== B.rgba[i] || A.rgba[i + 1] !== B.rgba[i + 1] || A.rgba[i + 2] !== B.rgba[i + 2] || A.rgba[i + 3] !== B.rgba[i + 3];
  };
  const boxes = [];
  const seen = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (seen[y * W + x] || !differs(x, y)) continue;
      // grow a box over the differing pixels joined to this one, with a gap of up to 2
      let [x0, y0, x1, y1] = [x, y, x, y];
      for (let grew = true; grew; ) {
        grew = false;
        for (let yy = Math.max(0, y0 - 2); yy <= Math.min(H - 1, y1 + 2); yy++)
          for (let xx = Math.max(0, x0 - 2); xx <= Math.min(W - 1, x1 + 2); xx++) {
            if (seen[yy * W + xx] || !differs(xx, yy)) continue;
            seen[yy * W + xx] = 1;
            if (xx < x0 || xx > x1 || yy < y0 || yy > y1) grew = true;
            x0 = Math.min(x0, xx), x1 = Math.max(x1, xx), y0 = Math.min(y0, yy), y1 = Math.max(y1, yy);
          }
      }
      boxes.push({ x0, y0, x1, y1 });
    }
  boxes.forEach((b, k) => {
    // at most 160 pixels of its length, 6 around it, 6 times enlarged; version 0 above, version 1 below
    const Z = 6, PAD = 6, MAX = 160;
    const cx0 = Math.max(0, b.x0 - PAD), cy0 = Math.max(0, b.y0 - PAD);
    const cw = Math.min(W - cx0, Math.min(b.x1 - b.x0 + 1, MAX) + 2 * PAD), ch = Math.min(H - cy0, Math.min(b.y1 - b.y0 + 1, MAX) + 2 * PAD);
    const out = { width: cw * Z, height: (ch * 2 + 1) * Z, rgba: Buffer.alloc(cw * Z * (ch * 2 + 1) * Z * 4, 255) };
    [A, B].forEach((src, half) => {
      for (let y = 0; y < ch; y++)
        for (let x = 0; x < cw; x++) {
          const i = ((cy0 + y) * W + cx0 + x) * 4;
          for (let zy = 0; zy < Z; zy++)
            for (let zx = 0; zx < Z; zx++) {
              const o = (((half * (ch + 1) + y) * Z + zy) * out.width + x * Z + zx) * 4;
              src.rgba.copy ? src.rgba.copy(out.rgba, o, i, i + 4) : out.rgba.set(src.rgba.subarray(i, i + 4), o);
            }
        }
    });
    writeFileSync(path.join(dir, `about-${theme}-strip-${k}.png`), encodePng(out));
    console.log(`  region ${k}: x ${b.x0}-${b.x1}, y ${b.y0}-${b.y1} (about-${theme}-strip-${k}.png shows ${cw} x ${ch} pixels of it)`);
  });
}
