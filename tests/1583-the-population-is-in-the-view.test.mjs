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
  /* #1583b THE SCAN SEES THE WHOLE DIRECTORY AND THE QUALIFIED NAME. It matched `(FROM|JOIN)\s+<table>` only, so `FROM
     public.funnel_sessions` walked past it, and it read .sql files only, so a query written in a .js or .mjs measure file was
     never looked at. Both are reads of a raw table and both count. */
  const dir = new URL('../ops/measure/', import.meta.url);
  const files = [];
  (function walk(u) {
    for (const e of readdirSync(u, { withFileTypes: true })) {
      if (e.isDirectory()) walk(new URL(e.name + '/', u));
      else if (/\.(sql|js|mjs|cjs)$/.test(e.name)) files.push(new URL(e.name, u));
    }
  })(dir);
  const offenders = [];
  for (const f of files) {
    const sql = readFileSync(f, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '') /* a comment that names a table is not a read of it */
      .replace(/--[^\n]*/g, '');
    for (const t of TABLES) {
      const raw = new RegExp('(FROM|JOIN)\\s+(?:[a-z_][a-z0-9_]*\\.)?' + t + '\\b', 'i');
      if (raw.test(sql)) offenders.push(f.pathname.split('/').pop() + ' reads ' + t);
    }
  }
  assert.deepEqual(offenders, [], 'these reads skip the population the view exists to carry: ' + offenders.join(', '));
});
