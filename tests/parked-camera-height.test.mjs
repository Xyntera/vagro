// #145 follow-up: a parked ground vehicle must not pull the on-foot camera in (bike dismount dip 15 m -> 5 m).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cameraFootprintFraction } from '../public/camera-footprint.js';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('a low parked collider does not block a camera line that passes above it', () => {
  // target 1.4 m from the parked bike, camera 12 m behind and above (line starts at y 1.8 and rises)
  const line = (col) => cameraFootprintFraction(0, 10, 0, -2, [col], .25, 1.8, 5);
  assert.equal(line({ x: 0, z: 8.6, r: .9, off: false, h: 1.2 }), 1, 'bike height 1.2 must let the line over');
  assert.ok(line({ x: 0, z: 8.6, r: .9, off: false }) < 1, 'unlabeled collider still blocks (safe default)');
});

test('parked vehicle colliders carry a height at both creation sites', () => {
  assert.match(app, /function parkedVehH\(kind\)/);
  assert.match(app, /off: false, h: parkedVehH\(kind\)/, 'road/spot parked vehicles');
  assert.match(app, /off:true,h:parkedVehH\(player\.vkind\)/, 'vehicle you just parked');
});
