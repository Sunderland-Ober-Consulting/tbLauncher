// The canonical line of one decoded item: what the twinBASIC codec's test writes for the same
// item, so that the two files can be compared byte for byte. The grammar is in NOTES.md.
//
// Everything structural comes from probe/applayer.mjs (its items, its Reader, its readShape and
// its spec tables); the field list of each message follows applayer's renderReply / renderPush /
// renderBody, which this file turns into named fields of a fixed kind.

import { FS_OPS, ROOT_OPS, Reader, readShape } from "../../probe/applayer.mjs";

const INT = "int";
const TEXT = "text";
const JSONK = "json";
const JSONOPT = "jsonopt";
const HEX = "hex";
const B64 = "b64";

const text = (b) => b.toString("utf8");
const quote = (s) => JSON.stringify(s);

// The object re-serialised with every object's keys in UTF-16 code unit order (what
// Object.keys(o).sort() gives), no white space.
export function canonJson(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return `[${v.map(canonJson).join(",")}]`;
  if (typeof v === "object") {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonJson(v[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

export function fnv1a(buf) {
  let h = 0x811c9dc5;
  for (let i = 0; i < buf.length; i++) {
    h ^= buf[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

function b64info(buf) {
  const s = buf.toString("latin1");
  const clean = s.replace(/[\r\n]/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 !== 0) return "b64(invalid)";
  const raw = Buffer.from(clean, "base64");
  return `b64(${raw.length},${fnv1a(raw)})`;
}

function render(kind, v) {
  switch (kind) {
    case INT:
      return String(v);
    case TEXT:
      return quote(text(v));
    case JSONK:
      return canonJson(JSON.parse(text(v)));
    case JSONOPT:
      return v.length ? canonJson(JSON.parse(text(v))) : "-";
    case HEX:
      return v.toString("hex");
    case B64:
      return b64info(v);
    default:
      throw new Error(`unknown field kind ${kind}`);
  }
}

const fieldsText = (F) => (F.length ? F.map(([n, k, v]) => `${n}=${render(k, v)}`).join(" ") : "-");

// A request's fields: the shape's parts, each with the kind its opcode gives it.
function requestFields(chan, op, shape, body, known) {
  const f = readShape(new Reader(body), shape);
  const F = [];
  const raw = shape === "raw" || shape === "i32raw";
  const bName = raw ? "body" : "b";
  let bKind = raw ? TEXT : HEX;
  if (!known) bKind = HEX;
  if (chan === "root") {
    if (op === 0) bKind = JSONK;
    else if (op === 4) bKind = B64;
    else if (op === 24) bKind = JSONOPT;
    else if (op === 11 || op === 12) bKind = HEX;
    else if (op === 13 || op === 27 || op === 28) bKind = TEXT;
  } else if (op === 6) bKind = TEXT;
  if (f.i !== undefined) F.push(["i", INT, f.i]);
  if (f.j !== undefined) F.push(["j", INT, f.j]);
  if (f.a !== undefined) F.push(["a", TEXT, f.a]);
  if (shape !== "none") F.push([bName, bKind, f.b]);
  return F;
}

function replyFields(chan, op, code, pl) {
  const r = new Reader(pl);
  const F = [];
  if (chan === "root") {
    switch (op) {
      case 22:
        if (code === 0) F.push(["pid", INT, r.i32()]);
        break;
      case 0:
        if (code === 0) {
          for (const nm of ["fsPort", "debuggerPort", "lspPort", "formImagePort", "liveBackupPort"]) F.push([nm, INT, r.i32()]);
          F.push(["serverId", TEXT, r.rest()]);
        }
        break;
      case 1:
      case 8:
      case 15:
      case 38:
        if (code === 0) F.push(["info", TEXT, pl]);
        break;
      case 3:
        F.push(["buildPath", TEXT, pl]);
        break;
      case 41:
        F.push(["project", B64, pl]);
        break;
      case 12:
        F.push(["result", INT, r.i32()]);
        break;
      default:
    }
  } else {
    switch (op) {
      case 0:
        if (code === 0) {
          F.push(["version", INT, r.i64()]);
          F.push(["tree", JSONK, r.rest()]);
        }
        break;
      case 3:
      case 4:
      case 5:
      case 6:
        if (code === 0) {
          F.push(["version", INT, r.i64()]);
          F.push(["rest", HEX, r.rest()]);
        }
        break;
      default:
    }
  }
  return F;
}

function pushFields(chan, code, pl) {
  const r = new Reader(pl);
  const F = [];
  if (chan === "fs") {
    F.push(["version", INT, r.i64()]);
    if (code === 255 || code === 254) {
      F.push(["flags", INT, r.i32()]);
      F.push(["path", TEXT, r.rest()]);
    } else if (code === 253) F.push(["path", TEXT, r.rest()]);
    else F.push(["body", HEX, r.rest()]);
    return F;
  }
  switch (code) {
    case 255:
    case 251:
    case 247:
    case 245:
    case 244:
    case 235:
      F.push(["text", TEXT, pl]);
      break;
    case 254:
      F.push(["i", INT, r.i32()]);
      break;
    case 250:
      F.push(["result", INT, r.i32()]);
      F.push(["key", TEXT, r.rest()]);
      break;
    case 249: {
      F.push(["pid", INT, r.i32()]);
      const has = r.i32();
      F.push(["hasName", INT, has]);
      if (has) F.push(["name", TEXT, r.rest()]);
      break;
    }
    case 248:
      F.push(["pid", INT, r.i32()]);
      break;
    case 246: {
      F.push(["errorCode", INT, r.i32()]);
      const n = r.i32();
      F.push(["n", INT, n]);
      F.push(["detail", TEXT, r.take(n)]);
      break;
    }
    case 243:
      F.push(["flags", INT, r.i32()]);
      F.push(["settings", JSONK, r.rest()]);
      break;
    case 242:
    case 239:
    case 238:
      F.push(["json", JSONK, pl]);
      break;
    default:
  }
  return F;
}

// kind, name and id of a JSON object, as Codec.DescribeJson makes them.
function jsonDescribe(chan, dir, o) {
  const isObj = o !== null && typeof o === "object" && !Array.isArray(o);
  let kind = "object";
  let name = "";
  let id = "-";
  const jsonOr = (v) => (v === undefined ? "-" : canonJson(v));
  const strOr = (v) => (typeof v === "string" ? v : "");
  if (!isObj) return { kind: chan === "language" ? "resp" : "object", name, id };
  if (chan === "language") {
    id = jsonOr(o.id);
    if (typeof o.method === "string") {
      name = o.method;
      kind = o.id === undefined ? "notify" : dir === "R" ? "req" : "srvreq";
    } else kind = "resp";
  } else if (o.type === "event") {
    kind = "event";
    name = strOr(o.event);
  } else if (o.type === "request") {
    kind = "req";
    name = strOr(o.command);
    id = jsonOr(o.seq);
  } else if (o.type === "response") {
    kind = "resp";
    name = strOr(o.command);
    id = jsonOr(o.request_seq);
  }
  return { kind, name, id };
}

// The canonical line of one item of applayer's decode. `chan` is the channel name, `dir` "R" (client to
// server) or "S", `buf` the frame's bytes (the licence key already scrubbed). Throws when the item's
// fields do not decode (the tB codec reports such a frame as unparsed too).
export function canonItem(chan, dir, item, buf) {
  const d = dir === "R" ? "C>S" : "S>C";
  const head = `${chan} ${d}`;
  switch (item.type) {
    case "request": {
      const r = new Reader(buf);
      const op = r.u8();
      const id = r.i32();
      const body = r.rest();
      const spec = (chan === "root" ? ROOT_OPS : FS_OPS)[op];
      const F = spec ? requestFields(chan, op, spec[1], body, true) : requestFields(chan, op, "raw", body, false);
      return `${head} req op=${op} name=${item.name} id=${id} body=${body.toString("hex")} | ${fieldsText(F)}`;
    }
    case "reply": {
      const F = item.op === null ? [] : replyFields(chan, item.op, item.code, item.payload);
      return `${head} rep id=${item.id} op=${item.op ?? "-"} name=${item.name ?? "-"} code=${item.code} payload=${item.payload.toString("hex")} | ${fieldsText(F)}`;
    }
    case "push": {
      const F = pushFields(chan, item.code, item.payload);
      return `${head} push code=${item.code} name=${item.name ?? "-"} payload=${item.payload.toString("hex")} | ${fieldsText(F)}`;
    }
    case "json": {
      const o = item.obj;
      if (o && typeof o === "object") delete o.transferSize; // what the IDE adds on receipt; not on the wire
      const { kind, name, id } = jsonDescribe(chan, dir, o);
      return `${head} json ${kind} name=${name || "-"} id=${id} | ${canonJson(o)}${item.text !== undefined ? ` | appended=${quote(item.text)}` : ""}`;
    }
    default:
      return `${head} UNPARSED`;
  }
}
