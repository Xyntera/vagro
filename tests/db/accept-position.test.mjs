/* #1424zf THE FIRST TEST THAT EXECUTES THE RULE.

   Everything else in this suite reads files. `acceptPosition` is a single SQL statement that both decides and writes, and until now
   it had only ever run on the dyno: server.js exports nothing, the store is chosen at boot, #601 refuses a non-local database, and CI
   had no database at all. So a typo in its WHERE clause would have passed every other test in this repo.

   This boots the real server against a throwaway Postgres, joins a player and pings it. Every assertion is about what the DATABASE
   says afterwards, so a wrong WHERE fails here.

   SKIPS when TEST_DATABASE_URL is not set - which is the deploy gate's environment, where there is no database. A skip is not a pass:
   the workflow prints the pass/skip counts so a silent skip is visible in the log. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const URL_ = process.env.TEST_DATABASE_URL;
const skip = URL_ ? false : 'TEST_DATABASE_URL is not set: no database in this environment';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);

async function waitFor(fn, ms, label) {
  const t0 = Date.now();
  for (;;) {
    if (await fn()) return true;
    if (Date.now() - t0 > ms) throw new Error('timed out waiting for ' + label);
    await new Promise(r => setTimeout(r, 200));
  }
}

test('acceptPosition: a walk is accepted, a teleport refused, and the point the server keeps is the one it accepted', { skip, timeout: 150000 }, async () => {
  const port = 8800 + Math.floor(Math.random() * 400);
  const rigKey = 'test-key-' + port;
  /* #601 the child must never be able to reach the live database: the URL comes from TEST_DATABASE_URL only, and the inherited
     DATABASE_URL is stripped by name before the spawn rather than overwritten, so a mistake in this file cannot point the server at
     production. */
  delete process.env.DATABASE_URL;
  const env = { ...process.env, DATABASE_URL: URL_, PORT: String(port), VAGRO_RIG_KEY: rigKey, NODE_ENV: 'test' };
  const srv = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', d => { out += d; });
  srv.stderr.on('data', d => { out += d; });
  const base = 'http://127.0.0.1:' + port;
  const headers = { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (Macintosh) Chrome/120', 'x-vagro-test': 'qa-dbaccept', 'x-vagro-rig-key': rigKey };
  try {
    await waitFor(async () => { try { const r = await fetch(base + '/api/health'); return r.ok; } catch (e) { return false; } }, 90000, 'the server to boot');

    const jr = await fetch(base + '/api/join', { method: 'POST', headers, body: JSON.stringify({ name: 'DbAccept' + port, district: 'none', adult: true, look: {}, tz: 330 }) });
    /* #1424zf THE ROUTE ANSWERS 201. This file asserted 200 and had never run against a database, so the first time it did run it
       was red on its own mistake rather than on the rule. The status is read, not assumed, and both are named when it is neither.
       The body is read ONCE into a string: reading it in the message and then again with .json() throws "Body has already been read",
       which is how the first fix for this was red for a third reason. */
    const joinText = await jr.text();
    assert.ok(jr.status === 200 || jr.status === 201, 'join answered ' + jr.status + ': ' + joinText.slice(0, 300));
    const jd = JSON.parse(joinText);
    const id = jd.player.id, auth = { ...headers, authorization: 'Bearer ' + jd.token };
    const ping = async (x, z, city) => (await fetch(base + '/api/players/' + id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify({ x, z, city: city || 'elysiumhub', tz: 330 }) })).json();
    const { Client } = require('pg');
    const stored = async () => { const c = new Client({ connectionString: URL_ }); await c.connect(); const r = await c.query('SELECT last_x, last_z, last_city, last_ts FROM players WHERE id=$1', [id]); await c.end(); return r.rows[0]; };

    /* the first ping is free: there is no previous point to compare with */
    const p1 = await ping(1, -16);
    assert.notEqual(p1.positionAccepted, false, 'the first step is always accepted');
    let row = await stored();
    assert.equal(Number(row.last_x), 1, 'and it is written to the database');
    assert.equal(Number(row.last_z), -16);

    /* a walk: two units after a couple of seconds */
    await new Promise(r => setTimeout(r, 2200));
    const p2 = await ping(3, -18);
    assert.notEqual(p2.positionAccepted, false, 'a walk of two units is accepted');
    row = await stored();
    assert.equal(Number(row.last_x), 3, 'and the stored point moves with it');

    /* a teleport: 400 units instantly */
    const p3 = await ping(403, -18);
    assert.equal(p3.positionAccepted, false, 'a 400-unit jump is refused');
    assert.ok(p3.at && Number.isFinite(Number(p3.at.x)), 'and the refusal carries the point the server believes');
    row = await stored();
    assert.equal(Number(row.last_x), 3, 'a refused step writes nothing: the stored point is still the last accepted one');

    /* THE ARRIVAL CASE. This file used to assert that a city change was refused, which was the gate this change deleted: the ping
       that carries every arrival is the one a gate here refuses, and a player arriving in Tokyo was snapped back to the city they
       left. A ping into a new city is ACCEPTED and stores it. This is the assertion that would have caught that. */
    const p4 = await ping(3, -18, 'mumbai');
    assert.notEqual(p4.positionAccepted, false, 'an arrival ping is accepted');
    row = await stored();
    assert.equal(row.last_city, 'mumbai', 'and the new city is stored');

    /* the city bound lives on the paying path: a collect in a city this player has not been recorded in is refused, and the row
       does not move. The slot is real - it is issued by the pickups view for that city - so the refusal is the city check and not a
       missing nonce. */
    { const q = await fetch(base + '/api/players/' + id + '/pickups?city=delhi', { headers: auth });
      const view = await q.json();
      const slot = (view.slots || [])[0];
      assert.ok(slot && slot.nonce, 'the pickups view issued a slot to collect against');
      const cr = await fetch(base + '/api/players/' + id + '/collect', { method: 'POST', headers: auth, body: JSON.stringify({ city: 'delhi', slot: 0, x: slot.x, z: slot.z, nonce: slot.nonce, moving: true }) });
      assert.equal(cr.status, 409, 'a collect in a city the player was not recorded in is refused');
      const cb = await cr.json();
      assert.match(String(cb.error || ''), /delhi/i, 'and the sentence names the city, got ' + JSON.stringify(cb.error));
      const after = await stored();
      assert.equal(after.last_city, 'mumbai', 'and the refusal does not move the stored city');
      assert.equal(Number(after.last_x), 3, 'nor the stored point'); }

    /* two pings at once: the statement decides on the locked row, so one of a walk and a teleport must lose */
    const [a, b] = await Promise.all([ping(5, -20), ping(900, -20)]);
    const refused = [a, b].filter(r => r.positionAccepted === false).length;
    assert.equal(refused, 1, 'one of two concurrent contradictory steps is refused, got ' + JSON.stringify([a, b]));
    row = await stored();
    assert.ok(Math.abs(Number(row.last_x) - 5) < 1 || Math.abs(Number(row.last_x) - 900) < 1, 'and the stored point is whichever won');
  } finally {
    srv.kill('SIGKILL');
    if (process.env.SUITE_VERBOSE) console.log(out.slice(-3000));
  }
});
