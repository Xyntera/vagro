// #16 boat wake: pooled foam puffs, no per-frame allocation, nothing when stopped.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* #1400 the body is the body: the shared reader brace-matches instead of this file carrying its own loop */
const fnBody = (name) => bodyOf(app, 'function ' + name + '(');

test('wake pool is built once and reused', () => {
  assert.match(app, /const WAKE_N = 18/, 'bounded pool of 18 puffs');
  assert.match(app, /function buildBoatWake\(\) \{[^}]*if \(wakePool\) return;/, 'pool built once, early return on rebuild');
  assert.match(app, /wakeNext = \(wakeNext \+ 1\) % WAKE_N/, 'ring reuse, oldest puff recycled');
  assert.match(app, /new (?:THREE\.)?CircleGeometry\(\.55, 12\)/, 'one shared geometry for the pool');
});

test('wake update allocates nothing per frame', () => {
  const body = fnBody('updateBoatWake');
  assert.ok(!/new ((?:THREE\.)?|Array|Object|Map|Set)/.test(body), 'no allocations inside updateBoatWake');
  assert.ok(!/\.push\(/.test(body), 'no array growth inside updateBoatWake');
});

test('wake only spawns behind a moving boat, never under reduced motion', () => {
  const body = fnBody('updateBoatWake');
  assert.match(body, /player\.vkind === 'boat'/, 'boat only');
  assert.match(body, /sp > \.8/, 'speed gate: nothing when stopped or barely moving');
  assert.match(body, /!reducedMotion\(\)/, 'no wake under reduced motion');
  assert.match(body, /player\.x - fx \* 2\.6/, 'spawned at the stern, behind the boat');
  assert.match(body, /WAKE_GAP/, 'distance-based spacing, no pile-up when slow');
  assert.match(body, /worldData\.surf/, 'stern checked against the drawn waterline');
  assert.match(body, /worldData\.inRiver\(sx, sz\)/, 'river cities fall back to the river predicate');
});

test('wake is updated every frame and reset on city load', () => {
  const calls = app.match(/updateBoatWake\(dt\)/g) || [];
  assert.ok(calls.length >= 2, 'hooked into the RAF loop and the probe step, got ' + calls.length);
  assert.match(app, /resetBoatWake\(\); \/\/ #16/, 'pool hidden on city load');
  assert.match(app, /get wake\(\) \{ return wakePool; \}/, 'probe-visible for headless checks');
});
