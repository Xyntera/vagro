/* The probe decides on the city's own collider list, and reports the distance the camera will settle at.

   Main, 12:15am: "the probe runs after the colliders land, with the 0-and-365 pair as the assertion." The pair is the count of
   colliders the probe decided on beside the count in the finished world. Measured before this change: the probe tested merged
   mesh triangles and no collider list at all, so it called Lima's spawn clear at 8.85 m while the camera settled at 3.40 -
   behind it was a lamp post at (-6.5, 12), r .45, that only the collider list knows about. The list it needed is the builder's
   local one, which is full when the probe runs; `world.colliders` is assigned later, which is why reading that read 0.

   This test asserts the numbers, not the code: the probe's own count against the finished world's, the settled distance against
   a recomputation of the camera's footprint test over the finished colliders, and Lima's lamp side rejected on the number. */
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
const { buildCity } = await import('../public/cities.js');
const { cameraColliders, restingDistance } = await import('../public/assets/framing.js');
const { cameraFootprintFraction } = await import('/camera-footprint.js');

const REST = restingDistance();
for (const id of ['lima', 'paris', 'marrakesh', 'elysiumhub']) {
  const w = await buildCity(new THREE.Scene(), id);
  const p = w.spawnProbe || {};
  /* the 0-and-365 pair: 0 is what world.colliders held when the probe ran, and the probe's own count must be the finished
     world's count, or it is deciding on a world that is not the one the player walks in */
  /* #472 reviewer, 12:34am: nWorld stays a value the probe reports, not an equality the test enforces. Pinning 0 would fail
     the day someone assigns world.colliders earlier, which is an improvement rather than a regression. */
  assert.equal(typeof p.nWorld, 'number', id + ': the probe reports what world.colliders held when it decided');
  assert.ok(p.nCols > 300, id + ': the probe decided on the city\'s collider list, not on an empty one: ' + p.nCols);
  assert.equal(p.nCols, (w.colliders || []).length, id + ': and it is the finished world\'s own count: ' + p.nCols + ' vs ' + (w.colliders || []).length);

  /* the settled distance is a number, it clears the floor, and it is not longer than the arm */
  assert.equal(typeof p.settled, 'number', id + ' reports a settled distance');
  assert.ok(p.settled >= 5, id + ' the spawn it chose clears the five metre floor: ' + p.settled);
  assert.ok(p.settled <= REST + 1e-9, id + ' and is not longer than the solved arm: ' + p.settled + ' vs ' + REST);

  /* and the footprint half is the camera's own answer, recomputed here from the finished colliders */
  const gy = w.groundY(p.spawn.x, p.spawn.z);
  const pitch = id === 'elysiumhub' ? .12 : 0;
  const cols = cameraColliders(w.colliders || []);
  let walked = 0;
  for (let back = REST; back >= 1; back -= .25) {
    const camY = gy + 1.55 + Math.sin(pitch) * back;
    if (cameraFootprintFraction(p.spawn.x, p.spawn.z, p.spawn.x, p.spawn.z + back, cols, .25, gy + 1.55, camY) >= 1) { walked = +back.toFixed(2); break; }
  }
  assert.ok(Math.abs(p.footprint - walked) < .3, id + ': the probe\'s footprint number is the camera\'s own walk of the arm: ' + p.footprint + ' vs ' + walked);
  assert.ok(Math.abs(p.settled - Math.min(p.arm, p.footprint)) < .01, id + ': and the settled distance is the nearer of its two answers');
}

/* Lima: the side with the lamp post behind the spawn is rejected on the number, not on a label */
{
  const w = await buildCity(new THREE.Scene(), 'lima');
  const p = w.spawnProbe;
  const lampSide = (p.checked || []).find(c => c.x < 0);
  assert.ok(lampSide, 'the probe checked the lamp side: ' + JSON.stringify((p.checked || []).map(c => [c.x, c.settled])));
  assert.ok(lampSide.settled < 5, 'and rejected it because the camera would settle under the floor: ' + JSON.stringify(lampSide));
  assert.ok(p.spawn.x > 0, 'so the spawn it chose is the other side: ' + JSON.stringify(p.spawn));
}
