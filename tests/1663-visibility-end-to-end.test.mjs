/* #1663 THE COLUMN HAD A WRITER, A READER, AND NO PROOF THEY MET.

   hidden_count, hidden_ms and hidden_back_at were written from the ping and read by the health body, and the only file in tests/
   that mentioned them matched source text. Then #1188 gave the dev store a sessionVisibility that returned { rowCount: 0 } - a
   plausible constant that wrote nothing - so the one store a route test can measure was answering success without recording.

   This drives the real path: join, ping with the three fields, read the row back. In BOTH stores - the json file the dev server
   writes, and Postgres when the suite has a database. A ping that carries nothing records nothing, and a stale ping cannot walk the
   numbers back (they are cumulative, which is the property the SQL's GREATEST exists for). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { localServerDetailed } from './support/local-server.mjs';

const require = createRequire(import.meta.url);
const TEST_DB = process.env.TEST_DATABASE_URL;

/* THE SESSION KEY IS THE ONE THE JOIN WROTE THE ROW WITH. The row is created at join, keyed by the x-vagro-session header, and the
   visibility write updates that row - so a test that joins without the header creates `player:anon` and then pings under a different
   key, which is how the first version of this read zero rows and called it a pass locally and a failure in CI. */
const join = async (base, sid) => {
  const r = await fetch(base + '/api/join', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-vagro-session': sid, 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', 'accept-language': 'en-IN' },
    body: JSON.stringify({ name: 'Vis' + Math.random().toString(36).slice(2, 7), district: 'none', adult: true }),
  });
  const b = await r.json();
  return { id: b.player.id, city: b.player.city, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + b.token } };
};

const ping = async (base, p, sid, vis) => {
  const r = await fetch(base + '/api/players/' + p.id + '/ping', {
    method: 'POST',
    headers: Object.assign({ 'x-vagro-session': sid }, p.headers),
    body: JSON.stringify({ x: 0, z: 0, city: p.city, moving: false, vis }),
  });
  return r.status;
};

test('the dev store records a visibility write, and a read of the data file sees it', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lk-vis-'));
  const DATA = path.join(dir, 'world.json');
  const { base } = await localServerDetailed(t, { env: { DATA_FILE: DATA } });
  const sid = 'visfile1';
  const p = await join(base, sid);
  const back = Date.now() - 5000;
  assert.equal(await ping(base, p, sid, { n: 2, ms: 4174, back }), 200, 'the ping is accepted');
  await new Promise((r) => setTimeout(r, 150)); /* the write is handed to the counted writer, not awaited on the ping path */
  const data = JSON.parse(await readFile(DATA, 'utf8'));
  const row = (data.visibility || {})[p.id + ':' + sid];
  assert.ok(row, 'the dev store kept a row for this session: ' + JSON.stringify(Object.keys(data.visibility || {})));
  assert.equal(row.hidden_count, 2, 'hidden_count is what the ping carried');
  assert.equal(row.hidden_ms, 4174, 'hidden_ms too');
  assert.equal(row.hidden_back_at, back, 'and the moment the player came back');

  assert.equal(await ping(base, p, sid, { n: 1, ms: 100, back }), 200);
  await new Promise((r) => setTimeout(r, 150));
  const again = JSON.parse(await readFile(DATA, 'utf8')).visibility[p.id + ':' + sid];
  assert.equal(again.hidden_count, 2, 'a smaller count does not walk it back');
  assert.equal(again.hidden_ms, 4174, 'nor a smaller duration');
});

test('a ping with no visibility records nothing', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lk-vis-'));
  const DATA = path.join(dir, 'world.json');
  const { base } = await localServerDetailed(t, { env: { DATA_FILE: DATA } });
  const p = await join(base, 'visfile2');
  assert.equal(await ping(base, p, 'visfile2', { n: 0, ms: 0, back: null }), 200);
  await new Promise((r) => setTimeout(r, 150));
  const data = JSON.parse(await readFile(DATA, 'utf8'));
  assert.deepEqual(data.visibility || {}, {}, 'no facts, no row: the writer says rowCount 0 and writes nothing');
});

test('Postgres keeps the same three facts on the session row', { skip: TEST_DB ? false : 'TEST_DATABASE_URL is not set: no database in this environment' }, async (t) => {
  const { base } = await localServerDetailed(t, { env: { DATABASE_URL: TEST_DB, PGSSL: 'false' } });
  const sid = 'visdb1';
  const p = await join(base, sid);
  const back = Date.now() - 7000;
  assert.equal(await ping(base, p, sid, { n: 3, ms: 9000, back }), 200);
  await new Promise((r) => setTimeout(r, 300));
  const { Client } = require('pg');
  const c = new Client({ connectionString: TEST_DB });
  await c.connect();
  try {
    const r = await c.query('select hidden_count, hidden_ms, hidden_back_at from funnel_sessions where session_id=$1 and player_id=$2', [p.id + ':' + sid, p.id]);
    assert.equal(r.rowCount, 1, 'the ping created the session row');
    assert.equal(r.rows[0].hidden_count, 3, 'hidden_count reached the column');
    assert.equal(r.rows[0].hidden_ms, 9000, 'hidden_ms too');
    assert.equal(new Date(r.rows[0].hidden_back_at).getTime(), back, 'and the return moment');
    assert.equal(await ping(base, p, sid, { n: 1, ms: 10, back }), 200);
    await new Promise((r2) => setTimeout(r2, 300));
    const again = await c.query('select hidden_count, hidden_ms from funnel_sessions where session_id=$1', [p.id + ':' + sid]);
    assert.equal(again.rows[0].hidden_count, 3, 'GREATEST keeps the larger count');
    assert.equal(again.rows[0].hidden_ms, 9000, 'and the larger duration');
  } finally {
    await c.query('delete from funnel_sessions where session_id=$1', [p.id + ':' + sid]).catch(() => {});
    await c.end();
  }
});
