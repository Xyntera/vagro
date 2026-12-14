/* The probe evaluates the point the player actually stands at, and the arrival ring clears the wall it sits outside.

   Main, 12:45am: "firstRunSpawn returns the probe's point for every city except elysiumhub, where it projects it onto the
   landmark's arrival ring ... so the hub uses the probe's direction and throws away its distance. The player stands 26.9 m from
   the point the corridor test cleared." And: "the ring sits at landmarkArrivalR + 4 and nothing says landmarkArrivalR must be at
   least the landmark base's half-width, so a wide base puts the ring inside its own wall. No city has an instance today; write
   the assertion rather than wait for one." */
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
const { buildCity, CITY_DEFS } = await import('../public/cities.js');

/* 1. the hub: the probe's spawn is the standing point, at landmarkArrivalR + 4 from the plaza centre */
{
  const w = await buildCity(new THREE.Scene(), 'elysiumhub');
  const r = w.landmarkArrivalR;
  const d = Math.hypot(w.spawn.x - 0, w.spawn.z + 26);
  assert.ok(r > 0, 'the hub carries an arrival radius: ' + r);
  assert.ok(Math.abs(d - (r + 4)) < .05, 'the probe decided on the point the player stands at, ' + (r + 4) + ' m out, not on one ' + d.toFixed(2) + ' m out');
  assert.ok(w.spawnProbe && w.spawnProbe.settled >= 5, 'and that point clears the camera floor: ' + JSON.stringify(w.spawnProbe && w.spawnProbe.settled));
}
/* a city without a ring is untouched: the probe's spawn is its own candidate */
{
  const w = await buildCity(new THREE.Scene(), 'lima');
  assert.ok(Math.abs(w.spawn.z - 10) < .05, 'lima keeps the pavement line: ' + JSON.stringify(w.spawn));
}

/* 2. NOT ASSERTED HERE, deliberately. The reviewer's second point was "the ring sits at landmarkArrivalR + 4 and nothing says
   landmarkArrivalR must be at least the landmark base's half-width ... no city has an instance today; write the assertion rather
   than wait for one". Written, it fails: sampling 72 points on each ring against the landmark's own footprint collider, 21 cities
   have the ring passing through the base - mumbai r6.50, paris r3.97, cairo r10.11, capetown r5.67, losangeles r8.00,
   mexicocity r11.10, rome r17.50 and fourteen more. So there is an instance today, in 21 cities, and the fix is a behaviour
   change (widen the ring to clear the footprint) rather than an assertion. Reported to main instead of shipped red. */
