# tests/codec: the tB message codec and its replay test

Handoff note, kept current. Written 2026-10-05. Owner of this folder: the codec agent; nothing outside `tests/codec/` was touched.
The modules `Sources/Json.twin`, `Sources/Base64.twin` and `Sources/Codec.twin` live in this exported tree and move to
`src/launcher/Sources/` in a later step (they are self-contained: see *Moving them*). `Test.twin`, `Job.twin` and `Settings` stay here.

**Beta pinning.** Every result below is **BETA 995** unless a line says otherwise. The first runs (the language probe, the bisecting
for the IDE-run defect, two passes of the full test) were made before the coordinator's pin and ran under **BETA 997**, which
`findIde` picks by default (`996a` does not match its pattern). After the pin the full test was run twice under 995 (the final
check below), the language probe once, and the defect repro once. `run.mjs` now pins itself: `TB_IDE` if set, else
`Desktop\twinBASIC_IDE_BETA_<--beta, default 995>\twinBASIC.exe`, and it prints `twinBASIC IDE: BETA <n>`. Always export `TB_IDE`
(or leave `--beta` at 995) when running anything here by hand.

## Run it
```
node tests/codec/run.mjs [--no-fixture] [--timeout 240] [--port 9970] [--beta 995]    # ~40 s, all of it
node tests/codec/make-fixture.mjs                                                      # only the Node side (fixture + canonical lines)
node tests/codec/compare.mjs                                                           # only the comparison, on work/ as it is
```
`run.mjs`: make-fixture (unless `--no-fixture` and `work/fixture.bin` exists) -> stage `Settings` + `Sources/*.twin` into `work/stage/`
with a generated `Sources/Job.twin` (the paths) -> `scripts/tbrun.mjs work/stage --port 9970 --exe --timeout <s>` in the docs repo
(read-only use) -> `compare.mjs`. Exit 0 pass, 1 a check failed, 2 the harness failed. `work/` is gitignored (the fixture, 25 MB, and
both sides' outputs, about 50 MB each). Nothing was committed or staged.

## Results (BETA 995, win32 exe, final check: two passes agree)
- **Canonical lines: IDENTICAL.** 887 frames of the four captures (run10 57, run15 265, run36 442, run62 123; root, fs, language,
  debugger; no clobbered, orphan or control frame in any of them) give 892 items: 129 requests, 117 replies, 44 pushes, 602 JSON
  objects, **0 unparsed**. tB's `tb-canon.txt` equals Node's `node-canon.txt` byte for byte: 892 lines, 49,405,012 bytes, sha256
  prefix `e3911c5a5a7cccee`. Both directions are in it (client frames 331: 129 requests + 202 JSON; server the rest).
- **Re-encode:** all 331 client items (129 binary requests, 202 JSON requests/notifications including the ":" didChangeV2 frames)
  re-encode from the decoded item to the same bytes: 0 different.
- **JSON round trip:** 602/602 objects: tB parses and serialises them (original key order), Node's `JSON.parse` of that text
  `isDeepStrictEqual`s the original; also tB's own second round trip is text-stable (0 not idempotent).
- **Base64:** equals Node's on the four built-in package files of the BETA 995 install (VBA 572,573 B, VBRUN 128,696, VB 2,836,413,
  AppGlobalClassObject 19,023 B; encode and decode, byte and String APIs) and on 12 small inputs (lengths 0 to 5, two byte patterns).
  Encode of VB takes 23 ms, decode of its 3.78 MB text 31-34 ms.
- **Decode time of run10's 57 frames (4.86 MB of payload):** 21.1 ms in the first, cold pass (20.9 in the other final run);
  warm, five passes with fresh decoders: min 20.5, median 22.2, max 29.0 ms. About 0.4 ms a frame; nearly all of it is the copies
  of the four package frames (payload, parts and fields each copy the bytes; see *Not done*). Node's `AppDecoder` (which also builds
  its text transcript) takes 12.9 ms on the same frames. Under BETA 997 the cold pass was 29 and 34 ms (same machine, other
  sessions running: do not compare).
- **Licence key:** `make-fixture.mjs` scrubs PreInitialize's tail (9 frames), push 250's tail (5 frames) and any other occurrence
  (0 found) with `*` of the same length, then scans the finished fixture for every 8-character window of the key: clean. The key is
  read read-only from the registry in memory, never printed or stored. Never print a PreInitialize body.

## The files
| file | does |
|---|---|
| `Sources/Json.twin` | `JsonValue` (kind, string, number as text + `IsInteger`/`IntValue`/`DblValue`, array/object members in source order), `JsonBuf`, `JsonParser` (strict RFC 8259, `\u` escapes and surrogate pairs, no module state), `Module Json`: `Parse`, `TryParse`, `Serialize(v, sortKeys)`, `Quote`, `CompareUnits`, `NewNull/Bool/String/Int/Double/Object/Array/NumberFromText`, `DoubleText`. No Declare. |
| `Sources/Base64.twin` | `Module Base64`: `Encode`, `EncodeToBytes`, `Decode`, `DecodeBytes`, `TryDecodeBytes`; four private crypt32 Declares (A and W variants of `CryptBinaryToString`, `CryptStringToBinary`). |
| `Sources/Codec.twin` | `CodecField`, `CodecItem`, `CodecDecoder` (per-connection: `Init(channel)`, `Decode(frame, fromClient) As Long`, `ItemAt(i)`), `Module Codec`: the enums (`ccRoot..ccDebugger`, `ckRequest..ckUnparsed`, `shNone..shIJAB`, `fkInt..fkB64`), the spec tables (ROOT_OPS, ROOT_PUSH, FS_OPS, FS_PUSH from applayer.mjs), `BuildRequest`, `EncodeRequest`, `BuildJson`, `BuildDidChangeV2`, `EncodeItem`, and the byte helpers (`Slice`, `RdI32`, `RdI64`, `RdLenBytes`, `Utf8ToString`, `StringToUtf8`, `NoBytes`, `ByteCount`). One private Declare (`CodecMove`, an alias of RtlMoveMemory). |
| `Sources/Test.twin` | the replay: `OutSink` (buffered file writer) and `Module Replay` (`Sub Main`, the exe's work; `[RunAfterBuild] IdeRun` only prints a line, because tbrun runs the exe next). Exit code = failures, capped at 100. |
| `Sources/Job.twin` | not in the tree: `run.mjs` generates it into `work/stage/` (fixture path and output folder). |
| `canon.mjs` | the canonical line of an applayer item (Node's side of the grammar below). |
| `make-fixture.mjs`, `run.mjs`, `compare.mjs` | as above. `Settings`: the console-exe settings, project name `codectest`. |

### Using the codec (what Session will do)
```
Dim dec As New CodecDecoder : dec.Init ccRoot          ' one per connection, fed in wire order
n = dec.Decode(frameBytes, False)                      ' False: a frame from the server; True: from the client
item = dec.ItemAt(0)   ' Kind, Op, Name, RequestId, Code, Payload, FieldByName("pid").IntValue, JsonDoc, ...
req  = Codec.BuildRequest(op, id, shape, i, j, a, b)   ' u8 op, i32 id, body by shape; a, b may be empty arrays
msg  = Codec.BuildJson(Json.Parse(...))                ' language / debugger client message (a text frame)
msg  = Codec.BuildDidChangeV2(doc, fileText)           ' ":<utf8 len of json>,<json><raw text>"
```
A frame that does not parse gives one `ckUnparsed` item with `ErrorText`; nothing is raised to the caller. The WebSocket layer
decides text or binary: JSON channels send text from the client and receive binary from the server.

## Canonical line grammar (both sides write exactly this)
One line per item, `\n`-terminated, UTF-8. `chan` is root, fs, language or debugger; `dir` is `C>S` or `S>C`; `hex` is lowercase.
```
binary request   <chan> <dir> req op=<n> name=<Name|opN> id=<id> body=<hex of the bytes after op and id> | <fields>
binary reply     <chan> <dir> rep id=<id> op=<n|-> name=<Name|-> code=<code> payload=<hex of the bytes after id and code> | <fields>
binary push      <chan> <dir> push code=<code> name=<Name|-> payload=<hex> | <fields>
JSON object      <chan> <dir> json <kind> name=<method|event|command|-> id=<id as JSON|-> | <object, keys sorted by UTF-16 unit> [| appended=<JSON string>]
not parsed       <chan> <dir> UNPARSED
```
`<fields>` is `-` or space-separated `name=value`: int = decimal (i64 too); text = JSON string literal of the UTF-8 decoding; json = the
sorted JSON; jsonopt = `-` when empty else json; hex = the bytes; b64 = `b64(<decoded length>,<FNV-1a 32 of the decoded bytes, 8 hex digits>)`
or `b64(invalid)`. Request fields by shape: none: none; raw: `body`; i32raw: `i`, `body`; a_b: `a`, `b`; ij_a_b: `i`, `j`, `a`, `b`
(`a` and `body` are text, `b` hex, except root 0 `b` json, root 4 `b` b64, root 24 `body` jsonopt, root 11 and 12 `body` hex, root 13, 27, 28
and fs 6 `b` text; an opcode not in the table is `raw` with `body` hex). Reply fields (only when the request is known; the ones marked
(0) only for code 0): root 22 `pid` (0); root 0 `fsPort debuggerPort lspPort formImagePort liveBackupPort serverId` (0); root 1, 8, 15, 38
`info` (0); root 3 `buildPath`; root 41 `project` (b64); root 12 `result`; fs 0 `version tree` (0); fs 3-6 `version rest` (0).
Push fields: fs `version` then 255/254 `flags path`, 253 `path`, else `body`; root 255, 251, 247, 245, 244, 235 `text`; 254 `i`;
250 `result key`; 249 `pid hasName [name]`; 248 `pid`; 246 `errorCode n detail`; 243 `flags settings`(json); 242, 239, 238 `json`.
JSON kinds: language `notify` (method, no id), `req` (method and id, from the client), `srvreq` (the same from the server), `resp`;
debugger `event`, `req` (id = seq), `resp` (id = request_seq), `object`. `transferSize`, which the IDE adds, is not in the object.
Fixture file: `TBCF`, u32 version 1, u32 count, then `i32 conn, u8 capture, u8 channel, u8 dir (0 client), u8 ws opcode, i32 len, bytes`.

## Moving them to src/launcher/Sources/
Copy the three files as they are. They need no other module, `Win32.twin` included; their only Declares are private (Base64's four
crypt32 ones, Codec's `CodecMove` alias, so nothing clashes with `Win32.twin`'s public `RtlMoveMemory`). The names that go into the
project's global scope: classes `JsonValue JsonBuf JsonParser CodecField CodecItem CodecDecoder`, modules `Json Base64 Codec`, and the
enum members of `JsonKind`, `CodecChannel`, `CodecKind`, `CodecShape`, `CodecFieldKind` (prefixes `jk cc ck sh fk`). Do not name a
module like the project (see the defect below).

## tB facts learnt (BETA 995, probe run under 995 after the pin; first seen under 997 with the same results)
- `Class` blocks go at the top level of a file, not inside a `Module` (a nested `Public Class X` parses as a Variant variable named `Class`);
  several top-level blocks per file work (Json.twin has three classes and a module). A `Public Enum` inside a `Module` is accepted. A
  top-level `Public Enum` after a class in one file gave TB5182 in the first probe (BETA 997; not narrowed, not retried under 995).
- A public array field of a class: whole assignment (`h.Items = tmp`) and whole read (`Dim got() As Long = h.Items`) work, but `h.Items(2)`,
  `ReDim h.Items(n)` and `ReDim Preserve h.Items(n)` from outside are compile errors (TB5001, TB5063); inside the class they work. So
  the classes here expose element access through methods (`ItemAt`, `FieldAt`) and copy arrays out with `Dim x() As Byte = obj.Field`.
- `ReDim a(-1)` and `ReDim a(0 To -1)` raise error -2147467259 "Unspecified error". A zero-length initialised array comes from
  `StrConv("", vbUTF8)` (UBound -1) or `Split("")`; `IsArrayInitialized(a)` tells it from an unallocated one. `Codec.NoBytes()` is the helper.
- Passing a function's result to a `ByRef x() As Byte` parameter is avoided (a local variable goes in); not tested whether it compiles.
- `GetMem8` takes a Currency ByRef, so an i64 is two `GetMem4`. `&HD83D` is a negative Integer: write `&HD83D&`. `StrConv(s, vbUTF8)`
  into a `Byte()` is correct UTF-8 (surrogate pairs too), `StrConv(bytes, vbFromUTF8)` the way back. `Mid$(s, i, n) = x` assigns in place.
- `Str$(0.1+0.2)` is " 0.3" (15 digits), `Str$(-2.5E-07)` "-0.00000025", `Str$(1E+20)` " 1E+20": not JavaScript's text, which is why a
  parsed number keeps its source text and only a built Double is formatted (15 digits). `Val` is locale-free.
- Speed (win32 exe): 10M loop iterations 21 ms; a 4 MB byte-to-hex loop 85 ms in the exe, 320 ms as the IDE's [RunAfterBuild] run.
- An unhandled runtime error in the exe leaves a dialog on the private desktop: tbrun waits for `--timeout` and exits 5. Always pass `--timeout`.
- `tbrun --exe` runs the `[RunAfterBuild]` Sub in the IDE first, then the exe's `Sub Main`; both print through `TbRun.Out`. The IDE's
  TEMP is a private folder that is deleted afterwards: a marker file written there is never seen; use an absolute path.

## twinBASIC defect met (for BUGS-TO-REPORT in the docs repo, without naming this project)
**A module named like the project (case-insensitively) makes the IDE's `[RunAfterBuild]` run end silently before any user code runs.**
Reproduced under BETA 995 (and seen under 997) with this tree and nothing else: `Settings` with `"project.name": "codectest"`, one file
```
Module CodecTest
    Public Sub Main()
    End Sub
    [RunAfterBuild]
    Public Sub IdeRun()
        Debug.Cls
        Debug.Print "ide run reached"
    End Sub
End Module
```
`tbrun` prints `[BUILD] Executing 'codectest.CodecTest.tbrun_RunProbe'...` and then exit 5, "the probe ended before it returned", with no
output; the build and the built exe are fine. Renaming the module (`Replay`) fixes it. No error, no dialog: a silent wrong result, so it
would be a WARNING-level entry by the docs repo's rule. Not filed.

## Not done / open
- **Copies.** `Decode` copies a frame's bytes into `Payload`, `PartA/PartB` and the fields (and `AddRequestFields` copies them again into
  locals): five copies of each 3.8 MB package frame. Fine at 21 ms for run10; if Session's load path wants it lower, give `CodecItem` an
  offset into the frame instead, or let `CodecField` of kind fkB64/fkHex hold no copy.
- **Doubles.** JSON numbers keep their source text, so a parsed document re-serialises to the same digits. A Double built in code is
  written with 15 significant digits through `Str$`, never the locale; 16 and 17 digit round trips and JavaScript's `e+21` forms are not
  reproduced. The four captures hold only integers (no fraction, no exponent, nothing over 15 digits), so none of it is exercised there.
- **Client JSON batches and server ":" frames** are not supported (the page never sends them). Duplicate object keys keep the last value.
- **Ops and pushes the four captures do not contain** follow applayer's tables but are untested: only what the captures hold is checked.
- **Not run:** the test with `--llvm` (run.mjs passes it through), a win64 exe, a Community or Personal licence (the codec has none of that).
- `PLAN-launcher.md`, `RESUME.md`, `src/` and the probe tools were not touched; nothing is committed or staged.
