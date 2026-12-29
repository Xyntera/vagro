/* #1413 a stamp cost one request and paid 120 points, so 41 requests filled the whole passport from one spot - the second
   largest gain in the inventory, and the one that fills what the trail badges read. The route now requires the server's own
   arrivals row to name that city inside a window. That is still the client's word (the row is written from a ping body), but it
   makes a stamp cost a ping in that city first, on a second rate-limited route.

   Fails on the tree before it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
import { readFileSync } from 'node:fs';
import { bodyOf, canary } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const stamp = bodyOf(server, "if (action === 'stamp')");

test('the stamp route was actually read', () => {
  canary(stamp.length, 600, 'stamp route body');
});

test('the payout waits for the arrival record', () => {
  assert.match(stamp, /const here = player\.city === city \|\| await store\.citySeenSince\(player\.id, city, Date\.now\(\) - STAMP_CITY_WINDOW_MS\)/, 'the stamp no longer asks the arrival record, or no longer accepts the city the last ping recorded');
  assert.ok(stamp.indexOf('citySeenSince') < stamp.indexOf('claimStampPaid'), 'the check runs before the payout, not after it');
  assert.match(stamp, /if \(!here\) return send\(res, 409/, 'a stamp without an arrival is no longer refused');
});

test('the check fails open, so a store error never costs a stamp', () => {
  assert.match(stamp, /citySeenSince\(player\.id, city, Date\.now\(\) - STAMP_CITY_WINDOW_MS\)\.catch\(\(\) => true\)/, 'a store error would refuse an honest stamp');
});

test('the store answers it from the arrivals row the ping writes', () => {
  const store = bodyOf(server, 'async citySeenSince(playerId, city, sinceMs)');
  canary(store.length, 80, 'citySeenSince body');
  assert.match(store, /FROM arrivals WHERE session_id=\$1 AND city=\$2 AND updated_at > to_timestamp/, 'the check is not reading the arrival record');
});

/* #1491 THE PIN WAS THE DEFECT. This asserted that the dev store answers the city check with the constant `true`, which is the
   bug written down as a requirement: every route test above ran against a store that told the stamp the player was always in the
   city, so the check could not refuse and no test could tell. The assertion is now on the effect - a stamp for a city the player
   was never in is refused, a stamp for the city they are in pays - driven through the routes, in the file that owns the arrival. */
test('the dev store answers the city check from what it recorded, so a stamp elsewhere is refused', async () => {
  const PORT = 8971 + (process.pid % 20);
  const DATA = '/tmp/lk-1413-' + process.pid + '.json';
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = 'http://127.0.0.1:' + PORT;
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
    assert.ok(up, 'the dev-store server started');
    const J = { 'content-type': 'application/json' };
    const b = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'A' + Math.random().toString(36).slice(2, 7), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
    const id = b.player.id, city = b.player.city;
    const auth = Object.assign({ authorization: 'Bearer ' + b.token }, J);
    const cities = (await fetch(B + '/api/cities').then((r) => r.json())).cities.map((c) => c.id);
    const elsewhere = cities.find((c) => c !== city);
    assert.ok(elsewhere, 'the server offers a city the player is not in');

    /* the mutation first: the player has to be somewhere the store can see, so ping the city they are in and check it recorded it. */
    await fetch(B + '/api/players/' + id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify({ tz: 330, x: 0, z: 0, city }) }).then((r) => r.json());
    const saved = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    assert.ok((((saved.positions || {})[id]) || []).length > 0, 'the ping recorded a position for this player at all');

    const far = await fetch(B + '/api/players/' + id + '/stamp', { method: 'POST', headers: auth, body: JSON.stringify({ city: elsewhere }) });
    assert.equal(far.status, 409, 'a stamp for ' + elsewhere + ', where the player has never been, is refused');
    const here = await fetch(B + '/api/players/' + id + '/stamp', { method: 'POST', headers: auth, body: JSON.stringify({ city }) }).then((r) => r.json());
    assert.equal(here.awarded, 120, 'and the stamp in the city they are in pays: ' + JSON.stringify(here));
  } finally { cleanup(); }
});
