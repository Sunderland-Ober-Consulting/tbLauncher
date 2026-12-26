// The docs repo's lane runner joins a lane's file to this folder, so the lane in the documentation repository
// (tools/docs-root.mjs) is named relative to it.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsPath } from "../../tools/docs-root.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export default [{ file: path.relative(here, docsPath("test", "ide", "console-space.test.mjs")), name: "console-space" }];
