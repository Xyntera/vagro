/* #1496 A TIMEZONE CHANGE IS REFUSED, BECAUSE A BOUNDARY THAT CAN MOVE IS A DAY YOU CAN BUY.

   The reader drove `streak.js` on 29 Dec: at 07:07Z an offset of -720 or -480 makes today yesterday, so a streak day can be banked or a
   missed one repaired, and the +/-840 window spans 26 hours so two dates are reachable at any instant. The first answer was to allow the
   change and count it, which pinned the hole open in the exact way `tests/1424ze` did - a test defending the behaviour being removed.
   The ruled answer (#1503) is that the offset is recorded ONCE AT JOIN and never changes: with a fixed offset `dayOf(t + o)` is a
   monotone step function whose steps are exactly 24 hours apart, so at most one streak day is reachable per 24 real hours whatever
   offset the client picked.

   What this drives, on the effect and not on the text: a ping that claims a completely different offset leaves BOTH the stored offset
   and the day the server reports exactly where they were, and the reply's `today` is the day the stored offset yields. What it does NOT
   drive is the join's fallback for a client that sends no offset; that is a separate claim and `tests/1497` and the source own it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dayOf } from '../streak.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8941 + (process.pid % 20);
const DATA = '/tmp/lk-1496-' + process.pid + '.json';
const J = { 'content-type': 'application/json' };

test('a ping that claims a different offset leaves the stored offset and the day where they were', async () => {
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = 'http://127.0.0.1:' + PORT;
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
    assert.ok(up, 'the server started');

    const b = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Tz' + Math.random().toString(36).slice(2, 6), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
    const auth = Object.assign({ authorization: 'Bearer ' + b.token }, J);
    const ping = (tz) => fetch(B + '/api/players/' + b.player.id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify({ tz, x: 0, z: 0, city: b.player.city }) }).then((r) => r.json());

    /* the mutation first: the day the reply reports is the one the join's offset yields, so a stale `today` below cannot pass by accident */
    const same = await ping(330);
    assert.equal(same.today, dayOf(Date.now() + 330 * 60000), 'the day comes from the offset the account joined with: ' + same.today);

    /* #1510 THE OFFSET IS DERIVED FROM THE CLOCK, NOT TYPED. This used a fixed -720 and asserted its day differed from the stored one -
       true for most of the day and false between 12:00 and 24:00 UTC, where -720 lands on the same calendar day and the assertion went
       red at 17:41 IST on 29 Dec. A test whose premise holds for part of the day is a test that reports on the clock. The offset is now
       the first candidate whose day provably differs from the stored one, and that it differs is asserted before the ping is sent. */
    const stored = dayOf(Date.now() + 330 * 60000);
    const claimed = [-720, -660, -600, 720, 780, 840].find((off) => dayOf(Date.now() + off * 60000) !== stored);
    assert.ok(claimed !== undefined, 'an offset exists whose day differs from the stored day at this hour');
    assert.notEqual(dayOf(Date.now() + claimed * 60000), stored, 'the claimed day is a different day before the ping is sent');
    const moved = await ping(claimed);
    assert.equal(moved.today, stored, 'the reply still reports the join offset\'s day, not the claimed one: ' + moved.today);
    assert.notEqual(moved.today, dayOf(Date.now() + claimed * 60000), 'and the claimed day is not reachable');

    const saved = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    const row = saved.players[b.player.id] || {};
    assert.equal(Number(row.tzOffset), 330, 'the stored offset is untouched by the ping: ' + JSON.stringify(row.tzOffset));
    assert.equal(((row.facts || {}).tzSource), 'body', 'and the account records where its offset came from');
  } finally { cleanup(); }
});

test('the pill\'s day comes from the server, never from the device clock', () => {
  /* #1503 THE OTHER HALF OF THE DAY RULE IS THE CLIENT. `streakReply` already builds `today` from the stored offset, so immutability
     makes the reply match the grant by construction - but a pill that computes its own date would disagree with the server the moment a
     device clock is wrong, and a device date is the next field someone reaches for. This reads the one function that decides it and
     asserts it consults only the two days the server sent. */
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const at = app.indexOf('function keptTodayNow()');
  assert.ok(at > 0, 'the pill predicate still exists');
  const body = app.slice(at, app.indexOf('\n}', at));
  assert.ok(/state\._todayDay/.test(body) && /state\._keptDay/.test(body), 'it compares the two days the server sent');
  assert.ok(!/toISOString|getFullYear|getMonth|getDate|getUTCDate/.test(body), 'and builds no date string of its own: ' + body.slice(0, 240));
});
