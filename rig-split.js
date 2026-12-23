/* rig-split.js - how many rows the rig exclusion removes, said out loud.

   WHY. Every cohort number this project quotes excludes rig accounts by marker, and a number that is a subset reads exactly like a
   number that is the whole. `peopleCounts` reports `markedRigs` for accounts; this reports the *rows* the exclusion removes from the
   tables a cohort is computed from.

   THE RULE THIS FILE EXISTS TO KEEP: **"not measured" must never look like "measured zero".** A failed query, a store with no
   database, an empty answer - none of those is a database with no rows, and the first version of this module answered `0/0` for all
   of them, byte-identical to an empty table. `view()` returns `null` for "not measured"; the caller passes that through.

   ORPHANS ARE COUNTED, NOT HIDDEN. `funnel_sessions` and `positions` have no foreign key to `players`, and the retention sweep
   creates rows whose player is gone. An INNER JOIN would drop exactly those rows and report a total that silently excludes what it
   cannot see - in the direction that makes the data look cleaner than it is. Every non-player table is LEFT JOINed and rows with no
   player are their own count.
*/
'use strict';

/* The tables a cohort is computed from, and how each one reaches `players`. `self` means the table IS the players table. */
const TABLES = [
  { name: 'players', self: true },
  { name: 'funnel_sessions', key: 'player_id' },
  { name: 'positions', key: 'player_id' },
];

function rigSplitSql(tables = TABLES) {
  return tables.map((t) => {
    if (t.self) {
      return `
    SELECT '${t.name}' AS table_name,
      count(*) FILTER (WHERE test_marker IS NOT NULL)::int AS rig,
      count(*) FILTER (WHERE test_marker IS NULL)::int AS unmarked,
      0::int AS orphan
    FROM ${t.name}`;
    }
    return `
    SELECT '${t.name}' AS table_name,
      count(*) FILTER (WHERE p.id IS NOT NULL AND p.test_marker IS NOT NULL)::int AS rig,
      count(*) FILTER (WHERE p.id IS NOT NULL AND p.test_marker IS NULL)::int AS unmarked,
      count(*) FILTER (WHERE p.id IS NULL)::int AS orphan
    FROM ${t.name} r LEFT JOIN players p ON p.id = r.${t.key}`;
  }).join(' UNION ALL ');
}

/* Not measured is `null`, never zeros. `rows` that is not a non-empty array cannot be a measurement of three tables. */
function rigSplitView(rows, tables = TABLES) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const byName = new Map(rows.map((r) => [r.table_name || r.table, r]));
  if (!tables.every((t) => byName.has(t.name))) return null; /* a partial answer is not an answer */
  const out = {};
  for (const t of tables) {
    const r = byName.get(t.name) || {};
    const rig = Number(r.rig) || 0;
    const unmarked = Number(r.unmarked) || 0;
    const orphan = Number(r.orphan) || 0;
    const total = rig + unmarked + orphan;
    /* THE INVARIANT IS `rig > 0` IF AND ONLY IF `share > 0`, AND IT HAS TO HOLD AT BOTH ENDS.
       Rounding broke the top: 1999 of 2000 is 0.9995 and printed as 1, "all of it" with a human row in the table. Flooring alone
       breaks the bottom: 1 of 2000 floors to 0, so a single rig row reads as "none". Floored, with one unit as the floor when there
       is anything to count - so the share can never claim certainty it does not have, nor deny a row that exists. */
    const raw = total ? rig / total : 0;
    const excludedShare = rig === 0 ? 0 : Math.max(0.001, Math.floor(raw * 1000) / 1000);
    out[t.name] = { rig, unmarked, orphan, total, excludedShare };
  }
  return out;
}

module.exports = { TABLES, rigSplitSql, rigSplitView };
