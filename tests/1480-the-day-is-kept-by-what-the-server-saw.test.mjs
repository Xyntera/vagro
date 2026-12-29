/* #1480 A DAY IS KEPT BY A GOAL THE SERVER AWARDED, NOT BY THE CLIENT SAYING IT WAS.

   #965 shipped "a day counts when you finish a goal in it" with the day's count living in localStorage and the client asserting
   `kept: 1` on the ping. Two holes followed from that: a REFUSED collect still left the local count written, so the pill read kept
   on a tap the server never awarded; and the same count rode the ping up, so the server kept the day too. The mechanic was paid for
   by a tap that failed.

   The fix is precedence plus a record: the server writes what it awarded into `kept_days`, one row per player per day, and the ping
   reads that row. There is no setter for "kept" - only counters, written by the routes that paid.

   THIS TEST DRIVES IT THROUGH THE HTTP SURFACE, because the property is about what the server believes after a request it can see,
   not about the shape of a function. It also checks that the server's five thresholds are the client's five goals: a copy that
   drifts silently would change the rule without changing the sentence that describes it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8971 + (process.pid % 120);
const DATA = '/tmp/lk-1480-' + process.pid + '.json';

async function boot() {
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false' });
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

const J = { 'content-type': 'application/json' };
async function join(B) {
  const r = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'K' + Math.random().toString(36).slice(2, 7), district: 'none', adult: true }) });
  const b = await r.json();
  return { id: b.player.id, token: b.token, auth: Object.assign({ authorization: 'Bearer ' + b.token }, J) };
}
const ping = async (B, p, extra) => (await fetch(B + '/api/players/' + p.id + '/ping', { method: 'POST', headers: p.auth, body: JSON.stringify(Object.assign({ tz: 330 }, extra || {})) })).json();

test('the server thresholds are the client goals', async () => {
  const { GOAL_DAY } = await import('../streak.js');
  const client = fs.readFileSync(new URL('../public/next-thing.js', import.meta.url), 'utf8');
  const from = client.indexOf('export const GOALS = [') + 'export const GOALS = '.length;
  const goals = JSON.parse(client.slice(from, client.indexOf('];', from) + 1).replace(/'/g, '"'));
  /* CITY IS EXCLUDED ON PURPOSE: #972 took it out of the rule because it came from the client's own string, so a mirror that carried
     it would pin a threshold nothing reads. And this comparison can only ever say the two lists agree, never that the rule is right -
     `tests/1490` is the part that drives the numbers through the routes. */
  const byKey = Object.fromEntries(goals.filter(([k]) => k !== 'city').map(([k, , n]) => [k, n]));
  assert.deepEqual(GOAL_DAY, byKey, 'the server keeps the same thresholds the game offers, for the four goals it counts');
});

test('a ping claiming kept:1 does not keep a day the server did not award', async () => {
  const { B, cleanup } = await boot();
  try {
    const p = await join(B);
    const first = await ping(B, p, { kept: 1, x: 0, z: 0, city: 'kerala' });
    assert.equal(Number(first.streak) || 0, 0, 'a new player has no streak yet, and a claim with no award behind it does not make one');
    assert.ok(first.keptDay !== first.today, 'and the reply does not name today as a kept day, because the server wrote none: keptDay=' + first.keptDay);

    const again = await ping(B, p, { kept: 1, x: 0, z: 0, city: 'kerala' });
    assert.equal(Number(again.streak) || 0, 0, 'asking twice is not evidence either');
  } finally { cleanup(); }
});

test('the player read carries the streak, the kept day and the day', async () => {
  /* #1490 A RESUMED SESSION THAT ONLY EVER GETS A REJECTED PING MUST STILL LEARN THE NUMBER. The first version of this fix was a dead
     variable in the JOIN handler - whose reply already carried `visit.streak` - so the read was unchanged and a comment said it was
     fixed. This drives the read itself. */
  const { B, cleanup } = await boot();
  try {
    const p = await join(B);
    const read = await fetch(B + '/api/players/' + p.id, { headers: p.auth }).then((r) => r.json());
    /* THE READ CARRIES THEM UNDER `visit`, and it always has since #961 - the gap was the ping refusals, not this read. Asserting the
       shape it actually has, rather than a shape I expected, is the difference between this test and the comment that was wrong. */
    const v = read.visit || {};
    assert.equal(typeof v.today, 'string', 'the read names the server day: ' + JSON.stringify(v));
    assert.ok('keptDay' in v, 'and the kept day');
    assert.ok('streak' in v, 'and the streak');
    assert.equal(Number(v.streak), 0, 'a new account reads zero, not undefined');
  } finally { cleanup(); }
});

test('a goal the server accepted keeps the day', async () => {
  const { B, cleanup } = await boot();
  try {
    const p = await join(B);
    const before = await ping(B, p, { x: 0, z: 0, city: 'kerala' });
    assert.equal(Number(before.streak) || 0, 0, 'nothing finished yet');
    const chat = await fetch(B + '/api/players/' + p.id + '/chat', { method: 'POST', headers: p.auth, body: JSON.stringify({ room: 'global', body: 'hello' }) });
    assert.ok(chat.ok, 'the chat was accepted: ' + chat.status);
    const after = await ping(B, p, { x: 0, z: 0, city: 'kerala' });
    assert.ok(after.today, 'the server sends its own day: ' + JSON.stringify(after.today));
    assert.equal(after.keptDay, after.today, 'the day the room accepted a message in is the day the server keeps');
    assert.equal(Number(after.streak) || 0, 1, 'and the number moves because the server saw the goal, not because the client said so');
  } finally { cleanup(); }
});
