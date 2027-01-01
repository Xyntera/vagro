/* THE MODULE AND THE DASHBOARD MUST AGREE, INCLUDING ON A NULL.
   #1646: arrival-state.js called a row with no tap recorded unknown, and the SQL computed replay as
   `load_tap_source IN ('boot-replay','synthetic')` - NULL when the column is NULL - so `NOT played AND NOT replay` was NULL
   too and those rows landed in no bucket at all. load_tap_source was added nullable with no backfill, so every session
   written before it was counted nowhere: the three SQL numbers did not sum to the sessions they claimed to describe, and a
   report quoting the module would differ from a dashboard quoting SQL by exactly those rows.

   This runs both over the SAME rows, inside one transaction that is rolled back, so nothing is left behind: four sessions -
   a NULL tap that never played, a replay tap that never played, a trusted tap that never played, and a trusted tap that
   moved. The module and the SQL must return the same three numbers, and the three must sum to the four.

   SKIPS when TEST_DATABASE_URL is not set; a skip is not a pass and the suite prints the skip count. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';

const URL_ = process.env.TEST_DATABASE_URL;
const skip = URL_ ? false : 'TEST_DATABASE_URL is not set: no database in this environment';
const require = createRequire(import.meta.url);
const { arrivalState, ARRIVAL_STATE_SQL } = require('../../arrival-state.js');

const ROWS = [
  { id: 'null-tap-still', load_tap_source: null, moved: false, collected: 0, stamped: false, chat: false },
  { id: 'replay-still', load_tap_source: 'boot-replay', moved: false, collected: 0, stamped: false, chat: false },
  { id: 'input-still', load_tap_source: 'input', moved: false, collected: 0, stamped: false, chat: false },
  { id: 'input-moved', load_tap_source: 'input', moved: true, collected: 1, stamped: false, chat: false },
];

test('the module and the SQL count the same rows the same way, NULL included', { skip }, async () => {
  const { Client } = require('pg');
  const c = new Client({ connectionString: URL_, ssl: process.env.PGSSL === 'false' ? false : { rejectUnauthorized: false } });
  await c.connect();
  try {
    await c.query('BEGIN');
    const pid = 'p_arrival_state_test_' + Date.now();
    const since = '2000-01-01T00:00:00Z';
    await c.query("INSERT INTO players (id, token, name, district, test_marker) VALUES ($1,$2,$3,'none',NULL)", [pid, 't', 'ArrivalStateTest']);
    for (const r of ROWS) {
      await c.query(`INSERT INTO funnel_sessions (session_id, player_id, started_at, load_tap_source, moved, collected, stamped, chat)
        VALUES ($1,$2,now(),$3,$4,$5,$6,$7)`, [pid + ':' + r.id, pid, r.load_tap_source, r.moved, r.collected, r.stamped, r.chat]);
    }
    const { rows } = await c.query(ARRIVAL_STATE_SQL, [since]);
    const sql = rows[0];
    /* the module, over the same four rows and nothing else: the database's other unmarked sessions are outside the window
       only by accident, so the comparison is made on the four this test wrote, read back from the table itself */
    const mine = await c.query('SELECT load_tap_source, moved, collected, stamped, chat FROM funnel_sessions WHERE player_id=$1', [pid]);
    const js = { played: 0, booted_still: 0, unknown: 0 };
    for (const row of mine.rows) { const s = arrivalState(row); if (s === 'played') js.played++; else if (s === 'booted-and-still') js.booted_still++; else js.unknown++; }
    assert.equal(js.played, 1, 'the module: one of the four played');
    assert.equal(js.booted_still, 1, 'the module: one booted and stood still');
    assert.equal(js.unknown, 2, 'the module: the NULL tap and the trusted tap that never played are both unknown');
    /* the SQL counts the whole table in the window, so it is compared as a difference against the same query without these rows */
    await c.query('DELETE FROM funnel_sessions WHERE player_id=$1', [pid]);
    const base = (await c.query(ARRIVAL_STATE_SQL, [since])).rows[0];
    await c.query(`INSERT INTO funnel_sessions (session_id, player_id, started_at, load_tap_source, moved, collected, stamped, chat)
      SELECT $1 || ':' || q.id, $1, now(), q.load_tap_source, q.moved, q.collected, q.stamped, q.chat FROM json_to_recordset($2::json) AS q(id text, load_tap_source text, moved boolean, collected int, stamped boolean, chat boolean)`, [pid, JSON.stringify(ROWS)]);
    const after = (await c.query(ARRIVAL_STATE_SQL, [since])).rows[0];
    assert.equal(Number(after.played) - Number(base.played), js.played, 'SQL agrees with the module on played');
    assert.equal(Number(after.booted_still) - Number(base.booted_still), js.booted_still, 'SQL agrees on booted-and-still');
    assert.equal(Number(after.unknown) - Number(base.unknown), js.unknown, 'SQL agrees on unknown - the NULL row is counted, not dropped');
    const total = Number(after.played) + Number(after.booted_still) + Number(after.unknown);
    const sessions = Number((await c.query('SELECT count(*) FROM funnel_sessions s LEFT JOIN players p ON p.id=s.player_id WHERE p.test_marker IS NULL AND s.started_at >= $1', [since])).rows[0].count);
    assert.equal(total, sessions, 'the three buckets sum to every unmarked session in the window: ' + total + ' vs ' + sessions);
  } finally {
    await c.query('ROLLBACK').catch(() => {});
    await c.end();
  }
});
