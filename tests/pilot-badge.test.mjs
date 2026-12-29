import test from 'node:test';
import assert from 'node:assert/strict';
import { localServer } from './support/local-server.mjs';

test('pilot-badge', async t => {
  const B = await localServer(t, { env: { TRAVEL_PRESENCE_MS: '0', TRAVEL_JOURNEY_SCALE: '6000' } });
  const H = { 'content-type': 'application/json' };
  const j = async (p, o) => { const r = await fetch(B + p, o); return { s: r.status, b: await r.json().catch(() => ({})) }; };
  const A = (t, b) => ({ method: 'POST', headers: Object.assign({ authorization: 'Bearer ' + t }, H), body: JSON.stringify(b || {}) });
  const p = (await j('/api/join', { method: 'POST', headers: H, body: JSON.stringify({ name: 'PilotT', district: 'india', adult: true }) })).b;
  assert.equal(p.player.pilot, false, 'new player is no pilot');

  const info = (await j('/api/badges/info')).b;
  const pilot = info.badges.find(b => b.name === 'Pilot');
  assert.ok(pilot && pilot.id === 5, 'Pilot badge listed in /api/badges/info');

  /* #1508 THE PING CANNOT CHANGE THE CITY, so the flight badge is earned where the player actually is: a journey to athens first, and
     the ping that carries its token is the one that arrives. The badge itself is still awarded from the ping body's `veh`/`y`, which
     is the claim this file has always driven. */
  /* the attribution the issue condition asks for: an accepted position in the city being left */
  await j('/api/players/' + p.player.id + '/ping', A(p.token, { x: 0, z: 0, dir: 0, city: p.player.city }));
  const journey = (await j('/api/travel', A(p.token, { playerId: p.player.id, to: 'athens' }))).b;
  assert.ok(journey.token, 'a journey to athens is issued: ' + JSON.stringify(journey));
  await j('/api/players/' + p.player.id + '/ping', A(p.token, { x: 0, z: 0, dir: 0, city: 'athens', travel: journey.token }));
  const ping = (veh, y) => j('/api/players/' + p.player.id + '/ping', A(p.token, { x: 0, z: 0, dir: 0, city: 'athens', veh, y }));
  await ping('car', 20); // cars at any height do not count
  let me = (await j('/api/players/' + p.player.id, { headers: { authorization: 'Bearer ' + p.token } })).b;
  assert.equal(me.player.pilot, false, 'car at 20 m is not flight');
  await ping('plane', 9); // below 10 m does not count
  me = (await j('/api/players/' + p.player.id, { headers: { authorization: 'Bearer ' + p.token } })).b;
  assert.equal(me.player.pilot, false, 'plane at 9 m does not count');
  await ping('plane', 15);
  me = (await j('/api/players/' + p.player.id, { headers: { authorization: 'Bearer ' + p.token } })).b;
  assert.equal(me.player.pilot, true, 'plane at 15 m earns the fact');
  await ping('heli', 30); // second flight keeps the fact without error
  me = (await j('/api/players/' + p.player.id, { headers: { authorization: 'Bearer ' + p.token } })).b;
  assert.equal(me.player.pilot, true, 'fact persists');
});
