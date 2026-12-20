# Contract 49, a draft: a project dropped on the IDE window opens

**Asked for by the owner, and approved as proposed (2026-12-20).** The shipped IDE does not do it: a dropped
file ends in the browser's download box there (the owner). `tblaunch ide` refuses it and logs `new window refused: file:///...`.

## What was measured

`jobs/drop-probe.job.json` (`20261220-170815-65324-8220`, BETA 1063, the installed 48.0, win32 and win64), with DevTools drags of
files over the Project Explorer, the menu bar, the toolbar and the window's top left corner:

- **Every drop reaches the host**, as a new window the browser asks for, with the file's whole path as a `file:///` address
  (`WebView_NewWindowRequested`), whether or not the page sees the drag. The IDE's page stays, and nothing is downloaded.
- **Not measured:** a drop on an open code file (the code editor was hidden), where the editor may take the drop itself; several
  files at once; a drag by a person with the mouse, from Explorer.

The page's own `openProject()` (File > Open Project) asks the host for a path (`OpenProject`), closes the open project, asking
first whether to save it, and loads the new one, a `.vbp` by its import.

## Proposed

1. **A `.twinproj`, `.vbp` or `.twinpack` file dropped anywhere on the IDE's page opens as File > Open Project opens it**, with
   the dropped file as the one chosen and no file dialog. The extension is read in any case. With unsaved changes the page asks
   as it always does, and Cancel keeps the open project.
2. **Any other file does nothing**, as now, and the log says so.
3. **Several files at once:** the first project file among them opens; the rest are ignored.
4. **The code editor too:** a small script in the page keeps a drag of files from the page's own code, so that the editor does
   not put the file's path or text into the code. Drags inside the page (tabs, panels, rows) are not touched.
5. **Not the WEBPAGE panel**, which shows a site in a browser of its own: a file dropped there is the site's.
6. No option, no new exit code, and nothing in the JSON. Contract 49 and version 49.0, since a tool that drops a file sees another
   result than before.

## How

`WebView_NewWindowRequested` takes a `file:///` address with one of the three extensions: the path is kept as the answer to the
next `OpenProject`, and the page's `openProject()` is called. `HostApp.OpenProject` gives that answer once, in place of the dialog.

## Checks

A scenario of the webview-ide job on win32 and win64: each kind of file, upper-case extensions, a path with spaces, `%`, `#` and
letters outside ASCII, a text file, several files, a drop on an open code file, with unsaved changes (Save, Discard, Cancel),
and a tab dragged inside the page as before. Whether a `.twinpack` loads as a project this way is to be seen first. A drag
from Explorer is the owner's to try: a test's private desktop has no mouse.
