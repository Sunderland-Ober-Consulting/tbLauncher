// jobs/addins-facts.job.json's first step: LR_WV_OUT emptied, as experiments/webview-ide/wv-job.mjs prepare empties it,
// but a junction (or any link) in it is first unlinked and never entered: the units' folders hold junctions to the
// twinBASIC install and to add-in folders, and the owner's rule (plan/PLAN-addins.md, "Removal") is that a junction is
// removed without recursing into it. Only then is the folder, now free of links, removed and made again.
//
//   LR_WV_OUT=<folder> node experiments/addins-facts/prepare.mjs
import { lstatSync, mkdirSync, readdirSync, rmdirSync, rmSync } from "node:fs";
import path from "node:path";

if (!process.env.LR_WV_OUT) {
  console.log("prepare: FAILED: LR_WV_OUT is not set");
  process.exit(1);
}
const out = path.resolve(process.env.LR_WV_OUT);
let unlinked = 0;
function unlinkAllUnder(dir) {
  let st = null;
  try {
    st = lstatSync(dir);
  } catch {
    return;
  }
  if (st.isSymbolicLink()) {
    rmdirSync(dir);
    unlinked++;
    return;
  }
  if (!st.isDirectory()) return;
  for (const e of readdirSync(dir)) unlinkAllUnder(path.join(dir, e));
}
unlinkAllUnder(out);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
console.log(`prepare: emptied ${out}, ${unlinked} link(s) unlinked first`);
