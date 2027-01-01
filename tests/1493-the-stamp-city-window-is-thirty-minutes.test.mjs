/* #1493 THE STAMP'S CITY WINDOW WAS A THRESHOLD NOTHING DROVE, ON EITHER SIDE OF ITS BOUNDARY.

   `STAMP_CITY_WINDOW_MS = 30 * 60 * 1000` decides whether a stamp is allowed when the player's stored city is not the one being
   stamped: the server asks the store whether it recorded a position in that city since `now - 30 min`. Three things made it
   invisible to the suite - the constant, the fact that the dev store used to answer `true` for every city (#1491), and the
   `player.city === city` short-circuit, which is the branch every test drove.

   This drives the far branch, both sides of the boundary, with no test-only knob and no waiting: the position is recorded by a
   real ping, then aged in the store's own file, then the server is restarted on that file. 29 minutes old must be allowed, 31
   minutes old must be refused. Bracketing both sides is what pins the constant - one side alone would pass with a 60-minute
   window as happily as a 30-minute one.

   Not covered: the check fails OPEN on a store error (`catch(() => true)`), by design - a stamp must never be lost to a
   measurement - so a broken store lets every stamp through, and this file does not drive that. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { localServerDetailed } from './support/local-server.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const J = { 'content-type': 'application/json' };

/* #1616 no port from a pid: the shared helper starts the server with PORT=0 and reads the port from the boot line the child
   printed, so the port is the kernel's and the server is provably this test's own. This file bumped a shared PORT by one per boot
   so two servers could run at once; the helper gives each its own kernel-assigned port, which is the same guarantee without the
   counter. */
async function boot(t, dataFile) {
  delete process.env.DATABASE_URL;
  const started = await localServerDetailed(t, { env: { DATA_FILE: dataFile, TRAVEL_PRESENCE_MS: '0', TRAVEL_JOURNEY_SCALE: '6000' } });
  return { B: started.base, stop: () => Promise.resolve(), cleanup: () => {} }; /* the helper kills the child through t.after */
}
const ping = (B, p, city, x) => fetch(B + '/api/players/' + p.id + '/ping', { method: 'POST', headers: p.auth, body: JSON.stringify({ tz: 330, city, x, z: 0 }) }).then((r) => r.json());
const stamp = (B, p, city) => fetch(B + '/api/players/' + p.id + '/stamp', { method: 'POST', headers: p.auth, body: JSON.stringify({ city }) });

/* one run of the scenario, with the recorded position aged by `minutes` */
async function agedStamp(t, minutes) {
  /* #1616 the data file is a temp file in a directory of its own, not a name built from the pid: two runs of this file cannot
     meet in one file, and nothing about the name depends on which process happens to be running. */
  const DATA = path.join(mkdtempSync(path.join(tmpdir(), 'lk-1493-' + minutes + '-')), 'world.json');
  const cleanup = () => {}; /* the helper removes its own directory through t.after */
  const first = await boot(t, DATA);
  let p, other;
  try {
    const cities = (await fetch(first.B + '/api/cities').then((r) => r.json())).cities.map((c) => c.id);
    const b = await fetch(first.B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'W' + Math.random().toString(36).slice(2, 7), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
    p = { id: b.player.id, auth: Object.assign({ authorization: 'Bearer ' + b.token }, J) };
    other = cities.find((c) => c !== b.player.city);
    assert.ok(other, 'the server offers a second city');
    /* the arrival record the stamp will be judged against, written by a real arrival in the other city - #1508 the ping cannot change
       the city, so the arrival is a journey: a ping where the player is, a token, then the ping that carries it */
    await ping(first.B, p, b.player.city, 0);
    const to1 = await fetch(first.B + '/api/travel', { method: 'POST', headers: p.auth, body: JSON.stringify({ playerId: p.id, to: other }) }).then((r) => r.json());
    assert.ok(to1.token, 'a journey to ' + other + ' is issued: ' + JSON.stringify(to1));
    await fetch(first.B + '/api/players/' + p.id + '/ping', { method: 'POST', headers: p.auth, body: JSON.stringify({ tz: 330, city: other, x: 10, z: 0, travel: to1.token }) });
    { const rows = JSON.parse(fs.readFileSync(DATA, 'utf8')).positions[p.id]; assert.equal(rows[rows.length - 1].city, other, 'the arrival recorded a position in ' + other); }
  } finally { await first.stop(); }

  /* age it in the store's own file, then come back up on the same file */
  const saved = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  for (const row of saved.positions[p.id]) row.at = Date.now() - minutes * 60 * 1000;
  fs.writeFileSync(DATA, JSON.stringify(saved));

  const second = await boot(t, DATA);
  try {
    const cities = (await fetch(second.B + '/api/cities').then((r) => r.json())).cities.map((c) => c.id);
    const here = cities.find((c) => c !== other);
    /* move the player's own city away from the one being stamped, so the `player.city === city` short-circuit cannot answer it - again
       a journey, with a ping in the city being left for the presence the issue condition asks for */
    /* no fresh ping in `other` here: the presence the issue condition reads is the ARRIVAL row, which is the row this test has just
       aged - a new ping would write a recent position in `other` and quietly answer the question the test is asking */
    const to2 = await fetch(second.B + '/api/travel', { method: 'POST', headers: p.auth, body: JSON.stringify({ playerId: p.id, to: here }) }).then((r) => r.json());
    assert.ok(to2.token, 'a journey to ' + here + ' is issued: ' + JSON.stringify(to2));
    await fetch(second.B + '/api/players/' + p.id + '/ping', { method: 'POST', headers: p.auth, body: JSON.stringify({ tz: 330, city: here, x: 20, z: 0, travel: to2.token }) });
    const live = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    assert.equal(live.players[p.id].city, here, 'the player is in ' + here + ', not in the city being stamped');
    return await stamp(second.B, p, other);
  } finally { await second.stop(); cleanup(); }
}

test('a position recorded 29 minutes ago still allows the stamp', async (t) => {
  const r = await agedStamp(t, 29);
  assert.equal(r.status, 200, '29 minutes is inside the window');
  const body = await r.json();
  assert.equal(body.awarded, 120, 'and it pays: ' + JSON.stringify(body));
});

test('a position recorded 31 minutes ago refuses it', async (t) => {
  const r = await agedStamp(t, 31);
  assert.equal(r.status, 409, '31 minutes is outside the window, so the stamp is refused rather than paid for a city they left');
});
