# The bootstrap pair

`tblaunch.exe` and `tblaunch64.exe` here are the tblaunch that `build.mjs` builds with when there is neither
`--tblaunch <exe>` nor `out/launcher/tblaunch.exe`: what a fresh checkout builds its first install with. The 32-bit one
runs every variant (`--arch` picks the compiler); the 64-bit one is kept as the pair of what the 32-bit one builds.

`build.mjs` never writes into this folder. The pair is refreshed deliberately, at the owner's word: build and check a new
one, copy both exes here, and rewrite this file.

| file | bytes | sha1 |
|---|---|---|
| `tblaunch.exe` | 1,153,536 | `6806eee239fd149a5ff9af80168e7f2a2dcc5013` |
| `tblaunch64.exe` | 1,759,232 | `13bdb62433e04dc05721b0a703f6a29da403dd7b` |

- **Sources:** `src/launcher` and `src/shared` as they stood on 2026-10-17 before tblaunch 1.0, in the private repository
  this one was made from (its commit "Version gate before launch for every command and tbprobe"): earlier than this
  repository's first commit of the launcher, "The launcher and the protocol notes before tblaunch 1.0", from which they
  differ in six files. Built with `node build.mjs`, whose tblaunch was an `out/launcher/tblaunch.exe` of the same sources
  built the step before.
- **Built with:** twinBASIC BETA 1010 (win32 and win64 compilers, `tblaunch build`). **This pair runs only a compiler of
  BETA 1010 or later**: an older one is refused with exit 2 before any process starts, and so is one whose version
  cannot be read.
- **PE:** the 32-bit exe is PE32 console, the 64-bit one PE32+ AMD64 console with HIGH_ENTROPY_VA set in the header by
  `build.mjs`; both DYNAMIC_BASE, NX_COMPAT, TERMINAL_SERVER_AWARE.
- **Builds are not byte-repeatable** (they embed compiler memory): a build by this pair has the same sizes and different
  sha1s.
- **Published here on 2026-12-26** as the private repository kept it, after a scan of both files for the user name, a
  home-folder path, a path of the owner's working folders, an email address and the twinBASIC licence key, in 8-bit and
  UTF-16 text: none.

Checks passed with this pair when it was made (2026-10-17, no tbbuild run, by the owner's rule):

| check | result |
|---|---|
| `node build.mjs --tblaunch bootstrap/tblaunch.exe --out <scratch>` | 9 built (7.1 s), every PE-flag check matches, same sizes |
| that build's `tblaunch.exe compile src/launcher` (BETA 1010) | exit 0 |
| `bootstrap/tblaunch.exe compile src/launcher --ide <BETA 1007>` | exit 2, refused |
| the same sources' build in `out/launcher/`: BETA 1005 and 1007 `compile`, `build`, `run`, `spawn`, `wsexit`, `errtest compile`, `--arch win64` | exit 2, no process started |
| that build on BETA 1010: `compile`, `spawn`, `wsexit`, `run` (IDE and `--exe --print-sink`), `build --community` (exit 5, the licence-restriction line as the message) | as expected |
