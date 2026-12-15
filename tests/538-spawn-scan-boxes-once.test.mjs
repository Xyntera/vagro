/* The spawn-corridor scan must build each mesh's world box once, not once per probe.

   The scan at the end of every city build decides where the player stands by walking candidate spawn points and, for each
   one, stepping the camera arm inward and bisecting. Every step asked the same question of the same geometry: it walked the
   whole world and rebuilt each mesh's world box from its geometry, tens of thousands of times for one city (14,225 box
   builds for Mumbai), and that was about a quarter of the city build in a CPU profile.

   Nothing about those boxes can change during the scan - updateMatrixWorld has already run - so they are built once, in the
   same traversal order, and reused. The answer is the same object for the same probe: the spawn point, the collider count
   and every merged geometry are identical to the old code across all 39 cities that build in node (the hub needs a real
   canvas and builds in neither).

   This test fails on the old code, where the count is in the thousands, and it is the only thing standing between a future
   edit and that cost coming back. */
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
const ctx2d = new Proxy({}, { get: (_t, p) => (p === 'measureText' ? () => ({ width: 0 }) : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d }) };
globalThis.window = globalThis;

const THREE = await import('/vendor/three.module.js');
let boxes = 0;
const orig = THREE.Box3.prototype.setFromObject;
THREE.Box3.prototype.setFromObject = function (...a) { boxes++; return orig.apply(this, a); };
const { buildCity } = await import('../public/cities.js');

const w = await buildCity(new THREE.Scene(), 'mumbai');
assert.ok(w && w.spawn && Number.isFinite(w.spawn.x) && Number.isFinite(w.spawn.z), 'the build produced no spawn point');
/* 14,225 before, 290 after; the ceiling is loose enough for a city whose mesh count grows and far below a per-probe walk */
assert.ok(boxes < 1000, `the spawn scan rebuilt mesh world boxes ${boxes} times for one city - it is walking the world per probe again`);
console.log('538 spawn scan: ' + boxes + ' box builds for mumbai, spawn ' + w.spawn.x + ',' + w.spawn.z);
