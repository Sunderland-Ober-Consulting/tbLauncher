# PROTOCOL-client.md checked against the run10 capture

Capture `probe/run10.sock`, decoded by `probe/decode-app.mjs` (transcript: `probe/app-run10.txt`).
Reassembly is `probe/census.mjs`'s (importable: `Conn`, `loadCapture`). Compiler build 0.15.995 (`COMPILER [Win32] v0.15.995`), host WebView2 (the HTTP head carries `sec-ch-ua` with "Microsoft Edge WebView2" v154; its `User-Agent` is the fixed string `twinBASIC`).

Result: 57 WebSocket messages on 5 compiler-side connections, **0 UNPARSED, 0 unspecified opcodes/pushes, 0 trailing bytes**, 0 repaired.

| channel | conns | messages | decoded | repaired | UNPARSED |
|---|---|---|---|---|---|
| root | #9 (pid 36284), #10 (pid 29912) | 39 | 39 | 0 | 0 |
| fs | #11 | 6 | 6 | 0 | 0 |
| language | #12 | 2 | 2 | 0 | 0 |
| debugger | #13 | 10 | 10 | 0 | 0 |

Not exercised in this capture (still unverified; run13, section 8, has since covered fs opcodes 2-6 and 8, all three fs pushes, and the language client requests listed there): fs opcode 7 (never sent by the IDE); every DAP command except `threads`/`getFontsList`/`stackTrace`; root opcodes 2, 5-20, 23, 25-30, 32-39, 42-44; root pushes 235-242, 244-249, 251-254; error codes other than -5; the formImage socket (no connection); liveBackup (no connection).

## 1. Binary envelope (root, fs) -- CONFIRMED

- C->S `u8 opcode, i32 LE requestId, body`: 12 root requests on #10 (ids 0..11), 4 on #9 (0..3), 3 on fs (0..2). The counter starts at 0 per socket and rises by 1 per request.
- S->C `i32 requestId, i32 code, payload`; `requestId = -1` is a push with `code` = notification type. 7 pushes seen. Replies echo the id.
- Client frames are binary (opcode 2). Server frames are binary and unfragmented. The 3.78 MB `ProvidePackageFileData` is one *message* sent as 58 WebSocket frames (also 11 and 4 for the smaller packages, 1 for the smallest): fragmentation exists at the WebSocket layer, the message boundary holds, so "no fragmentation in JS" is true at the application layer only.
- **Every request is answered**, including the ones the spec lists as `-`: ProvidePackageFileData(4), ProvideMassagedSettingsResult(24), StartCompiler(40), LoadAddins(31) get `code 0` with an empty payload.
- Error code -5 seen once (LoadProject on pid 36284, empty payload). -1..-4, -6 not seen.
- Replies are not in request order: on #10 the LoadProject(id 2) reply arrives 744.4 ms later, after replies 3..7.

## 2. Root opcodes

Observed opcodes (9): 22, 0, 1, 24, 4, 41, 3, 40, 31. All body shapes match the spec.

| op | spec | capture |
|---|---|---|
| 22 PreInitialize | `i32 dpi*96` + `"trace,llvmThreads,slowMs,keepCache,key"`; reply `i32 pid` | 144 (dpi 1.5), `0,1,10000,1,<88-char key>`; reply 12 bytes = the pid of the socket's owner (36284 / 29912). CONFIRMED |
| 0 Initialize | `i32 flags, i32 0, len+packages, language JSON`; reply 5xi32 + 38-char ID | flags `0x10` (bit 4), j=0, len 967, language JSON 13,994 B (268 keys, `FriendlyName` first). Reply 66 B: ports 43275..43279 on #10 (43266..43270 on #9), consecutive: fs, debugger, lsp, formImage, liveBackup + `{GUID}` serverID. CONFIRMED |
| 1 LoadProject | path; reply `v1\|\|\|v2\|\|\|v3\|\|\|v4\|\|\|isPackage\|\|\|name\|\|\|description\|\|\|licence\|\|\|visibility` | 9 fields: `1|||0|||0|||0|||0|||BuildAndExitSilent|||<desc>|||(empty)|||PRIVATE`. CONFIRMED |
| 24 ProvideMassagedSettingsResult | `i32 flag + settings or ""` | 9-byte frame: flags 0, no settings (the settings were not changed). Reply empty. CONFIRMED |
| 4 ProvidePackageFileData | `len + packageId + data` | data is **base64 text** (spec's "or base64" resolves to base64 on the WebView2 host): 763,432 / 171,596 / 3,781,884 / 25,364 chars. Reply empty, 0.7-47.8 ms. CONFIRMED |
| 41 InMemoryFileSystemBase64 | empty; reply base64 | 5-byte request; reply base64 3,132 chars (2,349 B), 0.13 ms. CONFIRMED |
| 3 AllProjectsLoaded | none; reply build path | reply `...\Build\BuildAndExitSilent_win32.exe`. CONFIRMED |
| 40 StartCompiler | `commonFolderRootPath` | `%USERPROFILE%\AppData\Roaming\twinBASIC\` (trailing backslash). Reply empty. CONFIRMED |
| 31 LoadAddins | `commonFolderRootPath` | same string. Reply empty. CONFIRMED |

Pushes seen: 243 MassageSettings (`i32 flags=0` + settings JSON, 1,792 B; matches spec), 255 GetPackageFileData x4 (payload = the package id string, which the client echoes back verbatim as the `a` of opcode 4), 250 KeyValidationResult (`i32 result=2` "ultimate" + the 88-char key; matches spec). **No push or opcode outside the spec's names occurred.**

### Additions to the spec

- **Package id strings carry a prefix.** In `Initialize` the string is 19 entries each ending in `?` (trailing `?` included): `.{GUID}_VBA`, `.{GUID}_VBRUN`, then 14 bare `{GUID}_<Name>` (WinServicesLib, WinEventLogLib, WebView2Package, CustomControlsPackage, TwinBasicAssertions, tbIDE, cefPackage49, cefPackage109, cefPackage145, AppGlobalClassObject, WinNamedPipesLib, WinNativeCommonCtls, CustomControls, VB), then 3 user packages `!{GUID}?` (just a GUID after `!`). The leading `.` on VBA and VBRUN only is not in the spec; its meaning is unknown. The pushed/echoed ids keep the `.` (`.{...}_VBA`) where the string had it.
- The compiler fetches packages **one at a time, in this order**: VBA, VBRUN, VB, AppGlobalClassObject; the next 255 push arrives 0.06-0.37 ms after the previous 4's reply. LoadProject is not answered until all four are supplied.
- The package blob and the in-memory project blob share a header: magic `1c a5 0b ea`, `01 00`, `i32 nameLen`, name (`VBA`, `VBRUN`, `VB`, `AppGlobalClassProject`, `BuildAndExitSilent`), zero padding.
- Ports: fs/debugger/lsp match the local ports of the next three connections (checked by the decoder); formImage and liveBackup ports are allocated but nothing connected to them. The serverID differs from the passkey. **Each compiler process has its own passkey** (#9 `{8AC49D17-...}`, #10 `{B2270B45-...}`, shared by #10's four sockets), and the IDE's own static HTTP server (pid 16400, port 43243) uses a third (`{978C18DF-...}`; `/favicon.ico` without it gets `404 bad passkey`).

### Actual handshake

**#9 (pid 36284, passkey 8AC49D17, first compiler)**: C->S 22(id0) -> reply pid; 0(id1) -> reply ports; 1(id2) LoadProject; S->C push 243 (+1.4 ms after the request); C->S 24(id3) -> reply 0; **LoadProject reply code -5 "wrong LAA awareness", empty** (4.7 ms after the request). The connection stops there; no ProvidePackageFileData, no AllProjectsLoaded. The IDE then starts a second compiler (new pid, new passkey) and repeats the sequence.

**#10 (pid 29912, passkey B2270B45)**, times in ms from the first packet:
```
1616 C 22  PreInitialize            reply pid 29912
1617 C 0   Initialize               reply ports 43275-43279 + serverID
1618 C 1   LoadProject (id2)        (reply held back)
1619 S push 243 MassageSettings     1621 C 24 -> reply 0
1621 S push 255 .VBA                1692 C 4 (763 KB)  reply 1700
1700 S push 255 .VBRUN              1729 C 4           reply 1731
1732 S push 255 VB                  2014 C 4 (3.8 MB)  reply 2061
2061 S push 255 AppGlobalClassObject 2071 C 4          reply 2072
2363 S reply id2 LoadProject  code 0, project info (744.4 ms)
2363 C 41  InMemoryFileSystemBase64 (id8)   reply base64 2,349 B (0.13 ms)
2367 C 3   AllProjectsLoaded (id9)          reply build path
2368 fs conn #11 opens; 2373 language #12; 2379 debugger #13   (fs, lsp, debugger order = spec)
2380 C 40  StartCompiler (id10)  reply 0;  2381 C 31 LoadAddins (id11) reply 0
3368 S push 250 KeyValidationResult
```
Client opcode order: `22,0,1,24,4,4,4,4,41,3,40,31`; ids 0..11 contiguous. The spec's order (root up, AllProjectsLoaded, fs, lsp, debugger, StartCompiler) holds.

## 3. fs -- CONFIRMED, with additions

- Opcodes seen: 0 DownloadFolderStructure (none -> `i64 version=0` + JSON), 1 ReadFileContent (path -> raw bytes, no version prefix).
- ReadFileContent path is `/BuildAndExitSilent/Settings`: **a leading `/`**, then the project name as root segment. The spec's "path without twinbasic: prefix" omits the slash. The Settings file was read twice (1,792 B JSON, identical to push 243's settings).
- Tree JSON `{"name":"","entries":[{"name":"BuildAndExitSilent","entries":[...]}]}`: the root name is empty and holds one entry, the project. 73 folders, 485 files below it. `specialItemId` 1 References (readOnly), 2 Resources, 3 Sources, 4 Settings (hidden), 5 ImportedTypeLibraries, 6 Miscellaneous, 7 Packages. Reference entries are named `stdole<U+241E>00020430-0000-0000-C000-000000000046_2_0` (U+241E is the separator). Not in the spec.
- Pushes 255/254/253: none observed.

## 4. language (lsp) -- one CONTRADICTION

- **`"jsonrpc":"2.0"` IS present on server->client messages** (both captured: a server request and a notification). The spec's "no `jsonrpc` field" does not hold for the server direction. The client never sends it (no `jsonrpc` string in `ide/main.js` BETA 995), and the capture holds no client language frame. Both server frames are plain single objects, not batches.
- `custom/provideCustomControls` arrives as a **server request with `id:1`**: `{jsonrpc, id:1, method, params:{customControls:[25 x {clsid,name,isWindowsControl,package,iconData}], customForms:[]}}`, 39,647 B, all 25 `package:"VB"`. No reply from the client in the capture (matches "IDE never replies").
- `textDocument/publishDiagnostics` matches the spec: `{jsonrpc, method, params:{uri, diagnostics[{range{start{line,character},end}, code, message, severity}], errorCount, warningCount, hintCount, infoCount, docVersion}}` (key order as listed; no `version`). Capture: uri `twinbasic:/BuildAndExitSilent/Sources/Startup.twin`, docVersion 0, counts 1/0/0/0, one diagnostic `Error 7:8-7:23 TB5079 "Unrecognized symbol 'NoSuchProcedure'"`, severity 1 = Error (0-based positions). The JSON is hand-assembled by the server (`"TB5079", "message"` and `"docVersion":0 }` carry stray spaces).

## 5. debugger -- CONFIRMED, with additions

- Client frames are **text** (opcode 1), as the spec infers: `{"seq":0,"type":"request","command":"threads","arguments":{}}`, seq 0..3 (`threads`, `getFontsList`, `stackTrace` x2). This settles open question 2 for this channel (root/fs client frames are binary).
- Server frames: ten single objects, each a plain JSON text starting `{` (opcode 2). The spec's batch frame (`ea ea ea ff, i32 length, json`) does not occur in run10, but **run12 confirms it** (section 7): the `threads` response arrived as a batch holding one object, so a batch is used even for a single object. It went out 0.14 ms after the `compilationStarted 00000001` event; in run10 the same response followed the event by 3.9 ms and was unwrapped, which suggests the server batches whatever is queued behind a send still in progress.
- Responses carry `seq` (server counter 1,2,3,4) and `command` in addition to the spec's `type,request_seq,success,body|message`: `{"type":"response","seq":1,"request_seq":0,"success":true,"command":"threads","body":{...}}`. Events have no `seq`: `{"type":"event","event":"compilationStarted","body":{"compileId":"00000000"}}` (8-digit zero-padded string; two fired, `00000000` right after connect and `00000001` 0.07 ms after the StartCompiler request, both before any debugger request). Confirms `compilationStarted` is on the debugger channel.
- `threads` body: `[{id:0,name:"COMPILER [Win32] v0.15.995"},{id:102,name:"MAIN_THREAD [IDLE]"}]`. `stackTrace` on either gives `success:false` with `message` ("thread not found", "not currently debugging this thread"). `getFontsList` body `{fonts:[343 names]}`. Replies arrive 0.03-0.9 ms after their requests (`threads` +0.069, `getFontsList` +0.895, the two `stackTrace` +0.034 and +0.077).
- No `jsonrpc` field on the debugger channel.

## 6. Open questions of the spec, as the capture leaves them

- Q2 (text vs binary): client JSON frames are text, server frames binary, root/fs binary both ways. Settled for debugger; language client side untested.
- Q3 (`GetPackagesList` entry format): settled, see "Package id strings".
- Q4 (package data type): base64 text on this host.
- Q7 (liveBackup): the port is allocated by the compiler (43279 on #10) and nothing connected to it.
- Q9 (keep-alive): no ping/pong/close frame in the capture.

## 7. Diagnostics under load (run11, run12)

Project `projects/diag-load/` (src packed with `scripts/impexp.mjs import`): three modules, `Startup.twin` (2 TB5079 errors, TB0012 hex literal, TB0003 + TB0016 from an implicit `ReDim`), `Other.twin` (TB0001 DefType, TB5098), `Clean.twin` (nothing). run11 used default severities (and a misplaced `DefInt` that gave TB5182 instead of TB0001); run12 set `project.warnings` to make TB0012 an error, TB0003 a hint and TB0016 info. Both decode with 0 UNPARSED. tbbuild's DOM-scraped totals agree with the wire in both runs (run12: 4 errors, 1 warning, 1 hint, 1 info).

- **One `publishDiagnostics` per source file, clean files included.** run12 sent three, 0.2 ms apart: Startup (3/0/1/1), Other (1/1/0/0), Clean (0/0/0/0, `diagnostics:[]`). The `Settings` file gets none. Per-file counts sum to the project totals. Order is not alphabetical (Startup, Other, Clean in both runs); presumably project order.
- **Severity numbers: 1 Error, 2 Warning, 3 Info, 4 Hint, and they follow the project's settings.** TB0012 set to error arrives as severity 1 and counts in `errorCount`; TB0003 as 4 / `hintCount`; TB0016 as 3 / `infoCount`. The server applies the overrides; the client does nothing with them.
- **Ranges can be zero-length.** TB0001 is `3:14-3:14` (end of the `DefInt A-Z` line), TB5182 in run11 `1:0-1:0`. Two diagnostics can share a range (TB0003 and TB0016, both `6:14-6:17`).
- **No compile-finished signal exists.** Order on the wire: `compilationStarted 00000000` (debugger), `00000001` 1 ms later, then the publishDiagnostics batch about 6 ms after that, and nothing more on any channel. `main.js` has handlers for only `clearDebugConsole, compilationStarted, continued, output, procMonInfo, setBuildProgress, setStatusProgress, stopped, thread`, and neither progress event fired during a compile. `docVersion` is 0 throughout and the diagnostics carry no compileId.
  - **So the completion test for a headless client** is: after the latest `compilationStarted`, a `publishDiagnostics` has arrived for every `.twin` file in the fs tree (DownloadFolderStructure). A recompile republishes every file, and an overtaken compile stops publishing partway through (section 8), so this test works only when it counts from the latest `compilationStarted`.
- **Project settings key** for warning severities, from main.js's settings editor: `"project.warnings": {warnings:[], ignored:[], errors:[], hints:[], info:[]}`, arrays of `"TB00nn"` ids. Defaults not listed there come from main.js (`TB0015`/`TB0030` hint; `TB0018-0021`, `TB0024`, `TB0025`, `TB0029` ignored). The full list is main.js's `warningsTable`.

## 8. An edit session (run13)

`probe/session.mjs probe/scenarios/edit1.mjs` over `projects/diag-load`. Each step is marked in `run13.marks`, and `app-run13.txt` is the merged timeline. 262 messages (root 44, fs 33, language 161, debugger 33), **0 UNPARSED**. Times below are ms from the first packet.

### Recompiles and diagnostics

- **Every recompile republishes every source file.** Each edit to Startup.twin was followed by publishDiagnostics for Startup, Other and Clean, in that order. The edited file's `docVersion` is the didChangeV2 version, and every other file carries 0.
- **Every change to the project's text is a compile:** one `compilationStarted` (compileId +1, hex) per didChangeV2, per WriteFileContent and per fs create, move, rename or delete. Creating a folder and `SaveProject` start none. Completion, hover and definition requests start none.
  - **Except that didChangeV2s arriving together start one compile between them** (run15): three with version 18 arrived within 0.15 ms and started only `0E`, and a fourth 0.2 ms later started `0F`.
- **Order within one edit:** completion request (typing only), then didChangeV2, then `compilationStarted` 0.1 ms later, then the edited file's diagnostics 3-5 ms later, then the didChangeV2 reply, then the completion reply, then the other files' diagnostics.
- **A compile that a newer one overtakes stops publishing partway through.** At 20798-20815 a didChangeV2 burst started compiles `0E`, `0F`, `10` and `11`. `0E` published all three files, `0F` published nothing, `10` published only Startup, and `11` published all three. So the completion test from section 7 must count from the **latest** `compilationStarted`. It holds with that rule.
- **A renamed, moved or deleted file's old URI is never cleared.** After the move and the rename the compiler published under the new URIs (`Sub/Added.twin`, `Other2.twin`). The old URIs got no empty publish, and neither did the deleted file. A client clears them itself, from the fs `ItemDeleted` push.

### language, client side (first capture of it)

- **didChangeV2:** `params = {textDocument:{uri:"twinbasic:/…", version}, contentChanges:"", isActiveEditor, caretColumn, caretLine, activeDebugLines}`, and the **full file text** follows the JSON in the same frame (`":<len>,<json><text>"`). It is not a diff. `contentChanges` is the empty string on the wire.
  - **One request in flight per file** (not so for typing: section 13, "The repeated didChangeV2"). Typing 150 ms apart sent one per key (versions 4, 5, 6). Typing about 25 ms apart sent versions 13 and 17 and skipped 14-16, because main.js keeps only the latest change while one is pending (`pendingChangeConfirmation` / `queuedChange`).
  - The reply's `result` has `semanticTokens, lineSeperators, codeLens, breakpoints, symbols, scopes, extraDecorations`: the getDecorations shape.
  - **Explained in section 13** (the page's per-change timers, not the `.`): after the `.` keystroke the IDE sent three more didChangeV2 with the same version 18, text and caret (20804.0, 20804.1, 20811.1). Each started a compile. It recurs: run15 sent the same three repeats, at 18089.9, 18089.9 and 18090.1.
- **completion** is sent on every typed key, before that key's didChangeV2, so its `version` is the one the server has not seen yet. Params: `{textDocument:{uri:"/P/…" (no twinbasic: prefix), version}, position:{line, character: start of the word}, context:{triggerCharacter}, origCaretLine, origCaretColumn}`.
  - The reply is `{lazyRequestId, items:[{l, t, i|p}], isIncomplete, exactMatchFound?, signatures?}`. The bare-word list holds 1,508 items, and `Debug.` returned 4. After `Twice(` the reply carried `signatures:[{label:"Function Twice(ByVal n As Long) As Long", doc, params}]`; signature help travels inside completion replies.
  - Ctrl+Space sent one more completion (stale version, same position). With one match the IDE inserted `Twice(` itself.
- **lazyCompletion** `{lazyRequestId, requests:[{x, i}]}` resolves list item `i` to `{results:[{x, type, uri, line}]}`, its declaration.
- **hover:** the Monaco action `editor.action.showHover` and a direct `lspSocket.request` both send `textDocument/hover` with `{textDocument:{uri:"twinbasic:/…"}, position}`. The reply is `{contents:{kind:"markdown", value:"*local variable* Dim v As Long"}, range, selectionRange}`, 0.2 ms.
- **definition** (F12) replies with one object `{uri, range, selectionRange}`, not an array.
- **Editor switches** send `getDecorations`, `getSemanticTokens` (bare URI, `pages:[-1,0,1]`) and `foldingRange`, plus root `NotifyChangedActiveEditor`. `foldingRange` also follows each burst of edits by about 200 ms. Moving the open file sent a `textDocument/didClose` notification for its old URI.
- Not seen: didOpen, signatureHelp, rename, setObjectListVisibleRange/Filter.

### fs

- **Save** (`tbProject_SaveAllChanges`, what Ctrl+S runs): `WriteFileContent(2)` per dirty editor (`i` = ideVersionId 18, `j` = 0, full text), reply code 0, then `SaveProject(8)`, reply **code 1** after 10-11 ms. The WriteFileContent starts a compile and a full republish. A save with nothing dirty sends SaveProject only. **VerifyFileContent(7) is never sent**, because main.js's `verifyServerDocuments` is a stub. The file made by CreateFileWithContent was not rewritten on save.
- **Create file** `CreateFileWithContent(3) i=0 j=0 path content`: push 255 FileCreated, then the reply with the same FSVersion. **Create folder** `CreateFolder(4)`: push 254, then the reply. **Delete** `Delete(5)`: push 253, then the reply.
- **Move and rename are both `MoveItem(6)`**, and the server reports them as **FileCreated(new) at N, then ItemDeleted(old) at N+1**, then the reply at N+1. The pushes always arrive before the reply.
- FSVersion rises by 1 per push, from 0 at load, and a reply carries the last one.
- **`ReadFileContent(1)` is answered code 0, or 1 for a file held in the system's ANSI code page** (a `.bas`, a `.cls`), with the
  bytes either way, and a negative code for an error (BETA 1064, 2026-12-29; plan/PLAN-project-model.md). A file with
  unsaved edits is given as edited, once the page has sent the edit.
- **A moved folder** is pushed as FolderCreated(new), a FileCreated for each file in it, then ItemDeleted(old). A push's
  payload is the FSVersion (i64), for a file or a folder made its flags (i32), and the path.

### root and debugger after the handshake

- root: `LiveUpdateLanguage` (on the first editor open, 13.8 KB) and `NotifyChangedActiveEditor` (`a="CodeEditor"`, `b=uri`, `j` a counter 1, 2, 3, not an index). No root pushes after KeyValidationResult, and none around saves.
- debugger: only `compilationStarted` events and one `threads` request. No `setStatusProgress`, `setBuildProgress` or `output` in a session without a build or a run.

## 9. The completion test on the live stream (run14, run15)

`session.mjs` now serves a named pipe that every probed process streams its records to (`live.mjs`), and the section 7 test runs on it as the records arrive. run14 is a plain load-and-compile, and run15 is `edit1.mjs` again, waiting on the wire after each step.

- **The test finds the end of every compile exactly.** Replayed with `live-replay.mjs`, run10 to run15 have 43 compiles that publish every file, and the test resolves on the last publishDiagnostics of each one. The 9 overtaken compiles (`00000000` in every run, run13's `0F` and `10`, and run15's `0E`) never resolve it. Live, run14 and run15 resolved at the same events as their replays.
- **The stream loses nothing.** run14 and run15 each have every socket record of the `.sock` file on the stream (168 and 370), and every line of the text log (1,249 each), with none missing or extra. All 7 processes connected to the pipe. The IDE starts each child with `env` NULL, so each one inherits `TBPROBE_PIPE`.
- **A diag-load compile takes 4-5 ms** from `compilationStarted` to its last publish: run14 5.2 ms, run15 3.9 ms.
- **tbbuild's DOM rule reports 5.1-5.3 s after the wire:** run14 5,347 ms, run15 5,087 ms, and 5.1 s in a smoke run. The gap is the DOM rule's own settle window, not DOM latency. `waitForCompile` polls once a second and needs five equal readings in a row, so it cannot answer sooner than 5 s after the last change. The IDE gives the page no completion signal to wait on instead (section 7).
- **After an edit, wait for the compile to settle, not only to finish.** Each keystroke starts its own compile, so "the latest compile is done" can be true just before the next key's compile starts. `compileSettled` waits for the latest compile to be done, then for 300 ms with no newer `compilationStarted`. In run15 every compile a step started began within 25 ms of the step's last key or call:

  | step | compiles | settled after the first start |
  |---|---|---|
  | type `X` | 1 | 5.5 ms |
  | type `abc`, 150 ms apart | 3 | 355.5 ms |
  | delete line 8 | 1 | 3.7 ms |
  | Enter, `Tw`, 500 ms, Ctrl+Space | 4 | 617.4 ms |
  | Enter, `Debug.` | 5 | 121.9 ms |
  | save (one dirty editor) | 1 | 4.1 ms |
  | create module | 1 | 7.8 ms |
  | move, rename, delete a file | 1 each | 6.2, 5.5, 3.9 ms |

  Opening a file, Escape, both hovers, F12, a new folder and the second save started none.
- **The page's own frames can be read through CDP, so the test needs no probe** (run16, `scenarios/cdp-ws.mjs`). The scenario enabled CDP's Network domain after the initial compile, when the page's sockets already existed, and then typed one key.
  - **Frames of sockets created before `Network.enable` are reported.** There were 23 frames on the compiler's 4 sockets, and no `webSocketCreated` event, so no socket URLs.
  - `webSocketFrameReceived` carries each server message whole: binary, as base64 in `payloadData`, and decoded by the same parser as the capture. The client's frames show as text on language and debugger and binary on root and fs, as on the wire.
  - **CDP saw the keystroke's compile exactly as the wire did:** `compilationStarted 00000002` and the same 3 publishDiagnostics, in the same order.
  - **A compile can end with no publish at all.** In the `bugs/filed/interface-extends-itself` project, opened by tbbuild, the compiler sent `compilationStarted` `00000000` and `00000001` and never published a diagnostic for any file. The status bar stayed OPERATIONAL at 0/0/0/0. The test then never resolves, and a client has to fall back on something else; tbbuild's DOM rule reports it clean.
  - **CDP's `timestamp` is on the probe's clock** (both are QueryPerformanceCounter): seconds × 10^6 is directly comparable with a capture's microseconds. The page received the first publish 0.4 ms after the compiler sent it, and the other two 23.1 and 24.7 ms after. The timestamp is taken when the renderer handles the message, so this is probably the page's main thread being busy, not the network.

## 10. A debugger session: F5 to a run-time error, then Stop (run17 to run34)

`scenarios/assert-stop.mjs` over `projects/assert`: `Main` prints, calls `TestPadLeft`, whose `Assert.Exact.AreEqual` fails. The first live debugger traffic in a capture (next job 2).

- **F5** (`executeIdeCommand("tbDebug_StartOrContinue")`) sends `continue {threadId:-1}` the first time, and `{threadId:102}` (the main thread) after. The server batches `output {output:"Executing 'Main'...\r\n", isExecutingHeader:true}`, `started_execution {reason:"started", threadId:102}`, `continued {threadId:102, allThreadsContinued:false}` and `thread {reason:"started", threadId:102}`; each `Debug.Print` is an `output` with a `time` ("21:22:23.270").
- **The error**, 2-4.5 ms after the `continue`: `stopped_at_error {preserveFocusHint:false, allThreadsStopped:false, threadId:102, reason:"exception", description:"Error", text:"Assertion FAILED", headerText:"Run-time error -353703420 (EAEAEA04)"}`.
- **The client then asks**, in order: `threads` twice (now `MAIN_THREAD [EXECUTING]`); `stackTrace {threadId:102}` (frames `{id, name:"TestPadLeft", source:{name, path:"twinbasic:/AssertProbe/Sources/Startup.twin"}, line:13, ...}`); `readProcessData {start:"0", length:512}` (`{data:[]}`); `scopes {frameId}` (`[{name:"Locals", variablesReference, expensive:false}]`); `variables {variablesReference}` (`[{name:"{no members}", value:"", type:"", variablesReference:0}]`). **The error panel is drawn after the `variables` reply.**
  - When the file is not open yet, the open is interleaved: fs `ReadFileContent`, root `LiveUpdateLanguage`(37), language `textDocument/getDecorations` (code lenses, `lineSeperators`), root `AllowFocusOnIDE`(36) twice and `NotifyChangedActiveEditor`(33), and after the panel `textDocument/getSemanticTokens` (`pages:[-1, 0, 1]`) and `textDocument/foldingRange`. The IDE's second reveal of the line follows the semantic tokens, and moves the panel (RESUME.md, the assert lane).
- **Stop**, from the panel's button or `tbDebug_Stop`, sends `terminate {threadId:102}`. The server sends `continued`, `continued_at_error {reason:"breakpoint", description:"Breakpoint", text:""}` and the `terminate` response; then the rest of the program runs (its `output`s: the lines after the failed assertion print). **Only then is the original `continue` answered**, as `{type:"response", request_seq:<the continue's seq>, success:false, command:"evaluate", message:"(time taken: 5.4161246s)"}`: the command name says `evaluate`, and `success` is false. Then `output "[DEBUGGER] global variables have been cleared\r\n"`, `stopped_execution {reason:"started", threadId:102}` and `thread`; the client asks `threads` twice (`MAIN_THREAD [IDLE]`).
- A click that missed the button sent nothing at all; a `terminate` reached the compiler 9-80 ms after a click or the command, depending on how busy the page was.

## 11. Breakpoints, steps, values, the console, a build, a compiler restart (run35 to run38)

`scenarios/debug1.mjs` over `projects/debug1` (run35), `debug2.mjs` over `projects/debug2` (run36), `bp-restart.mjs` over debug2 (run37) and `idle-break.mjs` over `projects/idlebreak` (run38), each started with `session.mjs --src`, which packs the tree with an explicit build path. Each step prints the compiler channels' traffic (`steps.mjs`); `app-run35..38.txt` hold all of it, and nothing failed to decode (run35: 526 messages, 0 unparsed). Which IDE command or page function sends what is in PROTOCOL-client.md section 3.6. `transferSize` in a decoded object is added by `applayer.mjs`, as the page adds it; it is not on the wire.

### Breakpoints

- F9 (`tbDebug_ToggleBreakpoint`) sends at once one language `textDocument/didChangeV2 {textDocument:{uri, version}, contentChanges:null, simpleBreakpoints:[<1-based lines>], isActiveEditor:true, caretColumn, caretLine, activeDebugLines:[{frameId:<a string>, lineNumber}]}`, answered `{}`. The version stays 2 through every toggle. `activeDebugLines` still holds the last stop's frames after the run has ended.
- `getDecorations`' reply lists them as `breakpoints:[{id, line}]`, 1-based. The page asks for it whenever a file becomes the active editor, so the margin follows the compiler.
- Clear All (`tbDebug_BreakpointsClear`) sends debugger `clearAllBreakpoints {}`, answered with success and no body, and no didChangeV2.
- **A compiler restart replays the page's breakpoint log, which Clear All is not in.** With unsaved changes the restart loads the project with root `LoadProjectFromMemory` (2) and `InMemoryFileSystemBase64` (41), and the page then sends every breakpoint change since the last save, in order, as `didChangeV2 {version:0, contentChanges:null, simpleBreakpoints, isActiveEditor:false, caretColumn:0, caretLine:0}` (no activeDebugLines); then one `didChangeV2 {uri:<no "twinbasic:">, version:0, contentChanges:"", caretLine:0, caretColumn:0, fullSaveSync:true}` per file, then StartCompiler. After a save it sends `LoadProject` (1) and replays nothing, and the saved file carries the breakpoints. The log is never trimmed: phase B's restart replayed A's toggle too, four entries in all. run37, Startup.twin line 24, with Main's raised error on 26:

  | phase | before the restart | glyphs after | F5 stops at |
  |---|---|---|---|
  | A | F9 on, Clear All | [24] | the breakpoint, 24 |
  | B | F9 on, F9 off | [] | the error, 26 |
  | C | F9 on, Clear All, Save | [] | the error, 26 |
  | D | F9 on, Save | [24] | the breakpoint, 24 |

  A is a defect of the IDE (RESUME.md, the bug candidates).

### Run control

- **F5 from idle** sends `continue {threadId:-1}` (102 after a compiler restart: the page keeps the last thread). The server sends `output "Executing 'Main'..." (isExecutingHeader)`, `started_execution {reason:"started", threadId}`, `continued`, `thread {reason:"started"}`, then a **bodiless `started_execution` and `stopped_execution` pair**, then the program. The pair comes again as a run ends, before `output "[DEBUGGER] global variables have been cleared"` and the run's own `stopped_execution {reason:"started", threadId}`. The page's counters balance, so it changes nothing there; a wait for a run's end must require the body (`steps.mjs` `isEnd`). That the pair is the module-level initialisation and the clearing, each run as an execution of its own, is an inference.
- **The `continue` that started a run is answered only when the run ends**, as `{command:"evaluate", success:false, message:"(time taken: 39.5142313s)"}`, or `message:"aborted"` when the run was stopped. `runCodeUnderCursor` is answered the same way. A `continue` while stopped is answered at once, `{command:"continue", success:true, body:{allThreadsContinued:false}}`.
- **Every stop but two is `stopped_at_breakpoint {reason:"breakpoint", description:"Breakpoint", text:""}`**: a breakpoint, each step and a pause alike. A console line that ran code stops with `stopped` (same body), an error with `stopped_at_error`. Resuming sends `continued_at_breakpoint` (or `continued_at_error`, also with reason "breakpoint") first.
- `stepIn` / `next` / `stepOut {threadId}` are answered `{success:true}` with no body, then `continued_at_breakpoint` and `stopped_at_breakpoint`, all within 0.2 ms. Step into from `values(i - 1) = Square(i)` stopped on Square's first statement, not on its `Function` line; step over its last statement went to the caller's next line, past the rest of the calling line (44 to 30). Step out from Main ran to the breakpoint's next hit.
- `pause {threadId}` (Ctrl+Break) is answered with success, then `stopped_at_breakpoint`, in Spin's loop on `Loop`.
- `setDebugExecutionLine {threadId, lineNumber}` (Ctrl+F9) gives `continued_at_breakpoint` and `stopped_at_breakpoint` at that line, and **is never answered**, so the page's callback, which prints the reply's message, never runs.
- `ignoreAndResumeNext {threadId}` (the error panel's Ignore) is answered `{success:true, body:{allThreadsContinued:false}}`, then `continued_at_error`, and the program goes on past the error.
- `terminate {threadId}` at a breakpoint gives `continued`, `continued_at_breakpoint`, its success, the run's `continue` answered "aborted", the end pair, the clearing and `stopped_execution`: the whole run ends (Touch's caller printed nothing more). While the code runs, it is answered at once, with the same end and no `continued` events.
- `runCodeUnderCursor {uri:"/DebugProbe/Sources/Startup.twin" (no scheme), line, character}` (F6, cursor in Spin) gives `output "Executing 'DebugProbe.Startup.Spin'..."` and the rest of an F5's sequence.

### What the page asks at every stop

`threads` twice; `stackTrace {threadId}` (frames `{id, name, source:{name, path}, line, column:1, canRestart:false}`, innermost first); `readProcessData {start:"0", length:512}`, answered `{data:[]}`; root `AllowFocusOnIDE` (36); `scopes {frameId}`, answered `[{name:"Locals", variablesReference, expensive:false}]`; one `evaluate {context:"watch"}` per watch; and `variables` for Locals, which is open by default. A stop in a file that is not the active editor adds `getDecorations`, `getSemanticTokens` and `foldingRange` for it. Frame ids and variablesReferences are 39-bit numbers (438086664196); a variablesReference is new at every stop, a frame keeps its id for the run.

### Values

- `variables` items are `{name, value, type, variablesReference, altValue[, altValueIsPointer]}`. altValue is the raw value in hex: `&H00000005` for a Long, `&H3FE0000000000000` for the Double 0.5, and the BSTR's address, with `altValueIsPointer:true`, for a String. An array (`{array o...`) opens to `(0)`, `(1)`, `(2)`; a UDT (`{user defined type, 8 bytes}`, type `Point`) to its fields; a Collection (`{object: <decimal address>}`, type `_Collection`) to Count, KeyCountHint and KeyCompareMode (`vbTextCompare`, type `VbCompareMethod`), not to its items.
- `setVariable {variablesReference:<the scope's>, name, value:"100"}` is answered `{success:true, body:{name, value, type, variablesReference, altValue}}`, and the change holds: the program printed 109, 100 + 9.
- A watch, `evaluate {expression, context:"watch", frameId}`, is answered `{success:true, body:{result:"0", type:"Variant [Long]", variablesReference:0}}` and does not run the thread. A name out of scope: `success:false, message:"(compile error: Unrecognized symbol 'p')"`.
- A hover, `evaluate {expression:"total", context:"hover", frameId}`, goes out 0.5 s after the mouse stops on the name, and is answered `body:{result:{name:"", value:"5", type:"Variant [pointer to Long]", variablesReference:0, altValue, altValueIsPointer:true}}`: `result` is an object here and a string for a watch.
- **A UDT cannot be evaluated.** A watch on `p`, or `? p` in the console, fails 60 ms later with `message:"(compile error: codegen error; check for compilation errors)"`, after an `output "[LINKER] compilation (codegen) error detected in 'Startup.{temp_procedure}' at line #1"`, which the DEBUG CONSOLE therefore prints at every stop while the watch exists. `p.X` works. A defect candidate (RESUME.md).

### The DEBUG CONSOLE

- A line goes out as `evaluate {expression:<the line as typed>, frameId}`, with no context, and **runs the thread**: `continued`, `thread`, the line's own output (`? total` printed `output " 0 "`), the reply `{command:"evaluate", success:false, message:"(time taken: 0.0000575s)"}`, which the console prints, then `stopped`; and the page asks everything a stop asks again. A compile error comes back in the message, `(compile error: Unrecognized symbol 'NoSuchThing')`, or for `total` alone `(compile error: Expression is neither used nor assigned)`; the thread still continues and stops. An assignment (`label = "changed"`, `KeepGoing = False`) takes effect, and a call runs (`? Square(7)` printed " 49 ").
- `Debug.Cls` sends a bodiless `clearDebugConsole` between the outputs around it.
- Completions: each key sends `completions {text, column:<1-based start of the word>, line:1, wordLength, context:{triggerCharacter}, frameId}`, answered `{targets:[{l, t, i}], lazyRequestId}`. A plain word got `targets:[]` at every length ("? t" to "? tot", "? i" to "? items"; section 12: after `? ` the server never offers names); after a dot ("? items.") the members came, with `Me`, `stdole` and `VBA` first. The page then sent language `textDocument/lazyCompletion {lazyRequestId, requests:[{x, i}]}`, answered `{jsonrpc:"2.0", id:"11"` (a string), `results:[{x, type?, uri?, line?}]}`, the uris being package sources (`/DebugProbe2/Packages/VB/Packages/VBA/Sources/Collection.twin`, line 83).

### Build

- `tbBuild_Start` sends `doBuild {projectFullPath, cleanOnly:false, ignoreOldBuild:false}` (no `cmd`). The server sends `started_execution`, `output "[BUILD] Starting..."`, `output "[LINKER] SUCCESS created output file '<path>'"`, an output holding the Launch link's HTML, the reply `{command:"doBuild", success:true}` 24 ms after the request, root push BuildCompleted (236) with no payload, `stopped_execution` and `thread`.
- `tbBuild_Clean` sends `doBuild {cleanOnly:true}`: `output "[BUILD-CLEAN] build cleanup completed."` and success, in 0.6 ms.

### A break inside DoEvents (run38)

A `pause` that lands while the program is in `DoEvents` stops in the VB package's `IdleMessageLoopBreakpoint` (`/<Project>/Packages/VB/Sources/SUPPORT/IdleMessageLoopBreak.twin`, line 5, `[SpecialCompilerBinding(4)] [Debuggable(True)]`), with the user's procedure below it on the stack, and the page opens that file. **Any evaluation there ends the run**: the `continue` that started it is answered `message:"(runtime error -2147467259: NATIVE EXCEPTION: ACCESS_VIOLATION)"`, 0.9 to 2.3 ms after the evaluation's request, followed by the end pair, the clearing, `stopped_execution`, and an `output "0001 <time> NATIVE EXCEPTION: ACCESS_VIOLATION {unknown} [$1EBD9288:twinBASIC_win32.dll+001D9288]"` with color 16580608; the evaluation itself is never answered. The page keeps `atBreakpoint` at 1, so it goes on showing a paused run. `scenarios/idle-break.mjs` over `projects/idlebreak` (a loop that calls DoEvents on every pass), each phase after a compiler restart, every break landing there on the first try:

| phase | done after the break | result |
|---|---|---|
| P1 | nothing, 2 s | the run lives |
| P2 | `? 1` in the console | ACCESS_VIOLATION, the run ends |
| P3 | `? n` in the console | the same |
| P4 | F5 | `continue`, answered, then `continued_at_breakpoint` and at once (0.04 ms) `stopped_at_breakpoint` again, now in Main on the line after DoEvents (`Loop`): the break takes effect in the user's code once DoEvents returns |
| P5 | a watch on `n`, added before the run | the same as P2, from the page's own watch request |

At P4's second stop, in Main, evaluating works: the docs repo's `break-into` lane enters `? 1` there and gets `1`. The page shows the crash as break mode kept: the yellow line and arrow (`activeDebugLineClass`, `marginGlyph breakingGlyph`) stay on the package's line 5, Stop and the step buttons stay enabled and Break disabled, while `codeExecuting` is 0.

The same happened in a second run of `debug1.mjs`, whose break landed in Spin's `DoEvents` (run35's had landed on `Loop`): its three watches ended the run, and every later step failed. A defect candidate (RESUME.md).

### Still not seen

A reply to `setDebugExecutionLine`. `setBuildProgress` and `procMonInfo` came in run40 to run43, and nothing sends `setStatusProgress` (section 12).

## 12. The process monitor, LLVM build progress, the console's completions (run39 to run44)

`scenarios/procmon.mjs` over `projects/procmon` (run39, whose program did not compile, and run40), `llvm-build.mjs` over `projects/llvmbuild` (run42) and `projects/llvmbig` (run43: ten generated modules of 30 procedures, `projects/llvmbig/gen.mjs`), and `completions.mjs` over `projects/debug2` (run41, and run44 with more cases), each started with `session.mjs --src`. All six decode with 0 unparsed (297, 192, 322, 123, 143 and 439 messages).

### procMonInfo (run39, run40)

- **An IDE option turns it on.** `showDebuggerMemUsage` ("IDE: Show memory and resource usage", default off) is bit 3 (0x08) of root Initialize's flags. run40's scenario set it in the page and restarted the compiler, then set it back and restarted again: the three compilers got flags 0x10, 0x18 and 0x10, and only the one with 0x18 sent procMonInfo, none in 6 s before it or after it. Changing the option in the options dialog restarts the compiler (main.js @585210), and `allProjectsLoaded` shows the status bar's `#statusMemUsage` only when it is on (@1054221). That is why run10 to run38 had none.
- **One event every 1.00 to 1.06 s** (median 1.01 s), on the compiler's own thread, idle, while the program runs and while it is paused at an error alike (run39's 90 in 90 s at the error): `{"gdi":16,"user":98,"mem10":1757}`, in that key order, with `"gdiLimitReached":true` added once the compiler's own test brush fails. The sender (the compiler DLL's 1EBB5AF0 to 1EBB5F30 in `core_annot_all.txt`) gets the memory figure through ntdll's `NtQueryInformationProcess`, creates and deletes a solid brush to test the GDI limit, sends, and sleeps.
- **The counts are the compiler process's**, which runs the program. run40's Main took them from 16 GDI, 98 USER and 184.2 to 516, 149 and 184.3 after 500 brushes and 50 hidden windows, to 233.1 after touching 50,000,000 bytes (+48.8: tenths of a MiB rather than of a MB, if every touched page counts), to 10000 GDI with `gdiLimitReached` in 3 events after brushes until `CreateSolidBrush` refused, then to 26, 98 and 184.7 once everything was freed (10 GDI objects more than before the run). The run took 15.2 s and had 15 events.
- The page writes `mem10/10`, `user` and `gdi` into `#memUsage`, `#userObjects` and `#gdiObjects` at each event, and on the first `gdiLimitReached` prints in the DEBUG CONSOLE, with class `criticalError`, "GDI HANDLE LIMIT EXCEEDED (10000) — DEBUGGER STABILITY COMPROMISED.  RESTART THE COMPILER." (`g_GDILimitWarned` keeps it to once). With the option off the fields hold "?" and are hidden; switched off again, they are hidden with their last values.

### setBuildProgress (run42, run43)

- **Sent only by an LLVM build** (`compiler.buildOptions` containing `+llvm`): the compiler's strings have the event name only beside `"text":"Compiling with LLVM...","percent10":0`, `"text":"Compiling with LLVM...","percent10":` and `"text":"","percent10":-10`. run42's first build: `doBuild`, `started_execution`, `[BUILD] Starting...`, then `{"text":"Compiling with LLVM...","percent10":0}` 3 ms after the request, another with percent10 0 at +343 ms, `{"text":"","percent10":-10}` at +452 ms, and the rest as a build without LLVM (section 11): `[LINKER] SUCCESS`, the Launch link, the reply, BuildCompleted.
- **Steps are by time, not by unit of work.** run43's first build (311 procedures in 11 files) sent 14 in 1.79 s: percent10 `0 55 133 218 307 395 480 571 643 709 774 862 941 -10`, the first step 466 ms after the 0 and every later one, -10 included, 108 to 112 ms after the one before. That is neither one per file nor one per procedure, and the last step before -10 was 94.1%. The sender reads `GetTickCount` before the loop and after it.
- **A rebuild sends 0 and -10 within 6 ms**, and so does a build after Clean (run42, run43): the compiler starts its LLVM cache with `--cache=1`, and nothing was compiled again.
- The page ignores `text`. Each event with percent10 >= 0 calls `showModalProgressIndicator(false, true, true, "Compiling...")`, which closes the modal and draws it again, then `setModalProgress(percent10/10)`; -10 calls `hideModalDialog()` (the calls were recorded in the page).
- BETA 987 is the first installed build whose compiler has `setBuildProgress`, and its main.js the first with handlers for it and for `setStatusProgress`; 983 and earlier have neither.

### setStatusProgress has no sender

No file of BETA 995 or 987 holds the name, as ANSI or UTF-16: the two compiler DLLs, the IDE DLLs, the LLVM DLLs, `nativedbg`, the stubs, `twinBASIC.exe`. The page's handler (@174645) would call `setStatusProgress(text, percent10/10)` for the status bar's progress, but nothing sends the event.

### The DEBUG CONSOLE's completions (run41, run44)

`completions.mjs` sends `completions` straight through `debugSocket`, in the shape main.js builds from the input (`column` the 1-based start of the word, `triggerCharacter` the character before the caret, `context:{}` at column 1), once with no run and once stopped at debug2's BREAK line in Main:

- **Names come only where a statement could start, or for a Sub call's argument.** `t`, `total`, `  t` (leading spaces), `?t` (no space) and `Touch t` each got the whole scope, unfiltered (the page filters by prefix): 1,442 names with no run (KeepGoing, Main, Helper, Touch, Startup, VBA's procedures and constants, `tbInternal_` names...), and 1,446 stopped in Main, which adds the locals `total`, `items` and `p` and Startup's private `Spin`. `Debug` and `Print` are never in the list. A `triggerCharacter` or its absence changes nothing.
- **After `? ` nothing**: `? `, `? t`, `? tot`, `? Kee`, `? Sp`, `? Hel`, `? vbCr`, `? Sq`, `? (` and `? 1 + t` all got `targets:[]`, with or without a frame, and so did `Print t`, `Debug.Print t`, `Call Sp` and `x = Sq` (x undeclared). `KeepGoing = t` got `True` and `False`. `? name` is how the console is used, so in practice it offers no names (run36); the same word without the space gets them all. A defect candidate (RESUME.md).
- An empty `text` is refused: `{success:false, message:"bad request"}`.
- After a dot: `? Helper.` gave Helper's `Touch` and seven namespace names (`VBA`, `VBRUN`, `stdole`, `DebugProbe2`, `Me`, `AppGlobalClassProject`, `VB`); `? items.` gave only the seven with no run, and the Collection's members (`Item`, `Add`, `Count`, `Remove`, `_NewEnum`...) as well when stopped, so a variable's members come from its value in the run; `? Debug.` gave only the seven, stopped or not.

## 13. BETA 1055: the designer, liveBackup, the root requests left, binary frames, the repeated didChangeV2 (2026-12-12)

`jobs/protocol.job.json` under Warden: `experiments/webview-ide/s4b/scenario.js`'s scenarios `designer`, `root`,
`raw<N>`, `binary`, `livebackup`, `dot`, `importfile`, `importproj`, `vbp` and `folder`, each `tblaunch ide` with `--wire` on a private desktop, over the form
project (`repro-r1/proj-form`) or `experiments/webview-ide/diag-proj`. The captures (`out/proto-checks/<unit>-wire.sock`)
decode with `probe/decode-app.mjs`, which now decodes the designer and liveBackup channels, with 0 unparsed. The
designer ran on win32 and win64 alike; the rest on win32. All on the compiler's own ports through the relay, which
changes no byte but the Initialize reply's ports. Every page call named below is in BETA 1055's `main.js`.

### The designer (formImage) channel

First capture of it. `designer=BLAH2` (the page's `uniqueFormDesignerId`) in every request; every request is
`reqId -1`, `p4 FORMJSON`, `p5 0`.

| step (page call) | request | answer |
|---|---|---|
| open `ChildBlue.tbform` | `-2` SetDesignerInstance `{gridX, gridY, form:{...73 properties}}` | `-1` FormSnapshot, 62 KB: an array of 11 entries, one per control and the form |
| `changeProperty(g, g.designer, "Caption", ...)` | `-3` `[{controlID:0, propertyName:"Caption", value}, 0]` (the changes, then the control ids) | `-2` ChangeSnapshot, 1 entry: the form, with its picture |
| `insertMenuItem(g, g.designer, ..., "ProtoMenu")` | `-4` `[{controlName:"Menu1", containerControlId:0, controlType:"Menu", controlClsid, controlPackage:"VB", caption}]` | `-2`, 1 entry: `Menu1`, `controlID` 11, no picture |
| `resyncToLiveForm(g)` | `-2` SetDesignerInstance again, the form as the page serialises it | `-1`, 12 entries, the form's `compileId` `00000002` |
| a drop-down list (sent raw; `BorderStyle`, `dispID` 0) | `-6` `{requestID, controls:[0], propertyName, dispID}` | `-3` `{results:[], requestID}`, 0.2 ms |
| closing the tab (`closed`) | `-7`, empty body | none; the socket stayed open the 10 s watched |

- **A snapshot entry** is `{name, data, controlID, windowElementFlags, serialization, ...}`. `data` is a base64 PNG
  for a control with a picture of its own (the form: 7,596 chars) and `""` for the rest (a Label, every Menu). The
  form's entry in a `-1` adds `compileId` and `dpi` (144); the others add `index`, `isInvisibleControl` and
  `isUcInsideActiveProject`.
- **The per-control picture request and its cancellation were not sent.** `getImageFromServer` sends them only
  outside full-form mode, and the first `-1` puts the page in full-form mode for good: on 1055 a resync sends `-2`
  again rather than a picture request per control. PROTOCOL-client.md 2.5's per-control picture frame (`i32
  controlId, ...`) did not occur.

- **A property with a list of its own** (scenario `ippb`, project `projects/form-ocx`, BETA 1063, 2026-12-19). A control that
  implements COM's `IPerPropertyBrowsing` has, in its snapshot entry, `__ippbDispId_<property>` (the dispatch id),
  `__editor_<property>` as `^First|Second|Third` (the names, where an enumeration's begins with `|`) and the property's value as
  the control's display text. `-6` `{requestID, controls:[28], propertyName:"Choice", dispID:1610809344}` is answered `-3`
  `{results:["First","10","Second","20","Third","30"], requestID}`: each name and its cookie. The page sends the chosen cookie
  back in an ordinary `-3` change (`value:20`), with nothing that says it came from a list, and the control gets the value
  its `GetPredefinedValue` gives. A control whose `GetDisplayString` refuses gets no mark. Of the 17 controls of mscomctl,
  mscomct2, richtx32, tabctl32 and msflxgrd, none marks a property.
- **`-7` is not answered, and the designer is gone after it**: a `-6` for it ends the compiler with an access violation (`desclose`,
  in both runs). An AddControl with no class or clsid does the same. The page sends neither.

### liveBackup

The page never connects to it. A connection to `ws://localhost:<liveBackupPort>/<key>/liveBackup` from the page is
accepted, and the compiler sends nothing of its own. Its frames are the root channel's (scenario `lbproto`, BETA 1063,
2026-12-19): the request is `u8 op, i32 id`, the answer `i32 id, i32 code, payload`, one for each request, in order.

| request | answer |
|---|---|
| op 0, any id (`0x11223344`, -2), with nothing after it or 4 or 12 bytes more | the id, code 0, the whole in-memory project (5,617 bytes, magic `1c a5 0b ea`, version 1: the header of section 2) |
| op 1 to 10, 16, 32, 64, 120, 128, 255 | the id, code 0, empty |
| a frame too short for a header (4, 3 or 1 bytes; the text `"x"`) | code 0, empty; the id is what there was of it, filled with zeros |

- **Op 0 gives the project as it is now**, unsaved edits included: its bytes change after an edit in the editor, as root
  41 InMemoryFileSystemBase64's do, which is the same size in base64.
- No op but 0 did anything seen. The first reading of the answer, a leading `i64` of 0, was an id and a code of 0.

### Root requests

| request | sent | answer |
|---|---|---|
| 6 / 7 MultiUpdateStart / End | none | code 0, empty, 0.1 ms |
| 34 NotifyChangedTheme | `"dark"` | **none** in 15 s: the first root request seen unanswered |
| 32 AddinsStateList | none | code 0, JSON `[{name}]`, one per loaded add-in |
| 39 ReadFileDirect | `/<project>/Sources/Clean.twin` | **code 1**, the file's bytes |
| 39 ReadFileDirect | a disk path; `<project>/...` with no leading `/`; a file that does not exist | code 0, empty |
| 42 CreateProcessAndWait | `cmd.exe /c echo proto42` | code 0, `"<stdout>|||<stderr>"`, after push 249 ProcessStarted and 248 ProcessEnded for the child (147 ms). The exit code (3, tried) is not in the answer |
| 14 ExportProject | `i=0`, a folder | code 0 at once; the folder then holds the project's tree, packages included |
| 14 ExportProject | `i=1` (`project.exportVerbose`), a folder | the same files; the console also gets a `[EXPORT]  DONE: <file>` line for each (below) |
| 43 CreateFusionExe | none | code 0, empty, 0.1 ms |
| 5 SaveProjectAs | a path | code 0 at once; no file and no push 237. The next fs SaveProject (8) answers code 1 and writes the project to that path |
| 9 Shutdown, 16 Terminate | none | none: the compiler exits, its sockets close (1006) |
| 10 WaitForSaveProjectCompletion, 21 | none | none in 10 s; the compiler goes on |

- Every root `NotifyModalResult` (26), which the page sends for each add-in job it answers, goes unanswered too, and
  so does `ProgressLogSynchronousResponse` (20).
- **The silence says nothing by itself:** 47, 48, 60, 100, 127 and 200, which no page has a name for, are unanswered in the
  same way, with the 32 behind each answered and the compiler running on (scenario `silent`, BETA 1063, 2026-12-19, with 19,
  20, 21, 25, 26, 29 and 34). So the wire does not show whether the compiler acts on 34 or drops it. The page passes an
  empty callback for 20, 26, 29 and 34, and none for 19: it expects no answer to any of them.
- Not sent: 35, which needs the TBA host. 11, 12, 17, 18, 19, 25, 30, 37, 44, 45 and 46 are below, and why 35 is not sent.

### 30 QueueJob, 45 QueueJob2 and 46 QueueJob3: an add-in's jobs (2026-12-25, BETA 1064)

The docs repo's add-in lanes `sample10`, `keys`, `menus`, `datasheet`, `designers` and `integration` on `tblaunch ide --control`
(57.1), 32 and 64 bits, each IDE with `--wire` (`jobs/control-lanes.job.json`; NOTES.md, "Root requests 30, 45 and 46"). 20
captures, decoded with `probe/decode-app.mjs --beta 1064`: 444 requests 30, 76 of 45 and 164 of 46, every part read, none
unparsed or with bytes left over. **This checks request 30's 1045 layout on the wire.**

- **None of the three is answered.** The page passes an empty callback to each. The compiler acts on them: the add-in's next push
  follows (a toolbar click's 30, then `createToolWindow` 0.14 ms later).
- **`a` is the add-in's `threadJobs` and `b` the `threadJob`,** both as decimal text, from the 242 push that registered the button,
  shortcut, menu, listener, designer or provider. **`seq` counts from 1 for each add-in, across all three requests**: one add-in's
  30s and 46s take turns in one series.

| request | sent when | `i` | `j` | `k` | `s` or `c` |
|---|---|---|---|---|---|
| 30 | a toolbar button, a keyboard shortcut, a menu item clicked | 0 | 0 | 0 | |
| 30 | a menu with `requiresBeforeShowEvent` about to show | 1 | the pending menu's id | 0 | |
| 30 | a tool window's event (`click`; an `onAsync...` event) | the tool window's id (900) | the event's id in its cache | 0 | |
| 30 | an AI conversation started / cancelled | the conversation's id | 0 / 4 | 0 | |
| 45 | a custom designer's event | 0 | | the instance | `s` = `<event>:<instance>[:<argument>]` (below) |
| 46 | a tool window's event whose arguments come with it (`argsIpcCached`) | the tool window's id | the event's id in its cache | 0 | `c` = the event as JSON, `{"argsIpcCached":true}` and its data (`{"start":0,"end":128,...}`) |
| 46 | a source command run | 0 | 0 | 0 | `c` = its arguments as JSON (`["lens",7,{"a":true}]`, `["hover",3]`, `[]`) |
| 46 | a hover, once for each provider | the hover's id, the same for every provider | the line | the column; bit 31 set while debugging | `c` = `twinbasic:/<project>/Sources/<file>` |
| 46 | a CodeLens request | the request's id | 0 | 0 | `c` = `/<project>/Sources/<file>`, no `twinbasic:` |
| 46 | an AI conversation's chunk 1, completion 2, failure 3, tool call 5, thinking 6 | the conversation's id | that number | 0; for a tool call, its number (1, 2) | `c` = the text so far, the failure's reason (`Unknown conversation: 11`), or the tool call as JSON (`{"name":"get_number","arguments":...}`) |

**45's events** are the page's `fileHandler_CustomDesigner` calls: 0 opened (`0:1:/DesignersHost/Sources/Sample.prb`, the path), 1
activated, 2 deactivated, 3 closed, 4 the file's bytes (`4:1:QUJDREU=`, base64), 5 asked to close (the page waits for the add-in
before closing), 6 saved, 7 a TOOLBOX button (`7:2:1`, its id). `k` repeats the instance.

Not captured: 30 from a tool window's close (`closeEventJob`), 45 from `openEditor` with a job, and 46 with 7, a tool's progress,
which the page sends with `k` 0 (`_AIConversationAsk`).

### 14 ExportProject (2026-12-19, BETA 1063)

Scenario `exportv` (unit `exportv32`, project `diag`). The page's `exportProjectTo(path, verbose)` sends
`project.exportVerbose` as `i`; `exportPathIsV2` only decides whether the page adds `${ProjectName}\` to the path itself.

- `i` 0 and 1 write the same files (479, compared), to the path as given, with or without a `\` at its end. The console gets
  `[EXPORT] exporting current project to "\\?\<path>\"...` and `[EXPORT] COMPLETED (66 folders, 480 files)`. No push: the answer
  comes before the files, and the console's COMPLETED line is the only sign of the end.
- **Of two exports sent at once only one is written**, with no word of the other, whose request was answered 0 too: the second
  one in one run, the first in the next. The scenario `root` sends them so, which is why `i=1` seemed to write nothing on 1055.

### 17 Shell, 18 ShellMuted and 44 TerminateLlvmCacheServer (2026-12-13)

The page sends 17 and 18 only through `root.Shell(command, muted)`: 18 for Open Project Folder and Open Build Folder
(`explorer "<folder>"`), 17 for a link (`cmd.exe /c start "link" "<url>"`), after asking the host to let the compiler
take the foreground (`AllowCompilerProcessToSetForegroundWIndow`; tblaunch's host answers true). Both carry the command
line as UTF-8 text and nothing else. It sends 44 before a compiler restart: Restart and Flush LLVM Cache, Restart with
Alt held, and an options change that needs it; it ignores the answer. Scenarios `shell`, `shellone` and `llvmstop`
(units `shell32`, `shellone32`, `llvmstop32`, project `diag`; runs `20261213-221527-35656-d5bd` and
`20261213-221725-21540-4d9d`). `shellone` sends each request alone and then a fence, 42 of `cmd.exe /c exit 7`, whose
own pushes and console lines end what belongs to the request; forwards and reversed, the same both ways.

| request | sent | result |
|---|---|---|
| 17 Shell | `cmd.exe /c (echo ...)> "<out>\file"` | **no answer**; the process runs (the file in about 110 ms); push 249 and 248 for it, and the console's `[SHELL] process <pid> started.` and `exited with code 0` |
| 17 Shell | a program that does not exist | no answer, no push; the console's `[SHELL] CreateProcess failed.` |
| 18 ShellMuted | the same command | **no answer**; the process runs; **no push and no console line** |
| 18 ShellMuted | a program that does not exist | no answer, no push, no console line |
| 44 TerminateLlvmCacheServer | none, a cache server running | code 0, empty, at once; **the server's process is gone within about 340 ms**, though a lease's holder was still registered with it |
| 44 TerminateLlvmCacheServer | none, no server running | code 0, empty; nothing is started |

- **Muted means no report**: 18 starts the process as 17 does, and tells the page nothing about it, a failure
  included. Neither answers, so a sender learns of 17's process only from the pushes and of 18's not at all.
- A Shell child starts in the project's folder, with `TEMP` the compiler's (under tblaunch, the session's own folder).
- Through `root.Shell` the two behave as sent raw.
- 44 ends whatever server holds the install's registration pipe, whoever started it and whoever is registered with
  it: a server in use by other compilers on the machine is ended too. The compiler that sent it goes on and answers
  32 at once. Its next LLVM build starts a server again (not tried).
- Every push 249 of `shellone32` (16: the Shell children and the 42 fences) has 0 in its second `i32` and no name:
  each of those children had ended before its 249 was sent. See push 249 below.

### 11 BringProcessToFront and 12 TerminateProcess (2026-12-13)

Scenario `procs` (protocol job unit `procs32`, run `20261213-205705-36156-b26f`). The page sends 11 and 12 only from
the menu of a row of its running processes ("PROCESS <pid>: RUNNING", Terminate and Bring To Front), which push 249
ProcessStarted adds and push 248 ProcessEnded removes; `root.TerminateProcess`, the one sender that reads 12's answer,
has no caller. F5 adds no row: the program runs inside the compiler. The scenario starts its own child with 42
(`ping.exe -n 31 127.0.0.1`), takes the pid from the row, and sends each request to it and then to pid 0, each
followed by 32 AddinsStateList.

| request | pid | answer |
|---|---|---|
| 11 BringProcessToFront | the child (running) | code 0, **empty**, 0.2 ms, **after** the 32 sent behind it |
| 12 TerminateProcess | the child (running) | code 0, **`i32 1`**: the child ended; 42 then answered, code 0, with the stdout so far and `|||` and nothing after it, and push 248 came 0.3 ms after that |
| 11 BringProcessToFront | 0 | code 0, empty, 1.9 ms, after the 32 behind it |
| 12 TerminateProcess | 0 | code 0, **`i32 0`** |

- **12's `i32` is 1 when the process was ended and 0 when not**, as the page reads it (`if (!r) msgBox("Failed to
  terminate process ...")`). It is not a status code with 0 for success.
- 11 answers the same, empty, whether the pid is a running child or 0: its answer says nothing about the result.
- **The root channel does not answer strictly in order**: both 11s answered after the 32 sent after them.
- **Push 249's second `i32` is the name's length in bytes** (24 for `ping.exe -n 31 127.0.0.1`), not a flag; the page
  only tests it for nonzero and decodes the rest of the frame. It is 0, with no name, when the child had ended before
  the push: see push 249 below.
- 42's answer comes **before** push 248 for its child (it came after 248 in the `cmd /c echo` run of the table above,
  147 ms in: the two are not ordered).

### Push 249 ProcessStarted's name (2026-12-18, BETA 1063)

Scenario `p249` (protocol job unit `p249-32`, runs `20261218-192925-15032-5376` and `20261218-193013-49724-24de`):
children of 42 CreateProcessAndWait, one at a time, in one run.

| child | from 249 to 248 | second `i32` | name |
|---|---|---|---|
| `ping.exe -n 3 127.0.0.1` | 1.8 s | 23 | `ping.exe -n 3 127.0.0.1` |
| `cmd.exe /c exit 7` | 0.9 ms | 0 | none |
| `ping.exe -n 31 127.0.0.1`, ended by 12 | 25 to 28 ms | 24 | `ping.exe -n 31 127.0.0.1` |
| `cmd.exe /c exit 7` | 0.9 to 1.3 ms | 0 | none |
| `cmd.exe /c ping.exe -n 3 127.0.0.1` | 1.9 s | 34 | `cmd.exe /c ping.exe -n 3 127.0.0.1` |
| `ping.exe /?` | 0.9 ms | 0 | none |

The same in both runs (the last two only in the second).

- **The second `i32` is the name's length in bytes, and the name is the command line as sent.** It is 0 and the frame
  ends there when the child had already ended: which program it is does not matter (a cmd that lives gets its name, a
  ping that exits at once gets none).
- A child that ends at once gets its 249 and its 248 within about 1 ms, so the 249 is sent after the child has ended.
  That the compiler reads the name from the running process, and finds none once it is gone, is inferred, not seen.
- The page's row reads `PROCESS <pid>: RUNNING` whatever the name: the name is not shown. A child that ends at once
  is gone before the scenario sees a row for it.

### 19 SaveFailedResponse, and where push 246 does not come from (2026-12-13)

Scenario `savefail` (unit `savefail32`, project `run`, run `20261213-211119-24212-6a4c`). The page sends 19 only from
its box for push 246 SaveFailed ("Failed to save the project...", the path in an input box, `Error <code> [<detail>]`):
Try Again sends `19(2, the box's path)` after setting `projectFilePath` and the recents, Cancel `19(1, "")`. The page
never sets `g_pendingSaveProject` or its close checks, and 10 WaitForSaveProjectCompletion has no call site: **the
standalone page starts no save that answers by push**, 237 or 246. The project was pointed at a folder
(`<out>\blocked.twinproj`) by the page's `root.saveProjectAs`, and then:

| step | result |
|---|---|
| fs 8 SaveProject (Ctrl+S's) | code **2**, `i32 5` (ERROR_ACCESS_DENIED) at once; no push. The page's own answer to it is an `alert` ("save project failed, result code 2, GetLastErr: ERROR_ACCESS_DENIED ...") |
| Build (`tbBuild_Start`) | built; no save, no push but 236 |
| F5 | ran to `stopped_execution`; no save, no push |
| 10 WaitForSaveProjectCompletion, after the failed save | no answer in 5 s |
| 19 (1, "") with no failure pending | no answer in 5 s, no push |
| 19 (2, `<out>\unprompted.twinproj`) with no failure pending | no answer in 5 s, no push, **no file** |

- So 246, 237 and the answers to 10 and 19 belong to a save the compiler starts by itself, which nothing the standalone
  page does starts. Not shown: that it is the in-process host's (TBA, request 35), whose host saves the project.
- 19 goes unanswered, as 20 and 26 do: the compiler takes these "responses" as answers to a push of its own, and
  sends nothing back.

### 37 LiveUpdateLanguage and 25 SetDebugMode (2026-12-13)

Scenarios `lang` and `debugmode` (units `lang32`, `debugmode32`, project `diag`, run `20261213-212113-22872-0f51`).

- **37** comes from `buildLanguageData()` (the language option changed: `getLanguages()`'s menu action, then
  `changedIdeOptions`), with `activeLanguageData` as UTF-8 JSON, the whole merged pack (18,892 bytes for de-de,
  17,479 for en-gb). Picked through the page's own action, de-de then en-gb: **code 0, empty**, in 1.1 ms each. The
  page's callback asks for the thread list at once, and **the compiler names its threads in the new language**:
  `KOMPILIERER [Win32] v0.15.1055` and `HAUPTTHREAD [LEERLAUF]` after de-de, `COMPILER ...` and `MAIN_THREAD [IDLE]`
  again after en-gb. **The diagnostics stay in English** (TB5079's and TB5103's text in the rounds after de-de); the
  language packs hold no diagnostic text. The same JSON goes in root Initialize.
- **25**: the page sends it right after Initialize only when `debugMode` is nonzero, and nothing on the page sets
  `debugMode` (0 at its declaration, read once). Sent raw, `25(1, "")` and then `25(0, "")`: **no answer in 15 s**
  either time, and nothing changed that the capture shows: each round after it settled with the same problems, with no
  push, no console line and the same thread names.

### 35 InitializeTBA: not sent (2026-12-13)

Read in BETA 1055's `main.js`, not sent. Its one sender is `_RootConnection.connectInProcess`, reached only through
the page global `inProcessConnect(port, passKey, hwnd, isWin64)`, which the shipped shell calls in TBA mode (`--tba=`,
the compiler DLL loaded into the shell's own process; plan/facts-host.md). It connects the root socket to the
in-process compiler's port and, once connected, sends 35 with the host's hwnd in decimal; the answer only sets
`compilerPassKey`. tblaunch has no TBA mode and its compilers are processes of their own, so no flow of ours reaches
it, and a raw 35 to such a compiler would hand it a window that is not a TBA host's.

What TBA mode changes on the page: Build, Clean, Fusion and Restart Compiler are disabled (`!projectIsTBA`), the
project is named `VBAProject`, the explorer opens the Access folders (`Sources/Forms`, `Reports`, `Modules`, `Class
Modules`), and a lost compiler shows "Host process has closed or crashed unexpectedly" and keeps the IDE open for
recovery, then exits on the next loss. **Nothing about saving changes**: the page starts no save that answers by push
in TBA mode either, so push 246 (and 19 as its answer) would come from a save the TBA host starts in the in-process
compiler. That is inferred, not seen.

### The requests behind the host's dialogs

Scenarios `importfile`, `importproj`, `vbp` and `folder`: the page function each dialog's answer leads to, called with
a path under `--out`; the page's own boxes answered by their buttons.

| request (page call) | answer |
|---|---|
| 13 ImportFile (`importFileByPath` of a `.twin`): a = the disk path, b = the explorer folder + `/` + the name | code 0, `i32 1`; FileCreated, and a compile of the new file |
| 23 ExportFile (`exportFileTo(id, folder, true)`): i = 1, a = the item's path (`/<project>/Sources/Clean.twin`), b = the folder | code 0 at once; the file is written to **b and the name joined with nothing between**: `...\expfile` gave `...\expfileClean.twin` beside the folder, whether or not the folder exists; `...\expfile\` gave `expfile\Clean.twin` |
| 8 ImportProjectVBP (`root.loadProjectVBP`, the project closed) | push 245 ProgressLogSynchronous twice ("Migrating VBP to twinproj format...", "Finished parsing VBP...."), each answered with 20; push 243 MassageSettings, which the page answers (24, `flags 1`, the settings with the dialog's choices) only after its New Project Options dialog's Continue (`#OKBTN`); then the packages, and the reply to 8, 1.8 s after it was sent: the project info. A new, unsaved project, `projectFilePath` undefined |
| 15 ImportProjectFolder (`root.loadProjectFromFolder` of an export, the project closed) | the project info, and the page opens it unsaved; **code 0 with an empty payload** (the page's "LoadProject from folder failed") once, when the folder was loaded 150 ms after the export's answer, before its sources were all written |
| 38 LoadProjectForImport (`importFileByPath` of a `.vbp`: a compiler of its own) | 245 twice, 243 (answered at once, empty), then **code -5** (wrong LAA awareness) with the project's tree after `###!###`; the page ignores the code and shows its import dialog |

- **The import dialog** lists every item unticked, and Import with none ticked imports nothing. With `Module1.bas`
  ticked (the list's `checkedToggle`, as a click on the box): root MultiUpdateStart; fs CreateFolder for the project
  and `Sources`, which exist (code 0, the same FSVersion, no push); root ReadFileDirect on the **import** compiler,
  `/VbpProbe/Sources/Module1.bas`, code 1; fs CreateFileWithContent and its FileCreated; root MultiUpdateEnd.
- **Then the page ends the main compiler, not the import one.** `doImportNow` ends with the import connection's
  `forceTerminate()`, which runs `taskkill /PID g_CurrentCompilerProcessId /F`: the main compiler's id. tblaunch's
  log has `Shell("taskkill /PID 48352 /F")`, 48352 the main compiler; the page started a new one, which loaded the
  project with 2 LoadProjectFromMemory (the in-memory project as base64), and the import compiler (46880) was still
  running 10 s later. The docs repo's `projects-loss` lane confirmed it in the shipped IDE, for Import and Cancel
  alike, and its fix (each connection ends its own compiler) was tested on a patched copy: filed as
  twinbasic/twinbasic#2571 (the docs repo's `bugs/filed/import-ends-own-compiler`).
- **ExportFile's join** is a defect candidate too: the host's folder picker (`SHBrowseForFolderW`) gives a folder with
  no trailing backslash, so Export of selected items would write beside the chosen folder. Not tried in the shipped
  IDE; a lead in the docs repo's `WIP.BugHunt.md`.

### Binary frames on the JSON channels

Both take them. A `threads` request sent as the UTF-8 bytes of its JSON on the debugger socket was answered as
usual; `custom/setObjectListFilter` with `id 900001` on the language socket was answered `{"jsonrpc":"2.0",
"id":"900001","result":{}}`: **the language channel returns a numeric id as a string**, as `lazyCompletion`'s `"11"`
in section 11.

### The repeated didChangeV2

Not the `.`: any edits that come before the page's timers run. `ourChangeContentHandler` schedules a `setTimeout(0)`
per content change; the timer reads the model's version and text when it fires, clears `pendingChangeConfirmation`
and calls `sendDocumentChangeToServer`. In `dot`, Enter and `Debug` typed as keys made six changes (versions 3 to 8)
in 30 ms, and all six timers fired at 53 ms: six `didChangeV2` with version 8 and the same text, sent at once. The
`.` that followed (version 9) sent one. So section 8's "one request in flight per file" does not hold for typing:
the queue in `sendDocumentChangeToServer` is emptied by each timer before it sends, and a skipped version is changes
that one timer's read took in.
