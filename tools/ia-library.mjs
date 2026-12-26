// The IDE automation library (tbIDEAutomation) as tblaunch compiles it in (58.2): the submodule modules/tbIDEAutomation,
// whose sources src/launcher/tBLaunch.json includes as Sources/tbIDEAutomation/. The library's version is its
// IaLibrary.twin's IaLibraryVersion; the version tblaunch is written against is AutomationLib.twin's
// IA_LIBRARY_WANTED. build.mjs calls checkIaLibrary before it builds the launcher target, and refuses the build (exit 2)
// when the library is missing (a checkout that has not fetched the submodule) or its version is another. The check
// reads the file the build includes, so a build with --src checks that copy's library.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const SUBMODULE = "modules/tbIDEAutomation";
export const LIBRARY_DEST = "Sources/tbIDEAutomation/IaLibrary.twin";
export const WANTED_FILE = "Sources/Automation/AutomationLib.twin";

/** The value of a `Public Const <name> As <type> = "<value>"` in a .twin text, or null. */
export function stringConst(text, name) {
  const m = new RegExp(`^\\s*Public\\s+Const\\s+${name}\\s+As\\s+String\\s*=\\s*"([^"]*)"`, "mi").exec(text);
  return m ? m[1] : null;
}

/**
 * Checks the library a build of the launcher target includes: returns { version, wanted } when they agree, or throws
 * an Error whose message build.mjs prints. A target whose includes name no IaLibrary.twin is not checked (null).
 *
 * @param {{input: string, dest: string}[]} includes  readIncludes of the target's folder
 * @param {string} targetRoot  the target's folder (src/launcher)
 */
export function checkIaLibrary(includes, targetRoot) {
  const lib = includes.find((i) => i.dest.toLowerCase() === LIBRARY_DEST.toLowerCase());
  if (!lib) return null;
  if (!existsSync(lib.input)) {
    throw new Error(
      `the IDE automation library is not in this checkout (${lib.input} is missing): fetch the submodule with ` +
        `\`git submodule update --init ${SUBMODULE}\` (not --recursive: the library's own submodules are not needed)`,
    );
  }
  const version = stringConst(readFileSync(lib.input, "utf8"), "IaLibraryVersion");
  if (version === null) throw new Error(`${lib.input} names no IaLibraryVersion`);
  const wantedFile = path.join(targetRoot, ...WANTED_FILE.split("/"));
  if (!existsSync(wantedFile)) throw new Error(`${wantedFile} is missing: tblaunch names no library version it wants`);
  const wanted = stringConst(readFileSync(wantedFile, "utf8"), "IA_LIBRARY_WANTED");
  if (wanted === null) throw new Error(`${wantedFile} names no IA_LIBRARY_WANTED`);
  if (version !== wanted) {
    throw new Error(
      `the IDE automation library in ${SUBMODULE} is ${version}, and tblaunch is written against ${wanted} ` +
        `(${WANTED_FILE}'s IA_LIBRARY_WANTED): check the submodule out at ${wanted}, or move the pin and the constant together`,
    );
  }
  return { version, wanted };
}
