# A build of `ide <folder>` goes beside the folder

From decision 6 of [PLAN-build-model.md](PLAN-build-model.md); its own three decisions taken by the owner as recommended,
both on 2026-12-29. Built as contract 71 (NOTES.md, "Contract 71").

## The fault

`ide <folder>` opens a project file in a hidden work folder, `%LOCALAPPDATA%\tblaunch\trees\<key>`, so `${SourcePath}` is
that folder. The default `project.buildPath`, and a project with none, build into `<work>\Build\` (measured,
`jobs/build-facts.job.json`, `folder`). `IdeTree.TreeEnd` removes the work folder when the run wrote its saves back, and
the exe goes with it. A DLL that the build registered is then registered at a path that is gone. Seen on
70.0's code (`20261229-001905-21568-5b79`).

`tblaunch build <folder>` does not have this: it loads the folder as if it were `<parent>\<name>.twinproj` (CONTRACT.md,
section 2), so its `${SourcePath}` is the folder's parent. The folder's `.links` are read against the parent too.

## The design

**Only when the run writes back** (`writeBack`: a person's run, or `--export`), `TreeBegin` packs the project with
`${SourcePath}` in `project.buildPath` and `project.fusionBuildPath` replaced by the folder's parent, and with
`project.buildPath` added as `<parent>\Build\${ProjectName}_${Architecture}.${FileExtension}` when there is none. So the
exe is where `tblaunch build <folder>` puts it. `ExportNow` puts the settings back before anything is compared: a value
that still equals the one put in becomes the tree's own again, and an added key goes. A value the user changed is written
as it is. The edit is made in the text, not by writing the JSON out again, so a save with nothing changed still writes
nothing.

**Without write-back** (`--script`, `--control` or `--automation` without `--export`) nothing changes: the work folder is
not removed, so the exe survives, and a test writes nothing beside a checkout.

**`project.exportPath` is left alone.** The IDE empties that folder before it exports, and `${SourcePath}\${ProjectName}`
with the real parent can be the tree itself.

**A net for what is left:** at the end, a work folder that still holds a built file under `Build\` is kept, not removed,
and named on standard error; the exit code stays. This covers a `${SourcePath}` the user types into the settings during
the run, which means the work folder until the project is opened again.

## Rejected

- **The settings answered to push 243**, as `build --out` does: the page answers that push itself, from more than one
  place, and it keeps settings of its own to send there after a change in Project Settings. tblaunch would have to
  take over the page's part, and what is answered may reach the saved file, so it would need putting back all the same.
- **Moving the exe out at the end:** a registered DLL, and the console's Launch EXE and Open Folder links, would name the
  old path.
- **The project file beside the folder, not in a work folder:** it could overwrite a project file the user has there.

## Decisions

1. **Under `--automation --export`, does a build go beside the folder too?** Recommended: yes, as for a person. CONTRACT.md
   says now that nothing of the tree is written outside the profile and the folder: a build is then the exception, and
   it is said there.
2. **A package.** A TWINPACK keeps its build path in the settings of the built file, so the user's own path would be in a
   file they publish. Recommended: a project of type package is not changed, and the net above keeps its file.
   Or it is changed as the others are, and the path is in it.
3. **The Project Settings page shows the full path** in place of `${SourcePath}` during the run. Recommended: accepted, and
   said in CONTRACT.md. The folder's own `Settings` never has it.

## Facts

The second was measured by the cases below: the value comes back. The first and the third were not (NOTES.md).

1. Whether the compiler takes `${SourcePath}` in any case of its letters, and `project.fusionBuildPath` the same way.
2. The settings after a save with nothing changed, and after a change of another setting in Project Settings, which has the
   page write all of them: whether the value put in comes back byte for byte.
3. What a package's built file holds of `project.buildPath`.

## How it is checked

On the 71.0 sources `jobs/ide-tree.job.json` passed 26 of 26 (`20261229-004618-20136-4b49`).

New units in `jobs/ide-tree.job.json`, 32 and 64 bits:
- a build with `--export`: the exe is in `<parent>\Build\` after the run, and `Settings` is byte for byte the tree's; the
  same with no `project.buildPath`, and with one that has no `${SourcePath}`;
- another setting changed in the IDE: only that one changes in the tree;
- the build path changed in the IDE: written as typed;
- a clean removes the exe;
- a package, and a `${SourcePath}` typed during the run: the work folder kept, and named;
- without `--export`: nothing beside the folder.

The 15 cases there now pass as before, and `jobs/automation.job.json`'s `tree`.
