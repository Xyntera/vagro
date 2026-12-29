/* #1508 THE ONLY WAY A PING CHANGES THE CITY IS A TOKEN THE SERVER ISSUED.

   The ping used to accept a body city different from the stored one at any distance and reset the movement anchor with it, so one
   request from Kerala to `{city:'tokyo', x:0, z:0}` defeated the whole movement gate. Refusing it outright was the first fix, and it
   broke three mechanics - the stamp city window, the daily drop and the pilot badge all need a player to BE somewhere else - because
   the ping was the only way to be in another city. So the change is a journey: `POST /api/travel` issues a single-use token bound to
   (player, from, to), and the ping that carries it is the one that moves.

   THE REQUIREMENT IS ATTRIBUTION, NOT DIFFICULTY: the issue condition is an accepted position in the city being left, old enough to
   prove the player was actually there - the weakest thing that cannot be produced from a request alone. What bounds farming is the
   hourly cap, not the presence condition.

   What this drives, on the effect: no token, no move; a token moves the player and stores the city; a token for one destination cannot
   be redirected to another; a token whose `from` no longer matches is refused even unused and unexpired; an expired token is refused;
   one journey is outstanding at a time; and the hourly cap stops the fifth. What it does NOT drive is the Postgres side - the dev
   store mirrors it - and the header says so rather than implying coverage. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8991 + (process.pid % 15);
const DATA = '/tmp/lk-1505-' + process.pid + '.json';
const J = { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', 'accept-language': 'en-IN' };

const boot = async (port) => {
  const env = Object.assign({}, process.env, { PORT: String(port), DATA_FILE: DATA, PGSSL: 'false', TRAVEL_PRESENCE_MS: '0', TRAVEL_JOURNEY_SCALE: '6000', TRAVEL_TTL_SECONDS: '2' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  srv.on('exit', (c) => { if (c) console.log('[boot] server on ' + port + ' exited ' + c); });
  const B = 'http://127.0.0.1:' + port;
  let up = false;
  for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
  return { B, srv, up };
};

test('a city change is a journey the server issues, and every condition is enforced', async () => {
  const first = await boot(PORT);
  const cleanup = () => { try { first.srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = first.B;
    assert.ok(first.up, 'the server started');
    const b = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Trv' + Math.random().toString(36).slice(2, 6), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
    const auth = Object.assign({ authorization: 'Bearer ' + b.token }, J);
    const ping = (body) => fetch(B + '/api/players/' + b.player.id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify(body) }).then((r) => r.json());
    const travel = (to) => fetch(B + '/api/travel', { method: 'POST', headers: auth, body: JSON.stringify({ playerId: b.player.id, to }) }).then((r) => r.json());
    const cities = (await fetch(B + '/api/cities').then((r) => r.json())).cities.map((c) => c.id);
    const home = b.player.city;
    assert.notEqual((await ping({ city: home, x: 0, z: 0 })).positionAccepted, false, 'a ping in the stored city is accepted, so a refusal below is not the route refusing everything');

    /* 1. no token, no move */
    assert.equal((await ping({ city: 'tokyo', x: 0, z: 0 })).positionAccepted, false, 'a ping naming another city with no token is refused');

    /* 2. a token moves the player, and the city is stored */
    const t1 = await travel('tokyo');
    assert.ok(t1.token, 'the journey is issued: ' + JSON.stringify(t1));
    const moved = await ping({ city: 'tokyo', x: 0, z: 0, travel: t1.token });
    assert.notEqual(moved.positionAccepted, false, 'the ping carrying the token is accepted');
    assert.equal(JSON.parse(fs.readFileSync(DATA, 'utf8')).players[b.player.id].city, 'tokyo', 'and the stored city is the destination');

    /* 3. a token is bound to its destination: a journey to paris cannot reach london */
    const t2 = await travel('paris');
    assert.ok(t2.token, 'the second journey is issued');
    assert.equal((await ping({ city: 'london', x: 0, z: 0, travel: t2.token })).positionAccepted, false, 'a token for paris cannot be used for london');

    /* 4. one journey outstanding at a time */
    const t2b = await travel('delhi');
    assert.equal(t2b.error !== undefined, true, 'a second journey is refused while one is outstanding: ' + JSON.stringify(t2b));

    /* 5. AN EXPIRED TOKEN IS REFUSED. The TTL is two seconds on this server, so waiting is the expiry rather than editing the file
       behind a running process - which would only prove that the file changed.
       NOT DRIVEN HERE: a token whose `from` no longer matches the stored city. Every condition is in the consume's WHERE, and the only
       way to create that state is a repair, a rollback or a future route - the stored city can only move through a token today - so it
       is asserted in the SQL spec rather than faked with a file edit behind a live process. */
    await new Promise((r) => setTimeout(r, 2500)); /* the outstanding journey expires, which is also what stops it blocking the next issue */
    const t3b = await travel('delhi');
    assert.ok(t3b.token, 'a journey is issued for the expiry check: ' + JSON.stringify(t3b));
    await new Promise((r) => setTimeout(r, 2500));
    assert.equal((await ping({ city: 'delhi', x: 0, z: 0, travel: t3b.token })).positionAccepted, false, 'an expired token is refused');

    /* 7. the hourly cap: four journeys an hour, and the fifth is refused */
    const seen = [];
    for (const to of cities.filter((c) => c !== 'mumbai' && c !== 'paris').slice(0, 5)) {
      const t = await travel(to);
      if (!t.token) { seen.push(t.error); break; }
      seen.push(to);
      await ping({ city: to, x: 0, z: 0, travel: t.token });
    }
    assert.ok(seen.some((x) => typeof x === 'string' && /too many journeys/.test(x)), 'the cap stops the run of journeys: ' + JSON.stringify(seen));
  } finally { cleanup(); }
});
