/* #1450 A SUBSET THAT LOOKS LIKE THE WHOLE, AND A FAILURE THAT LOOKED LIKE AN EMPTY TABLE.

   Every cohort number this project quotes excludes rig accounts by marker. `/api/people` reported `markedRigs` for accounts and
   nothing reported the rows the exclusion removes from the tables a cohort is computed from.

   THE FIRST VERSION OF THIS FIELD FAILED AT ITS OWN PURPOSE, and this file exists to keep that failure out:
     - a failed query, or a store with no database, answered `0/0` for all three tables - byte-identical to an empty database, in the
       one field whose job is to separate "no rows yet" from "not measured";
     - the outer catch omitted the field entirely, so "not measured" was zeros in one branch and missing in the other;
     - `funnel_sessions` and `positions` were INNER JOINed to `players`, so rows whose player is gone - exactly what the retention
       sweep creates - appeared in no bucket, and the total silently excluded what it could not see;
     - `excludedShare` rounded, so 1999 of 2000 printed `1`: "all of it" with a human row in the table;
     - and it was on a public endpoint with no token.

   A RED HERE MEANS: one of those came back. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyAt } from './support/read-source.mjs';
import { TABLES, rigSplitSql, rigSplitView } from '../rig-split.js';

/* the list is the one place the tables are named */
assert.deepEqual(TABLES.map((t) => t.name), ['players', 'funnel_sessions', 'positions'], 'the tables a cohort is computed from');

const sql = rigSplitSql();
for (const t of TABLES) assert.ok(sql.includes(`FROM ${t.name}`), `${t.name} is in the statement`);
assert.equal((sql.match(/UNION ALL/g) || []).length, TABLES.length - 1, 'one branch per table');
assert.ok(sql.includes('LEFT JOIN players p ON p.id = r.player_id'), 'the non-player tables LEFT JOIN, so an orphan is counted rather than dropped');
assert.ok(sql.includes('count(*) FILTER (WHERE p.id IS NULL)::int AS orphan'), 'and orphans are their own number');

/* NOT MEASURED IS null, never zeros */
assert.equal(rigSplitView([]), null, 'an empty answer is not a measurement');
assert.equal(rigSplitView(null), null, 'nor is no answer');
assert.equal(rigSplitView([{ table_name: 'players', rig: 1, unmarked: 1, orphan: 0 }]), null, 'nor is a partial one');

/* the view: every bucket, the total, and a share that cannot round up to certainty */
const view = rigSplitView([
  { table_name: 'players', rig: 236, unmarked: 128, orphan: 0 },
  { table_name: 'funnel_sessions', rig: 900, unmarked: 12, orphan: 3 },
  { table_name: 'positions', rig: 1999, unmarked: 1, orphan: 0 },
]);
assert.deepEqual(view.players, { rig: 236, unmarked: 128, orphan: 0, total: 364, excludedShare: 0.648 });
assert.deepEqual(view.funnel_sessions, { rig: 900, unmarked: 12, orphan: 3, total: 915, excludedShare: 0.983 }, 'the orphan is in the total');
assert.equal(view.positions.excludedShare, 0.999, '1999 of 2000 is not 1: a share that rounds to certainty lies at the boundary');
/* THE OTHER END, which flooring alone broke: 1 of 2000 floored to 0, so a single rig row read as "none" */
const oneRig = rigSplitView([{ table_name: 'players', rig: 0, unmarked: 5, orphan: 0 }, { table_name: 'funnel_sessions', rig: 1, unmarked: 1999, orphan: 0 }, { table_name: 'positions', rig: 1, unmarked: 3999, orphan: 0 }]);
assert.equal(oneRig.funnel_sessions.excludedShare, 0.001, '1 of 2000 is not 0: a share that floors to zero denies a row that exists');
assert.equal(oneRig.positions.excludedShare, 0.001, 'nor is 1 of 4000');
/* the invariant, stated as the property rather than as two numbers */
for (const row of [view.players, view.funnel_sessions, view.positions, oneRig.funnel_sessions, oneRig.positions]) {
  assert.equal(row.rig > 0, row.excludedShare > 0, `rig ${row.rig} and share ${row.excludedShare} must agree about whether anything was excluded`);
}

/* a table with no rows answers, rather than going missing from the answer */
const empty = rigSplitView(TABLES.map((t) => ({ table_name: t.name, rig: 0, unmarked: 0, orphan: 0 })));
for (const t of TABLES) assert.deepEqual(empty[t.name], { rig: 0, unmarked: 0, orphan: 0, total: 0, excludedShare: 0 }, 'an empty table says zero, not nothing');

/* the route: operator-gated, and a failure is null */
const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
assert.match(src, /const operator = Boolean\(OPERATOR_TOKEN\) && str\(req\.headers, 'x-operator-token'\) === OPERATOR_TOKEN;/, 'the split needs a configured, matching token');
assert.match(src, /rowsExcludedAsRig: operator \? await store\.rigSplit\(\)\.then\(\(r\) => rigSplitView\(r\)\)\.catch\(\(\) => null\) : null,/, 'and a failed query is null, never zeros');
assert.match(src, /sessionsByArrival: null, note: 'counts unavailable/, 'the outer catch answers null too, not an absent field, for every field the healthy body carries - sessionsByArrival included');
/* AND EVERY KEY THE HEALTHY BODY CARRIES IS ON THE CATCH BODY, as null: the third time this file had a field that existed on one
   branch and not the other */
{
  /* #1400 the route is READ, not guessed at with a window: bodyAt returns the block at the needle, whole */
  const body = bodyAt(src, src.indexOf("url.pathname === '/api/people'"));
  const healthy = body.slice(body.indexOf('return send(res, 200, {'), body.indexOf('} catch'));
  const caught = body.slice(body.indexOf('} catch'));
  for (const key of ['peopleSince', 'peopleBeforeCutoff', 'peopleBeforeCutoffIsAFloor', 'peopleBeforeEvidence', 'unknownOlder', 'markedRigs', 'rowsExcludedAsRig']) {
    assert.ok(healthy.includes(`${key}:`), `the healthy body carries ${key}`);
    assert.ok(caught.includes(`${key}:`), `the catch body must carry ${key} too, as null`);
  }
}
assert.match(src, /async rigSplit\(\) \{ const r = await pool\.query\(rigSplitSql\(\)\); return r\.rows; \}/, 'the store answers it from the one statement');

console.log('the rig exclusion is visible: ok');
