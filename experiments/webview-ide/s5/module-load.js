// Loads ES modules (.mjs) in a runner script, where tb.require takes only a function body: each file is read with
// tb.readFile, its relative imports are loaded first and replaced by their URLs, and it is imported from a URL that
// holds its text. Nothing of tblaunch changes for it. A library:
//   const { load } = await tb.require('module-load.js');
//   const m = await load(dir + '\\shot-change.mjs', { scheme: 'blob', replace: { 'png.mjs': '<module text>' } });
// `scheme` is blob (in a page, the default there) or data (Node's import takes no blob: URL). `replace` gives a file's text by its name
// instead of reading it, for a module that needs Node. An import that is not relative (node:zlib) is left as it is, and
// fails in a page. A file is loaded once for all the calls without `replace`,
// so that two modules that import a third share it.
const FROM = /((?:^|\n)(?:import|export|\})[^;'"]*?\bfrom\s*)(["'])(\.{1,2}\/[^"']+)\2/g;

// the file `spec` names, beside `file`
function beside(file, spec) {
  const parts = file.split('\\').slice(0, -1);
  for (const p of spec.split('/')) {
    if (p === '..') parts.pop();
    else if (p !== '.') parts.push(p);
  }
  return parts.join('\\');
}

function urlOf(text, scheme) {
  if (scheme === 'blob') return URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
  return `data:text/javascript;charset=utf-8,${encodeURIComponent(text)}`;
}

const IN_PAGE = typeof window !== 'undefined';
const cache = new Map();

async function load(file, { scheme = IN_PAGE ? 'blob' : 'data', replace = null } = {}) {
  if (!replace && !cache.has(scheme)) cache.set(scheme, new Map());
  const urls = replace ? new Map() : cache.get(scheme);
  const loaded = [];
  const order = [];
  async function prepare(f) {
    if (urls.has(f)) {
      if (!urls.get(f)) throw new Error(`module-load: ${f} imports itself, through others`);
      return urls.get(f);
    }
    urls.set(f, null);
    const name = f.split('\\').pop();
    const text = replace?.[name] ?? (await tb.readFile(f));
    let out = '';
    let at = 0;
    for (const m of text.matchAll(FROM)) {
      out += text.slice(at, m.index) + m[1] + JSON.stringify(await prepare(beside(f, m[3])));
      at = m.index + m[0].length;
    }
    out += text.slice(at);
    const url = urlOf(`${out}\n//# sourceURL=${encodeURI(f.replace(/\\/g, '/'))}`, scheme);
    urls.set(f, url);
    loaded.push(name);
    order.push({ f, url });
    return url;
  }
  const url = await prepare(file);
  try {
    return { module: await import(url), loaded };
  } catch (e) {
    // a syntax error does not say which file it is in: the first one, imported before those that need it, that fails
    for (const o of order) {
      const bad = await import(o.url).then(() => null, (x) => x);
      if (bad) {
        const error = new Error(`module-load: ${o.f}: ${bad.name}: ${bad.message}`);
        error.cause = bad;
        throw error;
      }
    }
    throw e;
  }
}

return { load };
