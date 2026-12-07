// #109 pool swimming: a short tap must give a minimum stroke.
// Repro: a 3-frame tap in the Stockholm pool moved 0.075 m (land: 0.145 m),
// because taps restart the on-foot start ramp at 0.35x on top of the 2.8 swim speed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

function fnBody(name) {
  const i = app.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name + ' defined');
  const start = app.indexOf('{', i);
  let depth = 0;
  for (let j = start; j < app.length; j++) {
    if (app[j] === '{') depth++;
    else if (app[j] === '}') { depth--; if (!depth) return app.slice(start, j + 1); }
  }
  throw new Error('unbalanced braces in ' + name);
}

// The helper is pure (SWIM_STROKE is a module-level const, read from the source
// and inlined here so the test drives the real value, not a copy).
const strokeMatch = app.match(/const SWIM_STROKE = ([\d.]+)/);
assert.ok(strokeMatch, 'SWIM_STROKE defined');
const SWIM_STROKE = Number(strokeMatch[1]);
const swimStroke = eval('(function swimStroke(vx, vz, dt, strokeStart) ' + fnBody('swimStroke') + ')');

test('a stroke adds the minimum distance on top of the frame movement', () => {
  // First moving frame of a tap at 60 Hz: ramped swim speed ~2.8 * 0.44 = 1.23 u/s.
  const dt = 1 / 60;
  const [vx] = swimStroke(1.23, 0, dt, true);
  const moved = vx * dt;
  assert.ok(moved >= SWIM_STROKE, 'stroke moves at least ' + SWIM_STROKE + ' m, got ' + moved.toFixed(3));
  assert.ok(moved < SWIM_STROKE + 0.1, 'stroke adds the minimum, not a launch, got ' + moved.toFixed(3));
});

test('the stroke distance does not depend on frame rate', () => {
  // The stroke's own contribution is 0.4 m whatever dt is; the base velocity
  // still acts over the frame, so compare the stroke delta, not the total.
  const slow = (swimStroke(1.23, 0, 0.3, true)[0] - 1.23) * 0.3; // 3 fps SwiftShader frame
  const fast = (swimStroke(1.23, 0, 1 / 120, true)[0] - 1.23) * (1 / 120);
  assert.ok(Math.abs(slow - SWIM_STROKE) < 0.001, 'stroke adds ' + SWIM_STROKE + ' m at 3 fps, got ' + slow.toFixed(3));
  assert.ok(Math.abs(fast - SWIM_STROKE) < 0.001, 'stroke adds ' + SWIM_STROKE + ' m at 120 fps, got ' + fast.toFixed(3));
});

test('no stroke while the key is held, and none on land', () => {
  const [vx, vz] = swimStroke(2.8, 0, 1 / 60, false);
  assert.equal(vx, 2.8, 'held swimming keeps its own velocity');
  assert.equal(vz, 0, 'no sideways push');
});

test('updatePlayer wires one stroke per press and keeps swim speed 2.8', () => {
  assert.match(app, /const strokeStart = swim && \(player\._sp == null \|\| player\._sp <= \.35\)/, 'stroke fires on the first moving frame after idle');
  assert.match(app, /\[vx, vz\] = swimStroke\(vx, vz, dt, strokeStart\)/, 'stroke applied to the frame velocity');
  assert.match(app, /swim \? 2\.8 :/, 'held swim speed unchanged at 2.8');
  assert.match(app, /const swim = !player\.vkind && worldData\.inSwim && worldData\.inSwim\(player\.x, player\.z\)/, 'swim predicate unchanged (pool OR sea)');
});
