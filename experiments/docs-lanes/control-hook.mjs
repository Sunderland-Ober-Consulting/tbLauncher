// Preloaded (NODE_OPTIONS=--import) into the docs repo's lane runner and the test processes it starts, by
// control-lanes.mjs: the lane class (tb-lane.mjs) gets control-ide.mjs where it imports tb-ide.mjs, so that its IDE is a
// `tblaunch ide --control` and its connection the control channel. Every other module, the tests included, is the docs
// repo's as it stands. A specifier "docs:<path>" (control-ide.mjs's) is that path in the documentation repository
// (tools/docs-root.mjs).
import { registerHooks } from "node:module";
import { docsUrl, requireDocs } from "../../tools/docs-root.mjs";

const SHIM = new URL("./control-ide.mjs", import.meta.url).href;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("docs:")) return requireDocs(), { url: docsUrl(specifier.slice(5)), shortCircuit: true };
    if (specifier === "./tb-ide.mjs" && /\/scripts\/lib\/tb-lane\.mjs$/.test(context.parentURL ?? "")) return { url: SHIM, shortCircuit: true };
    return next(specifier, context);
  },
});
