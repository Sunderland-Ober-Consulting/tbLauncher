# twinBASIC IDE <-> compiler protocol, as implemented by the IDE's JavaScript

Source: `twinBASIC_IDE_BETA_995\ide\main.js` (1,253,964 bytes, a single minified line). Read-only analysis.
All `main.js@N` offsets are **JS string indices** (what `String.indexOf` returns, i.e. UTF-16 code units from the start of the file), not line numbers.
`toolWindow.js` and `main2.js` open no sockets. `websocketWorker.js` / `liveBackupWorker.js` are **not referenced** by any IDE file (see 4).

Key finding: the format is **not one format**. There are four distinct framings:

| channel | URL path | framing | class |
|---|---|---|---|
| root | `/<passkey>/root` | binary request/response, 8-byte response header | `webSocket` |
| fs | `/<passkey>/fs` | same binary framing as root, plus an int64 FS version in notifications | `webSocket` |
| language (lsp) | `/<passkey>/language` | JSON-RPC-like **JSON objects** (UTF-8), no `Content-Length` | `webSocketJson` |
| debugger | `/<passkey>/debugger` | DAP-like **JSON objects** (UTF-8) | `webSocketJson` |
| formImage (designer) | `/<serverID>/` (NOT the passkey) | text request lines out, binary int32-headed frames back | raw `WebSocket` |
| liveBackup | n/a | the JS never connects; it only stores the port | n/a |

## 1. Where sockets are opened, how URLs are built

`createWebsocketWithFallback(url)` = plain `new WebSocket(url)` (main.js@635967). Every socket sets `binaryType = "arraybuffer"`.
Used only when `window.chrome.webview` exists (WebView2 host). Otherwise (CEF host) a `psuedoSocket` is used instead (see 2.4); the byte layouts are the same.

| channel | opened at | URL |
|---|---|---|
| root | `_RootConnection.ensureWebsocketConnected` main.js@1033057 (also `connectInProcess` @1032719 for the in-process/TBA case) | `"ws://localhost:" + rootPort + "/" + compilerPassKey + "/root"` |
| fs | `RemoteFileSystem.connect` main.js@490055 | `"ws://localhost:" + root.fileSystemPort + "/" + compilerPassKey + "/fs"` |
| lsp | `_LSPSocket.connect` main.js@620930 | `"ws://localhost:" + root.lspPort + "/" + compilerPassKey + "/language"` (channel name is **`language`**) |
| debugger | `DAPSocket.connect` main.js@169952 | `"ws://localhost:" + root.debuggerPort + "/" + compilerPassKey + "/debugger"` |
| formImage | `formDesigner_imageServerReady` main.js@435317 | `"ws://localhost:" + root.formImageServerPort + "/" + root.serverID + "/"`; the path is the **38-char `{GUID}` serverID** from the root `RequestInitialize` response plus a trailing `/` (callers pass `root.serverID+"/"`, @533585, @542863). One socket per open form designer. |
| liveBackup | only `this.liveBackupPort = o[4]` (@1034971) | no connection in JS |

Where the inputs come from:
- `rootPort`: returned by the native host call `hostAppObject.CreateCompilerInstance(isMain, "win32"|"win64", noCompile, liveDEP, liveLAA)` (`createCompilerInstance`, main.js@1023551). The host spawns the compiler; the JS never does. A returned value `8075` is remapped to `9015` (@1023551).
- `compilerPassKey`: `hostAppObject.GetCompilerPassKey("ignore")` (same function). In-process mode gets `inProcessPortNumber`/`inProcessPassKey` pushed by `inProcessConnect(port, key, hwnd, is64)` (@1024600).
- The other four ports + serverID come from the root `RequestInitialize` response (3.1).

Connection order (`allProjectsLoaded`, main.js@1054371): root up -> `RequestAllProjectsLoaded` -> fs connect -> lsp connect -> debugger connect -> root `RequestStartCompiler`. Designer sockets open lazily.

## 2. Envelopes

All multi-byte integers little-endian. Strings are UTF-8 (`TextEncoder`/`TextDecoder`), never NUL-terminated, never length-prefixed unless stated. No GUID type exists on the wire: GUIDs are strings (`{XXXXXXXX-XXXX-...}`, 38 chars). No arrays are encoded structurally: lists are joined strings (`?`, `|||`, `###!###` separators) or JSON. Numbers beyond int32 appear only as the fs int64 version.

### 2.1 Binary channels (root, fs): `class webSocket` main.js@1213641

Client -> server request (a binary frame, `Uint8Array`):

```
u8  opcode
i32 requestId        // per-socket counter, starts at 0, ++ per request
...  body             // depends on helper, below
```

Five body helpers (`request0/1/1a/2/2a`); `len` is the byte length of the *encoded* string/bytes:

| helper | body after `opcode, requestId` |
|---|---|
| `request0(op)` | (nothing) -> 5-byte frame |
| `request1(op, p)` | `p` raw (string -> UTF-8, or `Uint8Array`) |
| `request1a(op, i, p)` | `i32 i`, then `p` raw |
| `request2(op, a, b)` | `i32 len(a)`, `a`, then `b` raw (b runs to end of frame) |
| `request2a(op, i, j, a, b)` | `i32 i`, `i32 j`, `i32 len(a)`, `a`, then `b` raw; `undefined` i/j become 0 |

From BETA 1045 three more helpers carry the queued jobs of add-ins (3.1, requests 30, 45 and 46; read from the code, and
captured on BETA 1064: PROTOCOL-verified.md 13). Each starts with `i32 seq`, a per-add-in counter from 1 (`g_sequentialAddinIds[addin]++`):

| helper | body after `opcode, requestId` |
|---|---|
| `request2aX(op, seq, i, j, k, a, b)` | `i32 seq`, `i32 i`, `i32 j`, `i32 k`, `i32 len(a)`, `a`, then `b` raw; `undefined` i/j/k become 0 |
| `request2bX(op, seq, i, s, k, a, b)` | `i32 seq`, `i32 i`, `i32 k`, `i32 len(s)`, `i32 len(a)`, `s` (always a string), `a`, then `b` raw |
| `request2cX(op, seq, i, j, k, c, a, b)` | `i32 seq`, `i32 i`, `i32 j`, `i32 k`, `i32 len(a)`, `i32 len(b)`, `a`, `b`, then `c` raw |

The last variable field always runs to end of frame, so there is no total-length field in a WebSocket frame.

Server -> client (binary frame, `onmessage` main.js@1213641):

```
i32 requestId        // echo of the request id, or -1 for a server-initiated message
i32 code             // response: result code (0 = OK unless stated; negatives are errors)
                     // when requestId == -1: the notification / reverse-request type
...  payload
```

- `requestId == -1` -> `handler.onNotification(code, payload)`; otherwise the callback registered for that id is called as `cb(code, payload)` and deleted. There is no timeout in the socket class.
- Error `code`s (`responseCodeError_*`, main.js@992623 region): `-1` generic, `-2` file not found, `-3` bad file format, `-4` wrong DEP awareness, `-5` wrong LAA awareness, `-6` wrong DEP and LAA awareness.
- Reverse requests are fire-and-forget from the framing's point of view: the client answers with a *new* ordinary request (e.g. `RequestProvidePackageFileData`), not by echoing an id.
- Fragmentation/streaming: none in JS. A message is one WebSocket message; large blobs (package files, 15 KB language JSON, whole file contents) are single frames. The only length sanity check is in the CEF path: warn at `> 250000` bytes per message and `> 100` messages per batch (@1027837), console-only.

### 2.2 fs notification payload prefix

On the fs socket every notification payload (`requestId == -1`) starts with `i64 FSVersion` (8 bytes); `onNotification` (@492924) strips it, buffers out-of-order versions until `current + 1` arrives and processes them in order. Responses to `Delete`, `CreateFolder`, `MoveItem`, `CreateFileWithContent` also begin with `i64 FSVersion` (then, for these, the rest, `.slice(8)`); the IDE waits (`doAfterSync`) until its notification stream has reached that version.

### 2.3 JSON channels (lsp, debugger): `class webSocketJson` main.js@1216155

Server -> client, binary frames, two shapes:
1. A single UTF-8 JSON object (the whole frame).
2. A **batch**: first `i32 == -1381654` (`0xFFEAEAEA`, bytes `EA EA EA FF`), then repeated `{ i32 len; len bytes of UTF-8 JSON }` until the frame ends (@1216398). Frames of 4 bytes or fewer are treated as shape 1.
Each object gets a `transferSize` property added by the client (byte count) and is passed to `handler.onReceivedObject`.

Client -> server (`sendObject`, @1216636): `socket.send(JSON.stringify(obj))` -> a WebSocket **text** frame (a JS string), not binary. Special case, `method === "textDocument/didChangeV2"` with `params.contentChanges` set (a one-element array `[{text: <whole file>}]`): `params.contentChanges` is replaced by `""`, the JSON is serialised and then the message sent is

```
":" + <UTF-8 byte length of the JSON> + "," + <JSON> + <contentChanges[0].text, raw, unescaped>
```

so the (large) document text is appended outside the JSON. If `contentChanges` is null/absent (e.g. breakpoint-only transaction, @453300) the normal JSON path is used.

The envelopes are LSP-like and DAP-like but **neither is spec-conformant**: the client sends no `jsonrpc` field (server `language` frames do carry `"jsonrpc":"2.0"`), no `Content-Length` headers, custom methods (`custom/...`, `didChangeV2`), custom DAP commands and events.
- lsp envelope: request `{id, method, params}` (client ids from `sequenceId`, starting 0); notification `{method, params}`; response `{id, result|...}`. Dispatch in `_LSPSocket.onReceivedObject` (@621115 region): has `method` + `id` -> handler `request_<method with first "/" -> "_">`; `method` only -> `event_<...>`; no `method` -> response to `requestsAwaitingResponse[id]`. The IDE never replies to server-initiated lsp requests (they are handled as push).
- debugger envelope: DAP shape. request `{seq, type:"request", command, arguments}`; response `{type:"response", request_seq, success, message?, body?}`; event `{type:"event", event, body}`. `DAPSocket.onReceivedObject` @169952+. A server `type:"request"` raises an alert in the IDE.

### 2.4 CEF fallback (`psuedoSocket`, main.js@1024785): same payloads, length-prefixed

Not WebSocket at all (shared `ArrayBuffer` + a native send function per channel: `A_`root, `B_`fs, `C_`lsp, `D_`dap, `E_`designer). Included because it confirms the layouts. Outgoing: `u32 totalLen` (= body length incl. the 4-byte length itself, *or* for helper messages = header 9/13/21 + payload) then exactly the same `opcode, requestId, ...` body; JSON channels: `u32 len` + text. Incoming: `u32 count` then `count` times `{u32 len; i32 requestId; i32 code; payload}` (root/fs, @1027837), `{u32 len; json}` (lsp/dap), `{u32 len; i32 sizeOrId...}` (designer).

### 2.5 Designer (formImage) socket, main.js@343779 (`gotServerMessage`) and @213033 etc.

Client -> server: **text** frames, one per request, `/`-separated:

```
<uniqueFormDesignerId>/<requestId>/<param3>/<param4>/<param5>/<json>
```

| purpose | requestId | param3 | param4 | param5 | json |
|---|---|---|---|---|---|
| render a control bitmap (@368276) | lastImageRequestId | `devicePixelRatio*1e6` | `designer.properties.FormDesignerId` | `1` if the form itself else `0` | the control's serialisation JSON |
| form snapshot / multi change (@213033) | -1 | -5 | `FORMJSON` | 0 | JSON array of control additions |
| change properties (@213431, @378689) | -1 | -3 | `FORMJSON` | 0 | JSON array (changes, then control ids) |
| set designer instance (@292345) | -1 | -2 | `FORMJSON` | 0 | `{"gridX":..,"gridY":..,...}` |
| add control (@320650, @363116) | -1 | -4 | `FORMJSON` | 0 | `[{controlName, containerControlId, controlType, controlClsid, controlPackage, ...}]` |
| IPPB property-dropdown request (@387731) | -1 | -6 | `FORMJSON` | 0 | `{requestID, controls:[ids], propertyName, dispID}` |
| close designer (@564545) | -1 | -7 | `FORMJSON` | 0 | empty |
| cancel (@366465) | the stale request id | -1 | `CANCELLATION` | 0 | `0` |

Server -> client (binary), by the leading `i32`:
- `-3`: `[i32 -3][UTF-8 JSON {requestID, results}]` answer to an IPPB request.
- `-2`: `[i32 -2][UTF-8 JSON array]` snapshot after a change (`gotNewFormSnapshotsResponse`, @342406); client decrements `pendingChangesCount`.
- `-1`: `[i32 -1][UTF-8 JSON array]` full-form snapshot.
- otherwise it is a **control id** and the frame is a bitmap response:
  `i32 controlId, i32 bitmapBlockLen(c) [-1 = error], i32 jsonLen(u), i32 sectionCount(p), c bytes bitmap block, u bytes JSON`.
  The bitmap block is `p` entries of `{i32 L; L bytes of ASCII base64 PNG text}`; entry 0 is the control image, entries 1.. are section images. The JSON (at offset `16 + c`) carries `serialization`, `dynamicChanges`, `_paintedByParent`, `_twipsX/_twipsY/_dpi`, `_windowElementFlags`, `fullTime`.

## 3. Message tables

Opcodes are `var Request* = N` constants. Root: main.js@990102-991480; fs: @447872-448192.

### 3.1 Root channel (client -> server requests; all numbers `i32` unless noted)

| code | name | body | response (code 0 unless noted) |
|---|---|---|---|
| 22 | RequestPreInitialize (FIRST message) | `request1a`: `i32 = currentDPI*96`, then ASCII `"<trace 0/1>,<llvmThreads (default 1)>,<llvmSlowThresholdMs (default 10000)>,<llvmKeepCacheAlive 0/1>,<licenceKey>"` (this is the `0,1,10000,1,<key>` seen in the capture) | `i32 compilerProcessId` (frame = 8 + 4 = 12 bytes) |
| 0 | RequestInitialize | `request2a`: `i32 flags` (bit0 showAdvancedHoverInfo, 1 showHiddenMembers, 2 useHandlesImplementsSyntax, 3 showDebuggerMemUsage, 4 refreshExplorerIconCache), `i32 0`, `len(a)`, a = packages string: `"<entry>?<entry>?..."` for IDE-shipped packages (from `hostAppObject.GetPackagesList`; entries look like `{GUID}_Name`) and `"!<id>?"` for user packages, then b = the UTF-8 **language/localisation JSON** (`activeLanguageData`, ~15 KB). | `i32 fileSystemPort, i32 debuggerPort, i32 lspPort, i32 formImagePort, i32 liveBackupPort` (**int32, not uint16**), then the 38-char `{GUID}` serverID (frame = 8+20+38 = 66 bytes) (@1034479, @1034971) |
| 25 | RequestSetDebugMode | `request1a(debugMode, "")`; only sent if debugMode set, which nothing sets | none (1 and 0 tried; PROTOCOL-verified 13) |
| 1 | RequestLoadProject | UTF-8 path of `.twinproj` | text `"v1|||v2|||v3|||v4|||isPackage|||name|||description|||licence|||visibility"` (`setCurrentProjectInfo`, @1042955+); error codes -4..-6 re-try with flipped DEP/LAA |
| 2 | RequestLoadProjectFromMemory | `request2(a=first arg of loadProjectFromMemory, b=third arg, else second arg, else "")` (@1052702; both are strings, meaning unverified) | like LoadProject |
| 41 | RequestInMemoryFileSystemBase64 | empty | UTF-8 base64 of the whole in-memory project |
| 3 | RequestAllProjectsLoaded | none (`request0`) | UTF-8 `projectBuildPath` |
| 40 | RequestStartCompiler | UTF-8 `commonFolderRootPath`: `%APPDATA%\twinBASIC\`, with a trailing backslash, the folder `hostAppObject.CreateCommonFolders` makes (run10); not the install root | - (then `afterStartCompiler`) |
| 4 | RequestProvidePackageFileData | `request2(a=packageId string, b=data)`; b = raw bytes **or base64 text** depending on host (`GetPackageFileData` @1036962 accepts ArrayBuffer / number array / string); user packages: base64 from `hostAppObject.ReadFileDataBase64` | - |
| 24 | RequestProvideMassagedSettingsResult | `request1a(i32 visualStylesFlag, UTF-8 settings JSON or "" / raw bytes)` | - |
| 5 | RequestSaveProjectAs | UTF-8 path | code 0 at once; it sets the path only, and the next fs SaveProject (8) writes there (PROTOCOL-verified 13) |
| 6 / 7 | RequestMultiUpdateStart / End | none | - |
| 8 | RequestImportProjectVBP | UTF-8 path | same text as LoadProject |
| 15 | RequestImportProjectFolder | UTF-8 path | same text (empty payload = failure) |
| 38 | RequestLoadProjectForImport | UTF-8 path | text; JSON is the part after the last `###!###` (on 1055 with code -5 for a `.vbp`, which the page ignores; PROTOCOL-verified 13) |
| 13 | RequestImportFile | `request2(a=source path, b=destination uri)` | code 0, `i32 1` |
| 14 | RequestExportProject | `request1a(i32 project.exportVerbose, path)` | code 0, empty, before the files are written (PROTOCOL-verified 13) |
| 23 | RequestExportFile | `request2a(i32, 0, a=item path, b=folder)` | code 0 at once; the file goes to b + name with no separator (PROTOCOL-verified 13) |
| 9 | RequestShutdown | - (no call site in main.js) | none: the compiler exits (PROTOCOL-verified 13) |
| 10 | RequestWaitForSaveProjectCompletion | no call site | none (PROTOCOL-verified 13) |
| 11 | RequestBringProcessToFront | `request1(i32 pid as 4 raw bytes)` | code 0, empty, whatever the pid (PROTOCOL-verified 13) |
| 12 | RequestTerminateProcess | `request1(i32 pid as 4 raw bytes)` | `i32 result`: 1 = ended, 0 = failed (PROTOCOL-verified 13) |
| 16 | RequestTerminate | no call site | none: the compiler exits (PROTOCOL-verified 13) |
| 17 / 18 | RequestShell / RequestShellMuted | UTF-8 command line | - |
| 19 | RequestSaveFailedResponse | `request1a(i32 1=cancel / 2=retry, UTF-8 new path or "")` | none; unprompted, it does nothing (PROTOCOL-verified 13) |
| 20 | RequestProgressLogSynchronousResponse | none | none (PROTOCOL-verified 13) |
| 26-29 | RequestNotifyModalResult / ...String / ...Variant / ...Failed | `request1a(i32 result, UTF-8 jobId)`; String: `request2(a=value, b=jobId)`; Variant: `request2(a=JSON, b=jobId)`; Failed: `request1a(0, jobId)` | - |
| 30 | RequestQueueJob | `request2a(i, j, a, b)`; **from BETA 1045** `request2aX(seq, i, j, k, a, b)` (2.1), a different layout under the same opcode | none (PROTOCOL-verified 13) |
| 31 | RequestLoadAddins | UTF-8 `commonFolderRootPath` | - |
| 32 | RequestAddinsStateList | none | UTF-8 JSON array |
| 33 | RequestNotifyChangedActiveEditor | `request2a(i, j, a, b)` | - |
| 34 | RequestNotifyChangedTheme | UTF-8 theme name | **none** (PROTOCOL-verified 13) |
| 35 | RequestInitializeTBA | UTF-8 decimal hwnd (in-process/TBA only) | not sent: only the TBA host's `inProcessConnect` leads to it (PROTOCOL-verified 13) |
| 36 | RequestAllowFocusOnIDE | empty | - |
| 37 | RequestLiveUpdateLanguage | UTF-8 language JSON | code 0, empty; the compiler's own strings (thread names) follow it (PROTOCOL-verified 13) |
| 39 | RequestReadFileDirect | UTF-8 path in a loaded project, `/<project>/<folder>/<file>` | **code 1** and the file bytes; code 0 and nothing for a path it does not find (PROTOCOL-verified 13) |
| 42 | RequestCreateProcessAndWait | UTF-8 command (no caller in main.js from 1055) | UTF-8 `<stdout>\|\|\|<stderr>`, no exit code |
| 43 | RequestCreateFusionExe | none | UTF-8 text |
| 44 | RequestTerminateLlvmCacheServer | none | - |
| 45 | RequestQueueJob2 (BETA 1045) | `request2bX(seq, i, s, k, a, b)` (2.1), from `_RootConnection.sendJobInfo2` | none (PROTOCOL-verified 13) |
| 46 | RequestQueueJob3 (BETA 1045) | `request2cX(seq, i, j, k, c, a, b)` (2.1), from `_RootConnection.sendJobInfo3` | none (PROTOCOL-verified 13) |
| 47 | RequestLinkFile (in BETA 1064) | not looked at | not looked at |
| 48 | RequestGetIDEHandle (BETA 1067) | none; from `_RootConnection.afterStartCompiler`, once for each compiler with the project loaded | UTF-8 text: the IDE's own main window's handle, in decimal. The page passes it to the host as `ReadFileDataBase64("EnableWindow:<handle>")` (src/launcher/NOTES.md, "BETA 1067 re-check") |
| 21 | (no constant) | - | none (PROTOCOL-verified 13) |

### 3.2 Root channel (server -> client notifications; `requestId = -1`, `code` below; handler `_RootConnection.onNotification`, main.js@1035193)

| code | name | payload |
|---|---|---|
| 255 | ReverseRequestGetPackageFileData | UTF-8 package id; client answers with request 4 (above) |
| 254 | ReverseRequestSaveInMemoryProject | `i32 ?`; IDE shows "Save now?" box |
| 253 | ReverseRequestProjectIsDirtyState | ignored by the IDE |
| 252 | ReverseRequestSettingsFileChanged | none; IDE flags a compiler restart |
| 251 | ReverseRequestIPC | UTF-8 text; forwarded on the debugger channel as DAP command `x` |
| 250 | ReverseRequestKeyValidationResult | `i32 result` (4 pro, 2 ultimate, 1 personal, -1 expired/revoked, else community), then the UTF-8 licence key |
| 249 | ReverseRequestProcessStarted | `i32 pid, i32 nameLength` (bytes; the page tests it only for nonzero), then the UTF-8 name: the command line as sent; 0 and no name when the child had ended before the push (PROTOCOL-verified.md 13) |
| 248 | ReverseRequestProcessEnded | `i32 pid` |
| 247 | ReverseRequestMsgBox | UTF-8 text |
| 246 | ReverseRequestSaveFailed | `i32 errorCode, i32 len`, then `len` bytes UTF-8 detail |
| 245 | ReverseRequestProgressLogSynchronous | UTF-8 text; client answers `RequestProgressLogSynchronousResponse` (20) |
| 244 | ReverseRequestReferenceProblem | UTF-8, `|||`-separated triplets (verMajor, verMinor, description) |
| 243 | ReverseRequestMassageSettings | `i32 flags`, then UTF-8 project-settings JSON; client answers request 24 |
| 242 | ReverseRequestAddInRequest | UTF-8 JSON `{method, params}`, dispatched to `addInEvents[method](params)` (add-in UI API: toolbar, tool windows, ...; table at main.js@997448) |
| 241 | ReverseRequestTBAProjectLoaded | none |
| 240 | ReverseRequestTBAShowIDE | none |
| 239 | ReverseRequestTBAShowDocument | UTF-8 JSON `{name, object?, event?}` |
| 238 | ReverseRequestObjectDesignerLiveUpdate | UTF-8 JSON `{FormDesignerId, payload}` |
| 237 | ReverseRequestSaveProjectCompleted | none |
| 236 | ReverseRequestBuildCompleted | none |
| 235 | ReverseRequestSettingsFileChangedHot | UTF-8 `"..|||.."` project info (same layout as LoadProject response) |

### 3.3 fs channel (client -> server; opcodes @447872)

| code | name | body | response payload |
|---|---|---|---|
| 0 | RequestDownloadFolderStruture (sent in `onConnected`) | none | `i64 FSVersion` + UTF-8 JSON tree `{name, entries:[{name, readOnly, hidden?, specialItemId?, entries?}]}`; an entry with `entries` is a folder |
| 1 | RequestReadFileContent | UTF-8 `getFullPath()` (path without the `twinbasic:` prefix, root segment = project name) | raw file bytes |
| 2 | RequestWriteFileContent | `request2a(i=ideVersionId, j=isSystemANSI 0/1, a=path, b=content)` | code 0 ok |
| 3 | RequestCreateFileWithContent | `request2a(0, isANSI, path, content)` | `i64 FSVersion` + rest |
| 4 | RequestCreateFolder | UTF-8 path | `i64 FSVersion` + rest |
| 5 | RequestDelete | UTF-8 path | `i64 FSVersion` + rest |
| 6 | RequestMoveItem | `request2(a=path, b=newPath)` | `i64 FSVersion` + rest |
| 7 | RequestVerifyFileContent | `request2a(0, isANSI, path, content)` | **code 1 = identical**, anything else = mismatch |
| 8 | RequestSaveProject | none | **code 1 = saved**; else the optional 4-byte payload is an error code |

fs notifications (`requestId = -1`, payload = `i64 FSVersion` + body; `processNotification` @490247+):

| code | name | body |
|---|---|---|
| 255 | NotificationFileCreated | `i32 flags (bit0 = readOnly)`, UTF-8 `"a/b/name"` |
| 254 | NotificationFolderCreated | same layout |
| 253 | NotificationItemDeleted | UTF-8 path |

The transaction codes (`Transaction*` = 2,3,4,5,6 and 200 `TransactionChangedBreakpoints`) are IDE-local replay-log tags, never sent as opcodes.
fs paths in the IDE are `"twinbasic:" + path` (the URI scheme also used in lsp messages).

### 3.4 lsp channel (path `language`), JSON

Client -> server requests (with `id`; JSON only; `main.js` grep):
`textDocument/didChangeV2` (the framed variant of 2.3; also used with `contentChanges:null` + `simpleBreakpoints`, @453300), `textDocument/completion`, `textDocument/lazyCompletion`, `completionItem/resolve`, `textDocument/hover`, `textDocument/definition`, `textDocument/rename`, `textDocument/signatureHelp`, `textDocument/foldingRange`, `textDocument/getSemanticTokens` (`{textDocument, pages:[n,...]}`; tokens are 100-line pages of quads `[lineOffset, char, length, tokenTypeIndex]`), `textDocument/getDecorations` (returns `semanticTokens, extraDecorations, lineSeperators, codeLens, breakpoints, symbols, scopes`), `custom/setObjectListVisibleRange`, `custom/setObjectListFilter`.
Client -> server notifications (no `id`): `textDocument/didChange` (`{textDocument:{uri,version}, contentChanges:[{text}], simpleBreakpoints}`, full text), `textDocument/didClose` (`{textDocument:{uri}, docVersion}`). `uri` = `"twinbasic:" + path`.

Later betas (read from the code, not captured): the page no longer sends `textDocument/rename` from BETA 1033. From
BETA 1045 a document change can carry `isBase64:true`, and then `contentChanges[0].text` is base64: the page sends a
custom designer's content that way (`SetFileData64`, and `syncServerToDirtyDocuments` when a compiler restarts).

Server -> client:

| method | kind | params |
|---|---|---|
| `textDocument/publishDiagnostics` | notification | `{uri, docVersion, errorCount, warningCount, hintCount, infoCount, diagnostics:[{severity, range:{start:{line,character}, end:{line,character}}, message, code?}]}`. Counts are **server-computed per file** and used as given (the IDE only diffs against its cache). Applied only if `docVersion` is 0, the file's local version is 0, or the versions match. `code` defaults to `TB5000` in the IDE's display. Lines/characters are 0-based. |
| `window/showMessage` | notification | `{message}` -> modal message box |
| `window/showMessage2` | notification | `{message}` -> non-modal notification |
| `custom/applyEdit` | request (id, no reply) | `{edit:{documentChanges:[{textDocument:{uri,version}, edits:[{range,newText,isEndBlock?,noUndo?}]}]}, PreserveCaretPosition?}` |
| `custom/buildUnregisterFailed` | request | none |
| `custom/updateObjectListVisibleNodes` | request | `{lastCustomRequestId, totalVisibleNodes, visibleNodes, VisibleRangeStartIndex, VisibleRangeSEndIndex}` |
| `custom/provideCustomControls` | request | `{customControls:[{..iconData}], customForms:[...]}` |
| `custom/provideFormDesignerEventsUpdate` | request | form designer event map |
| `custom/provideTests` | request | ignored |

Severity: `severityToMonacoEnum = [0,8,4,2,1]` (main.js@~466300) indexed by `severity` -> 1 = Error (8), 2 = Warning (4), 3 = Info (2), 4 = Hint (1) i.e. **standard LSP DiagnosticSeverity**; 0 is unused/none. The four counts map to the status bar/problems panel as error, warning, hint, info.

### 3.5 debugger channel, DAP-like JSON

Client -> server commands (`DAPSocket.request(command, arguments)`): standard-ish `threads`, `stackTrace {threadId}`, `scopes`, `variables`, `setVariable`, `evaluate`, `completions`, `continue`, `pause`, `next`, `stepIn`, `stepOut`, `terminate` (all with `threadId`, -1 = any), plus custom: `ignoreAndResumeNext`, `terminateMainThreadIfBusy`, `setDebugExecutionLine {threadId, lineNumber}`, `simulateSpaceKey`, `doBuild {projectFullPath, cleanOnly, ignoreOldBuild, cmd}`, `findInFiles {search, insidePackages, matchCase, wholeWordOnly}`, `runCodeUnderCursor`, `clearAllBreakpoints`, `getFontsList`, `getListOfForms`, `getListOfPropertyPages`, `getTypeLibrariesInfo`, `getTypeLibraryInfo_SymbolRequest`, `getIPictureBytes`, `readProcessData`, `writeProcessData`, `copyClipboardIDE`, `readClipboardIDE`, `importPackage`, `exportPackage`, `generateTWINPACK`, `deletePackage`, `deletePackageById`, `onClickedPreview`, `onSignificantChange`, `x` (IPC passthrough, `{x:text}`). From BETA 1033 also
`getObjectBrowserInfo {}`, whose response `body` the Object Browser shows (read from the code, not captured).

Server -> client events (`event_<name>`, `body` fields): `compilationStarted {compileId}` (**this event is on the debugger channel, not lsp**), `stopped` / `stopped_at_breakpoint` / `stopped_at_error {threadId, text, sourceText, headerText, isDueToLivePatch}`, `continued`, `continued_at_breakpoint`, `continued_at_error`, `started_execution`, `stopped_execution`, `thread {threadId}`, `output {output, color, time, isExecutingHeader}` (color is a BGR int: 16711680 alert, 16646144 yellow, 15395562 dim/header, 16580608 native-exception, 16515072 green, else default), `clearDebugConsole`, `procMonInfo {gdi, user, mem10[, gdiLimitReached]}` (memory/10; about once a second, and only from a compiler whose root Initialize had flag bit 3, `showDebuggerMemUsage`), `setStatusProgress {text, percent10}` (nothing in BETA 995 sends it), `setBuildProgress {text, percent10}` (LLVM builds only; the page reads percent10 alone, -10 = hide), plus responses. PROTOCOL-verified.md section 12 has all three. An unknown event raises an `alert("DAP EVENT: ...")`. From BETA 1007, a
`stopped` whose `text` is `"!"` shows its `description` instead.

### 3.6 What sends each debugger and breakpoint message (BETA 995)

From a static read of main.js; run35 to run37 confirm every row a scenario reached (PROTOCOL-verified.md section 11).

- **Plumbing.** `class DAPSocket` @169958, global `debugSocket` @166961. `debugSocket.request(cmd, args, cb)` @175326 sends `{seq, type:"request", command, arguments}` with seq from 0, and calls `cb(response)` on success and failure alike, matched on `request_seq` @174898; with no socket it returns and `cb` never runs. Events dispatch to `this["event_" + name]` @174898, and an unknown event or reverse request raises `alert("DAP EVENT: ...")`. `executeIdeCommand(name, check)` @811619 tests the command's `defaultContext` only when `check` is truthy; keys (`executeKeyboardShortcuts` @615444) and toolbar or menu clicks pass it, a bare `executeIdeCommand(name)` skips it and passes `internalAction` no argument. `context.atBreakpoint` and `context.codeExecuting` are counters: ++ on `stopped_at_*` / `started_execution`, -- on `continued_at_*` / `stopped_execution` (@172006-172786). Every run-control `threadId` is `activeDebuggingThreadId || -1`.
- **Breakpoints.** `tbDebug_ToggleBreakpoint` @742300 (F9; guard `focusedTextEditorInput`) and a click in the margin (`editor.onMouseDown` @846673) call `toggleBreakpointAtLine(line = cursor line)` @824460, which flips a Monaco decoration (`marginGlyph breakpointActiveGlyph`) and calls `model.ourChangeContentHandler` @522887; the didChangeV2 goes out on a `setTimeout(0)` (@524554), one per toggle, with `simpleBreakpoints` sorted ascending (@523771). There is no condition, hit count or disabled state anywhere. The change is also pushed onto `g_SessionFilesystemTransactions` as `{type:200 (TransactionChangedBreakpoints), uri, simpleBreakpoints}` (@524360), which `syncServerUsingTransactionData` @451838 replays into a new compiler (@453396) and which only a successful save (@457932) or closing the project (@1098239) empties. `tbDebug_BreakpointsClear` @741926 (Ctrl+Shift+F9) sends `clearAllBreakpoints {}` (@742020) and, in its callback, clears the active editor's glyphs only; it adds nothing to the log. The margin is rebuilt from `getDecorations`' `breakpoints` whenever a file becomes active (`getSemanticTokensForCurrentFile` @1064811, `parseDocumentDecorations` @1065414).
- **Run control** (guards apply to keys, menus and the toolbar):

  | command | key | sends | guard |
  |---|---|---|---|
  | `tbDebug_StartOrContinue` @725658 | F5 | `continue` (start when idle; @175781 asks the host to let the compiler take the foreground first) | `projectLoaded && (atBreakpoint \|\| !codeExecuting)` |
  | `tbDebug_StepInto` @726546 | F8, F11 | `stepIn` | `atBreakpoint` |
  | `tbDebug_StepOver` @726436 | Shift+F8, F10 | `next` | `atBreakpoint` |
  | `tbDebug_StepOut` @726656 | Ctrl+Shift+F8, Shift+F11 | `stepOut` | `atBreakpoint` |
  | `tbDebug_BreakInto` @725812 | Ctrl+Break | `pause` | `!atBreakpoint && codeExecuting` |
  | `tbDebug_Stop` @725944 | none (toolbar `#stopIcon`, Run > End) | `terminate` | `atBreakpoint \|\| codeExecuting` |
  | `tbDebug_SetNextExecutionStatement` @742163 | Ctrl+F9 | `setDebugExecutionLine {threadId, lineNumber}` (also dragging the arrow, @845100) | `atBreakpoint` |
  | `tbDebug_RunOrPreview` @726764 | F6 | `runCodeUnderCursor {uri:<no scheme>, line, character}`; in a form's code `onClickedPreview` (@727188) | `activeEditor \|\| activeDesigner` |

  The error panel (`showErrorWidget` @820616) sends `continue` (Try Again), `ignoreAndResumeNext` (Ignore, @821539; nothing else sends it) and `terminate` (Stop, @821786). `terminateMainThreadIfBusy {}` is sent by a form designer as it starts (@434307).
- **DEBUG CONSOLE.** The input is `.debugConsoleEntryContainer > input.debugConsoleEntry` (global `debugConsoleEntry`); Enter runs `tbDebugConsole_ExecuteEnteredLine` @809802, which echoes the line, calls `executeCode(line, true)` @810954 and empties the input. `evaluate` @811223 sends `{expression, frameId}` (frameId only while a frame is selected), and only the reply's `message` is shown. `completions` @18193 comes from the input's own intellisense (`getLiveDebugIntellisense` @17638), with `textDocument/lazyCompletion` (@8392) for the details of the rows drawn. The page filters the targets by the word's prefix itself; the server never offers names after `? ` (PROTOCOL-verified.md section 12). Other `evaluate` callers: hover `{context:"hover"}` @851103, watches `{context:"watch"}` @1196344, the memory panel's address box `{context:"hover", wait:true}` @664375, the code lens `twinbasic.runCode` @160635. A scenario submits a line with `debugConsoleEntry.value = text; executeIdeCommand("tbDebugConsole_ExecuteEnteredLine")`.
- **Variables and watches.** At every stop `event_stopped` @171459 sends `stackTrace`, and `setDebuggingCallframe` @168850 leads to `scopes` (@1190768) and every watch (`evaluateWatches` @1196587). `variables` is sent when a scope or node opens (@1188237); the panel reopens what was open. `setVariable {variablesReference:<the parent's>, name, value}` @1187051 comes from double-clicking a leaf row in VARIABLES. `addNewWatchExpression(expr)` @1193329 adds a watch; `tbWatches_Add` @736119 is Shift+F9. The MEMORY panel sends `readProcessData {start:<decimal string>, length}` @1245166 and `writeProcessData {start, data}` @1245407.
- **Build.** `tbBuild_Start` @724335 (toolbar `#buildIcon`) waits up to 5 s for the licence and calls `debugSocket.build()`; `tbBuild_Clean` @724083 calls `build(true)`. `build(cleanOnly, ignoreOldBuild, cmd)` @177021 sends `doBuild {projectFullPath:projectFilePath, cleanOnly, ignoreOldBuild}` @177390, and ignores the reply. `ignoreOldBuild:true` comes only from the unregister-failed dialog (@624041) and `cmd:true` only from `--buildAndExit32/64` (@1055820), where the host exits on push BuildCompleted (@1046248). With no `projectFilePath` the page asks to save first and sends nothing. `setBuildProgress` @174723 draws the modal "Compiling..." bar (`percent10 == -10` hides it), `setStatusProgress` @174645 the status bar's.
- **Elsewhere.** `findInFiles` @177505 has no caller in main.js; `getListOfForms` @513726 and `getListOfPropertyPages` @391716 come from Settings; the package commands from the References dialog; `generateTWINPACK` @874000 from package publishing; `copyClipboardIDE` @825799 / `readClipboardIDE` @1080724 from the editor's cut, copy and paste; `simulateSpaceKey` after focusing a `<select>` (@797324); `k {k:<licence key>}` @595262; `x {x}` @1038080 relays the host's IPC.

## 4. Open questions / not settled from the JS

1. **Where the root port and passkey come from** is native: `hostAppObject.CreateCompilerInstance` / `GetCompilerPassKey` (WebView2 host object). How `twinBASIC.exe` launches the compiler (`bin\twinBASIC_win32.exe` / `win64`), what arguments it passes, and how the passkey is generated is not in JS. A launcher-from-outside needs the host side (command line / handshake of the compiler process) from the native binaries.
2. **Server's handling of text frames**: JSON channels and the designer channel are sent client->server as WebSocket *text* frames (JS strings) while server->client is binary. Inferred from `send(string)` vs `binaryType="arraybuffer"` receives. The capture confirms it for the debugger channel (client frames text, server frames binary; root/fs binary both ways); the language client side and the designer channel are not exercised.
3. **`GetPackagesList` entry format** (host call, native): the capture's `{GUID}_Name` records are the "<entry>" items of RequestInitialize; JS treats them as opaque strings.
4. **`RequestProvidePackageFileData` payload type**: base64 text vs raw bytes depends on what the native `GetPackageData` returns (ArrayBuffer / array / string branches in `GetPackageFileData`); the capture (base64) shows the string branch for that host.
5. `ReverseRequestSaveInMemoryProject` payload `i32` and `ReverseRequestProjectIsDirtyState` are read/ignored; their meaning is unknown. Opcodes 9, 10, 16 and 21 have no call site in `main.js` (21 has no constant).
6. `RequestLoadProjectFromMemory` second argument layout (`o ? o : t ? t : ""`) is a path-or-name string; not verified against the server.
7. `liveBackup` (port 5 in the `RequestInitialize` response): the IDE never connects; `liveBackupWorker.js` is a 0-byte file. Protocol unknown from JS. On BETA 1055 a connection is accepted; its frames are the root channel's, and op 0 answers the whole in-memory project (PROTOCOL-verified 13).

Settled by captures since: question 2 (both JSON channels also take binary frames, and the designer's requests are text; PROTOCOL-verified 13), question 3 (the entries are the names of the install's `packages\` sub-folders, and the leading `.` of VBA's and VBRUN's is in their folder names), and question 5 for opcodes 9 and 16 (the compiler exits) and 10 and 21 (no answer). On BETA 1055 the designer's per-control picture request and its cancellation (2.5) were not sent: the page sends them only outside full-form mode, which the first `-1` snapshot ends, and a resync sends `-2` again instead.
8. `websocketWorker.js` (1,422 bytes) is not referenced by any IDE file. It speaks to `ws://localhost:<port>/<key>/<channel>` itself, **sends JSON text (`JSON.stringify`) and expects binary frames containing plain UTF-8 JSON** (no `-1381654` batch support). It is a vestigial or older path; it confirms the JSON-channel format but not that anything uses it.
9. Server-side flow control, keep-alive/ping, and max frame sizes are not visible in the client.

## 5. BETA 995 to 1055: what changed (a static read, 2026-12-12)

The file above was read on BETA 995; the changes since are marked in place with the beta that brought them. Found by
comparing the two builds' `main.js` with the docs repo's `ide_js` (`units`, and the readable view of each unit), then
checking each find in every install between them. Nothing here was captured on the wire.

- **Unchanged:** `class webSocket`'s receive path and its existing helpers (`request0` to `request2a`), `webSocketJson`,
  and every opcode and notification number: the 112 `Request`, `ReverseRequest`, `Notification`, `Completion` and
  `Transaction` constants of 995 have the same values on 1055, which adds `RequestQueueJob2` and `RequestQueueJob3`. The units that changed but send nothing different are page logic (menus, designers, dialogs).
- **Root:** request 30 changes layout in 1045 (`request2aX`), and 45 and 46 are new (2.1, 3.1). All three are queued jobs
  of add-ins (`sendJobInfo`, `sendJobInfo2`, `sendJobInfo3`), so a session with no add-in sends none of them.
- **lsp:** `textDocument/rename` gone in 1033; `isBase64` on a document change in 1045 (3.4).
- **debugger:** `getObjectBrowserInfo` in 1033; `stopped` with `text` `"!"` in 1007 (3.5).
- **The host, not the compiler:** from BETA 1042 the page keeps its recent projects through `ReadFileDataBase64`, with the
  arguments `"GetRecentsList"`, `"AddRecentsList:<path>"` and `"RemoveRecentsList:<path>"`, in place of the host members
  `GetRecentsList`, `AddRecentsList` and `RemoveRecentsList` (plan/facts-host.md). `bin\twinBASIC_ide_win32_2.dll`, whose
  only export that is, holds the strings from 1042 on, with a setting `MaxRecentsHistoryCount`, which the Options page
  writes with `SaveIDESetting`. `AddRecentsList` is skipped under `g_DontUpdateRecentFiles`, which `main2.js` sets for
  `--no-update-recent-files` and for `--buildAndExit32/64`; 995 skipped it under `--buildAndExit` alone.
