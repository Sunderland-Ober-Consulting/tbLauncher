// tb-std.js as tblaunch's runner page runs it, for the Node hosts that run it by `new Function` (tools/tb-control.mjs,
// experiments/webview-ide/s5/node-tb.mjs) and for the check of the page (wv-job.mjs bootstrap): its line "// @SHARED@"
// made `const SHARED = {"<name>": "<text>", ...};` from the docs repo's scripts/lib modules, as Runner.twin's
// WithShared makes it from its RUNNER resources (plan/PLAN-tb-std-shared.md). The text is the same character for
// character: each file read as RunnerResource reads a resource, each string quoted as Fmt.JsonQuote quotes it, every
// "<" then written \u003c. The modules' names are read from Runner.twin's SHARED_MODULES, so the list is kept once.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docsPath } from "./docs-root.mjs";

const ROOT = new URL("../", import.meta.url);
export const TB_STD = fileURLToPath(new URL("src/launcher/Resources/RUNNER/tb-std.js", ROOT));
const RUNNER_TWIN = fileURLToPath(new URL("src/launcher/Sources/Ide/Runner.twin", ROOT));
// the documentation repository's scripts/lib (tools/docs-root.mjs), where tBLaunch.json's includes take the modules from
export const DOCS_LIB = docsPath("scripts", "lib") + path.sep;

/** A file's text as RunnerResource gives it: CRLF made LF, no byte order mark, no line end at its end. */
export function runnerText(text) {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/^\u{FEFF}/u, "")
    .replace(/\n+$/, "");
}

/** Fmt.JsonQuote: the quote, the backslash and every control character below U+0020 escaped, \u00XX in upper case. */
export function jsonQuote(text) {
  const named = { 34: '\\"', 92: "\\\\", 8: "\\b", 9: "\\t", 10: "\\n", 12: "\\f", 13: "\\r" };
  let out = '"';
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (named[c]) out += named[c];
    else if (c < 32) out += `\\u00${c.toString(16).toUpperCase().padStart(2, "0")}`;
    else out += text[i];
  }
  return `${out}"`;
}

/** The names in Runner.twin's SHARED_MODULES. */
export function sharedModules() {
  const m = /SHARED_MODULES As String = "([^"]*)"/.exec(readFileSync(RUNNER_TWIN, "utf8"));
  if (!m) throw new Error(`tb-std-source: no SHARED_MODULES in ${RUNNER_TWIN}`);
  return m[1].split(" ");
}

/** `std` (runnerText) with its line "// @SHARED@" replaced by the SHARED of the modules in `docsLib`. */
export function withShared(std, docsLib = DOCS_LIB) {
  const entries = sharedModules().map(
    (n) => `${jsonQuote(n)}: ${jsonQuote(runnerText(readFileSync(`${docsLib.replace(/[\\/]?$/, "/")}${n}`, "utf8"))).replace(/</g, "\\u003c")}, `,
  );
  const line = `const SHARED = {${entries.join("")}};`;
  const lines = std.split("\n");
  const at = lines.flatMap((l, i) => (l.trim() === "// @SHARED@" ? [i] : []));
  if (at.length !== 1) throw new Error(`tb-std-source: tb-std.js has ${at.length} lines "// @SHARED@", not one`);
  lines[at[0]] = line;
  return lines.join("\n");
}

/** tb-std.js with its SHARED, as the runner's page has it. */
export const tbStdSource = (docsLib = DOCS_LIB) => withShared(runnerText(readFileSync(TB_STD, "utf8")), docsLib);
