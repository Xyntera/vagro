/* #1510 A JOURNEY TAKES TIME, AND THAT IS THE COST.

   `POST /api/travel` used to be a rate limit wearing the word "earned": 60 s in the city and four tokens an hour, so a client that
   stood still for a minute could hop, reset its movement anchor for free, and bank the journey ping's metres without walking. Two hops
   kept a day. The token now starts a journey whose length comes from the distance between the two cities (60 s floor plus 4 s per
   sqrt(km), decided on the server), and it cannot be spent before it arrives.

   Driven in both directions, with the journey compressed to about six seconds by TRAVEL_JOURNEY_SCALE - a value production refuses to
   start with, because its bounds are [1,1]. The first ping is the refusal; the second, after the wait, is the arrival. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 9060 + (process.pid % 30);
const DATA = '/tmp/lk-1506-' + process.pid + '.json';
const J = { 'content-type': 'application/json' };

test('a journey cannot be spent before it arrives, and can be spent after', async () => {
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false', TRAVEL_PRESENCE_MS: '0', TRAVEL_JOURNEY_SCALE: '60' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = 'http://127.0.0.1:' + PORT;
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
    assert.ok(up, 'the server started');

    const b = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'J' + Math.random().toString(36).slice(2, 6), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
    const auth = Object.assign({ authorization: 'Bearer ' + b.token }, J);
    const home = b.player.city;
    const to = home === 'tokyo' ? 'kerala' : 'tokyo';
    const ping = (body) => fetch(B + '/api/players/' + b.player.id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify(Object.assign({ tz: 330, x: 0, z: 0, city: home }, body)) }).then((r) => r.json());

    assert.notEqual((await ping({})).positionAccepted, false, 'a ping in the stored city is accepted, so a refusal below is not the route refusing everything');
    const t = await fetch(B + '/api/travel', { method: 'POST', headers: auth, body: JSON.stringify({ playerId: b.player.id, to }) }).then((r) => r.json());
    assert.ok(t.token, 'a journey is issued: ' + JSON.stringify(t));
    /* the journey is time, decided on the server, and it scales with distance rather than being a constant */
    assert.ok(Number(t.journeySeconds) > 1, 'the journey has a length the client cannot shorten: ' + t.journeySeconds);
    assert.ok(t.arrivesAt, 'and the arrival time is on the server\'s clock: ' + t.arrivesAt);

    const early = await ping({ city: to, travel: t.token });
    assert.equal(early.positionAccepted, false, 'the token cannot be spent before the journey is over');
    assert.ok(Number(early.stillTravelling) > 0, 'and the refusal says how long is left rather than only "no": ' + early.stillTravelling);

    await new Promise((r) => setTimeout(r, Number(t.journeySeconds) * 1000 + 800));
    const arrived = await ping({ city: to, travel: t.token });
    assert.notEqual(arrived.positionAccepted, false, 'after the journey the same token is accepted: ' + JSON.stringify(arrived).slice(0, 160));
    const me = await fetch(B + '/api/players/' + b.player.id, { headers: auth }).then((r) => r.json());
    assert.equal(me.player.city, to, 'and the player is in the city they travelled to');

    /* the arrival is not a step: the anchor reset means the distance from the old city's point measures nothing */
    const day = ((JSON.parse(fs.readFileSync(DATA, 'utf8')).keptDays || {})[b.player.id] || {});
    const metres = Object.values(day).reduce((n, d) => n + (Number(d.metres) || 0), 0);
    assert.equal(metres, 0, 'an arrival credits no route metres: ' + metres);
  } finally { cleanup(); }
});
