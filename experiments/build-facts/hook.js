// The page hook of jobs/build-facts.job.json: a document script tblaunch adds before main.js runs
// (TBLAUNCH_TEST_PAGE_SCRIPT, set by facts.mjs). It keeps window.__bf.log, one list in the page's own order, each entry
// {t: ms since the page began, k: kind, ...}:
//   lock      lockUICount changed: v, and the functions it was changed from
//   licence   licenceIsSet changed: v (a boolean, never the key)
//   socket    a DAPSocket was made
//   req, rep  a debugger request (its command; doBuild's cleanOnly) and its reply (success, message)
//   ev        a debugger event, before the page's handler runs: its name and what is known of its body
//   add, upd, clr   the console list's entries, as text, and its clears
// lockUICount, licenceIsSet, debugSocket and debugConsoleContent are `var`s of main.js, so an accessor put on window
// first sees each `=`. DAPSocket is a class, wrapped on its prototype when the first one is made.
(() => {
  if (!/main\.htm$/i.test(location.pathname)) return;
  const bf = (window.__bf = { log: [], accessors: [] });
  const push = (k, o) => {
    if (bf.log.length < 50000) bf.log.push({ t: Math.round(performance.now()), k, ...o });
    else bf.dropped = (bf.dropped || 0) + 1;
  };
  const from = () => [...new Set(String(new Error().stack).split('\n').slice(3, 7).map((l) => (/at (?:Object\.|window\.)?([\w.$]+) \(/.exec(l) || [])[1]).filter(Boolean))].join(' < ');
  const accessor = (name, first, onSet) => {
    let value = first;
    Object.defineProperty(window, name, {
      configurable: true,
      enumerable: true,
      get: () => value,
      set: (v) => {
        const old = value;
        value = v;
        try { onSet(v, old); } catch (e) { push('hookError', { name, message: e.message }); }
      },
    });
    bf.accessors.push(name);
  };
  accessor('lockUICount', undefined, (v, old) => { if (v !== old) push('lock', { v, from: from() }); });
  accessor('licenceIsSet', undefined, (v, old) => { if (v !== old) push('licence', { v: !!v }); });

  const cut = (s) => (s === undefined || s === null ? undefined : String(s).slice(0, 300));
  let wrapped = false;
  const names = new WeakMap(); // a socket's requests by their number
  accessor('debugSocket', undefined, (socket) => {
    if (!socket) return;
    push('socket', {});
    if (wrapped) return;
    wrapped = true;
    const proto = Object.getPrototypeOf(socket);
    const request = proto.request;
    proto.request = function (command, args) {
      if (!names.has(this)) names.set(this, {});
      names.get(this)[this.sequenceId] = command;
      const o = { command };
      if (command === 'doBuild') o.cleanOnly = args.cleanOnly;
      if (command === 'evaluate') o.expression = cut(args.expression);
      push('req', o);
      return request.apply(this, arguments);
    };
    const received = proto.onReceivedObject;
    proto.onReceivedObject = function (e) {
      if (e.type === 'response') {
        push('rep', { command: (names.get(this) || {})[e.request_seq], success: e.success, message: cut(e.message) });
      } else if (e.type === 'event' && e.event !== 'procMonInfo' && e.event !== 'setStatusProgress') {
        const b = e.body;
        push('ev', { name: e.event, body: !!b, ...(b ? { keys: Object.keys(b).join(), threadId: b.threadId, percent: b.percent10 === undefined ? undefined : b.percent10 / 10, output: cut(b.output) } : {}) });
      }
      return received.apply(this, arguments);
    };
  });

  const entry = (html) => {
    const s = String(html);
    const m = /^<span class='([^']*)'>/.exec(s);
    const i = s.indexOf('</span>');
    const d = document.createElement('div');
    d.innerHTML = i < 0 ? s : s.substr(i + 7);
    return { cls: m ? m[1] : null, text: d.textContent.slice(0, 400) };
  };
  accessor('debugConsoleContent', undefined, (list, old) => {
    if (!list || typeof list !== 'object' || list === old) return;
    for (const [name, k] of [['addItem', 'add'], ['updateItem', 'upd'], ['clear', 'clr']]) {
      const f = list[name];
      if (typeof f !== 'function') continue;
      list[name] = function () {
        try { push(k, k === 'add' ? entry(arguments[0]) : k === 'upd' ? entry(arguments[1]) : {}); } catch (e) { push('hookError', { name, message: e.message }); }
        return f.apply(this, arguments);
      };
    }
  });
})();
