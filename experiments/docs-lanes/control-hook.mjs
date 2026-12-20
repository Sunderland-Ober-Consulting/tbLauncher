// Preloaded (NODE_OPTIONS=--import) into the docs repo's lane runner and the test processes it starts, by
// control-lanes.mjs: the lane class (tb-lane.mjs) gets control-ide.mjs where it imports tb-ide.mjs, so that its IDE is a
// `tblaunch ide --control` and its connection the control channel. Every other module, the tests included, is the docs
// repo's as it stands.
import { registerHooks } from "node:module";

const SHIM = new URL("./control-ide.mjs", import.meta.url).href;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "./tb-ide.mjs" && /\/scripts\/lib\/tb-lane\.mjs$/.test(context.parentURL ?? "")) return { url: SHIM, shortCircuit: true };
    return next(specifier, context);
  },
});
