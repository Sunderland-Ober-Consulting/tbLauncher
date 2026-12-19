// What shared-load.js (in a runner script) and shared-load-check.mjs (in Node) both do with the docs repo's comparison
// modules, so that the answers can be compared: it imports nothing, and is itself loaded both ways.
// `change` is shot-change.mjs and `caption` shot-caption.mjs, as modules; `A` and `B` two decoded pictures of one size.

// a 32-bit FNV-1a of some bytes
export function hash(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
  return (h >>> 0).toString(16);
}

// `img` with every `step`th pixel's red channel moved by `by` levels
function moved(img, step, by) {
  const rgba = Uint8Array.from(img.rgba);
  for (let p = 0; p < img.width * img.height; p += step) rgba[p * 4] += rgba[p * 4] > 127 ? -by : by;
  return { width: img.width, height: img.height, rgba };
}

export function answers({ change, caption, A, B }) {
  const { withinNoise, strengthOf, shareOff, changeRegions, NOISE_LEVELS, NOISE_SHARE } = change;
  const strength = strengthOf(A, B);
  return {
    size: [A.width, A.height],
    pixels: [hash(A.rgba), hash(B.rgba)],
    limits: [NOISE_LEVELS, NOISE_SHARE],
    same: withinNoise(A, A),
    other: withinNoise(A, B),
    everyPixelOneLevel: withinNoise(A, moved(A, 1, 1)),
    fewByNoise: withinNoise(A, moved(A, 1000, 10)),
    manyByNoise: withinNoise(A, moved(A, 10, 10)),
    fewByMore: withinNoise(A, moved(A, 1000, 60)),
    strength: hash(strength.data),
    share: shareOff(strength, { level: 32 }),
    regions: changeRegions(strength, { level: 32 }).slice(0, 5),
    captions: [caption.captionTextRects(A, 2), caption.captionTextRects(B, 2)],
  };
}
