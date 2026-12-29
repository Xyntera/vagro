/* #1492 A STEP OVER THE CAP CREDITED NOTHING, AND THE PLAYER WHO MOVED MOST KEPT NO DAY.

   The route goal counts distance between two points the movement gate accepted, and the anti-cheat bound was written as a cliff:
   `d <= 250 ? d : 0`. A step of 251 m credited zero - not the cap, not the excess - so a player on a fast connection, on a bike, or
   resuming a tab after a few minutes away accumulated nothing however far they went. The pill stayed dark and the day was not kept,
   for exactly the player the mechanic was built for. The suite was green: `tests/1490` drives 200 m steps, which is what a
   developer types, not what a phone on a train sends.

   The property, in main's words: a player who genuinely moves accumulates distance, and no single step can credit more than 250 m.
   Driven in both directions here - 249 credits 249, 251 credits 250 - and then far enough past 400 m that the day is kept.
   #1510 THE 900 m CASE IS GONE AND ITS ABSENCE IS THE POINT: the movement gate bounds a step by `speed x min(60s, gap) + 12`, so a
   900 m jump is refused before any credit is computed, and a test that asserted 250 for it was asserting a scenario no player can reach.
   The cap is still reachable, by a 251 m step after a 10 s gap, and that is what is driven here.

   Also here: the same-city condition on that line. It credited nothing for the first step into a new city, and its only reason -
   bounding a city-to-city jump - is the cap's job. The last test drives a step across a boundary and expects it to count.

   #1510 the gate is no longer a stub in this file: the dev store runs a mirror of the rule, so the steps below are ones the server
   accepts and the gaps are chosen to pass it. The real rule is still driven against a database in `tests/db/accept-position.test.mjs`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8961 + (process.pid % 30);
const DATA = '/tmp/lk-1492-' + process.pid + '.json';
const J = { 'content-type': 'application/json' };

async function boot() {
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false', TRAVEL_PRESENCE_MS: '0', TRAVEL_JOURNEY_SCALE: '6000' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  process.on('exit', cleanup);
  const B = 'http://127.0.0.1:' + PORT;
  let up = false;
  for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
  if (!up) { cleanup(); throw new Error('server did not start'); }
  return { B, cleanup };
}

async function join(B) {
  const b = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'C' + Math.random().toString(36).slice(2, 7), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
  return { id: b.player.id, city: b.player.city, auth: Object.assign({ authorization: 'Bearer ' + b.token }, J) };
}
const ping = (B, p, body) => fetch(B + '/api/players/' + p.id + '/ping', { method: 'POST', headers: p.auth, body: JSON.stringify(Object.assign({ tz: 330, city: p.city }, body || {})) }).then((r) => r.json());
function metres(p) {
  const saved = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  const perDay = ((saved.keptDays || {})[p.id] || {});
  const days = Object.keys(perDay);
  return days.length ? Number(perDay[days[0]].metres) || 0 : 0;
}

test('249 credits 249, 251 credits 250 rather than nothing, and the day is kept by walking', async () => {
  const { B, cleanup } = await boot();
  try {
    /* #1510 THE GATE MAKES THE CAP REACHABLE ONLY AFTER A GAP, AND ONLY AT A VEHICLE'S SPEED. The step bound is
       `speed x min(60, gap) + 12`. At the supercar's 24 m/s - the fastest class in movement.js - 251 m needs (251 - 12) / 24 = 9.958 s,
       so 10.6 s is that plus 0.64 s of margin for the clock between two requests; the largest step the gate will ever accept, at a 60 s
       gap, is 24 x 60 + 12 = 1452 m. AT THE WALKING DEFAULT OF 5 m/s the same gap allows 65 m and both steps below would be refused,
       which is why every ping here names `veh: 'supercar'` - the pair is driven at the only speed at which a step can sit either side of
       the 250 m cap. What that leaves untested: the walking default's own allowance is `tests/1494`'s and the SQL's, not this file's.
       Sleeping is the price of driving a step the server would actually accept; the alternative is a 900 m jump it refuses, which is
       what this file used to assert. */
    const gap = 10600;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const p = await join(B);
    await ping(B, p, { x: 0, z: 0, veh: 'supercar' }); /* no previous point, so the first ping credits nothing by design */
    await sleep(gap);
    const r249 = await ping(B, p, { x: 249, z: 0, veh: 'supercar' });
    /* the mutation first: the step wrote a day row at all, so a zero below would mean zero credited and not a store that dropped it. */
    const saved = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    assert.ok((saved.keptDays || {})[p.id], 'the step wrote a day row for this player at all');
    assert.notEqual(r249.positionAccepted, false, 'the gate accepts a 249 m step after a 10 s gap');
    assert.equal(metres(p), 249, 'a 249 m step credits 249');

    await sleep(gap);
    await ping(B, p, { x: 500, z: 0, veh: 'supercar' }); /* 251 m */
    assert.equal(metres(p), 499, 'a 251 m step credits the cap, 250, not zero');

    /* and the cap keeps the day reachable by walking: small accepted steps carry the total past 400 m */
    const q = await join(B);
    let at = 0;
    await ping(B, q, { x: 0, z: 0, veh: 'supercar' });
    await sleep(gap);
    await ping(B, q, { x: 251, z: 0, veh: 'supercar' });
    assert.equal(metres(q), 250, 'a 251 m step credits 250, not zero');
    at = 251;
    let kept;
    while (at < 500) {
      at += 10;
      kept = await ping(B, q, { x: at, z: 0, veh: 'supercar' });
    }
    assert.equal(metres(q), 250 + (at - 251), 'the walked steps credit their distance on top of the capped one');
    assert.equal(kept.keptDay, kept.today, 'and the day is kept: keptDay=' + kept.keptDay + ' today=' + kept.today);
  } finally { cleanup(); }
});

test('an arrival credits nothing, and the first step after it credits its distance', async () => {
  const { B, cleanup } = await boot();
  try {
    const cities = (await fetch(B + '/api/cities').then((r) => r.json())).cities.map((c) => c.id);
    const p = await join(B);
    const other = cities.find((c) => c !== p.city);
    assert.ok(other, 'the server offers a second city to cross into');
    await ping(B, p, { x: 0, z: 0 });
    /* #1508 the city change is a journey the server issues; the ping carrying the token is the step into the new city */
    const t = await fetch(B + '/api/travel', { method: 'POST', headers: p.auth, body: JSON.stringify({ playerId: p.id, to: other }) }).then((r) => r.json());
    assert.ok(t.token, 'a journey to ' + other + ' is issued: ' + JSON.stringify(t));
    /* #1510 AN ARRIVAL IS NOT A STEP. The anchor resets because coordinates are per city, so the distance between the old city's point
       and the new one measures nothing - and crediting it was how two hops kept a day without walking. This used to assert the arrival
       credited 100 m; it now asserts the opposite, and that the first real step in the new city still counts. */
    await ping(B, p, { x: 100, z: 0, city: other, travel: t.token });
    assert.equal(metres(p), 0, 'the arrival credits no route metres: ' + metres(p));
    /* the arrival itself set the anchor at x=100 in the new city, so the next two pings are ordinary 10 m steps */
    await ping(B, p, { x: 110, z: 0, city: other });
    await ping(B, p, { x: 120, z: 0, city: other });
    assert.equal(metres(p), 20, 'and the steps after it credit their own distance: ' + metres(p));
  } finally { cleanup(); }
});
