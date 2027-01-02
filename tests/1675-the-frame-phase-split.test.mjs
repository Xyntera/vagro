/* #1675 A FRAME'S ABSOLUTE COST ON ONE MACHINE SAYS NOTHING; THE SHARES DO.

   The cloud browser delivers rAF at a 40 ms cadence - a blank page there misses no slot and the game misses half - so no frame
   time from it can be quoted as the game's cost. The proportion each stage takes survives a slow box, which is what a fix can be
   aimed with: update, camera, the rest of the world and HUD, and the render itself, with 'idle' as the part of the interval the
   game is not responsible for.

   The accumulator is pinned by running it: off it costs nothing and records nothing, on it accumulates per stage. The marks are
   pinned by their order in the loop, because a split whose stages are measured out of order is worse than none. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const read = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
const app = read('public/app.js');

test('the phase accumulator records nothing when it is off, and accumulates per stage when it is on', () => {
  const block = bodyOf(app, 'function phMark(k)');
  const make = (ph, perf) => new Function('_ph', 'performance', 'return function phMark(k) ' + block + ';')(ph, perf);

  let reads = 0;
  const off = { on: false, last: 0, n: 0, sum: {} };
  make(off, { now: () => { reads++; return 0; } }).call(null, 'start');
  assert.equal(reads, 0, 'in play the split costs nothing at all - not even a clock read');
  assert.deepEqual(off.sum, {}, 'and records nothing');

  let clock = 100;
  const on = { on: true, last: 0, n: 0, sum: {} };
  const mark = make(on, { now: () => clock });
  mark('start');            /* first mark only starts the clock */
  clock = 160; mark('update');
  clock = 175; mark('camera');
  assert.deepEqual(on.sum, { update: 60, camera: 15 }, 'each stage takes the time since the previous mark');
});

test('the loop marks its stages in the order a frame runs them', () => {
  const loop = bodyOf(app, 'function loop(t) {');
  const at = (k) => loop.indexOf("phMark('" + k + "')");
  assert.ok(at('start') > -1 && at('update') > -1 && at('camera') > -1 && at('hud') > -1 && at('render') > -1, 'all five stages are marked');
  assert.ok(at('start') < at('update'), 'start comes before the player update');
  assert.ok(at('update') < at('camera'), 'the update before the camera');
  assert.ok(at('camera') < at('hud'), 'the camera before the rest of the frame');
  assert.ok(at('hud') < at('render'), 'and the render last');
  assert.ok(/phMark\('hud'\);\s*\n\s*renderer\.render\(scene, camera\);/.test(loop), 'the render is the stage between hud and render, not a guess');
  assert.ok(/if \(_ph\.on\) _ph\.n\+\+;/.test(loop), 'and a completed frame is counted, so a share is a share of something');
});

test('the split is off unless the page asked for it', () => {
  assert.ok(/_ph\.on = true;/.test(app), 'it is switched on by the overlay');
  const on = app.indexOf('_ph.on = true;');
  const flag = app.lastIndexOf('/[?&]perf=1/', on);
  assert.ok(flag > -1 && on - flag < 400, 'and only inside the ?perf=1 block');
});
