/* #1606 EVERY ALTER TABLE COMES AFTER ITS TABLE'S CREATE TABLE.

   Two boot failures in the same function, one hiding the other. #1604 moved the population views below the tables they read, and
   the fresh-database test still failed with "relation funnel_sessions does not exist" - because eight lines above the CREATE there
   was an `ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS collected_seq`, and an ALTER on a table that does not exist yet
   throws exactly like a view does. Production never saw either: its database already had every table, so both statements were
   no-ops there and fatal only on the first boot of an empty database.

   THE RULE IS THE ORDER, NOT THE TWO STATEMENTS. Fixing the ALTER by hand fixes one line and leaves the next person's column free
   to land in the same place, which is how the second bug hid behind the first. This pin walks the whole file: for every
   `ALTER TABLE t` there must be a `CREATE TABLE IF NOT EXISTS t` earlier in the same file. It is the schema-order sibling of the
   views pin (#1604), and together they are the reason a fresh database boots.

   WHAT IT DOES NOT COVER: a table created somewhere other than server.js, or an ALTER whose table is created by a migration
   elsewhere. There is no such table today - every ALTER in the file has its CREATE in the file - and if one appears, the pin goes
   red and the fix is to say where that table is made rather than to widen the rule.

   A RED HERE MEANS: an ALTER is above its CREATE again, or the scan stopped seeing the statements it is meant to judge. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* the scan, as a function so the fixture below drives the same code the real file does */
function violations(text) {
  const creates = new Map();
  for (const m of text.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)) {
    if (!creates.has(m[1])) creates.set(m[1], m.index);
  }
  const out = [];
  let alters = 0;
  for (const m of text.matchAll(/ALTER TABLE (?:IF EXISTS )?(\w+)/g)) {
    alters++;
    const at = creates.get(m[1]);
    if (at === undefined) out.push({ table: m[1], why: 'no CREATE TABLE for this table in the file' });
    else if (at > m.index) out.push({ table: m[1], why: 'the ALTER at byte ' + m.index + ' is above the CREATE at byte ' + at });
  }
  return { out, alters, tables: creates.size };
}

test('every ALTER TABLE sits below its own CREATE TABLE', () => {
  const { out, alters, tables } = violations(server);
  assert.deepEqual(out, [], 'the schema block is ordered: ' + JSON.stringify(out));
  /* fail closed: a scan that matched nothing would agree with any file at all */
  assert.ok(tables > 20, 'the scan found ' + tables + ' tables, which is the whole schema and not a stray match');
  assert.ok(alters > 20, 'the scan found ' + alters + ' ALTER statements to judge');
});

test('the rule catches the defect it was written for', () => {
  /* the shape of the real bug: the funnel_sessions ALTER eight lines above its CREATE */
  const fixture = [
    "await pool.query(`ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS collected_seq int not null default 0`);",
    "await pool.query(`CREATE TABLE IF NOT EXISTS arrivals (session_id text primary key)`);",
    "await pool.query(`CREATE TABLE IF NOT EXISTS funnel_sessions (session_id text primary key)`);",
  ].join('\n');
  const { out } = violations(fixture);
  assert.equal(out.length, 1, 'the fixture has exactly one violation');
  assert.equal(out[0].table, 'funnel_sessions');
  assert.match(out[0].why, /above the CREATE/, 'and the reason names the order, not just the table');
});
