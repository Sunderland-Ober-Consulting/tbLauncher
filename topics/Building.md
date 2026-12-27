# Building, installing and releasing tblaunch

## Building

- `node build.mjs [launcher] [probe] [--out <dir>]` builds with tblaunch itself: the installed one in `out/launcher/`, else
  the bootstrap build. With no `--out`, `launcher` is an install. It compiles with the newest twinBASIC install on the
  Desktop (`twinBASIC_IDE_BETA_<n>`).
- tblaunch compiles some sources from outside `src/launcher/`, listed in `src/launcher/tBLaunch.json`: `src/shared/`, and
  the documentation repository's `impexp` and `broker` modules ([Docs-Repo.md](Docs-Repo.md)). A module renamed there must
  arrive together with the include lines here.
- **The IDE automation library** (tbIDEAutomation, from 58.2) is the submodule `modules/tbIDEAutomation`, at a tag of
  the library's (0.14.0 in 59.0, 0.15.0 in 60.0 and 60.1, 0.17.0 in 60.2 and 61.0, 0.25.0 from 62.0). `tBLaunch.json` includes its 26 sources as `Sources/tbIDEAutomation/`. A fresh checkout runs
  `git submodule update --init` once (not `--recursive`: the library's own submodules, `ext/PicoLanes` and
  `ext/tbLauncher`, are not needed). `build.mjs` refuses to build (exit 2) when the library is missing, or when its
  `IaLibraryVersion` is not the version tblaunch is written against (`Sources/Automation/AutomationLib.twin`'s
  `IA_LIBRARY_WANTED`; `tools/ia-library.mjs`). To move the pin: in the submodule, `git fetch --tags origin` and
  `git checkout <tag>`. Then set `IA_LIBRARY_WANTED`, add any new source to `tBLaunch.json`, and commit them with the
  gitlink. A tag is moved to only once it has been pushed, and the install check refuses a submodule that has changes
  or is not at the commit recorded here (`installed.json`'s `moduleCommits`).
- **A public name of a twinBASIC module is global to the project**: two modules' `State` clash (TB5134).
- **The bootstrap pair** (`bootstrap/tblaunch.exe`, `tblaunch64.exe`: what a fresh checkout builds its first install
  with) is committed, with `bootstrap/MANIFEST.md` saying what it is: built before tblaunch 1.0, it runs only a compiler of
  BETA 1010 or later. `jobs/bootstrap-check.job.json` builds today's sources with it, and builds them again with what it
  built. A new pair replaces it only at the owner's word, scanned as the manifest says before it is committed.

## Versions

- Each install with changed sources bumps the version, `<contract>.<n>`, in three places in one commit: `TBLAUNCH_VERSION`
  in `src/launcher/Sources/Harness.twin`, the project's `Settings`, and a new top section of `src/launcher/CHANGELOG.md`.
  `build.mjs --check-install` refuses an install that breaks the rule.
- A change to the command line, the JSON, an exit code or a phase is a new contract: `CONTRACT_VERSION`, a section in
  CONTRACT.md's `## Versions`, and the owner's word first. CONTRACT.md section 9 has the editing and version rules.
- **Tags:** `<contract>.<n>` tags the commit of that version (`57.1`). `<contract>.<n>.<k>` (`57.1.1`) tags a later state of
  the repository whose tblaunch is still `<contract>.<n>`: nothing it is built from changed (tests, tools, job files,
  notes, the bootstrap pair), so it has no CHANGELOG.md section and builds report `<contract>.<n>`.
- **Every version is tagged** (the owner, 2026-12-26; the owner tagged 57.1 to 58.3). When a version is installed, the
  session that installs it tags the installed commit, `installed.json`'s `commit`, `<contract>.<n>`: a lightweight tag,
  as the owner's are, and only once the install has passed. A `<contract>.<n>.<k>` tag is still the owner's to ask for.
  Tags are pushed by the owner alone, as branches are (WIP.md, "Commits and files").

## Installing

- An install is the owner's word: `build.mjs --check-install`, then `build.mjs launcher`, run from the checkout being
  installed. It writes `out/launcher/` (`tblaunch.exe`, `tblaunch64.exe`, the windowed `twinBASIC.exe`, and
  `installed.json`, which names the commit).
- After an install, the windowed `twinBASIC.exe` is copied into the owner's IDE copies (an install's files with that exe in
  place of the shipped one), not while a program runs from one.

## Releasing

- A release goes into `out/release-v<N>/`: the install's own project, as it was built, under the names
  `tblaunch-<version>.twinproj` and `tblaunch64-<version>.twinproj`. It is not stripped: the repository is public, so
  the release carries the sources' comments and notes as they are (the owner, 2026-12-26; before, a comment-stripped
  pack with a banner). It is checked to compile on win32 and win64 before the owner publishes it.
- **What a build packs is a function of the commit** (the owner, 2026-12-27, for releases built in CI from a tag, going
  forward only). A clean tree differs from its commit in line endings alone, file by file (a checkout writes CR LF, a
  tool may write LF), and the 63.0 install's project carried them: `CONTRACT.md` and `NOTES.md` LF, the rest CR LF. So
  `build.mjs` gives every staged text file CR LF (`tools/stage-eol.mjs`: text is no NUL byte and valid UTF-8; every LF
  not after a CR becomes CR LF). `jobs/repack-facts.job.json` checks it: `experiments/repack/repack-check.py` reads only
  blobs (the commit's, the gitlink's, the docs commit's), stages as `build.mjs` does, packs with the docs repository's
  `impexp.py`, and gets the build's `tblaunch.twinproj` byte for byte (`20261227-224305-44712-ef0c`). `impexp.py` packs
  what the docs repository's JavaScript impexp packs, and packs it the same each time.
- **Not done yet for a CI release:** the docs repository's remote and commit committed with the sources (only the
  install reads them, off the local checkout; the commit must be on the remote it names, `origin`, KubaO/twinBASIC-docs,
  for 63.0); the install refusing an included docs file with uncommitted changes, which no CI build could reproduce;
  the Python tool and the workflow. tblaunch's own `Pack.twin`, which packs a folder with a `tBLaunch.json`, does not
  apply the rule.
