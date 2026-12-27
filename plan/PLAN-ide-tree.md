# `tblaunch ide <folder>`: the IDE on an exported tree

A proposal for contract 58, put to the owner on 2026-12-26, who took its five decisions the same day ("Decided").
Nothing of it is built.

## What is asked

`compile`, `build` and `ide` take a tree as well as a project. For the IDE, a project is imported from the tree into a
temporary file, the IDE opens that, and the tree gets the project back when the IDE is done.

## What is there now (contract 57)

- **`compile`, `build` and `run` already take a tree**: CONTRACT.md section 2, "Command line", `<project>` is a
  `.twinproj` or an exported project folder (the folder that holds `Settings`), packed in memory as `impexp import` packs
  it and loaded as if it were `<parent>\<folder name>.twinproj`. The folder is never written. `tBLaunch.json` includes are
  packed; `.links` is neither packed nor read, the folder's own copies of linked files are packed as ordinary files.
  `--import` writes the packed file out. **Nothing changes for these verbs** (Decided, 1).
- **The usage text hides it**: its verb list has `compile <project>` and `build <project>` but `run <tree|project>`, so
  only `run` reads as taking a tree, and the line under the list that says a folder is a project is easily missed (the
  owner was misled by it). CONTRACT.md's heading of 2.3 says `run <tree|project>` too.
- **`ide [<project>]`** (section 2.8) passes its argument to the page as `twinBASIC.exe` passes it. A folder opens nothing.

## Facts the design rests on

- **The compiler writes the project file, and the relay sees it.** Ctrl+S is `WriteFileContent(2)` per dirty editor and
  then fs `SaveProject(8)`, answered with **code 1** after 10-11 ms; a failed save is code 2 with the Windows error, and
  the page shows an alert (PROTOCOL-verified.md, the Save line of the fs section, and "Scenario `savefail`"). `SaveProjectAs`
  (root 5) only sets the path the next `SaveProject` writes to. So tblaunch knows each save from the relay, with no watch
  on the file.
- **impexp's import makes LF into CRLF** in `.twin`, `.bas` and `.cls` files (`Impexp.ToCrlf`, `CRLF_EXTENSIONS`), and its
  export writes what the project holds, CRLF. A tree kept with LF endings comes back CRLF from a plain export.
- **impexp's export never deletes** (`Impexp.ExportProject`): a file the project no longer has stays, and is reported as
  stale. It writes every file, changed or not, with `--overwrite`.
- **Links**: `.links` lines are a path in the project, a tab, and the path the file links to, a leading backslash being
  relative to the folder of the project file. Import refuses a folder whose copy of a linked file differs from the file it
  links to (`Impexp.ApplyLinks`). A temporary project in another folder breaks the relative links.
- **The compiler's own export** (root 14 `ExportProject`) answers before its files are written, writes packages too, and
  of two at once writes one (PROTOCOL-verified.md, "14 ExportProject"). It is not used here.
- `--no-update-recent-files` (version 42) is the page's own: it adds no project to the recent list.

## Measured (2026-12-26, BETA 1064, `jobs/ide-tree-facts.job.json`)

The job's run `20261226-202700-89724-31c1`, 7 of 7: five units (32 and 64 bits, idle and under `system-load`, one with a
linked file), each six saves of `projects/serve1/src`, the first with nothing changed and each after it with an edit
typed into `Sources/Helper.twin`. The probe is an `ev` line of the relay for fs `SaveProject`'s reply
(`RelayEvents.SaveAnswered`), which reads the project file as the reply comes.
- **The file is whole when code 1 comes**: 30 of 30 saves, idle and under load, had the same size and FNV-1a at the
  reply as 1 s later, and their settings were readable each time. The script saw the reply 1 to 180 ms after it gave
  Ctrl+S's command. So the export can run on the reply, with no wait and no watch on the file.
- **A save with nothing changed changes nothing**: `tblaunch export` of round 0's save gave the tree back byte for byte
  in all four plain units (`Settings` included), and so did the import's own file before any IDE. A tree kept with CRLF
  round-trips exactly. (An LF tree is not measured: the decision on line endings, Decided 3, covers it.)
- **A linked file is written to its target, and stays a link**: after the edits the target held the last one, and the
  last save still had the link (its export wrote `.links`). So the IDE writes a linked file where it links to, outside
  the tree. The write-back still writes the tree's copy from the export (export reads it from the target), since import
  refuses a tree whose copy differs from the target (Impexp.ApplyLinks); that copy is a file the tree had, so it falls
  under the rule for changed files. Not measured: whether the target too is whole at the
  reply. (The linked unit's round-0 export differs in `Sources/Helper.twin` only because it was exported after the
  edits, and export reads a link's text from its target as it is then.)

## Proposed

**`tblaunch ide <folder>`** where `<folder>` holds `Settings`, as `compile` takes one.

1. **The work folder.** `%LOCALAPPDATA%\tblaunch\trees\<key>\`, `<key>` a hash of the tree's full path (case folded),
   holding the temporary project `<folder name>.twinproj`, a lock file held open without sharing for the run, and
   `state.json`: for each file packed, its path in the tree and the hash of its bytes as read. A second `ide` on the same
   tree finds the lock and is refused, exit 2, before any window exists.
2. **The import** is impexp's, as `impexp import` makes the file, `.links` applied (so links stay links, unlike
   `compile`'s packing), with each relative link made absolute against the tree's parent, where the tree's project file
   would lie. `tBLaunch.json` includes are packed as `compile` packs them, and remembered as such. Any refusal, impexp's
   or the includes', is exit 2 before any window exists.
3. **The IDE** opens the temporary project as it opens `<project>` now (the project's own variant included), with
   `--no-update-recent-files` given to the page, so no recent entry names the work folder.
4. **The export runs after every save**, on the relay's event of fs `SaveProject` answered with code 1 for the
   temporary project's path, and once more when the IDE ends. Each export:
   - exports the saved project with impexp into `<work>\staged\` (emptied first);
   - **writes into the tree only what changed**: a staged file whose bytes equal the tree's file, once the tree's file is
     taken through `ToCrlf`, is not written. A changed file is written with the endings the tree's file had (all LF stays
     LF; Decided, 3). A new file is written with CRLF;
   - **deletes only what it packed**: a file packed from the tree that the project no longer has is deleted;
   - **never touches anything else**: `.git`, `tBLaunch.json`, `.links` (unless the set of links changed; Decided, 4),
     and every file that was never packed;
   - **does not write the files of includes**: an included file the IDE changed is reported, in the log and in the end
     message, with the staged copy's path (Decided, 2);
   - **refuses on an outside change**: if any file it would write or delete is not, on disk, what `state.json` last
     recorded (a change by an editor, git or another tool since the import or the last export), it writes nothing into
     the tree. The export stays in `<work>\conflict-<n>\`, the log and a box (for a person; none for a tool) say so, and
     no later save of the run is written into the tree. The run ends with exit 9.
   - After a write, `state.json` records the new hashes.
5. **The end.** After the last export, the work folder is removed when every export went into the tree. Otherwise it is
   kept and named on standard error. A work folder left by a run that ended without its last export (tblaunch killed,
   the machine off) is found by the next `ide <folder>` on the tree: when its project is newer than its last export, the
   run is refused, exit 2, naming the folder, so that the saved work is not overwritten by a fresh import.
6. **What does not follow the tree**: a Save As to another path (the relay sees `SaveProjectAs`), and another project
   opened in the same IDE. Both are logged; the tree gets the exports made until then.

**Refused with a tree** (exit 2, before any window): `--no-relay` (the export needs the relay's save events),
`--buildAndExit32/64` (it builds and exits; `build <folder>` does that already).

**Under `--script` and `--control`** the tree is not written unless `--export` is given (Decided, 5); exports still
go into `<work>\staged\`, so a script can read what would have been written.

**Exit codes added to `ide`**: 9, the tree was not written back (an outside change, a failed export, an include
changed), with the reason on standard error. It is given only when the run would otherwise have given 0.

**What a person sees**: the IDE's title and its file dialogs show the work folder's path. That is not hidden.

## Decided (the owner, 2026-12-26)

1. **A tree is the exported folder**, the one that holds `Settings`, which `compile`, `build` and `run` already take. No
   folder of sources without `Settings`. The usage text and 2.3's heading are to say so plainly (step 4).
2. **An include changed in the IDE is reported, not written**: the log and the end message name it with the staged
   copy's path, and the run ends with exit 9. Nothing outside the tree is written (an IDE session on tblaunch's own
   tree would otherwise write `impexp` and `broker` into the documentation repository).
3. **A changed file keeps the tree's line endings**: a file that was all LF stays LF. A new file is CRLF.
4. **`.links` is rewritten only when the set of links changed**, each unchanged line kept as it was, so relative paths
   stay relative.
5. **Under `--script` and `--control` the tree is written only with `--export`**, so that a test cannot write into a
   checkout. With `--export` it is written as for a person.

## The work, in steps

1. **Measure first** (a job, `ide-tree-facts`): done, "Measured" above. Its probe, the `ev` line for `SaveProject`'s
   reply, stays as the hook step 3 builds on.
2. **`Sources/Ide/IdeTree.twin`**: the work folder, the lock, the import, the staged export and the write-back, on
   impexp's `ImportProject` and `ExportProject` unchanged (they are the documentation repository's code).
3. **The hook in the relay's events** for `SaveProject` and `SaveProjectAs`, and the end in `IdeCmd`.
4. **CONTRACT.md section 2.8** and the usage text; `ide-refusals.mjs` gets the new refusals. The usage text's verb list
   says `run <project>` as the others do, and the note under it says that a project folder, a tree, is taken by
   `compile`, `build`, `run` and `ide` alike; 2.3's heading becomes `run <project>`. `tblaunch --help`'s text changes, nothing else.
5. **The job `ide-tree`**, on a private desktop through `--script --export`, `--no-save`: an unchanged save writes nothing;
   an edit writes that one file; a new file and a deleted one; an LF tree stays LF; a link stays a link; an include
   changed is reported and exit 9; an outside change is refused and exit 9, the tree as it was; a second `ide` on the
   tree is refused; a work folder left with unexported saves is refused.

## Done when

The job `ide-tree` passes, under `system-load` as well, `landing` passes with the new refusals, and an IDE session on a
real tree (the owner's) leaves `git status` empty after a save with no change.

Where it stands (2026-12-27): `ide-tree` 15 of 15 with a file added and one deleted and a Save As among its cases
(NOTES.md, "`ide <folder>`: a file added and one deleted, and a Save As"). Left: the owner's tree, and a box for a person
when the tree is not written back (standard error only today), which is put to the owner first.
