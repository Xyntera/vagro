/* prune.js - the retention rule for the tables that fill up with instrumentation.

   THE MEASUREMENT THAT PRODUCED IT, on 22 December 2026: `positions` held 8,337 rows for a world of 333 players. 7,476 of them
   (90%) belonged to 534 player ids that have no `players` row at all, 760 (9%) were rig-marked, and 91 (1.1%) belonged to
   unmarked players. Nothing in the table was older than nine days. The table is small in absolute terms, which is why this rule
   is not about disk: it is about not letting the table become the thing that makes "how many people played" unanswerable.

   WHAT IT KEEPS, because a rule that names only what it deletes is a rule nobody can check:
     - a row for an unmarked player inside its window is never touched: 14 days for positions, 90 for the funnel, 180 for the
       join views. Those are the only rows that can be a person's.
     - `players` is not in this file at all. The unmarked accounts are the unknown bucket, the only evidence of what happened
       before the marker rule, and deleting them is a separate decision with a list in front of somebody.
     - nothing is deleted by hand. The 14 December block (6,794 orphaned rows) is deleted by this rule like any other orphan row,
       and its numbers live in ops/INCIDENTS.md because a row can be the only record of what happened at a particular size.

   HOW IT RUNS: a dry run by default. `PRUNE=1` is the only thing that makes it delete, because a destructive default that turns
   itself on is how a retention rule becomes an incident. Batched at 5,000 rows a statement so a sweep cannot hold a lock for the
   length of a table, and it logs counts only - no ids, no names, nothing a log reader could turn back into a person. */
'use strict';

const { describe } = require('./safe-read');
const { isProtected, PROTECTED_TABLES } = require('./backup'); /* #1443 the one list of tables no deleting path may touch */ /* #1424zh every read of an unknown error goes through the guarded reader: a property that throws on access would throw inside the sweep's own error path */

const BATCH = 5000;
const MAX_BATCHES = 200; /* 1,000,000 rows a run: a ceiling on a mistake, not a target */

/* `keep` is a Postgres interval literal, `ts` is the column it is measured on, `where` decides which rows of that table the rule
   owns. Every rule is one sentence a person can read against the table. */
const RULES = [
  { name: 'positions:rig', table: 'positions', ts: 'ts', keep: '24 hours', where: "player_id IN (SELECT id FROM players WHERE test_marker LIKE 'rig%')" },
  { name: 'positions:orphan', table: 'positions', ts: 'ts', keep: '24 hours', where: 'NOT EXISTS (SELECT 1 FROM players p WHERE p.id = positions.player_id)' },
  { name: 'positions:player', table: 'positions', ts: 'ts', keep: '14 days', where: 'player_id IN (SELECT id FROM players WHERE test_marker IS NULL)' },
  { name: 'funnel_sessions:rig', table: 'funnel_sessions', ts: 'started_at', keep: '7 days', where: "player_id IN (SELECT id FROM players WHERE test_marker LIKE 'rig%')" },
  { name: 'funnel_sessions:player', table: 'funnel_sessions', ts: 'started_at', keep: '90 days', where: 'player_id IN (SELECT id FROM players WHERE test_marker IS NULL)' },
  { name: 'join_views:rig', table: 'join_views', ts: 'at', keep: '7 days', where: 'rig' },
  { name: 'join_views:unmarked', table: 'join_views', ts: 'at', keep: '180 days', where: 'NOT rig' },
];

const whereSql = (rule) => `${rule.ts} < now() - interval '${rule.keep}' AND (${rule.where})`;

async function countRule(query, rule) {
  const r = await query(`SELECT count(*)::int AS n FROM ${rule.table} WHERE ${whereSql(rule)}`);
  const n = r && r.rows && r.rows[0] ? r.rows[0].n : 0;
  return Number(n) || 0;
}

async function deleteRule(query, rule, batch = BATCH, maxBatches = MAX_BATCHES) {
  let deleted = 0;
  for (let i = 0; i < maxBatches; i++) {
    /* ctid, because not every table here has a single-column primary key and a DELETE cannot take a LIMIT directly */
    const r = await query(`DELETE FROM ${rule.table} WHERE ctid IN (SELECT ctid FROM ${rule.table} WHERE ${whereSql(rule)} LIMIT ${batch})`);
    const n = (r && r.rowCount) || 0;
    deleted += n;
    if (n < batch) break;
  }
  return deleted;
}

/* one pass over every rule. A rule that fails does not stop the others: a sweep that dies on the funnel because a column moved
   should still prune the positions, and the failure is named in the result. */
async function pruneOnce({ query, dryRun = true, log = (...a) => console.log(...a), rules = RULES, batch = BATCH }) {
  const out = [];
  for (const rule of rules) {
    /* #1443 A SNAPSHOT A SWEEP CAN DELETE IS NOT A BACKUP. Checked by name, here, in the loop every rule passes through - not in a
       pattern the rules happen to avoid, and not in a comment. tests/1443zh hands this function a rule aimed at every table in the
       database and fails if any DELETE reaches a protected one. */
    if (isProtected(rule.table)) {
      out.push({ name: rule.name, table: rule.table, skipped: 'protected' });
      log(`prune ${rule.name}: skipped, ${rule.table} is protected (${PROTECTED_TABLES.join(', ')})`);
      continue;
    }
    try {
      const matched = await countRule(query, rule);
      const deleted = dryRun || matched === 0 ? 0 : await deleteRule(query, rule, batch);
      /* #1424zh THE SWEEP READS ITS OWN WORK BACK. `deleted` is what the DELETE statements claimed, and a claim is not a fact: a
         statement that matched rows another connection had already removed, a rule that hit the batch ceiling and stopped with
         rows still past the window, or a WHERE that stopped matching halfway through all report a number that looks like success.
         So the rule's own predicate is counted again after the deletes, and a live run says whether the rule actually came out
         empty. A non-zero `remaining` is the one line an operator needs and never had. */
      const remaining = dryRun ? null : (matched === 0 ? 0 : await countRule(query, rule));
      const row = { name: rule.name, table: rule.table, keep: rule.keep, matched, deleted };
      if (!dryRun) { row.remaining = remaining; row.complete = remaining === 0; }
      out.push(row);
      log(`prune ${dryRun ? 'DRY RUN' : 'sweep'} ${rule.name}: ${matched} row(s) past ${rule.keep}${dryRun ? ' (nothing deleted)' : `, ${deleted} deleted${remaining ? `, ${remaining} STILL PAST THE WINDOW` : ', verified empty'}`}`);
    } catch (err) {
      const why = describe(err).slice(0, 140);
      out.push({ name: rule.name, table: rule.table, keep: rule.keep, error: why });
      log(`prune ${rule.name} failed: ${why}`);
    }
  }
  return out;
}

module.exports = { pruneOnce, RULES, BATCH, whereSql };
