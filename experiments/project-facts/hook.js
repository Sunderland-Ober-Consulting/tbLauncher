// The page hook of jobs/project-facts.job.json: a document script tblaunch adds before main.js runs
// (TBLAUNCH_TEST_PAGE_SCRIPT, set by facts.mjs). It keeps window.__pf.log, one list in the page's own order, each entry
// {t: ms since the page began, k: kind, ...}:
//   var    a variable of main.js changed: name, v, from (the functions it was changed from)
//   tx     the list of unsaved transactions: n its length after a push, a splice or a replacement, from
//   call   a function of the page entered: name, a its first argument when it is a string, from
//   push   the compiler's file change applied by the page: code, path
// projectIsDirty, isClosingProject, projectFilePath, g_TraceMode, g_SessionFilesystemTransactions, root and fs are `var`s
// of main.js, so an accessor put on window first sees each `=`.
(() => {
  if (!/main\.htm$/i.test(location.pathname)) return;
  const pf = (window.__pf = { log: [], wrapped: [] });
  const push = (k, o) => { if (pf.log.length < 20000) pf.log.push({ t: Math.round(performance.now()), k, ...o }); };
  const from = () => [...new Set(String(new Error().stack).split('\n').slice(3, 11).map((l) => (/at (?:async )?(?:Object\.|window\.)?([\w.$]+) \(/.exec(l) || [])[1]).filter((n) => n && !/^(set|pf\w*)$/.test(n)))].slice(0, 5).join(' < ');
  const accessor = (name, onSet) => {
    let value;
    Object.defineProperty(window, name, {
      configurable: true, enumerable: true, get: () => value,
      set: (v) => { const old = value; value = v; try { onSet(v, old); } catch (e) { push('hookError', { name, message: e.message }); } },
    });
  };
  for (const name of ['projectIsDirty', 'isClosingProject', 'projectFilePath', 'g_TraceMode']) {
    accessor(name, (v, old) => { if (v !== old) push('var', { name, v: v === undefined ? null : v, from: from() }); });
  }
  accessor('g_SessionFilesystemTransactions', (v) => {
    if (!Array.isArray(v)) return;
    push('tx', { n: v.length, how: 'replaced', from: from() });
    for (const m of ['push', 'splice']) {
      const f = v[m];
      Object.defineProperty(v, m, { configurable: true, value: function () { const r = f.apply(this, arguments); push('tx', { n: this.length, how: m, from: from() }); return r; } });
    }
  });
  const wrap = (owner, names, label) => {
    for (const n of names) {
      const f = owner[n];
      if (typeof f !== 'function') { push('missing', { name: label + n }); continue; }
      owner[n] = function (a, b, c) {
        push('call', { name: label + n, a: typeof a === 'string' ? a.slice(0, 200) : undefined, from: from() });
        return f.apply(this, arguments);
      };
      pf.wrapped.push(label + n);
    }
  };
  let rootDone = false, fsDone = false;
  accessor('root', (v) => {
    if (!v || rootDone) return;
    rootDone = true;
    wrap(Object.getPrototypeOf(v), ['loadProject', 'loadProjectNow', 'loadProjectVBP', 'loadProjectFromFolder', 'saveProjectAs', 'allProjectsLoaded', 'afterSocketsAreConnected', 'forceTerminate'], 'root.');
  });
  accessor('fs', (v) => {
    if (!v || fsDone) return;
    fsDone = true;
    const proto = Object.getPrototypeOf(v);
    wrap(proto, ['syncToRemoteFileSystemJSON', 'clear'], 'fs.');
    const note = proto.processNotification;
    proto.processNotification = function (version, code, data) {
      try {
        const text = new TextDecoder().decode(data);
        push('push', { code, path: (/\/.*$/.exec(text) || [''])[0].slice(0, 200), version: String(version) });
      } catch (e) { push('hookError', { name: 'processNotification', message: e.message }); }
      return note.apply(this, arguments);
    };
  });
  document.addEventListener('DOMContentLoaded', () => wrap(window, ['openProject', 'frontPageOpenProject', 'openProjectFromFolder', 'closeProjectSafely', 'closeProjectNow', 'projectClosed', 'restartCompiler', 'askServerToSaveProject', 'doneLoadingMetaState'], ''));
})();
