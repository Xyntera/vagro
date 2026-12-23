/* #1450 A SUBSET THAT LOOKS LIKE THE WHOLE.

   Every cohort number this project quotes excludes rig accounts by marker. That is right, and it has one failure mode: a number that
   is a subset reads exactly like a number that is the whole, and the reader cannot tell. `/api/people` reported `markedRigs` for
   accounts; nothing reported the *rows* the exclusion removes from the tables the cohorts are computed from.

   WHAT THIS PINS: the SQL covers every table in one list, the view answers for a table with no rows instead of omitting it, and the
   share is arithmetic rather than a claim.

   A RED HERE MEANS: a table dropped out of the split, or an empty table silently disappeared from the answer. */
import assert from 'node:assert/strict';
import { TABLES, rigSplitSql, rigSplitView } from '../rig-split.js';

/* the list is the one place the tables are named */
assert.deepEqual(TABLES.map((t) => t.name), ['players', 'funnel_sessions', 'positions'], 'the tables a cohort is computed from');

/* the SQL names each of them once, and joins on the column that list says */
const sql = rigSplitSql();
for (const t of TABLES) assert.ok(sql.includes(`FROM ${t.name}`), `${t.name} is in the statement`);
assert.equal((sql.match(/UNION ALL/g) || []).length, TABLES.length - 1, 'one branch per table, joined by UNION ALL');
assert.ok(sql.includes('JOIN players p ON p.id = r.player_id'), 'the non-player tables join on the key the list declares');
assert.ok(sql.includes('p.test_marker IS NOT NULL') && sql.includes('p.test_marker IS NULL'), 'both sides of the marker are counted');
assert.ok(!/SELECT [a-z_]+,/.test(sql), 'counts only - no column of a row is selected');

/* the view: both counts, the total, and the share */
const view = rigSplitView([
  { table_name: 'players', rig: 236, unmarked: 128 },
  { table_name: 'funnel_sessions', rig: 900, unmarked: 12 },
]);
assert.deepEqual(view.players, { rig: 236, unmarked: 128, total: 364, excludedShare: 0.648 });
assert.deepEqual(view.funnel_sessions, { rig: 900, unmarked: 12, total: 912, excludedShare: 0.987 });

/* a table with no rows answers, rather than going missing from the answer */
assert.deepEqual(view.positions, { rig: 0, unmarked: 0, total: 0, excludedShare: 0 }, 'an empty table says zero, not nothing');
for (const t of TABLES) assert.ok(view[t.name], `${t.name} is always present`);

/* and the route carries it */
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
assert.match(src, /rowsExcludedAsRig: rigSplitView\(await store\.rigSplit\(\)\.catch\(\(\) => \[\]\)\)/, 'the operator surface carries the split');
assert.match(src, /async rigSplit\(\) \{ const r = await pool\.query\(rigSplitSql\(\)\); return r\.rows; \}/, 'and the store answers it from the one statement');

console.log('the rig exclusion is visible: ok');
