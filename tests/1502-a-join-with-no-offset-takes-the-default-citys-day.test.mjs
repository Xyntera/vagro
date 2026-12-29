/* #1502 THE DEFAULT CITY IS NOT AN EDGE CASE - IT IS THE POPULATION.

   Measured on production while retiring the tz-change counter: 1 of 504 players has `facts.tzSet` at all, so almost nobody sends a
   usable `tz` at join. `tzSource: 'default-city'` is therefore what nearly every account will be, which makes the fallback the day
   boundary for effectively everyone rather than a path for the odd client.

   Before #1503 a join with no `tz` landed on the column's `default 0` - UTC forever - which is harmless for the rate and makes "the
   day is the player's own" false for that account. Now it takes the DEFAULT CITY's offset, and `tzSource` records which it was.

   What this drives: a join with no `tz` in the body at all stores the default city's offset and reports the day that offset yields, so
   the pill on a client that never sent an offset is the same day every other account in that city has. What it does NOT drive is a
   client that sends a malformed or out-of-range `tz`; the same branch takes it, and the source owns that half. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dayOf } from '../streak.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8961 + (process.pid % 20);
const DATA = '/tmp/lk-1502-' + process.pid + '.json';
const J = { 'content-type': 'application/json' };
const DEFAULT_CITY_OFFSET = 330; /* kerala, CITIES[0]; the number the server falls back to */

test('a join that sends no offset takes the default city\'s day, not UTC', async () => {
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = 'http://127.0.0.1:' + PORT;
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
    assert.ok(up, 'the server started');

    /* no tz field at all: the shape almost every real join has */
    const b = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Def' + Math.random().toString(36).slice(2, 6), district: 'none', adult: true }) }).then((r) => r.json());
    const auth = Object.assign({ authorization: 'Bearer ' + b.token }, J);
    const ping = await fetch(B + '/api/players/' + b.player.id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify({ x: 0, z: 0, city: b.player.city }) }).then((r) => r.json());

    assert.equal(ping.today, dayOf(Date.now() + DEFAULT_CITY_OFFSET * 60000), 'the day is the default city\'s day: ' + ping.today);

    const row = (JSON.parse(fs.readFileSync(DATA, 'utf8')).players || {})[b.player.id] || {};
    assert.equal(Number(row.tzOffset), DEFAULT_CITY_OFFSET, 'and the stored offset is the default city\'s, not the column\'s zero: ' + JSON.stringify(row.tzOffset));
    assert.equal((row.facts || {}).tzSource, 'default-city', 'with the source recorded, so an account on the default is never silently on it');
    assert.equal((row.facts || {}).tzSet, true, 'and the marker is set either way, so the fallback is not invisible');
  } finally { cleanup(); }
});
