/* #1634 THE MIGRATION TOOK PRODUCTION DOWN, AND A FRESH DATABASE WOULD NEVER HAVE CAUGHT IT.

   `real_funnel_sessions` is a view over funnel_sessions, recreated on every boot. The first version of the hint_at_play drop ran
   before that view was recreated, so Postgres refused the drop ("cannot drop column ... because other objects depend on it"),
   the boot threw before the server listened, and every request answered 503 for four minutes.

   The rule: a statement that drops a column from funnel_sessions must drop the view that reads it first, in the same boot, and
   before the drop rather than after. A migration tested only on a fresh database cannot see this, because a fresh database has
   nothing depending on anything. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('the view is dropped before the column it reads', () => {
  const dropView = server.indexOf('DROP VIEW IF EXISTS real_funnel_sessions');
  const dropCol = server.indexOf('DROP COLUMN IF EXISTS hint_at_play');
  assert.ok(dropView > 0, 'the dependent view is dropped');
  assert.ok(dropCol > 0, 'the dead column is still dropped');
  assert.ok(dropView < dropCol, 'the view goes first, or the drop fails on a database that has it');
});

test('and the view is rebuilt by the same boot', () => {
  const rebuild = server.indexOf('CREATE OR REPLACE VIEW real_${t}');
  assert.ok(rebuild > server.indexOf('DROP VIEW IF EXISTS real_funnel_sessions'), 'the population views are created after the drop, so the boot leaves the schema whole');
});
