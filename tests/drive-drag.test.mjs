import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveThrustTime, slideAlongContact } from '../public/drive-drag.js';

test('steady throttle reaches the same velocity at 20 and 120 frames per second', () => {
  function accelerate(hz) {
    let speed = 2;
    for (let i = 0; i < hz; i++) speed += (8 - .6 * speed) * effectiveThrustTime(.6, 1 / hz);
    return speed;
  }
  assert.ok(Math.abs(accelerate(20) - accelerate(120)) < 1e-10);
  assert.equal(effectiveThrustTime(0, .05), .05);
});


test('wall contact preserves lateral speed and lets a rider move away', () => {
  const rider = { _vx: -8, _vz: 3 };
  slideAlongContact(rider, 1, 0);
  assert.deepEqual(rider, { _vx: 0, _vz: 3 });
  rider._vx = 2;
  slideAlongContact(rider, 1, 0);
  assert.equal(rider._vx, 2);
});

test('a head-on hit with a round obstacle stops inward motion', () => {
  const rider = { _vx: -3, _vz: -4 };
  slideAlongContact(rider, .6, .8);
  assert.deepEqual(rider, { _vx: 0, _vz: 0 });
});
