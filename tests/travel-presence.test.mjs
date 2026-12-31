import test from 'node:test';
import assert from 'node:assert/strict';
import { localServer } from './support/local-server.mjs';

test('travel-presence', async t => {
  const B = await localServer(t, { env: { TRAVEL_PRESENCE_MS: '0', TRAVEL_JOURNEY_SCALE: '6000' } });
  let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
  const H = { 'content-type': 'application/json' };
  const j = async (p, o) => { const r = await fetch(B + p, o); return { s: r.status, b: await r.json().catch(() => ({})) }; };
  const join = n => j('/api/join', { method: 'POST', headers: H, body: JSON.stringify({ name: n, district: 'india', adult: true }) });
  const A = (t, b) => ({ method: 'POST', headers: Object.assign({ authorization: 'Bearer ' + t }, H), body: JSON.stringify(b || {}) });
  const host = (await join('TrvHost')).b, d = (await join('TrvDancer')).b;
  const ping = (p, city) => j('/api/players/' + p.player.id + '/ping', A(p.token, { x: 0, z: 0, dir: 0, city }));
  /* #1581 the home city is the one the join gave them: the default moved, and a hardcoded name is a city change the route refuses */
  const HOME = host.player.city;
  await ping(host, HOME); await ping(d, HOME);
  let r = await j('/api/players/' + host.player.id + '/events', A(host.token, { kind: 'open-stage', startsAt: 'now' })); ok(r.s === 200 || r.s === 201, 'host show created ' + r.s);
  ok(r.b.event && r.b.event.city === HOME, 'the show is hosted in the host\'s own city: ' + (r.b.event && r.b.event.city) + ' vs ' + HOME); /* #1581 */
  const eid = (r.b.event || {}).id; r = await j('/api/players/' + d.player.id + '/events/' + eid + '/join', A(d.token, { role: 'dancer' })); ok(r.s === 200, 'dancer join ' + r.s);
  let l = (await j('/api/events?city=' + HOME + '')).b.events[0]; ok(l.signedUpDancers === 2, 'both signed up while in Kerala: ' + l.signedUpDancers);
  /* #1508 A PING CANNOT CHANGE THE CITY ANY MORE, so travelling is a journey: a ping where the player is, a token, then the ping
     that carries it. This file is about presence, and presence follows the city the server accepted. */
  const travelTo = async (p, from, to) => {
    await ping(p, from);
    const t = (await j('/api/travel', A(p.token, { playerId: p.player.id, to }))).b;
    ok(!!t.token, 'a journey from ' + from + ' to ' + to + ' is issued: ' + JSON.stringify(t));
    return j('/api/players/' + p.player.id + '/ping', A(p.token, { x: 0, z: 0, dir: 0, city: to, travel: t.token }));
  };
  await travelTo(d, HOME, 'tokyo'); l = (await j('/api/events?city=' + HOME + '')).b.events[0]; ok(l.signedUpDancers === 1, 'dancer who traveled to Tokyo is not counted as present: ' + l.signedUpDancers);
  await travelTo(d, 'tokyo', HOME); l = (await j('/api/events?city=' + HOME + '')).b.events[0]; ok(l.signedUpDancers === 2, 'counted again after coming back: ' + l.signedUpDancers);
  console.log('pass', pass, 'fail', fail);

  assert.equal(fail, 0);
});
