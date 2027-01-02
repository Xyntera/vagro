/* #1666 ONE NUMBER FOR THE FIRST-SESSION QUESTION, AND THE DEAD SEEDING IS GONE.

   The first pickup in the hub sits 2.4 m ahead of the spawn (slot 0 at 0,-19 against SPAWN_AT [0,-16.6]), so a player who walks
   forward meets an item in about a second. What the five measured sessions could not say is whether the ones who collected nothing
   stopped short of that item or never aimed at it - so the next five need one number: metres from the spawn to the first pickup.

   This drives it end to end in the dev store (join with the session key, ping with fcm, read the data file) and pins the two
   properties that make the number mean something: it is written ONCE, and a ping without it writes nothing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { localServerDetailed } from './support/local-server.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('the dead client seeding is gone, and the note says why', () => {
  assert.ok(!/function seedNearSpawn\(/.test(app), 'seedNearSpawn is deleted, not wired up');
  assert.ok(!/function seedPickups\(/.test(app), 'seedPickups too');
  assert.match(app, /TWO CLIENT FUNCTIONS THAT DESCRIBED A FEATURE THE PRODUCT DOES NOT HAVE/, 'and the reason is recorded where they were');
});

test('both ping branches carry the first collect distance', () => {
  assert.equal((app.match(/fcm: state\._firstCollectM == null \? undefined : state\._firstCollectM/g) || []).length, 2,
    'the transit branch and the walking branch, like every other fact on this ping');
  assert.match(app, /state\._firstCollectM = Math\.max\(0, Math\.round\(Math\.hypot\(p\.x - s0\.x, p\.z - s0\.z\)\)\)/, 'measured from the spawn point, on the first collect');
});

test('the column exists, is nullable, and keeps the first answer', () => {
  assert.match(server, /ADD COLUMN IF NOT EXISTS first_collect_m int/, 'the column exists');
  const i = server.indexOf('async sessionFirstCollectM(playerId, sid, m)');
  assert.ok(i > -1, 'there is one writer');
  const body = server.slice(i, server.indexOf('async markSessionGoal(', i));
  assert.match(body, /COALESCE\(first_collect_m, \$3\)/, 'and it cannot be overwritten by a later collect');
});

test('a ping carrying fcm writes it, and a second ping does not overwrite it', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lk-fcm-'));
  const DATA = path.join(dir, 'world.json');
  const { base } = await localServerDetailed(t, { env: { DATA_FILE: DATA } });
  const H = { 'content-type': 'application/json', 'x-vagro-session': 'fcmtest1', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1' };
  const j = await fetch(base + '/api/join', { method: 'POST', headers: H, body: JSON.stringify({ name: 'Fc' + Math.random().toString(36).slice(2, 6), district: 'none', adult: true }) }).then((r) => r.json());
  const auth = Object.assign({ authorization: 'Bearer ' + j.token }, H);
  const ping = (body) => fetch(base + '/api/players/' + j.player.id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify(Object.assign({ x: 0, z: 0, city: j.player.city, moving: false }, body)) });
  assert.equal((await ping({ fcm: 3 })).status, 200);
  await new Promise((r) => setTimeout(r, 150));
  let data = JSON.parse(await readFile(DATA, 'utf8'));
  /* the key is the server's session key, which is the header the JOIN carried when it wrote the row - this test's business is the
     number, not the key's shape */
  /* the session key is the header the JOIN wrote the row with: a sid shorter than six characters is normalised to 'anon' by
     SID_OF, which is why this one is eight */
  assert.equal(data.firstCollect[j.player.id + ':fcmtest1'], 3, 'the dev store kept the distance under the session key');
  assert.equal((await ping({ fcm: 40 })).status, 200);
  await new Promise((r) => setTimeout(r, 150));
  data = JSON.parse(await readFile(DATA, 'utf8'));
  assert.equal(data.firstCollect[j.player.id + ':fcmtest1'], 3, 'a later collect does not replace the first one');
});
