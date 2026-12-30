// The page hook of jobs/project-hold-facts.job.json: a document script tblaunch adds before main.js runs
// (TBLAUNCH_TEST_PAGE_SCRIPT, set by facts.mjs, which puts `window.__holdAtStart = true;` before it for some cases). It holds
// each root.loadProject while window.__ph.on is true, as projectOpens "hold" would: the call is kept in __ph.held and made
// by __ph.go(), or forgotten by __ph.drop(). __ph.log is a list in the page's own order, {t, k, ...}: `load` a loader of
// root's entered, `held`, `go`, `drop`, `call` a function of the page entered.
(() => {
  if (!/main\.htm$/i.test(location.pathname)) return;
  const ph = (window.__ph = { on: !!window.__holdAtStart, held: [], log: [] });
  const push = (k, o) => { if (ph.log.length < 5000) ph.log.push({ t: Math.round(performance.now()), k, ...o }); };
  ph.go = () => { const h = ph.held.shift(); if (!h) return false; push('go', { path: h.path }); h.run(); return true; };
  ph.drop = () => { const h = ph.held.shift(); if (!h) return false; push('drop', { path: h.path }); return true; };
  let value;
  let done = false;
  Object.defineProperty(window, 'root', {
    configurable: true, enumerable: true, get: () => value,
    set: (v) => {
      value = v;
      if (!v || done) return;
      done = true;
      const proto = Object.getPrototypeOf(v);
      for (const name of ['loadProject', 'loadProjectNow', 'loadProjectVBP', 'loadProjectFromFolder', 'loadProjectFromMemory', 'forceTerminate']) {
        const f = proto[name];
        if (typeof f !== 'function') { push('missing', { name }); continue; }
        proto[name] = function (path, again) {
          const from = [...new Set(String(new Error().stack).split('\n').slice(2, 9).map((l) => (/at (?:async )?(?:Object\.|window\.)?([\w.$]+) \(/.exec(l) || [])[1]).filter(Boolean))].slice(0, 4).join(' < ');
          const shown = typeof path === 'string' ? path.slice(0, 160) : path === undefined ? null : typeof path;
          push('load', { name, path: shown, again: again === true || undefined, from });
          // a load the page makes again by itself is the same open
          if (name === 'loadProject' && ph.on && again !== true) {
            const self = this;
            const args = arguments;
            ph.held.push({ path, run: () => f.apply(self, args) });
            push('held', { path: shown });
            return undefined;
          }
          return f.apply(this, arguments);
        };
      }
    },
  });
  document.addEventListener('DOMContentLoaded', () => {
    for (const name of ['startNow', 'prepareToStart', 'showFrontPageDialog', 'closeProjectSafely', 'closeProjectNow', 'projectClosed', 'restartCompiler', 'restartCompilerSafely', 'doneLoadingMetaState', 'showModalDialog', 'alert']) {
      const f = window[name];
      if (typeof f !== 'function') { push('missing', { name }); continue; }
      window[name] = function (e) {
        push('call', { name, text: name === 'showModalDialog' ? String((e && e.innerText) || '').replace(/\s+/g, ' ').slice(0, 120) : name === 'alert' ? String(e).slice(0, 120) : undefined });
        return f.apply(this, arguments);
      };
    }
  });
})();
