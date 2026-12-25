# Running jobs under Lanes

Every test, probe, check and install runs as a job file under **Lanes**: **Warden**, a server on the owner's machine that
shares the processors among every project's builds and tests, and **Drover**, the runner that runs a job file under it. Lanes
is closed source and is reached only on the owner's machine. Its specification is in its own repository (`spec/running.md`:
the commands, exit codes, logs and `result.json`; `spec/job-file.md`; `spec/shared-services.md`).

> Most job files in `jobs/` run scripts that are not in this repository yet ([WIP.md](../WIP.md), Next); `install`,
> `release-check` and `serve` run on what is here.

## Rules

- Jobs run as `python -m drover run <job file>` from Lanes' `python/` folder, with no `--alone` and no `--width`. Logs go to
  `out/drover/<job>/`. A job's working folder (`{jobdir}`) is gone when it ends: read its results from the logs.
- `python -m drover check <job file>` checks one and starts nothing; `tools/check-jobs.mjs` checks every job file, giving a
  parameter with no default a stand-in.
- **Never stop the running Warden**, and start no job while the Lanes session holds jobs for a restart. A Warden swapped in
  by `--replace` keeps every running job.
- Warden and Drover are changed only by their own session: report faults to the owner.
- **A job that needs load holds Warden's `system-load` itself**, on the processes that need it or in the header's `needs`,
  in short stretches: while any job holds it, timing-sensitive work outside Warden fails more often.
- A run whose result is a time is a job of priority `timing`.
- Only one job at a time holds a checkout, so work meant to run beside another job's goes into the same job file.

## The pin

The Lanes release the job files are written for is a pin, `spec-0.27.1` now; moving it is the owner's word. Its services are
at `broker-hold-3` (the broker that hands out private desktops) and `lease-v6-t2-1` (twinBASIC's LLVM cache server, two
threads and two lanes: the hold's argument "2", its version and `"lanes": 2` go together). A job at another version of a
service shares no server with ours: each waits for the other's jobs to end. After a move: set the services' versions the
release names, check every job file, and run the landing job.

## What a job file can use

`drover run --repeat N`, `--list`, `--only`, `--exclude` (which wins over a unit brought inside a Droverish process), `--set`
(a subset named in the file's `sets`, each `{ "only": [...] }` or `{ "exclude": [...] }`). `--only` brings in the units its
units follow. In a job file of `"version": "0.25"` or later, `{root}` and `{jobdir}` are replaced inside a parameter's
value. From 0.27.0 a process's `"artefacts"` are copied from a failed try into the log folder, and every process gets
`DROVER_LOGS`; from 0.27.1 a namespace whose only units say `"after": "all"` runs them.

Drover's exit codes: 3 a Warden slow to answer, 4 a wait limit on a Warden that is stopping, 5 a job ended by `python -m
drover stop J-<n>` (graceful first; at once on a second stop or with `--now`). A job takes its shared services all or none.
