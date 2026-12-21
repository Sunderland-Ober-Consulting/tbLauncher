# shoot_docs over `tblaunch ide --control`: the interface

Part 1 of the plan for step 3 of the shared screenshot code (the owner, 2026-12-20; RESUME.md, "Shared screenshot code"). **A draft, to be agreed
with the docs session before anyone writes code.** Read from shoot_docs.mjs at docs `fc84a729`, CONTRACT.md 2.8, and
`experiments/docs-lanes/control-ide.mjs`, which eleven of the docs repo's IDE lanes passed on. No shoot_docs setup has run over the channel yet.

## What it can save, measured

The timed full run of 2026-12-20 (68 min of IDE time; shipped IDE):

| | IDE time |
|---|---|
| starting and closing the IDE, all 104 jobs, the project's compile included | 637 s, 16% |
| the same, for the 28 jobs that could share an IDE (below) | 151 s, 4%: 5.4 s a job |
| of that, the fixed 1 s in `attachIde`, which goes without the channel (part 2) | 28 s |
| a switch of project in an open IDE (PLAN-webview-ide.md 23, other projects, another beta) | 1 to 2 s |

**So sharing one IDE between projects saves about 80 s of 68 min, 2%** (an estimate: 28 jobs, 5.4 s less 1 s and less a switch of 1.5 s). The waits of part 2
are worth more than ten times that. What else the channel could save is not measured:

- **Waits on events.** The channel tells of `settled`, `build`, `console` and `compilerEnded`, where shoot_docs looks at the page every 100 to 250 ms.
- **Calls to the page.** 38,362 `evaluate` calls took 616 s. Whether one is quicker over the pipe is not known.

## Step A: one IDE a setup, as now

`launchIde` and `attachIde` (scripts/lib/tb-ide.mjs) get a second way. Nothing above them changes.

**How it is chosen:** one option that names the program, given to shoot_docs and passed to `Lane`. Without it everything is as today. Its name and what the docs repo
says of it are the docs session's.

**What `launchIde` returns, as today:** `{ pid, launcher, folders, port, slot, desktop, hook }`. `port` is the channel's name. A caller that uses `port` as a number is
in the list below.

**What the connection must have:**

| member | over the port | over the channel |
|---|---|---|
| `send(method, params, { timeout })` | DevTools socket, 30 s | `cdp`; the client keeps the time limit, with the same error text |
| `evaluate(expression, { awaitPromise, timeout })` | the same | the same, through `send` |
| `on(f)` | every protocol event | only those subscribed: the client subscribes to the events of a domain when it is enabled |
| `onClose(f)`, `close()` | the socket; the IDE goes on | **`close` ends the IDE.** `closeProject` closes and then ends the IDE, so this is harmless there |
| `dialogs`, `pageBlocked`, `wire`, `shot` | set by `attachIde` and shoot_docs | the same |
| `events` | none | new: `settled`, `build`, `console`, `compiler`, `compilerEnded`, `safeMode`; null over the port, so that a caller can ask |

**What gets simpler:** the defaults hook goes in before `load`, so there is no second connection, no race and no reload.

**What does not work over the channel** (it reaches the IDE's own page and nothing else):

| setup | why | answer |
|---|---|---|
| `webpage` | `attach(run.lane.port, url)`: the WEBPAGE pane is a page of its own | stays on the port |
| `troubleshooting-box` | the shipped shell's own box | stays on the shipped IDE |
| `web` | a Chrome, no IDE | not concerned |

`help` attaches to a second port, the help add-in's own window's, which is not the IDE's: it should work, not tried. The `Target.*` calls have not been traced to their setups.

## Step B: one IDE, several projects

Only worth doing if step A shows more than the 2% above. What assumes one IDE a setup today:

- `Lane.open` refuses a second project, and `copy`, `work` and the slot are the lane's.
- `PAGE_DEFAULTS` wraps `hostAppObject`: run twice, it wraps the wrapper. It must run once an IDE.
- What a setup leaves in the page: the theme, the page's size, a fake clock, a time zone, an emptied licence key, floating panels, the build target.
- The environment is the IDE's: a setup with its own `APPDATA` or `TB_SHOT_SIGNALS` cannot share.

**The setups that could share**, by their `start` and `prepare`: `sample`, `settings` and its `-symbols`, `-version` and `-fusion`, `glyphs`, `code`, `code-chapter`,
`debugging`, `featuremap`, `assert`, `codelens`, `memory`, `projects`, `projects-refs`, `sample2` to `sample7` and `sample9`. Not checked one by one.
**Those that cannot:** any with `end`, `closing`, an add-in, a program, Office, or a first start.

**A cost:** Warden gives lanes to units. Several setups in one IDE are one longer unit, which packs worse, and a crash loses them all.

## The test of step A

1. The docs repo's shoot_docs with the second way, on `codelens`, `memory`, `code`, `settings-symbols` and `sample6`, staged, over the port and over the channel.
2. Every verdict the same, and the timing hook on both: start, `evaluate` per call, the gaps.
3. Then every setup but the three above.
4. The shipped-IDE route: its pictures and lanes as before.

## Asked of the docs session

1. Is the second way in `tb-ide.mjs`, or in a module of its own that `tb-lane.mjs` picks?
2. The Node client (`tools/tb-control.mjs`) is here. May a copy live in the docs repo, under its conditions, or is it loaded from a path given?
3. Is `events` the right place for the new events, or should `wire` carry them?
