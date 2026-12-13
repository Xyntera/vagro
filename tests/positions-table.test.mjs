/* #344 the two real sessions of 2026-12-13 left a 153-second hole between the first pickup and the first stamp that no row could
   fill: players.pos keeps one coordinate, and pings were never stored. This is the table that fills it - one row per player per
   five seconds while they are online, pruned with the funnel - and main asked for its cost before it shipped.
   This test fails on the shipped build: there is no positions table, no writer and no prune. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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
assert.ok(server.includes("if (body && Number.isFinite(Number(body.x)) && Number.isFinite(Number(body.z))) { try { await store.recordPosition("),
  'the ping writes it, and a failure there never fails the ping');
/* retention is the funnel's, in the same sweep and under the same lock */
assert.ok(server.includes("DELETE FROM positions WHERE ts < now() - interval '${FUNNEL_RETENTION_DAYS} days'"),
  'pruned to the funnel retention in the same sweep');
/* the json-file dev store must answer the call or a ping throws */
assert.ok(server.includes('async funnelMark() {}, async recordPosition() {},'), 'the dev store answers it');
console.log('positions table: ok');
