# twinBASIC launcher — static RE (BETA 995)

Static analysis, except the two dynamic-probe sections. [m] measured, [i] inferred, [u] unverified. Appendices in `appendix/`.

## Process chain

```
twinBASIC.exe  (17 KB MSVC stub, signed)
  LoadLibraryA("bin\twinBASIC_ide_win32.dll")   <- relative to CWD [i]
  GetProcAddress("TWINBASIC_INIT")(); ExitProcess(0)          [m]
    shell = twinBASIC_ide_win32.dll (twinBASIC-built), hosts WebView2 via the tB WebView2 package's own loader
      CreateProcessW  bin\twinBASIC_win32.exe --ide=<shell pid>     -> HTTP server for ide\  (main.htm, <base href="/{PASSKEY}/">)
      hostAppObject.CreateCompilerInstance(isPrimary,"win32"|"win64",nocompile,DEP,LAA)
        CreatePipe + CreateProcessW  bin\<variant>.exe [--nocompile] --compiler=<HWND decimal>
        ReadFile(child stdout, <=38 bytes): DWORD root port + passkey [i]
      compiler: ws://localhost:<root>/<passkey>/root -> Int32[5] {fs, debugger, lsp, formImage, liveBackup} + serverID
        spawns twinBASIC_nativedbg_win32.exe (DebugActiveProcess helper)
```

## Stubs
- `twinBASIC.exe`: no command-line processing and no environment reads. Imports are KERNEL32 x3 and MessageBoxA. Characteristics 0x102, DllChars 0x8140, manifest asInvoker + comctl6 with no dpiAware. Its error text names the wrong DLL (`twinBASIC_win64.dll`).
- `twinBASIC_win32*.exe`: `LoadLibraryA("twinBASIC_win32.dll")` + `TWINBASIC_INIT`. Exits 0xEAEA1112 when the DLL is missing and 0xEAEA1111 when the entry is missing. The variants have identical code and differ only in the PE flags (LAA 0x20, NX), the checksum and the signature. The win64 pair are PE32+.

## Compiler / server DLL (`twinBASIC_win32.dll`, 237 exports)
- Options are parsed from `GetCommandLineW`: `--ide= --threads= --keepalive= --cache= --cef= --compiler= --nocompile --host= --hostPort= --rootPort= --fsPort= --debugPort= --lspPort= --cmdLine= --overwrite --pass= --migrate= --createFusion= --rebuildTypelib=`.
- `--ide=<pid>` runs an OpenProcess(SYNCHRONIZE) watchdog. `--compiler=<HWND>` calls GetWindowThreadProcessId to find the IDE pid.
- It loads ws2_32 dynamically and implements HTTP and WebSocket itself (`404 bad passkey`, `{PASSKEY}`).
- The ports can be fixed through `--rootPort/--fsPort/--debugPort/--lspPort/--hostPort` or the `ide.*PortNumber` settings.
- Exports `TWINBASIC_INIT_IDE` and `TWINBASIC_INIT_Start`. The page has `inProcessConnect(port, passKey, hwnd, isWin64)`, which is an in-process compiler mode.

## Shell DLL (`twinBASIC_ide_win32.dll`)
- Its only export is `TWINBASIC_INIT`. It has no ws2_32 and no WebView2Loader.
- Most Win32 calls are late-bound Declares: a table at 0x5085DC onward, decoded by `declmap.py`.
- WebView2: `LoadLibraryExW EBWebView\x86\EmbeddedBrowserWebView.dll` -> `CreateWebViewEnvironmentWithOptionsInternal`. It honours `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER`, `WEBVIEW2_USER_DATA_FOLDER` and `WEBVIEW2_RELEASE_CHANNEL_PREFERENCE`, and the runtime itself reads `..._ADDITIONAL_BROWSER_ARGUMENTS`.
- `hostAppObject` is an IDispatch host object with about 55 methods used by `ide/*.js`: CreateCompilerInstance, GetCompilerPassKey, GetCmdLine, OpenProject, Shell, OpenDevTools, Get/SaveIDESetting, and others.
- It depends on `twinBASIC_ide_win32_2.dll` (ReadFileDataBase64).

## Feasibility
- Replacing `twinBASIC.exe` is trivial in C or tB: set the CWD to the install root, LoadLibrary the shell DLL and call TWINBASIC_INIT. No WinVerifyTrust was found anywhere, so nothing appears to check the signature. The bodies of the watchdog thread (1EACF520) and the compiler server thread (vtable 1EECD344) were not decompiled.
- Owning the process gives these hook points:
  - IAT-patch `CreateProcessW` in the shell, to log or rewrite children and to tee the stdout pipe that carries the port and passkey.
  - Hook `GetProcAddress`, for the late-bound Declares.
  - Hook `LoadLibraryExW`, for the WebView2 runtime and its options.
- The same trick on `twinBASIC_win32.exe` (load the DLL ourselves, hook the dynamic `ws2_32` loads) taps the compiler's sockets from inside the process. The alternative is fixed ports plus an external proxy.

## Dynamic probe: processes and handshake (BETA 995, 2026-10-02) [m]

`probe/probe.c` is built by `probe/build.bat` (MSVC x86) and run by `probe/run.mjs [port] [project]`. The run uses a private copy of the install made with `makeIdeCopy`. `probe_shell.exe` replaces `twinBASIC.exe`, and the compiler probe replaces all four `bin\twinBASIC_win32*.exe`, linked with the matching LAA and NX flags. The compile goes through `tbbuild --ide <copy>` on a private desktop, on port 9781. The log is `probe/run10.tbprobe.log`.

- **Replacing the launcher works.** The IDE came up, the compiler started, and tbbuild got the project's expected diagnostic (TB5079). No signature check, parent check or image check fired. This holds for the shell stub and for the compiler stubs.
- Every child process inherits the probe through the replaced stubs, so the whole tree is logged.
- **Child processes the shell starts**, all through `CreatePipe` + `CreateProcessW(inherit=1, flags=0x20 NORMAL_PRIORITY_CLASS)` with stdout on the pipe:
  1. `bin\twinBASIC_win32.exe --ide=<shell pid>` is the HTTP server for `ide\`.
  2. `bin\twinBASIC_win32_LAA.exe settings "<%APPDATA%\twinBASIC\packages\X.twinpack>"`, one per user package (3 here). This verb is **not documented anywhere**. It writes the package's settings JSON to stdout, 1–2 KB, and the shell reads it to EOF.
  3. `bin\twinBASIC_win32_noDEP_LAA.exe --compiler=8461012`. The HWND stays the same across compiler restarts.
  4. `taskkill /PID <compiler> /F` ends the compiler when it is restarted, and the shell then calls `TerminateProcess(<compiler>, 0)` on it as well (run14). Here the first compiler (the noDEP_LAA variant) answered LoadProject with -5, wrong LAA awareness; the shell then ended it and started `twinBASIC_win32_noDEP.exe --compiler=8461012`.
  - Every child gets `env` NULL, so it inherits the shell's environment.
- **How each process ends** (run14, with `ExitProcess` and `TerminateProcess` hooked): the three `settings` processes call `ExitProcess(0)` once they have written their JSON. No process returns from `TWINBASIC_INIT`. The HTTP server and the second compiler were still running when the session's `taskkill /PID <shell> /T /F` ended the tree, so their records still queued for the pipe at that moment are lost from the stream (none were, in run14 and run15).
- The shell also loads `bin\twinBASIC_win32.dll` **into its own process** (LoadLibraryW, at 94 ms).
- **The handshake is the same for `--ide` and `--compiler`.** The child binds `127.0.0.1:0`, listens, then writes to stdout a 4-byte LE DWORD port followed by a 38-byte braced GUID passkey (`{8AC49D17-...}`). The shell reads them as two reads, `ReadFile(4)` then `ReadFile(38)`, which accounts for the 38-byte read the static analysis found.
  - The `--ide` server binds 1 socket.
  - The compiler binds **6** consecutive ephemeral sockets (e.g. 43265–43270). The first one is the root port it reports.
  - After the handshake the compiler also prints its banner `\ntwinBASIC v0.15.995 by TWINBASIC LTD.\n\n` to the same pipe, as three writes of 1, 37 and 1 bytes.
- The compiler starts `bin\twinBASIC_nativedbg_win32.exe <compiler pid>` (inherit=0).
- No `connect()` call came from any twinBASIC process. The WebView2 processes (msedgewebview2) are the clients, and they are not hooked.
- Noise: `ReadFile` logs of locale, theme and package files show up because the pipe check matches on recycled handle values. The probe does not track `CloseHandle`.

## Dynamic probe: socket capture (BETA 995, 2026-10-02) [m]

The probe captures every socket operation of the processes it hosts, so the whole IDE<->compiler WebSocket protocol is recorded, both directions. It hooks `accept`, `recv`, `send`, `WSARecv`, `WSASend` and `closesocket` (resolved through the hooked `GetProcAddress`), and writes one line per chunk to `<log>.sock`: `<us> <pid> <sock> <A|R|S|C> <meta> <hex>`. `decode-ws.mjs` turns that into per-connection HTTP exchanges and decoded WebSocket frames.

Capture rules:

- **Inbound is overlapped `WSARecv`; capture it on completion, not submission.** The bytes are not in the buffer when the call returns. The probe records the request by its `OVERLAPPED` and reads the buffer back once it completes, detected when the compiler's `GetQueuedCompletionStatus` returns it, when `WSAWaitForMultipleEvents` returns and when the same `OVERLAPPED` is reused. Bytes transferred come from `OVERLAPPED.InternalHigh`.
- **Outbound `WSASend` is captured at submission, never on completion.** A send's buffer is the app's, owned only until the send completes, after which it may be freed or reused. At submission the buffer is valid.
- **The probe has its own heap** (`HeapCreate`). Hex buffers allocated from `GetProcessHeap()` would churn the heap the compiler shares.
- **Payloads are logged whole** (16 MB ceiling). A cap shorter than a chunk would corrupt frame reassembly, because a frame header's length no longer matches the bytes present. There is no cross-process mutex, which would perturb compile timing: each `WriteFile` to a `FILE_APPEND_DATA` handle is an atomic append.
- **Timestamps are microseconds from one system-wide clock** (`QueryPerformanceCounter`), shared across every probe process, so a packet's time is comparable between the shell, the HTTP server and the compiler. The decoder subtracts the first packet. This is the perf view: the package upload to the compiler runs from ~1692 to ~2072 ms (first `ProvidePackageFileData` request to the last reply).

What the capture shows:

- **The `--ide` process is plain keep-alive HTTP**, serving `ide\` static files (`main.htm`, `*.js`, `*.css`, codicon, monaco). Not a WebSocket. One `GET` that names a bad passkey gets `HTTP/1.1 404 bad passkey`.
- **Every compiler connection is a WebSocket upgrade** on `/<passkey>/{root,fs,debugger,language,...}`, then binary frames (opcode `0x2`). Server frames are unmasked; client frames are masked (the decoder unmasks them).
- **The root protocol, in order** (decoded in PROTOCOL-verified.md; the sizes are run10's): client sends PreInitialize, `0,1,10000,1,9` + the licence key; server replies 12 bytes, ending in the compiler's pid; client sends Initialize, 14,978 bytes: 17 of flags, the 967-byte list of the packages the page knows by GUID (`.{...}_VBA`, `.{...}_VBRUN`, ...) and a 13,994-byte language JSON; server replies 66 bytes = the five `fs/debugger/lsp/formImage/liveBackup` ports (little-endian) + the serverID GUID; client sends LoadProject, 93 bytes holding the project's path; **server** pushes the project's settings JSON (push 243, 1,804 bytes), which the client answers. Then each referenced package's full source is streamed to the compiler as fragmented frames of base64.

**The live stream.** With `%TBPROBE_PIPE%` set, every record also goes to that named pipe, as the record is written: the socket lines unchanged, and each log line as `#L <us> <text>`. Each process connects once, so one process's records arrive in order. The hooked call only queues the record; a thread of the probe's own writes the queue to the pipe, so a slow reader never stalls a compiler thread. The hooked `ExitProcess` and `TerminateProcess` wait up to 2 s for the queue to empty first. A process ended from outside loses what is still queued; the file still has it. In run14 and run15 the stream held every record the file did (PROTOCOL-verified.md section 9).

Run files: `probe/run10.tbprobe.log` (probe text log) and `probe/run10.sock` (raw socket capture). `node probe/decode-ws.mjs probe/run10.sock [--pid N] [--port N] [--bytes N] [--raw]` decodes it.

The runner caps a run at 60s (`tbbuild --timeout 40` for a clean compile-wait plus a 60s hard process cap; a clean compile of these probes settles in a few seconds) and sweeps any process left under its private copy, by image path, never by image name.

## Open probes (dynamic)
1. Which window the `--compiler=<HWND>` value (8461012 in the capture) is (class name). It is stable for the shell's lifetime.
2. What `QueryFullProcessImageNameW` and `NtQuery*` are used for. It is not a check that blocks a replaced stub.
3. A man-in-the-middle that *rewrites* frames. Reading them does not need one: the capture is in-process.
