// The decision behind `3-run-check.mjs`'s confirmation re-run (r35a; the owner, 2026-10-18: "If a sample fails that
// didn't previously fail, we'll run it again to ensure it wasn't a system-load issue").
//
// A sample the run reports as NEW (failing, and not in the baseline as it failed) is run again once. `first` is the entry
// of that failure as --write-expect would write it; `second` is the outcome of the re-run, { state, entry? } as the script
// keeps outcomes (state: fail | matched | notRun | skipped | excluded); `baseline` is the baseline's entry for the sample,
// or null. A pure function: it reads nothing.
//
//   recheckVerdict(first, second, baseline) -> "confirmed" | "flaky" | "different"
//
// - confirmed: it failed again in the same way (the entries are equal). It stays NEW.
// - flaky: it passed, or its second failure is the baseline's own entry. It is not new.
// - different: it failed again, in another way, or the re-run did not judge it (it was not reached). It stays NEW, and
//   both results are shown.

export function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
  return v;
}
const canon = (v) => JSON.stringify(sortKeys(v));

export function recheckVerdict(first, second, baseline = null) {
  if (second?.state === "matched") return "flaky";
  if (second?.state !== "fail") return "different";
  if (baseline && canon(baseline) === canon(second.entry)) return "flaky";
  return canon(first) === canon(second.entry) ? "confirmed" : "different";
}

/** What a re-run's result is called in a report: the entry of a failure, or { kind: "matched" } for a pass. */
export function secondEntry(second) {
  if (second?.state === "matched") return { kind: "matched" };
  if (second?.state === "fail") return second.entry;
  return { kind: "notJudged", state: second?.state ?? "notRun" };
}
