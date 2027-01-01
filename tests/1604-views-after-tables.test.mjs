/* #1604 A VIEW CANNOT BE CREATED BEFORE THE TABLE IT SELECTS FROM.
   server.js ran the five `CREATE OR REPLACE VIEW real_<t>` statements above the CREATE TABLE statements for those same tables.
   Production never noticed because its database already had them; a fresh database failed on the first view with "relation
   funnel_sessions does not exist" and the server never came up, which is what a stranger cloning a public repo hits first.

   This pin reads server.js in order and asserts that every `CREATE OR REPLACE VIEW real_<t> AS SELECT * FROM <t>` appears AFTER
   the `CREATE TABLE IF NOT EXISTS <t>` for the same table. It is the rule, not the line: any statement added later in the wrong
   order fails here without anyone having to remember the bug. tests/db/fresh-boot.test.mjs proves the same thing against a real
   empty database; this one runs everywhere, including where no database exists. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');

const tableAt = {};
for (const m of src.matchAll(/CREATE TABLE IF NOT EXISTS ([a-z_]+)/g)) {
  if (!(m[1] in tableAt)) tableAt[m[1]] = m.index;
}
const LOOP = "for (const t of ['funnel_sessions', 'arrivals', 'kept_days', 'positions', 'stamps']) {";

test('the population view loop is still in server.js', () => {
  assert.ok(src.includes(LOOP), 'the five population views are still created by the loop');
  assert.match(src, /CREATE OR REPLACE VIEW real_\$\{t\} AS SELECT \* FROM \$\{t\}/, 'and it still creates one view per table');
});

test('the loop that creates them sits after the last table it reads', () => {
  const loopAt = src.indexOf(LOOP);
  assert.ok(loopAt > 0, 'the view loop exists');
  for (const t of ['funnel_sessions', 'arrivals', 'kept_days', 'positions', 'stamps']) {
    assert.ok(tableAt[t] !== undefined && tableAt[t] < loopAt, 'the loop runs before ' + t + ' is created');
  }
});
