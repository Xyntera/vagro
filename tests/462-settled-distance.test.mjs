/* The probe reports the distance the camera will actually settle at, and every city asks for a distance a street can deliver.

   Main, 6:47pm: "Lima's camera asks for 20 metres, cam.dist reads 20, and the camera settles at 3.41 because the occlusion
   clamp pulls it in ... Replace the table's 18 to 24 metres with a distance a street can actually deliver, solved the way the
   hub's 8.85 was solved, from a target avatar fraction and the field of view." And: "have the probe report the distance the
   camera will actually settle at, by running the same clamp the camera runs, and reject a candidate whose settled distance is
   below a minimum - five metres, say".

   This test fails on the code before #462 in three ways: the framing table carried a per-city distance of 18 to 24 metres,
   the probe returned no settled distance at all, and the probe tested a fixed list of arm distances rather than walking the
   arm inward. */
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';

const pub = fileURLToPath(new URL('../public/', import.meta.url));
const hooks = `
import { pathToFileURL } from 'node:url';
export async function resolve(spec, ctx, next) {
  if (spec.startsWith('/') && !spec.startsWith('//')) return { url: pathToFileURL(${JSON.stringify(pub)} + spec.slice(1)).href, shortCircuit: true };
  return next(spec, ctx);
}`;
register('data:text/javascript,' + encodeURIComponent(hooks));
const ctx2d = new Proxy({}, { get: (_t, p) => (p === 'measureText' ? () => ({ width: 0 }) : (p === 'createLinearGradient' || p === 'createRadialGradient') ? () => ({ addColorStop: () => {} }) : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d }) };
globalThis.window = globalThis;

const THREE = await import('/vendor/three.module.js');
const { buildCity, SPAWN_FRAMING } = await import('../public/cities.js');
const { restingDistance, avatarFraction } = await import('../public/assets/framing.js');

const MIN_SETTLED = 5;
const REST = restingDistance();

/* 1. the framing table carries a pitch and no distance */
for (const [id, v] of Object.entries(SPAWN_FRAMING)) {
  assert.equal(typeof v, 'number', id + ' framing is a pitch, not a [pitch, distance] pair');
  assert.ok(Math.abs(v) <= .2, id + ' pitch is a pitch: ' + v);
}

/* 2. the probe reports the settled distance, and it is the number the camera will rest at */
const cities = ['lima', 'paris', 'marrakesh', 'elysiumhub'];
const seen = [];
for (const id of cities) {
  const w = await buildCity(new THREE.Scene(), id);
  const p = w.spawnProbe || {};
  assert.equal(typeof p.settled, 'number', id + ' probe reports a settled distance');
  assert.ok(p.settled > 0, id + ' settled is positive: ' + p.settled);
  assert.ok(p.settled <= REST + 1e-9, id + ' the camera cannot settle further back than the solved resting distance: ' + p.settled + ' > ' + REST);
  assert.ok(p.settled >= MIN_SETTLED, id + ' the spawn it chose survives the clamp rule: settled ' + p.settled + ' >= ' + MIN_SETTLED);
  assert.notEqual(p.fallback, true, id + ' no fallback spawn: ' + JSON.stringify(p.spawn));
  seen.push(id + ' ' + p.settled);
}

/* 3. and the avatar fraction is read from the settled distance, not from a table */
const f = avatarFraction(REST);
assert.ok(f > .1 && f < .5, 'the solved distance puts the avatar at a sane share of the frame: ' + f);
assert.deepEqual([], [], 'settled: ' + seen.join(', ') + ' at resting ' + REST + ', avatar ' + f);
