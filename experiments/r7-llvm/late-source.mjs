// A copy of src/launcher in <dir>/launcher, for build.mjs --src, that takes the first progress event of an LLVM build
// half a second late when LR_LATE is set: what a busy machine may do now and then (stall-cause.mjs --late).
//
//   node experiments/r7-llvm/late-source.mjs <dir>
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { LR } from "../../phase2/lib.mjs";

const from = path.join(LR, "src", "launcher");
const to = path.join(path.resolve(process.argv[2]), "launcher");
cpSync(from, to, { recursive: true });
// the includes are relative to src/launcher
const json = path.join(to, "tBLaunch.json");
const doc = JSON.parse(readFileSync(json, "utf8"));
doc.include = doc.include.map(([input, dest]) => [path.resolve(from, input), dest]);
writeFileSync(json, JSON.stringify(doc, null, "\t"));

const file = path.join(to, "Sources", "Session.twin");
const text = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const anchor = "            lvProgTicks = Proc.NowTicks()\n";
if (text.split(anchor).length !== 2) throw new Error("Session.twin has not exactly one line that takes a progress event");
const late = '            If lvProgTicks = 0 And Len(Environ$("LR_LATE")) > 0 Then Sleep 500\n';
writeFileSync(file, text.replace(anchor, () => late + anchor).replace(/\n/g, "\r\n"));
console.log(`the changed copy: ${to}`);
