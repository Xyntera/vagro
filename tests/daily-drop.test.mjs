import test from 'node:test';
import assert from 'node:assert/strict';
import { localServer } from './support/local-server.mjs';

test('airborne and repeated pings leave the daily drop available exactly once', async t => {
  const base = await localServer(t, { env: { TRAVEL_PRESENCE_MS: '0', TRAVEL_JOURNEY_SCALE: '6000' } });
  const json = { 'content-type': 'application/json' };
  const { player, token } = await fetch(base + '/api/join', { method: 'POST', headers: json,
    body: JSON.stringify({ name: 'Explorer', adult: true, district: 'none' }) }).then(r => r.json());
  const readDrop = () => fetch(base + '/api/drop').then(r => r.json());
  const { drop } = await readDrop();
  /* #1508 THE DROP IS IN THE DROP'S CITY, AND THE PING CANNOT CHANGE THE CITY: the player travels there first, and the ping that
     carries the token is the arrival. Without this the drop would be unreachable in the real game, which is why the journey exists. */
  const j2 = { ...json, authorization: 'Bearer ' + token };
  if (player.city !== drop.city) {
    await fetch(base + '/api/players/' + player.id + '/ping', { method: 'POST', headers: j2, body: JSON.stringify({ city: player.city, x: 0, z: 0 }) });
    const t = await fetch(base + '/api/travel', { method: 'POST', headers: j2, body: JSON.stringify({ playerId: player.id, to: drop.city }) }).then(r => r.json());
    assert.ok(t.token, 'a journey to the drop\'s city is issued: ' + JSON.stringify(t));
    const arrived = await fetch(base + '/api/players/' + player.id + '/ping', { method: 'POST', headers: j2, body: JSON.stringify({ city: drop.city, x: drop.x, z: drop.z, travel: t.token }) }).then(r => r.json());
    assert.notEqual(arrived.positionAccepted, false, 'the journey arrives');
  }
  const ping = y => fetch(base + '/api/players/' + player.id + '/ping', {
    method: 'POST', headers: { ...json, authorization: 'Bearer ' + token },
    body: JSON.stringify({ city: drop.city, x: drop.x, z: drop.z, moving: true, y })
  }).then(r => r.json());
  assert.equal((await ping(10)).dropClaimed, undefined);
  assert.equal((await readDrop()).claimed, 0);
  const replies = await Promise.all([ping(0), ping(0)]);
  assert.deepEqual(replies.map(r => r.dropClaimed).filter(Boolean), [drop.reward]);
  const totals = await fetch(base + '/api/players/' + player.id).then(r => r.json());
  assert.equal(totals.player.points, player.points + drop.reward);
  assert.equal((await readDrop()).claimed, 1);
});
