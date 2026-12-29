/* #344 the two real sessions of 2026-12-13 left a 153-second hole between the first pickup and the first stamp that no row could
   fill: players.pos keeps one coordinate, and pings were never stored. This is the table that fills it - one row per player per
   five seconds while they are online, pruned with the funnel - and main asked for its cost before it shipped.
   This test fails on the shipped build: there is no positions table, no writer and no prune. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

assert.ok(server.includes('CREATE TABLE IF NOT EXISTS positions (player_id text not null, ts timestamptz not null default now(), city text, x real, z real)'),
  'the table exists, with the five columns main scoped');
assert.ok(server.includes('CREATE INDEX IF NOT EXISTS positions_player_ts ON positions (player_id, ts)'),
  'and the index the five-second guard needs');
/* the writer, and the guard inside the statement so a restart or a second dyno cannot double-write */
assert.ok(server.includes('async recordPosition(id, city, x, z) {'), 'there is one writer');
assert.ok(server.includes("WHERE NOT EXISTS (SELECT 1 FROM positions WHERE player_id=$1 AND ts > now() - interval '5 seconds')"),
  'at most one row per player per five seconds, enforced in SQL');
/* it rides the ping that already carries the coordinates */
/* #1424ze the row is written after the step is accepted and from the accepted point, so it can no longer disagree with
   players.last_x on a refused step. The ping still writes it, and a failure there still never fails the ping. */
assert.ok(/try \{ await store\.recordPosition\(player\.id, pcity, \+body\.x, \+body\.z\); \} catch \{/.test(server),
  'the ping writes it beside the accept, and a failure there never fails the ping');
assert.ok(server.indexOf('await store.recordPosition(player.id, pcity') > server.indexOf('await store.acceptPosition(player.id, pcity'),
  'and only after the accept, never before it');
/* retention is the funnel's, in the same sweep and under the same lock */
assert.ok(server.includes("DELETE FROM positions WHERE ts < now() - interval '${FUNNEL_RETENTION_DAYS} days'"),
  'pruned to the funnel retention in the same sweep');
/* #1491 THE DEV STORE MUST RECORD THE POSITION, NOT ANSWER A CONSTANT. This pin used to assert the dev store's empty stub
   (`async recordPosition() {}`), which was the defect written down as a requirement: every route test above ran against a store
   that dropped the point, so `citySeenSince` could answer `true` for a player who had never moved and no test could tell. The
   assertion is now on the effect - a ping puts a point in the file, with the city and the coordinates the ping carried - and it
   first asserts that the write happened at all, so a store that silently drops it cannot pass by leaving the file untouched. */
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('a ping records the position in the dev store, and the store keeps the last 50', async () => {
  const PORT = 8981 + (process.pid % 60);
  const DATA = '/tmp/lk-positions-' + process.pid + '.json';
  /* the per-player ping limiter is 45 per 10 s, which would refuse the 61 pings this test needs and leave the cap unproven */
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false', PING_RL_PLAYER: '200', PING_RL_IP: '5000' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = 'http://127.0.0.1:' + PORT;
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
    assert.ok(up, 'the dev-store server started');
    const J = { 'content-type': 'application/json' };
    const joined = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Pos' + Math.random().toString(36).slice(2, 6), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
    const id = joined.player.id, city = joined.player.city;
    const auth = Object.assign({ authorization: 'Bearer ' + joined.token }, J);
    const ping = async (x, z) => fetch(B + '/api/players/' + id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify({ tz: 330, x, z, city, moving: true }) }).then((r) => r.json());

    const before = JSON.parse(readFileSync(DATA, 'utf8'));
    await ping(12.5, -7.25);
    const after = JSON.parse(readFileSync(DATA, 'utf8'));
    const pts = (after.positions || {})[id] || [];
    /* the mutation first: the ping actually wrote something. Without this the assertions below could pass on a store that drops it. */
    assert.notEqual(JSON.stringify(before.positions || {}), JSON.stringify(after.positions || {}), 'the ping wrote a position at all');
    assert.equal(pts.length, 1, 'one ping, one point: ' + JSON.stringify(pts));
    assert.equal(pts[0].city, city, 'the point carries the city the ping was accepted in');
    assert.equal(pts[0].x, 12.5, 'and the coordinates it carried');
    assert.equal(pts[0].z, -7.25, 'both of them');

    /* #1510 THE DEV STORE RUNS THE MOVEMENT GATE NOW, so these steps have to be steps: half a metre each, from where the last accepted
       point is. The old loop jumped from (12.5,-7.25) to (0,0) and every later point was then refused, which left one row and made the
       cap untestable. */
    for (let i = 1; i <= 60; i++) await ping(12.5 + i * 0.5, -7.25 + i * 0.5);
    const capped = ((JSON.parse(readFileSync(DATA, 'utf8')).positions || {})[id] || []);
    assert.equal(capped.length, 50, 'the store keeps the last 50 points, not an unbounded list: ' + capped.length);
    assert.equal(capped[capped.length - 1].x, 42.5, 'and it is the newest 50 that survive');
    assert.ok(!capped.some((p) => p.x === 12.5), 'the oldest point was evicted, so the cap is a ring and not a cut');
  } finally { cleanup(); }
});
console.log('positions table: ok');
