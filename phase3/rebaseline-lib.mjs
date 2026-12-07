// The merge behind `3-run-check.mjs --rebaseline` (partial rebaseline of one mode's entry in an expect file).
//
// A mode's entry is { buildFails: { "<group>": { samples: [id...] } }, samples: { "<id>": entry } }, entry being
// { kind: "dies" ... } | { kind: "mismatch", findings: [...] }. `report` is the run's `expect` object (expected, gone,
// new, matched, ...): only the ids it JUDGED are ever changed, so a sample left out, excluded or not run keeps its
// entry whatever the regex says. A pure function: it reads nothing and returns a new entry.
//
//   rebaselineEntry(modeEntry, report, idRegex?) -> { entry, added, replaced, removed, untouched }
//
// - selected = the judged ids (report.new, report.gone, and the expected and matched ones, which change nothing) that
//   match idRegex; with no idRegex, the ids of report.new and report.gone.
// - a selected `new` id is written as the run saw it: added when the mode's entry did not list it, replaced when it did.
//   A new id that is now a buildFails entry leaves `samples` and joins its group; one that was in a group and now has
//   a sample entry leaves the group.
// - a selected `gone` id is removed, from `samples` or from its group.
// - buildFails: a group is touched only when one of its ids is selected; it loses and gains only selected ids, and a
//   group left with no id is dropped. An untouched group is kept as it was.
// - `untouched` is the number of ids the entry lists after the merge that this run did not add or replace.

export function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
  return v;
}

export function rebaselineEntry(modeEntry, report, idRegex = null) {
  const samples = { ...(modeEntry?.samples ?? {}) };
  const groups = {};
  for (const [g, v] of Object.entries(modeEntry?.buildFails ?? {})) groups[g] = { ...v, samples: [...v.samples] };
  const wanted = (id) => (idRegex ? idRegex.test(id) : true);
  const changes = []; // { id, op: "added" | "replaced" | "removed", entry?, was? }

  const dropFromGroups = (id) => {
    for (const [g, v] of Object.entries(groups)) {
      if (!v.samples.includes(id)) continue;
      v.samples = v.samples.filter((x) => x !== id);
      if (!v.samples.length) delete groups[g];
    }
  };
  const inFile = (id) => id in samples || Object.values(groups).some((v) => v.samples.includes(id));

  for (const g of report.gone ?? []) {
    if (!wanted(g.id)) continue;
    const had = inFile(g.id);
    delete samples[g.id];
    dropFromGroups(g.id);
    if (had) changes.push({ id: g.id, op: "removed", was: g.was });
  }
  for (const n of report.new ?? []) {
    if (!wanted(n.id)) continue;
    const had = inFile(n.id);
    delete samples[n.id];
    dropFromGroups(n.id);
    if (n.entry.kind === "buildFails") {
      const v = (groups[n.entry.group] ??= { samples: [] });
      v.samples.push(n.id);
    } else samples[n.id] = n.entry;
    changes.push({ id: n.id, op: had ? "replaced" : "added", entry: n.entry, was: n.was });
  }
  for (const v of Object.values(groups)) v.samples.sort();

  const listed = Object.keys(samples).length + Object.values(groups).reduce((n, v) => n + v.samples.length, 0);
  const touched = changes.filter((c) => c.op !== "removed").length;
  return {
    entry: sortKeys({ ...(modeEntry ?? {}), buildFails: groups, samples }),
    added: changes.filter((c) => c.op === "added").length,
    replaced: changes.filter((c) => c.op === "replaced").length,
    removed: changes.filter((c) => c.op === "removed").length,
    untouched: listed - touched,
    changes,
  };
}

// The whole file: the mode's entry replaced by the merge, the other modes and `format` as they were.
export function rebaselineFile(file, modeKey, report, idRegex = null) {
  const m = file.modes?.[modeKey];
  if (!m) throw new Error(`the file has no entry for ${modeKey}`);
  const r = rebaselineEntry(m, report, idRegex);
  return { ...r, file: { ...file, modes: { ...file.modes, [modeKey]: r.entry } } };
}
