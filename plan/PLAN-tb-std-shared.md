# tb-std.js from the docs repo's modules

A draft for the owner. `tb-std.js` (the runner's `tb.page` and `tb.ide`, CONTRACT.md 2.8) carries copies of the docs
repo's screenshot code; this replaces them with the docs repo's own files, built into tblaunch. The docs repo is
canonical for that code (the owner, 2026-12-19).

## What is copied now

| in `tb-std.js` | the docs repo's | since the copy |
|---|---|---|
| `pixelDiff`, `withinNoise`, the `NOISE_*` limits | `scripts/lib/shot-change.mjs` (copied at `81f5b624`) | `withinNoise(A, B, rule)` takes rectangles to leave out and a window's title text (`2aa1a91e`); with no rule it answers as the copy does |
| the `stable` loop of `captureScreenshot` | `settleCapture`, `scripts/lib/shot-settle.mjs` (`57ff9854`) | it takes its decoder as an argument (`749d0fb6`) and can stop at a wanted picture (`57bcecb5`); with no picture wanted it settles as the copy does |
| `decodePng` (over `DecompressionStream`) | `decodePng`, `scripts/lib/png.mjs` | the docs one uses `node:zlib`, so no page can run it; ours is tblaunch's own, and so is `shoot-lib.js`'s second copy |

The copies reach tblaunch by hand: `s5/splice-bootstrap.py` pastes `runner-bootstrap.js` with `tb-std.js` into
`Runner.twin` as `b.Append` lines, and that text is committed.

## One code for both: plain ES modules

The form both sides use directly is an ES module with no Node import, which `shot-change.mjs`, `shot-settle.mjs`,
`shot-caption.mjs` and `shot-geometry.mjs` already are: Node imports them, the page imports them from a `blob:` URL
and a `new Function` body in Node from a `data:` URL (`s5/module-load.js`; the `shared-load` job checked all three on
both tblaunch builds and the shipped-IDE host). Nothing needs a second, non-module form.

**The docs repo's part (`tbdocs-12`, if the owner agrees):** a PNG decoder in that form, say
`scripts/lib/png-decode.mjs`, async, over `DecompressionStream` (global in Node 18 and later and in every page). Its
Node tools keep `png.mjs`'s synchronous decoder where they need one, and may pass the new one to `settleCapture`.
Then `tb-std.js` and `shoot-lib.js` drop their decoders too.

## Our part

1. **The build embeds the modules.** `build.mjs` splices the bootstrap into the staged copy of `Runner.twin` on every
   build, as `splice-bootstrap.py` does by hand now (that script goes): `runner-bootstrap.js`, `tb-std.js`, and the
   text of each docs module `tb-std.js` names, as strings, read from the docs checkout the build already reads
   `scripts/impexp` from. The committed `Runner.twin` keeps a marker in place of the bootstrap. The build logs the docs
   commit, and `installed.json` records it, so an install says which docs code it carries.
2. **`tb-std.js` loads them as modules**, once, on first use: each string imported from a `blob:` URL in the page and a
   `data:` URL in Node (`tools/tb-control.mjs` runs the same body), its relative imports rewritten as `module-load.js`
   does. `pixelDiff`, `withinNoise`, the limits and the `stable` loop come from `shot-change.mjs` and `shot-settle.mjs`;
   the decoder from `png-decode.mjs` once it exists, ours until then.
3. **What a script sees does not change.** `captureScreenshot`'s `stable` keeps its result, its log line ("settled by
   noise") and its error text (the docs message, with the `tb.page.captureScreenshot:` prefix ours has); a null
   decode still counts as no match.
4. **Checks:** the landing job, the `pictures` set and `control` set of `webview-ide` (the pipe client loads
   `tb-std.js` too), and `about-versions` (the noise rule's limits).

## Contract

None by itself: the behaviour is the same, and alone it would be 51.1 (the owner chose contract 52 with `want`, below). CONTRACT.md 2.8 says "the docs repo's rule" already;
it gains one line saying the code is the docs repo's own, built in.

**Optional, contract 52:** `captureScreenshot(path, {stable, want})`, where `want` is a picture's PNG (base64) the
capture may stop at as soon as it is within that picture's noise rule, the docs repo's `57bcecb5` rule that the owner
approved for shoot_docs on 2026-12-20. The runner's own checks would use it as shoot_docs does. Only with the owner's
word.

## Decided (the owner, 2026-12-21)

- **Splice at build**, as in "Our part" 1, then **replaced the same day by resources** (the owner): `runner-bootstrap.js`,
  `tb-std.js` and the docs modules are files of `src/launcher/Resources/RUNNER/` (the docs ones through `tBLaunch.json`'s
  includes), read at run time by `Runner.twin`'s `RunBootstrapHtml` and `WithShared`. No generator, no escaping into
  `b.Append` lines; "Our part" 1 and 2 above are superseded where they say otherwise. RESUME.md has the state.
- **Ask `tbdocs-12` for `png-decode.mjs`.**
- **`want` comes with it, as contract 52**: so the install is 52.0, with CONTRACT.md 2.8, a Versions entry and a
  CHANGELOG section.
