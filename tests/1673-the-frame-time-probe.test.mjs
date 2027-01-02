/* #1673 THE GAME'S FEEL HAS ONLY EVER BEEN MEASURED ON A DESKTOP.

   The only phone figure we have is a load time. Everything aimed at how the game feels - the render loop that runs a thousand
   milliseconds of long task in every second on an L40S - has been aimed with numbers from a machine no player uses. This puts a
   frame-time sample on the probe that already exists: the first ten seconds of play, median and p95, sent once.

   The arithmetic is pinned by running it, and the write is pinned by driving a real ping and reading the row back. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { localServerDetailed } from './support/local-server.mjs';
import { bodyOf } from './support/read-source.mjs';

const read = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

function frameStats() {
  const app = read('public/app.js');
  /* bodyOf hands back the block, so the parameter comes from the signature the test is reading and the body from the file */
  const body = bodyOf(app, 'function frameStats(');
  return new Function('list', body.slice(1, -1));
}

test('the percentiles are nearest-rank and a session with no frames reports nothing', () => {
  const f = frameStats();
  const hundred = Array.from({ length: 100 }, (_, i) => i + 1); // 1..100 ms
  const s = f(hundred);
  assert.equal(s.n, 100, 'every interval counts');
  assert.equal(s.p50, 51, 'the median of 1..100 is the 51st value');
  assert.equal(s.p95, 95, 'and the 95th is the 95th');
  assert.deepEqual(f([]), { p50: null, p95: null, n: 0 }, 'no frames is not a zero-millisecond frame');
  assert.deepEqual(f([0, -4, 'x', null]), { p50: null, p95: null, n: 0 }, 'and junk is not a frame either');
  assert.deepEqual(f([16, 16, 16]), { p50: 16, p95: 16, n: 3 }, 'a steady 60 fps reads as 16 ms');
});

test('the loop samples only while the probe is armed, and drops a stalled gap', () => {
  const app = read('public/app.js');
  const loop = bodyOf(app, 'function loop(t) {');
  assert.ok(/if \(state\._ftp\)/.test(loop), 'the sampler is gated on the probe, so it costs nothing after the first ten seconds');
  assert.ok(/d > 0 && d < 2000/.test(loop), 'a backgrounded tab or a stall does not become the p95');
  assert.ok(/frames\.length < 1200/.test(loop), 'and the sample is bounded, so ten seconds cannot grow without limit');
});

test('a real ping stores the frame sample, and a second probe cannot rewrite it', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lk-frame-'));
  const DATA = path.join(dir, 'world.json');
  const { base } = await localServerDetailed(t, { env: { DATA_FILE: DATA } });
  const sid = 'frame1';
  const jr = await fetch(base + '/api/join', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-vagro-session': sid, 'user-agent': 'Mozilla/5.0 (Linux; Android 15; moto g45 5G) Mobile Safari/537.36' },
    body: JSON.stringify({ name: 'Frm' + Math.random().toString(36).slice(2, 7), district: 'none', adult: true }),
  });
  const j = await jr.json();
  const headers = { 'content-type': 'application/json', 'x-vagro-session': sid, authorization: 'Bearer ' + j.token };
  /* the probe rides the session-goal route, which is where the client sends it - not the ping */
  const probe = (p) => fetch(base + '/api/players/' + j.player.id + '/session-goal', {
    method: 'POST', headers, body: JSON.stringify({ field: 'first_touch', probe: p }),
  }).then(r => r.status);
  assert.equal(await probe({ downs: 1, moves: 2, padTouches: 0, frameP50: 34, frameP95: 120, frameN: 240 }), 200);
  /* #1434 zero rows is not success: a second probe answers 202 and changes nothing, which is the same first-write-wins rule the
     SQL applies. Asserting 200 here would have been asserting that a measurement can be rewritten. */
  assert.equal(await probe({ frameP50: 8, frameP95: 9, frameN: 2 }), 202, 'a second probe does not rewrite the first');
  const saved = JSON.parse(await readFile(DATA, 'utf8'));
  const s = saved.firstTouch[j.player.id + ':' + sid];
  assert.ok(s, 'the probe is in the store - the dev store records it now instead of answering rowCount 0');
  assert.equal(s.frameP50, 34, 'the first sample wins, like every other first-touch column');
  assert.equal(s.frameP95, 120);
  assert.equal(s.frameN, 240, 'and the count travels with them, because a p50 from four frames is not a claim');
});

/* #1674 THE BOUND IS ONE NUMBER IN THREE PLACES, AND IT WAS TWO DIFFERENT ONES.
   The loop drops an interval of 2000 ms or more; the server capped at 1000. So a session whose p95 was 1,400 ms - the sessions
   this instrument exists for - was stored as 1,000 and FUNNEL.md described a column that could not hold what it was measuring.
   This reads BOTH constants out of the source and fails if they disagree again, which a comment cannot do. */
test('the server cap and the loop drop are the same bound', () => {
  const server = read('server.js');
  const app = read('public/app.js');
  const cap = server.match(/const FRAME_MS_CAP = (\d+);/);
  assert.ok(cap, 'the server names its cap');
  const loop = bodyOf(app, 'function loop(t) {');
  const drop = loop.match(/d < (\d+)/);
  assert.ok(drop, 'the loop names the interval it refuses');
  assert.equal(Number(cap[1]), Number(drop[1]),
    'the server cap (' + cap[1] + ') must equal the loop drop (' + drop[1] + '), or a value the loop can send is flattened on the way in');
  /* and the cap is actually the one the writer uses, not a constant beside it */
  assert.ok(/Math\.min\(FRAME_MS_CAP, n\)/.test(server), 'the first-touch writer clamps with that constant');
  /* the case that was wrong: 1,400 ms survives */
  const ms = new Function('FRAME_MS_CAP', 'const n = Math.round(Number(1400)); return Number.isFinite(n) && n >= 0 ? Math.min(FRAME_MS_CAP, n) : null;');
  assert.equal(ms(Number(cap[1])), 1400, 'a 1,400 ms p95 is stored as 1,400, which is the whole point');
});
