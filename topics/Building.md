# Building, installing and releasing tblaunch

## Building

- `node build.mjs [launcher] [probe] [--out <dir>]` builds with tblaunch itself: the installed one in `out/launcher/`, else
  the bootstrap build. With no `--out`, `launcher` is an install. It compiles with the newest twinBASIC install on the
  Desktop (`twinBASIC_IDE_BETA_<n>`), or with that of `--beta <n>` or `--ide <twinBASIC.exe>`.
- tblaunch compiles some sources from outside `src/launcher/`, listed in `src/launcher/tBLaunch.json`: `src/shared/`, and
  the documentation repository's `impexp` and `broker` modules ([Docs-Repo.md](Docs-Repo.md)). A module renamed there must
  arrive together with the include lines here.
- **The IDE automation library** (tbIDEAutomation, from 58.2) is the submodule `modules/tbIDEAutomation`, at a tag of
  the library's (0.14.0 in 59.0, 0.15.0 in 60.0 and 60.1, 0.17.0 in 60.2 and 61.0, 0.25.0 in 62.0 and 63.0, 0.31.0 in 64.0, 0.32.0 in 65.0, 0.33.0 in 66.0 to 68.0, 0.34.0 in 69, 0.35.0 in 70.0 and 71.0, 0.37.0 in 72.0, 0.38.0 in 73.0 to 75.0, 0.42.1 in 76.0 and 77.0, 0.43.0 in 78.0, 0.47.0 in 79.0, 0.50.0 in 80.0, 0.51.0 in 81.0, 0.52.0 in 82.0, 0.53.0 in 83.0, 0.55.0 in 84.0, 0.56.0 in 85.0, 0.58.0 in 86.0 and 87.0, 0.59.2 in 88.0). `tBLaunch.json` includes its 32 sources as `Sources/tbIDEAutomation/`. A fresh checkout runs
  `git submodule update --init` once (not `--recursive`: the library's own submodules, `ext/PicoLanes` and
  `ext/tbLauncher`, are not needed). `build.mjs` refuses to build (exit 2) when the library is missing, or when its
  `IaLibraryVersion` is not the version tblaunch is written against (`Sources/Automation/AutomationLib.twin`'s
  `IA_LIBRARY_WANTED`; `tools/ia-library.mjs`). To move the pin: in the submodule, `git fetch --tags origin` and
  `git checkout <tag>`; where this checkout has the library's own submodules, `git submodule update` there too, or the
  library shows as changed. Then set `IA_LIBRARY_WANTED`, add any new source to `tBLaunch.json`, and commit them with the
  gitlink. **To try a release before the pin moves**, `jobs/suite-next.job.json` runs the conformance suite of the library's own checkout
  (`--param library=<dir>`, by default `../tbIDEAutomation`, as it stands) against today's sources, which keep the pinned library
  compiled in: it tries the suite, not the library's code. A tag is moved to only once it has been pushed, and the install check refuses a submodule that has changes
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
- **An install fails while another project runs the installed tblaunch** (`EBUSY`, nothing replaced; primeSuite's tests on 2027-01-01). Look for what runs from `out/launcher/`, and wait for the process that started it to end; it is not ours to stop.

## Releasing

- **A release is made by GitHub Actions** for each tag pushed, from 63.0.1 on (63.0.1 by a manual run, 63.0.2 by its
  tag push, both 2026-12-27): `tblaunch-<version>.twinproj`, packed from the tag's blobs (below). It is not stripped:
  the repository is public, so the release carries the sources' comments and notes as they are (the owner, 2026-12-26;
  before, a comment-stripped pack with a banner). It is checked to compile on win32 and win64 before the tag is pushed
  (`jobs/release-check.job.json`). 62.0's release, made by hand from the install's own project, stays as it was;
  earlier tags get none.
- **What a build packs is a function of the commit** (the owner, 2026-12-27, for releases built in CI from a tag, going
  forward only). A clean tree differs from its commit in line endings alone, file by file (a checkout writes CR LF, a
  tool may write LF), and the 63.0 install's project carried them: `CONTRACT.md` and `NOTES.md` LF, the rest CR LF. So
  `build.mjs` gives every staged text file CR LF (`tools/stage-eol.mjs`: text is no NUL byte and valid UTF-8; every LF
  not after a CR becomes CR LF). Measured first by a repack from blobs (`20261227-224305-44712-ef0c`): `impexp.py`
  packs what the docs repository's JavaScript impexp packs, and packs it the same each time. tblaunch's own
  `Pack.twin`, which packs a folder with a `tBLaunch.json`, does not apply the rule; nothing in a release uses it.
- **A GitHub release for each tag pushed** (`.github/workflows/release.yml`): `tools/repack.py pack` makes
  `tblaunch-<version>.twinproj` from the tag's blobs alone, as `build.mjs` stages tblaunch.exe: the includes
  `tBLaunch.json` names, the submodule at the tree's gitlink (fetched at depth 1), and the docs repository's files and
  `impexp.py` at **`includes.lock.json`'s commit**, downloaded from its GitHub remote. The release's text is
  CHANGELOG.md's section of the version (`repack.py notes`). A tag whose tblaunch is unchanged (`<contract>.<n>.<k>`)
  gets a release too, of the same version's project. **A tag push that started no run** (63.0.1's, pushed with the
  commit that first added the workflow) is released by hand: `gh workflow run release -f tag=<tag>`, or Actions >
  release > Run workflow; the run takes the workflow from main and packs the tag with the tag's own `repack.py`. A
  re-run of a tag push's run (Actions > the run > Re-run) takes the workflow and `repack.py` as the tag has them.
- **Runs go one at a time** (`concurrency: release`, from `2724c07`, 2026-12-28): 65.0 and 66.0, pushed together,
  started 3 s apart, and 66.0's failed downloading a docs file, GitHub answering 503 "Backend.max_conn reached"; its
  re-run passed. GitHub keeps one waiting run per group and cancels an older waiting one, so of three or more tags
  pushed together one may be cancelled, to be released by hand. From `92c8231` `repack.py` also tries a 503 or 429
  download again after 2, 4 and 8 s. The workflow's actions are `actions/checkout@v7` and `actions/setup-python@v7`,
  on Node 24 (`0657083`; v4 and v5 ran on Node 20, which GitHub deprecated). **First run on GitHub** by the tag pushes
  of 67.0 (run `52383012995`) and 68.0 (`52386934189`), 2026-12-28: both passed, with v7 of both actions, no Node 20 or
  deprecation line in either log and no annotation on either job; each release's `tblaunch-<v>.twinproj` is
  byte for byte the one the install built (67.0 3,525,025 bytes, 68.0 3,534,481). The two were pushed 23 minutes apart,
  so neither waited on the other, and GitHub answered no 503 or 429: the concurrency group and `repack.py`'s retry
  have still not been needed.
- **Before a tag is pushed**, on its commit: `python tools/repack.py lock --write` when the docs repository's included
  files have moved (it refuses uncommitted changes in them, and a commit on no branch of the lock's remote, where CI
  could not fetch it), committed; then `jobs/release-check.job.json`, which builds (both arches compile), checks the
  lock (the docs checkout's included files on disk hold the lock commit's content, whatever HEAD it is at), repacks
  from local blobs (`repack`) and rehearses the workflow from a shallow copy of the commit with the submodule and the
  docs files from GitHub (`ci`), each equal to the build's `tblaunch.twinproj` byte for byte. **From then until the install, nothing in `src/launcher/` changes**, NOTES.md and CONTRACT.md
  included, since they are packed: what was checked is then what is installed and tagged. The jobs' results go in the plan and WIP.md. Then the tag, pushed on
  its own, after main.
