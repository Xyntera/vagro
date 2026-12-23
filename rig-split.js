/* rig-split.js - how many rows the rig exclusion removes, said out loud.

   WHY. Every cohort number this project quotes - returning sessions, first-move medians, how many people played - excludes rig
   accounts by marker. That is right, and it has one failure: a number that is a subset looks exactly like a number that is the whole,
   and the reader has no way to tell. `peopleCounts` already reports `markedRigs` for accounts; this does the same for the *rows* the
   cohort is actually computed from, so "6 people" comes with "and 4,182 rig rows were not counted".

   WHAT IT IS NOT. Not a claim that the marker is right - an unmarked rig leak is exactly the case the marker cannot see, and
   `ops/FUNNEL.md` has the procedure for that. This only makes the exclusion visible. */
'use strict';

/* The tables whose rows carry a player id, and the column the rig test joins on. Kept as data so the SQL below is generated from one
   list rather than typed three times. */
const TABLES = [
  { name: 'players', key: 'id' },
  { name: 'funnel_sessions', key: 'player_id' },
  { name: 'positions', key: 'player_id' },
];

/* One statement: for each table, rows whose player is marked and rows whose player is not. No join to a list of names, no id in the
   output - counts only, the same rule `/api/people` follows. */
function rigSplitSql(tables = TABLES) {
  const parts = tables.map((t) => `
    SELECT '${t.name}' AS table_name,
      count(*) FILTER (WHERE p.test_marker IS NOT NULL)::int AS rig,
      count(*) FILTER (WHERE p.test_marker IS NULL)::int AS unmarked
    FROM ${t.name}${t.name === 'players' ? ' p' : ` r JOIN players p ON p.id = r.${t.key}`}`);
  return parts.join(' UNION ALL ');
}

/* The view the route sends: per table, both counts, the total, and the share the exclusion removes. A table with no rows answers
   0/0 rather than being omitted, so "no rows yet" and "not measured" stay different. */
function rigSplitView(rows, tables = TABLES) {
  const byName = new Map((rows || []).map((r) => [r.table_name || r.table, r]));
  const out = {};
  for (const t of tables) {
    const r = byName.get(t.name) || {};
    const rig = Number(r.rig) || 0;
    const unmarked = Number(r.unmarked) || 0;
    const total = rig + unmarked;
    out[t.name] = { rig, unmarked, total, excludedShare: total ? Number((rig / total).toFixed(3)) : 0 };
  }
  return out;
}

module.exports = { TABLES, rigSplitSql, rigSplitView };
