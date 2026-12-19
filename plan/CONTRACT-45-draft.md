# Contract 45: the WEBPAGE panel

**Approved as proposed (the owner, 2026-12-19), and built** (CONTRACT.md 2.8; NOTES.md, "Contract 45"). It closes the last known drop-in gap of
[PLAN-phase4-lanes.md](PLAN-phase4-lanes.md): the nine `AdditionalWebview2` members that answer nothing. The panel is
View > WEBPAGE, described for users in the docs repo's `docs/IDE/Webpage.md`.

How each fact below is known: **page**, read in BETA 1063's `main.js`; **shell**, read in the disassembly of
`twinBASIC_ide_win32.dll` (the copy here is BETA 1063's, sha1 `db6da7ff`); **the probe**, seen running (below).

## What the page asks for

- The panel's body is an empty `div`. The host lays a second WebView2 over it, one pixel inside its edges. **(page)**
- **At every start, with the panel closed too**, the page sends the user agent, the saved address
  (`https://www.google.com` at first), the zoom, a position and `Visibility(true)`. A closed panel is out of the document,
  so its rectangle is empty and the position sent is `(1, 1, -2, -2)`. **(page)**
- **Closing the panel sends no `Visibility(false)`.** A `ResizeObserver` on the panel sends its position whenever its size
  changes, leaving the document included, so a close sends the empty rectangle, and that alone hides the second WebView2.
  **(page)**
- **When a menu, a dialog, a message or another floating panel covers the panel**, the page asks for a screenshot, shows
  it as the `div`'s background, and 50 ms later sends `Visibility(false)`. With no usable answer it never sends it, and
  the live page stays on top of the menu. **So every request needs an answer.** **(page)**
- **Use Mobile Mode** sends the other user agent, then the address again. **(page)**
- The zoom comes as a string (`"0.7"`) when the user picked it and as a number at first. **(page)**

## What the shipped shell does

| Member | Does (**shell**) |
|---|---|
| `SetAdditionalWebview2UserAgent(ua)` | sets the user agent, then reloads |
| `SetAdditionalWebview2Url(url)` | navigates |
| `SetAdditionalWebview2Zoom(z)` | sets the zoom factor |
| `SetAdditionalWebview2Pos(x, y, w, h)` | takes whole numbers, multiplies each by one factor and rounds, then `SetWindowPos` to the top of the siblings. It checks nothing: an empty rectangle reaches Windows as it is |
| `SetAdditionalWebview2Visibility(b)` | shows or hides the control |
| `AdditionalWebview2Back`, `Forward`, `Reload` | the control's own |
| `AskForAdditionalWebview2Screenshot(id)` | DevTools `Page.captureScreenshot`, with `{"format":"png","fromSurface":true,"captureBeyondViewport":false,"optimizeForSpeed":true}`; the answer is posted to the page as `SCREENSHOT:<id>:<the result's JSON>` |

- The second WebView2 is a control of the IDE's form, with a profile of its own: `%LOCALAPPDATA%\twinBASIC_WebPanel\v0`, or
  `twinBASIC_WebPanel_Admin\v0` when elevated.
- `URL-CHANGE:<url>` goes to the page when a navigation **starts**, a redirect included. An address a site changes by script,
  without a navigation, is not reported.
- **The second browser starts in every session and loads the saved address, the panel closed or not** (the probe). In the
  owner's own IDE both browsers started in the same second as the IDE.
- **The shipped panel's browser has `--disable-web-security`** and
  `--disable-features=msEnhancedTrackingPreventionEnabled`, as the IDE page's has (read from the processes of that IDE,
  BETA 1063).

## The proposal

**1. The nine members work as the shell's do**, but for what follows. A host call must not touch a WebView2, so each
goes through `HostFiles.Later`, which keeps their order.

**2. The second WebView2 is made when the panel is first shown**: at the first position with a width and a height of at
least one pixel. Until then the address, user agent, zoom and visibility are only kept. So an IDE whose panel stays closed
starts no second browser and contacts no website. Once made, it lives until the IDE ends: closing the panel hides it, and
opening it again shows the same page.

**3. Positions.** The factor is the window's DPI / 96 times the IDE page's own zoom; with `--script`, which fixes the scale
at 1, it is the zoom alone. An empty rectangle hides the control. Of positions still waiting in the queue, only the last
is applied, so that dragging a panel's edge does not lag.

**4. Every screenshot request is answered.** With no second WebView2, after a failed capture, or after 5 s without a
result, the answer is a transparent PNG of one pixel: the page then hides the live page, and the menu shows over an empty
panel. A late result is dropped.

**5. A website is not the IDE's page.** The second WebView2:
- gets no `hostAppObject`, and has host objects, web messages and the browser's own keys turned off;
- gets none of `SHELL_BROWSER_ARGS`: `--disable-web-security` is for the IDE's own page, and with it any site in the
  panel could read the answers of other sites. The shipped panel has it, so this is a difference on purpose;
- has a profile of its own, `%LOCALAPPDATA%\tblaunch\webpanel`, or `<dir>\webpanel` with `--udf <dir>`.

**The exception** is `WEBVIEW2_USER_DATA_FOLDER` in the environment, which only a test sets. It puts both WebView2s in one
profile, where WebView2 refuses a second set of browser arguments, so the panel then gets the IDE page's arguments.

**6. Everything else is WebView2's default**: permission prompts, downloads, script dialogs and pages that open a window.
The panel's WebView2 failing is one line in the log and never ends the IDE or a script's run. After a browser process that
ended, the next address makes a new one.

**No option, exit code or JSON changes.** CONTRACT.md 2.8 gets a paragraph, and `--udf` a sentence.

## How it is built

- **The vendored WebView2 control** gets one more addition, in its CHANGELOG: a `DeferCreation` property, and a
  `CreateNow` method. Today its browser starts with its window (`HandleCreate`), even when the control is hidden.
- **`HostForm.tbform`** gets the control `Panel`, after `WebView`: hidden, undocked, `DeferCreation` set.
- **A new module, `Sources/Ide/WebPanel.twin`**, holds what the page has asked for, the creation, the positions and the
  screenshots. `HostForm` only passes `Panel`'s events and the queued actions to it; `HostApp`'s nine members queue.

## The probe

`jobs/webpage-panel-probe.job.json`, on the shipped BETA 1063, 2026-12-19: runs `20261219-152141-36688-4888` (`start`, `site`)
and `20261219-152233-35984-22d8` (`moves`, `cover`). A private desktop at 150%, a web server on `127.0.0.1`, and no other host
resolved.

1. **Positions.** A close sends `(1, 1, -2, -2)`, and the window is then 0 x 0, still "visible". Showing the panel again sends
   the position and makes no new request: the same page is there. The shell rounds each number first and scales it then
   (101.67 becomes 102, then 153), so its window can be a pixel off. Dragging a floating panel sends a position at every
   move: read in the page; the probe's simulated drag did not move the panel.
2. **The second WebView2 at a start with the panel closed: yes**, and it goes to the saved address. Its window is 0 x 0.
3. **A site in the panel:**
   - gets no answer from `hostAppObject` ("Access is denied"), but reads another origin's answer, since web security is off;
   - asked for notifications, is denied. The IDE's own page is granted them, so the handler that allows everything is the
     IDE page's;
   - an `alert` is shown by the browser, and a link with `target="_blank"` opens a browser window;
   - a download was not tried: it would go to the user's own Downloads folder.
4. **F5:** no key reached the panel on a desktop that is not on screen. By hand (the owner, 2026-12-19): with the site focused
   F5 neither reloads it nor reaches the IDE; from any other part of the panel it reaches the IDE. So the browser's own keys
   are off, and tblaunch turns them off too. Ctrl+F4 was not tried.
5. **A menu over the panel** is hidden behind the live page until the picture is there: five menus took 103, 122, 306, 606 and
   953 ms from the menu to the hidden window, 40 to 900 ms of it the wait for the picture.

Also seen: `URL-CHANGE` comes for a redirect's every step, and not for an address a script changes. Mobile mode loads the page
twice, once for the reload and once for the address. In one run of four the address sent right after the start never loaded;
the cause was not looked for, and it did not happen again.

**What it changed here:** the limit of point 4, from 1 s to 5 s, since a good answer took 900 ms.

## Checks

- New units in `jobs/webview-ide.job.json`, on win32 and win64, against the same local server:
  - closed panel: no second browser, and no request at the server;
  - opened: the server sees the desktop user agent, and the control's rectangle equals the panel's body less one pixel;
  - mobile mode, zoom, Back, Forward, Reload, and the address box following a redirect;
  - a menu over the panel: the control is hidden and the background is the picture. The same with a capture that fails;
  - closed and opened again: the same page, with no new request;
  - the site's page has no `hostAppObject`, and cannot read another origin's answer.
- Pictures are not compared: a capture of the IDE's page does not hold a second WebView2.
- The landing job, the whole webview-ide job and the docs lanes. By hand, the owner's: the panel at the screen's real scale,
  docked and floating, with a menu over it.

## Decided (the owner, 2026-12-19)

1. **When the second WebView2 starts:** when the panel is first shown, not at every start.
2. **Its profile:** tblaunch's own, so a site signed in to in the shipped panel asks again here.
3. **The probe first**, then the build.

## Seen on the way, not ours

`tbWebpage_FocusPanel` fails in the shipped IDE: `webpagePanel.tree.sectionHeader.focus()`, where the panel has no `tree`
(`TypeError: Cannot read properties of undefined (reading 'sectionHeader')`, BETA 1063). It is in RESUME.md's list of
defects not reported.
