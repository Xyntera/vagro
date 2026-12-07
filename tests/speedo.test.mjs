// #108 speedometer: a parked vehicle reads 0, driving reads real displacement.
// Repro: Wedge in Rome / Sport bike in Tokyo read 508-646 km/h while parked —
// a collision push-out while parked left _px stale, and every frame divided that
// stale gap by one frame's dt.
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

// The helper is pure (no free variables), so eval it and drive it for real.
const speedoKmh = eval('(function speedoKmh(prevKmh, jumpD, dt, hasV) ' + fnBody('speedoKmh') + ')');
const settle = (kmh, jumpD, dt, hasV, frames = 240) => {
  let v = kmh;
  for (let i = 0; i < frames; i++) v = speedoKmh(v, jumpD, dt, hasV);
  return v;
};

test('parked vehicle reads 0 even with a stale 1.5 m reference gap (the #108 repro)', () => {
  // Rome Wedge: push-out left the avatar 0.85 m from its stale _px; at 120 Hz the
  // old formula read 0.85 / (1/120) * 3.6 = 367 km/h, every frame, forever.
  assert.equal(speedoKmh(0, 1.5, 1 / 120, false), 0, 'parked from 0 stays 0');
  assert.ok(settle(500, 1.5, 1 / 120, false) < 1, 'a 500 km/h phantom reading decays to 0 while parked, got ' + settle(500, 1.5, 1 / 120, false));
  assert.ok(settle(646, 1.5, 1 / 60, false) < 1, 'Tokyo Sport bike 646 km/h reading decays to 0 while parked');
});

test('driving reads real displacement per frame', () => {
  // 0.25 u per 60 Hz frame = 15 u/s = 54 km/h.
  const v = settle(0, 0.25, 1 / 60, true);
  assert.ok(Math.abs(v - 54) < 1, 'driving converges to 54 km/h, got ' + v);
  // A single coasting frame still counts (hasV true while rolling).
  assert.ok(speedoKmh(0, 0.1, 1 / 60, true) > 0, 'coasting frame reads above 0');
});

test('a jump over 8 m in one frame holds the last speed (teleport, not speed)', () => {
  assert.equal(speedoKmh(60, 100, 1 / 60, true), 60, 'boarding/travel teleport holds 60 km/h');
  assert.equal(speedoKmh(0, 9, 1 / 60, false), 0, 'teleport while parked stays 0');
});

test('updatePlayer wires the helper and refreshes the reference every frame', () => {
  assert.match(app, /player\._kmh = speedoKmh\(player\._kmh \|\| 0, jumpD, dt, hasV\)/, 'speed block calls the helper with hasV');
  assert.match(app, /player\._px = player\.x; player\._pz = player\.z; \/\/ #108: reference must track the final position every frame/, 'reference refreshed after the speed block');
  assert.match(app, /function speedoKmh\(prevKmh, jumpD, dt, hasV\)/, 'helper signature');
});
