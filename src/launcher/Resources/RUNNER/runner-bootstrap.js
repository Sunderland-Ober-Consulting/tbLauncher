'use strict';
(() => {
  const pending = new Map();
  const history = [];
  const listeners = new Set();
  let nextId = 1;
  let loading = null;
  let loadingLib = null;
  let libError = null;
  let nextLib = 1;
  const post = (m) => chrome.webview.postMessage(JSON.stringify(m));
  const call = (op, args) => new Promise((ok, fail) => {
    const id = nextId++;
    pending.set(id, { ok, fail });
    post({ id, op, ...args });
  });
  const failed = (e) => post({ op: 'fail', text: (e && e.stack) || String(e) });
  const tb = {
    cdp: (method, params) => call('cdp', { method, params: params || {} }),
    subscribe: (name) => call('subscribe', { name }),
    unsubscribe: (name) => call('unsubscribe', { name }),
    readFile: (path, encoding) => call('readFile', { path, encoding: encoding || 'utf8' }),
    writeFile: (path, data, encoding) => {
      if (typeof data !== 'string') return Promise.reject(new TypeError('writeFile: the data is a string (utf8 text, or base64 with "base64"), not ' + typeof data));
      return call('writeFile', { path, data, encoding: encoding || 'utf8' });
    },
    log: (...parts) => call('log', { text: parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ') }),
    sleep: (ms) => call('sleep', { ms: Math.max(0, Math.round(ms)) }),
    window: (state) => call('window', { state }),
    exit: (code) => call('exit', { code: code | 0 }),
    // The host's next native dialog (open, save, choose folder) answers this instead of showing ("" is cancelled).
    answerDialog: (answer) => call('answerDialog', { answer: answer == null ? '' : String(answer) }),
    // A library: the file's text is the body of a function of tb, whose return value this gives (a path as
    // readFile takes it). It loads as the script does, so an error in it, a syntax error included, names the file,
    // line and column.
    async require(path) {
      const text = await tb.readFile(path);
      const url = encodeURI(path.replace(/\\/g, '/'));
      const key = 'tbLib' + nextLib++;
      const el = document.createElement('script');
      el.textContent = 'window.' + key + ' = function (tb) {' + text + '\n};\n//# sourceURL=' + url;
      libError = null;
      loadingLib = url;
      document.head.appendChild(el);
      loadingLib = null;
      el.remove();
      const f = window[key];
      delete window[key];
      if (typeof f !== 'function') throw new SyntaxError(libError || 'require: ' + path + ' did not load');
      return f(tb);
    },
    seq: () => history.length,
    events: (since) => history.slice(since || 0),
    on(f) {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    async evaluate(expression, options) {
      const r = await tb.cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: !!(options && options.awaitPromise) });
      if (r.exceptionDetails) {
        const x = r.exceptionDetails;
        throw new Error('evaluate: ' + ((x.exception && x.exception.description) || x.text));
      }
      return r.result.value;
    },
    waitFor(kind, options) {
      const o = options || {};
      const since = o.since === undefined ? history.length : o.since;
      const test = (m) => (kind === '*' || m.event === kind) && (!o.test || o.test(m));
      const old = history.slice(since).find(test);
      if (old) return Promise.resolve(old);
      // the relay's events end when the event model stops: a wait on them fails then (cdp events go on)
      const relayWait = kind !== 'cdp' && kind !== 'modelStopped';
      const stopped = (m) => relayWait && m.event === 'modelStopped';
      const why = (m) => new Error('no ' + kind + ' event: the event model stopped (' + m.where + ': ' + m.error + ')');
      const gone = history.find(stopped);
      if (gone) return Promise.reject(why(gone));
      return new Promise((ok, fail) => {
        let done = false;
        let wake = null;
        const end = (f, v) => {
          done = true;
          off();
          if (wake) wake();
          f(v);
        };
        const off = tb.on((m) => {
          if (done) return;
          if (test(m)) end(ok, m);
          else if (stopped(m)) end(fail, why(m));
        });
        // a host sleep, woken (answered at once) when the wait ends first; no timeout, or Infinity, waits for ever
        if (Number.isFinite(o.timeout) && o.timeout > 0) {
          const id = nextId++;
          new Promise((slept) => {
            pending.set(id, { ok: slept, fail: slept });
            post({ id, op: 'sleep', ms: Math.round(o.timeout) });
          }).then(() => {
            if (!done) end(fail, new Error('no ' + kind + ' event in ' + o.timeout + ' ms'));
          });
          wake = () => post({ op: 'wake', sleep: id });
        }
      });
    },
    async poll(check, options) {
      const o = options || {};
      const timeout = o.timeout === undefined ? 10000 : o.timeout;
      const interval = o.interval === undefined ? 200 : o.interval;
      const t0 = Date.now();
      for (;;) {
        const v = await check();
        if (v) return v;
        if (Date.now() - t0 >= timeout) return null;
        await tb.sleep(interval);
      }
    },
  };
  // @TB-STD@
  const run = async (s) => {
    tb.script = s.file;
    tb.out = s.out;
    tb.readDirs = s.read;
    // A script element, so that a syntax error reaches the error event with its line: the wrapper is on the script's
    // first line, so the lines are the file's.
    const el = document.createElement('script');
    el.textContent = 'window.tbMain = async function (tb) {' + s.text + '\n};\n//# sourceURL=' + s.url;
    loading = s.url;
    document.head.appendChild(el);
    loading = null;
    if (typeof window.tbMain !== 'function') return;
    try {
      await window.tbMain(tb);
      await tb.exit(0);
    } catch (e) {
      failed(e);
    }
  };
  chrome.webview.addEventListener('message', (e) => {
    const m = e.data;
    if (m.id !== undefined) {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.error !== undefined) p.fail(new Error(m.error));
      else p.ok(m.result);
    } else if (m.start) {
      run(m.start);
    } else if (m.event) {
      history.push(m);
      for (const f of [...listeners]) f(m);
    }
  });
  addEventListener('error', (e) => {
    // a syntax error in the script: its position, in the script's file (a sourceURL is not applied when parsing fails)
    if (loading) return failed(e.message + ' (' + loading + ':' + e.lineno + ':' + e.colno + ')');
    // a syntax error in a library: tb.require throws it, with its position
    if (loadingLib) {
      libError = e.message + ' (' + loadingLib + ':' + e.lineno + ':' + e.colno + ')';
      e.preventDefault();
      return;
    }
    const where = e.filename ? ' (' + e.filename + ':' + e.lineno + ':' + e.colno + ')' : '';
    failed(((e.error && e.error.stack) || e.message) + where);
  });
  addEventListener('unhandledrejection', (e) => failed(e.reason));
  post({ op: 'hello' });
})();
