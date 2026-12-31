/* #1583 A MEASUREMENT ASKS FOR THE REAL ROWS BY NAME, NOT BY REMEMBERING A WHERE CLAUSE.

   Five activity tables carry rig traffic beside players - funnel_sessions 525 rows of which 9 are unmarked, stamps 185/7,
   kept_days 9/1 - and `players.test_marker` is the only thing that separates them. Every query that forgot the join counted
   machines as players, and the ones that remembered repeated it in every block: first-reward.sql carried the same subquery four
   times, which is four places to forget it.

   The views are the population. A query selects within them; it does not redefine who counts. This pins both halves: the views
   exist in the schema with that one rule, and the measure files read them instead of the raw tables. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const TABLES = ['funnel_sessions', 'arrivals', 'kept_days', 'positions', 'stamps'];

test('the schema creates one view per activity table, with the marker rule in it', () => {
  const block = server.match(/for \(const t of \[([^\]]*)\]\) \{\s*\n\s*await pool\.query\(`CREATE OR REPLACE VIEW real_\$\{t\} AS SELECT \* FROM \$\{t\} WHERE player_id IN \(SELECT id FROM players WHERE test_marker IS NULL\)`\);/);
  assert.ok(block, 'the views are created in the schema with the test_marker rule');
  const listed = [...block[1].matchAll(/'([a-z_]+)'/g)].map(m => m[1]);
  assert.deepEqual(listed.sort(), TABLES.slice().sort(), 'one view per activity table');
});

test('no measure file reads an activity table without going through its view', () => {
  const dir = new URL('../ops/measure/', import.meta.url);
  const offenders = [];
  for (const f of readdirSync(dir).filter(n => n.endsWith('.sql'))) {
    const sql = readFileSync(new URL(f, dir), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, ''); /* a comment that names a table is not a read of it */
    for (const t of TABLES) {
      const raw = new RegExp('(FROM|JOIN)\\s+' + t + '\\b', 'i');
      if (raw.test(sql)) offenders.push(f + ' reads ' + t);
    }
  }
  assert.deepEqual(offenders, [], 'these reads skip the population the view exists to carry: ' + offenders.join(', '));
});
