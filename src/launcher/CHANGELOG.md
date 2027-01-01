# tblaunch changelog

What changed for people and tools that use tblaunch, newest first.

A version is `<contract>.<n>`. The first part is the contract version, the number `tblaunch --version` prints
(`CONTRACT.md` describes each contract for tool authors). The second part counts the installs of tblaunch within
that contract: 9.0 is the first install of contract 9, 9.1 the next. Versions before 9.0 were numbered later, from
the record of each install.

## 89.0 (contract 89), 2027-01-01

### Added

- `ide --automation`: the IDE copies and pastes on a clipboard of its own, and the user's is neither read nor changed. A client reads it by `clipboard.get` and writes it by `clipboard.set`.
  `configure`'s `clipboard: "system"`, or `ide.setClipboard`, gives the IDE the user's clipboard, as before.
- `ide --automation`: a client is told of each link that the IDE would open, by `shell.requested`. With `shell: "run"`, in `configure` or by `ide.setShell`, the link opens in the user's browser.
  `test.openLink` has the IDE open a link.

### Changed

- `ide --automation`: **a client that reads or writes the user's clipboard around what it has the IDE do** has to ask for `clipboard: "system"` now.
- `ide --automation`: while the clipboard is the IDE's own, a page in a frame and a site in the WEBPAGE panel can neither copy nor paste.

## 88.0 (contract 88), 2027-01-01

### Added

- `ide --automation`: a control that says what it is by an attribute (`role`, `aria-*`, `tabindex`, `title`) is an element, with its states, `pressed` among them: a row, a list or a group that an add-in makes, and the lists and rows of the Object Browser.
- `ide --automation`: an element's tooltip is its property `tooltip`.
- `ide --automation`: an add-in's menu entry tells whether it is ticked, by `checked`.

### Fixed

- `ide --automation`: a greyed button of a box, as Apply Changes before anything has changed, is not `enabled` in `dialog.list`, and `dialog.answer` with it is refused as `disabled`. It was answered as done, and nothing happened.
- `ide --automation`: the ticks under Enabled Libraries, in Project Settings > References, are check boxes, as those of the other libraries are.
- `ide --automation`: `test.holdResponse` holds the compiler's answers on the channel `language`.
- `ide --automation`: `element.click` and `element.hover` scroll first to a control that is partly hidden and covered at its centre.

### Changed

- `ide --automation`: some of the ids that tblaunch makes up by counting (`.../label[16]`) are others than before, in Project Settings, the Object Browser and an add-in's tool windows.
- `ide --automation` is built with tbIDEAutomation 0.59.2.

## 87.0 (contract 87), 2027-01-01

### Added

- `ide --automation`: a client can ask the compiler about a place in any code file of the project, open or not: what a name is, by `language.hover`; where it is declared, by `language.definition`; what can be written there, by `language.completion`;
  and the signatures of the call, by `language.signatureHelp`. Each is answered for the text as it stands, edits included.
- `ide --automation`: `language.pending` tells how many of the IDE's requests the compiler has not answered yet.

## 86.0 (contract 86), 2027-01-01

### Added

- `ide --automation`: a client can read how the IDE's panels and the add-ins' tool windows are laid out, by `layout.get` and `toolWindow.list`, and is told when it changes, by `layout.changed`.
- `ide --automation`: a client can show, close, float and dock a panel, use a saved layout or the default one, and show and hide a tool window, by `layout.show`, `layout.hide`, `layout.float`, `layout.dock`, `layout.set`, `layout.reset`,
  `toolWindow.show` and `toolWindow.hide`. What the IDE cannot do is refused at once, with the reason.
- `ide --automation`: a client can fill a box that asks for one text, as the one that asks for a layout's name, by `dialog.setField`.

### Changed

- `ide --automation` is built with tbIDEAutomation 0.58.0.

## 85.0 (contract 85), 2027-01-01

### Added

- `ide --automation`: a client can read the hover, the completion list and the signature help that the editor shows, and the add-ins' widgets in it, by `editor.widgets`.
- `ide --automation`: a client can read what each line of the open file is marked with, by `editor.decorations`: its breakpoint, its bookmark, its error or warning, whether it is folded away, and whether `#If` leaves it out.
- `ide --automation`: a client can run a command of the editor's own, or an add-in's, by `editor.command`.
- `ide --automation`: the links above a procedure (CodeLens, such as `run Module1.Main`), the links in a hover, and what an add-in draws in the editor are among the controls that `element.find` finds and `element.click` presses.

### Changed

- `ide --automation` is built with tbIDEAutomation 0.56.0.

## 84.0 (contract 84), 2027-01-01

### Added

- `ide --automation`: a client can open a file at a line, read its text, set the cursor and the selection, edit it and go back to an earlier version, by `editor.open`, `editor.text`, `editor.setCursor`, `editor.setSelection`,
  `editor.replace`, `editor.setText` and `editor.undoTo`. An edit is answered once the compiler has it.
- `ide --automation`: a client can list the editor's tabs, and switch to or close one, by `editor.tabs`, `editor.selectTab` and `editor.closeTab`; and find a text, scroll to a line and learn where a place is drawn, by `editor.find`,
  `editor.revealLine` and `editor.positionRect`.
- `ide --automation`: the box in which a variable's value, a watch or a file's name is edited is among the elements, and the code editor says when its file is read-only.

### Changed

- `ide --automation` is built with tbIDEAutomation 0.55.0.

### Fixed

- `ide --automation`: `wait.idle` for `editor` no longer waits for ever after fast typing in a file of thousands of lines.

## 83.0 (contract 83), 2026-12-31

### Added

- `ide --automation`: a client can read the menu bar and every open menu, by `menu.bar` and `menu.items`, and choose an item by its path, as `["File", "Open Project..."]`, by `menu.invoke`. `menu.open` and `menu.close` open and close them, and
  `menu.changed` tells of each change.
- `ide --automation`: Quick Find's boxes, buttons and toggles are among the controls that `element.find` finds.
- `ide --automation`: a menu's item says which command it runs.

### Changed

- `ide --automation`: `command.list` and `command.get` give the name that the IDE's menus have for a command. Before, they gave its id again. A command in no menu still has its id.
- `ide --automation` is built with tbIDEAutomation 0.53.0.

### Fixed

- `ide --automation`: an item that is off in a menu is no longer said to be enabled by `element.find`.

## 82.0 (contract 82), 2026-12-31

### Changed

- `ide --automation` is built with tbIDEAutomation 0.52.0, and speaks protocol 1.11.

### Fixed

- `ide --automation`: the handle that `dialog.list` gives for one of the IDE's boxes is its element's, so a client can look for controls inside the box with it. Before, it named another element.
- `ide --automation`: the ticks on Project Settings' References page are check boxes that say whether they are ticked. Before, they were panels with no state.
- `ide --automation`: the first look at a page with thousands of controls, as the References page, no longer takes seconds: 0.5 s where it took 6.

## 81.0 (contract 81), 2026-12-31

### Added

- `ide --automation`: a client can press, move, drag and turn the wheel with the mouse, by `input.pointer` and `input.drag`, and type and use shortcuts, by `input.text` and
  `input.key`. The window can be on a desktop nobody sees, or minimized.
- `ide --automation`: a client can click a control it names, by `element.click`: tblaunch waits for the control, scrolls it into view when it has to, and says what the
  press landed on, or what covers the control. `element.hover` and `element.scrollIntoView` do the first parts alone, and `input.lastPress` tells of the last press.
- `ide --automation`: tabs, files and panels can be dragged and dropped, and in the middle of a drag `element.find` says what a drop would land on.

### Changed

- `ide --automation`: `dialog.answer` with a button presses it with the mouse, and is answered once it has.
- `ide --automation` is built with tbIDEAutomation 0.51.0, and speaks protocol 1.10.

## 80.0 (contract 80), 2026-12-31

### Added

- `ide --automation`: a client can find the IDE's controls and read them: `element.find` by role, name, text, id or the command a control runs,
  `element.describe`, `element.bounds` and the whole of them by `element.tree`. The controls of an add-in's tool window are among them.
- `ide --automation`: a client can ask what is at a point of the window, by `element.hitTest`, and for the rows of a tree, a list or a drop-down, by `element.items`.
- `ide --automation`: a client can wait for a control to come, to show or to go, by `element.wait`, and is told of each that has gone, by `element.destroyed`.

### Changed

- `ide --automation` is built with tbIDEAutomation 0.50.0, and speaks protocol 1.9.

### Fixed

- `ide --automation`: a box that the IDE shows while the project of the command line loads can be answered. Before, the answer waited for `ready`, which waited for the box.
- `ide --log`: writing the log no longer slows the IDE where an antivirus looks at each file as it is closed. A program that printed 20,000 lines took more than
  40 seconds with a log there, and takes about one.

## 79.0 (contract 79), 2026-12-31

### Added

- `ide --automation`: a client can follow a program in the debugger: whether it runs or is paused, where and why, and its call stack, by
  `debugger.get`, `debugger.changed` and `debugger.stopped`, which comes at every breakpoint, step, break, `Stop` statement and run-time error.
- `ide --automation`: a client can read the panel the IDE shows at a run-time error and press its buttons, by `debugger.get` and
  `debugger.errorPanel.press`.
- `ide --automation`: a client can list, set and clear breakpoints in any source file of the project, open or not, by `debugger.breakpoints`,
  `debugger.setBreakpoint`, `debugger.clearBreakpoint` and `debugger.clearBreakpoints`.
- `ide --automation`: `wait.idle` holds for `debugger` and `editor`, and so for `all`.

### Changed

- `ide --automation`: **the reason `console.execute` gives for a pause** is `stop` at a `Stop` statement, and `step` or `break` where that is so. Before, each
  was `breakpoint`.
- `ide --automation` is built with tbIDEAutomation 0.47.0, and speaks protocol 1.6.

### Fixed

- `ide --automation`: a line run by `console.execute` while paused that ends the program is answered now. Before, it never was, and every later action
  was refused as busy.

## 78.0 (contract 78), 2026-12-30

### Added

- `ide --automation`: a client can read and answer the IDE's own boxes: `dialog.list`, `dialog.wait`, `dialog.answer` with a button's
  caption, and `dialog.close`. The messages at the edge of the window are there too, by `notification.list`, `notification.press`
  and `notification.dismiss`. The fields of a dialog are not given.
- `ide --automation`: a client can answer the IDE's file pickers with a path, when one comes or before it, by `dialog.queueAnswer`. The IDE goes on
  working while a picker waits.
- `ide --automation`: a client can list the IDE's commands with their keys and whether each is enabled, and run one, by `command.list`,
  `command.get` and `command.execute`. A command's caption is its id for now.

### Changed

- `ide --automation`: **a file picker waits for the client**, and is cancelled after 60 s without an answer. Before, each was cancelled at once. A client
  that makes the IDE ask for a file now has to answer it.
- `ide --automation`: **`project.close` without `discard`, and `project.open`, over unsaved changes show the IDE's save prompt**, which the client answers with
  "Save", "Discard Changes" or "Cancel". Before, both were refused. A client that does not answer gets a timeout, with the box still up.
- `ide --automation` is built with tbIDEAutomation 0.43.0.

### Fixed

- `ide --automation` without `--answer-dialogs`: an `alert` of the IDE's page, which it uses for its own internal errors, no longer stops the page. It is
  accepted, and the client is told its text.
- `ide --automation`: after a Save As, `project.saved` could name the old file. Now it names the new one.

## 77.0 (contract 77), 2026-12-30

### Added

- `ide --automation`: a client can hold a project before it opens. With `projectOpens: "hold"` in `configure`, or by
  `ide.setProjectOpens` later, each open of a project file or folder waits, the command line's included, until the client
  sends `project.proceed` or `project.cancel`. A sample, a template, a `.vbp` and an imported folder are not held.

### Fixed

- `ide --automation` with a project that cannot be loaded: `ready` never came, and the IDE's box stayed up. Now the box is not
  shown and `ready` comes with no project.

## 76.0 (contract 76), 2026-12-30

### Added

- `ide --automation`: a client can run a project's test cases one at a time. `debugger.evaluate` with context `test` runs a
  `[TestCase]` Sub and answers whether it passed, the error and its line when it failed, or why it did not run. A case that
  never ends is ended by `compiler.restart`.
- `ide --automation`: each add-in `compiler.get` lists names the `--addins` folder it came from, when one folder is given.

### Changed

- `ide --automation` is built with tbIDEAutomation 0.42.1. Its `hello` gives protocol 1.4, where before it gave 1.3.

### Fixed

- `ide --automation`: after the compiler crashed or was restarted during a `console.execute`, every later action was
  answered `busy`. The run is now answered `compilerDown`, and the next action goes on.

## 75.0 (contract 75), 2026-12-29

### Changed

- BETA 1067 is a checked beta: a run on it no longer notes that this tblaunch was not checked against it.

### Fixed

- `ide` on BETA 1067: the IDE's window is enabled again when a new compiler has loaded the project, as in the shipped IDE.

## 74.0 (contract 74), 2026-12-29

### Added

- `ide --automation`: a client can open, close and save a project. `project.open` opens a project file or an exported project
  folder; `project.close` closes it, its unsaved changes dropped or saved as `discard` says; `project.saveAll` answers once
  the project is on disk. Unsaved changes are never dropped unasked, and a failure is answered with its reason, no box left
  on the screen.

### Changed

- `ide --automation --export` needs no project folder on the command line, and writes back every folder the client opens.
- `ide --automation`: a project folder is let go when its project is closed, not at the end of the run, so another tblaunch
  can open it then.

### Fixed

- `ide --automation --no-update-recent-files`: opening a project with other DEP or large address settings than the last one's
  could be told as an open, a close and an open again. It is one open, and the project is loaded once.

## 73.0 (contract 73), 2026-12-29

### Added

- `ide --automation`: a client can read the project. `project.get` gives its path, its id, whether it is loaded and whether
  it has unsaved changes; `project.files` the Project Explorer's whole tree, kept current as files are made, moved and
  deleted; `project.readFile` a file as the IDE holds it, unsaved edits included; `project.settings` the project's Settings.
- `ide --automation`: `project.opening`, `project.opened`, `project.closed`, `project.saved` and `project.dirtyChanged` tell
  of each open, close and save, and of the first unsaved change. Opening, closing and saving by request are not served yet.

### Fixed

- `ide --automation`: `ide.get` went on naming the command line's project after it was closed or another was opened. It
  names the one that is open.
- `ide --automation`: `problems.get` kept a closed project's problems until another compiler started.

### Changed

- Built with tbIDEAutomation 0.38.0.

## 72.0 (contract 72), 2026-12-29

### Added

- `ide --automation`: a client can build. `build.start` starts a build or a clean as the IDE's own button does,
  `build.started` and `build.ended` tell of every build with its verdict, its file and its log, and `build.get` gives the
  last one with its times. The verdict is `tblaunch build`'s.
- `ide --automation`: `run.started` and `run.ended` tell of a `[RunAfterBuild]` procedure's run and of a program started
  with F5 or F6.
- `ide --automation`: `wait.idle` waits for `licence` (the licence is validated) and `unlocked` (no dialog, menu or
  progress box holds the IDE). A client waits for both, and for `compiler`, before its first build.

### Fixed

- `ide --automation`: after a restart, `compiler.get` listed the last compiler's add-ins until the new one had reported
  its own. The list is now empty until then.

### Changed

- Built with tbIDEAutomation 0.37.0.

## 71.0 (contract 71), 2026-12-29

### Fixed

- `ide <folder>`: with the default build path a build went into tblaunch's own work folder and was deleted when the IDE
  closed. It now goes into `Build\` beside the folder, where `tblaunch build <folder>` puts it. Project Settings shows
  the full path during the run; the folder's `Settings` file keeps its own. A package still builds into the work folder.
- `ide --automation`: `console.execute` on a busy machine could enter an empty line, or none, and not answer. Enter is
  now pressed once the console has the text.
- `ide --automation`: `problems.setFilters` sent just after a project's first compile could be answered and then undone
  when the IDE put back the project's saved state. It now waits for that, and is answered after it.

### Changed

- `ide <folder>`: a work folder that holds a build when the IDE closes is kept, and standard error says where the build
  is.

## 70.0 (contract 70), 2026-12-28

### Added

- `ide --automation`: the console model. `console.lines`, `console.clear`, `console.execute`,
  `console.setTimestamps`, `console.wait`, and the events `console.line`, `console.appended` and `console.cleared`,
  from the DEBUG CONSOLE as the page shows it. `console.execute` answers at the run's end or its first pause, with
  `paused` and `reason`. `console.input` is not served yet.

### Changed

- `ide --automation`: `hello` says protocol 1.3. Built with tbIDEAutomation 0.35.0.
- `ide --automation`: the page's second clear of the console as the first project opens (BETA 1042 to 1064) is
  undone, so an add-in's lines from its load stay.

## 69.0 (contract 69), 2026-12-28

### Added

- `ide --automation`: `compiler.get` has `addinsRoots`, every `--addins` folder in the order given (`[]` without
  `--addins`). `addinsRoot` is as before.

### Changed

- `ide --automation`: `hello` says protocol 1.2. Built with tbIDEAutomation 0.34.0; `hello` lists the same names.

## 68.0 (contract 68), 2026-12-28

### Changed

- `ide <folder> --automation`: the folder's work folder is in the profile, `<profile>\tblaunch\trees\<key>`, where
  before it was `%LOCALAPPDATA%\tblaunch\trees\<key>`. `ready` and `ide.get` name the folder given, where before they
  named the packed project file. `ide <folder>` without `--automation` is as before.
- Two runs on one project folder exclude each other whatever their work folders (a named mutex): a second is refused
  as before.

### Fixed

- `ide <folder>` removes its work folder, `staged` and `conflict` without following a junction, as 67.0 already did
  for its other work folders.

## 67.0 (contract 67), 2026-12-28

### Added

- `ide --automation ... --addins <dir>`, repeatable: the compilers load the add-ins in each folder's `win32\` or `win64\`,
  for their arch, and no others, for every compiler the page starts (after a restart, a crash or a change of target
  too). The folders are used where they are. A folder that does not exist, a file, the same folder twice, or `--addins`
  without `--automation` is refused (exit 2).

### Changed

- `ide --automation` without `--addins` loads no add-in, where before the compilers loaded the install's and the
  user's (`%APPDATA%\twinBASIC\addins`). `ide` without `--automation` loads them as before.
- `ide --automation`: `compiler.get`'s `addinsRoot` is the first `--addins` folder's `win32` or `win64`, empty without
  `--addins`; `addins` lists the add-ins once they have loaded.
- What tblaunch removes (its work folders), it removes without following a junction.

## 66.0 (contract 66), 2026-12-28

### Changed

- `build --out`, `run --out` and `serve`'s `open` with an out folder make every missing folder of the path, where before
  only the last one was made and a path whose parent was missing was refused.
- `ide --automation`: `compiler.crashed`'s `restarts` is the number of crashes the IDE counts towards Safe Mode, by its
  own rule (on BETA 1064 each crash counts for 60 s). A crash more than 60 s after the last gives 1, where before it
  gave the next number. Built with tbIDEAutomation 0.33.0; `hello` lists the same names.

## 65.0 (contract 65), 2026-12-28

### Changed

- `ide --automation` is built with tbIDEAutomation 0.32.0. Its `hello` gives protocol 1.1, where before it gave 1.0, and
  lists the same names as before.

## 64.0 (contract 64), 2026-12-28

### Changed

- `ide --automation` is built with tbIDEAutomation 0.31.0. Its `hello` lists the same names as before.
  `test.holdResponse` on the `formImage` or `liveBackup` channel is answered refused, where before it was invalidParams,
  and its `count` has no upper limit. `configure` refuses a `substitutions` or `forbidden` pattern meant as a regular
  expression that does not compile.

## 63.0 (contract 63), 2026-12-27

### Added

- `ide --automation` serves the compiler model: `problems.get` (the Problems panel's rows, counts and filters) and
  `problems.setFilters`; `compiler.restart` and `compiler.setTarget`, each answered once the new compiler has compiled
  the project; the events `compiler.services`, `compiler.licence`, `compiler.restarted`, `compiler.crashed` and
  `compiler.safeMode`; and `test.killCompiler`, which ends the compiler as a crash would.

### Changed

- `compiler.get`'s services, licence and add-ins are the IDE's own: its services and licence badges (only the edition,
  never the key), and the add-ins the compiler reports. A Safe Mode compiler's services now read `operational` once
  its connections are open, as the IDE's badge says; before, `unavailable`.

## 62.0 (contract 62), 2026-12-27

### Changed

- `ide --automation` is built with tbIDEAutomation 0.25.0. Its `hello` lists the same names as before.
  `configure {projectOpens: "hold"}` is answered unsupported. Before, `configure` took the member and left it out of
  `applied`. `ide.get` gives `version`, which grows each time the IDE's view changes.

## 61.0 (contract 61), 2026-12-27

### Added

- `ide --automation` follows the IDE's compiler through tbIDEAutomation's compiler link: `compile.started` and
  `compile.ended` for each compile, with its problems; `compiler.get`; the tap of the compiler's requests and answers
  (`compiler.request`, `compiler.response`, `compiler.tapDetail`); and `test.holdResponse` and `test.releaseResponses`,
  which keep the compiler's answers from the IDE until released. `wait.idle` holds for `compiler`.

## 60.2 (contract 60), 2026-12-27

### Changed

- `ide --automation` is built with tbIDEAutomation 0.17.0. Its `hello` no longer lists `clipboard.private`, which
  tblaunch's IDE does not honour (its copy and paste go through the WebView2): `configure {clipboard: "private"}` and
  `ide.setClipboard {clipboard: "private"}` are answered unsupported, and the default clipboard is `system`.
- From the library's 0.16.0: a line that is not a JSON object, or is over 64 MB, is answered `badLine` before the
  connection closes; an `id` of null is `invalidParams`; menu paths ignore case and `&`; `wait.idle` and `wait.change`
  take `except`, and the caret has the role `caret`.

## 60.1 (contract 60), 2026-12-27

### Fixed

- `ide <folder>` removes its work folder (`%LOCALAPPDATA%\tblaunch\trees\<key>`) at the end after a Save As too, as it
  does when every save was written back. Before, a Save As left the folder behind and did not name it.

## 60.0 (contract 60), 2026-12-27

### Added

- `ide --automation`'s `configure` takes `registry`: the IDE's settings are read from and written into the client's
  registry tree, and the real registry is not written. `registry.read`, `registry.write` and `registry.changed` are served.
  The licence key is still read from the real registry.
- `configure` takes `window`: the client area's size and the window's state, given before the window is shown. With
  `scale` it is not listed in `applied`, since tblaunch lays out for the monitor's scale.
- `wait.idle` holds for `io` as well as `ui`.

### Changed

- With a project on the command line, `ready` now also waits for the project to be loaded and its file tree read. A
  project whose compiler cannot be started ends the run before `ready`, with exit 3. A project with `--automation`
  needs the relay, so `--no-relay` is refused with it.
- A mistake in a command line that names a good `--automation` pipe is also told to the client: the pipe is made, and the
  client gets `hello` and then `exiting {code: 2, why: "commandLine", message}`. The exit is still 2, with the message
  on standard error.
- The IDE automation library compiled in is tbIDEAutomation 0.15.0, where 59.0 had 0.14.0.

## 59.0 (contract 59), 2026-12-27

### Added

- `tblaunch ide --automation <name> --profile <dir>` serves the IDE automation protocol (tbIDEAutomation's SPEC.md) on
  the named pipe `\\.\pipe\<name>`. This first version serves the protocol's lifecycle: `hello` when the client
  connects, the client's `configure` (no window exists before it is answered), `ready` once the IDE's page has loaded,
  `quit`, and `exiting` as the last line. `--profile` holds the WebView2's data, and the IDE's state reads as a fresh
  install's and is never written. `--control` is unchanged, and the two are not used together. When the run ends, the
  WebView2's processes end before tblaunch does, so a client may remove the profile as soon as it has the exit code.

### Changed

- The IDE automation library compiled in is tbIDEAutomation 0.14.0, where 58.4 had 0.6.0.

## 58.4 (contract 58), 2026-12-26

### Fixed

- A `build` whose compiler went away after the exe was written, for example while the project's `[RunAfterBuild]`
  procedure ran, ended with exit 0 and said nothing. The exit is still 0, since the file was written, and a note now
  says so: "the build wrote <file>, then the debugger connection closed (code ...; the compiler exited with code N; ...)
  during the build: the compiler went away".

## 58.3 (contract 58), 2026-12-26

### Changed

- The IDE automation library compiled in is tbIDEAutomation 0.6.0, where 58.2 had 0.5.0. Its module members are now
  reached only by their module's name, so none of them can clash with a name of tblaunch's. Nothing in tblaunch calls
  it yet, and tblaunch does what 58.2 did.

## 58.2 (contract 58), 2026-12-26

### Added

- The IDE automation library, tbIDEAutomation 0.5.0, is compiled into tblaunch from the submodule
  `modules/tbIDEAutomation`. Nothing uses it yet, and tblaunch does what 58.1 did. A checkout fetches the library with
  `git submodule update --init modules/tbIDEAutomation`, and `build.mjs` refuses to build when it is missing or at
  another version than tblaunch is written against.

## 58.1 (contract 58), 2026-12-26

### Added

- The relay of `tblaunch ide` can hold a whole compiler message back from the page until it is released, while what
  the compiler sends after it goes on; what it holds is dropped when the connection closes. Nothing asks it to yet:
  it is there for the IDE automation library's compiler feed, and with nothing asking, every byte goes as in 58.0.
- `relayholdtest`, a test aid that checks the hold with stand-ins for the page and the compiler.

## 58.0 (contract 58), 2026-12-26

### Added

- `ide <folder>`: the IDE on an exported project folder (the folder that holds `Settings`), as `compile`, `build` and
  `run` already take one. tblaunch packs the folder into a project file of its own, under
  `%LOCALAPPDATA%\tblaunch\trees`, opens it, and writes each save back into the folder: only the files that changed,
  each with the line endings it had, and a file deleted only when it came from the folder. Linked files (`.links`) stay
  links, and files that `tBLaunch.json` includes are never written.
- If something else changes the folder while the IDE has it open, nothing is written: the IDE's project is kept in the
  work folder, and the run ends with exit 9, saying which files. A second `ide` on the same folder is refused, and so is
  one after a run that ended before it could write a save back, so that no saved work is lost.
- `--export`: with `--script` or `--control` a folder is written back only when it is given, so that a test does not
  write into a checkout.

### Changed

- The usage text says `run <project>`, as the other verbs do, and that `compile`, `build`, `run` and `ide` all take a
  project folder; it said `run <tree|project>`, which read as if only `run` did.

## 57.1 (contract 57), 2026-12-24

### Fixed

- `ide`: the code editor no longer loses its folding arrows when a breakpoint is set soon after a file is opened. The
  IDE could ask the compiler for the file's folding ranges just before telling it of the breakpoint, and the compiler
  never answers such a request, so the arrows stayed away until the file was edited. tblaunch now passes the request on
  after the change it waits for, or after 250 ms if none comes (not with `--no-relay`).
- Internal: the relay reads the page's messages on the compiler's language connection frame by frame; the rule that keeps
  a completion request from reaching the compiler in one read with its edit is unchanged.

## 57.0 (contract 57), 2026-12-23

### Changed

- `ide --control`: a program that opens the control pipe and closes it again without sending anything no longer ends
  the IDE. Before, tblaunch took the first program to open the pipe for its client, and ended with exit 1 when it left;
  a look at the pipe's path by another program (a test for its existence) was enough, and the tool that had started
  tblaunch then found no pipe. tblaunch now waits for the next client, within the 20 s a client has to connect.
- The `hello` line has a new member, `visitors`: how many such programs came before the client.

## 56.1 (contract 56), 2026-12-23

### Changed

- The messages about a refused connection name the port: the note of a later try that connected, and the failure after
  the last try.
- When a stage's limit ends while a refused connection is still being tried, the limit's message says which channel,
  which port and how many refusals. Before, it said only what was waited for.

## 56.0 (contract 56), 2026-12-23

### Changed

- `--stub` with a wrapper around the compiler (`cmd /c`, a debugger, `wsl.exe` for a compiler under WSL): tblaunch no
  longer judges the compiler by the wrapper's process. When the compiler reports another process id than the program
  that was started, the compile settles after 150 ms with no further diagnostics, and a note says so; the rules that
  end a compiler that spins or has frozen by its CPU time (R3, R5) are off for that run, and the limits end it.
  Before, a compile could settle while the compiler was still publishing, and a busy compiler could be ended as frozen.
  Nothing of this changes without `--stub`.
- A connection to the compiler that is refused because nothing listens on the port yet is tried again, for up to 10 s
  and within the stage's limit, where it failed at once with `connect failed (... Winsock error 10061)`. A compiler
  behind WSL can name a port before Windows can reach it. A note says when a later try connected.

## 55.1 (contract 55), 2026-12-23

### Changed

- Through `ide --control`, a `cdp` request with large `params` costs less: an 8 KB script given to `Runtime.evaluate`,
  written as page scripts are, costs about 0.6 ms more than over a DevTools port, where it cost about 1.3 ms more.
  `params` now goes to the page as the text the client sent, not written out again; the page gets the same value.

## 55.0 (contract 55), 2026-12-23

### Changed

- `tblaunch serve`: an `edit` of a linked file that cannot be read on disk is refused with the error `noText`. None of
  the request's edits is sent and the project stays open. Before, the answer was a result with exit 2 and the compiler
  was ended.

## 54.1 (contract 54), 2026-12-23

### Fixed

- `run --tests` of a project file finds the test cases of a linked file. Before, it read the link's path as the file's
  text, found no case there, and refused a project whose only cases were in linked files (exit 2).
- `build` and `run` of a project file see a `[CompilerOptions("+llvm")]` attribute in a linked file, so the LLVM cache
  server is made ready for the build, and `run` refuses such a project on a licence without LLVM, as for any other file.

## 54.0 (contract 54), 2026-12-23

### Added

- Linked files, which twinBASIC BETA 1064 added (a file a project holds as the path of a file on disk). `tblaunch export`
  writes a linked file's text in its place and lists the links in a file named `.links` at the top of the folder, and
  `tblaunch import` makes those files linked again. `import` exits 5 when a linked file on disk differs from the folder's copy
  of it, and both exit 4 when a linked file cannot be read.

### Changed

- `compile`, `build` and `run` of a project folder leave a `.links` at its top out of the project and pack the folder's
  own copies of the files it lists. Before, `.links` would have been packed as a file of the project.

## 53.0 (contract 53), 2026-12-22

### Changed

- BETA 1064 is a checked beta: a run on it no longer notes that this tblaunch was not checked against it.

## 52.2 (contract 52), 2026-12-22

### Changed

- Through `ide --control`, a request costs less the larger it is: an 8 KB script given to `Runtime.evaluate` costs about
  0.8 ms more than over a DevTools port, where it cost about 2 ms more. Results are unchanged.
- A script's `tb.page.captureScreenshot` uses the docs repo's current comparison code. Its answers are unchanged: the
  docs repo's new allowance for thin-line differences applies only to its own rules.

## 52.1 (contract 52), 2026-12-22

### Fixed

- Through `ide --control` on a busy machine, signature help and folding no longer come back for the text as it was
  before an edit.

## 52.0 (contract 52), 2026-12-21

### Added

- A script's `tb.page.captureScreenshot` takes `want`, a picture's PNG as base64: the captures stop as soon as one is
  that picture, or two in a row agree and are within its noise, so a picture that has not changed is taken at once.

### Changed

- The code that compares and settles captures is the docs repo's own, built into tblaunch, in place of tblaunch's
  copies of it. Captures with no `want` settle as before.

## 51.0 (contract 51), 2026-12-21

### Changed

- A compile may take 20 seconds before tblaunch ends it, where it was 10, as the docs repo's tools allow. A compile that is
  slow only because the machine is busy no longer fails. `--compile-timeout` still sets another limit.

## 50.0 (contract 50), 2026-12-21

### Added

- A tool that operates `tblaunch ide` over its named pipe can stop a protocol event it asked for, with the operation
  `unsubscribe`; a script can with `tb.unsubscribe(name)`. Stopping an event that was never asked for is no error.

## 49.1 (contract 49), 2026-12-21

Nothing changes for users: comments and notes only.

## 49.0 (contract 49), 2026-12-20

### Added

- `tblaunch ide` opens a project that you drop on its window: a `.twinproj`, `.vbp` or `.twinpack` file, as File > Open Project
  would. It asks first when the open project has unsaved changes. Other files are ignored, and a file dropped on the code
  editor no longer puts its name into the code.

### Fixed

- The window of `tblaunch ide` goes back to its earlier size when it is restored after being maximized. It often stayed as large as the
  screen.

## 48.0 (contract 48), 2026-12-20

### Added

- `tblaunch serve` keeps a project open in a compiler for a program that asks for it over standard input and output. The program
  can try text it has not saved and get the errors in a few hundredths of a second, build that text, run it, and call single
  procedures. Nothing is written to the project. `CONTRACT.md`, section 2.10, describes it for tool authors.

### Fixed

- `tblaunch build --help` said that a `[RunAfterBuild]` procedure is not waited for. It is, up to the build limit.

## 47.0 (contract 47), 2026-12-19

### Added

- A program can operate the IDE: `tblaunch ide --control <name>` takes requests over a named pipe that only your own
  programs can open, and sends back what happens in the IDE. No remote debugging port is needed. `CONTRACT.md`, section
  2.8, describes it for tool authors.

## 46.1 (contract 46), 2026-12-19

### Fixed

- `tblaunch ide` showed an empty code editor, with a line number 1, after it opened a project with no file open. The pane
  is blank again, as in the shipped IDE. It came with 46.0.

### Added

- The project holds its licence, `LICENCE.md` (MIT), and tblaunch's own source files start with a copyright notice.

## 46.0 (contract 46), 2026-12-19

### Faster

- `tblaunch ide` opens most projects about half a second sooner. A project that is not large address aware no longer
  starts a compiler that refuses it before the one that takes it.
- `tblaunch ide` no longer starts a program for each of your packages when it starts.

### Changed

- With `--script`, `--buildAndExit32` or `--buildAndExit64`, a file or folder dialog that nothing answers is cancelled,
  with a line in the log. Before, it was shown and the run waited for ever.

## 45.0 (contract 45), 2026-12-19

### Added

- The WEBPAGE panel works under `tblaunch ide`: the address box, Back, Forward, Refresh, the zoom and Use Mobile Mode.
  Two things differ from the shipped IDE. No site is loaded until you open the panel, where the shipped IDE loads the
  saved address at every start. And the browser's web security stays on in the panel. Its sign-ins are tblaunch's own, so
  a site asks you to sign in once more.

## 44.0 (contract 44), 2026-12-19

### Added

- `tblaunch ide` shows a message box when it cannot start, or cannot start a compiler. For a missing file of the
  twinBASIC install the box is the shipped IDE's, with the file's name. There is no box with `--script`,
  `--answer-dialogs`, `--buildAndExit32` or `--buildAndExit64`.
- The links of the IDE's Help menu, and its other web links, open in your browser.
- tblaunch can take the place of an install's `twinBASIC.exe`. A tblaunch whose file has that name is `tblaunch ide`
  on the install it lies in, with the same options and no log on standard output. Build it as a windowed program
  (the project setting *Is Console Application* off), or a console opens beside the IDE. Keep the shipped file.

### Changed

- `ide --buildAndExit32` and `--buildAndExit64` end with exit 1 when the compiler cannot be started. Before, they
  waited for ever.
- The message of a failed start is on standard error too.

### Fixed

- A start that failed saved a default window position over the IDE's own.
- `run` now and then reported a good build as failed ("the build started and reported nothing for 10 s", after a
  fraction of a second), on a busy machine. `build` could too, more rarely.

## 43.0 (contract 43), 2026-12-19

### Fixed

- The IDE's AI conversations work under `tblaunch ide`. Its page could not read answers from other sites; now the
  browser gets the same arguments as the shipped IDE's, which turn its web security off. Not with `--script`.
- With `--no-save`, a project keeps its state (open folders and tabs) when its compiler restarts after a crash. It is
  kept in memory for the run, and still not written.

## 42.0 (contract 42), 2026-12-18

### Added

- `tblaunch ide` takes `--no-save-ide-settings` and `--no-update-recent-files`, as `twinBASIC.exe` does, and gives them
  to the IDE's page. `--no-save-ide-settings` also does what `--no-save` does: no IDE state is written at all, where the
  shipped IDE still saves a few settings.

## 41.0 (contract 41), 2026-12-18

### Changed

- `ide --buildAndExit32` and `--buildAndExit64` no longer wait for ever when the build cannot succeed. The run ends
  and says why in one line on standard error:
  - exit 5: the build failed, or LLVM refused a procedure (even when an exe was written, as for `tblaunch build`);
  - exit 8: the compiler crashed repeatedly and the IDE went to Safe Mode, where nothing is built.
- Exit 0 still means that the IDE built the project. With `--no-relay`, a failed build is not noticed and the run waits
  as before; Safe Mode is.

### Added

- Test scripts (`ide --script`) get a `safeMode` event when the IDE goes to Safe Mode. Its `crashed` says whether a
  compiler crashed before it or somebody picked it.

## 40.0 (contract 40), 2026-12-18

### Changed

- BETA 1063 is a checked beta: a run on it no longer notes that this tblaunch was not checked against it.

## 39.0 (contract 39), 2026-12-14

### Changed

- A compiler that stops answering now fails within about 1.3 s, instead of waiting out the limit of the stage it is
  in (liveness rule R5). From the end of the setup on, tblaunch asks the compiler for its threads four times a second.
  A compiler that sends nothing for 1 s and uses almost no CPU time meanwhile is taken as frozen. The compile, the
  wait for the licence, the build and the run then end with the exit code their limit gives, and the message says
  so. A busy compiler (a long compile, a procedure that prints without end) uses CPU time and is left alone. The load
  and the setup keep their limits.
- `run --exe` ends an exe that has written 20,000 lines (liveness rule R8), instead of letting it print until the
  exe run limit (10 s). The result is exit 6, as at the limit. `exe.liveness` in `--json` and the message say so.
  Healthy programs print far less; one that prints without end reaches the cap in about 3 s.
- An LLVM build is now ended for silence only after 10 s with no progress report, not 2 s (liveness rule R7). A large
  package can go 3.5 s between reports on its first build, and 38.0 ended such builds although they were healthy.
  With the default build limit of 10 s, the limit now ends a stalled LLVM build first.
- `--liveness off` keeps the old waits for all three.

## 38.0 (contract 38), 2026-12-13

### Changed

- An LLVM build that stops reporting progress now fails 2 s after its last progress report (exit 5, liveness rule
  R7), instead of waiting out the build limit of 10 s. A healthy LLVM build reports every tenth of a second or so,
  on a busy machine too. `--liveness off` keeps the old wait.

## 37.0 (contract 37), 2026-12-13

### Changed

- `tblaunch ide --default-settings` now also leaves out the window's saved position and size, each project's saved
  state (open tabs, watches, console history) and the recent projects. Each reads as on a fresh install, and none is
  written. Without `--size` the window opens at 1280x880.

### Added

- With `--default-settings`, a script gives the page its own recent projects by setting `window.__tbRecents` (and
  `window.__tbVb6Recents` for VB6's), paths joined by `?`, as the docs repo's tools do for the shipped IDE.

## 36.0 (contract 36), 2026-12-13

### Fixed

- A project whose code is in VB6 module and class files (`.bas`, `.cls`), as a project imported from a `.vbp` is,
  now finishes its compile. Before, `compile`, `build` and `run` waited for `.twin` files only, so such a project
  with no `.twin` file ran into the compile limit (exit 3), and `tblaunch ide` never reported its compile as done.
- In a project with both kinds of file, the compile now also waits for the `.bas` and `.cls` files, and `sources`
  in `--json` lists them.

## 35.0 (contract 35), 2026-12-12

### Fixed

- `tblaunch ide`: importing a `.vbp` or `.twinproj` into the open project no longer moves the relay's events to the
  import dialog's own compiler. The events stay on the page's main compiler, so a script still hears when that
  compiler ends and when its next compile is done and settled. The import compiler's traffic is still logged, and
  its `compiler` event says `additional: true`.

## 34.0 (contract 34), 2026-12-12

### Changed

- A script's `tb.page.captureScreenshot` with `stable` no longer fails a page that only flickers by a capture's noise.
  When no two captures in a row are equal within 5.5 s, it takes the later of the last two that differ only by noise,
  and logs a line saying so. It still fails a page that changes by more than that. The noise rule is the documentation
  repository's own, so a script's pictures and that repository's screenshots are judged alike.

## 33.1 (contract 33), 2026-12-12

### Fixed

- `tblaunch ide` shows and keeps the IDE's recent projects again on BETA 1042 and later. The start page's Recent list
  was empty, and a project opened was not added to it.
- `tblaunch ide` decodes the requests that add-ins queue from BETA 1045 on: requests 45 and 46 are named and shown in
  their parts, and request 30 in its new layout.

## 33.0 (contract 33), 2026-12-12

### Changed

- `+llvm` asks for LLVM only in lower case, as the compiler reads it. A build or a run with `+LLVM` in its options,
  its project's settings or a `CompilerOptions` attribute is no longer refused on a Community or Personal licence:
  the compiler builds it with the default compiler.

### Fixed

- The compiler and the other programs tblaunch starts no longer inherit tblaunch's own output. A program that reads
  tblaunch's output to its end no longer waits for the last of them to end.

## 32.0 (contract 32), 2026-12-11

### Changed

- BETA 1055 is a checked beta: a run on it no longer notes that this tblaunch was not checked against it.
- With `--trace`, the trace says how the compiler's start went: how long Windows took to create its process, how long
  it took to report itself, and the CPU time it had used by then.

## 31.0 (contract 31), 2026-12-11

### Changed

- The compiler may take 20 s by default, not 10 s, to start and report itself (the `handshake` limit): on a busy machine
  a healthy one has taken over 10 s. A `--harness` file that gives `handshake` still decides.

## 30.0 (contract 30), 2026-12-11

### Fixed

- `tblaunch ide` no longer opens an empty window when Windows gives it a network port that browsers refuse to open
  (3659, 6000 or 6667, for example). It now takes another port. This could happen only on a machine whose range of
  automatic ports has been widened to start below 10081; Windows' own range starts at 49152.

## 29.0 (contract 29), 2026-12-10

### Added

- A compile that will never finish because the compiler is stuck in a loop now ends in about a second, not at the
  compile limit. tblaunch watches the CPU time the compiler uses: when it has used a second (more for a large
  project) since the compile last made progress, the compile ends with exit 3 and a message that says how much CPU
  it used, ending `(liveness rule R3)`. `--liveness off` turns this off.

## 28.0 (contract 28), 2026-12-09

### Fixed

- `tblaunch ide`: a script waiting for `compilerEnded` now gets it when a program ends its compiler and the IDE
  starts the next one at once. Before, the event was not sent when the next compiler started while some of the old
  one's connections were still open, and the script waited until its own limit.

## 27.0 (contract 27), 2026-12-09

### Fixed

- A compile no longer ends with exit 2, "the compiler's version was not read", when the compiler is late with its
  version. tblaunch now waits for it. It happened about once in 150 compiles on a busy machine; such a compile now
  takes up to 0.2 s longer.

## 26.0 (contract 26), 2026-12-09

### Fixed

- A compile no longer ends at its limit, with exit 3, when some of its files' diagnostics are read between the
  compiler's first two start messages. The two starts are now taken as one compile. It happened about once in a
  thousand compiles on a busy machine.

## 25.0 (contract 25), 2026-12-09

### Changed

- A compile is over when the compiler is idle and everything it sent has been read, not when 150 ms pass with
  nothing new: a busy machine can hold a compiler up longer than any fixed wait, and a quiet one no longer waits for
  nothing. A compile that is not over 10 s after its last file published ends as it is, with a note.
- `tblaunch ide`'s relay settles its compile rounds by the same rule. A `settled` event can now say `byQuiet: true`,
  when Windows gave no answer about the compiler and the old 150 ms rule was used.

## 24.0 (contract 24), 2026-12-09

### Changed

- The load stage (from the connection to the compiler until it has loaded the project and its packages) may take 20 s
  by default, not 10 s: on a busy machine it took over 5.8 s, against about 0.16 s on a quiet one. The docs repo's
  harness file says the same, so a `--harness` run is unchanged by this.

## 23.0 (contract 23), 2026-12-08

### Added

- `tblaunch ide --default-settings`: the IDE's own options, panel layouts, keyboard groups and the like read as a
  fresh install's, whatever the installed IDE saved, and none of them is written. The docs repo's tools give the
  shipped IDE the same settings, so a test can compare tblaunch's IDE with theirs. The licence and every other part of
  the IDE's state read as before.

## 22.0 (contract 22), 2026-12-07

### Changed

- BETA 1052 is a checked beta: a run on it no longer notes that this tblaunch was not checked against it.
- `run --tests`: a compile case that expected a row and found none on its line now says, as tbrun does, which path to
  name when the row is on that line of a file of the same name elsewhere, or else which rows the compiler did report.

## 21.0 (contract 21), 2026-12-07

### Changed

- `build` and `run` no longer register what they build. An ActiveX DLL or control, or an add-in, was registered under
  HKCU as its project's settings say unless `--no-register` was given, and a script that forgot the option left
  registrations behind that pointed at files it later deleted. Now a build registers nothing unless `--register` is
  given. `--no-register` is still accepted and changes nothing.

### Added

- `--register` for `build` and `run`: register the project as its settings say, as builds did before 21.0. Given
  together with `--no-register`, it is refused with exit 2.

## 20.0 (contract 20), 2026-11-14

### Changed

- The diagnostics of `compile`, `build` and `run` list the files that share a base name in the order of their full
  names, as `tbrun` and `tbbuild` now do. Two such files (WinReg embeds WinDevLib twice, so it has two
  `wdAPIComCtl.twin`) came in the order their diagnostics arrived, which is not the IDE's order, so the rows of
  WinReg's win64 compile project differed from tbrun's in order. Every other row keeps its place.
- BETA 1042 is a checked beta: a run on it no longer notes that this tblaunch was not checked against it.

### Added

- The test verb `rowordertest <file>`, which shows that rule on rows read from a file.

### Fixed

- The text output puts `tblaunch: note: ` before every note on standard error. A run with two notes printed the
  second on a line of its own with no prefix.

## 19.0 (contract 19), 2026-11-14

### Added

- `run --tests` reads a compile case that names a row of an embedded package's own sources, for a package that does
  not compile: `' CASE <Name>: package TB0003 wdGDIP.twin:3126`, optionally `win32 package` or `win64 package`. It
  passes when the compiler reports that code at that line of a file with that path under a package's `Sources/`, in any
  embedded package. It is judged as `tbrun --tests` judges it, on either architecture. `tests-list` shows such a case
  with `"inPackage":true` and its `"arch"`.

### Fixed

- The diagnostics of `compile`, `build` and `run` keep a file's rows when a later compile does not publish it again, as
  the IDE's problems panel does. An embedded package that the compiler loads from its cache publishes once, when the
  project loads, so its rows were missing (WinDevLib's in a project that embeds Generics).

## 18.0 (contract 18), 2026-11-14

### Added

- `--package <name>` for `compile`, `build`, `run` and `--version`: the package a project's samples or tests are
  of. Its entry in the `--harness` file's `packageTimeouts` sets its limits, under an option or a variable and over
  the file's `timeouts`. A package with no entry gets none. It needs `--harness`.

### Changed

- `--harness` reads version 2 of the docs repo's `test/harness.json` as well as version 1. Version 2 adds
  `packageTimeouts`: per-package limits for `compile`, `build`, `compilerRun`, `compilerRunQuiet` and `exeRun`, each
  more than 0 seconds. Every entry is checked. An unknown key, an empty entry, a value out of range, or
  `packageTimeouts` in a version 1 file, is exit 2, as before for the rest of the file.

## 17.0 (contract 17), 2026-10-20

### Added

- `crashFiles` in every run object of `--json`, after `leftover`: the files the compiler was parsing when it crashed
  in the compile phase, unique, in order of first appearance; `[]` when none.
- `--no-compiler-trace` for `compile`, `build` and `run`: starts the compiler without TRACE-MODE. Diagnostics come
  about 5% (25 to 30 ms) sooner on a small project, and a crash names no file.

### Changed

- `compile`, `build` and `run` start the compiler in TRACE-MODE by default, so that a crash can name its files.
- The message of exit 4 is `the compiler crashed: ` and the `NATIVE EXCEPTION` line alone, as before and without the
  thread dump that trace mode adds, then (when `crashFiles` is not empty) a line feed and `last parsing: <files>`.

## 16.0 (contract 16), 2026-10-20

### Added

- `tblaunch ide --script`: `tb.page`, helpers for a browser page (rect, click, key, type, frames, addStyle, text,
  captureScreenshot and more), and `tb.ide`, helpers for the IDE's page (commands, theme, menus, dialogs, settled,
  open and close project, editor tabs). They add to `tb` and remove nothing. `tb.ide.dialogs()` gives each dialog's
  position too.

### Fixed

- In `tblaunch ide`'s relay, a compile round's settle is timed by when the compiler's messages arrive, not by when
  they are read. Under load a burst of messages was split into an extra round.

## 15.0 (contract 15), 2026-10-20

### Changed

- Internal: the Win32 declares of tblaunch moved to one shared module, `Win32.twin`; no change in behaviour.

## 14.0 (contract 14), 2026-10-20

### Changed

- Each verb has its own help: `tblaunch <verb> --help` and `tblaunch help <verb>` print that verb's usage, and
  `tblaunch --help` gives an overview of the verbs. The text is laid out in lines of at most 90 characters. An unknown
  verb gives an error that points to `tblaunch --help`; `tblaunch help <name>` for a name with no help is an error too.
- Internal: the debug-console store moved out of the session module, the compile-done and build-log rules have offline
  tests, and the two crash timers are one; no change in behaviour.

### Fixed

- `--json`'s `exit` is the code tblaunch exits with, also after `run --exe`, and `failed` is true exactly when that
  code is 2 or more. For a build's exit 5, `failed` now comes before `exited` in the object.

## 13.0 (contract 13), 2026-10-20

### Added

- `tblaunch ide --script <file.js> [--out <dir>] [--read <dir>]...`: runs a JavaScript test script in a hidden
  second WebView2, with `tb`: DevTools protocol calls on the IDE's page and its events, `tb.evaluate`, files under
  the script's folder, `--out` and `--read`, libraries with `tb.require`, the host's native dialogs answered with
  `tb.answerDialog`, the window's state, and the relay's events (compiler, compilerEnded, done, settled, console,
  build, ev, modelStopped). The exit code is the script's: its `tb.exit` code, 0 when it returns, 1 when it throws or
  the runner fails, 3 when `--exit-after` comes first, 4 when the page ends the IDE first. With `--script` the IDE's
  WebView2 gets `--force-device-scale-factor=1 --disable-lcd-text`, and `--shot` is refused.

### Fixed

- tblaunch ide: the compiler gets a hidden console window, as the shipped IDE gives it.
- tblaunch ide: the relay's event model no longer reports a round settled when its compiler died after the compile
  was done, before the settle's quiet time; a followed compiler whose connections have all closed ends once it has
  exited, or after 5 s if it still runs (it was followed on with no end), and one whose connection opens again goes
  on to its settle.

## 12.0 (contract 12), 2026-10-19

### Added

- `tblaunch run <project> --tests [--only <names>]` runs the project's own test cases and builds nothing, as `tbrun
  --tests` does. `<project>` is a folder or a packed `.twinproj`. A case is a parameterless `[TestCase]` Sub in a
  `[TestFixture]` Module, run in the compiler's test mode, or a compile case, a line ending in a comment `' CASE
  <Name>: <TBnnnn|error|none>` that is judged by the compile's diagnostics on that line. The output is `PASS <name>` or
  `FAIL <name>: <detail>` for each case, then the diagnostics; `--json` has `run.tests`, one `{name, pass, detail}` per
  case (with `timedOut` for a case that did not answer). `--only` takes a comma-separated list of `Fixture.Sub` and
  compile case names.
- Exit 7: a case failed (`N of M cases failed.` on standard error). Exit 2, before a compiler starts: a `[TestCase]`
  the runner cannot call (a Function, one with parameters, one outside a `[TestFixture]` Module), a project with no
  case, a name `--only` does not know, `--exe` given with `--tests`, `--only` without `--tests`.
- A case may run as long as `--compiler-run-timeout` (default 10 s). One that is still running then is reported "no
  answer", and the cases after it "not run", because the compiler cannot stop it.
- `tblaunch tests-list <project>` prints the cases the finder sees, as one line of JSON (a test aid).
- tblaunch ide: the relay decodes the compiler's traffic and writes what it sees to the --log file as `ev <pid> ...` lines: each compile round done and settled (with the problems count), console lines, doBuild and the build's verdict (built, failed, refused), the compiler version, and root and fs pushes. Page messages over 64 KB (package uploads) are not decoded.
- `run --tests` takes the LLVM cache server lease as `run` does when LLVM may be used (`--llvm`, `+llvm` in
  `--compiler-options`, or the project asking for it): a server outside tblaunch's job, which `--no-cache-server`
  turns off. The compiler no longer starts one inside the job for the cases.

### Changed

- The connections to the compiler now go through the same socket module as `tblaunch ide`'s relay. Nothing changes in
  behaviour.
- `compile`, `build` and `run` start the compiler with a console of its own whose window is hidden, as the IDE does
  (`CREATE_NEW_CONSOLE`, `SW_HIDE`), in place of no console (`CREATE_NO_WINDOW`). A program that runs in the compiler
  and reads its console (`GetConsoleWindow`, resize events) now finds one: TBMANLIB_ConsoleCore's `OnResize` cases
  pass as they do under `tbrun`. Nothing else is seen to change.

### Fixed

- A build line holding `<` or `&` is now as the IDE shows it: `buildLog` kept neither a `<...>` nor an `&amp;` as
  written, because the HTML-to-text conversion was applied to every compiler line, not only to the one the page takes
  as HTML.

## 11.0 (contract 11), 2026-10-19

### Added

- `tblaunch ide` puts a relay of its own between the page and each compiler. The page talks to the relay, which
  passes every message on unchanged; only the ports in the compiler's first reply are changed, so that the page's
  other connections come through the relay too. The IDE works as before. `--no-relay` turns the relay off.
- `tblaunch ide --wire <file>` writes every byte between the page and its compilers to the file, as tbprobe captures
  them. The passkey and the licence key are masked in it.
- `tblaunch decode <capture>` prints such a file one message per line, decoded: the time, the connection, the
  direction, the channel and the message. It reads tbprobe's captures too. `--channel <name>` shows one channel,
  `--full` does not cut long values. Neither key is printed.

## 10.0 (contract 10), 2026-10-18

### Added

- `tblaunch run --raw` prints the console's timestamp column, as `tbrun --raw` does. The first line of each console
  entry starts with its time, `HH:MM:SS.mmm`, and a space; the other lines of an entry have no time. The time is the
  one the compiler sent with the output, or else the local time when the output arrived. With `--json`, `run.raw`
  holds these lines; `run.output` is never stamped, and the checks on the capture read it. `compile` and `build`
  refuse `--raw` (exit 2).

### Changed

- `tblaunch run` exits 2, not 3, when the compile never settles within `--compile-timeout`, as `tbrun` does (3 is
  its "no output"). `compile` and `build` still exit 3.

## 9.1 (contract 9), 2026-10-18

### Fixed

- `tblaunch ide --help` and `tblaunch ide -h` print tblaunch's usage to standard output and exit 0, as after every
  other command (CONTRACT section 2). In 9.0 they were refused as unknown options (exit 2), though the 9.0 entry
  below points to `tblaunch ide --help`.

## 9.0 (contract 9), 2026-10-18

### Added

- `tblaunch ide [<project>]` opens the install's own IDE page in a window of tblaunch's, as `twinBASIC.exe` does.
  It opens a window on the desktop it runs on. A tool that starts it must pass `--no-save` or `--settings <app>`, so
  that the user's IDE options are not written; without either, `ide` is refused when its output is not a console.
  An unknown option is refused (exit 2) before any window opens. See `tblaunch ide --help`.
- tblaunch has a version a person can read. `tblaunch --help` opens with the line `tblaunch 9.0 (contract 9): ...`,
  `tblaunch --version --json` has `"version":"9.0"`, and the exe's file version is 9.0.0.0. `tblaunch --version`
  alone still prints the contract version only (9).
- This changelog. `tblaunch changelog <project>` prints it from tblaunch's own project, and the stripped projects
  carry it.

### Changed

- tblaunch carries two packages: a copy of the install's WebView2 package (MIT licence, its `LICENCE.md` kept in the
  stripped projects) and the WinNativeForms package.

### Performance

- Start-up is about 6 ms slower (`tblaunch echo`: 29 to 35 ms for the 32-bit exe, 25 to 31 ms for the 64-bit one).
- `tblaunch.exe` grows from 1.53 to 2.48 MB, `tblaunch64.exe` from 2.34 to 3.69 MB, the stripped projects from 677
  to 945 KB.
- Packing a project folder is faster: the VB package (2.8 MB) packs in 44 ms instead of 54 ms (median). Internal:
  tblaunch packs projects with impexp's own packer, with the same bytes as before.

## 8.1 (contract 8), 2026-10-18

- Internal: tblaunch compiles the docs repository's own tbbroker sources in place of a copy of them, and the
  command lines of the test commands are read by one routine; no change in behaviour.

## 8.0 (contract 8), 2026-10-18

### Added

- impexp's commands: `tblaunch export`, `import`, `settings`, `licence`, `changelog`, `readme` and `--self-test` do
  what the same commands of impexp do. They are compiled from the docs repository's twinBASIC edition of impexp.

### Changed

- The test command `settings` is now `read-settings`, with the same output. `settings` is impexp's command, which
  prints one project's `Settings` as stored.
- Internal: one routine runs `compile`, `build` and `run`, and the large session module was split; no change in
  behaviour.

## 7.0 (contract 7), 2026-10-18

### Added

- `--stub "<command line>"` on `compile`, `build` and `run` starts that command line in place of the compiler stub.
  `{stub}` in it is replaced by the stub's path.
- `--child-stderr <file>` writes everything the compiler writes on its standard error to a file.
- `--json` reports the compiler's process (`compiler`: its pid, its exit code and the end of its standard error) and
  when each phase started and ended (`phases`).

### Changed

- The compiler's standard error is read. Before, it went nowhere.
- When the compiler's connection closes, the message says how the compiler ended, for example `(code 1006; the
  compiler exited with code 999; nothing on its standard error)`.

### Fixed

- A `run` of a project that has a class, with the liveness rules on (the default), ended at once with exit 5 and
  printed nothing. This affected every wrapped sample run and `run --exe`. The cause was in 6.0, which took an early
  stop event for the end of the procedure.

## 6.0 (contract 6), 2026-10-18

### Added

- The liveness rules, on by default: tblaunch stops waiting as soon as the compiler says it is done or has crashed,
  instead of waiting until a limit. `--liveness on|off` and the variable `TB_LIVENESS` turn them on or off; `off`
  waits as 5.0 did. `--version --json` says whether they are on, and `--json` names the rule that ended a stage.

### Performance

- A compiler crash ends a compile in about 1.4 s instead of about 2 s, and a run that has finished is not waited for
  until the quiet period ends.

## 5.0 (contract 5), 2026-10-18

### Changed

- Every limit is 10 seconds by default, because a compiler that is not done in seconds will not recover: load (was
  120 s), setup (30 s), compile (30 s), licence (60 s), build (15 s), the compiler's run (60 s) and the exe's run
  (60 s). The handshake stays 10 s and the run's quiet period 8 s. A caller that needs longer passes the option.

## 4.1 (contract 4), 2026-10-18

Released as v4.

### Fixed

- `run --exe` of a program that prints a very large amount of output (about 76 MB) ended the 32-bit tblaunch with
  `internal error in Main`. tblaunch now reads at most 16 MB of an exe's output, the first and the last 8 MB, and a
  note says that the middle was left out.

## 4.0 (contract 4), 2026-10-18

### Added

- `--compiler-options <s>` on `compile`, `build` and `run` passes any options string to the compiler. `--llvm` is the
  same as `--compiler-options +llvm`; the two cannot be given together.
- `--project-id <guid|auto>` on `build` and `run`.

### Changed

- On a licence that is not Professional or Ultimate, `run` is refused when the project's own settings or a
  `[CompilerOptions(...)]` attribute turn LLVM on, as tbrun refuses it. Before, only `--llvm` was refused.
- A process tblaunch starts through WMI (the LLVM cache server) shows its window minimized and not activated.
- Internal: one option parser for `compile`, `build` and `run`; every refusal message is unchanged.

## 3.0 (contract 3), 2026-10-18

Released as v3.

### Changed

- A refusal message names each line once. Before, an LLVM refusal line that the compiler printed ten times was in
  the message ten times.

## 2.0 (contract 2), 2026-10-17

### Added

- `tblaunch --version` prints the contract version, and with `--json` also the limits in effect. Every `--json`
  object has `contractVersion` and `timeouts`.
- `--harness <file>` reads the limits from the docs repository's `test/harness.json`. `--compile-timeout`,
  `--build-timeout`, `--compiler-run-timeout`, `--compiler-run-quiet` and `--exe-run-timeout`, and the variables
  `TB_COMPILE_TIMEOUT` and the others, set one limit each, in seconds.

### Changed

- An LLVM refusal line anywhere fails the build (exit 5), also when the exe was written, and `run --exe` then runs
  no exe.
- The default limits are those of `test/harness.json`: compile 30 s (was 60), build 15 s for the whole build (was
  120 s plus extra waits), the compiler's run 60 s (was 120), its quiet period 8 s (was 2.5 s), the exe's run 60 s
  (was 120).
- `--quiet <ms>` is removed. `--timeout` and `--run-timeout` stay.

## 1.0 (contract 1), 2026-10-17

The first version: `tblaunch compile`, `build` and `run` compile, build and run a twinBASIC project without the IDE,
and `tblaunch broker` gives out private desktops. It needs twinBASIC BETA 1010 or later. It prints no version. Several
builds were installed under contract 1; they are not told apart here.
