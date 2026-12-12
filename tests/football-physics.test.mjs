import test from 'node:test';
import assert from 'node:assert/strict';
import { stepBall, kickVelocity, angleDiff, CROSSBAR } from '../public/football-physics.js';
const mk = o => Object.assign({ x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, spin: 0 }, o);
const run = (b, secs, dt = 1 / 60) => { for (let t = 0; t < secs; t += dt) stepBall(b, dt); return b; };

test('a ground pass rolls, slows and stops', () => {
  const b = mk({ vz: 11 });
  run(b, 1); assert.ok(b.vz < 11 && b.vz > 5);
  run(b, 10); assert.equal(b.vz, 0); assert.ok(b.z > 8 && b.z < 30);
});
test('a lofted ball bounces lower each time and settles', () => {
  const b = mk({ vz: 6, vy: 6 });
  let peaks = [], prev = 0, up = true;
  for (let i = 0; i < 60 * 8; i++) { stepBall(b, 1 / 60); if (b.y < prev && up) { peaks.push(prev); up = false; } if (b.y > prev) up = true; prev = b.y; }
  assert.ok(peaks.length >= 2); assert.ok(peaks[1] < peaks[0]);
  assert.equal(b.y, 0);
});
test('spin curves the ball sideways, no spin keeps it straight', () => {
  const s = run(mk({ vz: 18, vy: 2, spin: 3 }), 1), n = run(mk({ vz: 18, vy: 2 }), 1);
  assert.ok(Math.abs(s.x) > .5); assert.equal(Math.abs(n.x) < 1e-6, true);
});
test('kick: tap is a flat pass, hold adds power and loft, turning adds curve', () => {
  const tap = kickVelocity(0, 0), full = kickVelocity(2, 0, 2);
  assert.equal(tap.vy, 0); assert.equal(Math.round(tap.power), 11);
  assert.ok(full.power > 21 && full.vy > 5); assert.ok(full.spin > 1);
  assert.equal(kickVelocity(5, 0, 99).spin, 3);
  const e = kickVelocity(0, Math.PI / 2); assert.ok(e.vx > 10 && Math.abs(e.vz) < 1e-6);
});
test('angleDiff wraps and the crossbar is 2.4 m', () => {
  assert.ok(Math.abs(angleDiff(3.1, -3.1) - (2 * Math.PI - 6.2)) < 1e-9);
  assert.equal(CROSSBAR, 2.4);
});
test('the physics module touches no network, storage or DOM', () => {
  const src = readFileSync(new URL('../public/football-physics.js', import.meta.url), 'utf8');
  for (const w of ['fetch(', 'localStorage', 'document.', 'window.', 'WebSocket']) assert.equal(src.includes(w), false);
});
import { readFileSync } from 'node:fs';

test('vertical flight and rebound agree across frame rates', () => {
  const sample = hz => {
    const ball = mk({vy: 4});
    for (let frame = 0; frame < hz; frame++) stepBall(ball, 1 / hz);
    return ball;
  };
  const slow = sample(20), fast = sample(120);
  assert.ok(slow.y > 0 && slow.vy > 0);
  assert.ok(Math.abs(slow.y - fast.y) < 1e-9);
  assert.ok(Math.abs(slow.vy - fast.vy) < 1e-9);
});
