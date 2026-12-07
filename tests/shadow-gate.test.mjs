// #130 perf: small props stop casting into the sun shadow — the gate is a
// pure module (no DOM), behaviour-tested here; wiring by source patterns.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pruneSmallShadowCasters, SHADOW_MIN_RADIUS } from '../public/shadow-gate.js';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const mesh = (radius, castShadow = true, scale = 1) => ({
  isMesh: true, castShadow,
  geometry: { boundingSphere: { radius } },
  scale: { x: scale, y: scale, z: scale },
});
const group = (...kids) => ({ traverse: fn => { for (const k of kids) fn(k); } });

test('threshold is 0.4 m', () => {
  assert.equal(SHADOW_MIN_RADIUS, 0.4);
});

test('prunes meshes under the threshold, keeps the rest', () => {
  const spike = mesh(0.09);       // jackfruit spike
  const knob = mesh(0.21);        // avatar decoration
  const banana = mesh(0.57);      // collectible body
  const building = mesh(12);
  const n = pruneSmallShadowCasters(group(spike, knob, banana, building));
  assert.equal(n, 2);
  assert.equal(spike.castShadow, false);
  assert.equal(knob.castShadow, false);
  assert.equal(banana.castShadow, true);
  assert.equal(building.castShadow, true);
});

test('never adds a caster: already-false stays false', () => {
  const excluded = mesh(12, false);
  assert.equal(pruneSmallShadowCasters(group(excluded)), 0);
  assert.equal(excluded.castShadow, false);
});

test('scale counts: a tiny geometry scaled up keeps its shadow', () => {
  const scaled = mesh(0.1, true, 5); // 0.5 m world radius
  assert.equal(pruneSmallShadowCasters(group(scaled)), 0);
  assert.equal(scaled.castShadow, true);
});

test('ancestor scale counts: a 0.6 m mesh under a 0.5x parent is pruned', () => {
  // Codex P2 on PR #139: buildCity scales landmark groups to fit a height
  // cap, so local scale alone understates how small a mesh really is.
  const parent = { scale: { x: 0.5, y: 0.5, z: 0.5 } };
  const child = mesh(0.6); // 0.3 m world radius under the parent
  child.parent = parent;
  assert.equal(pruneSmallShadowCasters(group(child)), 1);
  assert.equal(child.castShadow, false);
  const kept = mesh(0.6);
  kept.parent = { scale: { x: 1, y: 1, z: 1 } };
  assert.equal(pruneSmallShadowCasters(group(kept)), 0);
  assert.equal(kept.castShadow, true);
  const tinyScaled = mesh(0.1, true, 5); // 0.5 m local, 0.25 m under 0.5x parent
  tinyScaled.parent = parent;
  assert.equal(pruneSmallShadowCasters(group(tinyScaled)), 1);
  assert.equal(tinyScaled.castShadow, false);
});

test('geometry that cannot be measured keeps its shadow', () => {
  const noGeo = { isMesh: true, castShadow: true, geometry: null, scale: { x: 1, y: 1, z: 1 } };
  assert.equal(pruneSmallShadowCasters(group(noGeo)), 0);
  assert.equal(noGeo.castShadow, true);
  assert.equal(pruneSmallShadowCasters(null), 0);
  assert.equal(pruneSmallShadowCasters({}), 0);
});

test('wiring: gate runs after every city build and on collectible models', () => {
  assert.ok(app.includes("import { pruneSmallShadowCasters } from '/shadow-gate.js'"));
  assert.ok(app.includes('pruneSmallShadowCasters(scene); // #130'));
  assert.ok(app.includes('pruneSmallShadowCasters(scene); /* #130: tiny props stop paying the sun shadow pass */'));
  assert.ok(app.includes('pruneSmallShadowCasters(g); // #130:'));
});
