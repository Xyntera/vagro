/* #1492 A STEP OVER THE CAP CREDITED NOTHING, AND THE PLAYER WHO MOVED MOST KEPT NO DAY.

   The route goal counts distance between two points the movement gate accepted, and the anti-cheat bound was written as a cliff:
   `d <= 250 ? d : 0`. A step of 251 m credited zero - not the cap, not the excess - so a player on a fast connection, on a bike, or
   resuming a tab after a few minutes away accumulated nothing however far they went. The pill stayed dark and the day was not kept,
   for exactly the player the mechanic was built for. The suite was green: `tests/1490` drives 200 m steps, which is what a
   developer types, not what a phone on a train sends.

   The property, in main's words: a player who genuinely moves accumulates distance, and no single step can credit more than 250 m.
   Driven in both directions here - 249 credits 249, 251 credits 250, 900 credits 250 - and then far enough past 400 m that the day
   is kept by capped steps alone.

   Also here: the same-city condition on that line. It credited nothing for the first step into a new city, and its only reason -
   bounding a city-to-city jump - is the cap's job. The last test drives a step across a boundary and expects it to count.

   Not covered: the gate's speed check (`speedFor(body.veh)`) is the dev store's `{ok: true}` in this file, so a step this server
   would refuse for speed is accepted here. That bound is `tests/db/accept-position.test.mjs`'s, against a real database. */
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
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false', TRAVEL_PRESENCE_MS: '0' });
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

test('249 credits 249, 251 credits 250, and 900 credits 250 rather than nothing', async () => {
  const { B, cleanup } = await boot();
  try {
    const p = await join(B);
    await ping(B, p, { x: 0, z: 0 }); /* no previous point, so the first ping credits nothing by design */
    await ping(B, p, { x: 249, z: 0 });
    /* the mutation first: the step wrote a day row at all, so a zero below would mean zero credited and not a store that dropped it. */
    const saved = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    assert.ok((saved.keptDays || {})[p.id], 'the step wrote a day row for this player at all');
    assert.equal(metres(p), 249, 'a 249 m step credits 249');

    await ping(B, p, { x: 500, z: 0 }); /* 251 m */
    assert.equal(metres(p), 499, 'a 251 m step credits the cap, 250, not zero');

    const q = await join(B);
    await ping(B, q, { x: 0, z: 0 });
    await ping(B, q, { x: 900, z: 0 }); /* 900 m, far past the cap */
    assert.equal(metres(q), 250, 'a 900 m step credits 250, not zero');

    /* and the cap keeps the day reachable: two more capped steps pass 400 m and the day is kept */
    await ping(B, q, { x: 1300, z: 0 });
    const kept = await ping(B, q, { x: 1700, z: 0 });
    assert.equal(metres(q), 750, 'three capped steps past the first: 250 + 250 + 250');
    assert.equal(kept.keptDay, kept.today, 'and the day is kept by capped steps alone: keptDay=' + kept.keptDay + ' today=' + kept.today);
  } finally { cleanup(); }
});

test('the first step into a new city credits its distance', async () => {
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
    await ping(B, p, { x: 100, z: 0, city: other, travel: t.token });
    assert.equal(metres(p), 100, 'the step into ' + other + ' credits its 100 m rather than breaking the chain');
  } finally { cleanup(); }
});
