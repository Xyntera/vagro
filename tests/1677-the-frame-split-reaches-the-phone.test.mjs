/* #1677 THE SPLIT HAS TO COME FROM THE DEVICE THAT PLAYS.

   The desktop measurement said the loop's own work is 5% of a 94 ms interval - a true statement about a browser whose rAF
   cadence is 40 ms, and no statement at all about a phone. The shares are what survive a slow machine, so the sampler now runs
   for the ten seconds the first-touch probe already covers, on every device, and rides the probe as per-mille shares.

   The arithmetic is pinned by running it. The store is pinned by driving a real probe and reading it back, including the two
   ways a split must NOT be stored: a set of shares that does not sum to 1000, and a phase the game does not have. */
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
const app = read('public/app.js');

test('the shares are per-mille of the recorded work, and nothing recorded is not a split', () => {
  const f = new Function('ph', bodyOf(app, 'function frameShares(ph)').slice(1, -1));
  assert.equal(f({ sum: {} }), null, 'no marks, no split - not a split of zeroes');
  assert.equal(f({}), null, 'and no accumulator is the same answer');
  const s = f({ sum: { start: 8900, update: 50, camera: 40, hud: 100, render: 310 } });
  assert.equal(Object.values(s).reduce((a, b) => a + b, 0), 1000, 'the shares are per-mille and they sum to the whole');
  assert.equal(s.start, 947, 'the wait for the browser slot is most of the interval, and it is named rather than hidden');
  assert.equal(s.render, 33, 'and the render is its own share of the work');
});

test('a split that does not add up, or names a phase the game does not have, is not stored', () => {
  const src = read('server.js');
  const at = src.indexOf('function sanitiseFrameSplit(');
  /* the phase list is passed in from the server's own declaration, so the test runs the real function against the real list */
  const list = src.match(/const FRAME_PHASES = \[([^\]]+)\]/);
  assert.ok(list, 'the server names its phases');
  const phases = list[1].split(',').map(x => x.trim().replace(/'/g, '')).filter(Boolean);
  const fn = new Function('FRAME_PHASES', 'return function sanitiseFrameSplit(raw) ' + bodyOf(src, 'function sanitiseFrameSplit('))(phases);
  const good = { start: 900, update: 20, camera: 20, hud: 20, render: 40 };
  assert.deepEqual(fn(good), good, 'a split that sums to 1000 is kept as it is');
  assert.equal(fn({ ...good, render: 41 }), null, 'one that sums to 1001 is refused, not scaled into looking right');
  /* an unknown key is DROPPED rather than refused, the same rule the boot split's stages follow: the five that remain still sum
     to the whole, so nothing is repaired into a lie and nothing the game did not measure reaches the row */
  assert.deepEqual(fn({ ...good, invented: 100 }), good, 'a phase the game does not have is dropped, and the real split survives');
  assert.equal(fn({ ...good, update: -1, start: 901 }), null, 'nor is a negative share');
  assert.equal(fn(null), null, 'nothing is nothing');
  assert.ok(at > -1, 'and the function is in the server');
});

test('a real probe stores the split, and the dev store applies the same rules', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lk-split77-'));
  const DATA = path.join(dir, 'world.json');
  const { base } = await localServerDetailed(t, { env: { DATA_FILE: DATA } });
  const sid = 'split77';
  const jr = await fetch(base + '/api/join', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-vagro-session': sid },
    body: JSON.stringify({ name: 'Spl' + Math.random().toString(36).slice(2, 7), district: 'none', adult: true }),
  });
  const j = await jr.json();
  const headers = { 'content-type': 'application/json', 'x-vagro-session': sid, authorization: 'Bearer ' + j.token };
  const probe = (p) => fetch(base + '/api/players/' + j.player.id + '/session-goal', {
    method: 'POST', headers, body: JSON.stringify({ field: 'first_touch', probe: p }),
  }).then(r => r.status);
  assert.equal(await probe({ frameP50: 34, frameN: 200, frameSplit: { start: 900, update: 20, camera: 20, hud: 20, render: 40 } }), 200);
  const saved = JSON.parse(await readFile(DATA, 'utf8')).firstTouch[j.player.id + ':' + sid];
  assert.deepEqual(saved.frameSplit, { start: 900, update: 20, camera: 20, hud: 20, render: 40 }, 'the split reaches the store through the same sanitiser');
});
