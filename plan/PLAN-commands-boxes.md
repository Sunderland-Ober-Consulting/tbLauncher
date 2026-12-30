# Commands, dialog boxes and file pickers (contract 78)

Written 2026-12-30, after 77.0, on the owner's word ("Plan it"): the first part of the user interface over the protocol
([BRIEF-ui.md](BRIEF-ui.md), slice 1 without its three settings). Written against tbIDEAutomation 0.42.3 (SPEC.md 5.4, 5.5 and 7,
`IaMenu.twin`, `IaDialog.twin`, `IaServer.NativeCall`) and the page of BETA 1067, whose functions named here are the same in 1064.
The owner took the five decisions as recommended (2026-12-30). **Steps 1 to 4 are built, checked and committed ("Built so far"); step 5, the commands,
is built and checked ("Step 5, built"); step 6 is written and its jobs have run ("Step 6, done"). Installed as 78.0.**

## What a client gets

| names | what they do |
|---|---|
| `command.list`, `command.get`, `command.execute` | the IDE's 528 commands, their keys, which are enabled now, and running one |
| `dialog.list`, `dialog.wait`, `dialog.answer`, `dialog.close`, `dialog.opened`, `dialog.closed` | the IDE's own boxes read, waited for, answered by a button's caption and closed; and the file pickers answered with a path |
| `dialog.queueAnswer` | an answer given before the picker comes |
| `notification.list`, `notification.press`, `notification.dismiss`, `notification.shown` | the messages at the edge of the window |

`hello` lists the six `dialog.*` names and `dialog.queueAnswer` already: the library serves them in every IDE. Up to 77.0 they never
have anything to tell, since tblaunch makes no native call through the library and has no model of the page's boxes.

`command.execute` is what starts, stops and steps a program. The suite's own cases for boxes and pickers need the editor's or
the menus' domains too, so they stay skipped, and tblaunch's checks have to carry this contract.

## What is there already

- **One function shows every box of the page's**, `showModalDialog`, which keeps them in `modalDialogs`, bottom to top, and one table
  holds every command, `ideCommands`, each with an expression that says when it is enabled.
- **The nine pickers of SPEC.md are the nine host calls the page has**, one to one, the VB6 import's among them, all in `HostApp.twin` over
  `HostDialogs`: `OpenProject`, `OpenProjectVBP`, `OpenFiles`, `OpenPackage`, `OpenImage`, `OpenIconCursor`, `OpenTypeLibrary`, `ChooseFolder`,
  `SaveProjectAs`. Under `--automation` each is answered as cancelled at once today.
- **`dialog.answer`, `dialog.close` and `dialog.setField` run beside a waiting action**, by the library's own rule, so a box that a
  `project.close` raised can be answered while that request waits.

## Measured (BETA 1067, `jobs/box-facts.job.json`)

`20261230-195250-200804-60c5`, 10 of 10 units in 31 s; the boxes, the prompts and the commands with the win32 and the win64 tblaunch, the
same in both but for times and one count of context changes.

1. **Every box read as a dialog should be**: its title, its text, its buttons' captions and which is the default, whether it has a close
   box, and where each is drawn. The save prompt is "You've made changes to this project. Save now?" with "Save" (the default),
   "Discard Changes" and "Cancel". A box keeps its element while it is up, and one shown again is a new element, so a handle
   can stand for it.
2. **The kinds can be told from the box's own class**: the start page, a progress box, a message box, and the rest, which are dialogs.
3. **A button pressed by its element's click works** as a person's does: Cancel left the project open, Discard Changes closed it.
4. **Escape closed every box with a cancel button but the start page**, which its close box closed. A progress box has no button
   and no close box, and Escape does not close it.
5. **Boxes stand over one another**; the lower ones come back as the upper ones close.
6. **The big dialogs are not made of labelled fields.** Project Settings has 277 inputs, 200 of them drawn, IDE Options 13, the keyboard
   shortcuts one text of 16,341 characters; none of those looked at has an id, and what stands beside one is often no label. Their
   text is long too: 27,120 characters for Project Settings.
7. **528 commands**: 346 with a condition, 226 with keys, one that takes an argument (`tbDebugConsole_ExecuteCode`). **None has a caption**: the names
   a person sees are in the menus, which name 229 of them.
8. **Which commands are enabled changes with the focus**: 232 after the open, 377 with the editor focused, 242 with a box up, 189 with no
   project. Working all 528 out takes 0 to 0.4 ms. **Not every change goes through the page's own setter**: a box took 135 commands
   away with no call of it.
9. **A command runs while a box is up**, and can put its own box over it, where a person could not reach the menu.
10. **A picker's cancel leaves nothing behind**, for the six ways to one that were tried.
11. **Notifications stay until they are closed**, for the 18 s they were watched; there are three places, and a new one pushes the others down.
12. **The page's `alert` is accepted at once** by tblaunch, and the page goes on after 1 ms. The page has 36 of them, nearly all for its own internal errors.
    **That was with `--answer-dialogs`, as this job runs.** Under `--automation` alone the page stood still behind one (`20261230-200003-83436-ee35`), since the browser's own
    dialog was shown where nobody could close it: a fault of 59.0 to 77.0, mended in this contract (`HostForm`'s `AreDefaultScriptDialogsEnabled`).

**Read in the code, not run:** the relay runs on the window's thread. `NativeCall` waits on that thread, and the pipe's own pump takes the
client's lines and nothing else, so while a picker waits the compiler's traffic, the timers and every other call of the page's would stand still, for up to 60 s.
The system's own pickers do not do that: their loop dispatches the thread's messages.

## How it is to work

1. **The boxes**: a hook beside the others wraps `showModalDialog`, `hideModalDialog` and `cancelAllModalDialogs`, and sends the host what is up when it changes, with a
   number for each box. `IaDialogModel` answers from that copy. A press or a close goes to the page with the box's number, so a box that
   has gone meanwhile is not mistaken for another.
2. **`dialog.close`** presses the close box when there is one, and else does what Escape does. On a progress box it does nothing.
3. **The pickers** go through `IaServer.NativeCall`, each with its title, filter and first folder. **tblaunch gives the library a pump of its own** (`IaServer.NestedPump`), which
   dispatches the thread's messages as the system's pickers do, so that the relay goes on. **The page's call does not wait.** Tried first with the wait inside it
   (`20261230-200003-83436-ee35`): the relay went on, but the WebView2 delivered no other host call of the page's until that one returned, whatever messages were
   dispatched, and the page needs one to load a compiler. So the call answers at once with a ticket, the wait runs from a timer, and the page's
   `promiseCefWrapper`, through which all nine answers go, waits for the ticket's answer (`IdePickers.twin`, `BoxHook.twin`).
4. **`OpenFiles` with several paths**: the page takes one folder and names in it, so paths of different folders cannot be given. Those are answered as cancelled, with a line in the log.
5. **The commands** run by the page's own `executeIdeCommand`, with its condition checked (built otherwise: "Step 5, built"). `keys` are in the IDE's own words ("CTRL+S").
   **`caption` is the command's id** until the menus are served, and CONTRACT.md says so.
6. **The notifications** are read from the page's three places.
7. **`unlocked`** goes on as it is: the page's lock covers its boxes, and the library adds the pickers.

## Decisions

All five taken by the owner as recommended (2026-12-30).

1. **A picker nobody answers.** Today it is cancelled at once.
   (a) Recommended: **it waits for the client, 60 s at most, and is then cancelled**, as SPEC.md has it. A client of today's that makes the IDE ask for a file, and does not
   answer, then waits a minute where it waited for nothing.
   (b) Cancelled at once unless an answer was queued with `dialog.queueAnswer`. No client changes, but a client cannot see the picker first, and it is not SPEC.md's.
2. **How sure `enabled` is.** The library asks the host for a command and wants its answer at once, so the host can only give a copy, and the page
   has the truth. By fact 8 the copy can be behind: a command could be called `disabled` just after it was enabled, or be taken and not run.
   (a) Recommended: **ask the library's session for a command model that answers later**, as it gave the editor's in 0.39.0, so that the page decides at the moment. It
   needs a release of the library and a move of the pin; the boxes and the pickers can be built meanwhile.
   (b) The copy, refreshed at each box, focus change and context change, and every 250 ms. Nothing to wait for, and now and then a wrong answer.
3. **Unsaved changes.** Contract 74 refuses `project.close` without `discard`, and `project.open` over unsaved changes, because nobody could answer the box.
   (a) Recommended: **both show the IDE's save prompt, and the client answers it**: the request goes on after Save or Discard Changes, and is `refused` after Cancel. SPEC.md 5.7 asks for it for `project.close`. A
   client that relied on the refusal, and does not answer, runs into its `timeout`, with the box still up.
   (b) Only `project.close`; `project.open` stays `refused`.
4. **The fields of a dialog** (`fields` and `dialog.setField`).
   (a) Recommended: **not in this contract**: `fields` is empty and `dialog.setField` withheld, until the elements and the input are served. By fact 6 nothing in the big dialogs gives a field a name a client could rely on.
   (b) Every drawn input, with a number for its id and the text beside it for a label. It could be used by trial, and its ids would change with the page.
5. **The page's `alert`.**
   (a) Recommended: **accepted at once as now, and told to the client**, as a message box opened and closed. Nothing waits for an answer to an internal error.
   (b) It waits for the client like a picker, which SPEC.md section 7, rule 4, could be read to ask. The page stands still meanwhile, inside an event of the WebView2's, where waiting is not safe.

## Steps

1. The facts: done.
2. The boxes and the notifications: the hook, `IaDialogModel`, the presses and the closes.
3. The pickers: the pump of tblaunch's own proved first, with a compile running while a picker waits; then the nine calls, and the `alert` by decision 5.
4. The save prompt in `project.close` and `project.open`, by decision 3.
5. The commands, by decision 2.
6. CONTRACT.md, CHANGELOG.md, NOTES.md, contract 78 and the version; the service declarations of the job files in their new form
   (topics/Lanes.md); then every job on the 78.0 sources. An install at the owner's word.

### Built so far

Steps 2 to 4 (2026-12-30), in the commit after `bfdaa70`, with tbIDEAutomation 0.42.3:
- **`BoxHook.twin`**, the page's half: the boxes and the notifications read and sent as `{boxes, notes}`, `tblaunchBox` and `tblaunchNote` for a press or a close, and
  `promiseCefWrapper` wrapped for the pickers' tickets. Only the topmost box takes a press: the page closes whichever is topmost, so the buttons of one
  beneath are told as not enabled, and `dialog.answer` for them is `disabled`.
- **`PageBoxes.twin`**, the host's copy as the library's `IaDialog` and `IaNotification`; `IdeWebViewBackend` implements `IaDialogModel` over it, with `dialog.setField` withheld.
- **`IdePickers.twin`**: the ticket, the wait from a timer, several files as the page takes them, the `alert` told by a `NativeCall` of no time; and `AutNestedPump`, whose work is
  `IdeAutomation.AutNested`. `HostDialogs`' three functions go there under `--automation`.
- **The save prompt** is made by `PageHook`'s project hook (`prompt`, `proceed`, `saveNamed`) with the page's own text and buttons, and not by the page's `closeProjectSafely`: its Save would
  end nowhere when the save fails. After Save the host asks for the same act again (`ProjectAct`'s `Chosen` and `Anyway`), also when the request's time has run out.
- **Two older faults mended with it**: the page stood still behind its `alert` under `--automation` (59.0 to 77.0), and `project.saved` could name the old file first after a Save As (from 73.0),
  now told with the page's next report (`SaveAnswered`, `SavedNow`).

**Checks**, on BETA 1067: new units `boxes`, `pickers`, `saveprompt`, each on both arches, and `pickerlate` (the 60 s). `jobs/automation.job.json` passed 68 of 70
(`20261230-200956-192168-874d`), its two load units (`20261230-202355-163120-56f4`), and `relay-hold` 3 of 3 (`20261230-202415-64596-28c2`). The two were `projectmodel`'s, whose File > Open had been
cancelled for it up to now, by decision 1 no longer; it cancels the picker itself now, and both passed (`20261230-202447-111044-56df`). Conformance 146 tests, 75 passed, 71 skipped, none failed, as on 77.0:
the suite's own cases of the domain need the editor and the menus.

**Not checked:** the Save As that the save prompt brings up for a project with no file; an answer that is a project folder for the `openProject` picker, which the page cannot open; a box while the page restarts a compiler;
`ide-tree`, `ide-handle` and `landing` on these sources; a person's pickers, which are the same code as before without `--automation`.

### Step 6, done (2026-12-30)

CONTRACT.md, CHANGELOG.md, NOTES.md's "Contract 78", the version 78.0 (`4dfb3a2`), and the service declarations of every job file in their new form (`1017cd0`; topics/Lanes.md). **Every job on `1017cd0`**, on BETA 1067:
- `automation` 72 of 72 (`20261230-224151-98920-9425`) and its two load units (`20261230-225337-99372-8456`); conformance 146 tests, 75 passed, 71 skipped, none failed;
- `ide-tree` 26 of 26 (`20261230-223232-3232-41ba`), `ide-handle` 3 of 3 (`20261230-223207-8636-a811`), `release-check` 4 of 4 (`20261230-223143-65492-43bf`); `relay-hold` 3 of 3 before the commit (`20261230-213746-118956-529b`);
- `landing` 30 of 31 (`20261230-223318-174604-7536`): `3-run`, 253 findings, all in VBCCR18 and VBFLXGRD18, line for line those of 77.0's run (1067's own error); it passes on 1064 (`20261230-223742-200928-24d5`).

`landing` started the LLVM cache by its new declaration.

### Step 5, the commands: what the library gives

tbIDEAutomation **0.43.0** has the command model decision 2 asked for (its session's message, 2026-12-30; protocol still 1.4; not committed, tagged or pushed then, and
not run in tblaunch). **The pin moves once the tag `0.43.0` is on its origin** (topics/Building.md has the steps): the owner gave the word on 2026-12-30, and the tag was not there yet. `IaCommandTable`
(`IaMenu.twin`), each Sub finishing its `IaOperation` within the call or later:

| member | what it answers |
|---|---|
| `HasCommand(id) As Boolean` | at once, for `keymap.bind` alone: a copy of the ids is enough |
| `Commands(op)` | the `IaCommand` objects in `op.Items`, then `op.Complete` |
| `CommandById(id, op)` | `op.Command` and `op.Complete`, or `op.NotFound` |
| `Execute(id, args, op)` | `op.Complete` once dispatched; `op.Disabled` or `op.NotFound` with nothing run |

- The library no longer looks at `enabled` before `Execute`: the page decides, as it runs the command.
- A list that differs from the latest one of its version gets a new version by itself, so changes the host does not see need no report.
  `IaServer.Changed "command.list"` is still for those it does see, since `wait.change` hears only those.
- `caption` as the id is agreed until the menus are served.
- `command.execute` is an action: another action sent while it waits is `busy`.

So the page answers all three. A command that runs on after it was dispatched, or throws, must not keep `Execute` open.

### Step 5, built (2026-12-30)

The pin is at 0.43.0 (`4c34408`), moved once the owner had pushed the tag.
- **`CommandHook.twin`**, the page's half: `tblaunchCommand(n, what, id, args)`, answered by a line `{command: {n, ...}}`; its header has the lines.
- **It does not go through `executeIdeCommand`**, as "How it is to work", 5, had it: that function (the same in BETA 1064 and 1067) returns without a word when a command is disabled, and gives
  the command no arguments. The hook works out the same condition, tells the host, and runs the command's own action, all in one turn of the page.
- **`IdeWebViewBackend`** implements `IaCommandTable`: the requests kept by number, asked by `Runtime.evaluate`, whose error fails the request (`CommandLost`), and finished by the hook's line (`CommandAnswered`), also when their
  time has run out. `HasCommand` answers False: the library asks it for `keymap.bind` alone, which tblaunch does not serve.
- **An event of what a command does can come before its answer**: a box's line is taken within the page's call, a command's line a moment later.

**Checks**, on BETA 1067: the new units `commands` and `commands-64` with every other of `jobs/automation.job.json` but its two load units, 72 of 72 (`20261230-205901-1532-64ab`); the two load units
(`20261230-212129-187696-9138`); `relay-hold` 3 of 3 (`20261230-212156-192260-4f8e`). Conformance 146 tests, 75 passed, 71 skipped, none failed, as on 77.0.

**Not checked:** a page that cannot answer for its commands (`CommandLost`); a command that needs a person's gesture, as one that uses the clipboard may.

## How it is checked

- New units in `jobs/automation.job.json`, on both arches, each about a minute at most: the boxes of `box-facts` over the protocol; every button of the save prompt from both requests; a picker answered, cancelled, queued,
  left to its time, and open while the client leaves; a compile that ends while a picker waits; commands that are enabled, disabled and unknown, one run with its argument, and a program started and stopped by them.
- No case of the suite that passed on 77.0 fails. `projectopen` and `projectsave` change with decision 3.
- `ide-tree`, `landing` and a person's pickers: without `--automation` nothing changes.

## Related, and not in this plan

- The rest of the brief: the private clipboard, the network and the shell; the debugger's first piece; elements and input; menus. Their order is the owner's.
- `dialog.startPage` and `splash.shown` are in SPEC.md, and the library does not serve them yet.
- `jobs/box-facts.job.json` declares its service in the PicoLanes session's new form, and its run passed. Whether that run started the service or joined one already running was not looked at.
