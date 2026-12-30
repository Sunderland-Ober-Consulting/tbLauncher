// Application-layer decoder for the twinBASIC IDE <-> compiler WebSocket traffic, as a
// library: the spec tables, the byte reader, the formatting helpers and AppDecoder,
// which decodes one reassembled WebSocket message at a time and keeps the
// per-connection state (pending requests, opcode and push sequences, ports ...).
//
// decode-app.mjs is the command-line report over a finished capture; a live consumer
// feeds AppDecoder the messages census.mjs's Capture.feedLine returns:
//
//   const dec = new AppDecoder(conn);            // once conn.upgradePath is known
//   for (const m of messages) { const r = dec.decode(m); ... r.items ... }
//   const end = dec.finish();                    // at close
//
// The format is documented in ../PROTOCOL-client.md.

export const CHANNELS = ["root", "fs", "language", "debugger"];

// Whether cap() shortens long text. AppDecoder.decode sets it for the duration of one
// message from its `full` option; the formatting helpers below read it.
let FULL = false;

// --- small helpers -----------------------------------------------------------
export const cap = (s, n = 160) => (FULL || s.length <= n ? s : `${s.slice(0, n)}...(+${s.length - n})`);
export const qs = (s, n = 160) => JSON.stringify(cap(s, n));
export const hexHead = (b, n = 24) => b.subarray(0, n).toString("hex").replace(/(..)/g, "$1 ").trim() + (b.length > n ? " ..." : "");
export function utf8(b) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return null;
  }
}
const printable = (s) => !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s) && !s.includes("�");
const redact = (s) => (s.length > 6 ? `${s.slice(0, 4)}...(${s.length} chars, redacted)` : s);

export class Short extends Error {}
export class Reader {
  constructor(b, o = 0) {
    this.b = b;
    this.o = o;
  }
  get left() {
    return this.b.length - this.o;
  }
  need(n) {
    if (n < 0 || this.left < n) throw new Short(`need ${n} bytes at offset ${this.o}, have ${this.left}`);
  }
  u8() {
    this.need(1);
    return this.b[this.o++];
  }
  i32() {
    this.need(4);
    const v = this.b.readInt32LE(this.o);
    this.o += 4;
    return v;
  }
  i64() {
    this.need(8);
    const v = this.b.readBigInt64LE(this.o);
    this.o += 8;
    return v;
  }
  take(n) {
    this.need(n);
    const s = this.b.subarray(this.o, this.o + n);
    this.o += n;
    return s;
  }
  rest() {
    const s = this.b.subarray(this.o);
    this.o = this.b.length;
    return s;
  }
}

export function brief(v, d = 0) {
  if (v === null) return "null";
  if (typeof v === "string") return qs(v, 48);
  if (typeof v !== "object") return String(v);
  if (Array.isArray(v)) {
    if (!v.length) return "[]";
    if (d >= 3) return `[${v.length}]`;
    if (v.length <= 3) return `[${v.map((x) => brief(x, d + 1)).join(", ")}]`;
    return `[${v.length}: ${v.slice(0, 3).map((x) => brief(x, d + 1)).join(", ")}, ...]`;
  }
  const k = Object.keys(v);
  if (!k.length) return "{}";
  if (d >= 3) return `{${k.slice(0, 8).join(",")}${k.length > 8 ? ",..." : ""}}`;
  const shown = k.slice(0, 8).map((x) => `${x}:${brief(v[x], d + 1)}`);
  return `{${shown.join(", ")}${k.length > 8 ? `, ...+${k.length - 8}` : ""}}`;
}

// Size + first characters; base64 and JSON recognised.
export function fmtBlob(b) {
  if (!b.length) return "empty";
  const s = utf8(b);
  if (s !== null) {
    const t = s.trim();
    if (/^[[{]/.test(t)) {
      try {
        return `json ${b.length}B ${cap(brief(JSON.parse(t)), 200)}`;
      } catch {}
    }
    if (b.length >= 24 && /^[A-Za-z0-9+/\r\n]+={0,2}$/.test(s)) {
      const raw = Buffer.from(s, "base64");
      return `base64 ${b.length}ch (${raw.length}B) ${qs(s.slice(0, 16))} decoded-head ${hexHead(raw, 8)}`;
    }
    if (printable(s)) return `text ${b.length}B ${qs(s, 140)}`;
  }
  return `binary ${b.length}B [${hexHead(b, 16)}]`;
}
export function fmtText(b, n = 160) {
  const s = utf8(b);
  return s !== null && printable(s) ? qs(s, n) : `${b.length}B [${hexHead(b, 16)}]`;
}
function fsTreeSummary(j) {
  let files = 0;
  let folders = 0;
  const walk = (e) => {
    if (e.entries) {
      folders++;
      for (const x of e.entries) walk(x);
    } else files++;
  };
  for (const x of j.entries ?? []) walk(x);
  const top = (j.entries ?? []).map((e) => e.name + (e.entries ? "/" : "")).slice(0, 8);
  return `tree name=${qs(String(j.name))} top=[${top.join(", ")}] ${folders} folders ${files} files (excluding root)`;
}

// --- spec tables ---------------------------------------------------------------
// shape: none | raw | i32raw | a_b | ij_a_b  (see PROTOCOL-client.md 2.1)
export const ROOT_OPS = {
  0: ["Initialize", "ij_a_b"], 1: ["LoadProject", "raw"], 2: ["LoadProjectFromMemory", "a_b"], 3: ["AllProjectsLoaded", "none"],
  4: ["ProvidePackageFileData", "a_b"], 5: ["SaveProjectAs", "raw"], 6: ["MultiUpdateStart", "none"], 7: ["MultiUpdateEnd", "none"],
  8: ["ImportProjectVBP", "raw"], 9: ["Shutdown", "none"], 10: ["WaitForSaveProjectCompletion", "none"], 11: ["BringProcessToFront", "raw"],
  12: ["TerminateProcess", "raw"], 13: ["ImportFile", "a_b"], 14: ["ExportProject", "i32raw"], 15: ["ImportProjectFolder", "raw"],
  16: ["Terminate", "none"], 17: ["Shell", "raw"], 18: ["ShellMuted", "raw"], 19: ["SaveFailedResponse", "i32raw"],
  20: ["ProgressLogSynchronousResponse", "none"], 22: ["PreInitialize", "i32raw"], 23: ["ExportFile", "ij_a_b"],
  24: ["ProvideMassagedSettingsResult", "i32raw"], 25: ["SetDebugMode", "i32raw"], 26: ["NotifyModalResult", "i32raw"],
  27: ["NotifyModalResultString", "a_b"], 28: ["NotifyModalResultVariant", "a_b"], 29: ["NotifyModalFailed", "i32raw"],
  30: ["QueueJob", "ij_a_b"], 31: ["LoadAddins", "raw"], 32: ["AddinsStateList", "none"], 33: ["NotifyChangedActiveEditor", "ij_a_b"],
  34: ["NotifyChangedTheme", "raw"], 35: ["InitializeTBA", "raw"], 36: ["AllowFocusOnIDE", "none"], 37: ["LiveUpdateLanguage", "raw"],
  38: ["LoadProjectForImport", "raw"], 39: ["ReadFileDirect", "raw"], 40: ["StartCompiler", "raw"], 41: ["InMemoryFileSystemBase64", "none"],
  42: ["CreateProcessAndWait", "raw"], 43: ["CreateFusionExe", "none"], 44: ["TerminateLlvmCacheServer", "none"],
  45: ["QueueJob2", "job2"], 46: ["QueueJob3", "job3"],
  48: ["GetIDEHandle", "none"],
};
// From BETA 1045 request 30 keeps its opcode in another layout (PROTOCOL-client.md 2.1): AppDecoder's `beta`.
export const ROOT_OPS_1045 = { ...ROOT_OPS, 30: ["QueueJob", "job1"] };
export const ROOT_PUSH = {
  255: "GetPackageFileData", 254: "SaveInMemoryProject", 253: "ProjectIsDirtyState", 252: "SettingsFileChanged", 251: "IPC",
  250: "KeyValidationResult", 249: "ProcessStarted", 248: "ProcessEnded", 247: "MsgBox", 246: "SaveFailed", 245: "ProgressLogSynchronous",
  244: "ReferenceProblem", 243: "MassageSettings", 242: "AddInRequest", 241: "TBAProjectLoaded", 240: "TBAShowIDE", 239: "TBAShowDocument",
  238: "ObjectDesignerLiveUpdate", 237: "SaveProjectCompleted", 236: "BuildCompleted", 235: "SettingsFileChangedHot",
};
export const FS_OPS = {
  0: ["DownloadFolderStructure", "none"], 1: ["ReadFileContent", "raw"], 2: ["WriteFileContent", "ij_a_b"], 3: ["CreateFileWithContent", "ij_a_b"],
  4: ["CreateFolder", "raw"], 5: ["Delete", "raw"], 6: ["MoveItem", "a_b"], 7: ["VerifyFileContent", "ij_a_b"], 8: ["SaveProject", "none"],
};
export const FS_PUSH = { 255: "FileCreated", 254: "FolderCreated", 253: "ItemDeleted" };
export const ERR = { [-1]: "generic", [-2]: "file not found", [-3]: "bad file format", [-4]: "wrong DEP awareness", [-5]: "wrong LAA awareness", [-6]: "wrong DEP and LAA awareness" };
export const INIT_FLAGS = ["showAdvancedHoverInfo", "showHiddenMembers", "useHandlesImplementsSyntax", "showDebuggerMemUsage", "refreshExplorerIconCache"];

// --- binary channel: client -> server ------------------------------------------
export function readShape(r, shape) {
  const f = {};
  if (shape === "i32raw") {
    f.i = r.i32();
    f.b = r.rest();
  } else if (shape === "raw") {
    f.b = r.rest();
  } else if (shape === "a_b") {
    f.a = r.take(r.i32());
    f.b = r.rest();
  } else if (shape === "ij_a_b") {
    f.i = r.i32();
    f.j = r.i32();
    f.a = r.take(r.i32());
    f.b = r.rest();
  } else if (shape === "job1") {
    // request2aX: seq, i, j, k, len(a), a (the add-in's jobs), b (the job) to the end
    f.seq = r.i32();
    f.i = r.i32();
    f.j = r.i32();
    f.k = r.i32();
    f.a = r.take(r.i32());
    f.b = r.rest();
  } else if (shape === "job2") {
    // request2bX: seq, i, k, len(s), len(a), s, a, b to the end
    f.seq = r.i32();
    f.i = r.i32();
    f.k = r.i32();
    const ls = r.i32();
    const la = r.i32();
    f.s = r.take(ls);
    f.a = r.take(la);
    f.b = r.rest();
  } else if (shape === "job3") {
    // request2cX: seq, i, j, k, len(a), len(b), a, b, c to the end
    f.seq = r.i32();
    f.i = r.i32();
    f.j = r.i32();
    f.k = r.i32();
    const la = r.i32();
    const lb = r.i32();
    f.a = r.take(la);
    f.b = r.take(lb);
    f.c = r.rest();
  }
  return f;
}
export function renderBody(chan, op, f) {
  const t = (b) => fmtText(b);
  if (chan === "root") {
    switch (op) {
      case 22: {
        const s = utf8(f.b) ?? "";
        const p = s.split(",");
        if (p.length >= 5) return `dpi*96=${f.i} (dpi ${f.i / 96}) trace=${p[0]} llvmThreads=${p[1]} slowMs=${p[2]} keepCache=${p[3]} licenceKey=${redact(p.slice(4).join(","))}`;
        return `dpi*96=${f.i} settings=${qs(s)}  (not the 5-field comma form)`;
      }
      case 0: {
        const bits = INIT_FLAGS.filter((_, k) => f.i & (1 << k));
        const extra = f.i & ~((1 << INIT_FLAGS.length) - 1);
        const pk = (utf8(f.a) ?? "").split("?").filter(Boolean);
        const pre = {};
        for (const p of pk) pre[p[0]] = (pre[p[0]] || 0) + 1;
        const names = pk.map((p) => (p[0] === "!" ? `!${cap(p.slice(1), 28)}` : p.replace(/^\.?\{[0-9A-F-]+\}_?/i, "")));
        return `flags=0x${f.i.toString(16)} [${bits.join(",")}${extra ? ` +unnamed 0x${extra.toString(16)}` : ""}] j=${f.j} packages(${pk.length}) prefixes=${JSON.stringify(pre)} names=[${names.join(" ")}] language ${fmtBlob(f.b)}`;
      }
      case 4:
        return `package=${t(f.a)} data=${fmtBlob(f.b)}`;
      case 24:
        return `flags=${f.i} settings=${f.b.length ? fmtBlob(f.b) : "empty"}`;
      default:
    }
    if (f.seq !== undefined) {
      const head = `seq=${f.seq} jobs=${t(f.a)} job=${t(f.b)} i=${f.i}`;
      if (f.s !== undefined) return `${head} k=${f.k} s=${t(f.s)}`;
      if (f.c !== undefined) return `${head} j=${f.j} k=${f.k} c=${f.c.length ? t(f.c) : "empty"}`;
      return `${head} j=${f.j} k=${f.k}`;
    }
  }
  if (chan === "fs" && (op === 2 || op === 3 || op === 7)) return `i=${f.i} j=${f.j} path=${t(f.a)} content=${fmtBlob(f.b)}`;
  const parts = [];
  if (f.i !== undefined) parts.push(`i=${f.i}`);
  if (f.j !== undefined) parts.push(`j=${f.j}`);
  if (f.a) parts.push(`a=${t(f.a)}`);
  if (f.b) parts.push(f.b.length ? (f.a ? `b=${fmtBlob(f.b)}` : t(f.b)) : "");
  return parts.filter(Boolean).join(" ") || "(no body)";
}

// --- binary channel: replies and pushes ----------------------------------------
export function renderReply(chan, op, code, pl, ctx) {
  const r = new Reader(pl);
  let s;
  let trailing = 0;
  if (chan === "root") {
    switch (op) {
      case 22:
        s = code === 0 ? `compilerPid=${r.i32()}` : "";
        if (code === 0) ctx.compilerPid = Number(s.split("=")[1]);
        break;
      case 0: {
        if (code !== 0) break;
        const ports = [r.i32(), r.i32(), r.i32(), r.i32(), r.i32()];
        const sid = utf8(r.take(r.left)) ?? "";
        ctx.ports = ports;
        ctx.serverID = sid;
        s = `ports fs=${ports[0]} debugger=${ports[1]} lsp=${ports[2]} formImage=${ports[3]} liveBackup=${ports[4]} serverID=${sid}${/^\{[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}\}$/.test(sid) ? "" : "  (NOT a 38-char GUID)"}`;
        break;
      }
      case 1:
      case 8:
      case 15:
      case 38: {
        const txt = utf8(pl) ?? "";
        const p = txt.split("|||");
        s = code === 0 ? `projectInfo(${p.length} fields) ${p.map((x) => qs(x, 40)).join(" | ")}` : "";
        r.rest();
        break;
      }
      case 3:
        s = `projectBuildPath=${fmtText(pl)}`;
        r.rest();
        break;
      case 41:
        s = `base64 project ${fmtBlob(pl)}`;
        r.rest();
        break;
      case 12:
        s = `result=${r.i32()}`;
        break;
      default:
    }
  } else if (chan === "fs") {
    switch (op) {
      case 0: {
        if (code !== 0) break;
        const v = r.i64();
        const body = r.rest();
        let j;
        try {
          j = fsTreeSummary(JSON.parse(utf8(body)));
        } catch {
          j = `body ${fmtBlob(body)}`;
        }
        s = `fsVersion=${v} ${j}`;
        break;
      }
      case 1:
        s = `file ${fmtBlob(pl)}`;
        r.rest();
        break;
      case 3:
      case 4:
      case 5:
      case 6:
        if (code === 0) s = `fsVersion=${r.i64()} rest=${r.left ? fmtBlob(r.rest()) : "empty"}`;
        break;
      case 7:
        s = code === 1 ? "identical" : "MISMATCH/other";
        break;
      case 8:
        s = code === 1 ? "saved" : "not saved";
        break;
      default:
    }
  }
  if (s === undefined) {
    s = pl.length ? `payload ${fmtBlob(pl)}` : "empty";
    r.rest();
  }
  trailing = r.left;
  if (code < 0 && !s) s = pl.length ? `payload ${fmtBlob(pl)}` : "empty";
  return { s, trailing: trailing ? pl.subarray(pl.length - trailing) : null };
}
export function renderPush(chan, code, pl) {
  const r = new Reader(pl);
  let s;
  if (chan === "fs") {
    const v = r.i64();
    if (code === 255 || code === 254) {
      const fl = r.i32();
      s = `fsVersion=${v} flags=${fl}${fl & 1 ? "(readOnly)" : ""} path=${fmtText(r.rest())}`;
    } else if (code === 253) s = `fsVersion=${v} path=${fmtText(r.rest())}`;
    else s = `fsVersion=${v} body=${fmtBlob(r.rest())}`;
    return { s, trailing: null };
  }
  switch (code) {
    case 255:
    case 251:
    case 247:
    case 245:
    case 235:
      s = fmtText(r.rest());
      break;
    case 254:
      s = `i32=${r.i32()}`;
      break;
    case 250: {
      const res = r.i32();
      s = `result=${res} (${{ 4: "pro", 2: "ultimate", 1: "personal", [-1]: "expired/revoked" }[res] ?? "community"}) licenceKey=${redact(utf8(r.rest()) ?? "")}`;
      break;
    }
    case 249: {
      const pid = r.i32();
      const has = r.i32();
      s = `pid=${pid} hasName=${has}${has ? ` name=${fmtText(r.rest())}` : ""}`;
      break;
    }
    case 248:
      s = `pid=${r.i32()}`;
      break;
    case 246: {
      const ec = r.i32();
      const n = r.i32();
      s = `errorCode=${ec} detail=${fmtText(r.take(n))}`;
      break;
    }
    case 243: {
      const fl = r.i32();
      s = `flags=${fl} settings ${fmtBlob(r.rest())}`;
      break;
    }
    case 242:
    case 239:
    case 238:
      s = fmtBlob(r.rest());
      break;
    case 244:
      s = fmtText(r.rest());
      break;
    default:
      s = pl.length ? `payload ${fmtBlob(r.rest())}` : "(no payload)";
  }
  return { s, trailing: r.left ? pl.subarray(pl.length - r.left) : null };
}

// --- JSON channels -------------------------------------------------------------
function diagLines(p) {
  const L = [];
  L.push(`uri=${p.uri} docVersion=${p.docVersion} errorCount=${p.errorCount} warningCount=${p.warningCount} hintCount=${p.hintCount} infoCount=${p.infoCount}  (${(p.diagnostics ?? []).length} diagnostics)`);
  const sev = { 1: "Error", 2: "Warning", 3: "Info", 4: "Hint" };
  for (const d of p.diagnostics ?? []) {
    const st = d.range?.start ?? {};
    const en = d.range?.end ?? {};
    L.push(`    ${sev[d.severity] ?? `sev${d.severity}`} ${st.line}:${st.character}-${en.line}:${en.character} ${d.code ?? "(no code)"} ${qs(d.message ?? "", 200)}`);
  }
  const keys = Object.keys(p).filter((k) => !["uri", "docVersion", "errorCount", "warningCount", "hintCount", "infoCount", "diagnostics"].includes(k));
  if (keys.length) L.push(`    extra params: ${keys.join(",")}`);
  return L;
}
// Returns the output lines; mutates ctx pending maps.
export function describeJson(chan, o, dir, t, ctx) {
  const extra = [];
  if (chan === "language") {
    if (o.jsonrpc !== undefined) extra.push(`jsonrpc=${JSON.stringify(o.jsonrpc)}`);
    if (typeof o.method === "string") {
      const hasId = o.id !== undefined;
      const kind = dir === "S" ? (hasId ? "SERVER-REQUEST" : "NOTIFY") : hasId ? "REQUEST" : "NOTIFY";
      if (hasId) (dir === "R" ? ctx.pendingC : ctx.pendingS).set(o.id, { t, name: o.method });
      let first = `${kind} ${o.method}${hasId ? ` id=${o.id}` : ""}${extra.length ? ` ${extra.join(" ")}` : ""}`;
      const ts = o.transferSize !== undefined ? ` transferSize=${o.transferSize}` : "";
      if (o.method === "textDocument/publishDiagnostics" && o.params) {
        const L = diagLines(o.params);
        return [`${first}${ts} ${L[0]}`, ...L.slice(1)];
      }
      if (o.method === "custom/provideCustomControls" && o.params) {
        const cc = o.params.customControls ?? [];
        const cf = o.params.customForms ?? [];
        const nm = (a) => a.slice(0, 12).map((x) => `${x.package ?? "?"}.${x.name}`).join(", ");
        return [`${first}${ts} customControls[${cc.length}]: ${nm(cc)}${cc.length > 12 ? ", ..." : ""} (iconData base64 ${cc[0]?.iconData?.length ?? 0}ch each, first) customForms[${cf.length}]: ${nm(cf)} otherParams=${Object.keys(o.params).filter((k) => k !== "customControls" && k !== "customForms").join(",") || "-"}`];
      }
      return [`${first}${ts} params=${cap(brief(o.params ?? null), 240)}`];
    }
    // response
    const p = ctx.pendingC.get(o.id);
    const lat = p ? ` (to ${p.name}, +${((t - p.t) / 1000).toFixed(3)}ms)` : "  (no matching client request)";
    return [`RESPONSE id=${o.id}${lat}${extra.length ? ` ${extra.join(" ")}` : ""} ${cap(brief(o.result ?? o.error ?? o), 240)}`];
  }
  // debugger
  const ty = o.type;
  if (ty === "event") return [`EVENT ${o.event} body=${cap(brief(o.body ?? null), 240)}${o.seq !== undefined ? ` seq=${o.seq}` : ""}${o.jsonrpc !== undefined ? " (jsonrpc field!)" : ""}`];
  if (ty === "request") {
    ctx.pendingC.set(o.seq, { t, name: o.command });
    return [`REQUEST seq=${o.seq} ${o.command} arguments=${cap(brief(o.arguments ?? null), 240)}`];
  }
  if (ty === "response") {
    const p = ctx.pendingC.get(o.request_seq);
    const lat = p ? `to ${p.name}, +${((t - p.t) / 1000).toFixed(3)}ms` : "no matching client request";
    if (p) p.replied = true;
    return [`RESPONSE seq=${o.seq} request_seq=${o.request_seq} (${lat}) ${o.command} success=${o.success}${o.message ? ` message=${qs(o.message)}` : ""}${o.body !== undefined ? ` body=${cap(brief(o.body), 280)}` : ""}`];
  }
  return [`OBJECT (type=${JSON.stringify(ty)}) ${cap(brief(o), 240)}`];
}
// --- the designer (formImage) channel: PROTOCOL-client.md 2.5 ----------------
// Client -> server: a text frame "<designerId>/<requestId>/<p3>/<p4>/<p5>/<json>". A request of the designer's own
// (requestId -1) is named by p3; a picture request has requestId >= 0, p3 = devicePixelRatio * 1e6, p4 the form's
// FormDesignerId and p5 1 for the form itself; a cancellation has p4 "CANCELLATION".
const DESIGNER_OPS = { "-2": "SetDesignerInstance", "-3": "ChangeProperties", "-4": "AddControl", "-5": "FormSnapshot", "-6": "PropertyDropdown", "-7": "CloseDesigner" };
// Server -> client: binary, led by an i32: -3 a drop-down's answer, -2 the snapshot after a change, -1 a full-form
// snapshot (each `[i32][UTF-8 JSON]`), else a control id and a picture.
const DESIGNER_REPLIES = { "-3": "PropertyDropdownResult", "-2": "ChangeSnapshot", "-1": "FormSnapshot" };
const isPng64 = (s) => typeof s === "string" && s.startsWith("iVBORw0KGgo");
// A JSON value with every base64 PNG string replaced by its length, for the transcript.
function shrinkPng(v) {
  if (isPng64(v)) return `<png base64 ${v.length}ch>`;
  if (Array.isArray(v)) return v.map(shrinkPng);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shrinkPng(x)]));
  return v;
}
export function decodeDesignerRequest(s) {
  const parts = [];
  let o = 0;
  for (let k = 0; k < 5; k++) {
    const n = s.indexOf("/", o);
    if (n < 0) throw new Short(`designer request with ${k} of its 5 '/' fields`);
    parts.push(s.slice(o, n));
    o = n + 1;
  }
  const [designer, reqId, p3, p4, p5] = parts;
  const body = s.slice(o);
  let json = null;
  try {
    json = body === "" ? null : JSON.parse(body);
  } catch {}
  let name;
  if (p4 === "CANCELLATION") name = "Cancel";
  else if (reqId === "-1") name = DESIGNER_OPS[p3] ?? `op${p3}`;
  else name = "RenderControl";
  return { designer, reqId: Number(reqId), p3, p4, p5, body, json, name, known: name !== `op${p3}` };
}
export function decodeDesignerReply(buf) {
  const r = new Reader(buf);
  const lead = r.i32();
  if (lead < 0) {
    const s = r.rest().toString("utf8");
    return { kind: DESIGNER_REPLIES[lead] ?? `reply${lead}`, lead, json: JSON.parse(s), bytes: s.length, known: lead in DESIGNER_REPLIES };
  }
  const blockLen = r.i32();
  const jsonLen = r.i32();
  const sections = r.i32();
  const images = [];
  if (blockLen >= 0) {
    const block = new Reader(r.take(blockLen));
    for (let k = 0; k < sections; k++) images.push(block.take(block.i32()).length);
    if (block.left) throw new Short(`picture block has ${block.left} bytes after its ${sections} images`);
  }
  const json = jsonLen > 0 ? JSON.parse(r.take(jsonLen).toString("utf8")) : null;
  return { kind: "ControlPicture", controlId: lead, blockLen, sections, images, json, trailing: r.left, known: true };
}
function describeDesigner(dir, buf, isText) {
  if (dir === "R") {
    if (!isText) throw new Short("binary frame from the page on the designer channel");
    const q = decodeDesignerRequest(buf.toString("utf8"));
    const head = q.name === "RenderControl" ? `id=${q.reqId} dpr=${Number(q.p3) / 1e6} formDesignerId=${q.p4} isForm=${q.p5}` : `reqId=${q.reqId} p3=${q.p3} p4=${q.p4} p5=${q.p5}`;
    return { text: `${q.name} designer=${q.designer} ${head} body=${q.json !== null ? cap(brief(shrinkPng(q.json)), 400) : qs(q.body)}`, item: { type: "designerRequest", ...q }, unspec: !q.known };
  }
  if (isText) throw new Short("text frame from the compiler on the designer channel");
  const a = decodeDesignerReply(buf);
  const text =
    a.kind === "ControlPicture"
      ? `ControlPicture controlId=${a.controlId} ${a.blockLen < 0 ? "ERROR (block -1)" : `images=[${a.images.join(",")}]ch`} json=${cap(brief(shrinkPng(a.json)), 400)}${a.trailing ? ` TRAILING ${a.trailing}B` : ""}`
      : `${a.kind}(${a.lead}) ${a.bytes}B json=${cap(brief(shrinkPng(a.json)), 400)}`;
  return { text, item: { type: "designerReply", ...a }, unspec: !a.known };
}

// Keys an object on these channels can start with (used to repair a clobbered first key).
const FIRST_KEYS = ["jsonrpc", "id", "method", "params", "result", "error", "type", "seq", "request_seq", "event", "success", "command", "body", "message"];

// Parse a server->client JSON-channel payload into objects, or throw Short/SyntaxError.
// Returns { objs: [{o, bytes}], batch }
export function parseServerJson(buf) {
  if (buf.length > 4 && buf.readUInt32LE(0) === 0xffeaeaea) {
    const r = new Reader(buf, 4);
    const objs = [];
    while (r.left > 0) {
      const n = r.i32();
      const bytes = r.take(n);
      objs.push({ o: JSON.parse(bytes.toString("utf8")), bytes: n });
    }
    return { objs, batch: true };
  }
  return { objs: [{ o: JSON.parse(buf.toString("utf8")), bytes: buf.length }], batch: false };
}

// The channel, URL path and passkey of a connection, from its upgrade request line.
export function chanOf(c) {
  const path = (c.upgradePath.split(" ")[1] || "").replace(/%7B/gi, "{").replace(/%7D/gi, "}");
  const seg = path.split("/").filter(Boolean);
  const last = seg.pop();
  return { path, chan: CHANNELS.includes(last) || last === "liveBackup" ? last : "formImage", passkey: seg[0] ?? last };
}

// --- clobbered server frames -----------------------------------------------------
// First pass over a binary channel's messages (in time order): which requests got a
// (non-clobbered) reply? When exactly as many requests are unreplied as server frames
// are clobbered, the clobbered frames are those replies, in request order. Returns
// { queue, unreplied, clobbered, requestIds, repliedIds }; queue is null when the
// counts differ. AppDecoder takes this as its `inferredQueue` option.
export function inferClobberQueue(messages) {
  const repliedIds = new Set();
  const requestIds = [];
  for (const m of messages) {
    if (m.opcode !== 2 || m.clobbered || m.payload.length < 5) continue;
    if (m.dir === "R") requestIds.push(m.payload.readInt32LE(1));
    else if (m.payload.length >= 8) {
      const id = m.payload.readInt32LE(0);
      if (id !== -1) repliedIds.add(id);
    }
  }
  const unreplied = requestIds.filter((id) => !repliedIds.has(id));
  const clobberedS = messages.filter((m) => m.clobbered && m.dir === "S");
  return { queue: unreplied.length === clobberedS.length ? [...unreplied] : null, unreplied, clobbered: clobberedS.length, requestIds, repliedIds };
}

// --- per-connection decoding ---------------------------------------------------
// Decodes the messages of one connection, one at a time. `conn` is a census.mjs Conn
// whose upgradePath is set (the channel comes from it). `inferredQueue` is
// inferClobberQueue's result, a bare array of request ids, or null: a live caller has
// no later messages to look at, so a clobbered server frame is repaired only when it
// is a push (request id -1) and is otherwise reported UNPARSED. `full` disables the
// shortening of long text.
export class AppDecoder {
  constructor(conn, { full = false, inferredQueue = null, beta = 0 } = {}) {
    this.conn = conn;
    this.full = full;
    const { path, chan, passkey } = chanOf(conn);
    this.path = path;
    this.chan = chan;
    this.passkey = passkey;
    this.st = { conn: conn.id, chan, pid: conn.pid, lport: conn.lport, passkey, ok: 0, repaired: 0, unparsed: 0, unspec: 0, trailing: 0, ctl: 0, msgs: conn.messages.length, jsonObjs: 0 };
    this.ctx = { pending: new Map(), pendingC: new Map(), pendingS: new Map(), opSeq: [], pushSeq: [], reqIds: [], compilerPid: null, ports: null, serverID: null };
    this.binary = chan === "root" || chan === "fs";
    this.ops = chan === "root" ? (beta >= 1045 ? ROOT_OPS_1045 : ROOT_OPS) : FS_OPS;
    this.pushNames = chan === "root" ? ROOT_PUSH : FS_PUSH;
    const inf = Array.isArray(inferredQueue) ? { queue: inferredQueue } : inferredQueue;
    this.inferred = inf?.queue ? [...inf.queue] : null;
    this.inferInfo = inf ?? null;
  }

  // Decodes one reassembled message { t, dir, opcode, payload, frags, ctl, orphan,
  // clobbered }. Returns { t, dir, text, items }: text is the transcript text (lines
  // joined by "\n", the tags appended), items the structured form --
  //   root / fs   { type: "request", op, name, id }
  //               { type: "reply", op, name, id, code, latencyUs, payload }
  //               { type: "push", code, name, payload }
  //   language / debugger   { type: "json", obj [, text] } per JSON object
  //   any         { type: "control", opcode } | { type: "unparsed", error }
  decode(m) {
    const prev = FULL;
    FULL = this.full;
    try {
      return this.#decode(m);
    } finally {
      FULL = prev;
    }
  }

  #decode(m) {
    const { st, ctx, chan, binary, ops, pushNames } = this;
    const { t, dir, payload } = m;
    const tag = [];
    const items = [];
    let text;
    try {
      if (m.ctl) {
        st.ctl++;
        st.ok++;
        text = `control frame ${{ 8: "close", 9: "ping", 10: "pong" }[m.opcode]} ${hexHead(payload, 16)}`;
        items.push({ type: "control", opcode: m.opcode });
        return { t, dir, text, items };
      }
      if (m.orphan) throw new Short("continuation frame with no open fragmented message");
      let buf = payload;
      let repaired = null;
      if (m.clobbered) {
        // The probe overwrote the first 8 bytes of the buffer: the frame header (2/4/10 bytes) and
        // the first (8 - header) payload bytes. Recover the header size from the payload length.
        const L0 = payload.length;
        const cand = [[2, L0 + 6 < 126], [4, L0 + 4 >= 126 && L0 + 4 < 65536], [10, L0 - 2 >= 65536]].filter((x) => x[1]).map((x) => x[0]);
        if (dir === "R" || cand.length !== 1) throw new Short(`clobbered header, cannot size it (candidates ${cand})`);
        const hdr = cand[0];
        const lost = 8 - hdr;
        repaired = { hdr, lost, frameLen: L0 + lost };
        if (binary) {
          if (lost !== 4) throw new Short(`clobbered ${lost} payload bytes, cannot infer`);
          const peekCode = payload.readInt32LE(0);
          let id;
          if (peekCode >= 235 && peekCode <= 255 && !this.inferred?.length) id = -1;
          else if (this.inferred?.length) id = this.inferred.shift();
          else throw new Short(`clobbered requestId ambiguous (unreplied ${this.inferInfo?.unreplied ?? "unknown"}, clobbered ${this.inferInfo?.clobbered ?? "unknown"})`);
          const idb = Buffer.alloc(4);
          idb.writeInt32LE(id);
          buf = Buffer.concat([idb, payload]);
          repaired.inferredId = id;
          repaired.how = `unique unreplied request among ids ${JSON.stringify(this.inferInfo?.requestIds)}; replied ${JSON.stringify([...(this.inferInfo?.repliedIds ?? [])])}`;
        } else {
          // The lost bytes are the start of the object: '{"' plus the head of its first key.
          // Accept a key of the known set whose remainder is what the payload starts with.
          if (lost < 2) throw new Short("clobbered JSON, nothing lost");
          const cands = FIRST_KEYS.filter((k) => payload.toString("utf8", 0, k.length - (lost - 2) + 1) === `${k.slice(lost - 2)}"`);
          if (cands.length !== 1) throw new Short(`clobbered JSON prefix ${cands.length ? "ambiguous" : "not recoverable"} (${cands})`);
          const prefix = `{"${cands[0].slice(0, lost - 2)}`;
          buf = Buffer.concat([Buffer.from(prefix), payload]);
          JSON.parse(buf.toString("utf8"));
          repaired.prefix = prefix;
        }
        tag.push(`REPAIRED(frameHdr=${repaired.hdr}B, lost payload=${lost}B${repaired.inferredId !== undefined ? `, requestId inferred=${repaired.inferredId}` : `, prefix inferred=${JSON.stringify(repaired.prefix)}`})`);
      }
      const isText = m.opcode === 1;

      if (chan === "liveBackup") {
        // The root channel's frames (PROTOCOL-verified 13): u8 op, i32 id from the client; i32 id, i32 code, payload back.
        // Op 0 answers the in-memory project, whose name is shown (the header of PROTOCOL-verified 2). The page never connects.
        let s = `${isText ? "text" : "binary"} ${buf.length}B`;
        if (isText) s += ` ${qs(buf.toString("utf8"))}`;
        else {
          if (dir === "S" && buf.length >= 8) s += ` id=${buf.readInt32LE(0)} code=${buf.readInt32LE(4)}`;
          else if (dir !== "S" && buf.length >= 5) s += ` op=${buf[0]} id=${buf.readInt32LE(1)}`;
          const at = buf.indexOf(Buffer.from([0x1c, 0xa5, 0x0b, 0xea]));
          if (at >= 0 && buf.length >= at + 10) {
            const n = buf.readInt32LE(at + 6);
            s += ` blob@${at} ver=${buf.readUInt16LE(at + 4)} name=${qs(buf.toString("utf8", at + 10, at + 10 + Math.min(n, 200)))} (${buf.length - at}B from the magic)`;
          } else s += ` head=[${hexHead(buf, 24)}]`;
        }
        text = s;
        items.push({ type: "liveBackup", bytes: buf.length, text: isText });
      } else if (chan === "formImage") {
        const d = describeDesigner(dir, buf, isText);
        if (d.unspec) {
          st.unspec++;
          tag.push("UNSPEC-DESIGNER");
        }
        text = d.text;
        items.push(d.item);
      } else if (binary) {
        if (m.opcode !== 2 && !m.clobbered) throw new Short(`${isText ? "text" : `opcode ${m.opcode}`} frame on a binary channel`);
        if (dir === "R") {
          const r = new Reader(buf);
          const op = r.u8();
          const id = r.i32();
          const spec = ops[op];
          ctx.opSeq.push(op);
          ctx.reqIds.push(id);
          let name;
          if (!spec) {
            st.unspec++;
            tag.push("UNSPEC-OPCODE");
            name = `op${op}`;
            ctx.pending.set(id, { t, op, name });
            text = `REQUEST op=${op} id=${id} (opcode not in spec) body=${fmtBlob(r.rest())}`;
          } else {
            const f = readShape(r, spec[1]);
            name = spec[0];
            ctx.pending.set(id, { t, op, name });
            text = `REQUEST ${spec[0]}(${op}) id=${id} ${renderBody(chan, op, f)}`;
          }
          items.push({ type: "request", op, name, id });
          if (spec?.[1] === "none" && r.left) {
            tag.push(`TRAILING ${r.left}B [${hexHead(r.rest())}]`);
            st.trailing++;
          }
        } else {
          const r = new Reader(buf);
          const id = r.i32();
          const code = r.i32();
          const pl = r.rest();
          if (id === -1) {
            const nm = pushNames[code];
            ctx.pushSeq.push(code);
            if (!nm) {
              st.unspec++;
              tag.push("UNSPEC-PUSH");
            }
            const { s, trailing } = renderPush(chan, code, pl);
            text = `PUSH ${nm ?? "?"}(${code}) ${s}`;
            items.push({ type: "push", code, name: nm ?? null, payload: pl });
            if (trailing?.length) {
              tag.push(`TRAILING ${trailing.length}B [${hexHead(trailing)}]`);
              st.trailing++;
            }
          } else {
            const p = ctx.pending.get(id);
            if (!p) {
              tag.push("UNMATCHED-REPLY");
              text = `REPLY id=${id} code=${code} payload=${fmtBlob(pl)}`;
              items.push({ type: "reply", op: null, name: null, id, code, latencyUs: null, payload: pl });
            } else {
              const dup = p.replied ? " DUPLICATE-REPLY" : "";
              p.replied = true;
              const { s, trailing } = renderReply(chan, p.op, code, pl, ctx);
              text = `REPLY id=${id} (${p.name}, +${((t - p.t) / 1000).toFixed(3)}ms) code=${code}${code < 0 ? ` (${ERR[code] ?? "unknown error"})` : ""} ${s}${dup}`;
              items.push({ type: "reply", op: p.op, name: p.name, id, code, latencyUs: Number(t) - Number(p.t), payload: pl });
              if (trailing?.length) {
                tag.push(`TRAILING ${trailing.length}B [${hexHead(trailing)}]`);
                st.trailing++;
              }
            }
          }
        }
      } else {
        // JSON channel
        if (dir === "R") {
          if (!isText) tag.push("BINARY-FRAME-FROM-CLIENT");
          const s = buf.toString("utf8");
          let json = s;
          let appended = null;
          if (s.startsWith(":")) {
            const comma = s.indexOf(",");
            const len = Number(s.slice(1, comma));
            if (!(comma > 1 && Number.isInteger(len))) throw new Short("':' frame without <len>,");
            const raw = Buffer.from(s.slice(comma + 1), "utf8");
            json = raw.subarray(0, len).toString("utf8");
            appended = raw.subarray(len);
            tag.push(`didChangeV2-frame(jsonLen=${len}, appendedText=${appended.length}B)`);
          }
          const o = JSON.parse(json);
          st.jsonObjs++;
          const lines2 = describeJson(chan, o, dir, t, ctx);
          text = lines2.join("\n");
          items.push(appended ? { type: "json", obj: o, text: appended.toString("utf8") } : { type: "json", obj: o });
        } else {
          if (isText) tag.push("TEXT-FRAME-FROM-SERVER");
          const { objs, batch } = parseServerJson(buf);
          if (batch) tag.push(`BATCH(${objs.length} objects)`);
          const all = [];
          for (const { o, bytes } of objs) {
            st.jsonObjs++;
            o.transferSize = bytes; // mirrors what the IDE adds
            all.push(...describeJson(chan, o, dir, t, ctx));
            items.push({ type: "json", obj: o });
          }
          text = all.join("\n");
        }
      }
      if (tag.some((x) => x.startsWith("REPAIRED"))) st.repaired++;
      else st.ok++;
      if (tag.length) {
        const nl = text.indexOf("\n");
        const suffix = `  <${tag.join(" ")}>`;
        text = nl < 0 ? text + suffix : text.slice(0, nl) + suffix + text.slice(nl);
      }
      return { t, dir, text, items };
    } catch (e) {
      st.unparsed++;
      return {
        t,
        dir,
        text: `UNPARSED (${m.clobbered ? "clobbered " : ""}${e.message}) size=${payload.length} head=[${hexHead(payload, 24)}]`,
        items: [{ type: "unparsed", error: e.message }],
      };
    }
  }

  // End-of-connection bookkeeping: stream bytes the framing never consumed, and the
  // requests that got no reply. Also stored on `st` (with the opcode, push and request
  // id sequences and ctx) for the reports. Returns { leftover, unrepliedReq }.
  finish() {
    const { st, ctx, chan, conn } = this;
    const left = { R: conn.buf.R.length, S: conn.buf.S.length };
    const unmatched = [...ctx.pending.entries()].filter(([, p]) => !p.replied).map(([id, p]) => `${id}:${p.name}`);
    const unmatchedJson = chan === "debugger" ? [...ctx.pendingC.entries()].filter(([, p]) => !p.replied).map(([id, p]) => `${id}:${p.name}`) : [];
    st.msgs = conn.messages.length;
    st.leftover = left;
    st.unrepliedReq = unmatched.concat(unmatchedJson);
    st.opSeq = ctx.opSeq;
    st.pushSeq = ctx.pushSeq;
    st.ctx = ctx;
    st.reqIds = ctx.reqIds;
    return { leftover: left, unrepliedReq: st.unrepliedReq };
  }
}
