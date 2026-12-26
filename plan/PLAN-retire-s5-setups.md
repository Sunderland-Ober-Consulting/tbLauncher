# Retiring the ported shoot_docs setups in `s5/`

The end of step 3 of the shared screenshot code (RESUME.md, "Shared screenshot code"): our picture checks run the docs
repo's `shoot_docs.mjs` on tblaunch, and the setups we ported into `experiments/webview-ide/s5/` go. Then `tb-std.js`'s
copied comparison code is generated from the docs module when tblaunch is built.

## What is there now

`s5/` holds two kinds of script.

- **Ported setups**, each a copy of a `shoot_docs` setup run as a `tblaunch ide --script`: `glyphs`, `no-project`,
  `submenus`, `debug-menus`, `code-menus`, `code`, `settings-fusion`, `settings-symbols`, `splash`, `project`, `sample9`,
  `sample6`, `projects-start`, `projects-refs`, `community`, `codelens`, `links`. In `jobs/webview-ide.job.json` each runs
  three times (`ck-*-real` on the shipped IDE through `node-tb.mjs`, `ck-*-tblaunch`, `ck-*-tblaunch64`), and `same` units
  compare tblaunch's pictures with the shipped IDE's.
- **Checks of tblaunch's own runner** (in `s6/`, built on `s5/shoot-lib.js`): `switch`, `setups`, `crash`, `drop-check`,
  `console-probe`, `runner-edges`, `events`. They test what only tblaunch has (several projects in one runner, a compiler
  crash, a drop, the console), and stay. `switch`, `setups` and `crash` judge their pictures against the ported setups'
  output (`-vs-fresh`, `-vs-real`).

Other users of the ported setups: `jobs/limits.job.json` (the `ck-*` units beside its compile loops) and
`jobs/gpu-probe.job.json` (a finished probe, evidence for the `--disable-gpu` decision).

## Proposed

1. **The oracle becomes the docs files**, judged by `shoot_docs`'s own verdicts (`<stage>/verdicts/*.json`: `unchanged`,
   `noise`, `dark`, `restored` pass), not by a shipped-IDE run of our copy. The `ck-*-real` units go.
2. **A new picture unit in `webview-ide`**, with `--stage` under the job's folder, holding `tbdocs-office-host` and
   `tb-addin-settings`:
   - `shots-port`: `shoot_docs --ide <a copy of the install whose twinBASIC.exe is the job's build>` (the docs repo's
     `makeIdeCopy`, removed after).
   - `--only` picks the pictures of the setups the ported scripts covered, so the job's time stays near what it is;
     a periodic whole run (every setup but the Office four and `web`) is `docs-shots` with `--only .`.
   - There is no unit through the control pipe: the docs tools leave `--pipe-launcher` for the IDE automation protocol
     (tbIDEAutomation's design, decision 20), so `docs-shots-pipe`, `pipe-order` and `setups-run.mjs --pipe` went.
3. **The runner checks keep their scripts** but judge their pictures against the docs files under the noise rule
   (`wv-job.mjs same <name> <run>-out/<part> @DOCS`), instead of `-vs-fresh`/`-vs-real`. `shoot-lib.js` stays whole:
   a trace of what the remaining scripts call reaches nearly all of it, and it shrinks as page code moves into the docs
   repo's shared modules (step 3's item (3)), not by a cut here.
4. **Deleted:** the ported scripts (and `glyphs-demo.js`, `checks.sh`, the by-hand runner `wv-job.mjs` replaced),
   their units in `webview-ide`, and `stage-sample.mjs`'s setups that nothing stages now (`code`, `settings-*`,
   `projects`, `projects-refs`, `codelens`). `limits` keeps its load beside the compiles as one `shots-shipped` unit,
   `setups-run.mjs --shipped`. `node-tb.mjs`'s `oracle` path stays: `ck-cp-real` uses it. `gpu-probe` and its
   `gpu-report.mjs` stay in git history only.
5. **Then `tb-std.js`**: its copies of `withinNoise`, `pixelDiff` and the PNG decoder generated from the docs repo's
   `shot-change.mjs` / `shot-settle.mjs` by `build.mjs`. A contract, put to the owner when it is ready.

## Done when

The `pictures` set passes with the new units on the current docs `staging`, the runner checks pass judged against
the docs files, `drover check` passes on every job file (`node tools/check-jobs.mjs`), and the landing job passes.
