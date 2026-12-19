// A probe (2026-12-19): whether a runner script can use the docs repo's comparison modules as they are, loaded by
// module-load.js from blob: and from data: URLs. The pictures are decoded by shoot-lib.js's decoder, the docs repo's
// needing Node's zlib. What each scheme gives goes to shared-load.json in --out; shared-load-check.mjs compares it with
// Node's own import.
//   --read <the docs repo's scripts/lib> --read <the docs folder>, in that order (jobs/shared-load.job.json)
const { load } = await tb.require('module-load.js');
const lib = await tb.require('shoot-lib.js');
const [LIB, DOCS] = tb.readDirs.map((d) => d.replace(/[\\/]+$/, '').replace(/\//g, '\\'));
const HERE = tb.script.replace(/\//g, '\\').replace(/\\[^\\]*$/, '');
const picture = (name) => tb.readFile(`${DOCS}\\IDE\\Code\\Images\\${name}`, 'base64');
const A = await lib.decodePng(await picture('Bookmarks.png'));
const B = await lib.decodePng(await picture('Bookmarks.light.png'));
const said = (e) => ({ name: e?.name, message: e?.message, stack: String(e?.stack) });
const results = {};
for (const scheme of ['blob', 'data']) {
  const r = { ok: false };
  results[scheme] = r;
  try {
    let t = performance.now();
    const change = await load(`${LIB}\\shot-change.mjs`, { scheme });
    const caption = await load(`${LIB}\\shot-caption.mjs`, { scheme });
    const ops = await load(`${HERE}\\shared-load-ops.mjs`, { scheme });
    r.loadMs = Math.round(performance.now() - t);
    r.loaded = change.loaded;
    t = performance.now();
    r.answers = ops.module.answers({ change: change.module, caption: caption.module, A, B });
    r.answersMs = Math.round(performance.now() - t);
    r.ok = true;
    // what an error of a module says: one thrown in it, a syntax error in it
    const bad = (name, text) => load(`${HERE}\\${name}`, { scheme, replace: { [name]: text } });
    r.thrown = await bad('throws.mjs', '\n\nexport const f = () => {\n  throw new Error("from line 4");\n};\n')
      .then(({ module }) => module.f())
      .then(() => 'no error', said);
    r.syntax = await bad('syntax.mjs', '\n\nexport const f = ;\n').then(() => 'no error', said);
  } catch (e) {
    r.error = said(e);
  }
  await tb.log(`${scheme}: ${r.ok ? `loaded in ${r.loadMs} ms, answered in ${r.answersMs} ms` : `failed: ${r.error.message}`}`);
}
await tb.writeFile('shared-load.json', JSON.stringify(results, null, 1));
await tb.exit(0);
